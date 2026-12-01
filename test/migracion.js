/* ==========================================================================
   Brote – Prueba de migración: npm run verificar:migracion
   Crea bases con los esquemas EXACTOS de los proyectos originales A, B y C,
   arranca la app unificada sobre cada una y comprueba que no se pierde nada:
   pedidos, suscripciones (con sus llaves), consejos editados y llaves VAPID.
   Opcional: BROTE_DB=/ruta/a/una/brote.db real (se trabaja sobre una copia).
   ========================================================================== */
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { DatabaseSync } = require("node:sqlite");
const { leerConfig } = require("../src/config");
const { crearApp } = require("../src/app");
const wp = require("../src/webpush");

let ok = 0, fallos = 0;
const prueba = async (nombre, fn) => {
  try { await fn(); ok++; console.log("  ✔ " + nombre); }
  catch (e) { fallos++; console.log("  ✘ " + nombre + "\n      " + (e && e.stack)); }
};
const afirma = (c, m) => { if (!c) throw new Error(m || "falló la comprobación"); };
const igual = (a, b, m) => afirma(a === b, `${m}: se esperaba ${JSON.stringify(b)} y llegó ${JSON.stringify(a)}`);

const PEDIDOS = `CREATE TABLE IF NOT EXISTS Pedidos(
  IdPedido INTEGER PRIMARY KEY AUTOINCREMENT, Folio TEXT UNIQUE NOT NULL, Nombre TEXT NOT NULL, Correo TEXT NOT NULL,
  Telefono TEXT, Direccion TEXT NOT NULL, Cantidad INTEGER NOT NULL, Total REAL NOT NULL, Pago TEXT NOT NULL,
  Estado TEXT NOT NULL DEFAULT 'Recibido', Fecha TEXT NOT NULL)`;
const insertarPedido = (db, folio, estado = "Enviado") => db.prepare("INSERT INTO Pedidos (Folio,Nombre,Correo,Telefono,Direccion,Cantidad,Total,Pago,Estado,Fecha) VALUES (?,?,?,?,?,?,?,?,?,?)")
  .run(folio, "Cliente Prueba", "cliente@example.com", "", "Calle de prueba 123, Puebla", 1, 349, "Transferencia", estado, new Date().toISOString());
const llaves = () => {
  const e = crypto.createECDH("prime256v1"); e.generateKeys();
  return { p256dh: wp.b64(e.getPublicKey()), auth: wp.b64(crypto.randomBytes(16)) };
};
const nuevaCarpeta = () => fs.mkdtempSync(path.join(os.tmpdir(), "brote-mig-"));
const abrirUnificada = (dir) => crearApp(leerConfig({ DATA_DIR: dir, ADMIN_KEY: "clave-de-prueba", RATE_LIMIT: "0", AVISOS_CADA_MS: "3600000" }));

