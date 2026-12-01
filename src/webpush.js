/* ==========================================================================
   Brote – Protocolo Web Push sin dependencias (de B), con el módulo crypto de Node.
     · VAPID (RFC 8292): JWT firmado con ES256 que identifica al servidor.
     · Cifrado del mensaje (RFC 8291 + RFC 8188, aes128gcm): solo el dispositivo lo lee.
   Reemplaza al paquete "web-push" que usaba C (misma función, una dependencia menos).
   El cifrado se comprueba en test/verificar.js con el vector oficial del RFC 8291.
   Las llaves ya no se leen de un archivo aquí: las administra src/push.js (variables de
   entorno → tabla Configuracion → se generan una sola vez).
   ========================================================================== */
const crypto = require("crypto");
const https = require("https");
const http = require("http");

const b64 = (b) => Buffer.from(b).toString("base64url");
const deB64 = (s) => Buffer.from(String(s), "base64url");

/* ---------- Llaves VAPID ---------- */
function generarVapid() {
  const { privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = privateKey.export({ format: "jwk" });
  return { publicKey: b64(Buffer.concat([Buffer.from([4]), deB64(jwk.x), deB64(jwk.y)])), privateKey: jwk.d };
}

// Acepta el formato de B ({publicKey, privateKey}) y el de C/web-push ({pub, priv})
function prepararVapid(par) {
  const publicKey = par.publicKey || par.pub;
  const privateKey = par.privateKey || par.priv;
  const pub = deB64(publicKey);
  if (pub.length !== 65 || pub[0] !== 4 || deB64(privateKey).length !== 32) throw new Error("Llaves VAPID inválidas");
  return { publicKey, privateKey, jwk: { kty: "EC", crv: "P-256", x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33, 65)), d: privateKey } };
}

function firmarVapid(endpoint, vapid, subject) {
  const cab = b64(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const cuerpo = b64(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject }));
  const firma = crypto.sign("sha256", Buffer.from(cab + "." + cuerpo), {
    key: crypto.createPrivateKey({ key: vapid.jwk, format: "jwk" }),
    dsaEncoding: "ieee-p1363",
  });
  return `${cab}.${cuerpo}.${b64(firma)}`;
}

/* ---------- Cifrado aes128gcm (RFC 8291) ---------- */
// "fijo" ({ asPrivate, salt }) solo se usa en las pruebas con el vector del RFC
function cifrar(payload, p256dh, auth, fijo = {}) {
  const ua = deB64(p256dh);
  const secretoAuth = deB64(auth);
  const ecdh = crypto.createECDH("prime256v1");
  if (fijo.asPrivate) ecdh.setPrivateKey(deB64(fijo.asPrivate));
  else ecdh.generateKeys();
  const asPublica = ecdh.getPublicKey();
  const secreto = ecdh.computeSecret(ua);

  const infoLlave = Buffer.concat([Buffer.from("WebPush: info\0"), ua, asPublica]);
  const ikm = Buffer.from(crypto.hkdfSync("sha256", secreto, secretoAuth, infoLlave, 32));
  const salt = fijo.salt ? deB64(fijo.salt) : crypto.randomBytes(16);
  const cek = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));

  const c = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const cifrado = Buffer.concat([c.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPublica.length]), asPublica, cifrado]);
}

/* ---------- Validación del endpoint (protección SSRF de B) ---------- */
// El servidor hace peticiones al endpoint que manda el navegador. Solo se aceptan los
// servicios de push conocidos (C aceptaba cualquier https://, lo que permitía usar el
// servidor contra otros sitios). PUSH_SERVICIOS_EXTRA permite sumar dominios.
const SERVICIOS_PUSH = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge, Opera, Brave, Samsung Internet
  /(^|\.)push\.services\.mozilla\.com$/, // Firefox
  /(^|\.)push\.apple\.com$/, // Safari / iOS
  /(^|\.)notify\.windows\.com$/, // Edge (Windows)
];
function crearValidador({ cualquiera = false, extra = [] } = {}) {
  const extras = extra.map((d) => d.toLowerCase());
  return function endpointValido(endpoint) {
    try {
      if (typeof endpoint !== "string" || endpoint.length > 600) return false;
      const u = new URL(endpoint);
      if (cualquiera) return u.protocol === "https:" || u.protocol === "http:"; // solo pruebas
      const host = u.hostname.toLowerCase();
      return u.protocol === "https:" && (SERVICIOS_PUSH.some((r) => r.test(host)) || extras.some((d) => host === d || host.endsWith("." + d)));
    } catch {
      return false;
    }
  };
}
function llavesValidas(keys) {
  try {
    const p = deB64(keys.p256dh);
    return p.length === 65 && p[0] === 4 && deB64(keys.auth).length === 16;
  } catch {
    return false;
  }
}

/* ---------- Envío ---------- */
// Devuelve { status }. 404/410 significan que la suscripción ya no existe.
function enviar(sub, mensaje, vapid, { subject, ttl = 86400, urgencia = "normal", tema } = {}) {
  return new Promise((ok, mal) => {
    const cuerpo = cifrar(JSON.stringify(mensaje), sub.p256dh, sub.auth);
    const u = new URL(sub.endpoint);
    const cabeceras = {
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      "Content-Length": cuerpo.length,
      TTL: String(ttl),
      Urgency: urgencia,
      Authorization: `vapid t=${firmarVapid(sub.endpoint, vapid, subject)}, k=${vapid.publicKey}`,
    };
    // Topic solo admite base64url de hasta 32 caracteres
    if (tema) cabeceras.Topic = String(tema).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32);
    const lib = u.protocol === "http:" ? http : https;
    const req = lib.request(u, { method: "POST", headers: cabeceras, timeout: 10000 }, (res) => {
      res.resume();
      res.on("end", () => ok({ status: res.statusCode }));
    });
    req.on("timeout", () => req.destroy(new Error("Tiempo agotado")));
    req.on("error", mal);
    req.end(cuerpo);
  });
}

module.exports = { generarVapid, prepararVapid, firmarVapid, cifrar, enviar, crearValidador, llavesValidas, b64, deB64 };
