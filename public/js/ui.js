/* ==========================================================================
   Brote – Interfaz general
     1. Menú móvil accesible (C, con Escape y aria-expanded)
     2. Indicador "Scroll" que desaparece al desplazarse (A)
     3. Aviso de conexión (B)
     4. Cómo crece: control de etapas (C) con días por hierba (A, B)
     5. Video: tres clips (A, B, C)
     6. Galería: si falta una foto se muestra un emoji (A)
   ========================================================================== */
(() => {
  "use strict";
  const { HIERBAS, ETAPAS_GUIA } = window.BroteDatos;

  /* 1. Menú móvil */
  const menu = $("#menu"), nav = $("#nav");
  function alternarMenu(abrir) {
    nav.classList.toggle("abierto", abrir);
    menu.setAttribute("aria-expanded", String(abrir));
    menu.setAttribute("aria-label", abrir ? "Cerrar menú" : "Abrir menú");
  }
  menu.onclick = () => alternarMenu(!nav.classList.contains("abierto"));
  nav.onclick = (e) => { if (e.target.closest("a")) alternarMenu(false); };
  addEventListener("keydown", (e) => { if (e.key === "Escape") alternarMenu(false); });

  /* 2. Indicador de scroll */
  const scroll = $("#scroll");
  const alDesplazar = () => scroll.classList.toggle("oculto", scrollY > 40);
  addEventListener("scroll", alDesplazar, { passive: true });
  alDesplazar();

  /* 3. Aviso de conexión (B): por el estado del navegador y por las llamadas a la API que fallan */
  const red = (enLinea = navigator.onLine) => { $("#aviso-red").hidden = enLinea; };
  addEventListener("online", () => red(true));
  addEventListener("offline", () => red(false));
  document.addEventListener("brote:red", (e) => red(e.detail && navigator.onLine));
  red();

  /* 4. Cómo crece */
  const control = $("#etapa"), imagen = $("#etapa-img");
  let hierba = "albahaca";
  $("#etapa-hierbas").append(...Object.entries(HIERBAS).map(([id, h]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.h = id;
    b.textContent = `${h.emoji} ${h.nombre}`;
    return b;
  }));
  function pintarEtapa(cambiarImagen) {
    const h = HIERBAS[hierba];
    const i = Number(control.value);
    const e = ETAPAS_GUIA[i];
    const dia = e.dia(h);
    $$("#etapa-hierbas button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.h === hierba)));
    $("#etapa-marcas").replaceChildren(...ETAPAS_GUIA.map((x) => Object.assign(document.createElement("span"), { textContent: "Día " + x.dia(h) })));
    $("#etapa-titulo").textContent = `Día ${dia} · ${e.titulo}`;
    $("#etapa-texto").textContent = i === 3 ? `${e.texto} ${h.alCosechar}` : i === 1 ? `${e.texto} En ${h.nombre.toLowerCase()} suele pasar entre el día ${h.germinaRango[0]} y el ${h.germinaRango[1]}.` : e.texto;
    control.setAttribute("aria-valuetext", `Día ${dia}, ${e.titulo}`);
    if (!cambiarImagen) return;
    imagen.classList.add("cambia");
    setTimeout(() => {
      imagen.src = `img/etapa-${i}.svg`;
      imagen.alt = e.alt;
      imagen.classList.remove("cambia");
    }, 150);
  }
  control.oninput = () => pintarEtapa(true);
  $("#etapa-hierbas").onclick = (e) => {
    const b = e.target.closest("button[data-h]");
    if (!b) return;
    hierba = b.dataset.h;
    pintarEtapa(false);
  };
  pintarEtapa(false);

  /* 5. Video */
  const reproductor = $("#video-reproductor");
  $("#video-lista").onclick = (e) => {
    const b = e.target.closest("button[data-src]");
    if (!b || b.getAttribute("aria-pressed") === "true") return;
    $$("#video-lista button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    reproductor.pause();
    reproductor.poster = b.dataset.poster;
    reproductor.querySelector("source").src = b.dataset.src;
    reproductor.load();
    $("#video-descripcion").textContent = b.dataset.texto;
  };

  /* 6. Galería con respaldo */
  $$(".foto img").forEach((img) => {
    img.addEventListener("error", () => {
      const f = img.closest(".foto");
      const r = document.createElement("div");
      r.className = "respaldo";
      r.setAttribute("aria-hidden", "true");
      r.textContent = f.dataset.respaldo || "🌿";
      img.replaceWith(r);
    }, { once: true });
  });
})();
