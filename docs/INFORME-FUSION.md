# Brote: informe de fusión de las tres aplicaciones

**Proyectos analizados**

- **A** = `brote.zip` (carpeta `brote/`)
- **B** = `Brote_PWA-main.zip`
- **C** = `brote-main.zip`

**Resultado:** una sola aplicación, `brote-unificado/` (Node.js 22.13+, Express 5, PWA). La validan 77 pruebas automáticas, todas correctas: 40 del servidor, 4 de migración y 33 en Chromium real.

> **Aviso de seguridad urgente (proyecto A).** El ZIP de A trae un archivo `.env` con credenciales reales: la clave del administrador y la contraseña de aplicación de Gmail de una cuenta institucional. También trae `data/brote.db`, con un pedido real (datos personales).
>
> - **Revoca esa contraseña de aplicación en la cuenta de Google y cambia la clave del administrador.**
> - Ninguno de esos dos archivos pasó a la app unificada. En su lugar se entrega `.env.example`, y el `.gitignore` excluye `.env`, `/data/` y `*.db`.

---

## FASE 1: Auditoría

### 1.1 Resumen de cada aplicación

**A · `brote`: tienda con calendario de cultivo y correo** (unas 1,000 líneas propias)

- **Servidor:** Express 5 con `express-rate-limit` y `nodemailer`, y SQLite con `node:sqlite`.
  - Lee el `.env` con `process.loadEnvFile()`.
  - Exige una `ADMIN_KEY` fuerte; si no la hay, el servidor no arranca.
  - Limita los intentos en pedidos, consultas y administración.
  - Envía correos de confirmación al cliente y al administrador.
  - Usa `trust proxy` y limita el JSON a 10 kb.
- **Interfaz:** diseño «OFF+BRAND.».
  - Fondo pergamino, tipografía Inter en mayúsculas y una esfera iridiscente con anillos.
  - Tarjetas con papel milimetrado y botones como enlaces «→».
  - Indicador «Scroll».
- **Mi huerto:**
  - Una sola fecha de siembra, que puede ser pasada o futura.
  - Pestañas por hierba, anillo SVG de avance, etapa del día y lista de hitos con fechas.
  - Nota de humedad y archivo `.ics` con hitos y riego cada 2 días con alarma.
  - Diagnóstico de 8 síntomas (causa, qué hacer, «para evitarlo») y la tarjeta «La prueba del dedo».
- **Galería:** 6 fotos propias; si falta alguna, muestra un emoji.
- **Video:** 4K de 28 MB.
- **Service worker:** mínimo, siempre «red primero».
- **Administración:** lista de pedidos y cambio de estado.

**B · `Brote_PWA-main`: compañero de cultivo con push propio y pruebas** (unas 4,000 líneas)

- **Servidor:** Express 5 y `node:sqlite`.
  - Implementación propia de Web Push sin dependencias: firma VAPID ES256 y cifrado aes128gcm, comprobado con el vector del RFC 8291.
  - Lista de servicios de push permitidos, como protección contra SSRF.
  - `FORCE_HTTPS` con HSTS.
  - Pedidos idempotentes con `IdCliente`.
  - Borrado de pedidos, uno a uno o por estado.
- **Push:**
  - Riego a la hora que elige la persona, en su zona horaria; deja de insistir tras 6 días de atraso.
  - Aviso cuando cambia el estado de un pedido.
  - Difusión del administrador, con estadísticas y una bitácora de notificaciones.
  - Renovación de la suscripción (`pushsubscriptionchange`).
- **Mi huerto multi-planta:**
  - Apodo, registro de riegos, cosechas y descanso entre cortes.
  - Resumen «Hoy te toca» y barra de progreso.
  - Diagnóstico de 9 síntomas con una pista basada en el registro de riego.
  - `.ics` por planta.
- **Luz de mi ventana:** cálculo solar sin Internet, 8 ciudades o GPS, obstáculos, barras por orientación y gráfica anual.
- **Sin conexión:**
  - Cola de pedidos y último estado conocido del pedido.
  - Barra de aviso.
  - Service worker con medios precargados, video servido por rangos desde la caché, imágenes «caché primero» y 5 estrategias de laboratorio.
- **Laboratorio de caché:** página aparte que usa los 12 métodos de la API Cache.
- **Pruebas:** `verificar.js` (27 pruebas) y `navegador.js` (Puppeteer).

**C · `brote-main`: rediseño con diario de fotos, consejos en base de datos y Turso** (unas 2,400 líneas)

- **Servidor:** Express 5, `web-push` y `@libsql/client`.
  - Adaptador asíncrono que funciona con SQLite local o con Turso.
  - Tabla `Consejos` con 15 registros, editable por el administrador.
  - Push diario con el consejo del día (9:00, hora de México).
  - Llaves VAPID guardadas en la tabla `Configuracion`.
  - Bloqueo de IP tras 5 claves incorrectas.
- **Interfaz:**
  - Tipografías Fraunces y Figtree, ilustraciones SVG generadas con Python y menú fijo.
  - «Cómo crece en 14 días»: control deslizante con 4 etapas.
  - Video resumen de 15 s.
- **Diario:**
  - Fotos en IndexedDB, desde la cámara o la galería, reducidas a 1280 px.
  - Nota, día, etapa y consejo de cada foto.
  - Tarjeta para compartir hecha con canvas y la Web Share API (o descarga).
- **PWA:**
  - Service worker con 3 cachés y `offline.html`.
  - Versión visible y aviso de actualización.
  - Instrucciones de instalación en iPhone y manifest con atajos y capturas.
  - Panel «Sin conexión» dentro de la página y `pruebas.html` (14 comprobaciones en el dispositivo).
- **Pedidos:**
  - Cola sin conexión con lista visible y notificación local.
  - «Tus pedidos en este dispositivo».
  - Modo demostración al abrir el archivo sin servidor (`file://`).
- **Administración:** pestañas, contadores, editor de consejos, tabla de suscripciones y sesión con cierre.

### 1.2 Tabla comparativa de funcionalidades

✅ = la tiene · ◐ = parcial · — = no la tiene

