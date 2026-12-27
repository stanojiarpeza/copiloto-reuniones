# Cambios

## Diciembre 2026 — servidor v71 (reuniones sin cortes)

- **«⚠️ No me llega nada»**: si COLLIX está escuchando (sin pausa) y pasan 2 minutos sin que llegue ni una palabra, avisa que revisen los subtítulos y que el panel siga abierto. El aviso se queda hasta que vuelve a llegar texto.
- **La reunión ya no se parte por un silencio en la misma sala**: en la misma llamada de Meet, Zoom o Teams sigue siendo la misma reunión hasta 4 horas, aunque haya un silencio largo (subtítulos apagados, una presentación, un receso). Al recargar o reabrir el panel en la misma sala también sigue la misma reunión. Si se entra a otra sala, o si no se sabe la sala (micrófono), se mantiene la regla de 15 minutos.
- Pruebas: `prueba_reunion_sola` (23).

## Diciembre 2026 — servidor v70 (mejoras tras comparar con Claude Meetings y Granola)

- **«🔎 Por qué» en cada consejo**: la IA copia la frase textual de la reunión que respalda el consejo y el servidor comprueba que de verdad se dijo (`verificarPorQue` / `buscarCita` en `copiloto.js`). Si la encuentra, muestra quién la dijo y «Fuente: se dijo en esta reunión» (o «una reunión anterior»); si no, dice «Sin cita: es una sugerencia de la IA» y no muestra la frase inventada.
- **El análisis también trae su porqué**: cifras, acuerdos y recomendaciones con la frase exacta («cita»); las citas que no aparecen en la transcripción se quitan. Se ven en «Mis reuniones», en el Word y en el Sheets.
- **Panel privado con las 4 preguntas**: «Qué está pasando», «Qué sigue», «Qué más» (nuevo) y «Por qué» (nuevo), con la marca «🔒 Solo tú lo ves». Botón rápido nuevo «🔭 ¿Qué más?» (modo `que_mas`: oportunidades y riesgos que nadie mencionó).
- **Aviso y consentimiento sin bot**: el aviso explica que, sin bot, nadie sabe que hay IA si no se dice; trae frase para decirlo en voz alta y el botón «Alguien no está de acuerdo · No empezar».
- **«🤖 Llevar a mi IA»** en «Mis reuniones»: arma un Markdown con lo que la persona marque (análisis, transcripción, con o sin nombres → «Persona 1»…), para copiar o descargar y pegar en Claude, ChatGPT o Gemini. COLLIX no envía nada.
- **Página nueva `datos.html`** «Dónde están tus datos»: cada paso, dónde se procesa, qué proveedor interviene y qué se guarda; política de aviso. Enlazada desde Ajustes, el pie, el aviso, «Mis reuniones» y la privacidad. Las regiones de Oracle y Supabase quedan «por confirmar».
- Prueba nueva: `pruebas/prueba_por_que.js` (46). `prueba_novedades` ya no se traba con la encuesta del piloto.

## Diciembre 2026 — servidor v69 (reuniones recuperadas con la conversación completa)

- Las reuniones recuperadas (y las que se guardan solas) usan ahora la **conversación completa** de la pestaña «Transcripción» del Sheets de cada persona, con la hora de cada intervención. Antes usaban la copia del servidor, que guarda solo los últimos ~8000 caracteres (lo que la IA usa en vivo), y por eso quedaban incompletas.
- Nuevo: `node src/recuperar.js completar` (lista) y `node src/recuperar.js completar si` (vuelve a analizar): actualiza las reuniones que se guardaron cortadas, sin duplicarlas.
- Si la persona no tiene Sheets (por ejemplo, entra con Microsoft), se usa la copia del servidor como antes.

## Diciembre 2026 — servidor v68 (cabecera del panel lateral)

- En el panel lateral la cabecera queda ordenada: todos los botones del mismo tamaño y «Tengo una duda» solo con su ícono 🙋 (el texto sale al pasar el mouse). En la pantalla grande sigue con el texto completo.
- Se quitó la barra de desplazamiento horizontal del panel angosto (los botones Ocultar / Copiar / Borrar de la transcripción ahora bajan de línea). Probado a 300, 340 y 400 px.

## Diciembre 2026 — servidor v67 (recuperar reuniones sin terminar)

- **`src/recuperar.js`**: analiza las conversaciones que quedaron guardadas pero que nadie terminó con «Terminar y analizar» (ventana cerrada o recargada) y las guarda en «Mis reuniones» de su dueño, con la fecha y hora reales de la reunión. Se corre en el servidor:
  - ver la lista: `cd /opt/n8n && docker compose exec -T copiloto node src/recuperar.js`
  - recuperarlas: `cd /opt/n8n && docker compose exec -T copiloto node src/recuperar.js si`
