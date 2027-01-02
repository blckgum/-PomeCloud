const CODE_CACHE = "shiliuyun-code-v1.7.13-side25";
const MEDIA_CACHE = "shiliuyun-media-v1";

function isMediaAsset(pathname) {
  return (
    pathname.startsWith("/static/") &&
    /\.(webp|png|jpe?g|svg|ico)$/i.test(pathname)
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (k) =>
                k !== MEDIA_CACHE &&
                k !== CODE_CACHE &&
                (k.startsWith("shiliuyun-static-") || k.startsWith("shiliuyun-code-")),
            )
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/sw.js") return;

  if (isMediaAsset(url.pathname)) {
    event.respondWith(
      caches.open(MEDIA_CACHE).then((cache) =>
        cache.match(req, { ignoreSearch: true }).then((hit) => {
          if (hit) return hit;
          return fetch(req).then((res) => {
            if (res && res.ok && res.type === "basic") {
              cache.put(url.pathname, res.clone());
            }
            return res;
          });
        }),
      ),
    );
    return;
  }

  if (url.pathname.startsWith("/static/") || url.pathname.startsWith("/plugins/")) {
    event.respondWith(
      caches.open(CODE_CACHE).then((cache) =>
        cache.match(req).then((hit) => {
          if (hit) return hit;
          return fetch(req).then((res) => {
            if (res && res.ok && res.type === "basic") {
              cache.put(req, res.clone());
            }
            return res;
          });
        }),
      ),
    );
    return;
  }

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === "basic") {
            const copy = res.clone();
            caches.open(CODE_CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req)),
    );
  }
});
