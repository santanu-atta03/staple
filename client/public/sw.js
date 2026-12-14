self.addEventListener("push", (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: "Staple", body: event.data.text() };
  }

  const title = payload.title || "Staple";
  const options = {
    body: payload.body || "",
    icon: payload.icon || "/staple_logo.svg",
    badge: payload.badge || "/staple_logo.svg",
    image: payload.image || undefined,
    tag: payload.tag || "staple-notif",
    data: payload.data || { url: "/notifications" },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || "/notifications";

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ("focus" in client) {
          client.focus();
          if ("navigate" in client) return client.navigate(targetUrl);
          return client;
        }
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});
