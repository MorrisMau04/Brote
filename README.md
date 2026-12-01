# Brote – PWA para cultivar hierbas en casa

**Aplicación publicada:** https://brote-1.onrender.com

## Caso de estudio

Mucha gente quiere tener hierbas frescas en casa, pero no tiene jardín ni experiencia, y las primeras plantas suelen morir por olvidar el riego, regar de más o tener poca luz. **Brote** vende un kit de microhuerto (albahaca, cilantro y hierbabuena) y acompaña a la persona desde la siembra hasta la cosecha con una aplicación web progresiva que se instala, funciona sin conexión y envía avisos.

## Requisitos de la PWA y dónde se cumplen

| Requisito | Cómo lo cumple Brote | Archivos |
|---|---|---|
| **Vistas generadas del lado del cliente** | JavaScript construye en el navegador las tarjetas de Mi huerto, el diario de fotos, los resultados de Mi ventana y la tabla del panel de administración. | `public/js/huerto.js`, `diario.js`, `luz.js`, `admin.js` |
| **Vistas generadas del lado del servidor** | El servidor consulta la base y arma el HTML completo: el comprobante de pedido `/pedido/:folio?correo=…` y la guía de cultivo `/guia` (refleja al instante los consejos editados en el panel). | `src/rutas/vistas.js` |
| **Datos locales** | localStorage (plantas, riegos, tema), sessionStorage (sesión del panel) e IndexedDB (fotos del diario). | `public/js/comun.js`, `huerto.js`, `diario.js`, `admin.js` |
| **Datos remotos** | API REST con Express y base de datos en Turso (pedidos, consejos, suscripciones, notificaciones). | `src/rutas/`, `src/db.js` |
| **Datos offline** | Service worker con Cache API (precarga, varias estrategias, video con rangos) y cola de pedidos sin conexión que se envía sola al volver la red. | `public/sw.js`, `public/js/cache.js`, `pedidos.js` |
| **Notificaciones** | Web Push con llaves VAPID, sin librerías: recordatorio de riego, consejo del día, cambio de estado del pedido y avisos del administrador. | `src/webpush.js`, `src/push.js`, `public/js/push.js` |
| **Elementos físicos del dispositivo** | Cámara para las fotos del diario (`capture="environment"`), GPS en «Luz de mi ventana» (`navigator.geolocation`) y menú nativo de compartir (Web Share). | `public/js/diario.js`, `luz.js` |

## Origen del proyecto

Esta aplicación reúne en una sola tres proyectos anteriores del equipo:

| Origen | Aporte principal |
|---|---|
| **A** (`brote`) | Correo de confirmación de pedidos, límites de intentos, clave de administrador obligatoria, calendario de cultivo con anillo de avance e hitos, fechas futuras de siembra, diagnóstico con «Para evitarlo», diseño «pergamino» con esfera iridiscente. |
| **B** (`Brote_PWA-main`) | Mi huerto con varias plantas (riegos, cosechas, tareas de hoy), Luz de mi ventana, Web Push propio (VAPID + aes128gcm, protección SSRF), avisos de riego y de pedido, cola de pedidos sin conexión sin duplicados, video con rangos sin conexión, Laboratorio de caché, borrado de pedidos, HTTPS forzado, pruebas automáticas. |
| **C** (`brote-main`) | Diario de fotos (IndexedDB) con tarjeta para compartir, consejos de la guía editables en la base de datos, consejo diario por push, Turso, «Cómo crece» con ilustraciones, panel «Sin conexión», `offline.html`, aviso de actualización, instalación en iPhone, página de pruebas en el dispositivo, panel de administración con pestañas y sesión, modo demostración sin servidor. |

El informe completo de la fusión (auditoría, estrategia, decisiones y validación) está en [`docs/INFORME-FUSION.md`](docs/INFORME-FUSION.md).

## Requisitos

- **Node.js 22.13 o superior** (usa el módulo integrado `node:sqlite`).
- Un navegador moderno. Push en iPhone/iPad: iOS 16.4+ con la app instalada en la pantalla de inicio.
- Para push fuera de tu computadora: HTTPS (`localhost` cuenta como seguro).

## Ejecutar

```bash
npm install
npm start            # http://localhost:3000  ·  administración: /admin.html
```

También puedes hacer doble clic en `iniciar.bat` (Windows) o ejecutar `./iniciar.sh`. Si no defines `ADMIN_KEY`, en local se genera una clave temporal y se muestra en la consola. Abrir `public/index.html` directo (sin servidor) activa el modo demostración de la tienda.

Copia `.env.example` como `.env` para configurar la clave, el correo, Turso y las llaves VAPID.

## Variables de entorno

| Variable | Uso | Por omisión |
|---|---|---|
| `ADMIN_KEY` | Clave del panel (mín. 8 caracteres). **Obligatoria en producción.** | temporal al azar en local |
| `PORT`, `DATA_DIR` | Puerto y carpeta de la base local | `3000`, `./data` |
| `SMTP_USER`, `SMTP_PASS`, `ADMIN_EMAIL` (`SMTP_HOST`, `SMTP_PORT`) | Correo de confirmación (opcional) | desactivado |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Base en la nube (opcional) | SQLite local |
| `VAPID_SUBJECT`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Push | llaves generadas y guardadas en la base |
| `PUSH_SERVICIOS_EXTRA` | Dominios de push adicionales permitidos | — |
| `FORCE_HTTPS=1` | Redirige a HTTPS y activa HSTS (detrás de un proxy) | desactivado |
| `NODE_ENV=production` | Exige `ADMIN_KEY` fuerte | — |
| `PRECIO`, `TZ_MINUTOS`, `RATE_LIMIT=0` | Precio del kit, zona por omisión, desactivar límites (pruebas) | `349`, `360`, activos |

