const CACHE_NAME = "pooja-store-shell-v14";
const FIRST_PROMPT_VERSION = 12;
const APP_SHELL = [
  "./",
  "./index.html",
  "./admin.html",
  "./styles.css",
  "./admin.css",
  "./app.js",
  "./admin.js",
  "./supabase.js",
  "./pwa.js",
  "./products-import-template.csv",
  "./supabase-product-gallery-migration.sql",
  "./supabase-commerce-migration.sql",
  "./supabase-storefront-upgrades-migration.sql",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/logo.svg"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(async () => {
        const keys = await caches.keys();
        const hasLegacyCache = keys.some(key => {
          const match = key.match(/^pooja-store-shell-v(\d+)$/);
          return match && Number(match[1]) < FIRST_PROMPT_VERSION;
        });
        if (hasLegacyCache) {
          await self.skipWaiting();
        }
      })
  );
});

self.addEventListener("message", event => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key => key.startsWith("pooja-store-shell-") && key !== CACHE_NAME)
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.includes("/rest/v1/") ||
      url.pathname.includes("/auth/v1/") ||
      url.pathname.includes("/storage/v1/")) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => {
      const cachedPage = await caches.match(request);
      if (cachedPage) return cachedPage;
      return caches.match(url.pathname.endsWith("/admin.html") ? "./admin.html" : "./index.html");
    }));
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => cached || fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      }
      return response;
    }))
  );
});