- Solo toma conversaciones de 10 líneas o más que no estén ya en «Mis reuniones»; usa la IA de la empresa.
- **Guardado automático**: cada 10 minutos el servidor busca conversaciones que llevan 30 minutos sin moverse y que nadie terminó, y las analiza y guarda solas (una vez cada una). Si después la persona sigue y toca «Terminar y analizar», la reunión se actualiza (no se duplica). Se cambia con `AUTO_GUARDAR_MIN` en el .env (0 = apagado).
- Prueba nueva: `pruebas/prueba_recuperar.js`.

## Diciembre 2026 — servidor v66 (evaluación UX, entrega 5: medición del piloto)

- **Encuesta del piloto**: «¿Qué tan decepcionado estarías si mañana ya no pudieras usar COLLIX?» (muy / algo / no me importaría / ya no lo uso) + comentario opcional. Sale después de analizar una reunión, desde la 3.ª reunión guardada, una vez cada 30 días («Ahora no» la pospone 2 días). También en Ajustes → «Dar mi opinión sobre COLLIX».
- **«🙋 Tengo una duda»** en la cabecera: la persona escribe su duda en una línea; se guarda con la pantalla donde estaba y los minutos que lleva usando COLLIX.
- Nada del contenido de las reuniones se envía. Tabla nueva `opiniones` (cerrada al exterior); «Borrar mi cuenta» también la borra.
- **Arreglo**: las frases cortas en inglés de 2 palabras («Too expensive») ahora sí se traducen (`prueba_corta` pasa).
- Prueba nueva: `pruebas/prueba_piloto.js`.

## Diciembre 2026 — servidor v65

- **Pausar y Terminar ya no se confunden**: mientras escucha, el botón dice «⏸ Pausar · Escuchando…» (en ámbar). «🏁 Terminar y analizar» pide un segundo toque («¿Terminar la reunión? Toca otra vez»); si no se toca en 4 s, vuelve a la normalidad.
- **No arrastra datos de la reunión anterior**: al terminar y analizar se borran el objetivo y las reuniones relacionadas (se mantienen el tipo de reunión, «sobre ti» y el enfoque). La IA no menciona nombres o temas que solo salen del objetivo, de «sobre ti» o de reuniones anteriores como si se hubieran dicho (caso ALETI).
- La IA sabe que es COLLIX (ya no busca «COLLIX» en internet). «Mis reuniones»: «Volver a COLLIX».

## Diciembre 2026 — servidor v64

- **Un solo juego de botones**: la barra roja queda solo como indicador (punto y tiempo). El botón principal es «Empezar» → «Escuchando… toca para pausar» → «▶ Seguir con la reunión». «🏁 Terminar y analizar» aparece solo cuando hay algo que analizar.
- **Pausa larga**: al seguir después de más de 15 minutos en pausa, COLLIX pregunta si es la misma reunión; si es otra, guarda la anterior sola y empieza en limpio.
- **El análisis no confunde el objetivo con lo hablado**: el título y el resumen describen solo lo que se dijo; el objetivo puesto en Ajustes aparece aparte («Objetivo que pusiste en Ajustes») y se usa en «Resultado».

## Diciembre 2026 — servidor v63

- **«Pausar» ya no termina la reunión**: la barra queda en «⏸ En pausa · la reunión sigue abierta», con «Seguir» y «Terminar». «Seguir» continúa la MISMA reunión aunque la pausa dure más de 15 minutos.
- **Errores de la IA con su causa real**: antes cualquier error salía como «la clave no es válida». Ahora dice si es falta de saldo, clave inválida, sin permiso, límite por minuto, IA saturada o tiempo de espera. Si la IA está saturada se reintenta una vez solo. Cada error queda en el registro del servidor (`[ia] error`), sin la clave.
- Prueba nueva: `pruebas/prueba_errores_ia.js`.

## Diciembre 2026 — servidor v62

- **Arreglo**: en el panel lateral, «⚙️ Ajustes» no abría nada (los ajustes estaban ocultos). Ahora los muestra arriba y, tocándolo otra vez, los oculta.

## Diciembre 2026 — servidor v61 · extensión 1.4.27 · Android 1.3 (evaluación UX, entrega 4: panel simple y claridad)

