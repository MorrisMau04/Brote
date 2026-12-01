/* ==========================================================================
   Brote – Service worker unificado
   Cachés (C, ampliadas):
     · estatico : la app (precarga en install, "cache first").
     · medios   : fotos, carteles y videos (precarga "en lo posible", B).
     · dinamico : páginas y archivos pedidos después ("network first", máx. 40, C).
     · api      : /api/config ("stale-while-revalidate"), /api/consejos y la consulta
                  de pedidos ("network first"), para usarlos sin conexión (C).
     · lab      : respuestas del laboratorio de caché (B).
     · brote-extras y brote-notas: las llena la persona; se conservan entre versiones.
   Estrategias especiales:
     · Video: se sirve desde la copia con soporte de rangos para adelantar (B).
     · Navegación sin copia y sin red: offline.html (C).
     · Las vistas del servidor (/pedido/…, /guia) van por "network first": se ven
       actualizadas con red y se puede abrir la última copia sin conexión.
     · Laboratorio: la cabecera X-Estrategia elige entre 5 estrategias (B).
     · /api/admin y las peticiones POST/PUT/DELETE nunca se guardan.
   Push: muestra avisos con la app cerrada, abre la sección indicada y renueva
   la suscripción si el navegador la cambia (B, C).
   ========================================================================== */
const VERSION = "v12";
const ESTATICO = `brote-estatico-${VERSION}`;
const MEDIOS = `brote-medios-${VERSION}`;
const DINAMICO = `brote-dinamico-${VERSION}`;
const API = `brote-api-${VERSION}`;
const LAB = `brote-lab-${VERSION}`;
const VIGENTES = [ESTATICO, MEDIOS, DINAMICO, API, LAB];
const CONSERVAR = ["brote-extras", "brote-notas"];
const LIMITE_DINAMICO = 40;

// Rutas relativas al alcance del service worker (funciona en la raíz o en una subcarpeta)
const RAIZ = new URL(self.registration.scope).pathname;

const PRECARGA = [
  "", "index.html", "offline.html", "cache-lab.html", "pruebas.html",
  "css/estilos.css", "css/cache-lab.css", "css/pruebas.css", "css/vistas.css",
  "js/tema.js", "js/comun.js", "js/datos-huerto.js", "js/ui.js", "js/pwa.js", "js/pedidos.js", "js/huerto.js",
  "js/diario.js", "js/luz.js", "js/push.js", "js/cache.js", "js/cache-lab.js", "js/pruebas.js", "js/vistas.js",
  "manifest.webmanifest", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png",
  "img/logo.svg", "img/etapa-0.svg", "img/etapa-1.svg", "img/etapa-2.svg", "img/etapa-3.svg", "img/kit.svg",
];

const PRECARGA_MEDIOS = [
  "media/resumen.mp4", "media/germinacion.mp4", "media/plantulas.mp4",
  "media/poster-resumen.jpg", "media/poster-germinacion.jpg", "media/poster-plantulas.jpg",
  "img/galeria/kit-completo.jpg", "img/galeria/macetas-coco.jpg", "img/galeria/contenido.jpg", "img/galeria/semillas.jpg",
  "img/galeria/siembra-macetas.jpg", "img/galeria/sembrando.jpg", "img/galeria/brotes.jpg", "img/galeria/brote-nuevo.jpg",
  "img/galeria/albahaca-ventana.jpg", "img/galeria/planta.jpg", "img/galeria/herramientas.jpg", "img/galeria/cocinando.jpg",
];

/* ---------- install: precarga (caches.open + cache.addAll) ---------- */
self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const estatico = await caches.open(ESTATICO);
    await estatico.addAll(PRECARGA.map((r) => RAIZ + r));
    const medios = await caches.open(MEDIOS);
    await Promise.allSettled(PRECARGA_MEDIOS.map((r) => medios.add(RAIZ + r))); // si falla alguno, la instalación sigue
  })());
  self.skipWaiting();
});

