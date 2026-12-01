/* ==========================================================================
   Brote – Notificaciones push (servidor). Fusión de B y C.
   Tipos de aviso:
     · "riego"    (B) – a la hora que eligió la persona, las plantas que toca regar.
     · "consejo"  (C) – el consejo de la guía que corresponde al avance de su planta.
     · "pedido"   (B) – cuando el administrador cambia el estado de un pedido vinculado.
     · "difusion" (B, C) – mensaje del administrador a todas las suscripciones.
     · "prueba"   (B, C) – confirma que los avisos llegan a este dispositivo.
   Compatibilidad: acepta las dos formas de las peticiones originales
     B: { subscription }, DELETE /api/push/suscribir, respuesta { publicKey }
     C: { suscripcion, siembra, plataforma }, POST /api/push/baja, respuesta { clave }
   ========================================================================== */
const wp = require("./webpush");
const { HIERBAS, pasoGuia } = require("../public/js/datos-huerto");

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const FOLIO = /^BR-[0-9A-F]{6}$/;
const MAX_PLANTAS = 20;
const MAX_FOLIOS = 5;
const DIA = 86400000;

const texto = (v, max) => String(v == null ? "" : v).trim().slice(0, max);
const fechaValida = (f) => (FECHA.test(String(f || "")) && !Number.isNaN(Date.parse(f)) ? String(f) : null);

async function obtenerVapid(db, config) {
  if (config.vapid.publica && config.vapid.privada) return wp.prepararVapid({ publicKey: config.vapid.publica, privateKey: config.vapid.privada });
  const fila = await db.get("SELECT Valor FROM Configuracion WHERE Clave='vapid'");
  if (fila) return wp.prepararVapid(JSON.parse(fila.Valor));
  const par = wp.generarVapid();
  await db.run("INSERT INTO Configuracion (Clave,Valor) VALUES ('vapid',?)", [JSON.stringify(par)]);
  console.log("[Brote] Se generaron las llaves VAPID y se guardaron en la base de datos.");
  return wp.prepararVapid(par);
}

