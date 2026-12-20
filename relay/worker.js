// Shelf relay: a Cloudflare Worker that forwards TMDB requests, so the app works
// on networks that block or throttle TMDB. Set a secret named TMDB_TOKEN
// (your TMDB API Read Access Token) in the Worker's settings.
//   /3/...      -> https://api.themoviedb.org/3/...   (cached 1 day)
//   /img/...    -> https://image.tmdb.org/t/p/...     (cached 30 days)
const ALLOWED = ["https://nancyagrawal.github.io"];

export default {
  async fetch(req, env, ctx) {
    const origin = req.headers.get("Origin") || "";
    const cors = {
      "Access-Control-Allow-Origin": ALLOWED.includes(origin) ? origin : ALLOWED[0],
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin",
    };
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    if (req.method !== "GET") return new Response("Method not allowed", { status: 405, headers: cors });

    const url = new URL(req.url);
    let target, ttl, headers = {};
    if (url.pathname.startsWith("/3/")) {
      // Only browsers on the app's own site may use the API part.
      if (origin && !ALLOWED.includes(origin)) return new Response("Forbidden", { status: 403, headers: cors });
      target = "https://api.themoviedb.org" + url.pathname + url.search;
      headers = { Authorization: "Bearer " + env.TMDB_TOKEN, accept: "application/json" };
      ttl = 86400;
    } else if (url.pathname.startsWith("/img/")) {
      target = "https://image.tmdb.org/t/p/" + url.pathname.slice(5);
      ttl = 2592000;
    } else {
      return new Response("Shelf relay is running.", { headers: cors });
    }

    const cache = caches.default, key = new Request(target);
    let res = await cache.match(key);
    if (!res) {
      const up = await fetch(target, { headers, cf: { cacheTtl: ttl, cacheEverything: true } });
      res = new Response(up.body, up);
      res.headers.set("Cache-Control", "public, max-age=" + ttl);
      if (up.ok) ctx.waitUntil(cache.put(key, res.clone()));
    }
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
    return out;
  },
};
