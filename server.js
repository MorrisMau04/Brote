/* Brote – punto de entrada. Uso: npm start (o iniciar.bat / iniciar.sh). */
try { process.loadEnvFile(); } catch {} // lee .env si existe (A)

const { leerConfig } = require("./src/config");
const { crearApp } = require("./src/app");

(async () => {
  let config;
  try {
    config = leerConfig();
  } catch (e) {
    console.error("\n[Brote] " + e.message + "\n");
    process.exit(1);
  }
  const { app, db } = await crearApp(config);
  app.listen(config.puerto, () => {
    console.log(`Brote corriendo en http://localhost:${config.puerto} (base ${db.tipo === "turso" ? "en Turso" : "local"})`);
    console.log(`Panel de administración: http://localhost:${config.puerto}/admin.html`);
    if (config.adminKeyGenerada) console.log(`Clave temporal de administrador (solo para esta ejecución): ${config.adminKey}\nDefine ADMIN_KEY en .env para fijar la tuya.`);
  });
})().catch((e) => {
  console.error("[Brote] No se pudo iniciar:", e.message);
  process.exit(1);
});
