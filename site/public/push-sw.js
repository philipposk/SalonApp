// Shows the team's notifications and opens the admin on a tap. For everyone: when a page can't be reached,
// shows the salon's offline page (phone, address, try again). Every page still comes from the website,
// nothing else is kept on the device.
const KEPT = "emily-offline-1";
self.addEventListener("install", (e) => {
  self.skipWaiting();
  // A failed download here must not cost the team their notifications.
  e.waitUntil(caches.open(KEPT).then((c) => c.add(new Request("/offline.html", { cache: "reload" }))).catch(() => {}));
});
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith("emily-offline-") && name !== KEPT) await caches.delete(name);
  // The page request leaves at once, without waiting for this script to wake up.
  await self.registration.navigationPreload?.enable().catch(() => {});
  await self.clients.claim();
})()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate" || e.request.method !== "GET") return;
  e.respondWith((async () => {
    try { return (await e.preloadResponse) || (await fetch(e.request)); }
    catch (problem) {
      const page = await (await caches.open(KEPT)).match("/offline.html");
      if (page) return page;
      throw problem;
    }
  })());
});
self.addEventListener("push", (e) => {
  let m = {};
  try { m = e.data.json(); } catch { /* still show something: iPhones drop an app that stays silent */ }
  e.waitUntil(self.registration.showNotification(m.title || "Emily Nail Bar", { body: m.body || "", tag: m.tag, icon: "/icon.png", data: { url: m.url || "/admin" } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "/admin", self.location.origin).href;
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: "window" })).find((w) => new URL(w.url).pathname === "/admin");
    if (!open) return self.clients.openWindow(url);
    await open.focus();
    open.postMessage({ push: url });
  })());
});
