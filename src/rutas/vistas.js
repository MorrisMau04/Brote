/* ==========================================================================
   Brote – Vistas generadas en el servidor (SSR)
   El servidor consulta la base de datos y arma el HTML completo antes de
   enviarlo; el navegador lo muestra tal cual, sin pedir datos con JavaScript.
     · GET /pedido/:folio?correo=…  Comprobante del pedido (privado: pide folio y correo).
     · GET /guia                    Guía de cultivo con los 15 consejos de la tabla Consejos.
   Todo texto que viene de la base se escapa con esc() para evitar inyección de HTML.
   ========================================================================== */
const { ESTADOS } = require("./admin");

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const dinero = (n) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(n);

// Fecha en la hora local de México (TZ_MINUTOS = minutos de diferencia con UTC, 360 = UTC−6)
function fechaLocal(iso, tzMinutos) {
  const d = new Date(new Date(iso).getTime() - tzMinutos * 60000);
  return new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" }).format(d);
}

// Plantilla común: mismos estilos, tema, manifest e íconos que el resto de la app
function pagina({ titulo, descripcion, cuerpo }) {
  return `<!DOCTYPE html>
<html lang="es" data-tema="huerto">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(titulo)} – Brote</title>
  <meta name="description" content="${esc(descripcion)}">
  <meta name="theme-color" content="#15352a">
  <link rel="manifest" href="/manifest.webmanifest">
  <link rel="icon" href="/img/logo.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" sizes="180x180" href="/icons/icon-180.png">
  <script src="/js/tema.js"></script>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;600;700&family=Fraunces:opsz,wght@9..144,500;9..144,700&display=swap">
  <link rel="stylesheet" href="/css/estilos.css">
  <link rel="stylesheet" href="/css/vistas.css">
  <script src="/js/vistas.js" defer></script>
</head>
<body class="vista-servidor">
<header class="vista-barra">
  <div class="contenedor vista-barra-int">
    <a class="marca" href="/"><img src="/img/logo.svg" alt="" width="34" height="34"><span>Brote</span></a>
    <a class="btn btn-claro btn-chico" href="/">← Volver a la app</a>
  </div>
</header>
<main class="contenedor vista-cuerpo">
${cuerpo}
</main>
<footer class="contenedor vista-pie">
  <p>Página generada por el servidor el ${esc(new Date().toISOString().replace("T", " ").slice(0, 19))} UTC.</p>
</footer>
</body>
</html>`;
}

