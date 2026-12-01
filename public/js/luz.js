/* ==========================================================================
   Brote – Luz de mi ventana (B)
   Calcula la posición del sol (astronomía básica, sin Internet ni servidor) para
   saber cuántas horas de sol directo recibe una ventana y qué hierbas están a
   gusto ahí. Las horas que prefiere cada hierba vienen de datos-huerto.js.
   La ciudad y la orientación se recuerdan en el dispositivo.
   ========================================================================== */
(() => {
  "use strict";
  if (!$("#l-form")) return;
  const { HIERBAS } = window.BroteDatos;
  const { local } = window.Brote;

  const CIUDADES = { Puebla: [19.04, -98.21], "Ciudad de México": [19.43, -99.13], Guadalajara: [20.67, -103.35], Monterrey: [25.67, -100.31], Querétaro: [20.59, -100.39], Mérida: [20.97, -89.62], Oaxaca: [17.07, -96.72], Tijuana: [32.51, -117.04] };
  const DIRS = [["Norte", 0], ["Noreste", 45], ["Este", 90], ["Sureste", 135], ["Sur", 180], ["Suroeste", 225], ["Oeste", 270], ["Noroeste", 315]];
  const MESES = "E F M A M J J A S O N D".split(" ");
  const rad = Math.PI / 180;
  const GUARDA = "brote.luz";

  // Horas de sol directo en una ventana que mira hacia 'dir' grados desde el norte, un día del año
  function horasSol(lat, lon, dia, dir, horizonte) {
    const dec = 23.44 * Math.sin(rad * (360 / 365) * (dia - 81)) * rad;
    const meridiano = (-new Date().getTimezoneOffset() / 60) * 15;
    const f = lat * rad;
    let horas = 0, desde = null, hasta = null;
    for (let t = 5; t < 20; t += 0.1) { // hora solar
      const H = (t - 12) * 15 * rad;
      const alt = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H));
      const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(f) - Math.tan(dec) * Math.cos(f)) + Math.PI;
      if (alt / rad > horizonte && Math.cos(alt) * Math.cos(az - dir * rad) > 0.2) {
        horas += 0.1;
        const reloj = t - (lon - meridiano) / 15; // de hora solar a hora del reloj
        desde = desde ?? reloj;
        hasta = reloj;
      }
    }
    return { horas, desde, hasta };
  }
  const hora = (x) => `${Math.floor(x)}:${String(Math.round((x % 1) * 60)).padStart(2, "0")}`.replace(/:60$/, ":00");
  const fmt = (n) => n.toFixed(1).replace(/\.0$/, "");
  const diaDelAnio = (m, d) => Math.round((new Date(2026, m, d) - new Date(2026, 0, 0)) / 864e5);

  let gps = null;
  const ciudad = $("#l-ciudad"), dir = $("#l-dir"), obs = $("#l-obs");
  Object.keys(CIUDADES).forEach((c) => ciudad.add(new Option(c, c)));
  DIRS.forEach(([n, g]) => dir.add(new Option(n, g)));
  const g0 = local.leer(GUARDA, {}) || {};
  if (CIUDADES[g0.c]) ciudad.value = g0.c;
  if (g0.d != null) dir.value = g0.d;
  if (g0.o) obs.value = g0.o;

  function pintar() {
    const [lat, lon] = gps || CIUDADES[ciudad.value];
    const d = +dir.value, o = +obs.value, hoy = diaDelAnio(new Date().getMonth(), new Date().getDate());
    local.guardar(GUARDA, { c: ciudad.value, d, o: obs.value });
    const h = horasSol(lat, lon, hoy, d, o);
    const porDir = DIRS.map(([n, g]) => [n, g, horasSol(lat, lon, hoy, g, o).horas]);
    const mejor = porDir.reduce((a, b) => (b[2] > a[2] ? b : a));
    const meses = MESES.map((_, m) => horasSol(lat, lon, diaDelAnio(m, 15), d, o).horas);
    const maxMes = Math.max(...meses, 1), peorMes = MESES[meses.indexOf(Math.min(...meses))];

    const filas = Object.values(HIERBAS).map((x) => {
      const [ok, justo, exceso] = x.luzHoras;
      const e = h.horas >= exceso ? ["⚠️", "recibe más de la cuenta. " + x.luzNota] : h.horas >= ok ? ["✅", "está a gusto aquí."] : h.horas >= justo ? ["🟡", "se puede, pero quedará justa; acércala al vidrio."] : ["❌", "casi no le llega sol: crecerá larga y pálida."];
      return `<li>${e[0]} <strong>${x.emoji} ${x.nombre}</strong>: ${e[1]}</li>`;
    }).join("");
    const barras = porDir.map(([n, g, x]) => `<div class="luz-fila${g === d ? " sel" : ""}"><span>${n}</span><div class="luz-pista"><i style="width:${Math.min(100, (x / 12) * 100)}%"></i></div><span>${fmt(x)} h</span></div>`).join("");

    $("#l-res").innerHTML = `
      <h3>☀️ Hoy tu ventana recibe unas ${fmt(h.horas)} horas de sol directo</h3>
      <p>${h.horas > 0 ? `Entra el sol entre las <strong>${hora(h.desde)}</strong> y las <strong>${hora(h.hasta)}</strong>.` : "Hoy no entra sol directo."} ${mejor[1] !== d && mejor[2] > h.horas + 1 ? `La mejor ventana de tu casa sería la que mira al <strong>${mejor[0]}</strong> (${fmt(mejor[2])} h).` : ""}</p>
      <ul>${filas}</ul>
      <h3>Por ventana, hoy</h3><div class="luz-barras">${barras}</div>
      <h3>A lo largo del año (tu ventana)</h3>
      <div class="luz-meses" role="img" aria-label="Horas de sol por mes">${meses.map((x) => `<div title="${fmt(x)} h" style="height:${(x / maxMes) * 100}%"></div>`).join("")}</div>
      <div class="luz-etq">${MESES.map((m) => `<span>${m}</span>`).join("")}</div>
      <p class="leyenda">Es lo que menos sol recibe en ${peorMes}: ${fmt(Math.min(...meses))} h. Si no llega al mínimo de tu hierba, muévela de ventana en esa época. Cálculo aproximado: no cuenta nubes ni sombras puntuales.</p>`;
  }

  [ciudad, dir, obs].forEach((el) => el.addEventListener("change", () => { if (el === ciudad) gps = null; pintar(); }));
  $("#l-form").onsubmit = (e) => e.preventDefault();
  $("#l-gps").onclick = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (p) => { gps = [p.coords.latitude, p.coords.longitude]; $("#l-gps").textContent = "📍 Usando tu ubicación"; pintar(); },
      () => { $("#l-gps").textContent = "No pude ubicarte: elige tu ciudad"; }
    );
  };
  pintar();
})();
