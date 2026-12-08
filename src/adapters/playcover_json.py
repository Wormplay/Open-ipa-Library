from __future__ import annotations

import re
from collections import defaultdict
from typing import Any
from urllib.parse import parse_qs, urlencode, urlsplit

from src.adapters.base import FetchResult
from src.models.canonical import CanonicalApp
from src.models.source_config import SourceConfig
from src.services.http_client import (
    AuthRequiredError,
    HtmlChallengeError,
    HttpClient,
    HttpStatusError,
    NetworkError,
)


def _is_download_url(value: str | None) -> bool:
    """Recognize IPA files and decrypt.day's tokenized /dl2/ download URLs."""
    if not value:
        return False
    try:
        parsed = urlsplit(value)
    except ValueError:
        return False
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return False

    path = parsed.path.lower()
    if path.endswith(".ipa"):
        return True

    hostname = (parsed.hostname or "").lower()
    if hostname == "decrypt.day" and "/dl2/" in path:
        return True
    return (
        hostname == "open-ipa-library-wormplay.vercel.app"
        and path == "/api/source/iosboom-download"
    )


def _direct_icon_url(payload: dict[str, Any]) -> str | None:
    """Return a real image URL supplied directly by a source, if present."""
    for key in ("iconURL", "iconUrl", "icon", "imageURL", "imageUrl",
                "artworkUrl512", "artworkUrl100"):
        value = payload.get(key)
        if not isinstance(value, str) or not value.strip():
            continue
        try:
            parsed = urlsplit(value.strip())
        except ValueError:
            continue
        if parsed.scheme in ("http", "https") and parsed.netloc:
            return value.strip()

    # Some PlayCover sources put an artwork URL in itunesLookup instead of
    # an App Store lookup endpoint. Never expose the JSON lookup URL as an image.
    lookup = payload.get("itunesLookup")
    if isinstance(lookup, str) and lookup.strip():
        try:
            parsed = urlsplit(lookup.strip())
        except ValueError:
            parsed = None
        if (parsed and parsed.scheme in ("http", "https") and parsed.netloc
                and ("mzstatic.com" in (parsed.hostname or "")
                     or re.search(r"\.(?:png|jpe?g|webp)$", parsed.path, re.I))):
            return lookup.strip()
    return None


def _itunes_lookup_parts(value: str | None) -> tuple[str, str] | None:
    """Extract storefront and App Store track ID from an iTunes lookup URL."""
    if not value:
        return None
    try:
        parsed = urlsplit(value)
    except ValueError:
        return None
    if parsed.scheme not in ("http", "https") or parsed.hostname not in (
        "itunes.apple.com", "www.itunes.apple.com"
    ):
        return None
    track_ids = parse_qs(parsed.query).get("id", [])
    if not track_ids or not track_ids[0].isdigit():
        return None
    segments = [part for part in parsed.path.split("/") if part]
    country = segments[0].lower() if segments and re.fullmatch(r"[a-z]{2}", segments[0], re.I) else "us"
    return country, track_ids[0]