- **Nombre COLLIX** en la app, «Mis reuniones», la extensión y la app de Android.
- **Tablero de 5 elementos** en el consejo, siempre a la vista: Objetivo, Lo clave, Alerta, Qué preguntar o decir ahora, Próximo paso. Cada uno dice a qué hora se actualizó.
- **Botones rápidos** junto al consejo: Objeciones, Próximo paso, Resumen.
- **Consejos anteriores**: el nuevo ya no borra el anterior; quedan en una lista con su hora.
- **Avisos del sistema** («Reunión nueva lista», «Conversación borrada», «Reunión analizada») junto a «Empezar», nunca en el recuadro de consejos.
- **Saber cuándo callar**: con los consejos automáticos encendidos, una pausa entre consejos (2 min en reuniones de menos de 15 min, 4 min después); las alertas no esperan; la IA no repite consejos.
- **Transcripción plegable** (oculta por defecto en el panel lateral).
- **Ajustes**: lo técnico en «Avanzado» plegado; «Borrar mi cuenta» en su propia zona; «Empezar una reunión nueva» explica para qué sirve.
- **Nombres editables**: toca el nombre de quien habla para cambiar cómo aparece (ej. «juan.perez123» → «Juan Pérez»).
- **«Ver conversación completa»** ya funciona en el panel lateral.
- Pruebas nuevas: `pruebas/prueba_panel_simple.js`, `pruebas/prueba_pausa_consejos.js`.

## Diciembre 2026 — servidor v60 (evaluación UX, entrega 3: privacidad)

- **Aviso a los participantes antes de escuchar**: al tocar «Empezar», COLLIX pide confirmar que se avisó a los demás y ofrece un mensaje listo para copiar al chat de la reunión. Sin confirmar, no escucha. Opción «no volver a preguntar». El análisis guardado indica si hubo aviso.
- **Un solo indicador de escucha**: barra roja arriba con punto, tiempo y botones «Pausar» y «Terminar». Si otra ventana de COLLIX está escuchando, se ve aquí también, con «Detener allá».
- **Política de privacidad y términos de uso** (borradores para revisión legal) en `privacidad.html` y `terminos.html`, enlazados en la app, Ajustes y «Mis reuniones».
- **Conservación por plan**: plan de pago, mientras dure la suscripción; plan gratuito (por defecto), 90 días; las conversaciones de trabajo se borran a los 2 días. Limpieza automática al arrancar y cada 12 horas. Ajustes muestra el plan.
- **Tablas cerradas al exterior** (RLS) en usuarios, sesiones, dispositivos, uso_diario, reuniones y uso_empresa.
- **Piloto con IA interna**: `configurar_piloto.sh` hace que todos usen solo la IA de la empresa; Ajustes dice qué IA se usa y explica el tope mensual.
- Prueba nueva: `pruebas/prueba_privacidad.js`.

## Diciembre 2026 — servidor v59 (evaluación UX, entrega 2: exactitud e integridad)

- **Cada dato dice de dónde viene**: en el análisis, en «Mis reuniones» y en el Word, las cifras y acuerdos llevan su origen: *Esta reunión* (con la hora), *Antecedente* (de una reunión anterior), *Sugerencia de COLLIX* o *No confirmado*. Nueva sección «Antecedentes de reuniones anteriores».
- **Ya no se mezclan reuniones relacionadas** (caso de los 3,000 soles): a la IA se le pasan los antecedentes por separado y, al terminar, Collix comprueba cada cifra contra la transcripción; si no se dijo hoy, pasa a antecedente o queda «No confirmado». Entiende también números dichos con letras («cinco mil»).
- **Sin etiquetas internas** («YO», «CLIENTE», «(propuesta de YO)») en análisis, Word, correo y Sheets, también en reuniones viejas.
- **Reuniones de menos de 1 minuto** se analizan pero no se guardan en «Mis reuniones»; las vacías que ya existían dejan de aparecer.
- **✏️ Corregir** el análisis en «Mis reuniones» antes de descargarlo o enviarlo.
- **Borrar mi cuenta** ahora borra también las reuniones guardadas y las conversaciones en curso (antes quedaban en la base de datos).
- Prueba nueva: `pruebas/prueba_origen_datos.js`.

## Diciembre 2026 — servidor v58 · extensión 1.4.26

- **Dos reuniones seguidas ya no se mezclan**: si el Copiloto se queda escuchando y empieza otra reunión, la anterior se analiza y se guarda sola en «Mis reuniones» y la nueva empieza en limpio. Se detecta cuando entras a otra llamada (otro enlace de Meet u otro número de Zoom; la extensión 1.4.26 avisa cuál es) o cuando se vuelve a hablar tras más de 15 minutos de silencio. Recargar la página o una pausa corta en la misma llamada siguen siendo la misma reunión.
- Prueba: `pruebas/prueba_reunion_sola.js`.

