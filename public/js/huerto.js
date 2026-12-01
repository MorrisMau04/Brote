/* ==========================================================================
   Brote – Mi huerto
   Fusión de los tres "Mi huerto" originales:
     · B: varias plantas con apodo, registro de riego, cosechas, tareas de hoy,
          diagnóstico con pista según el registro de riego, recordatorios .ics.
     · A: fecha de siembra futura ("Por sembrar"), anillo de avance, lista de hitos
          con fechas, texto "qué hacer hoy", .ics con revisión de brotes y cosecha,
          "Para evitarlo" en el diagnóstico.
     · C: consejo de la guía (tabla Consejos del servidor) según el avance de cada planta.
   Todo se guarda en el dispositivo (localStorage) y funciona SIN Internet.
   Expone window.BroteHuerto para el diario (diario.js) y los avisos (push.js).
   ========================================================================== */
(() => {
  "use strict";
  const { HIERBAS, SINTOMAS, pasoGuia } = window.BroteDatos;
  const { local, mostrar, plural, fechas, api, conServidor } = window.Brote;
  const { aISO, hoyISO, aFecha, esFecha, diasEntre, sumarDias } = fechas;

  const CLAVE = "brote.huerto";
  const MAX_PASADO = 120, MAX_FUTURO = 60; // límites de la fecha de siembra (A)

  /* 1. CARGA Y MIGRACIÓN ------------------------------------------------------ */
  function normalizar(lista) {
    if (!Array.isArray(lista)) return [];
    return lista
      .filter((p) => p && typeof p.id === "string" && HIERBAS[p.hierba] && esFecha(p.siembra))
      .map((p) => ({
        id: p.id,
        hierba: p.hierba,
        apodo: typeof p.apodo === "string" ? p.apodo.slice(0, 24) : "",
        siembra: p.siembra,
        riegos: (Array.isArray(p.riegos) ? p.riegos.filter(esFecha) : []).sort().slice(-14),
        cosechas: Number.isInteger(p.cosechas) && p.cosechas > 0 ? p.cosechas : 0,
        ultimaCosecha: esFecha(p.ultimaCosecha) ? p.ultimaCosecha : null,
      }));
  }
  let plantas = normalizar(local.leer(CLAVE, []));
  const guardar = () => local.guardar(CLAVE, plantas);
  const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  function crearPlanta(hierba, siembra, apodo = "") {
    const p = { id: nuevoId(), hierba, apodo: String(apodo || "").trim().slice(0, 24), siembra, riegos: [], cosechas: 0, ultimaCosecha: null };
    plantas.push(p);
    return p;
  }
  // Un kit trae las tres hierbas sembradas el mismo día (modelo de A y C)
  function agregarKit(siembra) {
    const nuevas = Object.keys(HIERBAS).map((h) => crearPlanta(h, siembra));
    guardar();
    pintar();
    return nuevas;
  }

  // A guardaba una sola fecha de siembra ("brote.siembra", texto plano): se convierte en un kit
  const fechaA = local.texto("brote.siembra");
  if (esFecha(fechaA)) {
    if (!plantas.length) Object.keys(HIERBAS).forEach((h) => crearPlanta(h, fechaA));
    guardar();
    local.borrar("brote.siembra");
  }
  ["brote.recetario.hierbas", "brote.recetario.favoritas"].forEach(local.borrar); // claves viejas de B

  /* 2. CÁLCULOS ---------------------------------------------------------------- */
  const nombreDe = (p) => p.apodo || HIERBAS[p.hierba].nombre;
  const diasDe = (p) => diasEntre(p.siembra, hoyISO()); // negativo = por sembrar
  const sembrada = (p) => diasDe(p) >= 0;
  // Mientras no termina el plazo de germinación se rocía a diario (A); después, cada N días (B)
  const germinando = (p) => sembrada(p) && diasDe(p) <= HIERBAS[p.hierba].germinaRango[1];
  const ultimoRiego = (p) => (p.riegos.length ? p.riegos[p.riegos.length - 1] : p.siembra);
  const regadaHoy = (p) => p.riegos.includes(hoyISO());
  const intervaloRiego = (p) => (germinando(p) ? 1 : HIERBAS[p.hierba].riegoCada);
  const riegoEn = (p) => (sembrada(p) ? intervaloRiego(p) - diasEntre(ultimoRiego(p), hoyISO()) : -diasDe(p)); // 0 = hoy
  const puedeCosechar = (p) => {
    const h = HIERBAS[p.hierba];
    if (diasDe(p) < h.cosecha) return false;
    return !p.ultimaCosecha || diasEntre(p.ultimaCosecha, hoyISO()) >= h.entreCosechas;
  };

  function etapaDe(p) {
    const h = HIERBAS[p.hierba];
    const d = diasDe(p);
    if (d < 0) return { id: "por-sembrar", nombre: "Por sembrar", titulo: "Prepara tu siembra",
      consejo: `Faltan ${-d} ${plural(-d, "día", "días")} para tu fecha de siembra. Ten a la mano el kit y la guía paso a paso.` };
    if (d < h.germinaRango[0]) return { id: "germinando", nombre: "Germinando", titulo: "Mantén la superficie húmeda",
      consejo: "Todavía no se ve nada y es normal: bajo la tierra ya está pasando algo. Rocía un poco de agua una vez al día, sin encharcar, en un lugar cálido y con luz, sin sol fuerte." };
    if (d <= h.germinaRango[1]) return { id: "brotando", nombre: "Brotando", titulo: "Ya pueden asomar los brotes",
      consejo: "Sigue rociando para mantener la humedad. Cuando veas los primeros brotes, acerca la maceta a la ventana más luminosa." };
    if (d < Math.round(h.cosecha * 0.4)) return { id: "plantula", nombre: "Plántula", titulo: "Dale luz y riega con medida",
      consejo: `Ya salieron las primeras hojitas. ${h.humedad} ${h.luz}` };
    if (d < h.cosecha) return { id: "creciendo", nombre: "Creciendo", titulo: "Gira la maceta y vigila la humedad",
      consejo: `Gira la maceta un cuarto de vuelta cada 3 días para que crezca pareja. ${h.humedad}` };
    if (puedeCosechar(p)) return { id: "lista", nombre: "Lista para cosechar", titulo: "¡Ya puedes cosechar!", consejo: h.alCosechar };
    return { id: "produccion", nombre: "En producción", titulo: "Deja que se recupere", consejo: "Está descansando después del último corte. " + h.alCosechar };
  }

  // Pista basada en el registro de riego (B), solo para síntomas relacionados con el agua
  function pistaRiego(p, agua) {
    if (!agua || !sembrada(p)) return null;
    const h = HIERBAS[p.hierba];
    const hoy = hoyISO();
    const cada = intervaloRiego(p);
    const sin = diasEntre(ultimoRiego(p), hoy);
    const ultimaSemana = p.riegos.filter((f) => diasEntre(f, hoy) < 7).length;
    if (ultimaSemana > Math.ceil(7 / cada) && agua !== "falta")
      return `En tu registro la regaste ${ultimaSemana} veces en la última semana; para ${h.nombre.toLowerCase()} lo normal es cada ${cada} ${plural(cada, "día", "días")}. Puede ser exceso de riego: deja secar antes de volver a regar.`;
    if (sin >= cada * 2 && agua !== "exceso")
      return `Llevas ${sin} días sin riego registrado y lo normal es cada ${cada}. Puede faltarle agua: revisa el sustrato y riega si está seco.`;
    return `Según tu registro, el riego se ve dentro de lo normal (último riego hace ${sin} ${plural(sin, "día", "días")}). Si el sustrato no está ni seco ni empapado, la causa probable es otra: revisa luz y temperatura.`;
  }
  function pistaGerminacion(p) {
    const h = HIERBAS[p.hierba], d = diasDe(p);
    if (d < 0) return `Aún no llega tu fecha de siembra (faltan ${-d} ${plural(-d, "día", "días")}).`;
    const [min, max] = h.germinaRango;
    const base = `Tu ${h.nombre.toLowerCase()} lleva ${d} ${plural(d, "día", "días")} sembrada y suele tardar de ${min} a ${max} días en brotar.`;
    return d <= max ? `${base} Todavía estás en tiempo normal: ten paciencia.` : `${base} Ya pasó el plazo normal, así que conviene revisar humedad y temperatura.`;
  }

  // Hitos con fechas (A) + próximas cosechas (B)
  const corta = (iso) => aFecha(iso).toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "");
  const mes = (iso) => aFecha(iso).toLocaleDateString("es-MX", { month: "short" }).replace(/\./g, "");
  const rango = (a, b) => (aFecha(a).getMonth() === aFecha(b).getMonth() ? `${aFecha(a).getDate()} – ${aFecha(b).getDate()} ${mes(b)}` : `${aFecha(a).getDate()} ${mes(a)} – ${aFecha(b).getDate()} ${mes(b)}`);
  function hitos(p) {
    const h = HIERBAS[p.hierba], d = diasDe(p);
    const lista = [
      { ini: 0, fin: 0, que: "Siembra" },
      { ini: h.germinaRango[0], fin: h.germinaRango[1], que: "Primeros brotes" },
      { ini: Math.round(h.cosecha * 0.4), fin: Math.round(h.cosecha * 0.4), que: "Crece pareja: gira la maceta" },
      { ini: h.cosecha, fin: h.cosecha, que: "Primera cosecha (estimada)" },
      { ini: h.cosecha + h.entreCosechas, fin: h.cosecha + h.entreCosechas, que: "Segundo corte" },
    ];
    let marcado = false;
    return lista.map((x) => {
      const a = sumarDias(p.siembra, x.ini), b = sumarDias(p.siembra, x.fin);
      let clase = "";
      if (d > x.fin) clase = "hecho";
      else if (!marcado) { clase = "actual"; marcado = true; }
      return { ...x, fecha: x.ini === x.fin ? corta(a) : rango(a, b), clase };
    });
  }

  /* 3. CONSEJOS DE LA GUÍA (C) ------------------------------------------------- */
  let consejos = local.leer("brote.consejos", []);
  async function cargarConsejos() {
    if (!conServidor) return;
    const r = await api("api/consejos", { cache: "no-store" });
    if (r.ok && Array.isArray(r.datos) && r.datos.length) {
      consejos = r.datos;
      local.guardar("brote.consejos", consejos); // copia para usarla sin conexión
      pintar();
    }
  }
  function consejoPara(p) {
    if (!p || !sembrada(p)) return null;
    const paso = pasoGuia(diasDe(p), HIERBAS[p.hierba].cosecha);
    const c = consejos.find((x) => Number(x.Dia) === paso);
    return c ? { ...c, paso } : null;
  }

  /* 4. PANTALLA ---------------------------------------------------------------- */
  const crear = (etiqueta, clase, texto) => {
    const el = document.createElement(etiqueta);
    if (clase) el.className = clase;
    if (texto !== undefined) el.textContent = texto;
    return el;
  };
  function boton(texto, accion, id, clase) {
    const b = crear("button", clase || "btn btn-claro btn-chico", texto);
    b.type = "button";
    b.dataset.accion = accion;
    b.dataset.id = id;
    return b;
  }
  const abiertas = new Set(); // tarjetas con el calendario desplegado

  function textoRiego(p) {
    if (!sembrada(p)) return { texto: `🗓️ Siembra el ${corta(p.siembra)}`, urgente: false };
    const f = riegoEn(p);
    const verbo = germinando(p) ? "Rocía" : "Riega";
    if (f < 0) return { texto: `💧 ${verbo} hoy: llevas ${-f} ${plural(-f, "día", "días")} de atraso`, urgente: true };
    if (f === 0) return { texto: regadaHoy(p) ? "💧 Regada hoy ✓" : `💧 Toca ${verbo.toLowerCase()} hoy`, urgente: !regadaHoy(p) };
    return { texto: `💧 Próximo riego en ${f} ${plural(f, "día", "días")}`, urgente: false };
  }

  // Anillo de avance (A)
  function anillo(avance) {
    const C = 2 * Math.PI * 68;
    return `<svg class="anillo" viewBox="0 0 160 160" role="img" aria-label="Avance del cultivo: ${Math.round(avance * 100)} por ciento">
      <circle cx="80" cy="80" r="78"/><circle cx="80" cy="80" r="68"/>
      <circle class="arco" cx="80" cy="80" r="68" transform="rotate(-90 80 80)" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - avance)).toFixed(1)}"/>
      <circle class="punto" cx="80" cy="80" r="${(6 + 40 * avance).toFixed(1)}"/></svg>`;
  }

  function detalle(p) {
    const h = HIERBAS[p.hierba], d = diasDe(p), e = etapaDe(p);
    const caja = crear("div", "planta-detalle");
    const avance = d < 0 ? 0 : Math.min(d / h.cosecha, 1);
    const estado = crear("div", "estado-anillo");
    estado.innerHTML = anillo(avance);
    const datos = crear("div");
    datos.append(crear("span", "dato", d < 0 ? "Días para sembrar" : "Día"), crear("span", "dato-num", String(Math.abs(d))), crear("span", "dato", e.nombre));
    estado.append(datos);
    caja.append(estado, crear("span", "etiqueta", `Hoy · ${h.nombre}`), crear("h4", "", e.titulo));
    const ul = crear("ul", "hitos");
    hitos(p).forEach((x) => {
      const li = crear("li", x.clase);
      li.append(crear("span", "fecha", x.fecha), crear("span", "que", x.que));
      ul.append(li);
    });
    caja.append(ul, crear("p", "nota", "Las fechas son estimadas: el frío y la poca luz las retrasan."));
    return caja;
  }

  function tarjeta(p) {
    const h = HIERBAS[p.hierba];
    const d = diasDe(p);
    const etapa = etapaDe(p);
    const art = crear("article", "planta tarjeta etapa-" + etapa.id);

    const cab = crear("div", "planta-cab");
    cab.append(crear("h4", "", `${h.emoji} ${nombreDe(p)}`), crear("span", "chip", etapa.nombre));
    art.append(cab);
    art.append(crear("p", "planta-meta", `${p.apodo ? h.nombre + " · " : ""}${d < 0 ? `Se sembrará el ${corta(p.siembra)}` : `Sembrada el ${corta(p.siembra)} · ${d === 0 ? "hoy" : `hace ${d} ${plural(d, "día", "días")}`}`}`));

    // Progreso hacia la primera cosecha (B)
    const avance = d < 0 ? 0 : Math.min(100, Math.round((d / h.cosecha) * 100));
    const barra = crear("div", "progreso");
    barra.setAttribute("role", "progressbar");
    barra.setAttribute("aria-label", `Avance de ${nombreDe(p)} hacia la cosecha`);
    barra.setAttribute("aria-valuemin", "0");
    barra.setAttribute("aria-valuemax", "100");
    barra.setAttribute("aria-valuenow", String(avance));
    const relleno = crear("div", "progreso-relleno");
    relleno.style.width = avance + "%";
    barra.append(relleno);
    art.append(barra);

    if (d >= 0 && d < h.cosecha) {
      const faltan = h.cosecha - d;
      art.append(crear("p", "planta-meta", `Primera cosecha en unos ${faltan} ${plural(faltan, "día", "días")} (${avance}%)`));
    } else if (d >= h.cosecha) {
      const lista = puedeCosechar(p);
      const resta = p.ultimaCosecha ? h.entreCosechas - diasEntre(p.ultimaCosecha, hoyISO()) : 0;
      const txt = lista ? "✂️ Ya puedes cosechar" : `✂️ Próximo corte en ${resta} ${plural(resta, "día", "días")}`;
      art.append(crear("p", "planta-meta" + (lista ? " urgente" : ""), `${txt}${p.cosechas ? ` · ${p.cosechas} ${plural(p.cosechas, "cosecha", "cosechas")} hasta ahora` : ""}`));
    }

    const riego = textoRiego(p);
    art.append(crear("p", "planta-riego" + (riego.urgente ? " urgente" : ""), riego.texto));
    art.append(crear("p", "planta-consejo", etapa.consejo));

    const c = consejoPara(p);
    if (c) {
      const g = crear("p", "planta-guia");
      g.append(crear("b", "", `Guía · ${c.Titulo}. `), document.createTextNode(`${c.Texto} Riego: ${c.Riego}`));
      art.append(g);
    }

    const acciones = crear("div", "planta-acciones");
    if (sembrada(p)) {
      acciones.append(regadaHoy(p)
        ? boton("↩ Deshacer riego de hoy", "deshacer", p.id)
        : boton(germinando(p) ? "💧 Ya rocié" : "💧 Ya regué", "regar", p.id, "btn btn-chico"));
      if (puedeCosechar(p)) acciones.append(boton("✂️ Ya coseché", "cosechar", p.id, "btn btn-chico"));
      acciones.append(boton("🩺 Se ve mal", "diagnosticar", p.id));
    }
    const ver = boton(abiertas.has(p.id) ? "Ocultar calendario" : "📆 Calendario", "detalle", p.id);
    ver.setAttribute("aria-expanded", String(abiertas.has(p.id)));
    acciones.append(ver, boton("Quitar", "quitar", p.id, "btn-borrar"));
    art.append(acciones);
    if (abiertas.has(p.id)) art.append(detalle(p));
    return art;
  }

  function pintarResumen() {
    const el = $("#h-resumen");
    if (!plantas.length) {
      el.className = "tareas-hoy hay";
      el.textContent = "Aún no tienes plantas. Agrega la primera (o tu kit completo) y te decimos qué hacer cada día.";
      return;
    }
    const regar = plantas.filter((p) => sembrada(p) && riegoEn(p) <= 0 && !regadaHoy(p)).length;
    const cosechar = plantas.filter(puedeCosechar).length;
    const sembrar = plantas.filter((p) => diasDe(p) === 0 && !p.riegos.length).length;
    const partes = [];
    if (sembrar) partes.push(`sembrar ${sembrar} ${plural(sembrar, "planta", "plantas")}`);
    if (regar) partes.push(`regar ${regar} ${plural(regar, "planta", "plantas")}`);
    if (cosechar) partes.push(`cosechar ${cosechar} ${plural(cosechar, "planta", "plantas")}`);
    if (partes.length) {
      el.className = "tareas-hoy hay";
      el.textContent = "Hoy te toca: " + partes.join(", ").replace(/, ([^,]*)$/, " y $1") + ".";
    } else {
      el.className = "tareas-hoy libre";
      el.textContent = "Todo en orden: hoy no tienes nada pendiente en tu huerto. 🌱";
    }
  }

  function pintarPlantas() {
    const cont = $("#h-plantas");
    // Primero lo que necesita atención (B)
    const atencion = (p) => (sembrada(p) && (riegoEn(p) <= 0 && !regadaHoy(p) || puedeCosechar(p)) ? 0 : 1);
    cont.replaceChildren(...[...plantas].sort((a, b) => atencion(a) - atencion(b)).map(tarjeta));
    $("#h-calendario").hidden = !plantas.length;
  }

  function pintarSelectorDiagnostico() {
    const sel = $("#d-planta");
    const previa = sel.value;
    sel.replaceChildren(new Option("Ninguna en particular", ""), ...plantas.map((p) => new Option(`${HIERBAS[p.hierba].emoji} ${nombreDe(p)}`, p.id)));
    sel.value = plantas.some((p) => p.id === previa) ? previa : "";
  }

  function pintarDiagnostico() {
    const sintoma = SINTOMAS.find((s) => s.id === $("#d-sintoma").value);
    const salida = $("#d-res");
    salida.textContent = "";
    if (!sintoma) return;
    const p = plantas.find((x) => x.id === $("#d-planta").value);
    const caja = crear("div", "diag-res");
    caja.append(crear("h4", "", sintoma.titulo));
    if (p) {
      const pista = sintoma.extra === "germinacion" ? pistaGerminacion(p) : pistaRiego(p, sintoma.agua);
      if (pista) caja.append(crear("p", "diag-pista", "🔎 " + pista));
    }
    caja.append(crear("h5", "", "Causas más probables"));
    const ol = document.createElement("ol");
    sintoma.causas.forEach((c) => ol.append(crear("li", "", c)));
    caja.append(ol, crear("h5", "", "Qué hacer"));
    const ul = document.createElement("ul");
    sintoma.acciones.forEach((a) => ul.append(crear("li", "", a)));
    caja.append(ul);
    if (sintoma.evitar) {
      const ev = crear("p", "diag-evitar");
      ev.append(crear("strong", "", "Para evitarlo: "), document.createTextNode(sintoma.evitar));
      caja.append(ev);
    }
    salida.append(caja);
  }

  function pintar() {
    pintarResumen();
    pintarPlantas();
    pintarSelectorDiagnostico();
    pintarDiagnostico();
    document.dispatchEvent(new CustomEvent("brote:huerto")); // diario.js y push.js se actualizan
  }

  /* 5. RECORDATORIOS PARA EL CALENDARIO (.ics): riegos (B) + hitos (A) ---------- */
  const escIcs = (t) => String(t).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const doblar = (linea) => { // líneas de máximo 75 octetos: se parten con un espacio al inicio
    const trozos = [];
    for (let i = 0; i < linea.length; i += 60) trozos.push(linea.slice(i, i + 60));
    return trozos.join("\r\n ");
  };
  const comp = (iso) => iso.replace(/-/g, "");

  function eventosDe(p) {
    const h = HIERBAS[p.hierba], hoy = hoyISO(), nombre = nombreDe(p);
    const ev = [];
    const dia = (n, resumen, desc) => {
      const f = sumarDias(p.siembra, n);
      if (f >= hoy) ev.push({ tipo: "dia", inicio: f, resumen, desc });
    };
    dia(0, `Brote: siembra tu ${nombre.toLowerCase()}`, "Sigue la guía del kit. Riega con rocío para no mover las semillas.");
    dia(h.germinaRango[0], `Brote: ¿ya asoman brotes de ${nombre.toLowerCase()}?`, `Puede brotar entre el día ${h.germinaRango[0]} y el ${h.germinaRango[1]}. Si ves brotes, acerca la maceta a la ventana más luminosa.`);
    dia(h.cosecha, `Brote: primera cosecha de ${nombre.toLowerCase()}`, h.alCosechar);

    // Riegos: rocío diario mientras germina y luego cada N días (≈ 4 meses)
    let inicio;
    const desdeSiembra = sembrada(p) ? hoy : p.siembra;
    const finGerm = sumarDias(p.siembra, h.germinaRango[1] + 1);
    if (diasEntre(desdeSiembra, finGerm) > 0) {
      const desde = sembrada(p) && ultimoRiego(p) === hoy ? sumarDias(hoy, 1) : desdeSiembra;
      const veces = diasEntre(desde, finGerm);
      if (veces > 0) ev.push({ tipo: "riego", inicio: desde, cada: 1, veces, resumen: `Rocía tu ${nombre.toLowerCase()}`, desc: "Mantén el sustrato húmedo con un rocío ligero." });
      inicio = finGerm;
    } else {
      inicio = sumarDias(ultimoRiego(p), h.riegoCada);
      if (diasEntre(hoy, inicio) < 0) inicio = hoy;
    }
    ev.push({ tipo: "riego", inicio, cada: h.riegoCada, veces: Math.ceil(120 / h.riegoCada), resumen: `Riega tu ${nombre.toLowerCase()}`,
      desc: "Prueba del dedo: mete el dedo 2 cm en el sustrato. Si está seco, riega; si sigue húmedo, espera un día." });
    return ev;
  }

  function crearICS() {
    const sello = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Brote//Mi huerto//ES", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:Mi huerto Brote"];
    plantas.forEach((p) => {
      eventosDe(p).forEach((e, i) => {
        L.push("BEGIN:VEVENT", `UID:${p.id}-${i}@brote`, `DTSTAMP:${sello}`);
        if (e.tipo === "riego") {
          L.push(`DTSTART:${comp(e.inicio)}T080000`, `DTEND:${comp(e.inicio)}T081500`, `RRULE:FREQ=DAILY;INTERVAL=${e.cada};COUNT=${e.veces}`);
        } else {
          L.push(`DTSTART;VALUE=DATE:${comp(e.inicio)}`, `DTEND;VALUE=DATE:${comp(sumarDias(e.inicio, 1))}`);
        }
        L.push(`SUMMARY:${escIcs(e.resumen)}`, `DESCRIPTION:${escIcs(e.desc)}`,
          "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escIcs(e.resumen)}`, e.tipo === "riego" ? "TRIGGER:PT0S" : "TRIGGER:PT9H", "END:VALARM", "END:VEVENT");
      });
    });
    L.push("END:VCALENDAR");
    return L.map(doblar).join("\r\n") + "\r\n";
  }

  function descargarICS() {
    const url = URL.createObjectURL(new Blob([crearICS()], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "brote-mi-huerto.ics";
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* 6. EVENTOS ----------------------------------------------------------------- */
  $("#h-hierba").append(...Object.entries(HIERBAS).map(([id, h]) => new Option(`${h.emoji} ${h.nombre}`, id)));
  $("#d-sintoma").append(new Option("Elige qué le pasa…", ""), ...SINTOMAS.map((s) => new Option(s.titulo, s.id)));

  const campoFecha = $("#h-fecha");
  const limites = () => { campoFecha.min = sumarDias(hoyISO(), -MAX_PASADO); campoFecha.max = sumarDias(hoyISO(), MAX_FUTURO); };
  limites();
  campoFecha.value = hoyISO();
  const fechaValida = (v) => esFecha(v) && v >= campoFecha.min && v <= campoFecha.max;
  const errorFecha = () => mostrar($("#h-msg"), false, "Elige una fecha de siembra entre hace 4 meses y dentro de 2 meses.");

  $("#h-form").onsubmit = (e) => {
    e.preventDefault();
    const datos = Object.fromEntries(new FormData(e.target));
    if (!HIERBAS[datos.hierba]) return;
    if (!fechaValida(datos.siembra)) return errorFecha();
    const p = crearPlanta(datos.hierba, datos.siembra, datos.apodo);
    guardar();
    e.target.reset();
    campoFecha.value = hoyISO();
    mostrar($("#h-msg"), true, `${nombreDe(p)} agregada a tu huerto.`);
    pintar();
  };

  $("#h-kit").onclick = () => {
    if (!fechaValida(campoFecha.value)) return errorFecha();
    agregarKit(campoFecha.value);
    mostrar($("#h-msg"), true, "Tu kit quedó registrado: albahaca, cilantro y hierbabuena.");
  };

  $("#h-plantas").onclick = (e) => {
    const b = e.target.closest("button[data-accion]");
    if (!b) return;
    const p = plantas.find((x) => x.id === b.dataset.id);
    if (!p) return;
    const hoy = hoyISO();
    switch (b.dataset.accion) {
      case "regar":
        if (!regadaHoy(p)) p.riegos = [...p.riegos, hoy].slice(-14);
        break;
      case "deshacer":
        p.riegos = p.riegos.filter((f) => f !== hoy);
        break;
      case "cosechar":
        p.cosechas += 1;
        p.ultimaCosecha = hoy;
        break;
      case "detalle":
        abiertas.has(p.id) ? abiertas.delete(p.id) : abiertas.add(p.id);
        pintarPlantas();
        $(`#h-plantas [data-accion="detalle"][data-id="${p.id}"]`)?.focus();
        return;
      case "quitar":
        if (!confirm(`¿Quitar "${nombreDe(p)}" de tu huerto?`)) return;
        plantas = plantas.filter((x) => x.id !== p.id);
        break;
      case "diagnosticar":
        $("#d-planta").value = p.id;
        $("#h-diag").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth", block: "center" });
        $("#d-sintoma").focus();
        pintarDiagnostico();
        return;
    }
    guardar();
    pintar();
  };

  $("#h-ics").onclick = descargarICS;
  $("#h-diag").onsubmit = (e) => e.preventDefault();
  $("#d-planta").onchange = pintarDiagnostico;
  $("#d-sintoma").onchange = pintarDiagnostico;

  // API para el diario y los avisos
  window.BroteHuerto = {
    plantas: () => plantas.map((p) => ({ ...p })),
    nombreDe, diasDe, etapaDe, consejoPara, agregarKit,
    // Lo que push.js envía al servidor: nombre, próximo riego, siembra y hierba de cada planta
    recordatorios: () => plantas.filter(sembrada).map((p) => ({
      nombre: nombreDe(p),
      proximo: sumarDias(hoyISO(), Math.max(riegoEn(p), regadaHoy(p) ? 1 : 0)),
      siembra: p.siembra,
      hierba: p.hierba,
    })),
  };

  pintar();
  cargarConsejos();

  // Si la app queda abierta de un día a otro, las tareas se actualizan al volver (B)
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) { limites(); pintar(); }
  });
})();
