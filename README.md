# Copiloto de Reuniones

Asistente de IA en tiempo real para reuniones de **Google Meet, Zoom y Microsoft Teams** (en el navegador) y para **reuniones presenciales** (con la app de Android). Mientras hablas, escucha la conversación y te sugiere **qué decir** y **qué preguntar**; al final, analiza toda la reunión y la guarda en el **Google Sheets de cada persona** y en **«Mis reuniones»**.

Pensado para ventas, entrevistas y reuniones con clientes. Cada usuario puede usar **su propia clave de IA** (Gemini, Groq, OpenAI o Claude) o, en **modo empresa**, la empresa paga una sola IA (Claude) y sus personas no configuran nada.

![Consejo del copiloto en vivo](docs/captura-consejo.png)

## Qué hace

- **Consejo en vivo, solo cuando importa:** cuando alguien dice una cifra, un precio, una fecha, una pregunta o una objeción, muestra una lectura de la situación, una frase para decir ahora y una pregunta para hacer ahora (también se puede elegir «cada N palabras»).
- **Meet, Zoom y Teams por igual:** la extensión de Chrome **activa sola los subtítulos**, lee el **nombre de quien habla**, reconoce **tu propio nombre** (en lugar de «Tú» o «You») y avisa si tu micrófono está silenciado.
- **Panel lateral de Chrome:** el copiloto se abre al lado de la reunión, sin cambiar de pestaña.
- **Reuniones en otro idioma:** inglés, italiano, portugués, francés o alemán. La extensión pone los subtítulos de la plataforma en ese idioma, la transcripción incluye la traducción al español y la frase sugerida sale en el idioma del cliente. Si la reunión es en inglés, **toda la app pasa a inglés** (botones, consejos y análisis).
- **Pregúntale a tu IA:** un chat que ya conoce la reunión, puede **buscar en internet** y responder con **tablas y gráficos**.
- **Terminar y analizar:** resumen ejecutivo, quién habló, temas, cifras, acuerdos, riesgos y próximos pasos.
- **Mis reuniones:** todas las reuniones analizadas como documentos, con etiquetas y búsqueda. Se pueden **importar** reuniones de otras fuentes: texto, Word, subtítulos `.vtt`/`.srt`, PDF, fotos (pizarras, actas) y **audios o videos**, que se transcriben en el propio servidor sin costo.
- **Relacionar reuniones pasadas y resumen previo:** marca las reuniones anteriores con un cliente y, antes de la siguiente, el copiloto te da un **resumen para leer** (en qué quedaron, cifras, acuerdos, pendientes y qué preguntar) y tiene en cuenta esos acuerdos durante la reunión.
- **App de Android para reuniones presenciales:** **sigue transcribiendo con la pantalla bloqueada o en otra app**; los consejos importantes llegan como notificación con vibración.
- **Transcripción completa** en pantalla, para copiar, descargar o abrir en Sheets.
- **Historial en el Google Sheets propio** de cada persona (pestañas «Historial» y «Transcripción»), con el permiso mínimo de Drive (`drive.file`).
- **Guía de inicio** en 3 pasos para personas sin conocimientos técnicos.

## Arquitectura

```mermaid
flowchart LR
  subgraph N["Navegador o celular del usuario"]
    EXT["Extensión de Chrome<br/>subtítulos de Meet · Zoom · Teams"]
    APP["App (PWA)<br/>audio, guía, chat, gráficos"]
    AND["App de Android<br/>micrófono en segundo plano"]
  end
  subgraph S["Servidor · Oracle Cloud (Docker)"]
    CAD["Caddy<br/>HTTPS"]
    NODE["Node.js<br/>rutas, colas, límites"]
  end
  IA["IA<br/>del usuario o de la empresa"]
  DB[("Supabase<br/>cuentas, sesiones, Mis reuniones")]
  GS["Google Sheets<br/>de cada persona"]
  EXT -- "quién habla y qué dice" --> APP
  AND -- "lo que escucha" --> APP
  APP -- "texto" --> CAD --> NODE
  NODE -- "consejo / respuesta" --> APP
  NODE --> IA
  NODE --> DB
  NODE -- "historial y transcripción, en lotes" --> GS
```