## Diciembre 2026 — servidor v57 · extensión 1.4.25

- **Subtítulos invisibles**: en Meet, Zoom y Teams los subtítulos ya no se ven ni achican la llamada; el Copiloto los sigue leyendo. Ajustes → «Ver los subtítulos dentro de la reunión» para mostrarlos.
- **Consejos en el idioma de la reunión** (inglés, italiano, portugués, francés o alemán); antes la regla «responde en español» podía ganarle.
- **Consejos automáticos on/off** (interruptor en «Consejo del copiloto», apagado por defecto): apagado, el Copiloto transcribe, traduce y anota, y solo aconseja cuando se lo pides.
- **📋 Copiar** la transcripción completa hasta el momento (con nombres y horas).
- **Reunión limpia**: después de «Terminar y analizar», o al empezar otra reunión tras más de 15 minutos sin actividad, no queda nada de la anterior (ni en «Preguntar»). Solo se conectan si las relacionas.
- **⚙️ Ajustes** arriba, al lado de «Mis reuniones». Se quitó el cuadro «Recordatorios detectados» (los compromisos salen en el análisis).

## Diciembre 2026 — servidor v56

- Sin cuenta conectada, el botón de arriba dice «Conectar cuenta» y abre la guía para elegir Google u Outlook; el aviso dice «Pendiente: conectar tu cuenta (Google u Outlook)». Con una cuenta de Microsoft, ese botón lleva a «Mis reuniones».

## Diciembre 2026 — servidor v55

- La guía de inicio (paso 1) explica las dos formas de entrar: con Google (historial en Sheets y Mis reuniones) y con Outlook/Microsoft (historial en Mis reuniones), incluido el caso de cuentas de empresa que piden aprobación del administrador.

## Diciembre 2026 — servidor v54

- Corregido: si en una reunión corta hablabas solo tú (menos de 30 segundos), «Terminar y analizar» decía «Todavía no hay conversación». Ahora tus frases pendientes entran a la transcripción al terminar.

## Diciembre 2026 — servidor v53 · app Android 1.2

- **Entrar con Microsoft (Outlook)**, con cuentas personales (Hotmail/Outlook) y de empresa (Microsoft 365). Su historial queda en «Mis reuniones» (sin Google Sheets).
- Seguridad: en cuentas de empresa se usa el usuario con dominio verificado por la empresa (no el campo de correo editable); las cuentas de invitado no entran.
- El botón de Microsoft solo aparece cuando el servidor lo tiene activado (`configurar_microsoft.sh`).
- App Android 1.2: el inicio de sesión con Microsoft (y el de la empresa) se hace dentro de la app.
- GitHub reintenta solo la compilación si el servidor de descargas frena por un momento.

## Diciembre 2026 — servidor v52 · app Android 1.1

- **App de Android más "app"**: iniciar sesión con Google **dentro de la app** (ventanita de cuentas de Android, sin pasar por Chrome).
- Pantalla de inicio con el logo mientras carga y aviso propio **sin internet** con «Reintentar».
- Dentro de la app se ocultan las opciones que son solo de la computadora (instalar app, extensión de Chrome, modo de escucha): siempre usa el micrófono del celular.
- Si el celular no puede mostrar la ventanita de Google, se conecta por Chrome como antes; la app 1.0 ya instalada sigue funcionando.

## Diciembre 2026 — servidor v51 · extensión 1.4.24 · app Android 1.0

- **Meet, Zoom y Teams por igual**: la extensión activa sola los subtítulos, lee el nombre de quien habla, reconoce tu propio nombre (no «Tú»/«You») y pone el idioma de los subtítulos según el Copiloto.
- **Panel lateral** de Chrome: el Copiloto al lado de la reunión.
- **Reuniones en otro idioma** (inglés, italiano, portugués, francés, alemán) con traducción; si la reunión es en inglés, toda la app pasa a inglés.
- **Mis reuniones**: marcar varias reuniones pasadas, relacionarlas con la próxima y ver un **resumen previo** (acuerdos, cifras, pendientes y qué preguntar).
- **App de Android** (`android/`): sigue transcribiendo con la pantalla bloqueada o en otra app; los consejos llegan como notificación con vibración.
- Sin avisos en «Errores» de chrome://extensions.
- Pruebas automáticas de las tres plataformas con páginas que copian el HTML real (`pruebas/prueba_tres_plataformas.js`).
