/* Brote – Íconos alternativos sin dependencias (herramienta de A y B unificada).
   Los íconos oficiales de la app son los de C (herramientas/generar-recursos.py).
   Este script conserva los diseños de A y B para quien prefiera usarlos:
     node herramientas/crear-iconos.js --estilo=esfera   (A: esfera iridiscente sobre pergamino)
     node herramientas/crear-iconos.js --estilo=brote    (B: círculos naranja, crema y verde)
   Escribe en public/icons/alternativos/<estilo>-192.png y -512.png (no reemplaza los oficiales). */
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const estilo = (process.argv.find((a) => a.startsWith("--estilo=")) || "--estilo=esfera").split("=")[1];
if (!["esfera", "brote"].includes(estilo)) { console.error("Estilo desconocido. Usa --estilo=esfera o --estilo=brote"); process.exit(1); }

function color(estilo, x, y, n) {
  if (estilo === "brote") { // B
    const d = Math.hypot(x - n / 2, y - n / 2) / n;
    return d < 0.18 ? [242, 165, 65] : d < 0.3 ? [251, 247, 238] : [47, 125, 79];
  }
  // A: fondo pergamino + esfera con gradiente a 255° (amarillo → rosa → azul → blanco)
  const px = x + 0.5 - n / 2, py = y + 0.5 - n / 2, rad = n * 0.26;
  const cob = Math.max(0, Math.min(1, rad - Math.hypot(px, py) + 0.5));
  const ang = (255 * Math.PI) / 180, dx = Math.sin(ang), dy = -Math.cos(ang);
  const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (2 * rad * (Math.abs(dx) + Math.abs(dy))) + 0.5));
  const paradas = [[0, [250, 203, 14]], [0.3, [240, 107, 168]], [0.65, [120, 186, 230]], [1, [255, 255, 255]]];
  let i0 = 0; while (i0 < 2 && t > paradas[i0 + 1][0]) i0++;
  const [t0, c0] = paradas[i0], [t1, c1] = paradas[i0 + 1], u = (t - t0) / (t1 - t0);
  const orbe = c0.map((v, k) => v + (c1[k] - v) * u);
  return [229, 228, 224].map((f, k) => Math.round(f + (orbe[k] - f) * cob));
}

function png(n) {
  const fila = 1 + n * 3;
  const raw = Buffer.alloc(fila * n);
  for (let y = 0; y < n; y++) {
    raw[y * fila] = 0;
    for (let x = 0; x < n; x++) raw.set(color(estilo, x, y, n), y * fila + 1 + x * 3);
  }
  const trozo = (tipo, datos) => {
    const b = Buffer.alloc(12 + datos.length);
    b.writeUInt32BE(datos.length, 0);
    b.write(tipo, 4, "ascii");
    datos.copy(b, 8);
    b.writeUInt32BE(zlib.crc32(b.subarray(4, 8 + datos.length)), 8 + datos.length);
    return b;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(n, 0); ihdr.writeUInt32BE(n, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo("IHDR", ihdr), trozo("IDAT", zlib.deflateSync(raw)), trozo("IEND", Buffer.alloc(0))]);
}

const dir = path.join(__dirname, "..", "public", "icons", "alternativos");
fs.mkdirSync(dir, { recursive: true });
for (const n of [192, 512]) fs.writeFileSync(path.join(dir, `${estilo}-${n}.png`), png(n));
console.log(`Íconos "${estilo}" creados en public/icons/alternativos`);
