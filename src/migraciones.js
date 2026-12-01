/* ==========================================================================
   Brote – Esquema y migraciones
   Crea las tablas de la app unificada y actualiza, sin perder datos, una base
   creada por cualquiera de los tres proyectos originales:
     · A: Pedidos.
     · B: Pedidos (+ IdCliente), Suscripciones (esquema B), Notificaciones, data/vapid.json.
     · C: Pedidos, Consejos, Suscripciones (esquema C: columna Datos con JSON), Configuracion.
   Cada paso es idempotente: se puede ejecutar en cada arranque.
   ========================================================================== */
const fs = require("fs");
const path = require("path");
const CONSEJOS = require("./consejos");

const ESQUEMA_VERSION = 2;

const SQL_PEDIDOS = `CREATE TABLE IF NOT EXISTS Pedidos(
  IdPedido INTEGER PRIMARY KEY AUTOINCREMENT,
  Folio TEXT UNIQUE NOT NULL,
  Nombre TEXT NOT NULL,
  Correo TEXT NOT NULL,
  Telefono TEXT,
  Direccion TEXT NOT NULL,
  Cantidad INTEGER NOT NULL,
  Total REAL NOT NULL,
  Pago TEXT NOT NULL,
  Estado TEXT NOT NULL DEFAULT 'Recibido',
  Fecha TEXT NOT NULL,
  IdCliente TEXT
)`;

const SQL_SUSCRIPCIONES = (nombre = "Suscripciones") => `CREATE TABLE IF NOT EXISTS ${nombre}(
  IdSuscripcion INTEGER PRIMARY KEY AUTOINCREMENT,
  Endpoint TEXT UNIQUE NOT NULL,
  P256dh TEXT NOT NULL,
  Auth TEXT NOT NULL,
  Folios TEXT NOT NULL DEFAULT '[]',
  RiegoActivo INTEGER NOT NULL DEFAULT 0,
  RiegoHora TEXT NOT NULL DEFAULT '08:00',
  ConsejoActivo INTEGER NOT NULL DEFAULT 0,
  ConsejoHora TEXT NOT NULL DEFAULT '09:00',
  TzMin INTEGER NOT NULL DEFAULT 360,
  Plantas TEXT NOT NULL DEFAULT '[]',
  Siembra TEXT,
  UltimoAviso TEXT,
  UltimoConsejo TEXT,
  Plataforma TEXT,
  Creada TEXT NOT NULL
)`;

const columnas = async (db, tabla) => (await db.all(`PRAGMA table_info(${tabla})`)).map((c) => c.name);
const existe = async (db, tabla) => !!(await db.get("SELECT name FROM sqlite_master WHERE type='table' AND name=?", [tabla]));

