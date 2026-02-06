const CACHE_NAME = 'cedae-vistorias-v19';

// Lista de ativos para cache offline
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './app.js',
  './style.css',
  './indexedDB.js',
  './roteiros.js',
  './manifest.json',
  './lib/tailwind.js',
  './lib/exceljs.min.js',
  './icon.png'
  // Dica: Se usar ícones externos ou Google Fonts, coloque a URL completa aqui
];

// 1. Instalação: Cacheamento agressivo
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        ASSETS_TO_CACHE.map(url => 
          cache.add(url).catch(err => console.error(`[SW] Erro ao cachear ${url}:`, err))
        )
      );
    })
  );
});

// 2. Ativação: Limpeza de lixo de versões anteriores
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.filter(cache => cache !== CACHE_NAME).map(cache => caches.delete(cache))
      );
    }).then(() => self.clients.claim())
  );
});

// 3. Estratégia Fetch: Stale-While-Revalidate (Cache primeiro, rede depois)
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith('http')) return;

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request).then((networkResponse) => {
        // Se a rede responder, atualiza o cache para a próxima vez
        if (networkResponse && networkResponse.status === 200) {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseClone));
        }
        return networkResponse;
      }).catch(() => {
        // Se falhar a rede, não faz nada, o cachedResponse já será retornado abaixo
      });

      // Retorna o que tiver no cache IMEDIATAMENTE, ou espera a rede se não houver cache
      return cachedResponse || fetchPromise;
    })
  );
});