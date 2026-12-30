// Offline-First PWA Service Worker + Web Share Target + Cross-Origin Isolation headers
const APP_CACHE = 'avanegar-app-v11';
const MODEL_CACHE = 'tinyasr-models-v1';
const OCR_MODEL_CACHE = 'khatkhan-models-v2';
const TRANSLATE_MODEL_CACHE = 'tinytranslate-models-v1';
const SHARE_CACHE = 'avanegar-share-v1';

const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
  '/fonts/Vazirmatn-Regular.woff2',
  '/fonts/Vazirmatn-Medium.woff2',
  '/fonts/Vazirmatn-Bold.woff2',
  '/fonts/Vazirmatn-ExtraBold.woff2',
  '/wasm/tinyasr.wasm',
  '/wasm/tinyasr-relaxed.wasm',
  '/wasm/tinyasr-mt.wasm',
  '/wasm/tinyasr-mt-relaxed.wasm',
];

function withIsolationHeaders(res) {
  if (!res || res.status === 0 || res.type === 'opaque') return res;
  const h = new Headers(res.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Embedder-Policy', 'require-corp');
  if (!h.has('Cross-Origin-Resource-Policy')) {
    h.set('Cross-Origin-Resource-Policy', 'cross-origin');
  }
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers: h,
  });
}

self.addEventListener('install', (ev) => {
  ev.waitUntil(
    (async () => {
      const cache = await caches.open(APP_CACHE);
      await Promise.allSettled(
        CORE_ASSETS.map(async (url) => {
          try {
            const res = await fetch(url, { cache: 'reload' });
            if (res.ok) await cache.put(url, res);
          } catch {
            // Skip unavailable assets during dev
          }
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(
            (k) =>
              k !== APP_CACHE &&
              k !== MODEL_CACHE &&
              k !== OCR_MODEL_CACHE &&
              k !== TRANSLATE_MODEL_CACHE &&
              k !== SHARE_CACHE
          )
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  const url = new URL(req.url);

  // Web Share Target handler: receive voice/video/image/PDF shared from Telegram or other apps
  if (req.method === 'POST' && url.origin === self.location.origin && url.pathname === '/share-target') {
    ev.respondWith(
      (async () => {
        try {
          const formData = await req.formData();
          const cache = await caches.open(SHARE_CACHE);
          const keys = await cache.keys();
          await Promise.all(keys.map((k) => cache.delete(k)));

          const files = formData.getAll('media').filter((v) => v instanceof File && v.size > 0);
          const sharedText = [formData.get('title'), formData.get('text'), formData.get('url')]
            .filter((v) => typeof v === 'string' && v.trim())
            .join('\n')
            .trim();

          const manifest = [];
          for (let i = 0; i < files.length; i++) {
            const f = files[i];
            const key = `/__shared_file_${i}`;
            await cache.put(
              key,
              new Response(f, {
                headers: {
                  'Content-Type': f.type || 'application/octet-stream',
                  'X-File-Name': encodeURIComponent(f.name || `shared-${i}`),
                },
              })
            );
            manifest.push({ key, name: f.name || `shared-${i}`, type: f.type || '' });
          }

          await cache.put(
            '/__shared_meta',
            new Response(JSON.stringify({ files: manifest, text: sharedText }), {
              headers: { 'Content-Type': 'application/json' },
            })
          );
        } catch {
          // Ignore malformed share payloads
        }
        return Response.redirect('/?shared=1', 303);
      })()
    );
    return;
  }

  if (req.method !== 'GET') return;
  if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (url.origin === self.location.origin && url.pathname.startsWith('/cdn-models/')) return;

  // 1a) TinyASR Model files: Cache-First
  const isModel =
    (url.origin === self.location.origin && url.pathname.startsWith('/models/')) ||
    (url.hostname === 'dkaraush.github.io' && url.pathname.includes('/tinyasr/models/'));

  if (isModel) {
    ev.respondWith(
      (async () => {
        const cache = await caches.open(MODEL_CACHE);
        const cached = await cache.match(req);
        if (cached) return withIsolationHeaders(cached);
        const net = await fetch(req);
        if (net.ok) cache.put(req, net.clone()).catch(() => {});
        return withIsolationHeaders(net);
      })()
    );
    return;
  }

  // 1b) Khatkhan OCR models: Cache-First
  const isOcrModel =
    (url.origin === self.location.origin && url.pathname.startsWith('/ocr-models/')) ||
    (url.hostname === 'huggingface.co' && url.pathname.includes('/RezaRoustaei/khatkhan/'));

  if (isOcrModel) {
    ev.respondWith(
      (async () => {
        const cache = await caches.open(OCR_MODEL_CACHE);
        const cached = await cache.match(req);
        if (cached) return withIsolationHeaders(cached);
        const net = await fetch(req);
        if (net.ok) cache.put(req, net.clone()).catch(() => {});
        return withIsolationHeaders(net);
      })()
    );
    return;
  }

  // 1c) TinyTranslate packs: Cache-First
  const isTranslateModel =
    (url.origin === self.location.origin && url.pathname.startsWith('/translate-models/')) ||
    (url.hostname === 'dkaraush.github.io' && url.pathname.includes('/tinytranslate/models/'));

  if (isTranslateModel) {
    ev.respondWith(
      (async () => {
        const cache = await caches.open(TRANSLATE_MODEL_CACHE);
        const cached = await cache.match(req);
        if (cached) return withIsolationHeaders(cached);
        const net = await fetch(req);
        if (net.ok) cache.put(req, net.clone()).catch(() => {});
        return withIsolationHeaders(net);
      })()
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // 2) HTML navigation: Network-First with Offline Cache fallback
  if (req.mode === 'navigate') {
    ev.respondWith(
      (async () => {
        const cache = await caches.open(APP_CACHE);
        try {
          const net = await fetch(req);
          if (net.ok) {
            cache.put('/', net.clone()).catch(() => {});
            cache.put('/index.html', net.clone()).catch(() => {});
          }
          return withIsolationHeaders(net);
        } catch {
          const fallback = (await cache.match('/index.html')) || (await cache.match('/'));
          if (fallback) return withIsolationHeaders(fallback);
          return new Response('آفلاین هستید و نسخه کش‌شده یافت نشد.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        }
      })()
    );
    return;
  }

  // 3) Static assets: Cache-First
  ev.respondWith(
    (async () => {
      const cache = await caches.open(APP_CACHE);
      const cached = await cache.match(req);
      if (cached) return withIsolationHeaders(cached);

      const net = await fetch(req);
      if (net.ok && !url.pathname.startsWith('/@vite') && !url.pathname.startsWith('/src/')) {
        cache.put(req, net.clone()).catch(() => {});
      }
      return withIsolationHeaders(net);
    })()
  );
});
