/* ==========================================================================
   Brote – Correo de confirmación (de A)
   Al crear un pedido envía un correo al cliente (folio, total, forma de pago) y otro
   al administrador. Es opcional: sin SMTP_USER/SMTP_PASS la tienda funciona igual.
   Un fallo de correo nunca cancela ni retrasa el pedido.
   ========================================================================== */
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const mxn = (n) => "$" + Number(n).toLocaleString("es-MX", { minimumFractionDigits: 2 });

function crearCorreo(config) {
  if (!config.smtp) {
    console.warn("[Brote] Correo desactivado: define SMTP_USER y SMTP_PASS en .env para enviar confirmaciones.");
    return { activo: false, avisarPedido: () => {} };
  }
  let nodemailer;
  try { nodemailer = require("nodemailer"); } catch {
    console.warn("[Brote] Falta el paquete nodemailer: el correo queda desactivado.");
    return { activo: false, avisarPedido: () => {} };
  }
  const { usuario, clave, servicio, host, puertoSmtp } = config.smtp;
  const transporte = nodemailer.createTransport(host
    ? { host, port: puertoSmtp || 587, auth: { user: usuario, pass: clave.replace(/\s/g, "") } }
    : { service: servicio, auth: { user: usuario, pass: clave.replace(/\s/g, "") } });

  async function enviar(to, subject, html) {
    if (!to) return;
    try {
      await transporte.sendMail({ from: `"Brote" <${usuario}>`, to, subject, html });
    } catch (e) {
      console.error("[Brote] No se pudo enviar el correo:", e.message);
    }
  }

  function avisarPedido(p) {
    const fila = (k, v) => `<tr><td style="padding:4px 14px 4px 0;color:#666">${k}</td><td>${v}</td></tr>`;
    enviar(p.correo, `Tu pedido ${p.folio} en Brote`, `
      <div style="font-family:Arial,sans-serif;max-width:520px;color:#111">
        <h2>¡Gracias por tu pedido, ${esc(p.nombre.split(" ")[0])}! 🌱</h2>
        <p>Recibimos tu pedido. Guarda tu folio para consultar el estado en el sitio:</p>
        <p style="font-size:26px;font-weight:bold;letter-spacing:2px">${p.folio}</p>
        <table>${fila("Kits", p.cantidad)}${fila("Total", mxn(p.total))}${fila("Pago", esc(p.pago))}${fila("Envío a", esc(p.direccion))}</table>
        <p>${p.pago === "Transferencia"
          ? "Te escribiremos pronto con los datos para realizar tu transferencia."
          : "Pagarás en efectivo al recibir tu kit."}</p>
        <p>En la app puedes activar <strong>«Avisarme cuando cambie mi pedido»</strong> para recibir una notificación en tu teléfono.</p>
        <p style="color:#666">Equipo Brote</p>
      </div>`);
    enviar(config.correoAdmin, `Nuevo pedido ${p.folio} (${p.cantidad} kit${p.cantidad > 1 ? "s" : ""})`, `
      <div style="font-family:Arial,sans-serif;max-width:520px;color:#111">
        <h2>Nuevo pedido ${p.folio}</h2>
        <table>${fila("Nombre", esc(p.nombre))}${fila("Correo", esc(p.correo))}${fila("Teléfono", esc(p.telefono || "—"))}
        ${fila("Dirección", esc(p.direccion))}${fila("Kits", p.cantidad)}${fila("Total", mxn(p.total))}${fila("Pago", esc(p.pago))}</table>
      </div>`);
  }

  return { activo: true, avisarPedido };
}

module.exports = { crearCorreo };
