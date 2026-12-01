/* ==========================================================================
   Brote – Composición de la aplicación
   crearApp(config) prepara la base (migraciones), monta seguridad, archivos
   estáticos, API pública, push y administración, y devuelve la app de Express.
   Las vistas de /pedido/:folio y /guia se generan en el servidor (src/rutas/vistas.js).
   La usan server.js (producción) y las pruebas (test/), cada una con su configuración.
   ========================================================================== */
const path = require("path");
const express = require("express");
const { abrirBase } = require("./db");
const { migrar } = require("./migraciones");
const { forzarHttps, cabeceras, limites, crearAdmin } = require("./seguridad");
const { crearCorreo } = require("./correo");
const { montarPush } = require("./push");
const { rutasPedidos } = require("./rutas/pedidos");
const { rutasAdmin } = require("./rutas/admin");
const { rutasVistas } = require("./rutas/vistas");

async function crearApp(config) {
  const db = await abrirBase({ dataDir: config.dataDir, turso: config.turso });
  await migrar(db, { dataDir: config.dataDir, tzPredeterminada: config.tzPredeterminada });

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1); // detrás de Render/Railway la IP real viene del proxy (A, C)
  app.use(forzarHttps(config));
  app.use(cabeceras);
  app.use(express.json({ limit: "20kb" })); // A limitaba a 10 kb; 20 kb deja margen a la lista de plantas

  // El service worker y el manifest siempre se revisan contra el servidor
  app.use(express.static(config.publicDir, {
    setHeaders(res, ruta) {
      const base = path.basename(ruta);
      if (base === "sw.js" || base.endsWith(".webmanifest")) res.setHeader("Cache-Control", "no-cache");
      if (base === "admin.html") res.setHeader("X-Robots-Tag", "noindex");
    },
  }));

  const lim = limites(config);
  const admin = crearAdmin(config);
  const correo = crearCorreo(config);

  rutasPedidos(app, { db, config, correo, lim });
  rutasVistas(app, { db, config, lim }); // vistas generadas en el servidor (SSR)
  app.use("/api/push", lim.push);
  app.use("/api/admin", lim.admin);
  const avisos = await montarPush(app, db, admin, config);
  rutasAdmin(app, { db, admin, avisos });

  app.use("/api", (_req, res) => res.status(404).json({ error: "Ruta no encontrada" }));

  // Errores: 4xx con mensaje breve; 5xx se registran (C)
  app.use((err, _req, res, _next) => {
    const estado = err.status || err.statusCode || 500;
    if (estado >= 500) console.error("[Brote]", err);
    res.status(estado).json({ error: estado === 413 ? "La solicitud es demasiado grande." : estado < 500 ? "Solicitud inválida" : "Error del servidor, intenta de nuevo." });
  });

  return { app, db, avisos, correo, cerrar: async () => { avisos.detener(); await db.cerrar(); } };
}

module.exports = { crearApp };
