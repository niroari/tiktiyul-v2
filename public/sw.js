const CACHE = "tiktiyul-v1";
// Teacher trip pages and the files they need. Filled by src/app/teacher/[token]/offline-page.ts.
const TEACHER_CACHE = "teacher-v1";
const PRECACHE = ["/", "/offline.html"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE && k !== TEACHER_CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

function fromTeacherCache(request) {
  return caches.open(TEACHER_CACHE).then((c) => c.match(request, { ignoreVary: true }));
}

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;

  if (e.request.mode === "navigate") {
    const network = () => fetch(e.request).catch(() => caches.match("/offline.html"));
    if (url.pathname.startsWith("/teacher/")) {
      // Saved copy first: it opens instantly and can't break halfway on weak reception.
      // The page then updates its data and its saved copy whenever there is a connection.
      e.respondWith(fromTeacherCache(url.pathname).then((saved) => saved || network()));
    } else {
      e.respondWith(network());
    }
    return;
  }

  // Build files have content-hashed names, so a saved one never goes stale.
  if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(fromTeacherCache(e.request).then((saved) => saved || fetch(e.request)));
  }
});
