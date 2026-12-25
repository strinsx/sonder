/* Sonder service worker: precaches static shell assets only, never auth,
   API, HTML navigations, or server mutations. Bump CACHE_VERSION when the
   precache list or static fallback strategy changes. */
const CACHE_VERSION = "sonder-static-v2";
const PRECACHE_URLS = [
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-192.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
  "/sonder.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(PRECACHE_URLS))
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
            .filter((key) => key.startsWith("sonder-") && key !== CACHE_VERSION)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

function safeAppPath(value) {
  return typeof value === "string" &&
    value.startsWith("/") &&
    !value.startsWith("//")
    ? value
    : "/today";
}

function parsePushPayload(event) {
  const fallback = {
    title: "Sonder",
    body: "Your Commitment is waiting in Sonder.",
    url: "/today",
  };
  if (!event.data) return fallback;
  try {
    const data = event.data.json();
    if (data && typeof data === "object") {
      return {
        title:
          typeof data.title === "string" && data.title.trim()
            ? data.title
            : fallback.title,
        body:
          typeof data.body === "string" && data.body.trim()
            ? data.body
            : fallback.body,
        url: safeAppPath(data.url),
        tag: typeof data.tag === "string" ? data.tag : undefined,
      };
    }
  } catch {
    // Fall through to a plain-text payload or the safe default.
  }
  try {
    const text = event.data.text();
    if (text && text.trim()) {
      return { ...fallback, body: text.trim() };
    }
  } catch {
    // Ignore unreadable payloads and use the safe default.
  }
  return fallback;
}

self.addEventListener("push", (event) => {
  const payload = parsePushPayload(event);
  const options = {
    body: payload.body,
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    data: { url: payload.url },
  };
  if (payload.tag) options.tag = payload.tag;
  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawUrl = event.notification.data && event.notification.data.url;
  const targetPath = safeAppPath(rawUrl);
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (clients) => {
        for (const client of clients) {
          if (new URL(client.url).origin !== self.location.origin) continue;
          if ("focus" in client) {
            await client.focus();
            if ("navigate" in client && client.url !== targetUrl) {
              try {
                await client.navigate(targetUrl);
              } catch {
                // Focus still lands the Creator inside Sonder.
              }
            }
            return;
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      }),
  );
});

function isCacheableStaticRequest(request, url) {
  if (request.method !== "GET") return false;
  if (url.origin !== self.location.origin) return false;
  if (request.mode === "navigate" || request.destination === "document") {
    return false;
  }
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/auth/") ||
    url.pathname.startsWith("/_next/data/") ||
    url.pathname.startsWith("/_next/image")
  ) {
    return false;
  }
  if (
    request.headers.has("next-action") ||
    request.headers.has("Next-Action") ||
    request.headers.has("RSC")
  ) {
    return false;
  }
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/manifest.webmanifest" ||
    url.pathname === "/sonder.png" ||
    /\.(?:css|js|png|jpe?g|svg|ico|webp|woff2?)$/i.test(url.pathname)
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (!isCacheableStaticRequest(request, url)) return;

  event.respondWith(
    caches.open(CACHE_VERSION).then(async (cache) => {
      const cached = await cache.match(request);
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            cache.put(request, response.clone());
          }
          return response;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkFetch);
        return cached;
      }

      const networkResponse = await networkFetch;
      return (
        networkResponse ||
        new Response("Offline", {
          status: 503,
          statusText: "Service Unavailable",
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        })
      );
    }),
  );
});
