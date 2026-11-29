// Minimal service worker: cache static assets, network-first for pages (never caches API/auth/actions).
const CACHE = "amigo-secreto-v3";
// in local development nothing is cached (the SW only runs there for testing notifications)
const DEV = self.location.hostname === "localhost" || self.location.hostname === "127.0.0.1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (DEV || req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            // clone right away: once the page starts reading `res`, its body can't be cloned anymore
            if (res.ok) {
              const copy = res.clone();
              event.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)));
            }
            return res;
          }),
      ),
    );
    return;
  }

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(
        () =>
          new Response(
            '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:sans-serif;background:#1a4fa0;color:#fff;display:grid;place-items:center;height:100vh;text-align:center"><div><h1>Sem conexão</h1><p>Conecte-se à internet para ver seu amigo secreto.</p></div>',
            { headers: { "Content-Type": "text/html; charset=utf-8" } },
          ),
      ),
    );
  }
});

// Push notifications (sent by the server with web-push; payload: { title, body, url, tag })
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Amigo Secreto", {
      body: data.body || "",
      // big picture: the app icon; badge: its white silhouette for the Android status bar
      // (without a badge Android shows the browser's icon there)
      icon: "/icons/192",
      badge: "/icons/badge",
      tag: data.tag,
      renotify: !!data.tag,
      lang: "pt-BR",
      data: { url: data.url || "/" },
    }),
  );
});

// Tapping a notification opens its page (reusing an open app window when there is one).
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const same = list.find((c) => c.url === url);
      if (same) return same.focus();
      const any = list.find((c) => "navigate" in c);
      if (any) return any.navigate(url).then((c) => (c || any).focus());
      return self.clients.openWindow(url);
    }),
  );
});
