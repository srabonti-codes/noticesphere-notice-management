import { clientsClaim } from "workbox-core";
import { precacheAndRoute } from "workbox-precaching";

self.skipWaiting();
clientsClaim();
precacheAndRoute(self.__WB_MANIFEST);

self.addEventListener("push", (event) => {
    let payload = {};
    try {
        payload = event.data?.json() || {};
    } catch (error) {
        console.error("Could not parse push notification payload:", error);
    }

    event.waitUntil(
        self.registration.showNotification(payload.title || "NoticeSphere", {
            body: payload.body || "There is a new campus update.",
            icon: payload.icon || "/Display/noticesphere.png",
            badge: "/Display/noticesphere.png",
            tag: payload.tag,
            data: { url: payload.url || "/notifications" },
        }),
    );
});

self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    const target = new URL(event.notification.data?.url || "/notifications", self.location.origin);
    if (target.origin !== self.location.origin) return;

    event.waitUntil(
        self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
            const existing = windows.find((client) => new URL(client.url).origin === self.location.origin);
            if (existing) {
                await existing.navigate(target.href);
                return existing.focus();
            }
            return self.clients.openWindow(target.href);
        }),
    );
});
