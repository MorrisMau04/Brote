/* ==========================================================================
   Brote – Acceso a datos
   Adaptador asíncrono de C: la misma interfaz (run/get/all) sirve para
     · un archivo SQLite local con el módulo integrado node:sqlite (A, B, C), o
     · Turso (libSQL en la nube) si existe TURSO_DATABASE_URL (C).
   Todo el resto del servidor usa solo esta interfaz, nunca el motor directamente.
   ========================================================================== */
const fs = require("fs");
const path = require("path");

async function abrirBase({ dataDir, turso }) {
  if (turso) {
    let mod;
    try {
      mod = turso.url.startsWith("file:") ? require("@libsql/client") : require("@libsql/client/web");
    } catch {
      throw new Error("TURSO_DATABASE_URL está definida pero falta el paquete @libsql/client. Ejecuta: npm install @libsql/client");
    }
    const c = mod.createClient({ url: turso.url, authToken: turso.token });
    const filas = (r) => r.rows.map((f) => ({ ...f }));
    return {
      tipo: "turso",
      run: async (sql, args = []) => {
        const r = await c.execute({ sql, args });
        return { changes: Number(r.rowsAffected || 0), lastId: Number(r.lastInsertRowid || 0) };
      },
      get: async (sql, args = []) => filas(await c.execute({ sql, args }))[0],
      all: async (sql, args = []) => filas(await c.execute({ sql, args })),
      cerrar: async () => c.close(),
    };
  }

  const { DatabaseSync } = require("node:sqlite");
  fs.mkdirSync(dataDir, { recursive: true });
  const local = new DatabaseSync(path.join(dataDir, "brote.db"));
  local.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;");
  const copia = (f) => (f ? { ...f } : undefined);
  return {
    tipo: "local",
    run: async (sql, args = []) => {
      const r = local.prepare(sql).run(...args);
      return { changes: Number(r.changes), lastId: Number(r.lastInsertRowid) };
    },
    get: async (sql, args = []) => copia(local.prepare(sql).get(...args)),
    all: async (sql, args = []) => local.prepare(sql).all(...args).map(copia),
    cerrar: async () => local.close(),
  };
}

module.exports = { abrirBase };