/* ---------- activate: borra versiones viejas (caches.keys + caches.delete) ---------- */
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const nombres = await caches.keys();
    await Promise.all(nombres.filter((n) => n.startsWith("brote") && !VIGENTES.includes(n) && !CONSERVAR.includes(n)).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

/* ---------- Utilidades ---------- */
// Copia la respuesta con una cabecera extra (C: X-Desde-Cache · B: X-Origen para el laboratorio)
async function marcar(res, cabecera, valor) {
  const h = new Headers(res.headers);
  h.set(cabecera, valor);
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: h });
}
async function recortar(nombre, max) {
  const cache = await caches.open(nombre);
  const claves = await cache.keys();
  for (let i = 0; i < claves.length - max; i++) await cache.delete(claves[i]);
}
const json503 = (texto) => new Response(JSON.stringify({ error: texto }), { status: 503, headers: { "Content-Type": "application/json" } });

/* ---------- Estrategias de la app (C) ---------- */
async function cacheFirst(req, nombre) {
  const cache = await caches.open(nombre);
  const guardada = await cache.match(req, { ignoreSearch: true });
  if (guardada) return guardada;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}
async function networkFirst(req, nombre, respaldo) {
  const cache = await caches.open(nombre);
  try {
    const res = await fetch(req);
    if (res.ok) {
      await cache.put(req, res.clone());
      if (nombre === DINAMICO) recortar(DINAMICO, LIMITE_DINAMICO);
    }
    return res;
  } catch {
    const guardada = (await cache.match(req)) || (await caches.match(req, { ignoreSearch: req.mode === "navigate" }));
    if (guardada) return marcar(guardada, "X-Desde-Cache", "1");
    if (respaldo) return (await caches.match(RAIZ + respaldo)) || new Response("Sin conexión", { status: 503 });
    return json503("Sin conexión y sin copia guardada de esta consulta.");
  }
}
async function staleWhileRevalidate(req, evento, nombre = API) {
  const cache = await caches.open(nombre);
  const guardada = await cache.match(req);
  const red = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
  if (guardada) { evento.waitUntil(red); return marcar(guardada, "X-Desde-Cache", "swr"); }
  return (await red) || json503("Sin conexión.");
}

/* ---------- Video con rangos (B) ---------- */
async function conRango(req, guardada) {
  const rango = req.headers.get("range");
  if (!rango) return guardada;
  const m = /bytes=(\d*)-(\d*)/.exec(rango);
  const blob = await guardada.blob();
  const total = blob.size;
  let inicio = m && m[1] ? parseInt(m[1], 10) : 0;
  let fin = m && m[2] ? parseInt(m[2], 10) : total - 1;
  if (m && !m[1] && m[2]) { inicio = Math.max(0, total - parseInt(m[2], 10)); fin = total - 1; } // "bytes=-N"
  fin = Math.min(fin, total - 1);
  if (inicio >= total || inicio > fin) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
  return new Response(blob.slice(inicio, fin + 1), {
    status: 206,
    headers: {
      "Content-Type": guardada.headers.get("Content-Type") || "video/mp4",
      "Content-Range": `bytes ${inicio}-${fin}/${total}`,
      "Content-Length": String(fin - inicio + 1),
      "Accept-Ranges": "bytes",
    },
  });
}

/* ---------- Laboratorio de caché (B): 5 estrategias que indican de dónde salió la respuesta ---------- */
const sinCopia = () => new Response("Sin conexión y sin copia guardada", { status: 503, headers: { "X-Origen": "ninguno" } });
const LAB_ESTRATEGIAS = {
  "cache-first": async (req) => {
    const cache = await caches.open(LAB);
    const g = await cache.match(req);
    if (g) return marcar(g, "X-Origen", "cache");
    try { const res = await fetch(req); if (res.ok) cache.put(req, res.clone()); return marcar(res, "X-Origen", "red"); } catch { return sinCopia(); }
  },
  "network-first": async (req) => {
    const cache = await caches.open(LAB);
    try { const res = await fetch(req); if (res.ok) cache.put(req, res.clone()); return marcar(res, "X-Origen", "red"); }
    catch { const g = await cache.match(req); return g ? marcar(g, "X-Origen", "cache-sin-red") : sinCopia(); }
  },
  "stale-while-revalidate": async (req, evento) => {
    const cache = await caches.open(LAB);
    const g = await cache.match(req);
    const actualizar = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
    if (g) { evento.waitUntil(actualizar); return marcar(g, "X-Origen", "cache-actualizando"); }
    const res = await actualizar;
    return res ? marcar(res, "X-Origen", "red") : sinCopia();
  },
  "cache-only": async (req) => { const g = await caches.match(req); return g ? marcar(g, "X-Origen", "cache") : sinCopia(); },
  "network-only": async (req) => { try { return marcar(await fetch(req), "X-Origen", "red"); } catch { return sinCopia(); } },
};