function rutasVistas(app, { db, config, lim }) {
  /* ---------- Comprobante del pedido ---------- */
  app.get("/pedido/:folio", lim.consulta, async (req, res) => {
    const folio = String(req.params.folio).trim().toUpperCase().slice(0, 12);
    const correo = String(req.query.correo || "").trim().toLowerCase().slice(0, 120);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex");

    // Sin correo: el servidor arma un formulario para pedirlo (funciona sin JavaScript)
    if (!correo) {
      return res.type("html").send(pagina({
        titulo: `Pedido ${folio}`,
        descripcion: "Consulta del comprobante de tu pedido",
        cuerpo: `<section class="tarjeta vista-tarjeta">
  <span class="etiqueta">Comprobante</span>
  <h1>Pedido ${esc(folio)}</h1>
  <p>Para ver el comprobante escribe el correo con el que hiciste el pedido.</p>
  <form method="get" action="/pedido/${encodeURIComponent(folio)}" class="vista-form">
    <label>Correo <input name="correo" type="email" required maxlength="120"></label>
    <button class="btn" type="submit">Ver comprobante</button>
  </form>
</section>`,
      }));
    }

    const p = await db.get(
      "SELECT Folio,Nombre,Telefono,Direccion,Cantidad,Total,Pago,Estado,Fecha FROM Pedidos WHERE Folio=? AND Correo=?",
      [folio, correo]
    );
    if (!p) {
      return res.status(404).type("html").send(pagina({
        titulo: "Pedido no encontrado",
        descripcion: "No encontramos el pedido",
        cuerpo: `<section class="tarjeta vista-tarjeta">
  <h1>No encontramos ese pedido</h1>
  <p class="error">Revisa el folio <strong>${esc(folio)}</strong> y el correo con el que pediste.</p>
  <p><a class="btn" href="/#seguimiento">Ir a «Consulta tu pedido»</a></p>
</section>`,
      }));
    }

    // Línea de avance: Recibido → Preparando → Enviado → Entregado
    const pasos = ESTADOS.filter((e) => e !== "Cancelado");
    const actual = pasos.indexOf(p.Estado);
    const avance = p.Estado === "Cancelado"
      ? `<p class="error">Este pedido fue cancelado.</p>`
      : `<ol class="vista-pasos">${pasos.map((e, i) => `<li class="${i < actual ? "hecho" : i === actual ? "actual" : ""}">${esc(e)}</li>`).join("")}</ol>`;
    const unitario = p.Cantidad ? p.Total / p.Cantidad : config.precio;

    res.type("html").send(pagina({
      titulo: `Comprobante ${p.Folio}`,
      descripcion: `Comprobante del pedido ${p.Folio}`,
      cuerpo: `<section class="tarjeta vista-tarjeta">
  <div class="vista-encabezado">
    <div>
      <span class="etiqueta">Comprobante de pedido</span>
      <h1>${esc(p.Folio)}</h1>
      <p class="nota">Realizado el ${esc(fechaLocal(p.Fecha, config.tzPredeterminada))}</p>
    </div>
    <span class="vista-estado estado-${esc(p.Estado.toLowerCase())}">${esc(p.Estado)}</span>
  </div>
  ${avance}
  <h2>Datos de envío</h2>
  <dl class="vista-datos">
    <dt>Nombre</dt><dd>${esc(p.Nombre)}</dd>
    <dt>Dirección</dt><dd>${esc(p.Direccion)}</dd>
    <dt>Teléfono</dt><dd>${esc(p.Telefono || "—")}</dd>
    <dt>Forma de pago</dt><dd>${esc(p.Pago)}</dd>
  </dl>
  <h2>Detalle</h2>
  <div class="vista-tabla-caja"><table class="vista-tabla">
    <thead><tr><th>Producto</th><th>Cantidad</th><th>Precio</th><th>Importe</th></tr></thead>
    <tbody><tr><td>Kit de microhuerto Brote</td><td>${esc(p.Cantidad)}</td><td>${esc(dinero(unitario))}</td><td>${esc(dinero(p.Total))}</td></tr></tbody>
    <tfoot><tr><th colspan="3">Total</th><td>${esc(dinero(p.Total))}</td></tr></tfoot>
  </table></div>
  <p class="vista-acciones"><button id="imprimir" class="btn btn-claro btn-chico" type="button" hidden>Imprimir o guardar en PDF</button></p>
</section>`,
    }));
  });

  /* ---------- Guía de cultivo ---------- */
  app.get("/guia", async (_req, res) => {
    const consejos = await db.all("SELECT Dia,Etapa,Titulo,Texto,Riego,Actualizado FROM Consejos ORDER BY Dia");
    res.setHeader("Cache-Control", "no-cache");
    const etapas = [...new Set(consejos.map((c) => c.Etapa))];
    const ultima = consejos.map((c) => c.Actualizado).filter(Boolean).sort().pop(); // fecha ISO más reciente
    res.type("html").send(pagina({
      titulo: "Guía de cultivo",
      descripcion: "Los pasos para cultivar tu kit Brote, de la siembra a la cosecha",
      cuerpo: `<section class="vista-intro">
  <span class="etiqueta">Guía de cultivo</span>
  <h1>De la semilla a la cosecha</h1>
  <p>Estos son los ${consejos.length} pasos de la guía de Brote. Se leen de la base de datos en cada visita, así que cualquier cambio hecho desde el panel de administración aparece aquí al instante.${ultima ? ` Última actualización: ${esc(fechaLocal(ultima, config.tzPredeterminada).replace(/\.$/, ""))}.` : ""}</p>
</section>
${etapas.map((etapa) => `<section class="vista-etapa">
  <h2>${esc(etapa)}</h2>
  <ol class="vista-consejos">
${consejos.filter((c) => c.Etapa === etapa).map((c) => `    <li class="tarjeta"><span class="vista-dia">Paso ${esc(c.Dia + 1)}</span><h3>${esc(c.Titulo)}</h3><p>${esc(c.Texto)}</p>${c.Riego ? `<p class="vista-riego">💧 ${esc(c.Riego)}</p>` : ""}</li>`).join("\n")}
  </ol>
</section>`).join("\n")}`,
    }));
  });
}

module.exports = { rutasVistas, esc };
