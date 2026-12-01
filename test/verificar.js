/* ==========================================================================
   Brote – Verificación automática del servidor (sin dependencias extra)
   Uso: npm run verificar
   Basada en las pruebas de B, adaptadas a la app unificada y ampliadas con
   las funciones de A (límites, cabeceras) y C (consejos, formato de suscripción de C).
   Usa bases de datos temporales; no toca data/brote.db.
   ========================================================================== */
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const crypto = require("crypto");

const { leerConfig } = require("../src/config");
const { crearApp } = require("../src/app");
const wp = require("../src/webpush");
const datos = require("../public/js/datos-huerto");

const raiz = path.join(__dirname, "..", "public");
const CLAVE = "clave-de-prueba";
const configPrueba = (extra = {}) => leerConfig({
  DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "brote-test-")),
  ADMIN_KEY: CLAVE, PUSH_ALLOW_ANY: "1", RATE_LIMIT: "0", AVISOS_CADA_MS: "3600000", ...extra,
});

let ok = 0, fallos = 0;
const prueba = async (nombre, fn) => {
  try { await fn(); ok++; console.log("  ✔ " + nombre); }
  catch (e) { fallos++; console.log("  ✘ " + nombre + "\n      " + (e && e.message)); }
};
const afirma = (c, m) => { if (!c) throw new Error(m || "falló la comprobación"); };
const igual = (a, b, m) => afirma(a === b, `${m || "valores distintos"}: se esperaba ${JSON.stringify(b)} y llegó ${JSON.stringify(a)}`);
const leer = (r) => fs.readFileSync(path.join(raiz, r), "utf8");

/* ----- Dispositivo simulado: genera sus llaves y descifra lo que recibe ----- */
function dispositivo(endpoint) {
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  const auth = crypto.randomBytes(16);
  return {
    sub: { endpoint, keys: { p256dh: wp.b64(ecdh.getPublicKey()), auth: wp.b64(auth) } },
    descifrar(body) {
      const salt = body.subarray(0, 16), idlen = body[20];
      const asPub = body.subarray(21, 21 + idlen), cifrado = body.subarray(21 + idlen);
      const ua = ecdh.getPublicKey();
      const ikm = Buffer.from(crypto.hkdfSync("sha256", ecdh.computeSecret(asPub), auth, Buffer.concat([Buffer.from("WebPush: info\0"), ua, asPub]), 32));
      const cek = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
      const nonce = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
      const d = crypto.createDecipheriv("aes-128-gcm", cek, nonce);
      d.setAuthTag(cifrado.subarray(-16));
      const plano = Buffer.concat([d.update(cifrado.subarray(0, -16)), d.final()]);
      afirma(plano[plano.length - 1] === 2, "falta el delimitador de relleno");
      return JSON.parse(plano.subarray(0, -1).toString());
    },
  };
}

/* ----- Servicio de push simulado (lo que en producción es FCM, Mozilla o Apple) ----- */
const recibidos = [];
const servicioPush = http.createServer((req, res) => {
  const trozos = [];
  req.on("data", (t) => trozos.push(t));
  req.on("end", () => {
    recibidos.push({ ruta: req.url, cabeceras: req.headers, cuerpo: Buffer.concat(trozos) });
    res.statusCode = req.url.startsWith("/gone") ? 410 : 201;
    res.end();
  });
});
const esperar = async (cond, ms = 3000) => { const t = Date.now(); while (!cond()) { if (Date.now() - t > ms) throw new Error("tiempo agotado esperando el aviso"); await new Promise((r) => setTimeout(r, 25)); } };

