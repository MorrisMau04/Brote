/* ==========================================================================
   Brote – Utilidades compartidas por todos los módulos de la página.
   Antes cada proyecto repetía las suyas ($, dinero/money, mostrar/mensaje,
   leerLocal/guardarLocal). Aquí viven una sola vez, en window.Brote.
   ========================================================================== */
const $ = (selector, raiz = document) => raiz.querySelector(selector);
const $$ = (selector, raiz = document) => [...raiz.querySelectorAll(selector)];

window.Brote = (() => {
  "use strict";

  const dinero = (n) => Number(n).toLocaleString("es-MX", { style: "currency", currency: "MXN" });

  // Mensaje de éxito u error dentro de un elemento (A, B y C tenían la misma función con nombres distintos)
  function mostrar(el, ok, texto) {
    if (!el) return;
    el.className = ok ? "ok" : "error";
    el.textContent = texto;
  }

  // Almacenamiento local seguro: si el navegador lo bloquea, la página sigue funcionando (A, B)
  const local = {
    leer(clave, respaldo) {
      try {
        const v = localStorage.getItem(clave);
        return v === null ? respaldo : JSON.parse(v);
      } catch {
        return respaldo;
      }
    },
    guardar(clave, valor) {
      try { localStorage.setItem(clave, JSON.stringify(valor)); } catch {}
    },
    borrar(clave) {
      try { localStorage.removeItem(clave); } catch {}
    },
    texto(clave) {
      try { return localStorage.getItem(clave); } catch { return null; }
    },
  };

  // Llama a la API y devuelve { ok, datos, sinRed, desdeCache } (B + el encabezado X-Desde-Cache de C)
  async function api(ruta, opciones = {}) {
    let r;
    try {
      r = await fetch(ruta, {
        ...opciones,
        headers: opciones.body ? { "Content-Type": "application/json", ...(opciones.headers || {}) } : opciones.headers,
        body: opciones.body && typeof opciones.body !== "string" ? JSON.stringify(opciones.body) : opciones.body,
      });
    } catch {
      // También detecta "conectado sin Internet", que navigator.onLine no ve
      document.dispatchEvent(new CustomEvent("brote:red", { detail: false }));
      return { ok: false, sinRed: true, datos: { error: "Sin conexión. Intenta de nuevo cuando estés en línea." } };
    }
    // X-Desde-Cache: "1" = la red falló y respondió la copia (sin conexión) · "swr" = copia inmediata (no se sabe) · nada = respondió el servidor
    const origen = r.headers.get("X-Desde-Cache");
    if (origen !== "swr") document.dispatchEvent(new CustomEvent("brote:red", { detail: origen !== "1" }));
    try {
      return { ok: r.ok, estado: r.status, sinRed: false, desdeCache: origen === "1", datos: await r.json() };
    } catch {
      return { ok: false, estado: r.status, sinRed: false, datos: { error: "El servidor no respondió como se esperaba. Intenta más tarde." } };
    }
  }

  /* Fechas en hora local, siempre como "AAAA-MM-DD" (sin zonas horarias) */
  const dos = (n) => String(n).padStart(2, "0");
  const aISO = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
  const hoyISO = () => aISO(new Date());
  const aFecha = (iso) => {
    const [a, m, d] = String(iso).split("-").map(Number);
    return new Date(a, m - 1, d);
  };
  const esFecha = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && aISO(aFecha(v)) === v;
  const diasEntre = (a, b) => Math.round((aFecha(b) - aFecha(a)) / 86400000); // positivo si b es posterior
  const sumarDias = (iso, n) => {
    const f = aFecha(iso);
    f.setDate(f.getDate() + n);
    return aISO(f);
  };
  const plural = (n, uno, varios) => (Math.abs(n) === 1 ? uno : varios);

  // Hay servidor (http/https). Al abrir index.html directo (file://) la tienda usa el modo demostración de C.
  const conServidor = location.protocol.startsWith("http");

  return { dinero, mostrar, local, api, fechas: { aISO, hoyISO, aFecha, esFecha, diasEntre, sumarDias }, plural, conServidor };
})();
