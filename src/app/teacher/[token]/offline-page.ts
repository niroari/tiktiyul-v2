// Stores the page itself (HTML + its JS, CSS and fonts) so public/sw.js can serve it without a connection.
// The student data is stored separately, by use-trip-view.ts.

const CACHE = "teacher-v1"; // keep in sync with public/sw.js
const ASSET_URL = /\/_next\/static\/[^"'\\\s<>()]+/g;

function assetListKey(path: string) {
  return `/__assets${path}`;
}

async function serviceWorkerReady(): Promise<void> {
  const registration = await navigator.serviceWorker.ready;
  // Someone who already used the site may still have a worker that doesn't know this page.
  await registration.update().catch(() => {});
  const pending = registration.installing ?? registration.waiting;
  if (!pending) return;
  await new Promise<void>((resolve, reject) => {
    const check = () => {
      if (pending.state === "activated") resolve();
      if (pending.state === "redundant") reject(new Error("service worker failed to install"));
    };
    pending.addEventListener("statechange", check);
    check();
  });
}

/**
 * Saves the current version of the page. The HTML is replaced only after every file it needs is
 * stored, so losing the connection midway leaves the previous copy working.
 */
export async function savePageForOffline(path: string): Promise<void> {
  await serviceWorkerReady();
  const cache = await caches.open(CACHE);

  async function store(url: string): Promise<Response> {
    const cached = await cache.match(url, { ignoreVary: true });
    if (cached) return cached;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    await cache.put(url, res.clone());
    return res;
  }

  const page = await fetch(path, { cache: "no-store" });
  if (!page.ok) throw new Error(`${path}: HTTP ${page.status}`);
  const html = await page.text();

  const assets = new Set(html.match(ASSET_URL) ?? []);
  await Promise.all([...assets].map(async (url) => {
    const res = await store(url);
    if (!url.split("?")[0].endsWith(".css")) return;
    const css = await res.text();
    const base = new URL(url, location.origin);
    await Promise.all([...css.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map(async ([, ref]) => {
      const file = new URL(ref, base);
      if (file.origin !== location.origin || !file.pathname.startsWith("/_next/static/")) return;
      const fileUrl = file.pathname + file.search;
      assets.add(fileUrl);
      await store(fileUrl);
    }));
  }));

  // Chunks loaded on demand don't appear in the HTML. They may belong to an older deploy, so failures are fine.
  const loaded = performance.getEntriesByType("resource")
    .map((e) => new URL(e.name))
    .filter((u) => u.origin === location.origin && u.pathname.startsWith("/_next/static/"))
    .map((u) => u.pathname + u.search);
  await Promise.all(loaded.map((url) => store(url).then(() => assets.add(url), () => {})));

  await cache.put(assetListKey(path), Response.json([...assets]));
  await cache.put(path, new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } }));
  await removeUnusedAssets(cache);
}

async function removeUnusedAssets(cache: Cache) {
  const paths = (await cache.keys()).map((r) => new URL(r.url));
  const used = new Set<string>();
  for (const url of paths.filter((u) => u.pathname.startsWith("/__assets/"))) {
    const list = (await (await cache.match(url))?.json()) as string[] | undefined;
    list?.forEach((asset) => used.add(asset));
  }
  await Promise.all(
    paths
      .filter((u) => u.pathname.startsWith("/_next/static/") && !used.has(u.pathname + u.search))
      .map((u) => cache.delete(u))
  );
}

export async function isPageSaved(path: string): Promise<boolean> {
  if (!("caches" in window) || !("serviceWorker" in navigator)) return false;
  return Boolean(await (await caches.open(CACHE)).match(path));
}
