// Oply service worker: keeps a copy of the site so it opens with no connection.
//
// The site's own files are fetched from the network first, so a new deploy is
// picked up on the next online visit and nothing ever goes stale. The cache is
// only the fallback. Cache pdf-lib at install so Watermark PDF can open
// offline even on first use. The larger qpdf and OCR engines cache on demand.
const SHELL = "oply-shell-v9";
const VENDOR = "oply-vendor-v1";
const FILES = [
  "./",
  "index.html",
  "css/app.css",
  "fonts/oply-display.woff2",
  "js/app.js",
  "js/ai/providers.js",
  "js/ai/store.js",
  "js/ai/oauth.js",
  "js/ai/panel.js",
  "js/ai/index.js",
  "js/ai/assist.js",

  "js/tools.js",
  "js/common.js",
  "js/belt.js",
  "js/kit.js",
  "js/text.js",
  "js/developer.js",
  "js/privacy.js",
  "js/images.js",
  "js/pdf.js",
  "js/pdftable.js",
  "js/pdftable-core.js",
  "js/pdfcompare.js",
  "js/converters.js",
  "js/unzip.js",
  "js/xlsx.js",
  "js/xlsx-worker.js",
  "js/visits.js",
  "js/labs.js",
  "js/labs2.js",
  "js/motion.js",
  "js/extras.js",
  "js/more.js",
  "js/more2.js",
  "LICENSE",
  "THIRD_PARTY_LICENSES.txt",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(SHELL).then((cache) => Promise.all(FILES.map((file) => cache.add(file).catch(() => {})))),
      caches.open(VENDOR).then((cache) => cache.add("vendor/pdf-lib.min.js")).catch(() => {}),
    ]).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("oply-") && key !== SHELL && key !== VENDOR)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("range")) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.includes("/vendor/")) {
    event.respondWith(
      caches.open(VENDOR).then(async (cache) => {
        const hit = await cache.match(request);
        if (hit) return hit;
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone()).catch(() => {});
        return response;
      }),
    );
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches
            .open(SHELL)
            .then((cache) => cache.put(request, copy))
            .catch(() => {});
        }
        return response;
      })
      .catch(async () => {
        const hit = await caches.match(request, { ignoreSearch: true });
        if (hit) return hit;
        if (request.mode === "navigate") {
          const page = await caches.match("index.html");
          if (page) return page;
        }
        return Response.error();
      }),
  );
});
