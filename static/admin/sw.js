// DingDong Admin — service worker minimal (installation de l'app, pas de notifications).
"use strict";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
