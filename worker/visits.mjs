// Oply visit counter: a Cloudflare Worker on https://oply.dev/_v.
//
// It receives { r: page name, k: "load" | "view", ref: referrer host } from
// js/visits.js and adds one to a daily counter in D1, keyed by day, page,
// country, referrer host and kind. No time of day and no per-visit records
// are kept. It never reads or stores the visitor's IP address, sets no cookie, and
// answers with an empty body. Anything that is not an allowlisted page name is
// rejected.

// The home page and the 79 tool ids from site/js/tools.js. A test keeps this
// list identical to the catalogue.
export const ROUTES = [
  "home",
  "diff", "markdown", "wordcount", "case", "lorem", "sortlines", "slug", "resume",
  "json", "base64", "jwt", "regex", "uuid", "urlcodec", "entities", "timestamp", "qr", "cron", "chmod", "cidr", "alternatives", "aicrawlers", "httpstatus", "actionscheck", "dmarc", "pqcheck", "tfsecrets", "headers",
  "password", "hash", "fingerprint", "notes", "exif", "hiddenchars", "redact", "mcpcheck", "harclean", "agentperms", "keycheck", "trackleak", "hiddenprompt",
  "imgcompress", "imgcrop", "passport", "whiteboard", "colorpicker",
  "pdfmerge", "pdfsplit", "pdforganize", "pdfcompress", "pdftext", "pdftable", "pdfcompare", "pdfwatermark", "pdfunlock", "pdfmeta", "img2pdf", "invoice", "ocr",
  "units", "numbase", "csvjson", "salary", "sunmoon", "timezones", "xlsxcsv", "vcard",
  "lb", "lru", "ring", "tokenizer", "tcp", "dnswalk", "sortrace", "ratelimit", "raft", "gitgraph", "bloom",
  "easing", "tone", "breathe",
];

const ALLOWED = new Set(ROUTES);
const KINDS = new Set(["load", "view"]);
const OWN_ORIGIN = "https://oply.dev";
const MAX_BODY = 512;
const KNOWN =
  "SELECT (SELECT COUNT(*) FROM visits WHERE day = ? AND ref = ?) AS known, (SELECT COUNT(DISTINCT ref) FROM visits WHERE day = ?) AS total";
export const COUNT =
  "INSERT INTO visits (day, route, country, ref, kind, n) VALUES (?, ?, ?, ?, ?, 1) " +
  "ON CONFLICT (day, route, country, ref, kind) DO UPDATE SET n = n + 1";

const reply = (status) =>
  new Response(null, { status, headers: { "Cache-Control": "no-store", ...(status === 405 ? { Allow: "POST" } : {}) } });

const PRIVATE_TLDS = new Set(["local", "localhost", "internal", "intranet", "lan", "corp", "home", "localdomain", "test", "invalid"]);
const MAX_REFS_PER_DAY = 200;

// A public-looking host name only: no IP literals, no internal names, no paths.
export function referrerOf(value) {
  if (typeof value !== "string") return "";
  const host = value.toLowerCase();
  if (host.length > 100 || !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host)) return "";
  const tld = host.slice(host.lastIndexOf(".") + 1);
  if (!/[a-z]/.test(tld) || tld.length < 2 || PRIVATE_TLDS.has(tld)) return "";
  return host === "oply.dev" || host.endsWith(".oply.dev") ? "" : host;
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function sameSecret(given, expected) {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([given, expected].map((v) => crypto.subtle.digest("SHA-256", enc.encode(v))));
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// GET /_v/stats?days=7 with "Authorization: Bearer <STATS_KEY>". Totals only:
// per day, per page, per referrer host and per country. Never per visitor.
async function stats(request, env, url) {
  const key = env.STATS_KEY;
  const auth = request.headers.get("Authorization") || "";
  if (request.method !== "GET" || !key || !auth.startsWith("Bearer ") || !(await sameSecret(auth.slice(7), key))) return reply(401);
  const days = Math.min(90, Math.max(1, parseInt(url.searchParams.get("days") || "7", 10) || 7));
  const since = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);
  const all = async (sql) => (await env.DB.prepare(sql).bind(since).all()).results;
  return json({
    since,
    days,
    byDay: await all("SELECT day, SUM(CASE WHEN kind = 'load' THEN n ELSE 0 END) AS visits, SUM(n) AS views FROM visits WHERE day >= ? GROUP BY day ORDER BY day"),
    topRoutes: await all("SELECT route, SUM(n) AS views, SUM(CASE WHEN kind = 'load' THEN n ELSE 0 END) AS visits FROM visits WHERE day >= ? GROUP BY route ORDER BY views DESC, route LIMIT 15"),
    topReferrers: await all("SELECT ref, SUM(n) AS visits FROM visits WHERE day >= ? AND kind = 'load' AND ref <> '' GROUP BY ref ORDER BY visits DESC, ref LIMIT 10"),
    topCountries: await all("SELECT country, SUM(n) AS visits FROM visits WHERE day >= ? AND kind = 'load' GROUP BY country ORDER BY visits DESC, country LIMIT 10"),
  });
}

// The home page passes through unchanged except for "Cache-Control: no-transform".
// That tells Cloudflare not to rewrite the HTML, so its optional Web Analytics script
// is never added to the page: the site loads nothing from another server.
async function page(request) {
  const res = await fetch(request);
  const headers = new Headers(res.headers);
  headers.set("Cache-Control", [headers.get("Cache-Control"), "no-transform"].filter(Boolean).join(", "));
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if ((url.pathname === "/" || url.pathname === "/index.html") && (request.method === "GET" || request.method === "HEAD")) return page(request);
    if (url.pathname === "/_v/stats") return stats(request, env, url);
    if (url.pathname !== "/_v") return reply(404);
    if (request.method !== "POST") return reply(405);

    // Same-origin beacons only.
    // A browser always sends one of these two headers on a POST.
    const origin = request.headers.get("Origin");
    const site = request.headers.get("Sec-Fetch-Site");
    if (site ? site !== "same-origin" : origin !== OWN_ORIGIN) return reply(403);
    if (origin && origin !== OWN_ORIGIN) return reply(403);

    // Do Not Track and Global Privacy Control are honoured here as well.
    if (request.headers.get("DNT") === "1" || request.headers.get("Sec-GPC") === "1") return reply(204);

    if (Number(request.headers.get("Content-Length")) > MAX_BODY) return reply(413);
    const text = await request.text();
    if (text.length > MAX_BODY) return reply(413);
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      return reply(400);
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) return reply(400);
    if (typeof data.r !== "string" || !ALLOWED.has(data.r)) return reply(400);
    if (!KINDS.has(data.k)) return reply(400);

    const country = /^[A-Z]{2}$/.test(request.cf?.country || "") ? request.cf.country : "XX";
    let ref = data.k === "load" ? referrerOf(data.ref) : "";
    const day = new Date().toISOString().slice(0, 10);
    try {
      if (ref) {
        // Bound the table: once a day has many distinct referrers, new ones are folded into "other".
        const seen = await env.DB.prepare(KNOWN).bind(day, ref, day).first();
        if (seen && !seen.known && seen.total >= MAX_REFS_PER_DAY) ref = "other";
      }
      const write = env.DB.prepare(COUNT).bind(day, data.r, country, ref, data.k).run().catch(() => {});
      if (ctx && ctx.waitUntil) ctx.waitUntil(write);
      else await write;
    } catch (e) {
      // A failed count is never an error for the visitor.
    }
    return reply(204);
  },
};
