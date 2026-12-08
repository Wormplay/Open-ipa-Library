const API_BASE = "https://supapi.trystore.net";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhxb2tzdmpsYXNrYmxnYXVmd2FmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMwMTk1NzUsImV4cCI6MjA4ODU5NTU3NX0.lBjK4f6n3cV_CkqCm5slRaLam0LgOJxPYX9A56fVOZs";
const PAGE_SIZE = 1000;
const MAX_PAGES = 25;
const DOWNLOAD_BASE = "https://open-ipa-library-wormplay.vercel.app/api/source/iosboom-download";

async function readPage(offset) {
  const url = new URL("/rest/v1/plus_library_apps", API_BASE);
  url.search = new URLSearchParams({
    select: "id,slug,name,bundle_id,version,icon_url,download_url,storage_type,purchase_required",
    is_hidden: "eq.false",
    hide_in_library: "eq.false",
    purchase_required: "eq.false",
    order: "name.asc,id.asc"
  }).toString();

  const response = await fetch(url, {
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      Accept: "application/json",
      Range: `${offset}-${offset + PAGE_SIZE - 1}`
    },
    signal: AbortSignal.timeout(20_000),
    cache: "no-store"
  });
  if (!response.ok) throw new Error(`iosBoom catalog API returned HTTP ${response.status}`);
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error("iosBoom catalog API returned an invalid response");
  return rows;
}

function mapApp(app) {
  if (!app || !app.id || !app.name || !app.slug) return null;
  let link;
  if (app.storage_type === "github") {
    link = `${DOWNLOAD_BASE}?id=${encodeURIComponent(app.id)}`;
  } else if (app.storage_type === "r2" && typeof app.download_url === "string") {
    try {
      const url = new URL(app.download_url);
      if (url.protocol !== "https:" || url.hostname !== "apps.trystore.net") return null;
      link = url.toString();
    } catch {
      return null;
    }
  } else {
    return null;
  }

  return {
    name: app.name,
    version: app.version || "0.0.0",
    bundleID: app.bundle_id || undefined,
    iconURL: typeof app.icon_url === "string" && app.icon_url.startsWith("https://") ? app.icon_url : undefined,
    link
  };
}

export default async function handler(request, response) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.setHeader("Allow", "GET, HEAD");
    return response.status(405).json({ ok: false, error: "Method not allowed" });
  }

  try {
    const apps = [];
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const rows = await readPage(page * PAGE_SIZE);
      apps.push(...rows.map(mapApp).filter(Boolean));
      if (rows.length < PAGE_SIZE) break;
    }

    if (apps.length === 0) throw new Error("iosBoom returned no downloadable public apps");
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=900");
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("X-Content-Type-Options", "nosniff");
    return request.method === "HEAD" ? response.status(200).end() : response.status(200).json(apps);
  } catch (error) {
    console.error("iosBoom catalog fetch failed", error);
    return response.status(502).json({
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}
