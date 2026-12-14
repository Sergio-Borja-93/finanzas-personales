// Cache para abrir al instante y funcionar sin internet. Subí la versión al publicar cambios.
const V = "finanzas-v6";
const FILES = ["./", "index.html", "styles.css", "db.js", "api.js", "app.js", "ajustes.js", "feedback.js", "montos.js", "manifest.json", "icon.png"];

self.addEventListener("install", e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
// Solo archivos de la app (mismo origen). El respaldo a Google va directo a la red.
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(r => {
    const copia = r.clone(); caches.open(V).then(c => c.put(e.request, copia)); return r;
  }).catch(() => caches.match(e.request)));
});