| Funcionalidad | A | B | C | Unificada |
|---|:-:|:-:|:-:|---|
| Portada, proyecto y el kit | ✅ | ✅ | ✅ | ✅ (textos de A, B y C) |
| «Cómo funciona» en 3 pasos | — | ✅ | — | ✅ |
| «Cómo crece» con control y etapas | — | — | ✅ | ✅ con días por hierba |
| Video | ✅ 4K | ✅ 1080p | ✅ 15 s | ✅ los 3 clips, con selector |
| Galería | ✅ 6 fotos + emoji | ✅ 6 con pie de foto | — | ✅ 12 fotos, pie y respaldo |
| Pedido con total calculado en el servidor | ✅ | ✅ | ✅ | ✅ |
| Correo de confirmación | ✅ | — | — | ✅ opcional |
| Cola de pedidos sin conexión | — | ✅ | ✅ | ✅ |
| Pedidos sin duplicados (`IdCliente`) | — | ✅ | — | ✅ |
| Seguimiento y último estado sin conexión | ◐ | ✅ | ✅ | ✅ (caché del SW + respaldo local) |
| «Tus pedidos en este dispositivo» | — | ◐ autollenado | ✅ botones | ✅ ambos |
| Modo demostración sin servidor | — | — | ✅ | ✅ |
| Mi huerto: varias plantas, riego y cosecha | — | ✅ | — | ✅ |
| Fecha futura («Por sembrar») | ✅ | — | — | ✅ |
| Anillo de avance e hitos con fechas | ✅ | — | — | ✅ |
| Calendario `.ics` | ✅ hitos | ✅ riegos | — | ✅ ambos |
| Diagnóstico | ✅ 8 + prevención | ✅ 9 + pista de riego | — | ✅ 9 + pista + prevención |
| Prueba del dedo | ✅ | ◐ leyenda | — | ✅ |
| Luz de mi ventana | — | ✅ | — | ✅ |
| Diario de fotos y tarjeta para compartir | — | — | ✅ | ✅ asociado a plantas |
| Consejos de la guía en la base, editables | — | — | ✅ | ✅ escalados por hierba |
| Push de riego, de pedido y de difusión | — | ✅ | ◐ difusión | ✅ |
| Push con el consejo del día | — | — | ✅ | ✅ con hora y zona propias |
| Instalación (Chrome y iPhone) | ◐ | ◐ | ✅ | ✅ |
| Versión y aviso de actualización | — | — | ✅ | ✅ |
| `offline.html` | — | — | ✅ | ✅ |
| Video sin conexión con rangos | — | ✅ | — | ✅ |
| Laboratorio de caché (página) | — | ✅ | — | ✅ (recurso faltante restaurado) |
| Panel «Sin conexión» en la página | — | — | ✅ | ✅ |
| Pruebas en el dispositivo (`pruebas.html`) | — | — | ✅ | ✅ (+5 comprobaciones) |
| Pruebas automáticas | — | ✅ | — | ✅ ampliadas a 77 |
| Admin: cambiar estado de pedidos | ✅ | ✅ | ✅ | ✅ |
| Admin: borrar pedidos | — | ✅ | — | ✅ |
| Admin: pestañas, tablero y sesión | — | — | ✅ | ✅ |
| Admin: estadísticas push y bitácora | — | ✅ | — | ✅ |
| Admin: tabla de suscripciones | — | — | ✅ | ✅ (sin exponer llaves) |
| Límite de intentos | ✅ | — | ◐ solo admin | ✅ |
| Clave de admin obligatoria y fuerte | ✅ | — | — | ✅ en producción |
| HTTPS forzado y HSTS | — | ✅ | — | ✅ |
| Turso (base en la nube) | — | — | ✅ | ✅ |
| Temas visuales | A | B | C | ✅ los tres, a elegir |

### 1.3 Tabla comparativa de tecnologías

| Aspecto | A | B | C | Unificada |
|---|---|---|---|---|
| Node | ≥22.13 | ≥22.13 | ≥20 (con `node:sqlite` necesita 22.13) | **≥22.13** |
| Framework | Express 5 | Express 5 | Express 5 | Express 5 |
| Base de datos | `node:sqlite` síncrono | `node:sqlite` síncrono | adaptador asíncrono: `node:sqlite` o Turso | **adaptador asíncrono de C** |
| Web Push | — | propio (`crypto`) | paquete `web-push` | **propio de B** |
| Llaves VAPID | — | `data/vapid.json` | tabla `Configuracion` | **tabla (migra el archivo de B)** |
| Correo | `nodemailer` | — | — | `nodemailer` |
| Límite de intentos | `express-rate-limit` | — | `Map` en memoria (admin) | `express-rate-limit` |
| Frontend | HTML, CSS y JS sin compilar | igual | igual | igual, en 13 módulos con un espacio de nombres común |
| Rutas | absolutas `/…` | absolutas | relativas | **relativas** (permiten `file://` y subcarpetas) |
| Almacenamiento local | `localStorage` | `localStorage` | `localStorage` + IndexedDB | ambos |
| Service worker | 1 caché, red primero | 2 cachés y 5 estrategias de laboratorio | 3 cachés por tipo | 5 cachés + 2 de la persona |
| Tipografías | Inter | sistema | Fraunces y Figtree | las tres, según el tema |
| Pruebas | — | Node + Puppeteer | página en el dispositivo | las tres, ampliadas |
| Herramientas | `crear-iconos.js` | `crear-iconos.js` | `generar-recursos.py` | las tres |
| Medios | 18 MB de fotos y 28 MB de video | 7.7 MB y 6.4 MB | SVG y 196 KB | **unos 5 MB en total** |

### 1.4 Características innovadoras detectadas

- **A**
  - Calendario de cultivo con anillo de avance, hitos con fechas y siembra futura.
  - `.ics` con hitos y riego recurrente con alarma.
  - Diagnóstico con prevención.
  - Correo transaccional.
  - Identidad visual pergamino con esfera iridiscente.
- **B**
  - Huerto multi-planta con tareas diarias.
  - Pista de diagnóstico basada en el registro real de riego.
  - Luz de mi ventana, un cálculo astronómico sin conexión.
  - Web Push implementado desde el RFC, sin dependencias y con protección SSRF.
  - Riego por push en la zona horaria de cada persona.
  - Avisos de cambio de pedido.
  - Cola sin conexión idempotente.
  - Video sin conexión con rangos.
  - Laboratorio didáctico de la API Cache.
  - Suite de pruebas con el vector del RFC.
- **C**
  - Diario de fotos en IndexedDB con tarjeta para compartir (canvas y Web Share).
  - Consejos guardados en la base y editables por el administrador, enviados por push cada mañana.
  - Soporte de Turso.
  - Control deslizante «Cómo crece».
  - Aviso de actualización con versión visible.
  - Instalación guiada en iPhone.
  - Página de pruebas en el dispositivo.
  - Modo demostración sin servidor.
  - Manifest con atajos y capturas.