| Pieza | Tecnología | Qué hace |
| --- | --- | --- |
| App (PWA) | HTML + JavaScript sin dependencias | Interfaz, audio, guía, chat con la IA, gráficos SVG, interfaz en español o inglés |
| Extensión | Chrome Manifest V3 (panel lateral) | Activa y lee los subtítulos de Meet, Zoom y Teams, con nombres e idioma, y se los pasa a la app |
| App de Android | Java, WebView + servicio en primer plano | La misma app web; el micrófono sigue activo con la pantalla bloqueada |
| Servidor | Node.js 22 + `pg` (un solo paquete) | Sirve la app, llama a la IA, analiza reuniones, transcribe audios y escribe en Google Sheets |
| Base de datos | Supabase (PostgreSQL) | Cuentas conectadas, sesiones en curso, reuniones analizadas, cupos |
| Infraestructura | Oracle Cloud Always Free + Docker Compose + Caddy (HTTPS) | Todo corre gratis en una VM ARM |
| Compilación del APK | GitHub Actions | Arma el APK firmado cada vez que cambia `android/` |

Detalles de diseño:

- **Claves de IA:** la clave personal viaja desde el navegador del usuario en cada petición y no se guarda. En modo empresa, la clave de la empresa vive solo en el `.env` del servidor y se configura con un script que no la muestra en pantalla.
- **Refresh tokens de Google cifrados** en la base de datos (`pgp_sym_encrypt`); los navegadores se identifican con un token del que solo se guarda el hash.
- **Preparado para ~100 personas a la vez:** límite de peticiones por persona, escrituras a Google Sheets en lotes con reintentos ante el error 429, caché de sesiones en memoria y vaciado de colas al apagar.
- **Búsqueda web por proveedor:** Gemini (Google Search), OpenAI (`web_search`), Claude (`web_search`) y Groq (`browser_search`); si el plan gratis de Gemini no permite buscar, usa la clave gratis de Groq del usuario.
- **Extensión resistente a actualizaciones:** al actualizarse, la copia nueva toma el control de las pestañas abiertas sin recargar la reunión.
- **Firma de la app Android fuera del repositorio:** GitHub la toma de los secretos `FIRMA_JKS_BASE64` y `FIRMA_CLAVE`.

## Estructura

```
servidor/           Servidor Node.js
  src/              server.js (rutas), copiloto.js (lógica), externos.js (IA y Google), db.js,
                    prompts.js, fechas.js, empresa.js (modo empresa), videos.js (audios y videos)
  public/           La app (index.html, reuniones.html, service worker, textos en inglés, puente con Android,
                    política de privacidad, página para instalar la extensión)
  Dockerfile        Imagen node:22-alpine
  instalar.sh       Instala el servicio junto a Docker Compose y Caddy
  actualizar_*.sh   Actualizan el servidor o solo la app, con copia de seguridad
  configurar_empresa.sh   Activa el modo empresa (pide la clave sin mostrarla)
extension/          Extensión de Chrome (Manifest V3, panel lateral)
android/            App de Android (Java)
.github/workflows/  Compilación del APK en GitHub Actions
sql/esquema.sql     Tablas de Supabase y limpieza diaria (pg_cron)
scripts/            Respaldo diario de Supabase y cómo restaurarlo
pruebas/            Pruebas automáticas (servidor, navegador, extensión y app Android)
docs/               Diagramas y capturas
CAMBIOS.md          Novedades por versión
```

## Puesta en marcha

