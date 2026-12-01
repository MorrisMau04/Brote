/* ==========================================================================
   Brote – Diario de mi huerto (C), integrado con Mi huerto
     · Fotos del crecimiento en el dispositivo (IndexedDB "brote-diario"), reducidas a 1280 px.
     · Cámara o galería, fecha y nota por foto.
     · Tarjeta para compartir hecha con canvas + Web Share API (o descarga).
     · Día del cultivo, etapa, barra de avance y consejo de la guía.
   Integración: cada foto puede asociarse a una planta de Mi huerto (plantaId) y los días
   se cuentan desde la siembra de esa planta. Si alguien usaba C, su fecha de siembra se
   convierte en un kit de tres plantas en Mi huerto.
   ========================================================================== */
(() => {
  "use strict";
  const { mostrar, fechas } = window.Brote;
  const { hoyISO, diasEntre } = fechas;
  const H = () => window.BroteHuerto;
  const { HIERBAS } = window.BroteDatos;
  const BD_NOMBRE = "brote-diario";
  let bd;

  /* ---------- IndexedDB (mismo esquema que C: versión 1, almacenes "fotos" y "ajustes") ---------- */
  function abrirBD() {
    return new Promise((ok, mal) => {
      const pet = indexedDB.open(BD_NOMBRE, 1);
      pet.onupgradeneeded = () => {
        const b = pet.result;
        b.createObjectStore("fotos", { keyPath: "id", autoIncrement: true }).createIndex("fecha", "fecha");
        b.createObjectStore("ajustes");
      };
      pet.onsuccess = () => ok(pet.result);
      pet.onerror = () => mal(pet.error);
    });
  }
  function tx(almacen, modo, accion) {
    return new Promise((ok, mal) => {
      const t = bd.transaction(almacen, modo);
      const pet = accion(t.objectStore(almacen));
      t.oncomplete = () => ok(pet?.result);
      t.onerror = () => mal(t.error);
    });
  }
  const leerFotos = () => tx("fotos", "readonly", (s) => s.index("fecha").getAll());
  const guardarFoto = (foto) => tx("fotos", "readwrite", (s) => s.add(foto));
  const borrarFoto = (id) => tx("fotos", "readwrite", (s) => s.delete(id));
  const leerAjuste = (k) => tx("ajustes", "readonly", (s) => s.get(k));
  const guardarAjuste = (k, v) => tx("ajustes", "readwrite", (s) => s.put(v, k));
  const borrarAjuste = (k) => tx("ajustes", "readwrite", (s) => s.delete(k));

  /* ---------- Planta de referencia ---------- */
  let elegida = ""; // id de la planta elegida en el diario ("" = todo el huerto)
  function referencia() {
    const plantas = H().plantas();
    const sembradas = plantas.filter((p) => diasEntre(p.siembra, hoyISO()) >= 0);
    return plantas.find((p) => p.id === elegida) || sembradas.sort((a, b) => (a.siembra < b.siembra ? -1 : 1))[0] || plantas[0] || null;
  }
  const diaDe = (fecha, siembra) => Math.max(0, diasEntre(siembra, fecha));
  const siembraDeFoto = (f, ref) => {
    const p = f.plantaId && H().plantas().find((x) => x.id === f.plantaId);
    return (p || ref || { siembra: f.fecha }).siembra;
  };
  const fechaLarga = (iso) => new Date(iso + "T12:00").toLocaleDateString("es-MX", { day: "numeric", month: "long" });
  const avisoDiario = (texto, ok = true) => mostrar($("#diario-aviso"), ok, texto);

  /* ---------- Imágenes ---------- */
  function comprimir(archivo, max = 1280) {
    return new Promise((ok, mal) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * k);
        c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        c.toBlob((b) => (b ? ok(b) : mal()), "image/jpeg", 0.82);
      };
      img.onerror = mal;
      img.src = URL.createObjectURL(archivo);
    });
  }
  function cargarImagen(blob) {
    return new Promise((ok, mal) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = mal;
      img.src = URL.createObjectURL(blob);
    });
  }

  /* ---------- Pantalla ---------- */
  let urls = [];
  async function pintar() {
    if (!bd) return;
    const plantas = H().plantas();
    const ref = referencia();
    const sembrada = ref && diasEntre(ref.siembra, hoyISO()) >= 0;
    const todas = await leerFotos();
    const fotos = elegida ? todas.filter((f) => !f.plantaId || f.plantaId === elegida) : todas;

    $("#diario-siembra-zona").hidden = plantas.length > 0;
    $("#diario-planta-zona").hidden = !plantas.length;
    const sel = $("#diario-planta");
    sel.replaceChildren(new Option("Todo mi huerto", ""), ...plantas.map((p) => new Option(`${HIERBAS[p.hierba].emoji} ${H().nombreDe(p)}`, p.id)));
    sel.value = plantas.some((p) => p.id === elegida) ? elegida : "";
    $("#form-diario").hidden = !sembrada;
    $("#diario-compartir").hidden = !fotos.length;

    const consejoCaja = $("#diario-consejo");
    if (!ref) {
      $("#diario-estado").textContent = "Indica el día en que sembraste para empezar tu diario.";
      $("#diario-barra").style.width = "0%";
      consejoCaja.hidden = true;
    } else {
      const h = HIERBAS[ref.hierba], d = H().diasDe(ref), etapa = H().etapaDe(ref);
      const nombre = elegida ? H().nombreDe(ref).toLowerCase() : "huerto";
      const estado = $("#diario-estado");
      estado.textContent = "";
      if (d < 0) {
        estado.append(`Tu siembra será en ${-d} día(s). Mientras, prepara tu kit y tu ventana.`);
      } else {
        const fuerte = document.createElement("strong");
        fuerte.textContent = `Día ${d}`;
        estado.append(fuerte, ` de tu ${nombre} · ${etapa.nombre}${d < h.cosecha ? ` · faltan ${h.cosecha - d} día(s) para la primera cosecha` : ""}`);
      }
      $("#diario-barra").style.width = Math.max(0, Math.min(100, (d / h.cosecha) * 100)) + "%";
      const c = H().consejoPara(ref);
      consejoCaja.hidden = !c;
      if (c) {
        consejoCaja.querySelector(".consejo-dia").textContent = `Consejo de la guía · paso ${c.paso} de 14 · ${c.Etapa}`;
        consejoCaja.querySelector("h3").textContent = c.Titulo;
        consejoCaja.querySelector(".consejo-texto").textContent = c.Texto;
        consejoCaja.querySelector(".consejo-riego").textContent = "Riego: " + c.Riego;
      }
    }

    const fecha = $("#diario-fecha");
    fecha.max = hoyISO();
    fecha.min = ref ? ref.siembra : "";
    if (!fecha.value || fecha.value > fecha.max || (ref && fecha.value < ref.siembra)) fecha.value = hoyISO();

    urls.forEach(URL.revokeObjectURL);
    urls = [];
    const lista = $("#diario-lista");
    lista.textContent = "";
    if (!fotos.length) {
      const p = document.createElement("p");
      p.className = "nota";
      p.textContent = "Todavía no hay fotos. Toma la primera para ver cómo crece tu planta día con día.";
      lista.append(p);
    }
    for (const f of fotos.slice().reverse()) {
      const url = URL.createObjectURL(f.imagen);
      urls.push(url);
      const planta = f.plantaId && plantas.find((x) => x.id === f.plantaId);
      const dia = diaDe(f.fecha, siembraDeFoto(f, ref));
      const li = document.createElement("li");
      li.className = "diario-foto";
      li.innerHTML = `<img alt="" loading="lazy"><div><strong></strong> <small></small><p hidden></p>
        <span class="diario-acciones"><button class="btn-mini" type="button" data-compartir="${f.id}">Compartir</button>
        <button class="btn-mini" type="button" data-borrar="${f.id}">Borrar</button></span></div>`;
      li.querySelector("img").src = url;
      li.querySelector("img").alt = `Foto del día ${dia}`;
      li.querySelector("strong").textContent = `Día ${dia}`;
      li.querySelector("small").textContent = fechaLarga(f.fecha) + (planta ? ` · ${H().nombreDe(planta)}` : "");
      if (f.nota) { const p = li.querySelector("p"); p.hidden = false; p.textContent = f.nota; } // texto del usuario, sin HTML
      lista.append(li);
    }
  }

  /* ---------- Eventos ---------- */
  $("#siembra").max = hoyISO();
  $("#siembra").onchange = (e) => {
    if (!e.target.value) return;
    H().agregarKit(e.target.value); // crea las tres plantas en Mi huerto y avisa con "brote:huerto"
    avisoDiario("Fecha de siembra guardada: tu kit ya aparece en Mi huerto.");
  };
  $("#diario-planta").onchange = async (e) => {
    elegida = e.target.value;
    await guardarAjuste("planta", elegida).catch(() => {});
    pintar();
  };

  let archivoElegido = null;
  function elegirFoto(e) {
    const f = e.target.files[0];
    archivoElegido = f || null;
    const vista = $("#diario-vista");
    if (!f) return (vista.hidden = true);
    if (vista.src) URL.revokeObjectURL(vista.src);
    vista.src = URL.createObjectURL(f);
    vista.hidden = false;
  }
  $("#diario-camara").onchange = elegirFoto;
  $("#diario-galeria").onchange = elegirFoto;

  $("#form-diario").onsubmit = async (e) => {
    e.preventDefault();
    if (!archivoElegido) return avisoDiario("Elige o toma una foto primero.", false);
    try {
      const imagen = await comprimir(archivoElegido);
      await guardarFoto({ fecha: $("#diario-fecha").value || hoyISO(), nota: $("#diario-nota").value.trim(), imagen, plantaId: elegida || null });
      e.target.reset();
      archivoElegido = null;
      $("#diario-vista").hidden = true;
      avisoDiario("Foto guardada en tu diario. Se queda en este dispositivo, incluso sin Internet.");
      pintar();
    } catch {
      avisoDiario("No se pudo leer la imagen. Intenta con otra foto.", false);
    }
  };

  $("#diario-lista").onclick = async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.borrar) {
      if (!confirm("¿Borrar esta foto de tu diario?")) return;
      await borrarFoto(Number(b.dataset.borrar));
      pintar();
    } else if (b.dataset.compartir) {
      const fotos = await leerFotos();
      compartir(fotos.filter((f) => f.id === Number(b.dataset.compartir)));
    }
  };
  $("#diario-compartir").onclick = async () => {
    const todas = await leerFotos();
    compartir(elegida ? todas.filter((f) => !f.plantaId || f.plantaId === elegida) : todas);
  };

  /* ---------- Tarjeta para compartir (canvas, de C) ---------- */
  async function crearTarjeta(fotos, ref) {
    const W = 1080, Hh = 1350, c = document.createElement("canvas");
    c.width = W; c.height = Hh;
    const g = c.getContext("2d");
    g.fillStyle = "#f7faf3"; g.fillRect(0, 0, W, Hh);
    g.fillStyle = "#15352a"; g.fillRect(0, 0, W, 170);
    g.fillStyle = "#b9dd5a"; g.fillRect(0, 170, W, 10);
    g.fillStyle = "#b9dd5a"; g.font = "700 60px Fraunces, Georgia, serif"; g.fillText("Brote", 80, 108);
    g.fillStyle = "#cfe3d6"; g.font = "500 30px Figtree, system-ui, sans-serif";
    g.textAlign = "right"; g.fillText(ref && elegida ? H().nombreDe(ref) : "Mi huerto en casa", W - 80, 104); g.textAlign = "left";

    // Hasta 4 fotos: la primera, la última y dos intermedias
    const elegidas = fotos.length <= 4 ? fotos : [0, 1, 2, 3].map((i) => fotos[Math.round((i * (fotos.length - 1)) / 3)]);
    const zona = { x: 80, y: 230, w: W - 160, h: 820 };
    const n = elegidas.length, col = n === 1 ? 1 : 2, fil = Math.ceil(n / col), gap = 20;
    const cw = (zona.w - gap * (col - 1)) / col, ch = (zona.h - gap * (fil - 1)) / fil;
    for (let i = 0; i < n; i++) {
      const img = await cargarImagen(elegidas[i].imagen);
      const x = zona.x + (i % col) * (cw + gap), y = zona.y + Math.floor(i / col) * (ch + gap);
      const k = Math.max(cw / img.width, ch / img.height), sw = cw / k, sh = ch / k;
      g.save();
      g.beginPath(); g.roundRect(x, y, cw, ch, 24); g.clip();
      g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, cw, ch);
      g.restore();
      URL.revokeObjectURL(img.src);
      const txt = "Día " + diaDe(elegidas[i].fecha, siembraDeFoto(elegidas[i], ref));
      g.font = "700 30px Figtree, system-ui, sans-serif";
      const tw = g.measureText(txt).width + 36;
      g.fillStyle = "rgba(21,53,42,.85)"; g.beginPath(); g.roundRect(x + 18, y + ch - 66, tw, 48, 24); g.fill();
      g.fillStyle = "#fff"; g.fillText(txt, x + 36, y + ch - 32);
    }

    const ultima = fotos.at(-1);
    const ultimo = diaDe(ultima.fecha, siembraDeFoto(ultima, ref));
    const cosecha = ref ? HIERBAS[ref.hierba].cosecha : 14;
    g.fillStyle = "#15352a"; g.font = "700 54px Fraunces, Georgia, serif";
    g.fillText(ultimo >= cosecha ? `¡Primera cosecha en ${ultimo} días!` : `Día ${ultimo}: ${(ref ? H().etapaDe(ref).nombre : "creciendo").toLowerCase()}`, 80, 1140);
    g.fillStyle = "#4c6156"; g.font = "400 32px Figtree, system-ui, sans-serif";
    g.fillText(`${fotos.length} foto(s) en mi diario · ${location.host || "Brote"}`, 80, 1200);
    g.fillStyle = "#2f7d4f"; g.font = "600 32px Figtree, system-ui, sans-serif";
    g.fillText("#MiHuertoBrote", 80, 1270);
    return new Promise((ok) => c.toBlob(ok, "image/png"));
  }

  async function compartir(fotos) {
    if (!fotos.length) return;
    const ref = referencia();
    const blob = await crearTarjeta(fotos, ref);
    const archivo = new File([blob], "mi-huerto-brote.png", { type: "image/png" });
    const ultima = fotos.at(-1);
    const datos = { title: "Mi huerto Brote", text: `Mi huerto va en el día ${diaDe(ultima.fecha, siembraDeFoto(ultima, ref))} 🌱 Así ha crecido. #MiHuertoBrote`, files: [archivo] };
    try {
      if (navigator.canShare?.(datos)) {
        await navigator.share(datos);
        return avisoDiario("¡Compartido!");
      }
      if (navigator.share) {
        await navigator.share({ title: datos.title, text: datos.text, url: location.origin });
        avisoDiario("Tu navegador no permite compartir imágenes; se compartió el enlace y la tarjeta se descargó.");
      }
    } catch (err) {
      if (err.name === "AbortError") return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = archivo.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    if (!navigator.share) avisoDiario("Este navegador no tiene menú para compartir, así que se descargó la tarjeta de tu huerto.");
  }

  /* ---------- Inicio ---------- */
  if (!("indexedDB" in window)) {
    $("#diario .panel-diario").innerHTML = "<p class='nota'>Tu navegador no permite guardar el diario.</p>";
    return;
  }
  abrirBD().then(async (b) => {
    bd = b;
    // Migración de C: su fecha de siembra única se convierte en un kit en Mi huerto
    const siembraC = await leerAjuste("siembra");
    if (siembraC) {
      if (!H().plantas().length) H().agregarKit(siembraC);
      await borrarAjuste("siembra");
    }
    elegida = (await leerAjuste("planta")) || "";
    pintar();
  }).catch(() => avisoDiario("No se pudo abrir el diario en este navegador.", false));

  document.addEventListener("brote:huerto", () => pintar());
})();
