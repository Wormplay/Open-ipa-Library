const API_BASE = "https://supapi.trystore.net";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhxb2tzdmpsYXNrYmxnYXVmd2FmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMwMTk1NzUsImV4cCI6MjA4ODU5NTU3NX0.lBjK4f6n3cV_CkqCm5slRaLam0LgOJxPYX9A56fVOZs";

function validUuid(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function safeRedirectUrl(value, allowedHosts) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && allowedHosts.includes(url.hostname) ? url.toString() : null;
  } catch {
    return null;
  }
}

export default async function handler(request, response) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.setHeader("Allow", "GET, HEAD");
    return response.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const id = typeof request.query?.id === "string" ? request.query.id : "";
  if (!validUuid(id)) return response.status(400).json({ ok: false, error: "A valid app ID is required" });

  try {
    const appUrl = new URL("/rest/v1/plus_library_apps", API_BASE);
    appUrl.search = new URLSearchParams({
      select: "id,storage_type,download_url,purchase_required,is_hidden,hide_in_library",
      id: `eq.${id}`
    }).toString();

    const appResponse = await fetch(appUrl, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        Accept: "application/json"
      },
      signal: AbortSignal.timeout(12_000),
      cache: "no-store"
    });
    if (!appResponse.ok) throw new Error(`iosBoom app lookup returned HTTP ${appResponse.status}`);
    const rows = await appResponse.json();
    const app = Array.isArray(rows) ? rows[0] : null;
    if (!app || app.purchase_required || app.is_hidden || app.hide_in_library) {
      return response.status(404).json({ ok: false, error: "App is not publicly downloadable" });
    }

    let target;
    if (app.storage_type === "github") {
      const downloadUrl = new URL("/functions/v1/plus-github-download", API_BASE);
      downloadUrl.search = new URLSearchParams({ json: "1", id }).toString();
      const downloadResponse = await fetch(downloadUrl, {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          Accept: "application/json"
        },
        signal: AbortSignal.timeout(20_000),
        cache: "no-store"
      });
      if (!downloadResponse.ok) throw new Error(`iosBoom download resolver returned HTTP ${downloadResponse.status}`);
      const payload = await downloadResponse.json();
      target = safeRedirectUrl(payload?.url, ["release-assets.githubusercontent.com"]);
    } else if (app.storage_type === "r2") {
      target = safeRedirectUrl(app.download_url, ["apps.trystore.net"]);
    }

    if (!target) return response.status(502).json({ ok: false, error: "iosBoom did not provide a supported IPA download URL" });
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Referrer-Policy", "no-referrer");
    return response.redirect(302, target);
  } catch (error) {
    console.error("iosBoom download resolution failed", error);
    return response.status(502).json({
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}