### 1.5 Riesgos de integración detectados

1. **Datos contradictorios del cultivo.** A dice cosecha a 35/35/60 días; B dice 45/40/65; C promete la «primera cosecha en 14 días» con consejos por día. Unirlos sin decidir haría que la app diera consejos contradictorios en la misma pantalla.
2. **Modelos de huerto incompatibles.** A y C usan una sola fecha de siembra; B usa una lista de plantas.
3. **Dos tablas `Suscripciones` incompatibles.** B usa columnas; C guarda la suscripción como JSON en `Datos`. Una base existente de C haría fallar al código de B.
4. **Dos implementaciones de Web Push** con formatos de petición distintos (`subscription` y `publicKey` en B; `suscripcion` y `clave` en C).
5. **Llaves VAPID.** B las guarda en un archivo, que se pierde en hostings sin disco como Render. Si cambian, se invalidan todas las suscripciones.
6. **Seguridad dispareja.**
   - C acepta cualquier endpoint `https://`, lo que permite SSRF.
   - B y C usan la clave `brote1234` por omisión.
   - B no limita intentos.
   - A tiene credenciales en el ZIP.
7. **Identificadores repetidos.** `#sin-conexion` es la barra de aviso en B y una sección completa en C.
8. **Service worker.** Solo puede haber uno.
   - Estrategias opuestas: B usa red primero para la app; C usa caché primero con versiones.
   - C no atiende las peticiones con rango, así que su video no funciona sin conexión.
   - El `activate` de C borra la caché `brote-extras` que llena la persona.
9. **Claves de `localStorage` distintas** para los mismos datos (`brote.misPedidos` y `brote-mis-pedidos`; dos formatos de cola).
10. **Tres sistemas de diseño** con clases y variables distintas.
11. **Scripts en línea** (admin de A y C, botón del aviso de C), que impiden una política de contenido (CSP) estricta.
12. **Recurso perdido en B.** El `.gitignore` con `data/` también excluyó `public/data/frases.json`, así que el laboratorio de caché fallaba.
13. **Peso de los medios.** Unos 60 MB entre fotos y videos hacen inviable la precarga sin conexión.
14. **Zona horaria fija en C** (UTC−6) para los avisos.

---

## FUNCIONALIDADES Y CARACTERÍSTICAS QUE NO DEBEN PERDERSE

Inventario completo de las tres aplicaciones. Entre corchetes va el origen y después dónde vive cada una en la app unificada.

**Tienda y contenido**

1. [A, B, C] Portada con llamada a comprar y botón «Instalar app» → `index.html#inicio`, `js/pwa.js`
2. [A, B, C] Sección Proyecto y misión; [C] valores (compacto, sostenible, para principiantes) → `#proyecto`
3. [A, B, C] El kit (maceta, semillas, sustrato, guía) con el precio que envía el servidor → `#kit`, `GET /api/config`
4. [B] «Cómo funciona» en 3 pasos → `#como-funciona`
5. [C] «Cómo crece» con control deslizante e ilustraciones de 4 etapas → `#crecimiento`, `js/ui.js`
6. [A] Video 4K de germinación; [B] video de plántulas; [C] video resumen con cartel → `#video`, los 3 clips con selector
7. [A] 6 fotos de galería con respaldo de emoji; [B] 6 fotos con pie y texto alternativo → `#galeria`, 12 fotos
8. [A, B, C] Redes sociales y derechos; [B] nota de proyecto académico; [C] pie en columnas → pie de página
9. [B, C] Enlace para saltar al contenido, foco visible y menú móvil con `aria-expanded`; [C] cierre con Escape
10. [A] Indicador «Scroll» que se oculta al desplazarse → `#scroll`

**Pedidos**

11. [A, B, C] Formulario con validación y total calculado en el servidor (349 × cantidad) → `POST /api/pedidos`
12. [A, B, C] Folio `BR-XXXXXX` y consulta por folio y correo → `GET /api/pedidos/:folio`
13. [A] Correo de confirmación al cliente (folio, total, instrucciones de pago) y al administrador → `src/correo.js`
14. [B, C] Cola de pedidos sin conexión que se envía al volver Internet → `js/pedidos.js`
15. [C] Envío de la cola al regresar a la app y al abrirla → `visibilitychange`
16. [B] `IdCliente`: el reintento no duplica el pedido (índice único) → `src/rutas/pedidos.js`
17. [C] Lista visible de pedidos pendientes con fecha → `#pendientes`
18. [C] Notificación local cuando se envía un pedido de la cola
19. [B] Recordar los pedidos y autollenar el seguimiento; [C] botones «Tus pedidos en este dispositivo» → `#mis-pedidos`
20. [B] Último estado conocido sin conexión; [C] respuesta de la caché marcada «sin conexión» → `js/pedidos.js`, `sw.js`
21. [B] Botón «Avisarme cuando cambie mi pedido» → evento `brote:pedido`, `POST /api/push/pedido`
22. [C] Modo demostración al abrir `index.html` sin servidor
23. [B] Barra de aviso sin conexión → `#aviso-red`; ahora también detecta «conectado sin Internet»

**Mi huerto**

24. [B] Varias plantas con hierba, fecha y apodo → `js/huerto.js`, `localStorage brote.huerto`
25. [A, C] Una fecha para todo el kit → botón «🪴 Sembré mi kit completo», que crea las 3 plantas
26. [A] Fecha de siembra futura (hasta 2 meses) o pasada (hasta 4 meses), con etapa «Por sembrar»
27. [B] «Ya regué», «Deshacer riego», «Ya coseché», «Quitar» y registro de los últimos 14 riegos
28. [B] Resumen «Hoy te toca» (regar, cosechar; ahora también sembrar)
29. [B] Etapas y consejo por etapa; [A] etapas «Semilla» y «Brotando» y título «qué hacer hoy»
30. [B] Barra de progreso hacia la cosecha; [A] anillo SVG de avance → «📆 Calendario» en cada tarjeta
31. [A] Lista de hitos con fechas: siembra, brotes, giro de maceta, primera cosecha (+ segundo corte de B)
32. [B] Descanso entre cortes y conteo de cosechas
33. [A] Nota de humedad y rocío diario durante la germinación
34. [A + B] Calendario `.ics`: riegos recurrentes por planta (B) + hitos de siembra, brotes y cosecha con alarma (A); líneas plegadas según el RFC 5545
35. [B] Orden de las tarjetas: primero lo que necesita atención
36. [B] Refresco al volver a la app de un día a otro
37. [A] Tarjeta «La prueba del dedo»

