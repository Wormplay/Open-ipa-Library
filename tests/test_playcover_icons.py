from src.adapters.playcover_json import (
    PlayCoverJsonAdapter,
    _direct_icon_url,
    _itunes_lookup_parts,
)
from src.models.canonical import CanonicalApp


def test_direct_icon_field_is_used():
    assert _direct_icon_url({"iconURL": "https://cdn.example.com/icon.png"}) == (
        "https://cdn.example.com/icon.png"
    )


def test_itunes_lookup_json_url_is_not_used_as_an_image():
    assert _direct_icon_url({
        "itunesLookup": "https://itunes.apple.com/tw/lookup?id=12345"
    }) is None


def test_itunes_lookup_image_url_is_used_directly():
    url = "https://is1-ssl.mzstatic.com/image/thumb/app.png"
    assert _direct_icon_url({"itunesLookup": url}) == url


def test_itunes_lookup_parts_extracts_storefront_and_track_id():
    assert _itunes_lookup_parts(
        "https://itunes.apple.com/tw/lookup?id=12345"
    ) == ("tw", "12345")


def test_icon_enrichment_batches_lookup_and_assigns_artwork():
    class FakeClient:
        def __init__(self):
            self.urls = []

        def fetch_json(self, url):
            self.urls.append(url)
            return {
                "results": [
                    {
                        "trackId": 12345,
                        "artworkUrl512": "https://is1-ssl.mzstatic.com/artwork.png",
                    }
                ]
            }

    adapter = object.__new__(PlayCoverJsonAdapter)
    adapter._icon_client = FakeClient()
    app = CanonicalApp(
        source_id="decrypt-day",
        bundle_id="com.example.app",
        name="Example",
        version="1.0",
        download_url="https://decrypt.day/app/id12345/dl2/1.0?t=token",
        app_page_url=None,
        icon_url=None,
        itunes_lookup="https://itunes.apple.com/tw/lookup?id=12345",
        availability="public",
        requires_auth=False,
    )

    adapter._enrich_icons([app])

    assert app.icon_url == "https://is1-ssl.mzstatic.com/artwork.png"
    assert len(adapter._icon_client.urls) == 1
    assert "/tw/lookup?" in adapter._icon_client.urls[0]



def test_icon_enrichment_falls_back_to_other_storefronts():
    class FakeClient:
        def __init__(self):
            self.urls = []

        def fetch_json(self, url):
            self.urls.append(url)
            if "/tw/lookup?" in url:
                return {"resultCount": 0, "results": []}
            if "/us/lookup?" in url:
                return {
                    "results": [
                        {
                            "trackId": 571393580,
                            "artworkUrl512": "https://is1-ssl.mzstatic.com/fallback.png",
                        }
                    ]
                }
            return {"resultCount": 0, "results": []}

    adapter = object.__new__(PlayCoverJsonAdapter)
    adapter._icon_client = FakeClient()
    app = CanonicalApp(
        source_id="decrypt-day",
        bundle_id="com.example.gangstar",
        name="Gangstar Vegas",
        version="2.2.0",
        download_url="https://decrypt.day/app/id571393580/dl2/2.2.0?t=token",
        app_page_url=None,
        icon_url=None,
        itunes_lookup="https://itunes.apple.com/cn/lookup?id=571393580",
        availability="public",
        requires_auth=False,
    )

    adapter._enrich_icons([app])

    assert app.icon_url == "https://is1-ssl.mzstatic.com/fallback.png"
    assert len(adapter._icon_client.urls) == 2
    assert "/cn/lookup?" in adapter._icon_client.urls[0]
    assert "/us/lookup?" in adapter._icon_client.urls[1]


def test_icon_enrichment_uses_search_api_when_lookup_has_no_result():
    class FakeClient:
        def __init__(self):
            self.urls = []

        def fetch_json(self, url):
            self.urls.append(url)
            if "/lookup?" in url:
                return {"resultCount": 0, "results": []}
            if "/search?" in url:
                return {
                    "results": [
                        {
                            "trackName": "Red Dead Redemption NETFLIX",
                            "bundleId": "com.netflix.NGP.Kamo",
                            "artworkUrl512": "https://is1-ssl.mzstatic.com/reddead.png",
                        }
                    ]
                }
            return {"results": []}

    adapter = object.__new__(PlayCoverJsonAdapter)
    adapter._icon_client = FakeClient()
    app = CanonicalApp(
        source_id="decrypt-day",
        bundle_id="com.netflix.NGP.Kamo",
        name="Red Dead Redemption NETFLIX",
        version="1.58.63226194",
        download_url="https://decrypt.day/app/id6743944297/dl2/1.58.63226194?t=token",
        app_page_url=None,
        icon_url=None,
        itunes_lookup="https://itunes.apple.com/us/lookup?id=6743944297",
        availability="public",
        requires_auth=False,
    )

    adapter._enrich_icons([app])

    assert app.icon_url == "https://is1-ssl.mzstatic.com/reddead.png"
    assert any("/search?" in url for url in adapter._icon_client.urls)


def test_icon_search_rejects_wrong_bundle_id():
    class FakeClient:
        def fetch_json(self, url):
            if "/search?" in url:
                return {
                    "results": [
                        {
                            "trackName": "Red Dead Redemption NETFLIX",
                            "bundleId": "com.someone.else",
                            "artworkUrl512": "https://example.com/wrong.png",
                        }
                    ]
                }
            return {"results": []}

    adapter = object.__new__(PlayCoverJsonAdapter)
    adapter._icon_client = FakeClient()
    app = CanonicalApp(
        source_id="decrypt-day",
        bundle_id="com.netflix.NGP.Kamo",
        name="Red Dead Redemption NETFLIX",
        version="1.0",
        download_url="https://decrypt.day/app/id6743944297/dl2/1.0?t=token",
        app_page_url=None,
        icon_url=None,
        itunes_lookup="https://itunes.apple.com/us/lookup?id=6743944297",
        availability="public",
        requires_auth=False,
    )

    adapter._enrich_icons([app])

    assert app.icon_url is None