(async () => {
  console.log("\nMigración de bases de los proyectos originales");

  await prueba("Base de A (solo Pedidos): conserva los pedidos y agrega IdCliente, consejos y push", async () => {
    const dir = nuevaCarpeta();
    const a = new DatabaseSync(path.join(dir, "brote.db"));
    a.exec(PEDIDOS); insertarPedido(a, "BR-AAAAAA"); a.close();
    const { db, cerrar } = await abrirUnificada(dir);
    igual((await db.get("SELECT Estado FROM Pedidos WHERE Folio='BR-AAAAAA'")).Estado, "Enviado", "pedido conservado");
    afirma((await db.all("PRAGMA table_info(Pedidos)")).some((c) => c.name === "IdCliente"), "IdCliente");
    igual(Number((await db.get("SELECT COUNT(*) n FROM Consejos")).n), 15, "consejos");
    afirma(await db.get("SELECT Valor FROM Configuracion WHERE Clave='vapid'"), "VAPID");
    await cerrar();
  });

  await prueba("Base de B (Pedidos+IdCliente, Suscripciones B, Notificaciones, vapid.json): conserva todo y las llaves VAPID", async () => {
    const dir = nuevaCarpeta();
    const b = new DatabaseSync(path.join(dir, "brote.db"));
    b.exec(PEDIDOS);
    b.exec("ALTER TABLE Pedidos ADD COLUMN IdCliente TEXT");
    b.exec("CREATE UNIQUE INDEX IF NOT EXISTS ux_pedidos_idcliente ON Pedidos(IdCliente) WHERE IdCliente IS NOT NULL");
    insertarPedido(b, "BR-BBBBBB");
    b.exec(`CREATE TABLE IF NOT EXISTS Suscripciones(IdSuscripcion INTEGER PRIMARY KEY AUTOINCREMENT, Endpoint TEXT UNIQUE NOT NULL, P256dh TEXT NOT NULL, Auth TEXT NOT NULL,
      Folios TEXT NOT NULL DEFAULT '[]', RiegoActivo INTEGER NOT NULL DEFAULT 0, RiegoHora TEXT NOT NULL DEFAULT '08:00', TzMin INTEGER NOT NULL DEFAULT 0,
      Plantas TEXT NOT NULL DEFAULT '[]', UltimoAviso TEXT, Creada TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS Notificaciones(IdNotificacion INTEGER PRIMARY KEY AUTOINCREMENT, Fecha TEXT NOT NULL, Tipo TEXT NOT NULL, Titulo TEXT NOT NULL, Cuerpo TEXT NOT NULL, Enviadas INTEGER NOT NULL DEFAULT 0, Fallidas INTEGER NOT NULL DEFAULT 0);`);
    const k = llaves();
    b.prepare("INSERT INTO Suscripciones (Endpoint,P256dh,Auth,Folios,RiegoActivo,RiegoHora,TzMin,Plantas,Creada) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("https://fcm.googleapis.com/fcm/send/b1", k.p256dh, k.auth, '["BR-BBBBBB"]', 1, "07:15", 360, '[{"nombre":"Albahaca","proximo":"2026-11-20"}]', new Date().toISOString());
    b.prepare("INSERT INTO Notificaciones (Fecha,Tipo,Titulo,Cuerpo,Enviadas,Fallidas) VALUES (?,?,?,?,?,?)").run(new Date().toISOString(), "riego", "💧 Hoy toca regar", "x", 1, 0);
    b.close();
    const vapidB = wp.generarVapid();
    fs.writeFileSync(path.join(dir, "vapid.json"), JSON.stringify(vapidB));
    const { db, cerrar, avisos } = await abrirUnificada(dir);
    const s = await db.get("SELECT * FROM Suscripciones");
    igual(s.P256dh, k.p256dh, "llave del dispositivo"); igual(s.RiegoHora, "07:15", "hora de riego"); igual(s.Folios, '["BR-BBBBBB"]', "pedidos vinculados");
    igual(s.ConsejoActivo, 0, "consejo apagado por omisión"); igual(s.ConsejoHora, "09:00", "hora del consejo");
    igual(Number((await db.get("SELECT COUNT(*) n FROM Notificaciones")).n), 1, "bitácora conservada");
    igual(avisos.vapid.publicKey, vapidB.publicKey, "misma llave VAPID: las suscripciones de B siguen siendo válidas");
    igual(JSON.parse((await db.get("SELECT Valor FROM Configuracion WHERE Clave='vapid'")).Valor).publicKey, vapidB.publicKey, "llave copiada a la base");
    await cerrar();
  });

  await prueba("Base de C (Consejos editados, Suscripciones con JSON en Datos, VAPID {pub,priv}): convierte sin perder nada", async () => {
    const dir = nuevaCarpeta();
    const c = new DatabaseSync(path.join(dir, "brote.db"));
    c.exec(PEDIDOS); insertarPedido(c, "BR-CCCCCC", "Recibido");
    c.exec(`CREATE TABLE IF NOT EXISTS Consejos(Dia INTEGER PRIMARY KEY, Etapa TEXT NOT NULL, Titulo TEXT NOT NULL, Texto TEXT NOT NULL, Riego TEXT NOT NULL, Actualizado TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS Suscripciones(IdSuscripcion INTEGER PRIMARY KEY AUTOINCREMENT, Endpoint TEXT UNIQUE NOT NULL, Datos TEXT NOT NULL, Siembra TEXT, UltimoAviso TEXT, Plataforma TEXT, Fecha TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS Configuracion(Clave TEXT PRIMARY KEY, Valor TEXT NOT NULL);`);
    for (let d = 0; d <= 14; d++) c.prepare("INSERT INTO Consejos VALUES (?,?,?,?,?,?)").run(d, "Etapa", d === 7 ? "Título editado por el admin" : "Título " + d, "Texto " + d, "Riego " + d, new Date().toISOString());
    const k = llaves();
    c.prepare("INSERT INTO Suscripciones (Endpoint,Datos,Siembra,UltimoAviso,Plataforma,Fecha) VALUES (?,?,?,?,?,?)")
      .run("https://web.push.apple.com/c1", JSON.stringify({ endpoint: "https://web.push.apple.com/c1", keys: k }), "2026-11-01", "2026-11-14", "iOS (app instalada)", new Date().toISOString());
    c.prepare("INSERT INTO Suscripciones (Endpoint,Datos,Fecha) VALUES (?,?,?)").run("https://roto.example/x", "no es json", new Date().toISOString());
    const vapidC = wp.generarVapid();
    c.prepare("INSERT INTO Configuracion VALUES ('vapid',?)").run(JSON.stringify({ pub: vapidC.publicKey, priv: vapidC.privateKey }));
    c.close();
    const { db, cerrar, avisos } = await abrirUnificada(dir);
    igual((await db.get("SELECT Titulo FROM Consejos WHERE Dia=7")).Titulo, "Título editado por el admin", "consejo editado conservado");
    const subs = await db.all("SELECT * FROM Suscripciones");
    igual(subs.length, 1, "se copia la válida y se descarta la que no tenía llaves");
    const s = subs[0];
    igual(s.P256dh, k.p256dh, "p256dh"); igual(s.Auth, k.auth, "auth"); igual(s.Siembra, "2026-11-01", "siembra");
    igual(s.ConsejoActivo, 1, "consejo activo"); igual(s.UltimoConsejo, "2026-11-14", "último consejo"); igual(s.TzMin, 360, "hora de México");
    igual(s.Plataforma, "iOS (app instalada)", "plataforma");
    igual(avisos.vapid.publicKey, vapidC.publicKey, "misma llave VAPID de C");
    afirma(!(await db.get("SELECT name FROM sqlite_master WHERE name='Suscripciones_c'")), "tabla temporal borrada");
    await cerrar();
  });

  await prueba("La migración es idempotente: arrancar dos veces no cambia nada", async () => {
    const dir = nuevaCarpeta();
    const uno = await abrirUnificada(dir);
    await uno.db.run("INSERT INTO Pedidos (Folio,Nombre,Correo,Direccion,Cantidad,Total,Pago,Fecha) VALUES ('BR-DDDDDD','X X X','x@x.mx','Dirección larga 1',1,349,'Transferencia','2026-01-01')");
    const llave = uno.avisos.vapid.publicKey;
    await uno.cerrar();
    const dos = await abrirUnificada(dir);
    igual(Number((await dos.db.get("SELECT COUNT(*) n FROM Pedidos")).n), 1, "pedidos");
    igual(Number((await dos.db.get("SELECT COUNT(*) n FROM Consejos")).n), 15, "consejos");
    igual(dos.avisos.vapid.publicKey, llave, "llave estable");
    await dos.cerrar();
  });

  if (process.env.BROTE_DB) {
    await prueba("Base real indicada en BROTE_DB (sobre una copia)", async () => {
      const dir = nuevaCarpeta();
      fs.copyFileSync(process.env.BROTE_DB, path.join(dir, "brote.db"));
      const antes = new DatabaseSync(path.join(dir, "brote.db"), { readOnly: true });
      const n = antes.prepare("SELECT COUNT(*) n FROM Pedidos").get().n;
      antes.close();
      const { db, cerrar } = await abrirUnificada(dir);
      igual(Number((await db.get("SELECT COUNT(*) n FROM Pedidos")).n), Number(n), "mismo número de pedidos");
      await cerrar();
    });
  }

  console.log(`\nResultado: ${ok} correctas, ${fallos} con error.`);
  process.exit(fallos ? 1 : 0);
})();
