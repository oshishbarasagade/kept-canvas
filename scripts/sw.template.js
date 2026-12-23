// Service worker. scripts/build-sw.mjs fills in the constants after each build.
const VERSION = "__VERSION__";
const FILES = __FILES__;
const CACHE = `kept-${VERSION}`;
/** Emoji pictures and the PDF reader. Too many for everyone, so they are stored when they are first used. */
const EXTRAS = "extras-__EXTRAS__";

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
        const extras = keys.filter((k) => k.startsWith("extras-") && k !== EXTRAS);
        return Promise.all([...old.slice(0, -1), ...extras].map((k) => caches.delete(k)));
      })
      .then(() => self.clients.claim()),
  );
});

// A click on a reminder brings the app back.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: "window" })
      .then((tabs) => {
        const app = tabs.find((tab) => !/^\/about(\/|$)/.test(new URL(tab.url).pathname));
        return app ? app.focus() : self.clients.openWindow("/");
      }),
  );
});

async function extra(request, key) {
  const cache = await caches.open(EXTRAS);
  const cached = await cache.match(key);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.status === 200) await cache.put(key, response.clone()).catch(() => {});
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  // The page about Kept is not part of the app. It always comes from the server.
  if (/^\/about(\/|$)/.test(url.pathname)) return;
  if (/^\/(emoji\/.*\.webp|pdf\/.*)$/.test(url.pathname)) return void event.respondWith(extra(request, url.pathname));
  const key = request.mode === "navigate" ? "/" : url.pathname;
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(key))
      .then((cached) => cached ?? caches.match(key))
      .then((cached) => cached ?? fetch(request)),
  );
});