**Diagnóstico**

38. [A + B] Catálogo de 9 síntomas con causas, qué hacer y «Para evitarlo» → `js/datos-huerto.js`
39. [B] Pista basada en el registro de riego (exceso o falta de agua)
40. [B] Pista de germinación según los días de la planta y la hierba
41. [B] Botón «🩺 Se ve mal» que abre el diagnóstico con la planta elegida

**Diario (C)**

42. Fotos guardadas en IndexedDB `brote-diario`, desde cámara o galería
43. Reducción a 1280 px en JPEG
44. Fecha y nota por foto, borrar foto
45. Día, etapa y días restantes para la cosecha, con barra de avance
46. Consejo de la guía en el diario
47. Tarjeta 1080×1350 con hasta 4 fotos, días y #MiHuertoBrote, compartida con Web Share o descargada
48. Compartir una sola foto o todo el progreso
49. *(Integración nueva)* Cada foto puede asociarse a una planta y los días se cuentan desde su siembra

**Consejos de la guía (C)**

50. Tabla `Consejos` con 15 registros (pasos 0 a 14) cargados al primer arranque
51. `GET /api/consejos` con «red primero» en el service worker; los cambios se ven al volver a abrir la app
52. Editor de consejos en la administración
53. *(Integración)* Paso de la guía escalado a la hierba de cada planta (`pasoGuia`), visible en cada tarjeta

**Luz de mi ventana (B)**

54. Cálculo solar sin Internet: 8 ciudades, GPS opcional, 8 orientaciones y 3 niveles de obstáculo
55. Horas de sol de hoy, hora de entrada y salida y mejor ventana de la casa
56. Evaluación por hierba (umbrales ahora en el catálogo compartido)
57. Barras por orientación y gráfica de los 12 meses con el peor mes
58. Recuerda la ciudad, la orientación y el obstáculo

**Notificaciones push**

59. [B] Protocolo propio: VAPID ES256 + aes128gcm, comprobado con el RFC 8291
60. [B] Lista de servicios permitidos contra SSRF; ahora ampliable con `PUSH_SERVICIOS_EXTRA`
61. [B] Riego a la hora elegida, en la zona horaria de la persona, una vez al día, sin insistir tras 6 días
62. [C] Consejo del día; ahora con hora configurable (9:00 por omisión) y zona horaria propia
63. [B] Aviso de cambio de estado del pedido
64. [B, C] Difusión del administrador (con sección de destino, de B)
65. [B, C] Notificación de prueba (consejo de hoy si hay planta, si no bienvenida)
66. [B] Eliminación automática de suscripciones caducadas (404/410)
67. [B] Renovación de la suscripción conservando las preferencias
68. [B] Bitácora `Notificaciones` y estadísticas
69. [C] Plataforma del dispositivo y guía de instalación en iPhone
70. [B, C] El permiso se pide solo al tocar un botón; límite de espera de 12 s
71. [C] Desactivar avisos; [B] preferencias guardadas
72. [B, C] Clic en la notificación: enfoca o abre la app en la sección indicada

**PWA y sin conexión**

73. [A, B, C] Manifest; [C] `id`, categorías, atajos, capturas y `maskable` separado; atajo «Diario» agregado
74. [C] Metadatos de iOS y ícono de 180 px
75. [C] Instrucciones de instalación en iPhone, `appinstalled` y versión visible
76. [C] Aviso «Brote se actualizó» y comprobación de actualización al volver a la app
77. [C] Caché de la app con precarga y «caché primero»; caché dinámica limitada a 40 entradas
78. [C] Caché de API: «stale-while-revalidate» para el precio y «red primero» para consejos y pedidos
79. [B] Precarga de fotos y videos «en lo posible»
80. [B] Video servido desde la caché con soporte de rangos
81. [C] `offline.html` para páginas no guardadas
82. [B] Laboratorio de caché: 5 estrategias, bitácora con origen y tiempo, explorador, 12 métodos, notas, almacenamiento usado
83. [C] Panel «Sin conexión»: lista con tamaños, `addAll`, `add`, `put`, buscar, vaciar y borrar
84. [B, C] Cachés de la persona (`brote-notas`, `brote-extras`) que se conservan entre versiones
85. [C] `pruebas.html`: 14 comprobaciones en el dispositivo + 3 pruebas de funcionamiento (+5 nuevas)

**Administración**

86. [A, B, C] Acceso con clave en `x-admin-key`, comparada en tiempo constante
87. [C] Sesión en `sessionStorage`, «Sesión recuperada» y «Cerrar sesión»
88. [C] Tablero con contadores y pestañas
89. [A, B, C] Tabla de pedidos con cambio de estado (+ fecha y aviso push)
90. [B] Borrar un pedido y borrar todos los cancelados o entregados
91. [C] Tabla de suscripciones (plataforma, siembra, último aviso)
92. [B] Estadísticas push y últimas 10 notificaciones
93. [B, C] Formulario de difusión
94. [B] `noindex` en la administración

**Seguridad y operación**

95. [A] Carga del `.env`; clave obligatoria y fuerte (ahora en producción, con clave temporal en local)
96. [A] Límites de intentos en pedidos (8 cada 15 min) y consultas (30); [A + C] administración (5 fallos → espera de 10 min)
97. [A, C] `trust proxy`; [A] límite al tamaño del JSON
98. [B] `FORCE_HTTPS` con HSTS
99. [C] Turso o SQLite local
100. [C] Manejador de errores 4xx/5xx con registro
101. [C] `iniciar.bat` e `iniciar.sh`; [C] guía de despliegue en Render y Turso
102. [A] `crear-iconos.js` (esfera); [B] `crear-iconos.js` (círculos); [C] `generar-recursos.py` (SVG, íconos, video)
103. [B] `verificar.js` y `navegador.js`
104. [A, B, C] Escape de HTML en la administración; [C] notas del diario insertadas como texto

**Diseño**

105. [A] Tema pergamino: Inter en mayúsculas, esfera iridiscente con anillos, papel milimetrado, botones «→», precio gigante
106. [B] Tema clásico: verde #173d2a y naranja #f2a541, tarjetas con sombra, encabezado oscuro
107. [C] Tema huerto: Fraunces y Figtree, ventana en arco, encabezado fijo con desenfoque, botones píldora

