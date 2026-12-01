/* ==========================================================================
   Brote – Administración (requiere la cabecera x-admin-key)
     · Lista de pedidos y cambio de estado (A, B, C) con aviso push al cliente (B).
     · Borrar un pedido o todos los de un estado (B).
     · Editar los consejos de la guía (C).
     · Resumen para el tablero (C).
   Las rutas de notificaciones del administrador están en src/push.js.
   ========================================================================== */
const ESTADOS = ["Recibido", "Preparando", "Enviado", "Entregado", "Cancelado"];

function rutasAdmin(app, { db, admin, avisos }) {
  app.get("/api/admin/pedidos", admin, async (_req, res) => {
    res.json(await db.all("SELECT IdPedido,Folio,Nombre,Correo,Telefono,Direccion,Cantidad,Total,Pago,Estado,Fecha FROM Pedidos ORDER BY IdPedido DESC"));
  });

  app.get("/api/admin/resumen", admin, async (_req, res) => {
    const n = async (sql) => Number((await db.get(sql)).n);
    const porEstado = await db.all("SELECT Estado, COUNT(*) n, SUM(Total) total FROM Pedidos GROUP BY Estado");
    res.json({
      pedidos: await n("SELECT COUNT(*) n FROM Pedidos"),
      consejos: await n("SELECT COUNT(*) n FROM Consejos"),
      suscripciones: await n("SELECT COUNT(*) n FROM Suscripciones"),
      porEstado,
    });
  });

  app.put("/api/admin/pedidos/:id", admin, async (req, res) => {
    const estado = req.body && req.body.estado;
    if (!ESTADOS.includes(estado)) return res.status(400).json({ error: "Estado inválido" });
    const id = Number(req.params.id);
    const r = await db.run("UPDATE Pedidos SET Estado=? WHERE IdPedido=?", [estado, id]);
    if (!r.changes) return res.status(404).json({ error: "Pedido no encontrado" });
    avisos.avisarPedido(id, estado).catch(() => {}); // notificación push, sin frenar la respuesta
    res.json({ ok: true });
  });

  // Borra UN pedido (borrado definitivo)
  app.delete("/api/admin/pedidos/:id", admin, async (req, res) => {
    const r = await db.run("DELETE FROM Pedidos WHERE IdPedido=?", [Number(req.params.id)]);
    if (!r.changes) return res.status(404).json({ error: "Pedido no encontrado" });
    res.json({ ok: true, borrados: r.changes });
  });

  // Borra VARIOS pedidos de un estado (cancelados o entregados)
  app.delete("/api/admin/pedidos", admin, async (req, res) => {
    const estado = req.query.estado;
    if (!ESTADOS.includes(estado)) return res.status(400).json({ error: "Indica un estado válido" });
    const r = await db.run("DELETE FROM Pedidos WHERE Estado=?", [estado]);
    res.json({ ok: true, borrados: r.changes });
  });

  // Edita un consejo de la guía (C)
  app.put("/api/admin/consejos/:dia", admin, async (req, res) => {
    const b = req.body || {}, dia = Number(req.params.dia);
    const titulo = String(b.titulo || "").trim(), texto = String(b.texto || "").trim(), riego = String(b.riego || "").trim();
    if (!Number.isInteger(dia) || dia < 0 || dia > 14) return res.status(400).json({ error: "Paso inválido" });
    if (!titulo || titulo.length > 80 || !texto || texto.length > 400 || !riego || riego.length > 120)
      return res.status(400).json({ error: "Revisa el título, el texto y el riego." });
    await db.run("UPDATE Consejos SET Titulo=?, Texto=?, Riego=?, Actualizado=? WHERE Dia=?", [titulo, texto, riego, new Date().toISOString(), dia]);
    res.json({ ok: true });
  });
}

module.exports = { rutasAdmin, ESTADOS };
