/* ==========================================================================
   Brote – Pedidos y seguimiento
   Fusión de las tres implementaciones:
     · Precio desde el servidor y total en vivo (A, B, C).
     · Cola sin conexión: el pedido se guarda y se envía solo al volver Internet,
       al regresar a la app o al abrirla (B, C). Lleva un identificador único para
       que el servidor no lo registre dos veces aunque se reintente (B).
     · Lista visible de pedidos pendientes (C) y notificación local al enviarse (C).
     · "Tus pedidos en este dispositivo" con consulta de un toque (C).
     · Seguimiento sin conexión: copia del service worker (C) o último estado guardado (B).
     · Botón para recibir avisos push cuando cambie el pedido (B, vía evento brote:pedido).
     · Modo demostración al abrir index.html sin servidor (C).
   ========================================================================== */
(() => {
  "use strict";
  const { dinero, mostrar, local, api, conServidor } = window.Brote;

  const COLA = "brote.pedidos.pendientes";
  const MIS = "brote.pedidos.mios";
  const DEMO = "brote.pedidos.demo";
  const ESTADO = "brote.estado.";

  /* Migración de las claves de B y C (una sola vez) */
  (() => {
    const colaB = local.leer("brote.pedidosPendientes", null);
    const colaC = local.leer("brote-pedidos-pendientes", null);
    const misB = local.leer("brote.misPedidos", null);
    const misC = local.leer("brote-mis-pedidos", null);
    const demoC = local.leer("brote-pedidos", null);
    if (!colaB && !colaC && !misB && !misC && !demoC) return;
    const cola = local.leer(COLA, []);
    (colaB || []).forEach((p) => cola.push({ id: p.idCliente || nuevoId(), guardado: new Date().toISOString(), datos: { ...p, idCliente: p.idCliente || undefined } }));
    (colaC || []).forEach((p) => { const id = nuevoId(); cola.push({ id, guardado: p.guardado, datos: { ...p.datos, idCliente: id } }); });
    local.guardar(COLA, cola);
    const mis = [...(misC || []), ...(misB || []).reverse()].filter((p, i, t) => p && t.findIndex((x) => x.folio === p.folio) === i);
    local.guardar(MIS, [...local.leer(MIS, []), ...mis].slice(0, 10));
    if (demoC) local.guardar(DEMO, [...local.leer(DEMO, []), ...demoC]);
    ["brote.pedidosPendientes", "brote-pedidos-pendientes", "brote.misPedidos", "brote-mis-pedidos", "brote-pedidos"].forEach(local.borrar);
  })();

  function nuevoId() {
    return crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  }

  /* Precio y total */
  let precio = 349; // respaldo; el servidor envía el precio vigente
  const actualizarTotal = () => { $("#total").textContent = dinero(precio * (Number($("#cantidad").value) || 0)); };
  if (conServidor) {
    api("api/config").then(({ ok, datos }) => {
      if (ok && datos.precio) precio = datos.precio;
      $("#precio").textContent = dinero(precio);
      actualizarTotal();
    });
  }
  $("#cantidad").oninput = actualizarTotal;

  /* Pedidos pendientes y pedidos de este dispositivo */
  function pintarPendientes() {
    const cola = local.leer(COLA, []), ul = $("#pendientes");
    ul.hidden = !cola.length;
    ul.textContent = "";
    if (!cola.length) return;
    const titulo = document.createElement("li");
    titulo.innerHTML = "<strong>Pedidos guardados sin conexión</strong>";
    ul.append(titulo);
    for (const p of cola) {
      const li = document.createElement("li");
      li.textContent = `${p.datos.cantidad} kit(s) para ${p.datos.nombre} · guardado ${new Date(p.guardado).toLocaleString("es-MX", { dateStyle: "short", timeStyle: "short" })} · se enviará al recuperar la conexión`;
      ul.append(li);
    }
  }

  function recordarPedido(folio, correo, total) {
    const mis = local.leer(MIS, []).filter((p) => p.folio !== folio);
    mis.unshift({ folio, correo, total, fecha: new Date().toISOString() });
    local.guardar(MIS, mis.slice(0, 10));
    $("#form-seg [name=folio]").value = folio;
    $("#form-seg [name=correo]").value = correo;
    pintarMisPedidos();
  }

  function pintarMisPedidos() {
    const mis = local.leer(MIS, []), caja = $("#mis-pedidos");
    caja.hidden = !mis.length;
    caja.textContent = "";
    if (!mis.length) return;
    const p0 = document.createElement("p");
    p0.innerHTML = "<strong>Tus pedidos en este dispositivo</strong>";
    caja.append(p0);
    for (const p of mis) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn-mini";
      b.textContent = `${p.folio} · ${dinero(p.total)}`;
      b.onclick = () => {
        $("#form-seg [name=folio]").value = p.folio;
        $("#form-seg [name=correo]").value = p.correo;
        $("#form-seg").requestSubmit();
      };
      caja.append(b);
    }
  }

  async function avisarLocal(titulo, cuerpo) {
    if (!("Notification" in window) || Notification.permission !== "granted" || !navigator.serviceWorker) return;
    const reg = await navigator.serviceWorker.ready;
    reg.showNotification(titulo, { body: cuerpo, icon: "icons/icon-192.png", tag: "pedido", data: { url: "/#seguimiento" } });
  }

  const enviarPedido = (datos) => api("api/pedidos", { method: "POST", body: datos });

  /* Envío de la cola: al cargar, al volver Internet y al regresar a la app */
  let sincronizando = false;
  async function sincronizar() {
    if (sincronizando || !navigator.onLine || !conServidor) return;
    sincronizando = true;
    const salida = $("#resultado");
    try {
      for (const p of local.leer(COLA, [])) {
        const { ok, sinRed, estado, datos } = await enviarPedido(p.datos);
        if (sinRed || estado === 429 || estado >= 500) break; // se reintentará después
        local.guardar(COLA, local.leer(COLA, []).filter((x) => x.id !== p.id));
        if (ok) {
          recordarPedido(datos.folio, String(p.datos.correo || "").trim().toLowerCase(), datos.total);
          mostrar(salida, true, `Se recuperó la conexión y se envió tu pedido guardado. Folio ${datos.folio}. Total: ${dinero(datos.total)}.`);
          avisarLocal("Brote · Pedido enviado", `Tu pedido guardado sin conexión ya se registró. Folio ${datos.folio}.`);
        } else {
          mostrar(salida, false, `Un pedido guardado no se pudo registrar: ${datos.error}`);
        }
      }
    } finally {
      sincronizando = false;
      pintarPendientes();
    }
  }

  /* Pedido nuevo */
  $("#form-pedido").onsubmit = async (e) => {
    e.preventDefault();
    const salida = $("#resultado");
    const datos = { ...Object.fromEntries(new FormData(e.target)), idCliente: nuevoId() };
    const correo = String(datos.correo || "").trim().toLowerCase();

    if (!conServidor) { // modo demostración (C): index.html abierto directo
      const folio = "BR-" + Math.random().toString(16).slice(2, 8).toUpperCase();
      const total = Number(datos.cantidad) * precio;
      local.guardar(DEMO, [...local.leer(DEMO, []), { folio, correo, cantidad: Number(datos.cantidad), total, estado: "Recibido" }]);
      recordarPedido(folio, correo, total);
      mostrar(salida, true, `Modo demostración: pedido ${folio} guardado en este navegador. Total: ${dinero(total)}.`);
      e.target.reset(); actualizarTotal();
      return;
    }

    const boton = e.target.querySelector("[type=submit]");
    boton.disabled = true;
    const r = navigator.onLine ? await enviarPedido(datos) : { sinRed: true };
    boton.disabled = false;

    if (r.ok) {
      recordarPedido(r.datos.folio, correo, r.datos.total);
      mostrar(salida, true, `¡Pedido recibido! Tu folio es ${r.datos.folio}. Total: ${dinero(r.datos.total)}. Guárdalo para consultar tu envío.`);
    } else if (r.sinRed) {
      local.guardar(COLA, [...local.leer(COLA, []), { id: datos.idCliente, guardado: new Date().toISOString(), datos }]);
      mostrar(salida, true, "Estás sin conexión. Tu pedido quedó guardado en este dispositivo y se enviará solo en cuanto vuelva Internet. Entonces verás tu folio aquí.");
      pintarPendientes();
    } else {
      return mostrar(salida, false, r.datos.error);
    }
    e.target.reset();
    actualizarTotal();
  };

  addEventListener("online", sincronizar);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && sincronizar());
  pintarPendientes();
  pintarMisPedidos();
  sincronizar();

  /* Seguimiento */
  $("#form-seg").onsubmit = async (e) => {
    e.preventDefault();
    const salida = $("#estado");
    const folio = String(new FormData(e.target).get("folio")).trim().toUpperCase();
    const correo = String(new FormData(e.target).get("correo")).trim().toLowerCase();
    const texto = (d) => `Pedido ${d.folio}: ${d.estado} (${d.cantidad} kit(s), ${dinero(d.total)})`;
    const clave = ESTADO + folio;

    if (!conServidor) {
      const p = local.leer(DEMO, []).find((x) => x.folio === folio && x.correo === correo);
      return p ? mostrar(salida, true, texto(p) + " · modo demostración") : mostrar(salida, false, "No encontramos ese pedido. Revisa el folio y el correo.");
    }

    const r = await api(`api/pedidos/${encodeURIComponent(folio)}?correo=${encodeURIComponent(correo)}`);
    if (r.ok) {
      local.guardar(clave, r.datos);
      mostrar(salida, true, texto(r.datos) + (r.desdeCache ? " · Sin conexión: es la última información guardada." : ""));
      // Comprobante generado en el servidor (SSR): /pedido/:folio?correo=…
      const enlace = Object.assign(document.createElement("a"), { className: "btn btn-claro btn-chico enlace-comprobante", textContent: "Ver comprobante" });
      enlace.href = `pedido/${encodeURIComponent(r.datos.folio)}?correo=${encodeURIComponent(correo)}`;
      salida.append(" ", enlace);
      if (!r.desdeCache) document.dispatchEvent(new CustomEvent("brote:pedido", { detail: { folio: r.datos.folio, correo } }));
    } else if ((r.sinRed || r.estado === 503) && local.leer(clave, null)) {
      const d = local.leer(clave, null);
      mostrar(salida, true, `Sin conexión. Último estado conocido de ${d.folio}: ${d.estado} (${d.cantidad} kit(s), ${dinero(d.total)}). Puede haber cambiado.`);
    } else {
      mostrar(salida, false, r.datos.error);
    }
  };

  // Si ya hay un pedido en este dispositivo, se rellena el seguimiento (B)
  const ultimo = local.leer(MIS, [])[0];
  if (ultimo) {
    $("#form-seg [name=folio]").value = ultimo.folio;
    $("#form-seg [name=correo]").value = ultimo.correo;
  }
})();
