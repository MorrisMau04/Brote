/* ==========================================================================
   Brote – Avisos push (navegador). Fusión de B y C.
     · El permiso se pide solo cuando la persona toca "Activar avisos" (B, C).
     · Riego a la hora elegida con las plantas de Mi huerto (B) y consejo del día
       de la guía (C), cada uno con su casilla y su hora.
     · Notificación de prueba enviada por el servidor (B, C).
     · Avisos de cambio de pedido desde "Consulta tu pedido" (B).
     · En iPhone explica que hay que instalar la app primero (C); envía la plataforma (C).
   Requiere HTTPS (o localhost).
   ========================================================================== */
(() => {
  "use strict";
  const { local, api, mostrar } = window.Brote;
  const PREFS = "brote.avisos";
  const compatible = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && location.protocol.startsWith("http");
  const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const instalada = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

  // Preferencias (migra las claves de B: "brote.avisos.hora" y "brote.avisos.hora.activo")
  const prefs = { activo: false, riego: true, hora: "08:00", consejo: true, consejoHora: "09:00", ...local.leer(PREFS, {}) };
  if (local.texto("brote.avisos.hora")) { prefs.hora = local.texto("brote.avisos.hora"); local.borrar("brote.avisos.hora"); }
  if (local.texto("brote.avisos.hora.activo") === "1") { prefs.activo = true; local.borrar("brote.avisos.hora.activo"); }
  const guardarPrefs = () => local.guardar(PREFS, prefs);
  guardarPrefs();

  function plataforma() {
    const ua = navigator.userAgent;
    const so = /android/i.test(ua) ? "Android" : esIOS ? "iOS" : /windows/i.test(ua) ? "Windows" : /mac/i.test(ua) ? "macOS" : /linux/i.test(ua) ? "Linux" : "Otro";
    return so + (instalada ? " (app instalada)" : " (navegador)");
  }
  const aBytes = (b64) => Uint8Array.from(atob(b64.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(b64.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
  const llamar = async (ruta, metodo, cuerpo) => {
    const r = await api(ruta, { method: metodo, body: cuerpo });
    if (r.sinRed) throw Object.assign(new Error("Sin conexión con el servidor. Inténtalo de nuevo cuando tengas Internet."), { sinRed: true });
    if (!r.ok) throw new Error(r.datos.error || "No se pudo completar la acción.");
    return r.datos;
  };
  const registro = () => navigator.serviceWorker.ready;
  const suscripcion = async () => (await registro()).pushManager.getSubscription();

  /* Suscribir / cancelar */
  async function activar() {
    if (!compatible) throw new Error("Este navegador no admite notificaciones push.");
    if (esIOS && !instalada) throw new Error("En iPhone las notificaciones solo funcionan con la app instalada: toca Compartir › Agregar a inicio y abre Brote desde tu pantalla de inicio.");
    const permiso = await Notification.requestPermission(); // se llama desde un toque del usuario
    if (permiso !== "granted") throw new Error(permiso === "denied" ? "Bloqueaste las notificaciones. Actívalas desde los permisos del sitio en tu navegador." : "No se concedió el permiso.");
    const reg = await registro();
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const { publicKey, clave } = await llamar("api/push/clave", "GET");
      // Si el servicio de push del navegador no responde, no se queda esperando para siempre (B)
      const limite = new Promise((_, no) => setTimeout(() => no(new Error("No se pudo conectar con el servicio de notificaciones. Revisa tu conexión e inténtalo de nuevo.")), 12000));
      sub = await Promise.race([reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: aBytes(publicKey || clave) }), limite]);
    }
    await llamar("api/push/suscribir", "POST", { subscription: sub.toJSON(), plataforma: plataforma(), tz: new Date().getTimezoneOffset() });
    return sub;
  }
  async function desactivar() {
    const sub = await suscripcion();
    if (!sub) return;
    await llamar("api/push/suscribir", "DELETE", { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe();
  }

  /* Riego y consejo: se envían las plantas de Mi huerto */
  async function sincronizar() {
    const sub = compatible && (await suscripcion());
    if (!sub) return;
    const plantas = window.BroteHuerto ? window.BroteHuerto.recordatorios() : [];
    await llamar("api/push/recordatorios", "POST", {
      endpoint: sub.endpoint, activo: prefs.riego, hora: prefs.hora, tz: new Date().getTimezoneOffset(), plantas,
      consejo: { activo: prefs.consejo, hora: prefs.consejoHora },
    });
  }
  let espera;
  const programar = () => {
    clearTimeout(espera);
    espera = setTimeout(() => prefs.activo && sincronizar().catch(() => {}), 1500);
  };
  document.addEventListener("brote:huerto", programar);

  /* Panel "Avisos en tu teléfono" */
  const texto = $("#avisos-texto"), aviso = $("#avisos-aviso");
  const btnOn = $("#avisos-activar"), btnProbar = $("#avisos-probar"), btnOff = $("#avisos-desactivar");
  const campos = { riego: $("#avisos-riego"), hora: $("#avisos-hora"), consejo: $("#avisos-consejo"), consejoHora: $("#avisos-consejo-hora") };
  const decir = (t, ok = true) => mostrar(aviso, ok, t);

  async function pintar() {
    if (!compatible) {
      btnOn.hidden = true;
      texto.textContent = esIOS && !instalada
        ? "En iPhone o iPad, instala Brote en la pantalla de inicio (Compartir › Agregar a inicio) y ábrela desde ahí para recibir avisos."
        : "Este navegador no admite notificaciones push. Puedes usar los recordatorios de calendario (.ics) de Mi huerto.";
      return;
    }
    const sub = await suscripcion().catch(() => null);
    const activo = !!sub && Notification.permission === "granted";
    if (prefs.activo !== activo) { prefs.activo = activo; guardarPrefs(); }
    btnOn.hidden = activo;
    btnProbar.hidden = !activo;
    btnOff.hidden = !activo;
    $("#avisos-opciones").hidden = !activo;
    campos.riego.checked = prefs.riego;
    campos.hora.value = prefs.hora;
    campos.consejo.checked = prefs.consejo;
    campos.consejoHora.value = prefs.consejoHora;
    texto.textContent = activo
      ? "Avisos activados: te diremos cuándo toca regar y el consejo de tu huerto, aunque Brote esté cerrada."
      : "Activa los avisos y te recordamos regar y el consejo de tu huerto, aunque Brote esté cerrada.";
  }

  btnOn.onclick = async () => {
    btnOn.disabled = true;
    try {
      const sub = await activar();
      prefs.activo = true; guardarPrefs();
      await sincronizar();
      await llamar("api/push/prueba", "POST", { endpoint: sub.endpoint }).catch(() => {});
      decir("¡Listo! Los avisos quedaron activados. Debe llegarte una notificación de prueba en unos segundos.");
      await pintar();
    } catch (e) {
      decir(e.message, false);
    }
    btnOn.disabled = false;
  };
  btnProbar.onclick = async () => {
    try {
      const sub = await suscripcion();
      if (!sub) return pintar();
      await llamar("api/push/prueba", "POST", { endpoint: sub.endpoint });
      decir("Notificación enviada desde el servidor. Debe aparecer en unos segundos.");
    } catch (e) {
      decir(e.message, false);
    }
  };
  btnOff.onclick = async () => {
    await desactivar().catch(() => {});
    prefs.activo = false; guardarPrefs();
    decir("Avisos desactivados.");
    pintar();
  };
  Object.entries(campos).forEach(([k, el]) => el.addEventListener("change", () => {
    prefs[k] = el.type === "checkbox" ? el.checked : el.value;
    guardarPrefs();
    sincronizar().catch(() => {});
  }));
  pintar();

  /* Avisos de pedido (Consulta tu pedido) */
  document.addEventListener("brote:pedido", (e) => {
    const salida = $("#estado");
    if (!salida || !compatible) return;
    salida.parentElement.querySelector(".aviso-pedido")?.remove();
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn btn-claro btn-chico aviso-pedido";
    b.textContent = "🔔 Avisarme cuando cambie mi pedido";
    b.onclick = async () => {
      b.disabled = true;
      try {
        const sub = await activar();
        await llamar("api/push/pedido", "POST", { endpoint: sub.endpoint, folio: e.detail.folio, correo: e.detail.correo });
        b.textContent = "✅ Te avisaremos cuando cambie";
        pintar();
      } catch (err) {
        b.disabled = false;
        mostrar(salida, false, err.message);
      }
    };
    salida.after(b);
  });

  // Al abrir la app se renuevan los datos en el servidor (si los avisos están activos)
  if (compatible && prefs.activo) setTimeout(() => sincronizar().catch(() => {}), 2000);

  window.BrotePush = { compatible, activar, desactivar, sincronizar };
})();
