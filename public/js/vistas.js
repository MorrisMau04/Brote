/* Brote – Mejora opcional de las vistas generadas en el servidor.
   La página ya llega completa desde el servidor; este script solo agrega el botón
   de imprimir y registra el service worker (la vista funciona igual sin JavaScript). */
(() => {
  "use strict";
  const imprimir = document.getElementById("imprimir");
  if (imprimir) {
    imprimir.hidden = false;
    imprimir.addEventListener("click", () => window.print());
  }
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
})();