class PlayCoverJsonAdapter:
    """Адаптер для источников в формате PlayCover JSON (массив объектов приложений)."""

    def __init__(self, source: SourceConfig) -> None:
        self.source = source
        self._client = HttpClient(
            timeout=source.timeout_sec,
            retries=source.retries,
            auth=source.auth,
        )
        # Artwork enrichment is best-effort: failure must not make a healthy
        # IPA source fail. Batch lookup IDs by storefront to avoid one request
        # per app.
        self._icon_client = HttpClient(timeout=min(source.timeout_sec, 10), retries=0)

    def fetch(self) -> FetchResult:
        url = self.source.catalog_url
        if not url:
            return FetchResult(
                source_id=self.source.id,
                success=False,
                error="catalogUrl is empty for playcover_json source",
            )
        try:
            data = self._client.fetch_json(url)
        except (HtmlChallengeError, AuthRequiredError) as exc:
            return FetchResult(source_id=self.source.id, success=False, error=str(exc))
        except HttpStatusError as exc:
            return FetchResult(
                source_id=self.source.id,
                success=False,
                error=str(exc),
                http_status=exc.status,
            )
        except NetworkError as exc:
            return FetchResult(source_id=self.source.id, success=False, error=str(exc))
        except Exception as exc:  # noqa: BLE001
            return FetchResult(source_id=self.source.id, success=False, error=str(exc))

        if not isinstance(data, list):
            return FetchResult(
                source_id=self.source.id,
                success=False,
                error="source payload must be a JSON array of PlayCover app objects",
            )

        apps: list[CanonicalApp] = []
        for item in data:
            if not isinstance(item, dict):
                continue
            app = self._normalize(item)
            if app is not None:
                apps.append(app)

        self._enrich_icons(apps)
        return FetchResult(
            source_id=self.source.id,
            apps=apps,
            success=True,
            apps_found=len(data),
        )

    def _enrich_icons(self, apps: list[CanonicalApp]) -> None:
        """Fill missing app icons using batched, public iTunes lookup requests."""
        grouped: dict[str, set[str]] = defaultdict(set)
        for app in apps:
            if app.icon_url:
                continue
            parts = _itunes_lookup_parts(app.itunes_lookup)
            if parts:
                country, track_id = parts
                grouped[country].add(track_id)

        artwork_by_id: dict[str, str] = {}

        def fetch_artwork(country: str, track_ids: set[str]) -> None:
            # iTunes lookup accepts comma-separated IDs; keep batches bounded.
            ids = sorted(track_ids)
            for offset in range(0, len(ids), 200):
                batch = ids[offset:offset + 200]
                url = f"https://itunes.apple.com/{country}/lookup?{urlencode({'id': ','.join(batch)})}"
                try:
                    result = self._icon_client.fetch_json(url)
                except Exception:  # noqa: BLE001 - artwork is optional metadata
                    continue
                if not isinstance(result, dict) or not isinstance(result.get("results"), list):
                    continue
                for item in result["results"]:
                    if not isinstance(item, dict):
                        continue
                    track_id = str(item.get("trackId", "")).strip()
                    artwork = item.get("artworkUrl512") or item.get("artworkUrl100")
                    if track_id and isinstance(artwork, str) and artwork.startswith(("https://", "http://")):
                        artwork_by_id[track_id] = artwork

        # Prefer each app's own storefront first.
        for country, track_ids in grouped.items():
            fetch_artwork(country, track_ids)

        # Some App Store IDs are not exposed in their original storefront
        # (or that storefront's lookup endpoint returns an empty result). Retry
        # unresolved IDs against a small set of public storefronts.
        unresolved = {
            parts[1]
            for app in apps
            if not app.icon_url
            and (parts := _itunes_lookup_parts(app.itunes_lookup))
            and parts[1] not in artwork_by_id
        }
        for country in ("us", "gb", "au", "ca", "jp", "kr", "sg"):
            if not unresolved:
                break
            fetch_artwork(country, unresolved)
            unresolved.difference_update(artwork_by_id)

        for app in apps:
            if app.icon_url:
                continue
            parts = _itunes_lookup_parts(app.itunes_lookup)
            if parts and parts[1] in artwork_by_id:
                app.icon_url = artwork_by_id[parts[1]]

        # A small number of valid App Store IDs are omitted by the Lookup API.
        # Try Apple's public Search API by app name, but only accept an exact
        # bundle-ID match (or exact title when no bundle ID is available).
        for app in apps:
            if app.icon_url:
                continue
            query = urlencode({
                "term": app.name,
                "entity": "software",
                "limit": 10,
                "country": "us",
            })
            try:
                result = self._icon_client.fetch_json(
                    f"https://itunes.apple.com/search?{query}"
                )
            except Exception:  # noqa: BLE001 - artwork is optional metadata
                continue
            if not isinstance(result, dict) or not isinstance(result.get("results"), list):
                continue
            for item in result["results"]:
                if not isinstance(item, dict):
                    continue
                candidate_bundle = str(item.get("bundleId", "")).strip().lower()
                candidate_name = str(item.get("trackName", "")).strip().casefold()
                bundle_matches = bool(app.bundle_id) and candidate_bundle == app.bundle_id.lower()
                name_matches = not app.bundle_id and candidate_name == app.name.casefold()
                if not (bundle_matches or name_matches):
                    continue
                artwork = item.get("artworkUrl512") or item.get("artworkUrl100")
                if isinstance(artwork, str) and artwork.startswith(("https://", "http://")):
                    app.icon_url = artwork
                    break

    def _normalize(self, payload: dict[str, Any]) -> CanonicalApp | None:
        name = str(payload.get("name", "") or "").strip()
        if not name:
            return None

        bundle_id = str(payload.get("bundleID", "") or "").strip() or None
        version = str(payload.get("version", "") or "").strip() or None
        link = str(payload.get("link", "") or "").strip() or None
        itunes_lookup = str(payload.get("itunesLookup", "") or "").strip() or None

        # IPA URLs may have query-string tokens, and decrypt.day serves files
        # through /dl2/<version> endpoints without a .ipa filename extension.
        download_url = link if _is_download_url(link) else None
        availability = "public" if download_url else "unknown"

        return CanonicalApp(
            source_id=self.source.id,
            bundle_id=bundle_id,
            name=name,
            version=version,
            download_url=download_url,
            app_page_url=None,
            icon_url=_direct_icon_url(payload),
            itunes_lookup=itunes_lookup,
            availability=availability,
            requires_auth=False,
            raw=payload,
        )