---

## FASE 2: Estrategia de fusión

### 2.1 Arquitectura propuesta

Monolito modular en Node.js. Es la misma forma que tenían los tres proyectos y no exige un paso de compilación. La única regla de dependencia es que las capas solo llaman hacia abajo.

```
Navegador (PWA)
 ├─ index.html + módulos JS (window.Brote, window.BroteDatos, window.BroteHuerto)
 │    tema · comun · datos-huerto* · ui · pwa · pedidos · huerto · diario · luz · push · cache
 ├─ admin.html · cache-lab.html · pruebas.html · offline.html
 └─ sw.js  (estatico · medios · dinamico · api · lab + cachés de la persona; push)
        │ fetch /api/*
Servidor Express (server.js → src/app.js)
 ├─ seguridad.js     HTTPS/HSTS · CSP · límites · clave admin
 ├─ rutas/pedidos.js tienda, seguimiento, consejos  ── correo.js (nodemailer)
 ├─ push.js          suscripciones · riego · consejo · pedidos · difusión ── webpush.js (crypto)
 ├─ rutas/admin.js   pedidos · consejos · resumen
 └─ db.js            adaptador async ── node:sqlite (local) | libSQL/Turso
        └─ migraciones.js  (esquema unificado + bases de A, B y C)
* datos-huerto.js se usa en el navegador y en el servidor (UMD): una sola fuente para hierbas, síntomas y pasos de la guía.
```

### 2.2 Componentes que se conservan tal cual (o casi)

| Componente | Origen | Por qué |
|---|---|---|
| Protocolo Web Push (`webpush.js`) | B | Sin dependencias, probado con el RFC y con protección SSRF |
| Luz de mi ventana | B | Única en su tipo; solo cambia que los umbrales vienen del catálogo |
| Laboratorio de caché | B | Herramienta didáctica completa; solo rutas relativas y caché `brote-notas` |
| Diario y tarjeta para compartir | C | Única en su tipo; se le agrega la asociación a plantas |
| Adaptador de base de datos | C | Permite Turso sin cambiar el resto del código |
| Consejos (contenido, tabla y editor) | C | Contenido editable por el negocio |
| `offline.html`, aviso de actualización, `pruebas.html`, manifest | C | Completos y sin equivalente |
| Correo de confirmación | A | Único en su tipo |
| Ilustraciones, íconos y generador | C | Coherentes con el tema por omisión |

### 2.3 Componentes que se fusionan

| Fusión | Cómo |
|---|---|
| Mi huerto (A + B + C) | Modelo multi-planta de B. Se agregan la fecha futura, el anillo, los hitos y la etapa «Brotando» de A, el botón «kit completo» (modelo de A y C) y el consejo de C en cada tarjeta. |
| Diagnóstico (A + B) | Estructura de B (causas, acciones, pista de riego) + campo `evitar` de A en los 9 síntomas. |
| `.ics` (A + B) | Fases de riego por planta de B + eventos de hitos con alarma de A. |
| Push (B + C) | Servidor de B. Se agregan el consejo diario de C, las llaves en la base (C), la plataforma (C) y la compatibilidad con ambos formatos de petición. |
| `Suscripciones` (B + C) | Esquema de B + `ConsejoActivo`, `ConsejoHora`, `Siembra`, `UltimoConsejo` y `Plataforma`. |
| Service worker (B + C) | Cachés por tipo y `offline.html` de C + medios, rangos y laboratorio de B + push de ambos. |
| Pedidos del navegador (B + C) | Interfaz de C + `IdCliente` y último estado de B + modo demostración de C + migración de claves. |
| Panel de push (B + C) | Casillas y horas para riego y consejo, botón de prueba, desactivar y aviso para iPhone. |
| Administración (A + B + C) | Pestañas y sesión de C + borrados y estadísticas de B + aviso push al cambiar estado. |
| Seguridad (A + B + C) | Límites de A con los parámetros de C, HTTPS de B y CSP nueva. |
| Diseño (A + B + C) | Una hoja de estilos con variables y tres temas elegibles. |
| Pruebas (B + C) | Las de Node y Puppeteer de B ampliadas + `pruebas.html` de C ampliada + prueba de migración nueva. |

### 2.4 Componentes que se reemplazan

| Se reemplaza | Por | Justificación |
|---|---|---|
| Paquete `web-push` (C) | `webpush.js` (B) | Misma función con una dependencia menos y validación SSRF. Ambos producen llaves en el mismo formato, así que se migran sin invalidar suscripciones. |
| `data/vapid.json` (B) | Tabla `Configuracion` (C) | En hostings sin disco persistente el archivo se pierde. La migración copia el archivo a la base. |
| Service worker de A | Service worker unificado | A solo tenía «red primero» y una caché. |
| Clave `brote1234` por omisión (B, C) | Clave obligatoria en producción; temporal al azar en local | Conserva la comodidad de C sin dejar una clave pública. |
| Bloqueo con `Map` (C) | `express-rate-limit` con 5 intentos en 10 min | Biblioteca probada, con cabeceras estándar y los mismos parámetros que C. |
| Scripts y estilos en línea (A, C) | `admin.js`, `admin.css`, `pruebas.css` y manejador del aviso en `pwa.js` | Permiten la política de contenido `script-src 'self'`. |
| Tablas de hierbas duplicadas (A, B, `luz.js`) | `datos-huerto.js` compartido | Una sola fuente, también para el servidor (consejo por hierba). |
| `localStorage` sin protección (C) | `Brote.local` con `try/catch` (A, B) | La página no se rompe si el navegador bloquea el almacenamiento. |
| Rutas absolutas (A, B) | Rutas relativas (C) | Permiten el modo demostración y publicar en una subcarpeta. |
| Medios originales (unos 60 MB) | Versiones optimizadas (unos 5 MB) | Hacen viable la precarga sin conexión sin perder ninguna foto ni video. |

### 2.5 Conflictos y decisiones (justificación técnica)

