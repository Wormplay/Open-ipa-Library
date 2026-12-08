const CATALOG_URL = "https://open-ipa-library-wormplay.vercel.app/api/source/iosboom";

export default async function handler(request, response) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.setHeader("Allow", "GET, HEAD");
    return response.status(405).json({ error: "Method not allowed" });
  }
  try {
    const upstream = await fetch(CATALOG_URL, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(25_000),
      cache: "no-store",
    });
    if (!upstream.ok) throw new Error(`Catalog returned HTTP ${upstream.status}`);
    const data = await upstream.json();
    if (!Array.isArray(data)) throw new Error("Catalog response is not a list");
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=900");
    response.setHeader("X-Content-Type-Options", "nosniff");
    if (request.method === "HEAD") return response.status(200).end();
    return response.status(200).json(data);
  } catch (error) {
    console.error("Open IPA Store catalog proxy failed", error);
    return response.status(502).json({ error: "The app catalog is temporarily unavailable." });
  }
}
