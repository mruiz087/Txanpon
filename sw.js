// Service Worker para PWA - Funcionalidad offline-first
// Rutas relativas al directorio del SW (compatible con GitHub Pages /Txanpon/)
const CACHE_NAME = 'txanpon-v1.7.0';
const STATIC_CACHE = 'txanpon-static-v1.7.0';
const DYNAMIC_CACHE = 'txanpon-dynamic-v1.7.0';

const APP_BASE = new URL('./', self.location.href);

function appUrl(path) {
    const clean = String(path || '').replace(/^\//, '');
    return new URL(clean || './', APP_BASE).href;
}

// Archivos estáticos que deben cachearse (relativos al SW)
const STATIC_ASSETS = [
    './',
    './index.html',
    './manifest.json',
    './favicon.ico',
    './css/app.css',
    './vendor/lucide.min.js',
    './vendor/chart.umd.min.js',
    './vendor/pdf.min.js',
    './vendor/pdf.worker.min.js',
    './vendor/fonts/fonts.css',
    './vendor/fonts/dm-sans-italic-400-700-latin-ext.woff2',
    './vendor/fonts/dm-sans-italic-400-700-latin.woff2',
    './vendor/fonts/dm-sans-normal-400-700-latin-ext.woff2',
    './vendor/fonts/dm-sans-normal-400-700-latin.woff2',
    './vendor/fonts/jetbrains-mono-normal-400-latin-ext.woff2',
    './vendor/fonts/jetbrains-mono-normal-400-latin.woff2',
    './vendor/fonts/plus-jakarta-sans-normal-500-latin-ext.woff2',
    './vendor/fonts/plus-jakarta-sans-normal-500-latin.woff2',
    './js/database.js',
    './js/encryption.js',
    './js/categories.js',
    './js/math-input.js',
    './js/tax-engine.js',
    './js/payroll.js',
    './js/rental.js',
    './js/accounts.js',
    './js/google-config.js',
    './js/drive-sync.js',
    './js/tolls.js',
    './js/demo-data.js',
    './js/app.js',
    './js/ui.js',
    './js/backup.js',
    './js/main.js',
    './icons/icon-192x192.png',
    './icons/icon-512x512.png'
];

// Instalación del Service Worker
self.addEventListener('install', (event) => {
    console.log('Service Worker: Instalando...');
    
    event.waitUntil(
        caches.open(STATIC_CACHE)
            .then(async (cache) => {
                console.log('Service Worker: Cacheando archivos estáticos');
                await Promise.allSettled(STATIC_ASSETS.map(url => cache.add(url)));
            })
            .then(() => {
                console.log('Service Worker: Instalación completada');
                return self.skipWaiting();
            })
            .catch((error) => {
                console.error('Service Worker: Error en instalación:', error);
            })
    );
});

// Activación del Service Worker
self.addEventListener('activate', (event) => {
    console.log('Service Worker: Activando...');
    
    event.waitUntil(
        caches.keys()
            .then((cacheNames) => {
                return Promise.all(
                    cacheNames.map((cacheName) => {
                        if (cacheName !== STATIC_CACHE && cacheName !== DYNAMIC_CACHE) {
                            console.log('Service Worker: Eliminando cache antiguo:', cacheName);
                            return caches.delete(cacheName);
                        }
                    })
                );
            })
            .then(() => {
                console.log('Service Worker: Activación completada');
                return self.clients.claim();
            })
    );
});

// Estrategia de cache: Network First para datos, Cache First para estáticos
self.addEventListener('fetch', (event) => {
    const { request } = event;
    const url = new URL(request.url);
    
    // Ignorar peticiones de Chrome Extension
    if (url.protocol === 'chrome-extension:') {
        return;
    }
    
    // Estrategia para HTML y scripts de la app (Network First, siempre al día)
    if (isAppData(request)) {
        event.respondWith(
            fetch(request)
                .then((response) => {
                    if (response.ok) {
                        const responseClone = response.clone();
                        caches.open(DYNAMIC_CACHE)
                            .then((cache) => {
                                cache.put(request, responseClone);
                            });
                    }
                    return response;
                })
                .catch(async () => {
                    const cached = await caches.match(request, { ignoreSearch: true });
                    if (cached) return cached;
                    if (request.destination === 'document') {
                        return caches.match(appUrl('index.html'), { ignoreSearch: true });
                    }
                    return undefined;
                })
        );
        return;
    }

    // Estrategia para archivos estáticos externos / imágenes (Cache First)
    if (isStaticAsset(request)) {
        event.respondWith(
            caches.match(request, { ignoreSearch: true })
                .then((response) => {
                    if (response) {
                        return response;
                    }
                    
                    return fetch(request)
                        .then((response) => {
                            if (response.ok) {
                                const responseClone = response.clone();
                                caches.open(STATIC_CACHE)
                                    .then((cache) => {
                                        cache.put(request, responseClone);
                                    });
                            }
                            return response;
                        })
                        .catch(() => {
                            if (request.destination === 'document') {
                                return caches.match(appUrl('index.html'), { ignoreSearch: true });
                            }
                        });
                })
        );
        return;
    }
    
    // Estrategia para peticiones de Google Drive API (Network Only)
    if (isGoogleDriveAPI(request)) {
        event.respondWith(
            fetch(request)
                .catch((error) => {
                    console.error('Service Worker: Error en petición a Google Drive:', error);
                    return new Response(
                        JSON.stringify({ error: 'Sin conexión a Google Drive' }),
                        {
                            status: 503,
                            headers: { 'Content-Type': 'application/json' }
                        }
                    );
                })
        );
        return;
    }
    
    // Para otras peticiones, usar Network First con fallback a cache
    event.respondWith(
        fetch(request)
            .then((response) => {
                if (!response.ok) {
                    return response;
                }
                
                const responseClone = response.clone();
                caches.open(DYNAMIC_CACHE)
                    .then((cache) => {
                        cache.put(request, responseClone);
                    });
                
                return response;
            })
            .catch(() => {
                return caches.match(request, { ignoreSearch: true });
            })
    );
});

// Determinar si es un asset estático (excluyendo scripts locales de /js/)
function isStaticAsset(request) {
    if (request.url.includes('/js/')) return false;
    return request.destination === 'script' ||
           request.destination === 'style' ||
           request.destination === 'image' ||
           request.destination === 'font' ||
           request.url.includes('/css/') ||
           request.url.includes('/vendor/') ||
           request.url.endsWith('/manifest.json') ||
           request.url.includes('manifest.json');
}

// Determinar si son datos o código local de la aplicación
function isAppData(request) {
    return request.url.includes('/js/') ||
           request.url.includes('/api/') ||
           request.destination === 'document';
}

// Determinar si es petición a Google Drive API
function isGoogleDriveAPI(request) {
    return request.url.includes('googleapis.com') ||
           request.url.includes('accounts.google.com');
}

// Sincronización en background
self.addEventListener('sync', (event) => {
    console.log('Service Worker: Evento de sincronización:', event.tag);
    
    if (event.tag === 'background-sync') {
        event.waitUntil(doBackgroundSync());
    }
});

// Realizar sincronización en background
async function doBackgroundSync() {
    try {
        // Obtener datos pendientes de IndexedDB
        const pendingData = await getPendingSyncData();
        
        if (pendingData.length > 0) {
            // Intentar sincronizar con Google Drive
            for (const data of pendingData) {
                try {
                    await syncData(data);
                    await removePendingSyncData(data.id);
                } catch (error) {
                    console.error('Error sincronizando dato:', error);
                }
            }
        }
        
        // Notificar a todos los clientes
        const clients = await self.clients.matchAll();
        clients.forEach(client => {
            client.postMessage({
                type: 'SYNC_COMPLETED',
                timestamp: Date.now()
            });
        });
        
    } catch (error) {
        console.error('Error en sincronización background:', error);
    }
}

// Obtener datos pendientes de sincronización
async function getPendingSyncData() {
    // Implementar lógica para obtener datos de IndexedDB
    return [];
}

// Eliminar datos pendientes de sincronización
async function removePendingSyncData(id) {
    // Implementar lógica para eliminar datos de IndexedDB
}

// Sincronizar datos específicos
async function syncData(data) {
    // Implementar lógica de sincronización con Google Drive
    console.log('Sincronizando dato:', data);
}

// Manejo de notificaciones push
self.addEventListener('push', (event) => {
    console.log('Service Worker: Notificación push recibida');
    
    const options = {
        body: 'Tienes nuevos datos financieros para revisar',
        icon: appUrl('icons/icon-192x192.png'),
        vibrate: [100, 50, 100],
        data: {
            dateOfArrival: Date.now(),
            primaryKey: 1
        },
        actions: [
            {
                action: 'explore',
                title: 'Ver detalles'
            },
            {
                action: 'close',
                title: 'Cerrar'
            }
        ]
    };
    
    event.waitUntil(
        self.registration.showNotification('Txanpon · Finanzas Bizkaia', options)
    );
});

// Manejo de clics en notificaciones
self.addEventListener('notificationclick', (event) => {
    console.log('Service Worker: Notificación clickeada');
    
    event.notification.close();
    
    if (event.action === 'explore') {
        // Abrir la aplicación
        event.waitUntil(
            clients.openWindow(APP_BASE.href)
        );
    } else if (event.action === 'close') {
        // Cerrar notificación
        event.notification.close();
    } else {
        // Acción por defecto: abrir aplicación
        event.waitUntil(
            clients.matchAll()
                .then((clientList) => {
                    const base = APP_BASE.href;
                    for (const client of clientList) {
                        if (client.url.startsWith(base) && 'focus' in client) {
                            return client.focus();
                        }
                    }
                    if (clients.openWindow) {
                        return clients.openWindow(base);
                    }
                })
        );
    }
});

// Manejo de mensajes desde la aplicación
self.addEventListener('message', (event) => {
    console.log('Service Worker: Mensaje recibido:', event.data);
    
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
    
    if (event.data && event.data.type === 'CACHE_URLS') {
        event.waitUntil(
            caches.open(DYNAMIC_CACHE)
                .then((cache) => {
                    return cache.addAll(event.data.urls);
                })
        );
    }
});

// Limpieza periódica de cache
self.addEventListener('periodicsync', (event) => {
    console.log('Service Worker: Sincronización periódica:', event.tag);
    
    if (event.tag === 'cleanup-cache') {
        event.waitUntil(cleanupCache());
    }
});

// Limpiar cache antiguo
async function cleanupCache() {
    try {
        const cacheNames = await caches.keys();
        const oldCaches = cacheNames.filter(name => 
            name !== STATIC_CACHE && name !== DYNAMIC_CACHE
        );
        
        await Promise.all(
            oldCaches.map(name => caches.delete(name))
        );
        
        console.log('Service Worker: Cache limpiado');
    } catch (error) {
        console.error('Service Worker: Error limpiando cache:', error);
    }
}

// Estrategia de actualización de cache
async function updateCache(request) {
    try {
        const response = await fetch(request);
        
        if (response.ok) {
            const cache = await caches.open(DYNAMIC_CACHE);
            cache.put(request, response.clone());
        }
        
        return response;
    } catch (error) {
        console.error('Service Worker: Error actualizando cache:', error);
        throw error;
    }
}

// Verificar conexión a internet
function isOnline() {
    return navigator.onLine;
}

// Obtener versión del cache
async function getCacheVersion() {
    return { version: CACHE_NAME };
}

console.log('Service Worker: Cargado correctamente');