1. **Supabase:** crea un proyecto y ejecuta `sql/esquema.sql` en el editor SQL. Descarga el certificado CA de la base de datos.
2. **Google Cloud:** crea un cliente OAuth (aplicación web) con el permiso `https://www.googleapis.com/auth/drive.file` y agrega tu dominio como origen autorizado.
3. **Configura** `servidor/env.ejemplo` → `.env` (lo hace `instalar.sh`). Pon tu `GOOGLE_CLIENT_ID` en `servidor/public/index.html` y tu dominio en `extension/manifest.json`, `extension/background.js` y `android/app/src/main/java/.../MainActivity.java`.
4. **Servidor:** en una VM con Docker y Caddy, copia la carpeta `servidor` a `/opt/copiloto` y ejecuta `sudo sh instalar.sh`. Los scripts asumen que el `docker-compose.yml` con Caddy está en `/opt/n8n`.
5. **Modo empresa (opcional):** `sudo sh /opt/copiloto/configurar_empresa.sh`.
6. **Respaldo (recomendado):** instala `scripts/respaldo_supabase.sh` en el cron de root.
7. **App de Android:** en el repositorio, *Settings → Secrets and variables → Actions*, crea `FIRMA_JKS_BASE64` (tu archivo `.jks` en base64) y `FIRMA_CLAVE`. Luego *Actions → Compilar APK → Run workflow* y descarga el APK.

Variables de entorno (`servidor/env.ejemplo`):

| Variable | Para qué |
| --- | --- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Cliente OAuth de Google |
| `CLAVE_CIFRADO` | Cifra los refresh tokens (`openssl rand -hex 32`) |
| `DB_*` | Conexión a Supabase (session pooler) y certificado CA |
| `MAX_CUENTAS`, `LIMITE_DIARIO`, `RATE_LIMIT_PER_MIN` | Cupos de uso |
| `ALLOWED_ORIGINS` | Otros dominios que pueden usar el servidor |
| `EMPRESA_*` | Modo empresa: proveedor, clave, correos permitidos y tope de gasto mensual |

## Pruebas

Requieren Linux, Node.js 22, PostgreSQL 16 local (lo levanta `levantar_pg.sh`), Google Chrome y Playwright. Las llamadas a la IA y a Google están simuladas.

```
cd pruebas
sh levantar_pg.sh
node prueba_integral.js          # comprobaciones del servidor
node prueba_nuevas.js            # transcripción, preguntas a la IA y búsqueda web
node prueba_100.js               # límites por persona y escrituras en lote con muchos usuarios
node prueba_navegador.js         # la app de punta a punta en Chrome
node prueba_tres_plataformas.js  # la extensión en Meet, Zoom y Teams (páginas copiadas del HTML real), 180 comprobaciones
node prueba_app_ingles.js        # la app completa en inglés y de vuelta al español
node prueba_resumen_previo.js    # relacionar reuniones desde Mis reuniones y resumen previo
node prueba_android.js           # la app con el micrófono de Android simulado
DOMINIO_REAL=1 node prueba_extension.js   # la extensión en Meet, Zoom y Teams simulados
```

## Historia del proyecto

1. Prototipo con flujos de **n8n** y la app en Netlify.
2. Versión multiusuario: inicio de sesión con Google, historial en el Sheets de cada persona y Supabase.
3. n8n autoalojado en **Oracle Cloud Always Free** con Docker, Caddy y monitoreo con UptimeRobot.
4. Migración del motor de n8n a **Node.js** (con una prueba de equivalencia de 831 casos contra los flujos originales) y la app servida desde el mismo servidor.
5. Preparado para 100 personas: límites por persona, escrituras en lote y respaldo diario.
6. **Mis reuniones**, análisis final, importación de audios, videos y documentos, y **modo empresa** con Claude.
7. Extensión en el **panel lateral** de Chrome y **Meet, Zoom y Teams por igual**: subtítulos automáticos, nombres reales e idioma de la reunión.
8. **App en inglés**, **resumen previo** de reuniones relacionadas y **app de Android** para reuniones presenciales.

## Privacidad

La política completa está en `servidor/public/privacidad.html`. En resumen: el historial queda en el Google Sheets de cada persona y el análisis de cada reunión en «Mis reuniones» de su cuenta; las sesiones se borran a las 24 horas; la extensión solo lee los subtítulos de las páginas de reuniones. En la app de Android, el reconocimiento de voz lo hace el servicio de voz de Google del propio celular.

## Autor

Desarrollado por Stanoji Peña, ingeniero de telecomunicaciones en Lima, Perú ([github.com/stanojiarpeza](https://github.com/stanojiarpeza)).

Contacto: abre un issue en este repositorio.
