/* fictional Service Worker v4.0 — True offline app shell + LRU Wikimedia portrait caching */
const STATIC_CACHE = "fictional-static-v4";
const WIKI_CACHE = "fictional-wiki-sw-v4";
const IMG_CACHE = "fictional-portraits-v4";
const MAX_IMG_ENTRIES = 160;
const CORE_ASSETS = [
  "/",
  "/manifest.webmanifest",
  "/hero-art.webp",
  "/hero-art-sm.webp",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-512-maskable.png",
  "/icon-monochrome.png",
  "/og-image.jpg"
];

async function trimCache(cacheName, maxItems) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > maxItems) {
    await Promise.all(keys.slice(0, keys.length - maxItems).map((k) => cache.delete(k)));
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      Promise.allSettled(CORE_ASSETS.map((u) => cache.add(u)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  const keep = new Set([STATIC_CACHE, WIKI_CACHE, IMG_CACHE]);
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  const msg = event.data;
  if (!msg || msg.type !== "CACHE_PORTRAITS" || !Array.isArray(msg.urls)) return;
  event.waitUntil(
    caches.open(IMG_CACHE).then(async (cache) => {
      for (const raw of msg.urls.slice(0, 20)) {
        try {
          const u = new URL(raw);
          if (u.hostname !== "upload.wikimedia.org" && u.hostname !== "thumb.wikimedia.org") continue;
          const hit = await cache.match(raw);
          if (hit) continue;
          const res = await fetch(raw, { mode: "no-cors", credentials: "omit" });
          if (res && (res.ok || res.type === "opaque")) await cache.put(raw, res);
        } catch {}
      }
      await trimCache(IMG_CACHE, MAX_IMG_ENTRIES);
    })
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.hostname === "upload.wikimedia.org" || url.hostname === "thumb.wikimedia.org") {
    event.respondWith(
      caches.open(IMG_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const netPromise = fetch(req, { mode: req.mode === "navigate" ? "cors" : req.mode })
          .then(async (res) => {
            if (res && (res.ok || res.type === "opaque")) {
              await cache.put(req, res.clone()).catch(() => {});
              trimCache(IMG_CACHE, MAX_IMG_ENTRIES).catch(() => {});
            }
            return res;
          })
          .catch(() => null);
        if (cached) {
          event.waitUntil(netPromise);
          return cached;
        }
        return (await netPromise) || new Response("", { status: 503, statusText: "Offline" });
      })
    );
    return;
  }

  if (url.hostname === "en.wikipedia.org") {
    event.respondWith(
      caches.open(WIKI_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const netPromise = fetch(req)
          .then((res) => {
            if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
            return res;
          })
          .catch(() => null);
        if (cached) {
          event.waitUntil(netPromise);
          return cached;
        }
        return (await netPromise) || new Response("{}", { status: 503, headers: { "Content-Type": "application/json" } });
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/api/")) {
    event.respondWith(
      fetch(req).catch(() => new Response(JSON.stringify({ error: "offline" }), { status: 503, headers: { "Content-Type": "application/json" } }))
    );
    return;
  }

  if (req.mode === "navigate" || url.pathname === "/" || url.pathname === "/index.html") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) caches.open(STATIC_CACHE).then((c) => c.put("/", res.clone())).catch(() => {});
          return res;
        })
        .catch(() => caches.match("/"))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok) caches.open(STATIC_CACHE).then((c) => c.put(req, res.clone())).catch(() => {});
        return res;
      });
    })
  );
});
