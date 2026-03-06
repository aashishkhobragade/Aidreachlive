// ============================================================
// AidReach Service Worker v3.0
// Offline-first cache strategy for PWA
// ============================================================

const CACHE_NAME = 'aidreach-v30';
const ASSETS = [
    './',
    './index.html',
    './landing.html',
    './main.css',
    './manifest.json',
    // Root JS (legacy + new)
    './app.js',
    './db.js',
    './voice.js',
    './i18n.js',
    './chatbot.js',
    // Config
    './config/config.js',
    // New JS modules
    './js/supabaseClient.js',
    './js/auth.js',
    './js/requests.js',
    './js/volunteers.js',
    './js/notifications.js',
    './js/map.js',
    // Services
    './services/userService.js',
    './services/requestService.js',
    './services/volunteerService.js',
    // Icons
    './icon-192.png',
    './icon-512.png'
];

self.addEventListener('install', (e) => {
    e.waitUntil(
        caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS).catch(err => {
            console.warn('[SW] Some assets failed to cache:', err);
        }))
    );
    self.skipWaiting();
});

self.addEventListener('activate', (e) => {
    e.waitUntil(
        caches.keys().then(keys =>
            Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
        )
    );
    self.clients.claim();
});

self.addEventListener('fetch', (e) => {
    // Skip Supabase API calls — always go to network
    if (e.request.url.includes('supabase.co') || e.request.url.includes('googleapis.com')) {
        e.respondWith(fetch(e.request).catch(() => new Response('{"error":"offline"}', {
            headers: { 'Content-Type': 'application/json' }
        })));
        return;
    }

    // Cache-first for all app assets
    e.respondWith(
        caches.match(e.request).then(cached => cached || fetch(e.request).then(response => {
            // Cache new resources dynamically
            if (response.ok && !e.request.url.includes('chrome-extension')) {
                const clone = response.clone();
                caches.open(CACHE_NAME).then(cache => cache.put(e.request, clone));
            }
            return response;
        }).catch(() => caches.match('./index.html')))
    );
});
