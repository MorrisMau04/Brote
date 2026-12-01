/* ==========================================================================
   Brote – Tienda: precio, pedidos, seguimiento y consejos (API pública)
     · Validación y total calculado en el servidor (A, B, C, idénticos).
     · IdCliente: un pedido reenviado desde la cola sin conexión no se duplica (B).
     · Correo de confirmación al cliente y al administrador (A).
     · Límites de intentos por IP (A).
   ========================================================================== */
const crypto = require("crypto");

const PAGOS = ["Transferencia", "Contra entrega"];

function rutasPedidos(app, { db, config, correo, lim }) {
  app.get("/api/config", (_req, res) => res.json({ precio: config.precio }));

  app.post("/api/pedidos", lim.pedidos, async (req, res) => {
    const b = req.body || {};
    const nombre = String(b.nombre || "").trim();
    const correoCliente = String(b.correo || "").trim().toLowerCase();
    const telefono = String(b.telefono || "").trim().slice(0, 20);
    const direccion = String(b.direccion || "").trim();
    const cantidad = Number(b.cantidad);
    const pago = String(b.pago || "");

    if (nombre.length < 3 || nombre.length > 100) return res.status(400).json({ error: "Escribe tu nombre completo." });
    if (correoCliente.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoCliente)) return res.status(400).json({ error: "Escribe un correo válido." });
    if (direccion.length < 10 || direccion.length > 300) return res.status(400).json({ error: "Escribe una dirección de envío completa." });
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 10) return res.status(400).json({ error: "La cantidad debe ser de 1 a 10 kits." });
    if (!PAGOS.includes(pago)) return res.status(400).json({ error: "Elige una forma de pago." });

    const idCliente = /^[\w-]{8,64}$/.test(String(b.idCliente || "")) ? String(b.idCliente) : null;
    const previo = async () => idCliente && db.get("SELECT Folio,Total FROM Pedidos WHERE IdCliente=?", [idCliente]);

    // Reintento desde la cola sin conexión: se devuelve el mismo folio (B)
    const ya = await previo();
    if (ya) return res.status(200).json({ folio: ya.Folio, total: ya.Total, repetido: true });

    const folio = "BR-" + crypto.randomBytes(3).toString("hex").toUpperCase();
    const total = cantidad * config.precio; // el total lo calcula el servidor
    try {
      await db.run(
        `INSERT INTO Pedidos (Folio,Nombre,Correo,Telefono,Direccion,Cantidad,Total,Pago,Fecha,IdCliente)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [folio, nombre, correoCliente, telefono, direccion, cantidad, total, pago, new Date().toISOString(), idCliente]
      );
    } catch (e) {
      // Dos reintentos simultáneos del mismo pedido: gana el primero
      const otro = /UNIQUE/i.test(String(e.message)) && (await previo());
      if (otro) return res.status(200).json({ folio: otro.Folio, total: otro.Total, repetido: true });
      throw e;
    }

    res.status(201).json({ folio, total });
    correo.avisarPedido({ folio, nombre, correo: correoCliente, telefono, direccion, cantidad, total, pago }); // sin esperar
  });

  app.get("/api/pedidos/:folio", lim.consulta, async (req, res) => {
    const p = await db.get(
      "SELECT Folio,Cantidad,Total,Estado FROM Pedidos WHERE Folio=? AND Correo=?",
      [String(req.params.folio).trim().toUpperCase().slice(0, 12), String(req.query.correo || "").trim().toLowerCase().slice(0, 120)]
    );
    if (!p) return res.status(404).json({ error: "No encontramos ese pedido. Revisa el folio y el correo." });
    res.json({ folio: p.Folio, cantidad: p.Cantidad, total: p.Total, estado: p.Estado });
  });

  // Consejos de la guía (C). La página los usa según el avance de cada planta.
  app.get("/api/consejos", async (_req, res) => {
    res.json(await db.all("SELECT Dia,Etapa,Titulo,Texto,Riego,Actualizado FROM Consejos ORDER BY Dia"));
  });
}

module.exports = { rutasPedidos, PAGOS };