/* ---------- fetch: elige la estrategia según la petición ---------- */
self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin || !url.pathname.startsWith(RAIZ)) return;
  const ruta = url.pathname.slice(RAIZ.length);

  if (ruta.startsWith("api/admin")) return; // datos privados: nunca se guardan

  const pedida = req.headers.get("X-Estrategia");
  if (pedida && LAB_ESTRATEGIAS[pedida]) return e.respondWith(LAB_ESTRATEGIAS[pedida](req, e));

  if (ruta === "api/config") return e.respondWith(staleWhileRevalidate(req, e));
  if (ruta === "api/consejos" || ruta.startsWith("api/pedidos/")) return e.respondWith(networkFirst(req, API));
  if (ruta.startsWith("api/")) return;

  if (ruta.endsWith(".mp4")) {
    return e.respondWith(caches.open(MEDIOS).then(async (c) => {
      const guardada = await c.match(url.pathname);
      if (guardada) return conRango(req, guardada);
      try { return await fetch(req); } catch { return new Response("Video no disponible sin conexión", { status: 503 }); }
    }));
  }

  if (req.mode === "navigate") return e.respondWith(networkFirst(req, DINAMICO, "offline.html"));
  if (PRECARGA.includes(ruta)) return e.respondWith(cacheFirst(req, ESTATICO));
  if (/^(img|icons|media)\//.test(ruta)) return e.respondWith(cacheFirst(req, MEDIOS).catch(() => new Response("", { status: 504 })));
  e.respondWith(networkFirst(req, DINAMICO));
});

/* ---------- Mensajes desde la página (C) ---------- */
self.addEventListener("message", (e) => {
  if (e.data === "saltar-espera") self.skipWaiting();
  if (e.data === "version") e.source.postMessage({ version: VERSION });
});

/* ---------- Notificaciones push ---------- */
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { cuerpo: e.data ? e.data.text() : "" }; }
  const tag = d.tag || d.etiqueta || "brote";
  e.waitUntil(
    self.registration.showNotification(d.titulo || "Brote", {
      body: d.cuerpo || "Revisa cómo va tu huerto.",
      icon: RAIZ + "icons/icon-192.png",
      badge: RAIZ + "icons/icon-192.png",
      tag,
      renotify: true, // si llega otro aviso con la misma etiqueta, vuelve a sonar (B)
      lang: "es",
      data: { url: d.url || "/" },
    })
  );
});

// Al tocar el aviso: enfoca la app abierta y la lleva a la sección; si no, la abre
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const destino = new URL((e.notification.data && e.notification.data.url) || "/", self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((ventanas) => {
      const abierta = ventanas.find((w) => new URL(w.url).origin === self.location.origin);
      if (abierta) return abierta.focus().then((c) => (c && "navigate" in c ? c.navigate(destino) : c)).catch(() => self.clients.openWindow(destino));
      return self.clients.openWindow(destino);
    })
  );
});

// El navegador renovó la suscripción: se vuelve a suscribir y se avisa al servidor conservando los avisos (B)
self.addEventListener("pushsubscriptionchange", (e) => {
  e.waitUntil((async () => {
    const r = await (await fetch(RAIZ + "api/push/clave")).json();
    const llave = r.publicKey || r.clave;
    const pad = "=".repeat((4 - (llave.length % 4)) % 4);
    const clave = Uint8Array.from(atob(llave.replace(/-/g, "+").replace(/_/g, "/") + pad), (c) => c.charCodeAt(0));
    const sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave });
    await fetch(RAIZ + "api/push/suscribir", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subscription: sub.toJSON(), endpointAnterior: e.oldSubscription && e.oldSubscription.endpoint }),
    });
  })().catch(() => {}));
});