## Pruebas

```bash
npm run verificar               # 43 pruebas del servidor, vistas SSR, protocolo Web Push (vector RFC 8291) y archivos de la PWA
npm run verificar:migracion     # 4 pruebas: bases con los esquemas de A, B y C se actualizan sin perder datos
npm i --no-save puppeteer-core
npm run verificar:navegador     # 34 pruebas en Chromium real: instalación, Mi huerto, diario, pedidos sin conexión, push…
```

`BROTE_DB=/ruta/brote.db npm run verificar:migracion` prueba además una base real (trabaja sobre una copia). En el dispositivo, `/pruebas.html` revisa las capacidades de la PWA.

## Estructura

```
brote/
├── server.js                 Punto de entrada (lee .env, valida la configuración y arranca)
├── src/
│   ├── app.js                Composición: base, seguridad, estáticos, rutas y push
│   ├── config.js             Variables de entorno (A + B + C)
│   ├── db.js                 Adaptador async: node:sqlite local o Turso (C)
│   ├── migraciones.js        Esquema unificado y migración de bases A, B y C
│   ├── consejos.js           15 consejos de la guía (C)
│   ├── seguridad.js          HTTPS/HSTS (B), cabeceras y CSP, límites (A), clave de admin
│   ├── correo.js             Confirmación por correo (A)
│   ├── webpush.js            Protocolo Web Push sin dependencias (B)
│   ├── push.js               Suscripciones, riego (B), consejo diario (C), pedidos, difusión
│   └── rutas/                pedidos.js (tienda y consejos) · admin.js · vistas.js (vistas SSR)
├── public/
│   ├── index.html · admin.html · cache-lab.html · pruebas.html · offline.html
│   ├── manifest.webmanifest · sw.js
│   ├── css/                  estilos.css (3 temas) · admin.css · pruebas.css · cache-lab.css · vistas.css
│   ├── js/                   tema, comun, datos-huerto (compartido con el servidor), ui, pwa,
│   │                         pedidos, huerto, diario, luz, push, cache, cache-lab, admin, pruebas, vistas
│   ├── data/frases.json      Recurso del laboratorio de caché
│   ├── img/ (svg, galeria/, capturas/) · media/ (3 videos y carteles) · icons/
├── herramientas/             generar-recursos.py (C) · crear-iconos.js (A/B) · optimizar-medios.sh
├── test/                     verificar.js · migracion.js · navegador.js
└── docs/INFORME-FUSION.md
```

## Vistas generadas en el servidor

| Ruta | Descripción |
|---|---|
| `GET /pedido/:folio?correo=` | Comprobante del pedido con datos de envío, línea de avance y total. Sin correo muestra un formulario; con un correo que no coincide responde 404. Se abre desde «Ver comprobante» en «Consulta tu pedido». |
| `GET /guia` | Guía de cultivo con los 15 consejos de la tabla Consejos, agrupados por etapa. Enlazada en el pie de la página. |

## API

| Método y ruta | Descripción |
|---|---|
| `GET /api/config` | Precio vigente |
| `POST /api/pedidos` · `GET /api/pedidos/:folio?correo=` | Crear (con `idCliente` opcional) y consultar |
| `GET /api/consejos` | Consejos de la guía |
| `GET /api/push/clave` | Llave VAPID (`publicKey` y `clave`) |
| `POST /api/push/suscribir` · `DELETE /api/push/suscribir` · `POST /api/push/baja` | Alta y baja (formatos de B y C) |
| `POST /api/push/recordatorios` | Plantas, hora de riego, consejo diario y zona horaria |
| `POST /api/push/pedido` · `POST /api/push/prueba` | Vincular pedido · notificación de prueba |
| `GET/PUT/DELETE /api/admin/pedidos…` · `GET /api/admin/resumen` | Administración de pedidos (`x-admin-key`) |
| `PUT /api/admin/consejos/:paso` | Editar un consejo |
| `GET /api/admin/push` · `GET /api/admin/suscripciones` · `POST /api/admin/push/difundir` (`/api/admin/push`) | Estadísticas, suscripciones y aviso a todos |

## Actualizar la base de datos de un proyecto anterior

Copia el `brote.db` de A, B o C (y, de B, también `vapid.json`) en `DATA_DIR` y arranca: `src/migraciones.js` agrega columnas, convierte las suscripciones de C y copia las llaves VAPID a la base. Los datos del navegador (plantas de A, pedidos y cola de B y C, fecha del diario de C) se migran solos la primera vez que se abre la página.

## Desplegar

La versión publicada usa **Render** (Web Service, `npm install` / `npm start`) con la base en **Turso**. En general: publica en un servicio con HTTPS (Render, Railway, Fly.io, VPS…), define `ADMIN_KEY`, `VAPID_SUBJECT`, `FORCE_HTTPS=1` y `NODE_ENV=production`, y usa un disco persistente para `DATA_DIR` **o** Turso (`TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN`; el paquete `@libsql/client` se instala como dependencia opcional). Al cambiar archivos de `public/`, sube `VERSION` en `public/sw.js` para que los usuarios reciban la versión nueva.
