/* ==========================================================================
   Brote – Seguridad
     · HTTPS obligatorio + HSTS con FORCE_HTTPS=1 (B).
     · Cabeceras de seguridad y política de contenido (nuevo: los tres proyectos no la tenían;
       por eso los scripts en línea de A y C se movieron a archivos).
     · Límites de intentos con express-rate-limit (A), con los parámetros más estrictos de C
       para el administrador (5 claves incorrectas → espera de 10 minutos).
     · Clave de administrador comparada en tiempo constante (A, B, C).
   ========================================================================== */
const crypto = require("crypto");
const rateLimit = require("express-rate-limit");

function forzarHttps(config) {
  return (req, res, next) => {
    if (!config.forzarHttps) return next();
    if (req.get("x-forwarded-proto") === "http") {
      res.statusCode = 301;
      res.setHeader("Location", "https://" + req.get("host") + req.originalUrl);
      return res.end();
    }
    res.setHeader("Strict-Transport-Security", "max-age=15552000");
    next();
  };
}

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

function cabeceras(_req, res, next) {
  res.setHeader("Content-Security-Policy", CSP);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Permissions-Policy", "camera=(self), geolocation=(self), microphone=()");
  next();
}

function limites(config) {
  const crear = (max, mensaje, extra = {}) => config.limitesActivos
    ? rateLimit({
        windowMs: 15 * 60 * 1000, limit: max, standardHeaders: "draft-7", legacyHeaders: false,
        handler: (_req, res) => res.status(429).json({ error: mensaje }), ...extra,
      })
    : (_req, _res, next) => next();
  return {
    pedidos: crear(8, "Demasiados pedidos desde tu conexión. Intenta de nuevo en unos minutos."),
    consulta: crear(30, "Demasiadas consultas. Intenta de nuevo en unos minutos."),
    push: crear(60, "Demasiadas solicitudes de avisos. Intenta más tarde."),
    admin: crear(5, "Demasiados intentos. Espera 10 minutos.", { windowMs: 10 * 60 * 1000, skipSuccessfulRequests: true }),
  };
}

function crearAdmin(config) {
  const b = Buffer.from(config.adminKey);
  return function admin(req, res, next) {
    const a = Buffer.from(String(req.get("x-admin-key") || ""));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: "Clave incorrecta" });
    next();
  };
}

module.exports = { forzarHttps, cabeceras, limites, crearAdmin, CSP };
