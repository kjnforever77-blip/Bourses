/* 장학생 관리 — service worker
   인터넷 없이도 모든 화면이 열리도록 앱 파일(화면·글꼴·아이콘)을 저장해 둠.
   - 오프라인이면 저장된 것을 바로 씀 (기다리지 않음)
   - 글꼴·아이콘은 저장된 것 먼저
   - 화면(index.html)은 인터넷이 되면 새 버전 확인, 느리면 3초 뒤 저장된 것 사용 */
const VERSION = 'b49';
const CACHE = 'bourses-' + VERSION;
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './favicon.png', './fonts/ng-Regular.woff2', './fonts/ng-Bold.woff2', './fonts/gv.woff2'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('bourses-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
const isPageReq = (req) => req.mode === 'navigate' || /index\.html$|\/$/.test(new URL(req.url).pathname);
async function fromCache(req) {
  const cache = await caches.open(CACHE);
  return await cache.match(req, {ignoreSearch: true}) || (isPageReq(req) ? await cache.match('./index.html') || await cache.match('./') : null);
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // 글꼴·아이콘 등: 저장된 것 먼저
    if (!isPageReq(req)) {
      const hit = await cache.match(req, {ignoreSearch: true});
      if (hit) return hit;
    }
    // 오프라인: 기다리지 않고 저장된 것
    if (self.navigator && self.navigator.onLine === false) {
      const hit = await fromCache(req);
      if (hit) return hit;
    }
    const netP = fetch(req, {cache: 'no-cache'}).then(async net => {
      if (net && net.ok) {
        const page = isPageReq(req);
        const old = page ? await cache.match(req, {ignoreSearch: true}) : null;
        if (page && old) {
          const [a, b] = await Promise.all([old.clone().text(), net.clone().text()]);
          if (a !== b) { await cache.put(req, net.clone()); if (req.mode === 'navigate') await cache.put('./index.html', net.clone()); const cl = await self.clients.matchAll(); cl.forEach(c => c.postMessage('bourses-update')); return net; }
        }
        await cache.put(req, net.clone());
      }
      return net;
    });
    try {
      return await Promise.race([netP, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 3000))]);
    } catch (err) {
      e.waitUntil(netP.catch(() => {}));
      const hit = await fromCache(req);
      return hit || new Response('Hors ligne', {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
    }
  })());
});
