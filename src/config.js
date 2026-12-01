/* ==========================================================================
   Brote – Configuración (variables de entorno)
   Une las variables de los tres proyectos originales:
     · A: ADMIN_KEY obligatoria y fuerte, SMTP_USER/SMTP_PASS/ADMIN_EMAIL (correo).
     · B: FORCE_HTTPS, VAPID_*, DATA_DIR, PUSH_ALLOW_ANY (solo pruebas).
     · C: TURSO_DATABASE_URL / TURSO_AUTH_TOKEN (base en la nube).
   ========================================================================== */
const crypto = require("crypto");
const path = require("path");

const CLAVES_DEBILES = ["brote1234", "admin", "password", "12345678"];

function leerConfig(env = process.env) {
  const produccion = env.NODE_ENV === "production" || env.FORCE_HTTPS === "1";

  /* Clave del administrador.
     A exigía una clave fuerte y detenía el servidor; B y C usaban "brote1234" por omisión.
     Unificado: en producción se exige (como A); en local, si falta, se genera una al azar
     y se muestra en la consola, así "iniciar.bat" (C) sigue funcionando sin una clave conocida. */
  let adminKey = env.ADMIN_KEY || "";
  let adminKeyGenerada = false;
  const debil = adminKey.length < 8 || CLAVES_DEBILES.includes(adminKey.toLowerCase());
  if (!adminKey || debil) {
    if (produccion) {
      throw new Error("Falta ADMIN_KEY o es débil (mínimo 8 caracteres, distinta de las de ejemplo). Defínela en .env o en el panel de tu hosting.");
    }
    if (adminKey && debil) console.warn("[Brote] ADMIN_KEY es débil; se usará una clave temporal generada al azar.");
    adminKey = crypto.randomBytes(9).toString("base64url");
    adminKeyGenerada = true;
  }

  return {
    produccion,
    puerto: Number(env.PORT) || 3000,
    dataDir: env.DATA_DIR || path.join(__dirname, "..", "data"),
    publicDir: path.join(__dirname, "..", "public"),
    adminKey,
    adminKeyGenerada,
    precio: Number(env.PRECIO) > 0 ? Number(env.PRECIO) : 349,
    forzarHttps: env.FORCE_HTTPS === "1",
    limitesActivos: env.RATE_LIMIT !== "0",
    turso: env.TURSO_DATABASE_URL ? { url: env.TURSO_DATABASE_URL, token: env.TURSO_AUTH_TOKEN } : null,
    smtp: env.SMTP_USER && env.SMTP_PASS
      ? { usuario: env.SMTP_USER, clave: env.SMTP_PASS, servicio: env.SMTP_SERVICE || "gmail", host: env.SMTP_HOST, puertoSmtp: Number(env.SMTP_PORT) || undefined }
      : null,
    correoAdmin: env.ADMIN_EMAIL || env.SMTP_USER || "",
    vapid: {
      publica: env.VAPID_PUBLIC_KEY || "",
      privada: env.VAPID_PRIVATE_KEY || "",
      subject: env.VAPID_SUBJECT || "mailto:contacto@brote.example",
    },
    pushCualquiera: env.PUSH_ALLOW_ANY === "1",
    pushExtra: String(env.PUSH_SERVICIOS_EXTRA || "").split(",").map((s) => s.trim()).filter(Boolean),
    // Zona horaria por omisión para suscripciones antiguas sin dato (C asumía la hora de México, UTC-6)
    tzPredeterminada: Number.isInteger(Number(env.TZ_MINUTOS)) && env.TZ_MINUTOS !== undefined ? Number(env.TZ_MINUTOS) : 360,
    revisarCadaMs: Number(env.AVISOS_CADA_MS) || 60_000,
  };
}

module.exports = { leerConfig };
