// Network first so updates show right away; the cached copy is used when offline
const CACHE = 'wall-v27';
const SHELL = ['./', './index.html', './css/app.css?v=27', './css/clean.css?v=27', './js/space.js?v=27', './js/i18n.js?v=27', './js/config.js?v=27', './js/analytics.js?v=27', './js/app.js?v=27', './js/social.js?v=27', './js/chat.js?v=27', './js/ads.js?v=27', './js/suggest.js?v=27', './js/jobs.js?v=27', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Only the site's own files are cached: the app shell and the public job data in data/.
// Everything else (Supabase profiles, chat, signed CV links, analytics, ads) goes straight
// to the network and is never stored, so nothing private stays behind on a shared computer.
function cacheable(request) {
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;
  const scope = new URL(self.registration.scope);
  const path = url.pathname.slice(scope.pathname.length);
  return path === '' || path === 'index.html' || /^(css|js|data)\/[\w.-]+$/.test(path)
    || /^(manifest\.webmanifest|icon-\d+\.png|apple-touch-icon\.png)$/.test(path);
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !cacheable(e.request)) return;
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