| # | Conflicto | Decisión | Justificación |
|---|---|---|---|
| 1 | Días hasta la cosecha: A 35/35/60 · B 45/40/65 · C 14 | Valores de B. Rango de germinación de la hierbabuena de A (10–21). Los 15 consejos de C se conservan y su paso se calcula con `round(14 × días / cosecha)`. | B es el modelo más completo (descanso entre cortes, riego) y su rango coincide con A. Escalar el paso mantiene todo el contenido de C sin que contradiga la etapa de la planta. Para quien venga de C sin plantas, el comportamiento original (un paso por día) se conserva. |
| 2 | Texto «primera cosecha en dos semanas» (C) | Portada con «pocas semanas»; «Cómo crece» muestra los días de cada hierba | Prometer 14 días contradiría los tiempos reales de toda la app. **Decisión de producto pendiente** (ver 4.4). |
| 3 | Una fecha (A, C) contra lista de plantas (B) | Lista de plantas + botón «kit completo» + migración automática de las fechas de A y C | La lista contiene el caso de una sola fecha; nadie pierde datos. |
| 4 | Fin del rocío diario: A al máximo del rango · B al día típico | A (hasta el máximo del rango) | Las semillas tardías necesitan humedad; ambos textos piden mantener húmedo hasta que broten. |
| 5 | Umbral plántula/crecimiento: A 0.6 · B 0.4 | 0.4 (B), también para el hito «gira la maceta» | Mantiene la coherencia con las etapas de B, que dependen de él en todo el huerto. |
| 6 | Dos tablas `Suscripciones` | Esquema unificado; C se reconstruye leyendo el JSON de `Datos`; a B se le agregan columnas | Sin pérdida (probado). Las filas de C sin llaves válidas se descartan porque no podrían recibir push. |
| 7 | Avisos diarios: riego (B, hora propia) y consejo (C, 9:00 de México) | Los dos, cada uno con su casilla, su hora y la zona horaria del dispositivo | Son funciones distintas y la zona fija de C fallaría fuera del centro de México. |
| 8 | Formatos de API distintos (B y C) | El servidor acepta ambos y responde ambos | Compatibilidad con clientes en caché y con el `pushsubscriptionchange` de versiones anteriores. |
| 9 | `#sin-conexion` repetido | Barra de aviso → `#aviso-red`; la sección conserva el nombre | Un `id` repetido rompe `querySelector` y los anclas. |
| 10 | Estrategia del service worker | Caché primero con versiones (C) + aviso de actualización; navegación red primero → `offline.html` | Es más rápido y consistente; el aviso de C informa de la versión nueva. |
| 11 | El video sin conexión (C lo ignoraba) | Rangos desde la caché (B) | Sin rangos, el video no se reproduce sin conexión. |
| 12 | `activate` de C borra `brote-extras` | Lista `CONSERVAR` (`brote-extras`, `brote-notas`) | Son datos de la persona, no de una versión. |
| 13 | Panel de caché (C) contra laboratorio (B) | Los dos, enlazados | Uno es para el usuario y el otro es didáctico; no se pisan. |
| 14 | Tres identidades visuales | Tres temas con variables CSS, elegibles en el pie, guardados en el dispositivo; huerto (C) por omisión | Conserva el trabajo de diseño de los tres sin duplicar el HTML. C es el más completo y accesible. |
| 15 | Tres íconos | Los de C son los oficiales; los de A y B se generan como alternativos | El manifest admite un solo juego. |
| 16 | Política de la clave de administrador | Producción: obligatoria y fuerte (A). Local: temporal mostrada en la consola | Seguridad de A sin perder el arranque con doble clic de C. |
| 17 | Endpoints de push (C aceptaba cualquiera) | Lista permitida de B + dominios extra por variable | Cierra el SSRF sin bloquear servicios nuevos. |
| 18 | `navigator.onLine` no detecta «Wi‑Fi sin Internet» | La barra de B también reacciona a fallos de red de la API | Encontrado durante las pruebas; mejora la experiencia sin cambiar el diseño. |

---

## FASE 3: Implementación

### 3.1 Árbol de carpetas

```
brote-unificado/
├── server.js                 ← arranque (A: loadEnvFile; validación de la configuración)
├── package.json              ← express, express-rate-limit, nodemailer; opcional @libsql/client
├── .env.example · .gitignore · iniciar.sh · iniciar.bat · README.md
├── src/
│   ├── app.js                ← composición (nuevo)
│   ├── config.js             ← variables A+B+C (nuevo)
│   ├── db.js                 ← adaptador async (C)
│   ├── migraciones.js        ← esquema unificado + migración A/B/C (nuevo)
│   ├── consejos.js           ← 15 consejos (C)
│   ├── seguridad.js          ← HTTPS/HSTS (B), CSP (nuevo), límites (A+C), clave admin
│   ├── correo.js             ← confirmación por correo (A)
│   ├── webpush.js            ← protocolo Web Push (B)
│   ├── push.js               ← suscripciones, riego (B), consejo (C), pedidos, difusión
│   └── rutas/pedidos.js · rutas/admin.js
├── public/
│   ├── index.html · admin.html · cache-lab.html · pruebas.html · offline.html
│   ├── manifest.webmanifest · sw.js
│   ├── css/estilos.css (3 temas) · admin.css · pruebas.css · cache-lab.css
│   ├── js/tema · comun · datos-huerto · ui · pwa · pedidos · huerto · diario · luz · push · cache
│   │      cache-lab · admin · pruebas
│   ├── data/frases.json      ← restaurado (B)
│   ├── img/*.svg (C) · img/galeria/ (12 fotos de A y B) · img/capturas/ (C)
│   ├── media/resumen.mp4 (C) · germinacion.mp4 (A) · plantulas.mp4 (B) + carteles
│   └── icons/ (C) · icons/alternativos/ (A, B)
├── herramientas/generar-recursos.py (C) · crear-iconos.js (A+B) · optimizar-medios.sh
├── test/verificar.js · migracion.js · navegador.js
└── docs/INFORME-FUSION.md
```

### 3.2 Plan de migración, paso a paso

1. **Respaldar y sanear.**
   - Copia los tres repositorios.
   - Revoca las credenciales del `.env` de A.
   - Saca `.env` y `*.db` del control de versiones.
2. **Elegir la base de destino.**
   - En SQLite local: copia el `brote.db` en producción de A, B o C a `DATA_DIR`. Si viene de B, copia también `vapid.json`.
   - Con Turso: apunta `TURSO_DATABASE_URL` a la base de C.
3. **Configurar.** Copia `.env.example` como `.env` y define `ADMIN_KEY`, `VAPID_SUBJECT` y, si quieres correo, `SMTP_*`. En producción agrega `NODE_ENV=production` y `FORCE_HTTPS=1`.
4. **Instalar y probar.** Ejecuta `npm install` y luego `npm run verificar` y `BROTE_DB=<copia> npm run verificar:migracion`.
5. **Arrancar.**
   - `src/migraciones.js` agrega `IdCliente`, carga los consejos si faltan y convierte `Suscripciones`.
   - También copia las llaves VAPID a la base.
   - Es idempotente: se puede repetir en cada arranque.
