/* ==========================================================================
   Brote – Panel "Sin conexión" (C): muestra y administra la caché desde la página.
   Métodos de la API Cache: caches.keys(), caches.open(), caches.has(), caches.match(),
   caches.delete(), cache.add(), cache.addAll(), cache.keys(), cache.match(),
   cache.put() y cache.delete(). El laboratorio completo (B) está en cache-lab.html.
   ========================================================================== */
(() => {
  "use strict";
  const { mostrar } = window.Brote;
  const panel = $("#panel-cache");
  const EXTRAS = "brote-extras"; // caché que llena la persona (el service worker la conserva entre versiones)
  const RECURSOS_EXTRA = ["media/poster-resumen.jpg", "media/poster-germinacion.jpg", "icons/icon-180.png", "img/kit.svg"];

  const kb = (n) => (n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(1) + " MB");
  const avisar = (texto, ok = true) => mostrar($("#cache-aviso"), ok, texto);

  function pintarConexion() {
    const el = $("#conexion");
    el.textContent = navigator.onLine ? "En línea" : "Sin conexión: estás viendo la copia guardada";
    el.className = "conexion " + (navigator.onLine ? "en-linea" : "fuera");
  }

  async function listar() {
    const lista = $("#cache-lista");
    const nombres = await caches.keys();
    if (!nombres.length) {
      lista.innerHTML = "<p class='nota'>Todavía no hay nada guardado. Recarga la página para que el Service Worker haga la precarga.</p>";
      $("#cache-resumen").textContent = "0 archivos";
      return;
    }
    let total = 0, bytes = 0;
    const frag = document.createDocumentFragment();
    for (const nombre of nombres) {
      const cache = await caches.open(nombre);
      const peticiones = await cache.keys();
      total += peticiones.length;
      const bloque = document.createElement("details");
      const resumen = document.createElement("summary");
      const fuerte = document.createElement("strong");
      fuerte.textContent = nombre;
      const borrar = Object.assign(document.createElement("button"), { className: "btn-mini", type: "button", textContent: "Borrar caché" });
      borrar.dataset.borrarCache = nombre;
      resumen.append(fuerte, ` · ${peticiones.length} archivo(s) `, borrar);
      const ul = document.createElement("ul");
      for (const req of peticiones) {
        const res = await cache.match(req);
        const tam = res ? Number(res.headers.get("Content-Length")) || (await res.clone().blob()).size : 0;
        bytes += tam;
        const li = document.createElement("li");
        const ruta = document.createElement("span");
        ruta.textContent = new URL(req.url).pathname;
        const quitar = Object.assign(document.createElement("button"), { className: "btn-mini", type: "button", textContent: "×" });
        quitar.setAttribute("aria-label", "Quitar de la caché");
        quitar.dataset.cache = nombre;
        quitar.dataset.url = req.url;
        li.append(ruta, Object.assign(document.createElement("small"), { textContent: kb(tam) }), quitar);
        ul.append(li);
      }
      bloque.append(resumen, ul);
      frag.append(bloque);
    }
    lista.replaceChildren(frag);
    $("#cache-resumen").textContent = `${total} archivo(s) · ${kb(bytes)} en ${nombres.length} caché(s)`;
  }

  // cache.addAll(): descarga y guarda varios recursos de una vez
  $("#cache-extras").onclick = async () => {
    try {
      const cache = await caches.open(EXTRAS);
      await cache.addAll(RECURSOS_EXTRA);
      avisar(`Se guardaron ${RECURSOS_EXTRA.length} recursos extra en "${EXTRAS}".`);
    } catch {
      avisar("No se pudieron descargar los extras. Revisa tu conexión.", false);
    }
    listar();
  };

  // cache.add(): guarda un recurso del sitio · cache.put(): guarda una respuesta creada por la app (nota)
  $("#form-cache").onsubmit = async (e) => {
    e.preventDefault();
    const ruta = $("#cache-ruta").value.trim();
    if (!ruta) return avisar("Escribe una ruta o una nota.", false);
    const cache = await caches.open(EXTRAS);
    try {
      if (ruta.startsWith("nota:")) {
        const texto = ruta.slice(5).trim() || "Nota vacía";
        await cache.put(new Request("nota-personal.txt"), new Response(texto, { headers: { "Content-Type": "text/plain; charset=utf-8" } }));
        avisar("Nota guardada con cache.put() como nota-personal.txt.");
      } else {
        await cache.add(ruta);
        avisar(`"${ruta}" se guardó con cache.add().`);
      }
    } catch {
      avisar(`No se pudo guardar "${ruta}". Debe ser un archivo del sitio, por ejemplo img/etapa-2.svg.`, false);
    }
    listar();
  };

  // caches.match(): busca una ruta en todas las cachés
  $("#cache-buscar").onclick = async () => {
    const ruta = $("#cache-ruta").value.trim() || "index.html";
    const res = await caches.match(ruta, { ignoreSearch: true });
    avisar(res ? `"${ruta}" está guardado (${res.headers.get("Content-Type") || "sin tipo"}). Funciona sin conexión.` : `"${ruta}" no está en ninguna caché.`, Boolean(res));
  };

  // caches.has() + caches.delete(): borra todas las cachés de la app
  $("#cache-vaciar").onclick = async () => {
    if (!confirm("¿Borrar todo lo guardado? Se volverá a descargar al recargar la página.")) return;
    for (const nombre of await caches.keys()) if (await caches.has(nombre)) await caches.delete(nombre);
    avisar("Se borraron todas las cachés. Recarga la página para que el Service Worker vuelva a precargar.");
    listar();
  };
  $("#cache-actualizar").onclick = listar;

  // cache.delete() para un archivo y caches.delete() para una caché completa
  $("#cache-lista").onclick = async (e) => {
    const boton = e.target.closest("button");
    if (!boton) return;
    e.preventDefault();
    if (boton.dataset.borrarCache) {
      await caches.delete(boton.dataset.borrarCache);
      avisar(`Se borró la caché "${boton.dataset.borrarCache}".`);
    } else {
      const cache = await caches.open(boton.dataset.cache);
      await cache.delete(boton.dataset.url);
      avisar(`Se quitó ${new URL(boton.dataset.url).pathname} de "${boton.dataset.cache}".`);
    }
    listar();
  };

  addEventListener("online", pintarConexion);
  addEventListener("offline", pintarConexion);
  pintarConexion();
  if ("caches" in window && window.isSecureContext) {
    listar();
    navigator.serviceWorker?.addEventListener("controllerchange", () => setTimeout(listar, 1500));
  } else {
    panel.innerHTML = "<p class='nota'>Este navegador no permite usar la API Cache aquí. Abre el sitio desde http://localhost o desde su dirección https.</p>";
  }
})();
