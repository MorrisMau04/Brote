/* ==========================================================================
   Brote – Panel de administración
     · Sesión mientras la pestaña esté abierta (sessionStorage) y "Cerrar sesión" (C).
     · Tablero con totales y pestañas (C).
     · Pedidos: cambio de estado (A, B, C), borrar uno o todos los de un estado (B).
     · Consejos de la guía editables (C).
     · Push: estadísticas y últimas notificaciones (B), suscripciones (C), aviso a todos (B, C).
   ========================================================================== */
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const ESTADOS = ["Recibido", "Preparando", "Enviado", "Entregado", "Cancelado"];
  const SESION = "brote-admin";
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fecha = (iso) => (iso ? new Date(iso).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" }) : "—");
  const dinero = (n) => Number(n).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
  const aviso = (el, ok, t) => { el.className = ok ? "ok" : "error"; el.textContent = t; };
  let clave = "";

  async function api(url, op = {}) {
    let r;
    try {
      r = await fetch(url, { ...op, headers: { "Content-Type": "application/json", "x-admin-key": clave, ...(op.headers || {}) } });
    } catch {
      throw new Error("Sin conexión con el servidor. El panel de administración necesita Internet.");
    }
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) throw Object.assign(new Error("Clave incorrecta"), { auth: true });
    if (!r.ok) throw new Error(d.error || "No se pudo completar la acción.");
    return d;
  }

  /* ---------- Pedidos ---------- */
  async function cargarPedidos() {
    const filas = await api("api/admin/pedidos");
    $("#n-pedidos").textContent = filas.length;
    $("#tabla tbody").innerHTML = filas.length ? filas.map((p) => `
      <tr>
        <td><strong>${esc(p.Folio)}</strong></td><td>${fecha(p.Fecha)}</td>
        <td>${esc(p.Nombre)}<br><small>${esc(p.Telefono)}</small></td>
        <td>${esc(p.Correo)}</td><td>${esc(p.Direccion)}</td>
        <td>${Number(p.Cantidad)}</td><td>${dinero(p.Total)}</td><td>${esc(p.Pago)}</td>
        <td><select data-id="${Number(p.IdPedido)}" aria-label="Estado de ${esc(p.Folio)}">
          ${ESTADOS.map((s) => `<option${s === p.Estado ? " selected" : ""}>${s}</option>`).join("")}
        </select></td>
        <td><button type="button" class="btn-borrar" data-borrar="${Number(p.IdPedido)}" data-folio="${esc(p.Folio)}">Borrar</button></td>
      </tr>`).join("") : `<tr><td colspan="10">Todavía no hay pedidos.</td></tr>`;
  }

  /* ---------- Consejos ---------- */
  async function cargarConsejos() {
    const filas = await (await fetch("api/consejos", { cache: "no-store" })).json();
    $("#n-consejos").textContent = filas.length;
    $("#t-consejos tbody").innerHTML = filas.map((c) => `
      <tr data-dia="${Number(c.Dia)}">
        <td class="num">${Number(c.Dia)}</td><td>${esc(c.Etapa)}</td>
        <td><input name="titulo" maxlength="80" value="${esc(c.Titulo)}" aria-label="Título del paso ${Number(c.Dia)}"></td>
        <td><textarea name="texto" maxlength="400" aria-label="Consejo del paso ${Number(c.Dia)}">${esc(c.Texto)}</textarea></td>
        <td><textarea name="riego" maxlength="120" aria-label="Riego del paso ${Number(c.Dia)}">${esc(c.Riego)}</textarea></td>
        <td><button class="btn-mini" data-guardar="${Number(c.Dia)}" type="button">Guardar</button><br><small>${fecha(c.Actualizado)}</small></td>
      </tr>`).join("");
  }

  /* ---------- Push ---------- */
  async function cargarPush() {
    const [d, subs] = await Promise.all([api("api/admin/push"), api("api/admin/suscripciones")]);
    $("#n-suscripciones").textContent = d.suscripciones;
    $("#push-stats").textContent = `${d.suscripciones} dispositivo(s) suscrito(s): ${d.conRiego} con aviso de riego y ${d.conConsejo} con consejo del día.`;
    $("#t-notis tbody").innerHTML = d.ultimas.length ? d.ultimas.map((n) => `
      <tr><td>${fecha(n.Fecha)}</td><td>${esc(n.Tipo)}</td><td>${esc(n.Titulo)}</td><td>${Number(n.Enviadas)}</td><td>${Number(n.Fallidas)}</td></tr>`).join("")
      : `<tr><td colspan="5">Aún no se ha enviado ninguna notificación.</td></tr>`;
    $("#t-sus tbody").innerHTML = subs.length ? subs.map((s) => `
      <tr><td>${Number(s.IdSuscripcion)}</td><td>${esc(s.Plataforma || "—")}</td><td>${Number(s.Plantas)}${s.Siembra ? `<br><small>siembra ${esc(s.Siembra)}</small>` : ""}</td>
      <td>${s.RiegoActivo ? esc(s.RiegoHora) : "—"}</td><td>${s.ConsejoActivo ? esc(s.ConsejoHora) : "—"}</td><td>${Number(s.Folios)}</td>
      <td>${esc(s.UltimoAviso || "—")}</td><td>${esc(s.UltimoConsejo || "—")}</td><td>${fecha(s.Fecha)}</td></tr>`).join("")
      : `<tr><td colspan="9">Todavía no hay suscripciones. Actívalas en «Mi huerto» desde un teléfono.</td></tr>`;
  }

  /* ---------- Sesión ---------- */
  async function entrar(c, recordada) {
    clave = c;
    try {
      await cargarPedidos();
    } catch (e) {
      try { sessionStorage.removeItem(SESION); } catch {}
      return aviso($("#msg"), false, e.auth && recordada ? "La sesión guardada ya no es válida. Escribe la clave de nuevo." : e.message);
    }
    try { sessionStorage.setItem(SESION, c); } catch {}
    aviso($("#msg"), true, recordada ? "Sesión recuperada: seguías dentro del panel." : "Sesión iniciada");
    $("#f-clave").hidden = true;
    $("#panel").hidden = false;
    $("#salir").hidden = false;
    cargarConsejos().catch(() => {});
    cargarPush().catch(() => {});
  }

  $("#f-clave").onsubmit = (e) => { e.preventDefault(); entrar($("#clave").value, false); };
  $("#salir").onclick = () => {
    try { sessionStorage.removeItem(SESION); } catch {}
    clave = "";
    $("#panel").hidden = true; $("#salir").hidden = true; $("#f-clave").hidden = false;
    $("#clave").value = "";
    aviso($("#msg"), true, "Sesión cerrada.");
  };
  try { const guardada = sessionStorage.getItem(SESION); if (guardada) entrar(guardada, true); } catch {}

  $(".pestanas").onclick = (e) => {
    const b = e.target.closest("[data-p]");
    if (!b) return;
    document.querySelectorAll(".pestanas button").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
    ["pedidos", "consejos", "push"].forEach((p) => ($("#p-" + p).hidden = p !== b.dataset.p));
    if (b.dataset.p === "push") cargarPush().catch((err) => aviso($("#msg"), false, err.message));
  };

  /* ---------- Acciones ---------- */
  $("#tabla").onchange = async (e) => {
    if (!e.target.matches("select")) return;
    try {
      await api(`api/admin/pedidos/${e.target.dataset.id}`, { method: "PUT", body: JSON.stringify({ estado: e.target.value }) });
      aviso($("#msg"), true, `Estado actualizado a «${e.target.value}».`);
    } catch (err) {
      aviso($("#msg"), false, err.message);
    }
  };

  $("#tabla").onclick = async (e) => {
    const b = e.target.closest("[data-borrar]");
    if (!b) return;
    if (!confirm(`¿Borrar definitivamente el pedido ${b.dataset.folio}? Esta acción no se puede deshacer.`)) return;
    try {
      await api(`api/admin/pedidos/${b.dataset.borrar}`, { method: "DELETE" });
      await cargarPedidos();
      aviso($("#msg"), true, `Pedido ${b.dataset.folio} borrado.`);
    } catch (err) {
      aviso($("#msg"), false, err.message);
    }
  };

  document.querySelector(".admin-limpieza").onclick = async (e) => {
    const estado = e.target.dataset.estado;
    if (!estado) return;
    if (!confirm(`¿Borrar TODOS los pedidos en estado "${estado}"? Esta acción no se puede deshacer.`)) return;
    try {
      const d = await api(`api/admin/pedidos?estado=${encodeURIComponent(estado)}`, { method: "DELETE" });
      await cargarPedidos();
      aviso($("#msg"), true, `${d.borrados} pedido(s) en estado "${estado}" borrado(s).`);
    } catch (err) {
      aviso($("#msg"), false, err.message);
    }
  };

  $("#t-consejos").onclick = async (e) => {
    const b = e.target.closest("[data-guardar]");
    if (!b) return;
    const fila = b.closest("tr");
    const datos = Object.fromEntries(["titulo", "texto", "riego"].map((n) => [n, fila.querySelector(`[name=${n}]`).value]));
    try {
      await api(`api/admin/consejos/${b.dataset.guardar}`, { method: "PUT", body: JSON.stringify(datos) });
      aviso($("#msg"), true, `Consejo del paso ${b.dataset.guardar} actualizado en la base de datos.`);
      cargarConsejos();
    } catch (err) {
      aviso($("#msg"), false, err.message);
    }
  };

  $("#f-push").onsubmit = async (e) => {
    e.preventDefault();
    try {
      const d = await api("api/admin/push/difundir", { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(e.target))) });
      aviso($("#push-msg"), true, `Notificación enviada: ${d.enviadas} de ${d.total} entregada(s), ${d.fallidas} fallida(s).`);
      cargarPush();
    } catch (err) {
      aviso($("#push-msg"), false, err.message);
    }
  };
})();
