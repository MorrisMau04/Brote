/* Brote – Tema visual. Se carga en <head> para aplicar el tema antes de pintar la página.
   Tres temas conservan la identidad de cada proyecto original:
   huerto (C, predeterminado) · pergamino (A) · clasico (B). La elección se guarda en el dispositivo. */
(() => {
  const CLAVE = "brote.tema";
  const TEMAS = { huerto: "#15352a", pergamino: "#e5e4e0", clasico: "#173d2a" };
  let tema = "huerto";
  try { const t = localStorage.getItem(CLAVE); if (TEMAS[t]) tema = t; } catch {}
  document.documentElement.dataset.tema = tema;

  const pintarColor = (t) => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = TEMAS[t];
  };
  document.addEventListener("DOMContentLoaded", () => {
    pintarColor(tema);
    const sel = document.getElementById("tema");
    if (!sel) return;
    sel.value = tema;
    sel.addEventListener("change", () => {
      tema = TEMAS[sel.value] ? sel.value : "huerto";
      document.documentElement.dataset.tema = tema;
      pintarColor(tema);
      try { localStorage.setItem(CLAVE, tema); } catch {}
    });
  });
})();
