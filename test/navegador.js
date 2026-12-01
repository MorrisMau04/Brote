/* ==========================================================================
   Brote – Verificación en un navegador real (Chromium sin pantalla)
   Uso:  npm i --no-save puppeteer-core   y luego   npm run verificar:navegador
   (opcional: CHROME_PATH=/ruta/al/chrome). Usa una base de datos temporal.
   Basada en la prueba de B (instalable, sin conexión, push en el service worker),
   ampliada con los flujos de A y C: kit completo, calendario .ics, diagnóstico con
   prevención, diario de fotos, cola de pedidos sin conexión, temas y administración.
   ========================================================================== */
const fs = require("fs"), os = require("os"), path = require("path");
let puppeteer;
try { puppeteer = require("puppeteer-core"); } catch { console.log("Falta puppeteer-core: npm i --no-save puppeteer-core"); process.exit(2); }
const { leerConfig } = require("../src/config");
const { crearApp } = require("../src/app");

let ok = 0, fallos = 0;
const prueba = async (nombre, fn) => {
  try { await fn(); ok++; console.log("  ✔ " + nombre); } catch (e) { fallos++; console.log("  ✘ " + nombre + "\n      " + (e && e.message)); }
};
const afirma = (c, m) => { if (!c) throw new Error(m || "falló la comprobación"); };
const esperar = async (cond, ms = 8000) => { const t = Date.now(); while (!(await cond())) { if (Date.now() - t > ms) throw new Error("tiempo agotado"); await new Promise((r) => setTimeout(r, 100)); } };
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const { app } = await crearApp(leerConfig({ DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "brote-nav-")), ADMIN_KEY: "clave-de-prueba", RATE_LIMIT: "0", AVISOS_CADA_MS: "3600000" }));
  let servidor = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const puerto = servidor.address().port;
  const origen = `http://localhost:${puerto}`;
  const candidatos = [process.env.CHROME_PATH, "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"].filter(Boolean);
  const executablePath = candidatos.find((c) => fs.existsSync(c));
  if (!executablePath) { console.log("No encontré Chrome/Chromium. Define CHROME_PATH."); process.exit(2); }
  const navegador = await puppeteer.launch({ executablePath, headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox"] });
  const pagina = await navegador.newPage();
  await pagina.setViewport({ width: 1280, height: 900 });
  const cdp = await pagina.createCDPSession();
  const errores = [];
  pagina.on("pageerror", (e) => errores.push(e.message));
  pagina.on("dialog", (d) => d.accept());

  console.log("\nNavegador: " + (await navegador.version()));
  console.log("\n0. Migración de datos guardados en el dispositivo por A, B y C");
  await prueba("A: la fecha única de «brote.siembra» se convierte en un kit de 3 plantas", async () => {
    const ctx = await navegador.createBrowserContext();
    const p = await ctx.newPage();
    await p.goto(origen + "/offline.html");
    await p.evaluate(() => { localStorage.clear(); localStorage.setItem("brote.siembra", "2026-11-20"); });
    await p.goto(origen, { waitUntil: "networkidle0" });
    const r = await p.evaluate(() => [JSON.parse(localStorage.getItem("brote.huerto")).map((x) => x.hierba + ":" + x.siembra).join(","), localStorage.getItem("brote.siembra")]);
    afirma(r[0] === "albahaca:2026-11-20,cilantro:2026-11-20,hierbabuena:2026-11-20" && r[1] === null, JSON.stringify(r));
    await ctx.close();
  });
  await prueba("B y C: pedidos guardados, cola sin conexión (se envía al abrir) y preferencias de avisos pasan a las claves nuevas", async () => {
    const ctx = await navegador.createBrowserContext();
    const p = await ctx.newPage();
    await p.goto(origen + "/offline.html");
    await p.evaluate(() => {
      localStorage.clear();
      localStorage.setItem("brote.misPedidos", JSON.stringify([{ folio: "BR-B00001", correo: "b@x.mx", total: 349 }]));
      localStorage.setItem("brote-mis-pedidos", JSON.stringify([{ folio: "BR-C00001", correo: "c@x.mx", total: 698, fecha: "2026-11-01" }]));
      localStorage.setItem("brote-pedidos-pendientes", JSON.stringify([{ id: 1, guardado: "2026-11-01T10:00:00Z", datos: { nombre: "Cola C", correo: "c@x.mx", direccion: "Calle larga 123", cantidad: "1", pago: "Transferencia" } }]));
      localStorage.setItem("brote.avisos.hora", "06:45");
    });
    await p.goto(origen, { waitUntil: "networkidle0" });
    // La cola de C se migra con un IdCliente y se envía sola al abrir (hay conexión)
    await esperar(() => p.$eval("#resultado", (e) => e.textContent.includes("Se recuperó la conexión")));
    const r = await p.evaluate(() => ({
      mios: JSON.parse(localStorage.getItem("brote.pedidos.mios")).map((x) => x.folio),
      cola: JSON.parse(localStorage.getItem("brote.pedidos.pendientes")).length,
      hora: JSON.parse(localStorage.getItem("brote.avisos")).hora,
      viejas: ["brote.misPedidos", "brote-mis-pedidos", "brote-pedidos-pendientes", "brote.avisos.hora"].filter((k) => localStorage.getItem(k) !== null),
    }));
    afirma(r.mios.length === 3 && r.mios.includes("BR-B00001") && r.mios.includes("BR-C00001") && r.cola === 0 && r.hora === "06:45" && !r.viejas.length, JSON.stringify(r));
    await ctx.close();
  });
  await prueba("C: la fecha de siembra del diario (IndexedDB) se convierte en un kit en Mi huerto", async () => {
    const ctx = await navegador.createBrowserContext();
    const p = await ctx.newPage();
    await p.goto(origen + "/offline.html");
    await p.evaluate(() => new Promise((ok, mal) => {
      localStorage.clear();
      const pet = indexedDB.open("brote-diario", 1);
      pet.onupgradeneeded = () => { pet.result.createObjectStore("fotos", { keyPath: "id", autoIncrement: true }).createIndex("fecha", "fecha"); pet.result.createObjectStore("ajustes"); };
      pet.onsuccess = () => { const t = pet.result.transaction("ajustes", "readwrite"); t.objectStore("ajustes").put("2026-11-25", "siembra"); t.oncomplete = () => { pet.result.close(); ok(); }; };
      pet.onerror = mal;
    }));
    await p.goto(origen, { waitUntil: "networkidle0" });
    await esperar(() => p.evaluate(() => (JSON.parse(localStorage.getItem("brote.huerto") || "[]")).length === 3));
    await esperar(() => p.$eval("#diario-planta-zona", (e) => !e.hidden));
    await ctx.close();
  });

  console.log("\n1. Instalación y service worker");
  await cdp.send("ServiceWorker.enable");
  let idRegistro;
  cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => { if (e.registrations[0]) idRegistro = e.registrations[0].registrationId; });
  await pagina.goto(origen, { waitUntil: "networkidle0" });

  await prueba("No pide permiso de notificaciones al cargar la página", async () => {
    afirma((await pagina.evaluate(() => Notification.permission)) === "default", "el permiso no debería estar decidido");
  });
  await prueba("El service worker se registra, queda activo e informa su versión (C)", async () => {
    await esperar(() => pagina.evaluate(async () => !!(await navigator.serviceWorker.ready).active));
    await pagina.reload({ waitUntil: "networkidle0" });
    await esperar(() => pagina.$eval("#version", (e) => e.textContent.startsWith("Versión v")));
  });
  await prueba("Las cachés estatico y medios guardan la app, fotos y videos", async () => {
    const estatico = "brote-estatico-" + fs.readFileSync(path.join(__dirname, "..", "public", "sw.js"), "utf8").match(/VERSION = "(\w+)"/)[1];
    await esperar(() => pagina.evaluate(async (c) => (await caches.has(c)) && !!(await caches.match("/js/huerto.js")) && !!(await caches.match("/media/resumen.mp4")), estatico), 15000);
    const n = await pagina.evaluate(async (c) => (await (await caches.open(c)).keys()).length, estatico);
    afirma(n >= 30, "pocas entradas en caché: " + n);
  });
  await prueba("Chrome no reporta errores de instalabilidad (manifest + service worker)", async () => {
    const r = await cdp.send("Page.getInstallabilityErrors");
    afirma(r.installabilityErrors.length === 0, JSON.stringify(r.installabilityErrors));
  });

  console.log("\n2. Mi huerto (A + B + C)");
  await prueba("«Sembré mi kit completo» crea albahaca, cilantro y hierbabuena", async () => {
    await pagina.click("#h-kit");
    await esperar(() => pagina.$$eval("#h-plantas .planta", (l) => l.length === 3));
    afirma((await pagina.$eval("#h-resumen", (e) => e.textContent)).includes("Hoy te toca"), "resumen de tareas");
  });
  await prueba("Registrar un riego y deshacerlo (B)", async () => {
    const id = await pagina.$eval('#h-plantas [data-accion="regar"]', (b) => b.dataset.id);
    await pagina.click(`#h-plantas [data-accion="regar"][data-id="${id}"]`);
    await esperar(() => pagina.$(`#h-plantas [data-accion="deshacer"][data-id="${id}"]`));
    afirma(await pagina.evaluate((i) => JSON.parse(localStorage.getItem("brote.huerto")).find((p) => p.id === i).riegos.length === 1, id), "riego guardado");
    await pagina.click(`#h-plantas [data-accion="deshacer"][data-id="${id}"]`);
    await esperar(() => pagina.$(`#h-plantas [data-accion="regar"][data-id="${id}"]`));
  });
  await prueba("Fecha futura: la planta queda «Por sembrar» (A)", async () => {
    await pagina.evaluate(() => {
      const f = document.querySelector("#h-fecha");
      f.value = window.Brote.fechas.sumarDias(window.Brote.fechas.hoyISO(), 5);
      document.querySelector("#h-hierba").value = "cilantro";
      document.querySelector("#h-form").requestSubmit();
    });
    await esperar(() => pagina.$$eval("#h-plantas .chip", (l) => l.some((e) => e.textContent === "Por sembrar")));
  });
  await prueba("Calendario de la planta: anillo de avance y lista de hitos (A)", async () => {
    await pagina.click('#h-plantas [data-accion="detalle"]');
    await esperar(() => pagina.$("#h-plantas .planta-detalle .anillo"));
    const hitos = await pagina.$$eval("#h-plantas .planta-detalle .hitos li", (l) => l.map((e) => e.textContent));
    afirma(hitos.length === 5 && hitos.some((h) => h.includes("Primera cosecha")), JSON.stringify(hitos));
  });
  await prueba("Consejo de la guía (tabla Consejos del servidor) en cada planta sembrada (C)", async () => {
    await esperar(() => pagina.$$eval("#h-plantas .planta-guia", (l) => l.length >= 3));
    afirma((await pagina.$eval("#h-plantas .planta-guia", (e) => e.textContent)).includes("Siembra tus semillas"), "consejo del paso 0");
  });
  await prueba("Diagnóstico: causas, qué hacer, pista del registro de riego (B) y prevención (A)", async () => {
    const id = await pagina.$eval("#d-planta option:nth-child(2)", (o) => o.value);
    await pagina.select("#d-planta", id);
    await pagina.select("#d-sintoma", "amarillas");
    const t = await pagina.$eval("#d-res", (e) => e.textContent);
    afirma(t.includes("Causas más probables") && t.includes("Qué hacer") && t.includes("🔎") && t.includes("Para evitarlo"), t.slice(0, 200));
  });
  await prueba("El archivo .ics incluye riegos con repetición y los hitos de siembra y cosecha (A + B)", async () => {
    await pagina.evaluate(() => {
      const original = URL.createObjectURL;
      URL.createObjectURL = (b) => { b.text().then((t) => (window.__ics = t)); return original.call(URL, b); };
    });
    await pagina.click("#h-ics");
    await esperar(() => pagina.evaluate(() => !!window.__ics));
    const ics = await pagina.evaluate(() => window.__ics);
    afirma(ics.startsWith("BEGIN:VCALENDAR") && ics.includes("RRULE:FREQ=DAILY") && ics.includes("primera cosecha") && ics.includes("BEGIN:VALARM"), ics.slice(0, 300));
    afirma(ics.split("\r\n").every((l) => l.length <= 75), "líneas de más de 75 caracteres");
  });

  console.log("\n3. Diario de fotos (C) integrado con Mi huerto");
  await prueba("Guardar una foto en IndexedDB y verla en la línea de tiempo", async () => {
    await esperar(() => pagina.$eval("#form-diario", (f) => !f.hidden));
    const input = await pagina.$("#diario-galeria");
    await input.uploadFile(path.join(__dirname, "..", "public", "img", "galeria", "brotes.jpg"));
    await pagina.type("#diario-nota", "Primera foto");
    await pagina.$eval("#form-diario", (f) => f.requestSubmit());
    await esperar(() => pagina.$$eval("#diario-lista .diario-foto", (l) => l.length === 1));
    const t = await pagina.$eval("#diario-lista .diario-foto", (e) => e.textContent);
    afirma(t.includes("Día 0") && t.includes("Primera foto"), t);
    afirma((await pagina.$eval("#diario-estado", (e) => e.textContent)).includes("Día 0"), "estado del diario");
  });
  await prueba("La tarjeta para compartir se genera con canvas (sin Web Share se descarga)", async () => {
    await pagina.evaluate(() => { window.__tarjeta = null; const o = URL.createObjectURL; URL.createObjectURL = (b) => { if (b.type === "image/png") window.__tarjeta = b.size; return o.call(URL, b); }; });
    await pagina.click("#diario-compartir");
    await esperar(() => pagina.evaluate(() => window.__tarjeta > 10000));
  });

  console.log("\n4. Luz de mi ventana (B), video y temas");
  await prueba("Calcula las horas de sol y evalúa cada hierba", async () => {
    await pagina.select("#l-dir", "180");
    const t = await pagina.$eval("#l-res", (e) => e.textContent);
    afirma(/recibe unas [\d.]+ horas/.test(t) && t.includes("Albahaca") && t.includes("Hierbabuena"), t.slice(0, 120));
  });
  await prueba("El selector de video cambia entre los clips de A, B y C", async () => {
    await pagina.click('#video-lista [data-src="media/germinacion.mp4"]');
    afirma((await pagina.$eval("#video-reproductor source", (s) => s.getAttribute("src"))) === "media/germinacion.mp4", "fuente");
  });
  await prueba("Los tres temas (huerto C, pergamino A, clásico B) se aplican y se recuerdan", async () => {
    for (const t of ["pergamino", "clasico", "huerto"]) {
      await pagina.select("#tema", t);
      afirma((await pagina.evaluate(() => document.documentElement.dataset.tema)) === t, t);
    }
    await pagina.select("#tema", "pergamino");
    await pagina.reload({ waitUntil: "networkidle0" });
    afirma((await pagina.evaluate(() => document.documentElement.dataset.tema)) === "pergamino", "no se recordó");
    afirma(await pagina.$eval(".esfera", (e) => getComputedStyle(e).display !== "none"), "esfera de A visible");
    await pagina.select("#tema", "huerto");
  });

  console.log("\n5. Pedidos");
  const llenar = async () => {
    await pagina.$eval("#form-pedido", (f) => f.reset());
    await pagina.type("#form-pedido [name=nombre]", "Ana Prueba");
    await pagina.type("#form-pedido [name=correo]", "ana@example.com");
    await pagina.type("#form-pedido [name=direccion]", "Calle Falsa 123, Puebla");
  };
  await prueba("Pedido en línea: folio, «Tus pedidos en este dispositivo» y consulta", async () => {
    await llenar();
    await pagina.$eval("#form-pedido", (f) => f.requestSubmit());
    await esperar(() => pagina.$eval("#resultado", (e) => e.textContent.includes("folio es BR-")));
    await esperar(() => pagina.$$eval("#mis-pedidos .btn-mini", (l) => l.length === 1));
    await pagina.click("#mis-pedidos .btn-mini");
    await esperar(() => pagina.$eval("#estado", (e) => e.textContent.includes("Recibido")));
  });
  await prueba("«Ver comprobante» abre la vista generada en el servidor", async () => {
    const href = await pagina.$eval("#estado .enlace-comprobante", (a) => a.href);
    const folio = await pagina.$eval("#estado", (e) => e.textContent.match(/BR-[0-9A-F]{6}/)[0]);
    const vista = await navegador.newPage();
    await vista.goto(href, { waitUntil: "networkidle0" });
    afirma((await vista.$eval("h1", (h) => h.textContent)) === folio, "folio en la vista");
    afirma(await vista.$eval(".vista-pasos .actual", (li) => li.textContent === "Recibido"), "estado actual");
    afirma(await vista.$eval("#imprimir", (b) => !b.hidden), "el script agrega el botón de imprimir");
    await vista.close();
  });
  await prueba("Sin conexión el pedido queda en la cola y se envía solo al volver Internet (B + C)", async () => {
    await pagina.setOfflineMode(true);
    await llenar();
    await pagina.$eval("#form-pedido", (f) => f.requestSubmit());
    await esperar(() => pagina.$eval("#pendientes", (e) => !e.hidden && e.textContent.includes("Ana Prueba")));
    await pagina.setOfflineMode(false);
    await esperar(() => pagina.$eval("#resultado", (e) => e.textContent.includes("Se recuperó la conexión")), 10000);
    afirma(await pagina.$eval("#pendientes", (e) => e.hidden), "la cola quedó vacía");
    afirma((await pagina.$$eval("#mis-pedidos .btn-mini", (l) => l.length)) === 2, "dos pedidos en el dispositivo");
  });

  console.log("\n6. Laboratorio de caché (B) y página de pruebas (C)");
  await prueba("El laboratorio muestra de dónde sale cada respuesta (caché primero)", async () => {
    await pagina.goto(origen + "/cache-lab.html", { waitUntil: "networkidle0" });
    await pagina.evaluate(() => navigator.serviceWorker.ready);
    const pedir = async () => { const n = await pagina.$$eval("#bitacora li", (l) => l.length); await pagina.select("#estrategia", "cache-first"); await pagina.click("#pedir"); await esperar(() => pagina.$$eval("#bitacora li", (l, a) => l.length > a, n)); return pagina.$eval("#bitacora li", (e) => e.textContent); };
    const a = await pedir(), b = await pedir();
    afirma(a.includes("«red»") && b.includes("«caché»"), a + " | " + b);
  });
  await prueba("El laboratorio guarda una nota con cache.put en la caché que se conserva", async () => {
    await pagina.type("#n-nombre", "mi-nota"); await pagina.type("#n-texto", "Hola caché"); await pagina.click("#f-nota button");
    await esperar(() => pagina.$eval("#lista", (e) => e.textContent.includes("brote-notas") && e.textContent.includes("/notas/mi-nota")));
  });
  await prueba("La página de pruebas del dispositivo termina sin pruebas fallidas", async () => {
    await pagina.goto(origen + "/pruebas.html", { waitUntil: "networkidle0" });
    await esperar(() => pagina.$eval("#puntaje", (e) => e.textContent.includes("/")), 20000);
    const mal = await pagina.$$eval("#lista li.mal", (l) => l.map((e) => e.querySelector("h3").textContent + ": " + e.querySelector(".det").textContent));
    afirma(!mal.length, mal.join(" | "));
    console.log("      (puntaje: " + (await pagina.$eval("#puntaje", (e) => e.textContent)) + ")");
  });

  console.log("\n7. Administración");
  await prueba("Entrar, ver pedidos, cambiar estado, consejos y sesión recordada (C) con borrado (B)", async () => {
    await pagina.goto(origen + "/admin.html", { waitUntil: "networkidle0" });
    await pagina.type("#clave", "clave-de-prueba");
    await pagina.click("#f-clave button");
    await esperar(() => pagina.$$eval("#tabla tbody tr select", (l) => l.length >= 3));
    const filas = await pagina.$$eval("#tabla tbody tr", (l) => l.length);
    const id = await pagina.$eval("#tabla select", (s) => s.dataset.id);
    await pagina.select(`#tabla select[data-id="${id}"]`, "Enviado");
    await esperar(() => pagina.$eval("#msg", (e) => e.textContent.includes("Enviado")));
    await esperar(() => pagina.$$eval("#t-consejos tbody tr", (l) => l.length === 15));
    await pagina.reload({ waitUntil: "networkidle0" });
    await esperar(() => pagina.$eval("#msg", (e) => e.textContent.includes("Sesión recuperada")));
    await pagina.click("#tabla .btn-borrar");
    await esperar(() => pagina.$$eval("#tabla tbody tr", (l, n) => l.length === n - 1, filas));
  });

  console.log("\n8. Funcionamiento sin conexión");
  await pagina.goto(origen, { waitUntil: "networkidle0" });
  await prueba("Con el servidor apagado, la página, Mi huerto y el diario abren desde la caché", async () => {
    servidor.close(); servidor.closeAllConnections();
    await pagina.setOfflineMode(true);
    await pagina.reload({ waitUntil: "domcontentloaded" });
    await esperar(() => pagina.$$eval("#h-plantas .planta", (l) => l.length === 4));
    afirma(await pagina.$("#luz") && await pagina.$("#diario"), "secciones");
    await esperar(() => pagina.$$eval("#diario-lista .diario-foto", (l) => l.length === 1));
    await esperar(() => pagina.$eval("#aviso-red", (e) => !e.hidden), 5000);
  });
  await prueba("Una página no guardada muestra offline.html (C)", async () => {
    await pagina.goto(origen + "/no-guardada.html", { waitUntil: "domcontentloaded" });
    afirma((await pagina.title()).includes("Sin conexión"), await pagina.title());
  });
  await prueba("El video guardado se sirve con rangos sin conexión (B)", async () => {
    await pagina.goto(origen, { waitUntil: "domcontentloaded" });
    const r = await pagina.evaluate(async () => { const x = await fetch("media/resumen.mp4", { headers: { Range: "bytes=0-99" } }); return [x.status, x.headers.get("content-range"), (await x.arrayBuffer()).byteLength]; });
    afirma(r[0] === 206 && /^bytes 0-99\//.test(r[1]) && r[2] === 100, JSON.stringify(r));
  });
  await prueba("La consulta de pedido usa la última copia guardada (C)", async () => {
    await pagina.$eval("#form-seg", (f) => f.requestSubmit());
    await esperar(() => pagina.$eval("#estado", (e) => e.textContent.includes("Sin conexión")));
  });
  await pagina.setOfflineMode(false);

  console.log("\n9. Notificaciones push en el service worker");
  await navegador.defaultBrowserContext().overridePermissions(origen, ["notifications"]);
  await prueba("Un push muestra la notificación con título, cuerpo, etiqueta y sección", async () => {
    await esperar(() => !!idRegistro);
    await cdp.send("ServiceWorker.deliverPushMessage", { origin: origen, registrationId: idRegistro, data: JSON.stringify({ titulo: "💧 Hoy toca regar", cuerpo: "Tu albahaca necesita agua hoy.", url: "/#huerto", tag: "brote-riego" }) });
    await esperar(() => pagina.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications({ tag: "brote-riego" })).length > 0));
    const n = await pagina.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications({ tag: "brote-riego" })).map((x) => ({ t: x.title, b: x.body, url: x.data && x.data.url, icon: x.icon })));
    afirma(n[0].t === "💧 Hoy toca regar" && n[0].b === "Tu albahaca necesita agua hoy." && n[0].url === "/#huerto" && n[0].icon.endsWith("/icons/icon-192.png"), JSON.stringify(n));
  });
  await prueba("Acepta también el campo «etiqueta» de C y un push vacío", async () => {
    await cdp.send("ServiceWorker.deliverPushMessage", { origin: origen, registrationId: idRegistro, data: JSON.stringify({ titulo: "Consejo", cuerpo: "x", etiqueta: "consejo-dia" }) });
    await cdp.send("ServiceWorker.deliverPushMessage", { origin: origen, registrationId: idRegistro, data: "" });
    await esperar(() => pagina.evaluate(async () => { const r = await navigator.serviceWorker.ready; return (await r.getNotifications({ tag: "consejo-dia" })).length > 0 && (await r.getNotifications({ tag: "brote" })).length > 0; }));
  });
  await prueba("Sin servicio de push disponible, «Activar avisos» muestra un error claro y no se rompe", async () => {
    await pagina.click("#avisos-activar");
    await esperar(() => pagina.$eval("#avisos-aviso", (e) => e.classList.contains("error")), 25000);
    console.log("      (mensaje: «" + (await pagina.$eval("#avisos-aviso", (e) => e.textContent)) + "»)");
  });
  await prueba("La página no tuvo errores de JavaScript", () => afirma(errores.length === 0, errores.join(" | ")));

  console.log(`\nResultado: ${ok} correctas, ${fallos} con error.`);
  await navegador.close();
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