6. **Publicar `public/`.**
   - El service worker `v11` reemplaza a los anteriores, porque usa el mismo nombre `sw.js` y el mismo alcance.
   - Borra las cachés `brote-v*` viejas y conserva las de la persona.
7. **Migración en cada dispositivo** (automática al abrir la página):
   - `brote.siembra` (A) → kit de 3 plantas.
   - `brote.misPedidos`, `brote.pedidosPendientes` (B) y `brote-mis-pedidos`, `brote-pedidos-pendientes`, `brote-pedidos` (C) → `brote.pedidos.*`. A la cola se le asigna `IdCliente`.
   - `brote.avisos.hora` (B) → `brote.avisos`.
   - `ajustes.siembra` de IndexedDB (C) → kit en Mi huerto. Las fotos del diario se conservan.
8. **Suscripciones push existentes.** Siguen siendo válidas porque se conserva la llave VAPID. Las de B conservan hora, plantas y folios; las de C conservan siembra y consejo activo.
9. **Verificar en producción.** Abre `/pruebas.html` en un teléfono y en una computadora, y luego `/admin.html` › Notificaciones push › «Enviar a todos» con un mensaje de prueba.

### 3.3 Cambios por módulo

| Módulo | Cambios respecto a su origen |
|---|---|
| `server.js` | Se reduce a arranque, carga del `.env` (A) y mensajes; la app se construye en `src/app.js` para que las pruebas usen la misma composición. |
| `src/config.js` | Nuevo; reúne las variables de A, B y C, la política de la clave, `PUSH_SERVICIOS_EXTRA`, `TZ_MINUTOS` y `RATE_LIMIT`. |
| `src/db.js` | El adaptador de C devuelve `changes` y `lastId` (B los necesitaba) y activa WAL en local. |
| `src/migraciones.js` | Nuevo; esquema unificado y conversión de las bases A, B y C. |
| `src/push.js` | El servidor de B pasa a asíncrono. Suma el consejo de C (por planta o fecha), las llaves en la base, ambos formatos, preferencias de consejo, `/baja`, `/api/admin/suscripciones` (sin endpoint ni llaves) y el alias `/api/admin/push`. |
| `src/webpush.js` | Separa `generarVapid` y `prepararVapid` (acepta el formato de B y el de C), valida con dominios extra y limpia el `Topic`. |
| `src/rutas/pedidos.js` | Validación común + `IdCliente` (B) con manejo de carrera en el índice único + correo (A) + límites (A) + consejos (C). |
| `src/rutas/admin.js` | Estados (A, B, C) + 404 si el pedido no existe + borrados (B) + consejos (C) + `/resumen`. |
| `src/seguridad.js` | HTTPS (B), CSP y cabeceras (nuevo), límites (A con parámetros de C), clave en tiempo constante. |
| `public/js/datos-huerto.js` | Nuevo; catálogo compartido (UMD). |
| `public/js/huerto.js` | Base de B + funciones de A + consejo de C + API `BroteHuerto` para el diario y el push. |
| `public/js/diario.js` | Base de C + plantas, migración de `ajustes.siembra`, texto de usuario sin `innerHTML`. |
| `public/js/pedidos.js` | Fusión de B y C + migración de claves + modo demostración. |
| `public/js/push.js` | Fusión de B y C (dos tipos de aviso, prueba, iPhone, pedido sin `alert`). |
| `public/js/ui.js` | Menú (C), scroll (A), barra de red (B, mejorada), etapas por hierba, video, galería. |
| `public/js/pwa.js` | De C, sin `onclick` en línea. |
| `public/js/cache.js` | De C; tamaños desde `Content-Length`, DOM sin `innerHTML` para rutas. |
| `public/sw.js` | Nuevo, combinando B y C (ver 2.5, filas 10–12). |
| `public/js/admin.js` | Nuevo, combinando A, B y C (antes el script estaba en línea). |
| `public/js/pruebas.js` | De C con 5 comprobaciones más (tienda, Mi huerto, catálogo, laboratorio, ubicación). |
| CSS | `estilos.css` sobre la base de C con los componentes de A y B y 3 temas; `admin.css` y `pruebas.css` extraídos del HTML. |

### 3.4 Dependencias

| Paquete | Versión | Tipo | Origen | Uso |
|---|---|---|---|---|
| `express` | ^5.2.1 | obligatoria | A, B, C | servidor HTTP |
| `express-rate-limit` | ^8.7.1 | obligatoria | A | límites de intentos |
| `nodemailer` | ^10.0.15 | obligatoria (uso opcional) | A | correo |
| `@libsql/client` | ^0.18.0 | **opcional** | C | Turso; si falla la instalación, la app usa SQLite |
| `puppeteer-core` | --no-save | desarrollo | B | `verificar:navegador` |
| ~~`web-push`~~ | — | **eliminada** | C | reemplazada por `src/webpush.js` |

Módulos integrados de Node: `node:sqlite`, `crypto`, `http(s)`, `fs`, `zlib`. Herramientas opcionales: Python con cairosvg y Pillow, y ffmpeg.

### 3.5 Flujo de integración

1. **Arranque.** `server.js` → `leerConfig` → `crearApp`: abre la base → `migrar` → middlewares (HTTPS, cabeceras, JSON, estáticos) → rutas de la tienda → límites → `montarPush` (llaves VAPID y temporizador de 60 s) → administración → 404 y errores.
2. **Página.** `tema.js` en el `<head>` → `comun.js` → `datos-huerto.js` → `ui.js` → `pwa.js` (registra el SW) → `pedidos.js` → `huerto.js` (emite `brote:huerto`) → `diario.js` (escucha) → `luz.js` → `push.js` (escucha y sincroniza) → `cache.js`.
3. **Mi huerto → servidor.** Cada cambio emite `brote:huerto` → `push.js`, tras 1.5 s, envía `POST /api/push/recordatorios` (plantas con próximo riego, siembra y hierba + preferencias).
4. **Temporizador.** `revisarRiego` (B) y `revisarConsejos` (C) por suscripción, en su hora local → `enviarA` → bitácora `Notificaciones`.
5. **Pedido.**
   - Formulario con `IdCliente` → `POST /api/pedidos` → correo (A), o bien cola sin conexión → `online` o `visibilitychange` → reenvío idempotente → notificación local (C).
   - Seguimiento → `brote:pedido` → «Avisarme» → `POST /api/push/pedido` → al cambiar el estado en la administración → push (B).
