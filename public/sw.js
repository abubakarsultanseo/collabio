const cacheName = "collabio-public-v2";
const publicFiles = [
  "/offline.html",
  "/collabio-192.png",
  "/collabio-512.png",
  "/collabio-mark.png",
];
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(cacheName).then((cache) => cache.addAll(publicFiles)),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter(
              (name) =>
                name.startsWith("collabio-public-") && name !== cacheName,
            )
            .map((name) => caches.delete(name)),
        ),
      ),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(
        async () =>
          (await caches.match("/offline.html")) ??
          new Response("Collabio is offline.", { status: 503 }),
      ),
    );
    return;
  }
  if (
    !publicFiles.includes(url.pathname) &&
    !url.pathname.startsWith("/_next/static/")
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok && response.type === "basic") {
        await cache.put(request, response.clone());
        const keys = (await cache.keys()).filter((key) =>
          new URL(key.url).pathname.startsWith("/_next/static/"),
        );
        await Promise.all(
          keys
            .slice(0, Math.max(0, keys.length - 80))
            .map((key) => cache.delete(key)),
        );
      }
      return response;
    })(),
  );
});

self.addEventListener("push", (event) => {
  let payload;
  try {
    payload = event.data?.json();
  } catch {
    return;
  }
  if (typeof payload?.title !== "string" || typeof payload.path !== "string")
    return;
  const target = new URL(payload.path, self.location.origin);
  if (
    target.origin !== self.location.origin ||
    !["/requests", "/messages"].includes(target.pathname)
  )
    return;
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      icon: "/collabio-192.png",
      tag: payload.tag,
      data: { path: target.pathname + target.search },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(
    event.notification.data?.path ?? "/requests",
    self.location.origin,
  );
  if (
    target.origin !== self.location.origin ||
    !["/requests", "/messages"].includes(target.pathname)
  )
    return;
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const exact = tabs.find((tab) => tab.url === target.href);
      if (exact) return exact.focus();
      return self.clients.openWindow(target.href);
    })(),
  );
});
