// sw.js — オフライン動作のための Service Worker（アプリシェルをキャッシュ）。

const CACHE = 'toushi-kiritsu-v4';

// 常に最新を取りに行く（キャッシュしない）動的ファイル。
// FREDチャートのデータ/ページは更新頻度が高く、キャッシュ固着を避ける。
const NETWORK_ONLY = ['/chart.html', '/data.json', '/ism.csv'];
const ASSETS = [
  './',
  './index.html',
  './css/app.css',
  './js/app.js',
  './js/db.js',
  './js/store.js',
  './js/views.js',
  './js/calc.js',
  './js/format.js',
  './js/sample.js',
  './js/import.js',
  './manifest.webmanifest',
  './icon.svg',
  './icon-maskable.svg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Cache-first（アプリシェル）。ネットワークが無くても全機能が動く。
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  // 動的ファイルはネットワーク優先（取れなければキャッシュにフォールバック）。
  // キャッシュには保存しないので、pushした新しいdata.json/chart.htmlがすぐ反映される。
  const path = new URL(req.url).pathname;
  if (NETWORK_ONLY.some((p) => path.endsWith(p))) {
    e.respondWith(fetch(req).catch(() => caches.match(req)));
    return;
  }

  e.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          if (res && res.status === 200 && req.url.startsWith(self.location.origin)) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
    })
  );
});
