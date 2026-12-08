const ITUNES_SEARCH = "https://itunes.apple.com/search";

export default async function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response.status(405).json({ error: "Method not allowed" });
  }
  const name = String(request.query?.name || "").trim().slice(0, 100);
  const bundleID = String(request.query?.bundleID || "").trim().slice(0, 180);
  if (!name && !bundleID) return response.status(400).json({ error: "An app name or bundle ID is required." });

  try {
    const term = name || bundleID;
    const url = new URL(ITUNES_SEARCH);
    url.search = new URLSearchParams({ term, entity: "software", limit: "25", country: "us" }).toString();
    const upstream = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10_000)
    });
    if (!upstream.ok) throw new Error(`App Store lookup returned HTTP ${upstream.status}`);
    const payload = await upstream.json();
    const results = Array.isArray(payload.results) ? payload.results : [];
    const exactBundle = bundleID && results.find((item) => item.bundleId?.toLowerCase() === bundleID.toLowerCase());
    const normalizedName = name.toLowerCase().replace(/[^a-z0-9]/g, "");
    const exactName = results.find((item) => item.trackName?.toLowerCase().replace(/[^a-z0-9]/g, "") === normalizedName);
    const match = exactBundle || exactName || (!bundleID && results[0]);
    response.setHeader("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=604800");
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    if (!match) return response.status(200).json({ found: false });
    return response.status(200).json({
      found: true,
      description: match.description || "",
      sellerName: match.sellerName || "",
      primaryGenreName: match.primaryGenreName || "",
      trackViewUrl: match.trackViewUrl || ""
    });
  } catch (error) {
    console.error("App Store metadata lookup failed", error);
    return response.status(502).json({ error: "App descriptions are temporarily unavailable." });
  }
}
