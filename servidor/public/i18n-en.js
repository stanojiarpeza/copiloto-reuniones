// Copiloto de Reuniones - textos de la app en inglés.
// La app se escribe en español; cuando la reunión es «Todos hablan otro idioma → Inglés»,
// cada texto que aparece en pantalla se cambia por su versión en inglés (exacto o por patrón).
(function () {
  'use strict';
  var EN = {
    'Copiloto de Reuniones': 'Meeting Copilot',
    'Te dice qué decir y qué preguntar mientras hablas': 'Tells you what to say and what to ask while you talk',
    '📚 Mis reuniones': '📚 My meetings',
    '❓ Guía': '❓ Guide',
    'Conectar Google': 'Connect Google',
    'Instalar app': 'Install app',
    'Apagado': 'Off',
    'Para empezar, conecta tu cuenta de Google': 'To start, connect your Google account',
    '(una sola vez). Se abre la app en una pestaña; cuando termines, este panel se actualiza solo.': '(only once). The app opens in a tab; when you finish, this panel updates by itself.',
    'Conectar mi cuenta': 'Connect my account',
    'Escucha': 'Listening',
    'Reunión': 'Meeting',
    'Idioma': 'Language',
    'Todos hablan español': 'Everyone speaks Spanish',
    'Todos hablan otro idioma': 'Everyone speaks another language',
    'Varios idiomas mezclados': 'Several languages mixed',
    '¿Cuál?': 'Which one?',
    'Inglés': 'English',
    'Italiano': 'Italian',
    'Portugués': 'Portuguese',
    'Francés': 'French',
    'Alemán': 'German',
    'Español': 'Spanish',
    'Empezar': 'Start',
    '🏁 Terminar y analizar': '🏁 Finish and analyze',
    '🔗 Relacionar con reuniones pasadas': '🔗 Link to past meetings',
    '¿Con qué reuniones pasadas se relaciona esta?': 'Which past meetings is this one related to?',
    'El copiloto retomará sus acuerdos, cifras y pendientes.': 'The copilot will pick up their agreements, figures and pending items.',
    'Listo': 'Done',
    'Sin relación': 'No link',
    'Falta la extensión del Copiloto': 'The Copilot extension is missing',
    'para saber': 'to know',
    'quién habla': 'who is speaking',
    'en Meet, Zoom o Teams (1 minuto).': 'in Meet, Zoom or Teams (1 minute).',
    'Instalar (Añadir a Chrome)': 'Install (Add to Chrome)',
    'Conectar a la reunión': 'Connect to the meeting',
    'Tu voz: apagada (tocar para activar)': 'Your voice: off (tap to turn on)',
    'Usar subtítulos con nombres': 'Use captions with names',
    '¿Cuál eres tú? Tócalo una sola vez (se recuerda):': 'Which one is you? Tap it once (it is remembered):',
    'Idea en curso:': 'Current idea:',
    'palabras': 'words',
    '📋 Análisis de la reunión': '📋 Meeting analysis',
    '📚 Ver en Mis reuniones': '📚 See in My meetings',
    'Abrir mi Google Sheets': 'Open my Google Sheets',
    'Cerrar': 'Close',
    'Reconectar': 'Reconnect',
    'Te falta poco para usar el copiloto.': 'You are almost ready to use the copilot.',
    'Continuar la configuración': 'Continue setup',
    'Para usar el copiloto, conecta tu cuenta de Google.': 'To use the copilot, connect your Google account.',
    'Es una sola vez: el copiloto crea una hoja en tu Drive y guarda ahí cada análisis. Nadie más la ve.': 'Only once: the copilot creates a sheet in your Drive and saves each analysis there. Nobody else sees it.',
    '⚠️ En la ventana de Google,': '⚠️ In the Google window,',
    'marca la casilla de Google Drive': 'check the Google Drive box',
    '. Sin ese permiso no se puede crear tu hoja.': '. Without that permission your sheet cannot be created.',
    'Conectar con Google': 'Connect with Google',
    'Ahora no': 'Not now',
    'Cuéntale al copiloto tu situación.': 'Tell the copilot about your situation.',
    'En 1 minuto: qué tipo de reunión es, qué quieres lograr y qué ofreces. Así sus consejos serán para ti y no genéricos.': 'In 1 minute: what kind of meeting it is, what you want to achieve and what you offer. That way its tips are for you, not generic.',
    'Completar mi reunión': 'Complete my meeting',
    'Falta configurar tu IA.': 'Your AI is not set up yet.',
    'Configurar mi IA': 'Set up my AI',
    '📝 Lo que se escucha (en vivo) · lo más reciente arriba': '📝 What is being said (live) · newest on top',
    '🗑 Borrar': '🗑 Clear',
    'Consejo del copiloto': 'Copilot tip',
    '🎯 Objetivo': '🎯 Goal', '💡 Lo clave': '💡 Key insight', '⚠️ Alerta': '⚠️ Alert', '❓ Qué preguntar o decir ahora': '❓ What to ask or say now', '✅ Próximo paso': '✅ Next step',
    '💡 Qué está pasando': "💡 What's happening", '❓ Qué sigue: pregunta o di ahora': "❓ What's next: ask or say now", '🔭 Qué más': '🔭 What else', '🔎 Por qué': '🔎 Why',
    '🔭 ¿Qué más?': '🔭 What else?', 'Alguien no está de acuerdo · No empezar': 'Someone disagrees · Do not start', 'Dónde están tus datos': 'Where your data is', 'Tus datos': 'Your data',
    'O dilo en voz alta: «Uso un asistente con IA que toma notas de esta reunión. ¿Alguien tiene problema?»': 'Or say it out loud: «I use an AI assistant that takes notes in this meeting. Does anyone mind?»', '🔒 Solo tú lo ves': '🔒 Only you see this',
    'COLLIX no entra a la reunión como participante: nadie más ve estos consejos.': 'COLLIX does not join the meeting as a participant: nobody else sees these tips.',
    'Oportunidades o riesgos que nadie ha mencionado. Toca «¿Qué más?».': 'Opportunities or risks nobody has mentioned. Tap «What else?».',
    'Aquí ves la frase de la reunión que respalda cada consejo.': 'Here you see the sentence from the meeting that backs each tip.',
    '✓ Fuente: se dijo en esta reunión': '✓ Source: said in this meeting', '✓ Fuente: una reunión anterior': '✓ Source: a previous meeting', 'Sin cita: es una sugerencia de la IA': 'No quote: this is an AI suggestion',
    'no se apoya en una frase exacta de la reunión.': 'not backed by an exact sentence from the meeting.',
    '🛡 Objeciones': '🛡 Objections', '➡️ Próximo paso': '➡️ Next step', '📝 Resumen': '📝 Summary', '🙈 Ocultar': '🙈 Hide', '👁 Ver': '👁 Show',
    'Sin alertas.': 'No alerts.', 'Aparece cuando COLLIX detecta algo clave.': 'Shows up when COLLIX spots something key.',
    'Toca «Empezar»: aquí sale qué preguntar o decir.': 'Tap «Start»: what to ask or say shows up here.', 'Lo que falta cerrar antes de terminar.': 'What is left to close before you finish.',
    'Escribe tu objetivo en Ajustes → «¿Qué quieres lograr?»': 'Write your goal in Settings → «What do you want to achieve?»',
    'Avanzado (ajustes técnicos, no hace falta tocarlos)': 'Advanced (technical settings, no need to change them)',
    'Borrar mi cuenta de COLLIX': 'Delete my COLLIX account',
    '🙋 Tengo una duda': '🙋 I have a question', 'Tengo una duda': 'I have a question', 'Tengo una duda: cuéntanos qué no entiendes o qué te falta': 'I have a question: tell us what is unclear or missing', '🙋 ¿Qué no entiendes o qué te falta?': '🙋 What is unclear or missing?',
    'Enviar': 'Send', 'Ver la guía': 'See the guide', 'Cerrar': 'Close', 'Una pregunta rápida': 'A quick question',
    '¿Qué tan decepcionado estarías si mañana ya no pudieras usar COLLIX?': 'How disappointed would you be if you could no longer use COLLIX tomorrow?',
    '😟 Muy decepcionado': '😟 Very disappointed', '🙂 Algo decepcionado': '🙂 Somewhat disappointed', '😐 No me importaría': '😐 Not disappointed', 'Ya no lo uso': 'I no longer use it',
    'Ahora no': 'Not now', 'Dar mi opinión sobre COLLIX': 'Give my feedback on COLLIX',
    'Consejo de COLLIX': 'COLLIX tip',
    '«Consejo de COLLIX»': '«COLLIX tip»',
    '✓ Listo: mira «Consejo de COLLIX» →': '✓ Done: see «COLLIX tip» →',
    'Toca "Empezar" cuando inicie tu reunión. El consejo aparece solo cuando se dice algo importante (una cifra, un precio, una fecha, una pregunta o una objeción). Y cuando quieras, pregúntame en el cuadro de abajo.': 'Tap "Start" when your meeting begins. A tip appears only when something important is said (a figure, a price, a date, a question or an objection). And whenever you want, ask me in the box below.',
    'Toca "Empezar" cuando inicie tu llamada. El consejo aparece solo cuando el cliente dice algo importante. Y cuando quieras, pregúntame en el cuadro de abajo.': 'Tap "Start" when your call begins. A tip appears only when the client says something important. And whenever you want, ask me in the box below.',
    '💡 Dame un consejo ahora': '💡 Give me a tip now',
    '🔎 Si tu pregunta necesita internet (precios, dólar, noticias, empresas…), la IA busca sola.': '🔎 If your question needs the internet (prices, exchange rates, news, companies…), the AI searches by itself.',
    '❓ Propón una pregunta': '❓ Suggest a question',
    '❓ Propón una pregunta para quien está hablando': '❓ Suggest a question for the person speaking',
    'Preguntar': 'Ask',
    'Ver conversación completa': 'See full conversation',
    'Historial de análisis': 'Analysis history',
    'Comandos': 'Commands',
    'Analiza ahora': 'Analyze now',
    'Siguiente paso': 'Next step',
    'Objeciones': 'Objections',
    'Resumen': 'Summary',
    'Recordatorios': 'Reminders',
    'Cierra reunión': 'Close meeting',
    'Enviar': 'Send',
    'La respuesta aparece en el cuadro': 'The answer appears in the box',
    '«Consejo del copiloto»': '«Copilot tip»',
    'Recordatorios detectados': 'Detected reminders',
    'Aún no hay ninguno.': 'None yet.',
    'Aún no hay ninguno. Cuando alguien se comprometa a algo con fecha, podrás agregarlo a tu calendario con un toque.': 'None yet. When someone commits to something with a date, you can add it to your calendar with one tap.',
    'Ajustes': 'Settings',
    'Mi reunión': 'My meeting',
    'Mis perfiles guardados': 'My saved profiles',
    'Guardar como perfil': 'Save as profile',
    'Borrar este perfil': 'Delete this profile',
    'Guardar': 'Save',
    'Cancelar': 'Cancel',
    '¿Qué tipo de reunión es?': 'What kind of meeting is it?',
    '¿Qué quieres lograr?': 'What do you want to achieve?',
    'Cuéntale sobre ti o lo que ofreces': 'Tell it about yourself or what you offer',
    'Enfoque': 'Approach',
    'Descubrir: entender a la otra persona antes de proponer': 'Discover: understand the other person before proposing',
    'Cerrar: llevar la conversación a un acuerdo concreto': 'Close: bring the conversation to a concrete agreement',
    '✓ La IA te la da tu empresa': '✓ Your company provides the AI',
    '✓ Usas la IA de COLLIX': '✓ You use COLLIX\'s AI',
    'Antes de empezar: avisa a los participantes': 'Before you start: tell the participants',
    '📋 Copiar el aviso': '📋 Copy the notice',
    'Ya avisé · Empezar': 'I told them · Start',
    'Cancelar': 'Cancel',
    'Siempre aviso a los participantes: no volver a preguntar': 'I always tell participants: don\'t ask again',
    'COLLIX está escuchando': 'COLLIX is listening',
    'COLLIX está escuchando en otra ventana': 'COLLIX is listening in another window',
    '⏸ Pausar': '⏸ Pause',
    '🏁 Terminar': '🏁 Finish',
    'Detener allá': 'Stop there',
    'Privacidad': 'Privacy',
    'Términos de uso': 'Terms of use',
    'Política de privacidad': 'Privacy policy',
    'Prefiero usar mi propia clave': 'I prefer to use my own key',
    'Proveedor': 'Provider',
    'Crea tu clave aquí:': 'Create your key here:',
    'Tu clave (API key)': 'Your key (API key)',
    'Cómo escuchar la reunión': 'How to listen to the meeting',
    'Automático (recomendado)': 'Automatic (recommended)',
    'Subtítulos con nombres (necesita la extensión)': 'Captions with names (needs the extension)',
    'Audio de la pestaña (sin nombres)': 'Tab audio (no names)',
    'Micrófono (reunión presencial, tú marcas quién habla)': 'Microphone (in-person meeting, you mark who speaks)',
    'Empezar a escuchar': 'Start listening',
    'Habla el cliente (C)': 'Client speaking (C)',
    'Hablo yo (Y)': 'I am speaking (Y)',
    '¿Cuándo te doy un consejo?': 'When should I give you a tip?',
    'Solo cuando se diga algo importante (cifras, precios, fechas, preguntas, objeciones)': 'Only when something important is said (figures, prices, dates, questions, objections)',
    'Siempre, cada cierto número de palabras': 'Always, every certain number of words',
    'Cada cuántas palabras reviso lo que se dice': 'How many words before I review what is said',
    '15 palabras (muy seguido)': '15 words (very often)',
    '25 palabras': '25 words',
    '40 palabras': '40 words',
    'Pausa para sugerir cuando dejan de hablar': 'Pause before suggesting when they stop talking',
    'Historial en Google Sheets': 'History in Google Sheets',
    'No conectado.': 'Not connected.',
    'Desconectar este equipo': 'Disconnect this device',
    'Borrar mi cuenta del copiloto': 'Delete my copilot account',
    'Tu nombre en las reuniones:': 'Your name in meetings:',
    'automático': 'automatic',
    'Cambiar': 'Change',
    'Reunión actual:': 'Current meeting:',
    'Empezar una reunión nueva': 'Start a new meeting',
    'Ver mi historial': 'See my history',
    'Se abre tu Google Sheets': 'Opens your Google Sheets',
    'Transcripción completa': 'Full transcript',
    'Todo lo que se habló, de inicio a fin': 'Everything that was said, start to finish',
    'Pregúntale a tu IA': 'Ask your AI',
    'Sobre la reunión o lo que sea': 'About the meeting or anything',
    '💬 Pregúntale a tu IA': '💬 Ask your AI',
    'Borrar conversación': 'Clear conversation',
    'Tu IA ya conoce lo que se está hablando en la reunión. Puede buscar en internet y hacer gráficos.': 'Your AI already knows what is being discussed in the meeting. It can search the internet and make charts.',
    'Resume lo que llevamos': 'Summarize what we have so far',
    '¿Qué le preocupa al cliente?': 'What worries the client?',
    '¿Qué debería preguntar ahora?': 'What should I ask now?',
    'Busca precios de la competencia y hazme un gráfico': 'Look up competitor prices and make me a chart',
    'Puede buscar en internet (decide sola cuándo)': 'It can search the internet (decides by itself when)',
    '📝 Transcripción completa ·': '📝 Full transcript ·',
    'Copiar todo': 'Copy all',
    'Descargar': 'Download',
    'Ver en mi Sheets': 'See in my Sheets',
    'Todo lo que se dijo en esta reunión, de principio a fin. También se guarda en tu Google Sheets, en la pestaña «Transcripción».': 'Everything said in this meeting, start to finish. It is also saved in your Google Sheets, in the «Transcripción» tab.',
    'Venta': 'Sale',
    'Entrevista de trabajo': 'Job interview',
    'Negociación': 'Negotiation',
    'Clase o estudio': 'Class or study',
    'Reunión de equipo': 'Team meeting',
    'Otra': 'Other',
    'Escribe el tipo:': 'Type it:',
    '(opcional)': '(optional)',
    'Atrás': 'Back',
    'Siguiente': 'Next',
    'Cerrar la guía': 'Close the guide',
    'Tus reuniones guardadas, como documentos': 'Your saved meetings, as documents',
    'Abrir la guía de inicio': 'Open the start guide',
    'Tu historial se guarda en tu propio Google Sheets': 'Your history is saved in your own Google Sheets',
    'Micrófono': 'Microphone',
    'Perfil de reunión guardado': 'Saved meeting profile',
    'Idioma de la reunión': 'Meeting language',
    '¿En qué idioma es la reunión?': 'What language is the meeting in?',
    'Detiene la escucha, analiza toda la reunión y la guarda en tu Google Sheets': 'Stops listening, analyzes the whole meeting and saves it in your Google Sheets',
    'Elige reuniones pasadas para que el copiloto las tenga en cuenta': 'Choose past meetings for the copilot to take into account',
    'Buscar reunión…': 'Search meeting…',
    'Buscar reunión pasada': 'Search past meeting',
    'Participantes': 'Participants',
    'Análisis de la reunión': 'Meeting analysis',
    'Cuéntale tu situación': 'Tell it your situation',
    'Configura tu IA': 'Set up your AI',
    'Lo que se escucha': 'What is being said',
    'Borra esta conversación de la pantalla y el copiloto la olvida': 'Clears this conversation from the screen and the copilot forgets it',
    'Pregúntale a tu IA… sobre la reunión o lo que sea': 'Ask your AI… about the meeting or anything',
    'O escribe lo que se dijo': 'Or type what was said',
    'Escribe tu pregunta… (Enter para enviar)': 'Type your question… (Enter to send)',
    'Tu pregunta': 'Your question',
    'Quién habla': 'Who is speaking',
    'Accesos rápidos': 'Shortcuts',
    'Revisando:': 'Reviewing:',
    '· consejo solo si es importante': '· tip only if important',
    'Usa Chrome o Edge': 'Use Chrome or Edge',
    'Este navegador no puede escuchar': 'This browser cannot listen',
    'Sin permiso de micrófono': 'No microphone permission',
    'Voz: reconectando…': 'Voice: reconnecting…',
    'Escuchando… tocar para detener': 'Listening… tap to stop',
    'Escuchando… toca para pausar': 'Listening… tap to pause',
    '⏸ Pausar · Escuchando…': '⏸ Pause · Listening…',
    '¿Terminar la reunión? Toca otra vez': 'Finish the meeting? Tap again',
    '▶ Seguir con la reunión': '▶ Continue the meeting',
    '⏸ En pausa · la reunión sigue abierta': '⏸ Paused · the meeting is still open',
    'Tu voz: activada (tocar para apagar)': 'Your voice: on (tap to turn off)',
    'Subtítulos ·': 'Captions ·',
    'reunión': 'meeting',
    'Reunión + micrófono': 'Meeting + microphone',
    'Reunión conectada': 'Meeting connected',
    'Al tocar Empezar pongo los subtítulos de Meet, Zoom o Teams en': 'When you tap Start I set the Meet, Zoom or Teams captions to',
    'Elige abajo el idioma: al tocar Empezar pongo los subtítulos de Meet, Zoom o Teams en ese idioma. Verás todo traducido al español y tu frase sugerida en el idioma del cliente.': 'Choose the language below: when you tap Start I set the Meet, Zoom or Teams captions to that language.',
    'Toca «Escuchando… tocar para detener» y luego Empezar para aplicar el cambio.': 'Tap «Listening… tap to stop» and then Start to apply the change.',
    'Detenido.': 'Stopped.',
    'Abre tu reunión (Meet, Zoom web o Teams web) con los subtítulos activados y toca Empezar. El copiloto sabrá quién habla.': 'Open your meeting (Meet, Zoom web or Teams web) and tap Start. The copilot will know who is speaking.',
    'Falta la extensión del Copiloto para leer los subtítulos. Instálala o cambia el modo en Ajustes.': 'The Copilot extension is needed to read captions. Install it or change the mode in Settings.',
    'Escuchar la reunión': 'Listen to the meeting',
    'Desconectado de la reunión.': 'Disconnected from the meeting.',
    'La reunión dejó de compartirse.': 'The meeting stopped being shared.',
    'Reunión conectada… tocar para desconectar': 'Meeting connected… tap to disconnect',
    'Ya lo cambié': 'I already changed it',
    'Cambié a subtítulos con nombres.': 'Switched to captions with names.',
    'Subtítulos activos… tocar para detener': 'Captions on… tap to stop',
    'Extensión instalada. Entra a tu reunión y toca «Empezar»: yo activo los subtítulos por ti. Cada idea saldrá con el nombre de quien habló.': 'Extension installed. Join your meeting and tap «Start»: I turn on the captions for you. Each idea will show the name of who said it.',
    'Esperando subtítulos… los activo yo en unos segundos.': 'Waiting for captions… I will turn them on in a few seconds.',
    'Esperando subtítulos… En la pestaña de la reunión activa los subtítulos (CC). Si ya estaba abierta antes de instalar la extensión, recárgala (F5).': 'Waiting for captions… In the meeting tab turn on captions (CC). If it was open before installing the extension, reload it (F5).',
    'Eres tú: se anota como YO': 'This is you: noted as ME',
    'Toca si eres tú': 'Tap if this is you',
    '(transcribiendo…)': '(transcribing…)',
    'Todavía no hay conversación: toca Empezar y, cuando alguien hable, vuelve a intentarlo.': 'No conversation yet: tap Start and, when someone speaks, try again.',
    'Reunión nueva lista. El historial anterior quedó guardado en tu Google Sheets.': 'New meeting ready. The previous history was saved in your Google Sheets.',
    'Conversación borrada. Lo que se diga desde ahora empieza de cero.': 'Conversation cleared. What is said from now on starts from zero.',
    'En cola…': 'Queued…',
    'Aquí se irán mostrando los análisis de esta reunión. Al recargar la página empieza limpio (todo queda guardado en tu Google Sheets).': 'The analyses of this meeting will appear here. Reloading the page starts clean (everything stays saved in your Google Sheets).',
    'Analizando…': 'Analyzing…',
    'Escuchando (sin servidor)': 'Listening (no server)',
    'Sin conexión con el servidor': 'No connection to the server',
    'El servidor no devolvió texto.': 'The server returned no text.',
    'Traducción:': 'Translation:',
    'No se analizó (frase corta).': 'Not analyzed (short phrase).',
    'No se analizó:': 'Not analyzed:',
    '✓ Listo: mira «Consejo del copiloto» →': '✓ Done: see «Copilot tip» →',
    'Agregar a:': 'Add to:',
    'DI AHORA': 'SAY NOW',
    'PREGUNTA AHORA': 'ASK NOW',
    'PREGUNTA ABIERTA': 'OPEN QUESTION',
    'ALERTA': 'ALERT',
    'TRADUCCION': 'TRANSLATION',
    'LECTURA': 'READING',
    'VALIDA': 'VALIDATE',
    'SIGUIENTE PASO': 'NEXT STEP',
    'CAMBIO DE ESTRATEGIA': 'CHANGE OF STRATEGY',
    'ALTERNATIVA': 'ALTERNATIVE',
    'CALIFICACION': 'QUALIFICATION',
    'RECORDATORIO GUARDADO': 'REMINDER SAVED',
    'Ver detalle': 'See details',
    'Volver a conectar': 'Connect again',
    'Conectar otra cuenta': 'Connect another account',
    'Cada análisis se guarda solo en tu cuenta': 'Each analysis is saved only in your account',
    'No conectado: tu historial no se guarda en Sheets.': 'Not connected: your history is not saved in Sheets.',
    '✓ El copiloto ya conoce tu situación. Puedes cambiarla cuando quieras.': '✓ The copilot already knows your situation. You can change it anytime.',
    '— Sin perfil —': '— No profile —',
    'Aún no tienes perfiles guardados': 'You have no saved profiles yet',
    'Guardar los cambios': 'Save changes',
    'Elige un perfil para llenar todo de una vez.': 'Choose a profile to fill everything at once.',
    'Usado este mes:': 'Used this month:',
    'Recomendado:': 'Recommended:',
    '✓ Clave guardada en este equipo.': '✓ Key saved on this device.',
    'línea': 'line',
    'líneas': 'lines',
    'Todavía no hay nada. Cuando empiece la reunión, aquí aparecerá todo lo que se diga.': 'Nothing yet. When the meeting starts, everything said will appear here.',
    'No se pudo copiar': 'Could not copy',
    'Ver los datos en tabla': 'See the data as a table',
    'Gráfico': 'Chart',
    '👋 Hola. Pregúntame lo que quieras sobre tu reunión: un resumen, qué responder, o algo que deba buscar en internet.': '👋 Hi. Ask me anything about your meeting: a summary, what to answer, or something to look up on the internet.',
    'Pensando… (si hace falta, busco en internet)': 'Thinking… (I search the internet if needed)',
    'Pensando…': 'Thinking…',
    'Fuentes:': 'Sources:',
    'Todavía no hay conversación. Toca "Empezar" y, cuando alguien hable, te propongo una pregunta.': 'No conversation yet. Tap "Start" and, when someone speaks, I will suggest a question.',
    'Quitar la relación': 'Remove the link',
    'Cargando…': 'Loading…',
    'No se pudo cargar.': 'Could not load.',
    'No hay reuniones con esa búsqueda.': 'No meetings match that search.',
    'reuniones pasadas': 'past meetings',
    'Todavía no hay conversación para analizar.': 'There is no conversation to analyze yet.',
    'Conecta tu cuenta de Google para guardar el análisis en tu Sheets.': 'Connect your Google account to save the analysis in your Sheets.',
    'Analizando toda la reunión… (puede tardar unos segundos)': 'Analyzing the whole meeting… (it may take a few seconds)',
    '✓ Guardado en Mis reuniones': '✓ Saved in My meetings',
    '⚠️ No llegó al servidor. Revisa tu internet y vuelve a intentar.': '⚠️ It did not reach the server. Check your internet and try again.',
    '⚠️ No llegó al servidor.': '⚠️ It did not reach the server.',
    'Pendiente:': 'Pending:',
    '✓ Guardado.': '✓ Saved.',
    'empezar una nueva': 'start a new one',
    'Resumen ejecutivo': 'Executive summary',
    'Quién habló': 'Who spoke',
    'Temas tratados': 'Topics discussed',
    'Puntos importantes': 'Key points',
    'Cifras y datos': 'Figures and data',
    'Acuerdos y compromisos': 'Agreements and commitments',
    'Riesgos': 'Risks',
    'Próximos pasos': 'Next steps',
    'Tono': 'Tone',
    'Resultado': 'Result',
    'Recomendaciones': 'Recommendations',
    "consejos solo cuando los pidas": "tips only when you ask",
    "Escuchando ·": "Listening ·",
    "Abre los ajustes del copiloto": "Opens the copilot settings",
    "⚙️ Ajustes": "⚙️ Settings",
    "Reunión nueva: empieza en limpio.": "New meeting: it starts clean.",
    "📋 Copiar": "📋 Copy",
    "✓ Copiado": "✓ Copied",
    "Aún no hay nada": "Nothing yet",
    "Copia toda la transcripción hasta ahora, con nombres y horas": "Copies the whole transcript so far, with names and times",
    "Automáticos: no": "Automatic: off",
    "Automáticos: sí": "Automatic: on",
    "Encendido: te doy un consejo cuando se dice algo importante. Apagado: solo cuando tú me lo pides.": "On: I give you a tip when something important is said. Off: only when you ask.",
    "Escuchando:": "Listening:",
    "· consejos solo cuando los pidas": "· tips only when you ask",
    'Consejos automáticos apagados: toca «💡 Dame un consejo ahora» o pregúntame abajo. Para recibirlos solos, enciende «Automáticos».': 'Automatic tips are off: tap «💡 Give me a tip now» or ask me below. To get them by themselves, turn on «Automatic».',
    'Los consejos salen solos cuando se dice algo importante (una cifra, un precio, una fecha, una pregunta o una objeción). También puedes pedir uno o preguntarme abajo.': 'Tips show up by themselves when something important is said (a figure, a price, a date, a question or an objection). You can also ask for one or ask me below.',
    'Consejos: ': 'Tips: ',
    "Toca \"Empezar\" cuando inicie tu reunión. Los consejos automáticos están apagados: cuando quieras uno, toca «💡 Dame un consejo ahora» o pregúntame abajo. Para recibirlos solos cuando pase algo importante, enciende «Automáticos».": "Tap \"Start\" when your meeting begins. Automatic tips are off: when you want one, tap «💡 Give me a tip now» or ask me below. To get them by themselves when something important happens, turn on «Automatic».",
    "✓ Reunión analizada y guardada. Cuando empiece la siguiente, toca «Empezar»: empieza en limpio.": "✓ Meeting analyzed and saved. When the next one starts, tap «Start»: it starts clean.",
    "Escuchando… (consejos automáticos apagados: toca «Dame un consejo ahora» cuando quieras uno).": "Listening… (automatic tips off: tap «Give me a tip now» whenever you want one).",
    "Ver los subtítulos dentro de la reunión": "Show captions inside the meeting",
    "(apagado: la llamada se ve completa y el copiloto igual los lee)": "(off: the call is shown full size and the copilot still reads them)",
    "Conectar cuenta": "Connect account",
    "conectar tu cuenta (Google u Outlook)": "connect your account (Google or Outlook)",
    "de Google u Outlook": "with Google or Outlook",
    "de Google": "with Google",
    "Para empezar, conecta tu cuenta": "To start, connect your account",
    "Entra con Google o con Outlook (Microsoft)": "Sign in with Google or Outlook (Microsoft)",
    "Tu historial se guarda en Mis reuniones": "Your history is saved in My meetings",
    "Conecta tu cuenta": "Connect your account",
    "Elige con qué cuenta entras. Solo se hace una vez.": "Choose which account to sign in with. Only once.",
    "Con Google (Gmail):": "With Google (Gmail):",
    "tu historial se guarda en tu propio Google Sheets y en «Mis reuniones».": "your history is saved in your own Google Sheets and in «My meetings».",
    "Con Outlook / Microsoft": "With Outlook / Microsoft",
    "(Hotmail, Outlook o el correo de tu empresa): tu historial se guarda en «Mis reuniones».": "(Hotmail, Outlook or your company email): your history is saved in «My meetings».",
    "👉 En la ventana de Microsoft, elige tu cuenta y toca": "👉 In the Microsoft window, choose your account and tap",
    "«Aceptar»": "«Accept»",
    ". Si es una cuenta de empresa y sale": ". If it is a company account and you see",
    "«Se necesita aprobación del administrador»": "«Admin approval required»",
    ", pide a tu área de sistemas que apruebe el Copiloto (una sola vez).": ", ask your IT team to approve the Copilot (only once).",
    "Conecta tu cuenta de Google": "Connect your Google account",
    "Entrar con Microsoft (Outlook)": "Sign in with Microsoft (Outlook)",
    "¿Usas Outlook? Entrar con Microsoft": "Use Outlook? Sign in with Microsoft",
    "Entrar con Microsoft": "Sign in with Microsoft",
    "¿Usas Outlook? Entra con Microsoft: tus reuniones se guardan en «Mis reuniones».": "Use Outlook? Sign in with Microsoft: your meetings are saved in «My meetings».",
    "Tu cuenta (Microsoft)": "Your account (Microsoft)",
    "Ver en Mis reuniones": "See in My meetings",
    "Se abre Mis reuniones": "Opens My meetings",
    "Entrando con Microsoft… (termina en la ventana que se abrió)": "Signing in with Microsoft… (finish in the window that opened)",
    "Desconectado en este equipo.": "Disconnected on this device.",
    "Cuenta borrada del copiloto.": "Account deleted from the copilot.",
    "📝 Resumen previo": "📝 Pre-meeting summary",
    "📝 Resumen previo para tu reunión": "📝 Pre-meeting summary",
    "📝 Listo y ver resumen previo": "📝 Done and see summary",
    "Lee lo importante de esas reuniones antes de empezar": "Read the key points of those meetings before you start",
    ". Por voz también puedes decir \"copiloto resumen\" o \"copiloto cierra reunión\".": ". By voice you can also say \"copiloto resumen\" or \"copiloto cierra reunión\".",
    "· cuéntale al copiloto tu situación para que sus consejos sean para ti": "· tell the copilot your situation so its tips are for you",
    "Cuando llenes tu reunión, guárdala como perfil para reutilizarla.": "When you fill in your meeting, save it as a profile to reuse it.",
    "Tu IA": "Your AI",
    "· el copiloto usa tu propia cuenta de IA (tu clave se guarda solo en este equipo)": "· the copilot uses your own AI account (your key is saved only on this device)",
    "El copiloto usa tu propia cuenta de IA (Groq es gratis). Elige tu proveedor y pega tu clave; es una sola vez.": "The copilot uses your own AI account (Groq is free). Choose your provider and paste your key; only once.",
    "Modelo (opcional, déjalo vacío para usar el recomendado)": "Model (optional, leave empty to use the recommended one)",
    "Controles del micrófono (reunión presencial)": "Microphone controls (in-person meeting)",
    "El micrófono no distingue voces: tú marcas quién habla con los botones o las teclas C y Y. Pon la laptop en el centro de la mesa.": "The microphone cannot tell voices apart: you mark who speaks with the buttons or the C and Y keys. Put the laptop in the middle of the table.",
    "Micrófono: marca quién habla, porque el micrófono no distingue voces.": "Microphone: mark who speaks, because the microphone cannot tell voices apart.",
    "Micrófono: marca quién habla, porque el micrófono no distingue voces. Con la tecla C o Y cambias sin tocar el mouse. El consejo sale solo, no hace falta detener el audio.": "Microphone: mark who speaks, because the microphone cannot tell voices apart. Use the C or Y key to switch without the mouse. The tip appears by itself; no need to stop the audio.",
    "Dirección del servidor del copiloto (no la cambies salvo que te lo pidan)": "Copilot server address (do not change it unless asked)",
    "Cada cuánto se transcribe el audio de la reunión": "How often the meeting audio is transcribed",
    "Idioma del micrófono (las reuniones por audio o subtítulos detectan cualquier idioma)": "Microphone language (audio or caption meetings detect any language)"
  };

  // Textos que llevan datos adentro (nombres, números, horas)
  var PATRONES = [
    [/^Leyendo subtítulos de (.+?) · (\d+) personas?\.$/, function (m) { return 'Reading ' + m[1] + ' captions · ' + m[2] + (m[2] === '1' ? ' person.' : ' people.'); }],
    [/^Servidor OK · (.+)$/, 'Server OK · $1'],
    [/^(\d+) líneas?$/, function (m) { return m[1] + (m[1] === '1' ? ' line' : ' lines'); }],
    [/^Tu IA está al límite por un momento; reintento en (.+)$/, 'Your AI is at its limit for a moment; retrying in $1'],
    [/^Esperando a tu IA \((.+)$/, 'Waiting for your AI ($1'],
    [/^No llegó al servidor \((.+)$/, 'It did not reach the server ($1'],
    [/^Reunión nueva · (.+)$/, 'New meeting · $1'],
    [/^Reunión · (.+)$/, 'Meeting · $1'],
    [/^Transcripción · (.+)$/, 'Transcript · $1'],
    [/^⏳ Preparando (.+?)… sale en «Consejo de COLLIX» →$/, function (m) {
      var q = { 'el análisis': 'the analysis', 'el siguiente paso': 'the next step', 'las objeciones': 'the objections', 'los recordatorios': 'the reminders', 'el cierre de la reunión': 'the meeting wrap-up' };
      return '⏳ Preparing ' + (q[m[1]] || m[1]) + '… it shows in «Copilot tip» →';
    }],
    [/^Sigues en la misma reunión \((.+)$/, 'You are still in the same meeting ($1'],
    [/^✓ Conectado como (.+)$/, '✓ Connected as $1'],
    [/^Paso (\d) de (\d)$/, 'Step $1 of $2'],
    [/^Empezó otra reunión \((entraste a otra llamada|pasaron más de 15 minutos sin hablar)\)\. La anterior se está guardando sola en «Mis reuniones»; esta empieza en limpio\.$/, function (m) { return 'Another meeting started (' + (m[1].indexOf('llamada') >= 0 ? 'you joined another call' : 'more than 15 minutes without talking') + '). The previous one is being saved by itself in «My meetings»; this one starts clean.'; }],
    [/^✓ La reunión anterior \((\d+) líneas?\) se guardó sola en Mis reuniones\.$/, '✓ The previous meeting ($1 lines) was saved by itself in My meetings.'],
    [/^Conectado con Microsoft \((.+)\)\. Cada análisis se guarda en «Mis reuniones»\. ?$/, 'Connected with Microsoft ($1). Each analysis is saved in «My meetings». '],
    [/^Cada análisis se guarda solo en tu cuenta (\S+)\. ?(.*)$/, function (m) { var r = traducir(m[2] || ''); return 'Each analysis is saved only in your account ' + m[1] + '.' + (m[2] ? ' ' + (r || m[2]) : ''); }]
  ];

  function traducir(t) {
    var limpio = t.replace(/\s+/g, ' ').trim();
    if (!limpio) return null;
    if (Object.prototype.hasOwnProperty.call(EN, limpio)) return t.replace(limpio, EN[limpio]);
    for (var i = 0; i < PATRONES.length; i++) {
      var m = limpio.match(PATRONES[i][0]);
      if (m) {
        var r = typeof PATRONES[i][1] === 'function' ? PATRONES[i][1](m) : limpio.replace(PATRONES[i][0], PATRONES[i][1]);
        return t.replace(limpio, r);
      }
    }
    return null;
  }

  // Lo que dicen las personas y lo que escribe la IA no se toca (solo la interfaz)
  var NO_TOCAR = '#turnos, #txLista, .burbuja, .v, .parrafo, #anTexto, script, style, textarea, [data-sin-traducir]';
  var originales = new WeakMap();      // nodo -> texto en español (para volver al español)
  var puestos = new WeakMap();         // nodo -> texto en inglés que puse yo (para ignorar mi propio cambio)
  var atribOrig = new WeakMap();       // elemento -> { atributo: texto en español }
  var ATRIBUTOS = ['placeholder', 'aria-label', 'title'];
  var activo = false, observador = null, aplicando = false;

  function enProtegido(n) { var e = n.nodeType === 1 ? n : n.parentElement; return !!(e && e.closest(NO_TOCAR)); }
  function hacerTexto(n) {
    if (enProtegido(n)) return;
    var orig = originales.has(n) ? originales.get(n) : n.nodeValue;
    var tr = traducir(orig);
    if (tr !== null && n.nodeValue !== tr) { originales.set(n, orig); puestos.set(n, tr); n.nodeValue = tr; }
  }
  function hacerAtributos(e) {
    if (enProtegido(e)) return;
    ATRIBUTOS.forEach(function (a) {
      if (!e.hasAttribute(a)) return;
      var guard = atribOrig.get(e) || {};
      var orig = guard[a] !== undefined ? guard[a] : e.getAttribute(a);
      var tr = traducir(orig);
      if (tr !== null && e.getAttribute(a) !== tr) { guard[a] = orig; guard['_' + a] = tr; atribOrig.set(e, guard); e.setAttribute(a, tr); }
    });
  }
  function recorrer(raiz) {
    if (!raiz) return;
    if (raiz.nodeType === 3) { hacerTexto(raiz); return; }
    if (raiz.nodeType !== 1 && raiz.nodeType !== 9) return;
    if (raiz.nodeType === 1) hacerAtributos(raiz);
    var w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    var n;
    while ((n = w.nextNode())) { if (n.nodeType === 3) hacerTexto(n); else hacerAtributos(n); }
  }
  function volverEspanol() {
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    var n;
    while ((n = w.nextNode())) {
      if (n.nodeType === 3 && originales.has(n)) { n.nodeValue = originales.get(n); originales.delete(n); }
      if (n.nodeType === 1 && atribOrig.has(n)) { var g = atribOrig.get(n); Object.keys(g).forEach(function (a) { if (a.charAt(0) !== '_') n.setAttribute(a, g[a]); }); atribOrig.delete(n); }
    }
  }

  window.CopilotoIdiomaUI = {
    traducir: traducir,
    poner: function (idioma) {
      var en = idioma === 'en';
      if (en === activo) return;
      activo = en;
      document.documentElement.lang = en ? 'en' : 'es';
      if (en) {
        recorrer(document.body);
        observador = new MutationObserver(function (cambios) {
          if (aplicando) return;
          aplicando = true;
          try {
            cambios.forEach(function (c) {
              if (c.type === 'characterData') {
                if (puestos.get(c.target) === c.target.nodeValue) return;   // fue mi propio cambio
                originales.delete(c.target);        // el texto lo cambió la app: es el nuevo original
                hacerTexto(c.target);
              } else if (c.type === 'attributes') {
                var g = atribOrig.get(c.target);
                if (g && g['_' + c.attributeName] === c.target.getAttribute(c.attributeName)) return;   // fue mi propio cambio
                if (g) delete g[c.attributeName];
                hacerAtributos(c.target);
              } else c.addedNodes.forEach(recorrer);
            });
          } finally { aplicando = false; }
        });
        observador.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATRIBUTOS });
      } else {
        if (observador) observador.disconnect();
        observador = null;
        volverEspanol();
      }
    }
  };
})();
