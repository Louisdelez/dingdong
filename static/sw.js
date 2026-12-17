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
  // Android : réponse directe depuis la notification, sans ouvrir l'app.
  if (isRing) {
    options.actions = [
      { action: "arriving", title: "J'arrive" },
      { action: "absent", title: "Je ne suis pas là" },
    ];
  }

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
  if (data.kind === "ring" && (event.action === "arriving" || event.action === "absent")) {
    event.waitUntil((async () => {
      const res = await fetch(`/api/me/rings/${data.id}/reply`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: event.action }),
      }).catch(() => null);
      if (!res || !res.ok) await self.clients.openWindow(`/app?ring=${data.id}`);
    })());
    return;
  }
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
