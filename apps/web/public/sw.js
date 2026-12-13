/* VULKAS Service Worker — Static App Shell Cache + Web Push (RFC 8030 / VAPID)
 * Aturan mutlak: JANGAN PERNAH menyimpan respons `/api/*` di Cache Storage.
 * Snapshot offline dikelola oleh IndexedDB di sisi aplikasi.
 */

const CACHE_VERSION = "vulkas-shell-v3";
const PRECACHE_URLS = [
  "/",
  "/manifest.webmanifest",
  "/icons/vulkas-192.png",
  "/icons/vulkas-badge-96.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_VERSION)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isStaticAsset(pathname) {
  return (
    pathname.startsWith("/_astro/") ||
    pathname.startsWith("/icons/") ||
    pathname === "/manifest.webmanifest" ||
    /\.(?:js|css|woff2?|ttf|svg|png|webp|ico)$/i.test(pathname)
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Hanya layani same-origin
  if (url.origin !== self.location.origin) return;

  // ATURAN MUTLAK: Jangan pernah cache `/api/*` atau endpoint dev Vite HMR
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/@") ||
    url.pathname.startsWith("/node_modules/") ||
    url.pathname.startsWith("/src/")
  ) {
    return;
  }

  // Navigasi HTML: Network-first agar selalu segar, fallback ke cache shell saat offline
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === "basic") {
            const copy = response.clone();
            caches
              .open(CACHE_VERSION)
              .then((cache) => cache.put(request, copy))
              .catch(() => undefined);
          }
          return response;
        })
        .catch(async () => {
          const cached =
            (await caches.match(request)) || (await caches.match("/"));
          return (
            cached ||
            new Response("Offline — buka kembali saat sinyal tersedia.", {
              status: 503,
              headers: { "Content-Type": "text/plain; charset=utf-8" },
            })
          );
        }),
    );
    return;
  }

  // Aset statis (HTML/JS/CSS/Font/Ikon): Cache-first + simpan ke cache
  if (isStaticAsset(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok && response.type === "basic") {
            const copy = response.clone();
            caches
              .open(CACHE_VERSION)
              .then((cache) => cache.put(request, copy))
              .catch(() => undefined);
          }
          return response;
        });
      }),
    );
  }
});

// Web Push Notification (VAPID) — terima payload dari backend `/api/operator/drills` & Level IV
self.addEventListener("push", (event) => {
  let payload = {
    title: "Peringatan Darurat VULKAS",
    body: "Buka aplikasi VULKAS untuk melihat pembaruan status gunung api dan melaporkan kondisi Anda.",
    tag: "vulkas-emergency",
    requireInteraction: true,
    renotify: true,
    vibrate: [400, 150, 400, 150, 600],
    data: { url: "/" },
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        payload = {
          ...payload,
          ...parsed,
          data: {
            url: "/",
            ...(parsed.data && typeof parsed.data === "object"
              ? parsed.data
              : {}),
          },
        };
      }
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(payload.title, {
        body: payload.body,
        icon: "/icons/vulkas-192.png",
        badge: "/icons/vulkas-badge-96.png",
        tag: payload.tag || "vulkas-emergency",
        requireInteraction: payload.requireInteraction !== false,
        renotify: payload.renotify !== false,
        vibrate: Array.isArray(payload.vibrate)
          ? payload.vibrate
          : [400, 150, 400],
        data: payload.data,
      }),
      // Jika tab VULKAS sedang terbuka, langsung kabari halaman agar layar penuh merah + sirene otomatis muncul
      self.clients
        .matchAll({ type: "window", includeUncontrolled: true })
        .then((clientList) => {
          for (const client of clientList) {
            if (client.url.startsWith(self.location.origin)) {
              client.postMessage({
                type: "VULKAS_PUSH_RECEIVED",
                data: payload.data,
              });
            }
          }
        })
        .catch(() => undefined),
    ]),
  );
});

// Klik notifikasi: fokuskan tab VULKAS yang sudah terbuka atau buka halaman darurat
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const notifData = event.notification.data || {};
  const rawUrl =
    typeof notifData.url === "string" && notifData.url.startsWith("/")
      ? notifData.url
      : "/";
  const targetUrl = new URL(rawUrl, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (clientList) => {
        for (const client of clientList) {
          if (
            client.url.startsWith(self.location.origin) &&
            "focus" in client
          ) {
            try {
              await client.focus();
              client.postMessage({
                type: "VULKAS_PUSH_CLICK",
                data: notifData,
              });
              if ("navigate" in client && !client.url.startsWith(targetUrl)) {
                await client.navigate(targetUrl).catch(() => undefined);
              }
              return;
            } catch {
              // fallback ke openWindow
            }
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
      }),
  );
});