6. **Consejos.** El admin edita en `PUT /api/admin/consejos/:paso` → la app lee `GET /api/consejos` (red primero, copia local) → tarjeta, diario y push de la mañana.

---

## FASE 4: Validación

### 4.1 Pruebas ejecutadas

| Suite | Resultado | Qué cubre |
|---|---|---|
| `npm run verificar` | **40/40** ✔ | Archivos PWA, ausencia de scripts en línea e `id` repetidos, existencia de todo lo que se precarga, 12 métodos de la API Cache, tipos MIME, CSP, HTTPS/HSTS, política de la clave, catálogo y `pasoGuia`, vector RFC 8291, ida y vuelta del cifrado, VAPID en la base, SSRF, formatos de suscripción B y C, prueba push con firma ES256 verificada, renovación, pedidos (validación, idempotencia, consulta, aviso push, borrados), consejos (lectura y edición), riego (hora, una vez al día, 6 días), consejo diario (escalado por hierba y modo C), difusión por ambas rutas, limpieza 410, bajas B y C, bloqueo tras 5 intentos. |
| `npm run verificar:migracion` | **4/4** ✔ (+1 con la base real de A) | Bases con los esquemas exactos de A, B y C; consejos editados, suscripciones y llaves VAPID conservados; idempotencia; copia de la base real de A con el mismo número de pedidos. |
| `npm run verificar:navegador` (Chrome 158) | **33/33** ✔ | Migración de datos del dispositivo de A, B y C; SW activo con versión; precarga; instalabilidad sin errores; kit, riego y deshacer, «Por sembrar», anillo e hitos, consejo por planta, diagnóstico completo, `.ics` válido; diario con foto real y tarjeta; luz; video; 3 temas recordados; pedido en línea y cola sin conexión → envío automático; laboratorio (red → caché, nota conservada); `pruebas.html` sin fallos (14/19; los 5 restantes son avisos que dependen del dispositivo); administración completa; sin servidor: página, huerto, diario, barra de aviso, `offline.html`, video con rangos 206, seguimiento desde caché; push con `tag` y `etiqueta`, push vacío, error claro sin servicio de push; **0 errores de JavaScript**. |
| Base libSQL/Turso (`file:`) | ✔ | Migración, pedido idempotente, consulta y consejos con el adaptador de C. |
| Revisión visual | ✔ | Capturas de escritorio y móvil en los 3 temas; se corrigió el contraste de los enlaces del pie. |

### 4.2 Ninguna funcionalidad innovadora eliminada

Las 107 entradas de la lista están implementadas. Las innovaciones de cada proyecto tienen prueba automática:

| Innovación | Prueba |
|---|---|
| Calendario, anillo, hitos y fecha futura (A) | navegador §2 |
| `.ics` con hitos (A) | navegador §2 |
| Correo (A) | arranque sin SMTP comprobado; envío real no probado, ver 4.4 |
| Pergamino con esfera (A) | navegador §4 |
| Multi-planta y pista de riego (B) | navegador §2 |
| Luz de mi ventana (B) | navegador §4 |
| Web Push con el RFC y SSRF (B) | verificar §3 |
| Riego por push (B) | verificar §7 |
| Aviso de pedido (B) | verificar §5 |
| Cola idempotente (B) | verificar §5 + navegador §5 |
| Video con rangos (B) | navegador §8 |
| Laboratorio (B) | navegador §6 |
| Diario y tarjeta (C) | navegador §3 |
| Consejos en la base y por push (C) | verificar §6 y §8 |
| Turso (C) | prueba libSQL |
| `offline.html` (C) | navegador §8 |
| Versión y actualización (C) | navegador §1 |
| `pruebas.html` (C) | navegador §6 |
| Modo demostración (C) | probado abriendo `index.html` como `file://` en Chromium: pedido, seguimiento y Mi huerto sin errores |
| Administración (B, C) | navegador §7 + verificar §5 y §9 |

**Únicos cambios de comportamiento deliberados**, todos justificados en 2.5:

- Los tiempos de cosecha unificados (fila 1).
- El texto de la portada (fila 2).
- La clave temporal en lugar de `brote1234` (fila 16).
- El rechazo de endpoints de push desconocidos (fila 17).
- Las suscripciones de C sin llaves válidas, que se descartan al migrar (fila 6).

### 4.3 Conflictos pendientes

No quedan conflictos técnicos abiertos. Los 14 riesgos de 1.5 están resueltos y cubiertos por pruebas.

### 4.4 Límites conocidos y decisiones para el equipo

- **Producto.** Confirmar los tiempos de cosecha y el mensaje comercial. Si el kit es de microbrotes con cosecha en unos 14 días, basta cambiar `cosecha` en `datos-huerto.js`: la guía, las etapas, los hitos y el push se ajustan solos.
- **No se pudo probar en este entorno:**
  - La entrega real por FCM, Mozilla o Apple (se probó con un servicio de push simulado y el vector oficial).
  - El envío real de correo SMTP.
  - Turso en la nube (se probó libSQL con archivo local).
  - Safari en iPhone.
- **Escalado.** Los límites de intentos y el temporizador de avisos viven en la memoria de cada proceso. Con varias instancias conviene un almacén compartido para los límites y una sola instancia, o un *cron*, para los avisos. La revisión de avisos ya evita ejecuciones simultáneas dentro de un mismo proceso.
- **Hosting gratuito que se duerme** (como en C con Render). Los avisos salen cuando el servidor despierta.
- **Google Fonts no se guarda para usar sin conexión.** Sin red se usan las tipografías de respaldo del sistema.
- **La clave de administrador vive en `sessionStorage`** mientras la pestaña está abierta (comportamiento de C). La CSP sin scripts en línea reduce el riesgo de que un XSS la lea.
- **Mantenimiento.** Al cambiar archivos de `public/` hay que subir `VERSION` en `sw.js`. Las pruebas comprueban que todo lo precargado exista.

### 4.5 ¿Se ejecuta como una única solución?

Sí:

- Un solo `package.json`, un solo proceso (`npm start`), una base de datos, un service worker y un manifest.
- Se instala como una sola PWA.
- La app arrancó limpia sobre bases nuevas y sobre bases de A, B y C, y pasó las 77 pruebas automáticas.
