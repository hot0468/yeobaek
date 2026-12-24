// 앱 화면을 저장해 두어 인터넷이 없어도 열리게 한다. 연결되면 항상 새 파일을 먼저 쓴다.
const C = 'yeobaek-21';
const SHELL = ['./', 'style.css', 'config.js', 'version.js', 'js/app.js', 'js/store.js', 'js/drive.js', 'js/text.js', 'js/native.js', 'js/importer.js', 'js/inbox.js', 'js/files.js', 'js/backup.js', 'js/editions.js', 'js/twoway.js', 'js/versions.js', 'manifest.webmanifest', 'icon.svg'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), font = /^fonts\./.test(u.hostname);
  if (e.request.method !== 'GET' || (u.origin !== location.origin && !font)) return;
  e.respondWith((async () => {
    const c = await caches.open(C);
    if (font) { const hit = await c.match(e.request); if (hit) return hit; }
    try {
      const r = await fetch(e.request);
      if (r.ok || r.type === 'opaque') c.put(e.request, r.clone());
      return r;
    } catch { return (await c.match(e.request, { ignoreSearch: !font })) || (e.request.mode === 'navigate' ? c.match('./') : Response.error()); }
  })());
});