async function montarPush(app, db, admin, config) {
  const vapid = await obtenerVapid(db, config);
  const endpointValido = wp.crearValidador({ cualquiera: config.pushCualquiera, extra: config.pushExtra });
  const porEndpoint = (e) => db.get("SELECT * FROM Suscripciones WHERE Endpoint=?", [texto(e, 600)]);
  const consejoPorPaso = (paso) => db.get("SELECT * FROM Consejos WHERE Dia=?", [paso]);

  /* ---------- Envío y registro ---------- */
  async function enviarA(subs, mensaje, tipo) {
    let enviadas = 0, fallidas = 0, eliminadas = 0;
    for (const s of subs) {
      try {
        const { status } = await wp.enviar({ endpoint: s.Endpoint, p256dh: s.P256dh, auth: s.Auth }, mensaje, vapid, { subject: config.vapid.subject, tema: mensaje.tag });
        if (status >= 200 && status < 300) enviadas++;
        else if (status === 404 || status === 410) {
          await db.run("DELETE FROM Suscripciones WHERE IdSuscripcion=?", [s.IdSuscripcion]); // el usuario la canceló
          eliminadas++; fallidas++;
        } else fallidas++;
      } catch {
        fallidas++;
      }
    }
    if (subs.length)
      await db.run("INSERT INTO Notificaciones (Fecha,Tipo,Titulo,Cuerpo,Enviadas,Fallidas) VALUES (?,?,?,?,?,?)",
        [new Date().toISOString(), tipo, mensaje.titulo, mensaje.cuerpo, enviadas, fallidas]);
    return { enviadas, fallidas, eliminadas, total: subs.length };
  }

  /* ---------- Consejo del día (C), adaptado a la hierba de cada planta ---------- */
  // Si hay plantas (B), se usa la más joven ya sembrada; si no, la fecha de siembra del diario (C).
  async function consejoPara(s, hoy) {
    let plantas = [];
    try { plantas = JSON.parse(s.Plantas || "[]"); } catch {}
    const candidatas = plantas
      .filter((p) => p.siembra)
      .map((p) => ({ ...p, dias: Math.round((Date.parse(hoy) - Date.parse(p.siembra)) / DIA) }))
      .filter((p) => p.dias >= 0)
      .sort((a, b) => a.dias - b.dias);
    let nombre = "huerto", dias, cosecha;
    if (candidatas.length) {
      const p = candidatas[0];
      const h = HIERBAS[p.hierba];
      nombre = (p.nombre || (h && h.nombre) || "planta").toLowerCase();
      dias = p.dias;
      cosecha = h ? h.cosecha : 14;
    } else if (s.Siembra) {
      dias = Math.round((Date.parse(hoy) - Date.parse(s.Siembra)) / DIA);
      cosecha = 14; // comportamiento original de C: un paso por día
      if (dias < 0) return null;
    } else return null;
    const c = await consejoPorPaso(pasoGuia(dias, cosecha));
    if (!c) return null;
    return {
      titulo: `Día ${dias} de tu ${nombre} · ${c.Titulo}`,
      cuerpo: `${c.Texto} Riego: ${c.Riego}`,
      url: "/#huerto",
      tag: "brote-consejo",
    };
  }

  /* ---------- API pública ---------- */
  app.get("/api/push/clave", (_req, res) => res.json({ publicKey: vapid.publicKey, clave: vapid.publicKey }));

  // Crea o actualiza la suscripción de este dispositivo
  app.post("/api/push/suscribir", async (req, res) => {
    const b = req.body || {};
    const s = b.subscription || b.suscripcion || {};
    if (!endpointValido(s.endpoint) || !s.keys || !wp.llavesValidas(s.keys))
      return res.status(400).json({ error: "Suscripción inválida." });

    const anterior = b.endpointAnterior && endpointValido(b.endpointAnterior) ? await porEndpoint(b.endpointAnterior) : null;
    const base = (await porEndpoint(s.endpoint)) || anterior; // renovación: se conservan los avisos (B)
    const siembra = b.siembra !== undefined ? fechaValida(b.siembra) : base ? base.Siembra : null;
    const plataforma = b.plataforma !== undefined ? texto(b.plataforma, 60) : base ? base.Plataforma : null;
    const tz = Number.isInteger(b.tz) && Math.abs(b.tz) <= 840 ? b.tz : base ? base.TzMin : config.tzPredeterminada;
    // C activaba el consejo diario al suscribirse con fecha de siembra
    const consejoActivo = b.siembra !== undefined && siembra ? 1 : base ? base.ConsejoActivo : 0;

    await db.run(
      `INSERT INTO Suscripciones (Endpoint,P256dh,Auth,Folios,RiegoActivo,RiegoHora,ConsejoActivo,ConsejoHora,TzMin,Plantas,Siembra,UltimoAviso,UltimoConsejo,Plataforma,Creada)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(Endpoint) DO UPDATE SET P256dh=excluded.P256dh, Auth=excluded.Auth, Siembra=excluded.Siembra,
         Plataforma=excluded.Plataforma, TzMin=excluded.TzMin, ConsejoActivo=excluded.ConsejoActivo`,
      [s.endpoint, s.keys.p256dh, s.keys.auth, base ? base.Folios : "[]", base ? base.RiegoActivo : 0, base ? base.RiegoHora : "08:00",
        consejoActivo, base ? base.ConsejoHora : "09:00", tz, base ? base.Plantas : "[]", siembra, base ? base.UltimoAviso : null,
        base ? base.UltimoConsejo : null, plataforma, new Date().toISOString()]
    );
    if (anterior && anterior.Endpoint !== s.endpoint) await db.run("DELETE FROM Suscripciones WHERE Endpoint=?", [anterior.Endpoint]);
    res.status(201).json({ ok: true });
  });

  // Cancelar la suscripción (B: DELETE /suscribir · C: POST /baja)
  const baja = async (req, res) => {
    const r = await db.run("DELETE FROM Suscripciones WHERE Endpoint=?", [texto(req.body && req.body.endpoint, 600)]);
    res.json({ ok: true, borradas: r.changes });
  };
  app.delete("/api/push/suscribir", baja);
  app.post("/api/push/baja", baja);

  // Preferencias de avisos y plantas de Mi huerto (nombre, próximo riego, siembra y hierba)
  app.post("/api/push/recordatorios", async (req, res) => {
    const b = req.body || {};
    const sub = await porEndpoint(b.endpoint);
    if (!sub) return res.status(404).json({ error: "Este dispositivo no tiene avisos activados." });
    const hora = HORA.test(String(b.hora)) ? b.hora : sub.RiegoHora;
    const tz = Number.isInteger(b.tz) && Math.abs(b.tz) <= 840 ? b.tz : sub.TzMin;
    const plantas = (Array.isArray(b.plantas) ? b.plantas : [])
      .filter((p) => p && FECHA.test(String(p.proximo)))
      .slice(0, MAX_PLANTAS)
      .map((p) => ({
        nombre: texto(p.nombre, 30) || "Planta",
        proximo: p.proximo,
        siembra: fechaValida(p.siembra),
        hierba: HIERBAS[p.hierba] ? p.hierba : null,
      }));
    const consejo = b.consejo || {};
    const consejoActivo = consejo.activo === undefined ? sub.ConsejoActivo : consejo.activo ? 1 : 0;
    const consejoHora = HORA.test(String(consejo.hora)) ? consejo.hora : sub.ConsejoHora;
    await db.run("UPDATE Suscripciones SET RiegoActivo=?,RiegoHora=?,TzMin=?,Plantas=?,ConsejoActivo=?,ConsejoHora=? WHERE Endpoint=?",
      [b.activo === undefined ? sub.RiegoActivo : b.activo ? 1 : 0, hora, tz, JSON.stringify(plantas), consejoActivo, consejoHora, sub.Endpoint]);
    res.json({ ok: true, plantas: plantas.length });
  });

  // Vincula un pedido (folio + correo) con este dispositivo (B)
  app.post("/api/push/pedido", async (req, res) => {
    const b = req.body || {};
    const sub = await porEndpoint(b.endpoint);
    if (!sub) return res.status(404).json({ error: "Este dispositivo no tiene avisos activados." });
    const folio = texto(b.folio, 12).toUpperCase();
    const correo = texto(b.correo, 120).toLowerCase();
    const pedido = FOLIO.test(folio) && (await db.get("SELECT Folio FROM Pedidos WHERE Folio=? AND Correo=?", [folio, correo]));
    if (!pedido) return res.status(404).json({ error: "No encontramos ese pedido. Revisa el folio y el correo." });
    const folios = JSON.parse(sub.Folios || "[]").filter((f) => f !== folio);
    folios.push(folio);
    await db.run("UPDATE Suscripciones SET Folios=? WHERE Endpoint=?", [JSON.stringify(folios.slice(-MAX_FOLIOS)), sub.Endpoint]);
    res.json({ ok: true, folio });
  });

  // Notificación de prueba: el consejo de hoy si hay planta (C); si no, la bienvenida (B)
  app.post("/api/push/prueba", async (req, res) => {
    const sub = await porEndpoint(req.body && req.body.endpoint);
    if (!sub) return res.status(404).json({ error: "Primero activa los avisos." });
    const hoy = new Date(Date.now() - sub.TzMin * 60000).toISOString().slice(0, 10);
    const mensaje = (await consejoPara(sub, hoy)) ||
      { titulo: "🌱 Avisos de Brote activados", cuerpo: "Así te avisaremos cuando toque regar, del consejo de tu huerto y de los cambios de tu pedido.", url: "/#huerto", tag: "brote-prueba" };
    const r = await enviarA([sub], mensaje, "prueba");
    if (r.enviadas) return res.json(r);
    res.status(502).json({ ...r, error: "El servicio de notificaciones no aceptó el envío. Activa los avisos de nuevo." });
  });

  /* ---------- Aviso de cambio de pedido (B) ---------- */
  async function avisarPedido(idPedido, estado) {
    const p = await db.get("SELECT Folio FROM Pedidos WHERE IdPedido=?", [idPedido]);
    if (!p) return null;
    const subs = await db.all("SELECT * FROM Suscripciones WHERE Folios LIKE ?", [`%"${p.Folio}"%`]);
    const frases = {
      Recibido: "Recibimos tu pedido.",
      Preparando: "Estamos preparando tu kit.",
      Enviado: "¡Tu kit va en camino!",
      Entregado: "Tu kit ya se entregó. ¡A sembrar!",
      Cancelado: "Tu pedido fue cancelado.",
    };
    return enviarA(subs, { titulo: `Pedido ${p.Folio}: ${estado}`, cuerpo: frases[estado] || "Cambió el estado de tu pedido.", url: "/#seguimiento", tag: "pedido-" + p.Folio }, "pedido");
  }

  /* ---------- Revisión periódica ---------- */
  const localDe = (s, ahora) => new Date(ahora - s.TzMin * 60000).toISOString(); // hora local de la persona

  // Riego (B): a la hora elegida, una vez al día, plantas que tocan hoy o con hasta 6 días de atraso
  async function revisarRiego(ahora = Date.now()) {
    const resultados = [];
    for (const s of await db.all("SELECT * FROM Suscripciones WHERE RiegoActivo=1")) {
      const local = localDe(s, ahora);
      const hoy = local.slice(0, 10);
      if (local.slice(11, 16) < s.RiegoHora || s.UltimoAviso === hoy) continue;
      const limite = new Date(Date.parse(hoy) - 6 * DIA).toISOString().slice(0, 10);
      const toca = JSON.parse(s.Plantas || "[]").filter((p) => p.proximo <= hoy && p.proximo >= limite);
      await db.run("UPDATE Suscripciones SET UltimoAviso=? WHERE IdSuscripcion=?", [hoy, s.IdSuscripcion]);
      if (!toca.length) continue;
      const nombres = [...new Set(toca.map((p) => p.nombre))];
      resultados.push(await enviarA([s], {
        titulo: "💧 Hoy toca regar",
        cuerpo: nombres.length === 1 ? `Tu ${nombres[0].toLowerCase()} necesita agua hoy.` : `Hoy toca regar: ${nombres.join(", ")}.`,
        url: "/#huerto",
        tag: "brote-riego",
      }, "riego"));
    }
    return resultados;
  }

  // Consejo del día (C): a la hora elegida (9:00 por omisión, como C), una vez al día
  async function revisarConsejos(ahora = Date.now()) {
    const resultados = [];
    for (const s of await db.all("SELECT * FROM Suscripciones WHERE ConsejoActivo=1")) {
      const local = localDe(s, ahora);
      const hoy = local.slice(0, 10);
      if (local.slice(11, 16) < s.ConsejoHora || s.UltimoConsejo === hoy) continue;
      const mensaje = await consejoPara(s, hoy);
      if (!mensaje) continue;
      const r = await enviarA([s], mensaje, "consejo");
      // Como C: solo se marca como enviado si llegó (si falló, se reintenta en la siguiente revisión)
      if (r.enviadas) await db.run("UPDATE Suscripciones SET UltimoConsejo=? WHERE IdSuscripcion=?", [hoy, s.IdSuscripcion]);
      resultados.push(r);
    }
    return resultados;
  }

  let ocupado = false;
  async function revisar(ahora = Date.now()) {
    if (ocupado) return null;
    ocupado = true;
    try {
      return { riego: await revisarRiego(ahora), consejo: await revisarConsejos(ahora) };
    } finally {
      ocupado = false;
    }
  }
  const temporizador = setInterval(() => revisar().catch((e) => console.error("[Brote] Avisos:", e.message)), config.revisarCadaMs);
  temporizador.unref();

  /* ---------- Administrador ---------- */
  // Estadísticas y últimas notificaciones (B)
  app.get("/api/admin/push", admin, async (_req, res) => {
    const n = async (sql) => Number((await db.get(sql)).n);
    res.json({
      suscripciones: await n("SELECT COUNT(*) n FROM Suscripciones"),
      conRiego: await n("SELECT COUNT(*) n FROM Suscripciones WHERE RiegoActivo=1"),
      conConsejo: await n("SELECT COUNT(*) n FROM Suscripciones WHERE ConsejoActivo=1"),
      ultimas: await db.all("SELECT * FROM Notificaciones ORDER BY IdNotificacion DESC LIMIT 10"),
    });
  });

  // Tabla de suscripciones (C), sin datos sensibles (ni endpoint ni llaves)
  app.get("/api/admin/suscripciones", admin, async (_req, res) => {
    const filas = await db.all("SELECT IdSuscripcion,Plataforma,Siembra,Plantas,RiegoActivo,RiegoHora,ConsejoActivo,ConsejoHora,UltimoAviso,UltimoConsejo,Folios,Creada FROM Suscripciones ORDER BY IdSuscripcion DESC");
    res.json(filas.map((s) => {
      let plantas = 0, folios = 0;
      try { plantas = JSON.parse(s.Plantas).length; folios = JSON.parse(s.Folios).length; } catch {}
      return { ...s, Plantas: plantas, Folios: folios, Fecha: s.Creada };
    }));
  });

  // Aviso a todos (B: /difundir con url · C: /api/admin/push)
  const difundir = async (req, res) => {
    const b = req.body || {};
    const titulo = texto(b.titulo, 80), cuerpo = texto(b.cuerpo, 240);
    const url = typeof b.url === "string" && /^\/[\w#\-\/]*$/.test(b.url) ? b.url : "/";
    if (titulo.length < 3 || cuerpo.length < 3) return res.status(400).json({ error: "Escribe un título y un mensaje." });
    const subs = await db.all("SELECT * FROM Suscripciones");
    res.json(await enviarA(subs, { titulo, cuerpo, url, tag: "brote-difusion" }, "difusion"));
  };
  app.post("/api/admin/push/difundir", admin, difundir);
  app.post("/api/admin/push", admin, difundir);

  return { avisarPedido, revisarRiego, revisarConsejos, revisar, vapid, detener: () => clearInterval(temporizador) };
}

module.exports = { montarPush };