(async () => {
  const config = configPrueba();
  const { app, db, avisos, cerrar } = await crearApp(config);
  await new Promise((r) => servicioPush.listen(0, "127.0.0.1", r));
  const servidor = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${servidor.address().port}`;
  const pushUrl = (n) => `http://127.0.0.1:${servicioPush.address().port}/${n}`;
  const api = async (metodo, ruta, cuerpo, cab = {}, b = base) => {
    const r = await fetch(b + ruta, { method: metodo, headers: { "Content-Type": "application/json", ...cab }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    return { status: r.status, datos: await r.json().catch(() => ({})), cabeceras: r.headers };
  };
  const admin = { "x-admin-key": CLAVE };
  const n = async (sql, args) => Number((await db.get(sql, args)).n);

  console.log("\n1. Archivos de la PWA");
  await prueba("El manifest es válido (nombre, rutas, standalone, íconos 192 y 512, atajos)", () => {
    const m = JSON.parse(leer("manifest.webmanifest"));
    afirma(m.name && m.short_name && m.start_url && m.scope && m.id, "faltan nombre o rutas");
    igual(m.display, "standalone", "display");
    for (const t of ["192x192", "512x512"]) {
      const ic = m.icons.find((i) => i.sizes === t);
      afirma(ic && fs.existsSync(path.join(raiz, ic.src)), "falta el ícono " + t);
    }
    afirma(m.shortcuts.length >= 3 && m.screenshots.every((s) => fs.existsSync(path.join(raiz, s.src))), "atajos o capturas");
  });
  await prueba("index.html enlaza manifest, viewport, theme-color y todos los módulos", () => {
    const h = leer("index.html");
    for (const t of ['rel="manifest"', 'name="viewport"', 'name="theme-color"']) afirma(h.includes(t), "falta " + t);
    for (const m of ["tema", "comun", "datos-huerto", "ui", "pwa", "pedidos", "huerto", "diario", "luz", "push", "cache"]) {
      afirma(h.includes(`js/${m}.js`), "falta js/" + m + ".js");
      afirma(fs.existsSync(path.join(raiz, `js/${m}.js`)), "no existe js/" + m + ".js");
    }
  });
  await prueba("Ninguna página usa scripts en línea (lo exige la política de contenido)", () => {
    for (const p of ["index.html", "admin.html", "cache-lab.html", "pruebas.html", "offline.html"]) {
      const h = leer(p);
      afirma(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(h), p + " tiene un <script> en línea");
      afirma(!/\son(click|load|change|submit)=/i.test(h), p + " tiene un manejador en línea");
    }
  });
  await prueba("No hay identificadores repetidos en index.html", () => {
    const ids = [...leer("index.html").matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    const rep = ids.filter((x, i) => ids.indexOf(x) !== i);
    afirma(!rep.length, "repetidos: " + rep.join(", "));
  });
  await prueba("El service worker maneja install, activate, fetch, message, push, notificationclick y pushsubscriptionchange", () => {
    const sw = leer("sw.js");
    for (const e of ["install", "activate", "fetch", "message", "push", "notificationclick", "pushsubscriptionchange"]) afirma(sw.includes(`addEventListener("${e}"`), "falta " + e);
  });
  await prueba("Todos los archivos que el service worker guarda en caché existen", () => {
    const sw = leer("sw.js");
    const lista = (nombre) => JSON.parse(sw.match(new RegExp(`const ${nombre} = (\\[[\\s\\S]*?\\]);`))[1].replace(/,\s*\]/, "]"));
    const rutas = [...lista("PRECARGA"), ...lista("PRECARGA_MEDIOS")].filter(Boolean);
    afirma(rutas.length >= 40, "no se leyó la lista de caché");
    for (const r of rutas) afirma(fs.existsSync(path.join(raiz, r)), "no existe " + r);
  });
  await prueba("Laboratorio (B) y panel (C) de caché usan los 12 métodos de la API Cache", () => {
    const codigo = leer("sw.js") + leer("js/cache-lab.js") + leer("js/cache.js");
    const metodos = { "caches.open": /caches\.open\(/, "caches.has": /caches\.has\(/, "caches.keys": /caches\s*\.keys\(/, "caches.match": /caches\.match\(/, "caches.delete": /caches\.delete\(/, "cache.addAll": /\.addAll\(/, "cache.add": /\bcache\.add\(/, "cache.put": /\.put\(/, "cache.match": /cache\.match\(/, "cache.matchAll": /\.matchAll\(/, "cache.keys": /cache\.keys\(/, "cache.delete": /cache\.delete\(/ };
    for (const [m, re] of Object.entries(metodos)) afirma(re.test(codigo), "no se usa " + m);
    afirma(fs.existsSync(path.join(raiz, "data/frases.json")), "falta data/frases.json (recurso del laboratorio)");
    afirma(leer("index.html").includes("cache-lab.html"), "falta el enlace al laboratorio");
  });
  await prueba("El servidor entrega manifest, sw.js y páginas con el tipo correcto", async () => {
    for (const [ruta, tipo] of [["/manifest.webmanifest", "manifest"], ["/sw.js", "javascript"], ["/", "html"], ["/admin.html", "html"], ["/pruebas.html", "html"], ["/cache-lab.html", "html"], ["/offline.html", "html"], ["/data/frases.json", "json"]]) {
      const r = await fetch(base + ruta);
      afirma(r.ok && r.headers.get("content-type").includes(tipo), `${ruta} → ${r.status} ${r.headers.get("content-type")}`);
    }
    igual((await fetch(base + "/sw.js")).headers.get("cache-control"), "no-cache", "sw.js sin caché HTTP");
  });
  await prueba("Cabeceras de seguridad: política de contenido, nosniff, sin marcos", async () => {
    const r = await fetch(base + "/");
    afirma((r.headers.get("content-security-policy") || "").includes("script-src 'self'"), "CSP");
    igual(r.headers.get("x-content-type-options"), "nosniff", "nosniff");
    igual(r.headers.get("x-frame-options"), "DENY", "marcos");
    igual(r.headers.get("x-powered-by"), null, "x-powered-by oculto");
  });
  await prueba("Con FORCE_HTTPS=1 redirige HTTP a HTTPS y activa HSTS (B)", async () => {
    config.forzarHttps = true;
    const r = await fetch(base + "/", { redirect: "manual", headers: { "x-forwarded-proto": "http", host: "brote.example" } });
    const s = await fetch(base + "/", { headers: { "x-forwarded-proto": "https" } });
    config.forzarHttps = false;
    igual(r.status, 301, "estado"); afirma((r.headers.get("location") || "").startsWith("https://"), "Location");
    afirma((s.headers.get("strict-transport-security") || "").includes("max-age"), "HSTS");
  });
  await prueba("Rutas de API desconocidas responden JSON 404", async () => {
    const r = await api("GET", "/api/no-existe");
    igual(r.status, 404, "estado"); afirma(r.datos.error, "mensaje");
  });

  console.log("\n2. Configuración y datos compartidos");
  await prueba("En producción exige una ADMIN_KEY fuerte; en local genera una temporal (A + B/C)", () => {
    let error = null;
    try { leerConfig({ NODE_ENV: "production", ADMIN_KEY: "brote1234" }); } catch (e) { error = e; }
    afirma(error, "debió rechazar brote1234 en producción");
    const c = leerConfig({ ADMIN_KEY: "" });
    afirma(c.adminKeyGenerada && c.adminKey.length >= 12, "clave temporal");
  });
  await prueba("Catálogo del huerto: 3 hierbas, 9 síntomas con prevención, pasos de la guía escalados", () => {
    igual(Object.keys(datos.HIERBAS).length, 3, "hierbas");
    igual(datos.SINTOMAS.length, 9, "síntomas");
    afirma(datos.SINTOMAS.every((s) => s.causas.length && s.acciones.length && s.evitar), "cada síntoma con causas, acciones y prevención");
    igual(datos.pasoGuia(0, 45), 0, "siembra"); igual(datos.pasoGuia(45, 45), 14, "cosecha");
    igual(datos.pasoGuia(90, 45), 14, "después de la cosecha"); igual(datos.pasoGuia(5, 14), 5, "comportamiento de C");
    igual(datos.pasoGuia(-2, 45), null, "por sembrar");
  });

  console.log("\n3. Protocolo Web Push");
  await prueba("El cifrado coincide con el vector de prueba del RFC 8291 (apéndice A)", () => {
    const cuerpo = wp.cifrar("When I grow up, I want to be a watermelon",
      "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", "BTBZMqHH6r4Tts7J_aSIgg",
      { asPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", salt: "DGv6ra1nlYgDCS1FRnbzlw" });
    igual(wp.b64(cuerpo), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN", "cuerpo cifrado");
  });
  await prueba("Un mensaje cifrado por el servidor lo descifra el dispositivo (ida y vuelta)", () => {
    const d = dispositivo("http://x");
    const m = { titulo: "Prueba ñandú 🌱", cuerpo: "acentos y emoji" };
    igual(JSON.stringify(d.descifrar(wp.cifrar(JSON.stringify(m), d.sub.keys.p256dh, d.sub.keys.auth))), JSON.stringify(m), "mensaje");
  });
  await prueba("La llave VAPID es un punto P-256 de 65 bytes y se guarda en la base (sobrevive reinicios)", async () => {
    const { status, datos: d } = await api("GET", "/api/push/clave");
    igual(status, 200, "estado");
    igual(d.publicKey, d.clave, "formatos de B y C");
    const k = wp.deB64(d.publicKey);
    afirma(k.length === 65 && k[0] === 4, "formato de llave");
    const fila = await db.get("SELECT Valor FROM Configuracion WHERE Clave='vapid'");
    igual(JSON.parse(fila.Valor).publicKey, d.publicKey, "llave en la tabla Configuracion");
  });
  await prueba("Solo acepta servicios de push conocidos (protección SSRF de B)", () => {
    const valido = wp.crearValidador({ cualquiera: false, extra: ["push.ejemplo.mx"] });
    afirma(!valido("https://evil.example.com/x"), "dominio ajeno");
    afirma(!valido("http://127.0.0.1:22/x"), "http local");
    afirma(valido("https://fcm.googleapis.com/fcm/send/abc"), "FCM");
    afirma(valido("https://updates.push.services.mozilla.com/wpush/v2/x"), "Mozilla");
    afirma(valido("https://web.push.apple.com/x"), "Apple");
    afirma(valido("https://a.push.ejemplo.mx/x"), "dominio extra configurado");
  });

  console.log("\n4. API de suscripción (formatos de B y C)");
  const disp = dispositivo(pushUrl("push/dispositivo-1"));
  await prueba("Rechaza suscripciones con llaves inválidas", async () => {
    igual((await api("POST", "/api/push/suscribir", { subscription: { endpoint: disp.sub.endpoint, keys: { p256dh: "abc", auth: "abc" } } })).status, 400, "llaves malas");
  });
  await prueba("Guarda la suscripción (formato B) y evita duplicados", async () => {
    igual((await api("POST", "/api/push/suscribir", { subscription: disp.sub, tz: 360 })).status, 201, "alta");
    igual((await api("POST", "/api/push/suscribir", { subscription: disp.sub })).status, 201, "repetida");
    igual(await n("SELECT COUNT(*) n FROM Suscripciones WHERE Endpoint=?", [disp.sub.endpoint]), 1, "filas");
  });
  await prueba("La notificación de prueba llega cifrada, con VAPID válido y se descifra", async () => {
    recibidos.length = 0;
    const r = await api("POST", "/api/push/prueba", { endpoint: disp.sub.endpoint });
    igual(r.status, 200, "estado");
    const rec = recibidos[0];
    igual(rec.cabeceras["content-encoding"], "aes128gcm", "Content-Encoding");
    afirma(Number(rec.cabeceras.ttl) > 0, "TTL");
    const [, t, k] = /^vapid t=([^,]+), k=(.+)$/.exec(rec.cabeceras.authorization) || [];
    afirma(t && k, "cabecera Authorization");
    const [cab, cuerpo, firma] = t.split(".");
    const pub = wp.deB64(k);
    const llave = crypto.createPublicKey({ key: { kty: "EC", crv: "P-256", x: wp.b64(pub.subarray(1, 33)), y: wp.b64(pub.subarray(33)) }, format: "jwk" });
    afirma(crypto.verify("sha256", Buffer.from(cab + "." + cuerpo), { key: llave, dsaEncoding: "ieee-p1363" }, wp.deB64(firma)), "firma ES256 inválida");
    const c = JSON.parse(wp.deB64(cuerpo));
    igual(c.aud, new URL(disp.sub.endpoint).origin, "aud"); afirma(c.exp > Date.now() / 1000, "exp"); afirma(c.sub.startsWith("mailto:"), "sub");
    igual(disp.descifrar(rec.cuerpo).titulo, "🌱 Avisos de Brote activados", "título");
  });
  await prueba("Renovación de suscripción: conserva los avisos y borra la anterior (B)", async () => {
    const nuevo = dispositivo(pushUrl("push/dispositivo-1b"));
    await api("POST", "/api/push/recordatorios", { endpoint: disp.sub.endpoint, activo: true, hora: "07:30", tz: 360, plantas: [] });
    igual((await api("POST", "/api/push/suscribir", { subscription: nuevo.sub, endpointAnterior: disp.sub.endpoint })).status, 201, "alta");
    igual((await db.get("SELECT RiegoHora FROM Suscripciones WHERE Endpoint=?", [nuevo.sub.endpoint])).RiegoHora, "07:30", "hora conservada");
    igual(await n("SELECT COUNT(*) n FROM Suscripciones WHERE Endpoint=?", [disp.sub.endpoint]), 0, "anterior borrada");
    await db.run("DELETE FROM Suscripciones");
    await api("POST", "/api/push/suscribir", { subscription: disp.sub, tz: 360 });
  });
  const dispC = dispositivo(pushUrl("push/dispositivo-c"));
  await prueba("Acepta el formato de C ({ suscripcion, siembra, plataforma }) y activa el consejo diario", async () => {
    igual((await api("POST", "/api/push/suscribir", { suscripcion: dispC.sub, siembra: "2026-11-10", plataforma: "Android (navegador)" })).status, 201, "alta");
    const s = await db.get("SELECT * FROM Suscripciones WHERE Endpoint=?", [dispC.sub.endpoint]);
    igual(s.ConsejoActivo, 1, "consejo activo"); igual(s.Siembra, "2026-11-10", "siembra"); igual(s.Plataforma, "Android (navegador)", "plataforma");
  });

  console.log("\n5. Pedidos (A, B, C) y avisos de pedido (B)");
  const pedido = { nombre: "Ana Prueba", correo: "ana@example.com", direccion: "Calle Falsa 123, Puebla", cantidad: 2, pago: "Transferencia" };
  let folio, idPedido;
  await prueba("Precio desde el servidor; crear y consultar un pedido; validación", async () => {
    igual((await api("GET", "/api/config")).datos.precio, 349, "precio");
    const r = await api("POST", "/api/pedidos", pedido);
    igual(r.status, 201, "alta"); igual(r.datos.total, 698, "total calculado por el servidor");
    folio = r.datos.folio;
    afirma(/^BR-[0-9A-F]{6}$/.test(folio), "formato de folio");
    igual((await api("GET", `/api/pedidos/${folio.toLowerCase()}?correo=ANA@example.com`)).datos.estado, "Recibido", "consulta sin distinguir mayúsculas");
    igual((await api("GET", `/api/pedidos/${folio}?correo=otra@example.com`)).status, 404, "correo equivocado");
    for (const malo of [{ correo: "mal" }, { cantidad: 11 }, { cantidad: 1.5 }, { pago: "Bitcoin" }, { nombre: "Al" }, { direccion: "corta" }])
      igual((await api("POST", "/api/pedidos", { ...pedido, ...malo })).status, 400, "validación " + JSON.stringify(malo));
    idPedido = (await api("GET", "/api/admin/pedidos", null, admin)).datos.find((p) => p.Folio === folio).IdPedido;
  });
  await prueba("Un pedido reenviado desde la cola sin conexión no se duplica (IdCliente, B)", async () => {
    const a = await api("POST", "/api/pedidos", { ...pedido, idCliente: "cola-123456789" });
    const b = await api("POST", "/api/pedidos", { ...pedido, idCliente: "cola-123456789" });
    igual(a.status, 201, "primero"); igual(b.status, 200, "reintento");
    igual(a.datos.folio, b.datos.folio, "mismo folio");
    igual(await n("SELECT COUNT(*) n FROM Pedidos WHERE IdCliente='cola-123456789'"), 1, "una sola fila");
  });
  await prueba("No se puede vincular un pedido con un correo equivocado", async () => {
    igual((await api("POST", "/api/push/pedido", { endpoint: disp.sub.endpoint, folio, correo: "otra@example.com" })).status, 404, "estado");
  });
  await prueba("Al cambiar el estado del pedido, el dispositivo vinculado recibe el aviso", async () => {
    igual((await api("POST", "/api/push/pedido", { endpoint: disp.sub.endpoint, folio, correo: "ana@example.com" })).status, 200, "vincular");
    igual((await api("PUT", `/api/admin/pedidos/${idPedido}`, { estado: "Enviado" })).status, 401, "sin clave");
    igual((await api("PUT", `/api/admin/pedidos/${idPedido}`, { estado: "Perdido" }, admin)).status, 400, "estado inválido");
    igual((await api("PUT", `/api/admin/pedidos/999999`, { estado: "Enviado" }, admin)).status, 404, "pedido inexistente");
    recibidos.length = 0;
    igual((await api("PUT", `/api/admin/pedidos/${idPedido}`, { estado: "Enviado" }, admin)).status, 200, "cambio");
    await esperar(() => recibidos.length === 1);
    const m = disp.descifrar(recibidos[0].cuerpo);
    afirma(m.titulo.includes(folio) && m.titulo.includes("Enviado"), "título: " + m.titulo);
    igual(m.url, "/#seguimiento", "url");
  });
  await prueba("Borrar un pedido y todos los de un estado (B)", async () => {
    const extra = (await api("POST", "/api/pedidos", { ...pedido, correo: "borrar@example.com" })).datos.folio;
    const id = (await api("GET", "/api/admin/pedidos", null, admin)).datos.find((p) => p.Folio === extra).IdPedido;
    igual((await api("DELETE", `/api/admin/pedidos/${id}`, null, admin)).datos.borrados, 1, "uno");
    igual((await api("DELETE", `/api/admin/pedidos/${id}`, null, admin)).status, 404, "ya no existe");
    await api("PUT", `/api/admin/pedidos/${idPedido}`, { estado: "Cancelado" }, admin);
    igual((await api("DELETE", "/api/admin/pedidos?estado=Cancelado", null, admin)).datos.borrados, 1, "por estado");
    igual((await api("DELETE", "/api/admin/pedidos?estado=Nada", null, admin)).status, 400, "estado inválido");
  });
  await prueba("Resumen del tablero de administración (C)", async () => {
    const r = (await api("GET", "/api/admin/resumen", null, admin)).datos;
    igual(r.consejos, 15, "consejos"); afirma(r.pedidos >= 1 && r.suscripciones >= 2, "totales");
  });

  console.log("\n6. Consejos de la guía (C)");
  await prueba("Se cargan los 15 consejos y el administrador los edita", async () => {
    const lista = (await api("GET", "/api/consejos")).datos;
    igual(lista.length, 15, "registros");
    igual((await api("PUT", "/api/admin/consejos/3", { titulo: "x", texto: "y", riego: "z" })).status, 401, "sin clave");
    igual((await api("PUT", "/api/admin/consejos/15", { titulo: "x", texto: "y", riego: "z" }, admin)).status, 400, "paso inválido");
    igual((await api("PUT", "/api/admin/consejos/3", { titulo: "", texto: "y", riego: "z" }, admin)).status, 400, "título vacío");
    igual((await api("PUT", "/api/admin/consejos/3", { titulo: "¡Brotes a la vista!", texto: lista[3].Texto, riego: lista[3].Riego }, admin)).status, 200, "edición");
    igual((await api("GET", "/api/consejos")).datos[3].Titulo, "¡Brotes a la vista!", "cambio guardado");
  });

  console.log("\n7. Vistas generadas en el servidor (SSR)");
  await prueba("El comprobante /pedido/:folio se genera en el servidor con los datos de la base", async () => {
    const r = await api("POST", "/api/pedidos", { ...pedido, nombre: "Ana <b>Prueba</b>", cantidad: 3 });
    const f = r.datos.folio;
    const res = await fetch(`${base}/pedido/${f}?correo=ANA@example.com`);
    igual(res.status, 200, "estado");
    afirma(res.headers.get("content-type").startsWith("text/html"), "tipo HTML");
    igual(res.headers.get("cache-control"), "no-store", "sin caché del navegador");
    const html = await res.text();
    afirma(html.startsWith("<!DOCTYPE html>") && html.includes(`<h1>${f}</h1>`), "folio en el título");
    afirma(html.includes("Ana &lt;b&gt;Prueba&lt;/b&gt;") && !html.includes("<b>Prueba</b>"), "el nombre se escapa");
    afirma(html.includes("Calle Falsa 123, Puebla") && html.includes("Transferencia") && html.includes("1,047.00"), "dirección, pago y total (3 × 349)");
    afirma(html.includes('class="actual">Recibido'), "línea de avance en «Recibido»");
    afirma(!/<script>(?!<)/.test(html.replace(/<script src=[^>]+><\/script>/g, "")), "sin scripts en línea");
  });
  await prueba("Comprobante: con otro correo responde 404 y sin correo muestra un formulario", async () => {
    const f = (await api("POST", "/api/pedidos", pedido)).datos.folio;
    const malo = await fetch(`${base}/pedido/${f}?correo=otra@example.com`);
    igual(malo.status, 404, "correo equivocado");
    afirma((await malo.text()).includes("No encontramos ese pedido"), "mensaje");
    const sin = await (await fetch(`${base}/pedido/${f}`)).text();
    afirma(sin.includes('<form method="get"') && !sin.includes("Calle Falsa"), "pide el correo sin mostrar datos");
  });
  await prueba("La guía /guia se genera en el servidor con los 15 consejos y refleja las ediciones", async () => {
    const res = await fetch(`${base}/guia`);
    igual(res.status, 200, "estado");
    const html = await res.text();
    igual((html.match(/<li class="tarjeta">/g) || []).length, 15, "consejos");
    afirma(html.includes("¡Brotes a la vista!"), "muestra el consejo editado por el administrador");
    afirma(html.includes("<h2>Siembra</h2>") && html.includes("<h2>Cosecha</h2>"), "agrupada por etapa");
  });

  console.log("\n8. Recordatorios de riego (B)");
  const hoy = "2026-11-15";
  await prueba("Valida el horario y las plantas que envía el cliente", async () => {
    igual((await api("POST", "/api/push/recordatorios", { endpoint: "https://nadie", activo: true })).status, 404, "sin suscripción");
    const r = await api("POST", "/api/push/recordatorios", { endpoint: disp.sub.endpoint, activo: true, hora: "25:99", tz: 360,
      plantas: [{ nombre: "Albahaca", proximo: hoy, siembra: "2026-11-05", hierba: "albahaca" }, { nombre: "X", proximo: "mal" }, null], consejo: { activo: false } });
    igual(r.datos.plantas, 1, "solo la planta válida");
    igual((await db.get("SELECT RiegoHora h FROM Suscripciones WHERE Endpoint=?", [disp.sub.endpoint])).h, "08:00", "hora inválida → se conserva 08:00");
  });
  await prueba("No avisa antes de la hora elegida (zona horaria de la persona)", async () => {
    recibidos.length = 0;
    await avisos.revisarRiego(Date.parse("2026-11-15T13:59:00Z")); // 07:59 en México (UTC-6)
    igual(recibidos.length, 0, "avisos");
  });
  await prueba("A la hora elegida avisa con el nombre de la planta, y una sola vez al día", async () => {
    await avisos.revisarRiego(Date.parse("2026-11-15T14:01:00Z"));
    await avisos.revisarRiego(Date.parse("2026-11-15T20:00:00Z"));
    igual(recibidos.length, 1, "avisos");
    igual(disp.descifrar(recibidos[0].cuerpo).cuerpo, "Tu albahaca necesita agua hoy.", "texto");
  });
  await prueba("Sigue avisando si la planta se atrasa, pero deja de insistir tras 6 días", async () => {
    recibidos.length = 0;
    await avisos.revisarRiego(Date.parse("2026-11-16T14:01:00Z"));
    igual(recibidos.length, 1, "día 1");
    await avisos.revisarRiego(Date.parse("2026-11-22T14:01:00Z"));
    igual(recibidos.length, 1, "no insiste");
  });

  console.log("\n9. Consejo del día (C, adaptado a cada hierba)");
  await prueba("Planta de Mi huerto: el paso de la guía se escala con los días de la hierba", async () => {
    await api("POST", "/api/push/recordatorios", { endpoint: disp.sub.endpoint, activo: false, tz: 360,
      plantas: [{ nombre: "Albahaca", proximo: "2026-11-16", siembra: "2026-11-05", hierba: "albahaca" }], consejo: { activo: true, hora: "09:00" } });
    await db.run("DELETE FROM Suscripciones WHERE Endpoint=?", [dispC.sub.endpoint]);
    recibidos.length = 0;
    await avisos.revisarConsejos(Date.parse("2026-11-15T14:59:00Z")); // 08:59 local
    igual(recibidos.length, 0, "antes de la hora");
    await avisos.revisarConsejos(Date.parse("2026-11-15T15:01:00Z")); // 09:01 local
    await avisos.revisarConsejos(Date.parse("2026-11-15T18:00:00Z"));
    igual(recibidos.length, 1, "una vez al día");
    const m = disp.descifrar(recibidos[0].cuerpo);
    // día 10 de albahaca (cosecha 45) → paso round(14·10/45) = 3, el consejo editado arriba
    igual(m.titulo, "Día 10 de tu albahaca · ¡Brotes a la vista!", "título");
    afirma(m.cuerpo.includes("Riego:"), "incluye el riego");
  });
  await prueba("Suscripción de C sin plantas: un paso por día desde su fecha de siembra", async () => {
    await api("POST", "/api/push/suscribir", { suscripcion: dispC.sub, siembra: "2026-11-10", plataforma: "iOS (app instalada)" });
    await db.run("UPDATE Suscripciones SET TzMin=360 WHERE Endpoint=?", [dispC.sub.endpoint]);
    recibidos.length = 0;
    await avisos.revisarConsejos(Date.parse("2026-11-15T15:30:00Z"));
    const paraC = recibidos.filter((r) => r.ruta.includes("dispositivo-c"));
    igual(paraC.length, 1, "aviso");
    igual(dispC.descifrar(paraC[0].cuerpo).titulo, "Día 5 de tu huerto · Riega desde abajo", "título");
  });

  console.log("\n10. Administración de avisos");
  await prueba("Difundir exige la clave de administrador", async () => {
    igual((await api("POST", "/api/admin/push/difundir", { titulo: "Hola", cuerpo: "Mundo" })).status, 401, "sin clave");
    igual((await api("GET", "/api/admin/push")).status, 401, "estadísticas sin clave");
    igual((await api("GET", "/api/admin/suscripciones")).status, 401, "suscripciones sin clave");
  });
  await prueba("Difundir (rutas de B y de C) envía a todos y registra la notificación", async () => {
    recibidos.length = 0;
    igual((await api("POST", "/api/admin/push/difundir", { titulo: "", cuerpo: "x" }, admin)).status, 400, "validación");
    const r = await api("POST", "/api/admin/push/difundir", { titulo: "Nueva guía", cuerpo: "Cómo podar la albahaca", url: "/#huerto" }, admin);
    igual(r.datos.enviadas, 2, "enviadas (B)");
    const r2 = await api("POST", "/api/admin/push", { titulo: "Temporada", cuerpo: "Semillas nuevas" }, admin);
    igual(r2.datos.total, 2, "total (C)");
    const e = (await api("GET", "/api/admin/push", null, admin)).datos;
    igual(e.suscripciones, 2, "suscripciones"); afirma(e.ultimas.some((x) => x.Tipo === "difusion") && e.ultimas.some((x) => x.Tipo === "consejo"), "bitácora");
    const subs = (await api("GET", "/api/admin/suscripciones", null, admin)).datos;
    afirma(subs.every((s) => !("Endpoint" in s) && !("Auth" in s)), "no expone endpoint ni llaves");
  });
  await prueba("Una suscripción cancelada por el usuario (410) se elimina sola", async () => {
    const muerta = dispositivo(pushUrl("gone/1"));
    await api("POST", "/api/push/suscribir", { subscription: muerta.sub });
    const r = await api("POST", "/api/admin/push/difundir", { titulo: "Prueba", cuerpo: "Limpieza" }, admin);
    igual(r.datos.eliminadas, 1, "eliminadas");
    igual(await n("SELECT COUNT(*) n FROM Suscripciones WHERE Endpoint=?", [muerta.sub.endpoint]), 0, "fila");
  });
  await prueba("Cancelar la suscripción la borra (DELETE de B y POST /baja de C)", async () => {
    igual((await api("DELETE", "/api/push/suscribir", { endpoint: disp.sub.endpoint })).datos.borradas, 1, "B");
    igual((await api("POST", "/api/push/baja", { endpoint: dispC.sub.endpoint })).datos.borradas, 1, "C");
  });

  console.log("\n11. Límites de intentos (A, con los parámetros de C)");
  await prueba("Tras 5 claves incorrectas el administrador queda bloqueado (429), aun con la clave correcta", async () => {
    const otra = await crearApp(configPrueba({ RATE_LIMIT: "1" }));
    const s2 = await new Promise((r) => { const s = otra.app.listen(0, () => r(s)); });
    const b2 = `http://127.0.0.1:${s2.address().port}`;
    for (let i = 0; i < 5; i++) igual((await api("GET", "/api/admin/pedidos", null, { "x-admin-key": "mala-" + i }, b2)).status, 401, "intento " + i);
    igual((await api("GET", "/api/admin/pedidos", null, admin, b2)).status, 429, "bloqueo");
    s2.close(); await otra.cerrar();
  });

  console.log(`\nResultado: ${ok} correctas, ${fallos} con error.`);
  servidor.close(); servicioPush.close(); await cerrar();
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
