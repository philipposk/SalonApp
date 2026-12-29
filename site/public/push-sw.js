// Shows the team's notifications and opens the admin on a tap. It caches nothing and touches no page.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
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