async function migrar(db, { dataDir, tzPredeterminada = 360, registro = console } = {}) {
  const pasos = [];

  /* 1. Pedidos (A, B, C) + IdCliente para evitar duplicados de la cola sin conexión (B) */
  await db.run(SQL_PEDIDOS);
  if (!(await columnas(db, "Pedidos")).includes("IdCliente")) {
    await db.run("ALTER TABLE Pedidos ADD COLUMN IdCliente TEXT");
    pasos.push("Pedidos: columna IdCliente agregada");
  }
  await db.run("CREATE UNIQUE INDEX IF NOT EXISTS ux_pedidos_idcliente ON Pedidos(IdCliente) WHERE IdCliente IS NOT NULL");
  await db.run("CREATE INDEX IF NOT EXISTS ix_pedidos_estado ON Pedidos(Estado)");

  /* 2. Consejos de la guía (C) */
  await db.run(`CREATE TABLE IF NOT EXISTS Consejos(
    Dia INTEGER PRIMARY KEY,
    Etapa TEXT NOT NULL,
    Titulo TEXT NOT NULL,
    Texto TEXT NOT NULL,
    Riego TEXT NOT NULL,
    Actualizado TEXT NOT NULL
  )`);
  const n = await db.get("SELECT COUNT(*) AS n FROM Consejos");
  if (!Number(n.n)) {
    const hoy = new Date().toISOString();
    for (const c of CONSEJOS) await db.run("INSERT INTO Consejos (Dia,Etapa,Titulo,Texto,Riego,Actualizado) VALUES (?,?,?,?,?,?)", [...c, hoy]);
    pasos.push(`Consejos: ${CONSEJOS.length} consejos cargados`);
  }

  /* 3. Configuración (C): llaves VAPID y versión del esquema */
  await db.run("CREATE TABLE IF NOT EXISTS Configuracion(Clave TEXT PRIMARY KEY, Valor TEXT NOT NULL)");

  /* 4. Suscripciones: esquema unificado (B + C) */
  if (!(await existe(db, "Suscripciones"))) {
    await db.run(SQL_SUSCRIPCIONES());
  } else {
    const cols = await columnas(db, "Suscripciones");
    if (cols.includes("Datos")) {
      // Esquema C: la suscripción completa vivía en JSON dentro de "Datos". Se reconstruye la tabla.
      await db.run("ALTER TABLE Suscripciones RENAME TO Suscripciones_c");
      await db.run(SQL_SUSCRIPCIONES());
      const viejas = await db.all("SELECT * FROM Suscripciones_c");
      let copiadas = 0;
      for (const s of viejas) {
        let d = {};
        try { d = JSON.parse(s.Datos); } catch {}
        if (!d.keys || !d.keys.p256dh || !d.keys.auth) continue;
        await db.run(
          `INSERT OR IGNORE INTO Suscripciones (Endpoint,P256dh,Auth,ConsejoActivo,ConsejoHora,TzMin,Siembra,UltimoConsejo,Plataforma,Creada)
           VALUES (?,?,?,?,?,?,?,?,?,?)`,
          [s.Endpoint, d.keys.p256dh, d.keys.auth, s.Siembra ? 1 : 0, "09:00", tzPredeterminada, s.Siembra || null, s.UltimoAviso || null, s.Plataforma || null, s.Fecha || new Date().toISOString()]
        );
        copiadas++;
      }
      await db.run("DROP TABLE Suscripciones_c");
      pasos.push(`Suscripciones: esquema C convertido (${copiadas} de ${viejas.length} copiadas)`);
    } else {
      // Esquema B: se agregan las columnas nuevas (consejo del día de C)
      const nuevas = [
        ["ConsejoActivo", "INTEGER NOT NULL DEFAULT 0"],
        ["ConsejoHora", "TEXT NOT NULL DEFAULT '09:00'"],
        ["Siembra", "TEXT"],
        ["UltimoConsejo", "TEXT"],
        ["Plataforma", "TEXT"],
      ];
      for (const [col, tipo] of nuevas) {
        if (!cols.includes(col)) {
          await db.run(`ALTER TABLE Suscripciones ADD COLUMN ${col} ${tipo}`);
          pasos.push(`Suscripciones: columna ${col} agregada`);
        }
      }
    }
  }

  /* 5. Registro de notificaciones enviadas (B) */
  await db.run(`CREATE TABLE IF NOT EXISTS Notificaciones(
    IdNotificacion INTEGER PRIMARY KEY AUTOINCREMENT,
    Fecha TEXT NOT NULL,
    Tipo TEXT NOT NULL,
    Titulo TEXT NOT NULL,
    Cuerpo TEXT NOT NULL,
    Enviadas INTEGER NOT NULL DEFAULT 0,
    Fallidas INTEGER NOT NULL DEFAULT 0
  )`);

  /* 6. Llaves VAPID heredadas de B (data/vapid.json) → tabla Configuracion.
        Así sobreviven en hostings sin disco persistente (C) y las suscripciones de B siguen siendo válidas. */
  const vapidBD = await db.get("SELECT Valor FROM Configuracion WHERE Clave='vapid'");
  const archivoB = dataDir && path.join(dataDir, "vapid.json");
  if (!vapidBD && archivoB && fs.existsSync(archivoB)) {
    try {
      const par = JSON.parse(fs.readFileSync(archivoB, "utf8"));
      if (par.publicKey && par.privateKey) {
        await db.run("INSERT INTO Configuracion (Clave,Valor) VALUES ('vapid',?)", [JSON.stringify(par)]);
        pasos.push("VAPID: llaves de data/vapid.json copiadas a la base");
      }
    } catch {}
  }

  await db.run("INSERT INTO Configuracion (Clave,Valor) VALUES ('esquema',?) ON CONFLICT(Clave) DO UPDATE SET Valor=excluded.Valor", [String(ESQUEMA_VERSION)]);
  pasos.forEach((p) => registro.log("[Brote] Migración · " + p));
  return pasos;
}

module.exports = { migrar, ESQUEMA_VERSION };
