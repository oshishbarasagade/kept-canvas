// Service worker. scripts/build-sw.mjs fills in the two constants after each build.
const VERSION = "__VERSION__";
const FILES = __FILES__;
const CACHE = `kept-${VERSION}`;

self.addEventListener("install", (event) => {
  // The complete app is stored up front, so it opens offline after the first visit.
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES.map((url) => new Request(url, { cache: "reload" }))))
      // Take over right away. Otherwise people would keep the old app until every tab is closed.
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  // Tabs that are still open run the version before this one and may yet load parts of it.
  // Its files stay until the next update. Everything older goes.
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        const old = keys.filter((k) => k.startsWith("kept-") && k !== CACHE);
        return Promise.all(old.slice(0, -1).map((k) => caches.delete(k)));
      })
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  // The page about Kept is not part of the app. It always comes from the server.
  if (/^\/about(\/|$)/.test(url.pathname)) return;
  const key = request.mode === "navigate" ? "/" : url.pathname;
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(key))
      .then((cached) => cached ?? caches.match(key))
      .then((cached) => cached ?? fetch(request)),
  );
});
