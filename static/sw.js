// DingDong — service worker : réception des notifications push.
"use strict";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "DingDong", body: event.data ? event.data.text() : "" };
  }
  const isRing = data.kind === "ring";
  const options = {
    body: data.body || "",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    tag: isRing ? `ring-${data.id}` : "dingdong-test",
    renotify: true,
    requireInteraction: isRing,
    vibrate: isRing ? [400, 150, 400, 150, 800] : [200],
    timestamp: data.at ? Date.parse(data.at) : Date.now(),
    data,
  };

  event.waitUntil((async () => {
    await self.registration.showNotification(data.title || "On sonne à la porte", options);
    // App ouverte : elle joue la sonnerie choisie et affiche l'alerte plein écran.
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    windows.forEach((client) => client.postMessage({ type: "dingdong", payload: data }));
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const target = data.kind === "ring" ? `/app?ring=${data.id}` : "/app";
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find((c) => new URL(c.url).pathname.startsWith("/app") || new URL(c.url).pathname === "/");
    if (existing) {
      await existing.focus();
      if (data.kind === "ring") existing.postMessage({ type: "dingdong", payload: data });
      return;
    }
    await self.clients.openWindow(target);
  })());
});
