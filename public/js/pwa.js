/* ==========================================================================
   Brote – App instalable (PWA)
     · Registro del service worker (A, B, C).
     · Botón "Instalar app" con beforeinstallprompt (A, B) e instrucciones para
       iPhone, que no tiene ese evento (C).
     · Versión visible en el pie y aviso cuando hay una versión nueva (C).
   ========================================================================== */
(() => {
  "use strict";
  const sw = "serviceWorker" in navigator && location.protocol.startsWith("http");
  if (sw) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));

  /* Instalación */
  let instalador;
  const enStandalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const boton = $("#instalar");
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    instalador = e; // Chrome y Edge en Android, Windows, macOS y Linux
    boton.hidden = false;
  });
  if (/iphone|ipad|ipod/i.test(navigator.userAgent) && !enStandalone) boton.hidden = false;

  boton.onclick = async () => {
    if (!instalador) {
      alert("Para instalar Brote en tu iPhone:\n\n1. Toca el botón Compartir de Safari.\n2. Elige «Agregar a inicio».\n3. Toca «Agregar».");
      return;
    }
    instalador.prompt();
    await instalador.userChoice;
    instalador = null;
    boton.hidden = true;
  };
  addEventListener("appinstalled", () => { boton.hidden = true; });

  /* Versión y actualización */
  $("#toast-recargar").onclick = () => location.reload();
  if (!sw) return;
  const pedirVersion = () => navigator.serviceWorker.controller?.postMessage("version");
  navigator.serviceWorker.addEventListener("message", (e) => {
    if (e.data?.version) $("#version").textContent = "Versión " + e.data.version;
  });
  const habiaControl = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    pedirVersion();
    if (!habiaControl) return; // primera instalación, no es una actualización
    const t = $("#toast-actualizacion");
    t.hidden = false;
    setTimeout(() => (t.hidden = true), 8000);
  });
  pedirVersion();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {});
  });
})();
