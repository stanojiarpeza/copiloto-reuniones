'use strict';
// Logica del copiloto: la misma de los nodos de codigo del flujo de n8n v10.4, paso por paso.
// Cada funcion es pura (no habla con la base ni con la IA) para poder probarla sola.
const P = require('./prompts');
const F = require('./fechas');
const { peticionIA } = require('./externos');

// ===== CONFIGURACION (antes en el nodo "Registrar turno") =====
const ENFOQUE = 'descubrimiento';
const OBJETIVOS = {
  descubrimiento: 'Descubrir las necesidades del cliente, validar que entendi bien su problema y calificar la oportunidad (necesidad, presupuesto, decisor y plazo) antes de proponer nada',
  cierre: 'Cerrar la venta de un servicio de software y acordar una demo o una compra'
};
const MIN_PALABRAS = 3;         // minimo de palabras del CLIENTE para analizar
const TURNOS_RECIENTES = 4;     // turnos literales que ve el copiloto en vivo
const MAX_CARACTERES = 8000;    // limite de la transcripcion guardada por reunion
const CORTO_PALABRAS = 4;       // un turno del cliente de 4 palabras o menos cuenta como "corto"
const TURNOS_CORTOS_RIESGO = 3; // turnos cortos seguidos que activan la alerta de silencio
const FRASE_EN_IDIOMA_CLIENTE = false;

function normalizar(s) {
  return String(s || '').replace(/(\d)[.,](?=\d{3}\b)/g, '$1').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// Chino, japones y coreano no separan palabras con espacios: se cuentan por caracteres
const CJK = /[぀-ヿ㐀-鿿가-힯]/g;
function contarPalabras(s) {
  const n = (s.match(CJK) || []).length;
  const resto = s.replace(CJK, ' ').split(/\s+/).filter(Boolean).length;
  return resto + Math.ceil(n / 2);
}

function textoRecordatorios(lista) {
  if (!lista.length) return 'ninguno';
  return lista.map(function (x, i) { return (i + 1) + '. ' + x.accion + ' | responsable: ' + x.responsable + ' | fecha: ' + x.fecha; }).join('\n');
}

/* ---------- Registrar turno ----------
   entrada = lo que manda la app { sessionId, chatInput, metadata: { ia, perfil, appToken } }
   fila    = { email, sesion, uso_hoy } leido de Supabase (o de la memoria del servidor)
   cfg     = { permitirSinCuenta, limiteDiario } */
function registrar(entrada, fila, cfg) {
  const metadata = entrada.metadata || {};
  const perfilApp = metadata.perfil || {};
  const ENFOQUE_FINAL = (perfilApp.enfoque === 'cierre' || perfilApp.enfoque === 'descubrimiento') ? perfilApp.enfoque : ENFOQUE;
  const ESCENARIO = String(perfilApp.escenario || '').trim() || 'Venta';
  const OBJETIVO = String(perfilApp.objetivo || '').trim() || OBJETIVOS[ENFOQUE_FINAL] || OBJETIVOS.descubrimiento;
  const CONTEXTO = String(perfilApp.contexto || '').trim() || 'No se indico contexto. Si falta informacion, pidela en una linea.';
  const ESTILO = String(perfilApp.estilo || '').trim() || 'consultivo, curioso, amable y seguro';

  fila = fila || {};
  const email = fila.email || '';
  const sessionId = entrada.sessionId || 'sin-sesion';
  const texto = String(entrada.chatInput || '').trim();
  const normal = normalizar(texto).replace(/[.!?¿¡]/g, '').trim();

  // reunion cerrada = empieza de cero; una reunion de otra persona nunca se lee
  const s = (fila.sesion && fila.sesion.estado !== 'cerrada' && (!fila.sesion.email || fila.sesion.email === email)) ? fila.sesion : null;
  const est = {
    transcripcion: (s && Array.isArray(s.transcripcion)) ? s.transcripcion.slice() : [],
    turnosCliente: (s && s.turnos_cliente) || 0,
    cortosSeguidos: (s && s.cortos_seguidos) || 0,
    analisis: (s && s.analisis) || 0,
    recordatorios: (s && Array.isArray(s.recordatorios)) ? s.recordatorios.slice() : [],
    estado: 'activa'
  };

  const comun = {
    sessionId: sessionId,
    email: email,
    est: est,
    sugerencias: (s && Array.isArray(s.sugerencias)) ? s.sugerencias : [],
    enfoque: ENFOQUE_FINAL,
    escenario: ESCENARIO,
    objetivo: OBJETIVO,
    contexto: CONTEXTO,
    estilo: ESTILO,
    // La app la activa cuando la reunion es en otro idioma o en varios (selector "Idioma de la reunion")
    fraseIdiomaCliente: (FRASE_EN_IDIOMA_CLIENTE || /^(otro|varios)$/.test(String(perfilApp.idioma || ''))) ? 'si' : 'no',
    // Reunión en otro idioma («Todos hablan otro idioma → Inglés, Italiano…»): los consejos se escriben en ese idioma
    respuestaIdioma: idiomaRespuestaDe(perfilApp),
    respuestaIngles: idiomaRespuestaDe(perfilApp) === 'en',
    minPalabras: MIN_PALABRAS,
    // "importante": el copiloto revisa cada idea, pero solo da consejo cuando pasa algo clave
    soloImportante: perfilApp.consejos === 'importante',
    // Consejos automáticos apagados (interruptor en la app): se anota, traduce y guarda compromisos, pero el consejo solo sale cuando la persona lo pide
    manual: perfilApp.autoConsejos === false,
    turnosRecientes: TURNOS_RECIENTES,
    recordatorios: textoRecordatorios(est.recordatorios),
    recordatorioNuevo: 'ninguno',
    alerta: 'ninguna',
    motivoRiesgo: '',
    idioma: 'es',
    nombreIdioma: 'espanol',
    traduccion: '',
    clasificar: false,
    listo: false,
    modo: 'en_vivo',
    chatInput: texto
  };

  // ===== Control de acceso y limite diario =====
  if (!email && !cfg.permitirSinCuenta) {
    return Object.assign({}, comun, { noGuardar: true, output: 'Para usar el copiloto, primero conecta tu cuenta de Google con el botón "Conectar con Google" (arriba). Es una sola vez.' });
  }
  const iaCfg = metadata.ia || {};
  if (!iaCfg.clave) {
    return Object.assign({}, comun, { noGuardar: true, output: 'Falta configurar tu IA: en Ajustes → Tu IA elige tu proveedor (Groq, Gemini, OpenAI o Claude) y pega tu clave.' });
  }
  const usoHoy = Number(fila.uso_hoy || 0);
  if (email && usoHoy >= cfg.limiteDiario && normal !== 'recordatorios') {
    return Object.assign({}, comun, { noGuardar: true, output: 'Llegaste al límite de ' + cfg.limiteDiario + ' análisis por hoy. Se reinicia a medianoche.' });
  }

  const comandos = {
    'analiza': 'en_vivo',
    'resumen': 'resumen',
    'objeciones': 'objeciones',
    'siguiente paso': 'siguiente',
    'que mas': 'que_mas',
    'cierra reunion': 'cierre',
    'cierra la reunion': 'cierre',
    'cerrar reunion': 'cierre'
  };

  // 1) Comando "recordatorios": responde directo, sin IA
  if (normal === 'recordatorios') {
    return Object.assign({}, comun, { output: 'Recordatorios de la reunion:\n' + textoRecordatorios(est.recordatorios) });
  }

  // 2) Otros comandos
  const modoComando = comandos[normal];
  if (modoComando) {
    if (est.transcripcion.length === 0) {
      return Object.assign({}, comun, { output: 'Todavia no hay conversacion registrada. Escribe primero lo que dijo el cliente.' });
    }
    est.analisis = (est.analisis || 0) + 1;
    const salida = Object.assign({}, comun, {
      listo: true,
      modo: modoComando,
      numeroAnalisis: est.analisis,
      recientes: est.transcripcion.slice(-TURNOS_RECIENTES).join('\n'),
      transcripcion: est.transcripcion.join('\n')
    });
    if (modoComando === 'cierre') {
      // reunion terminada: se marca cerrada y se borra la transcripcion guardada (el resumen ya se armo)
      salida.est = { transcripcion: [], turnosCliente: 0, cortosSeguidos: 0, analisis: est.analisis, recordatorios: [], estado: 'cerrada' };
    }
    return salida;
  }

  // 3) Mensaje normal: puede traer varias lineas "YO: ..." / "CLIENTE: ..."
  const lineas = texto.split(/\n+/).map(function (l) { return l.trim(); }).filter(Boolean);
  const turnos = [];
  lineas.forEach(function (l) {
    const mm = l.match(/^\s*(yo|cliente)\s*:\s*([\s\S]*)$/i);
    const et = mm ? mm[1].toUpperCase() : 'CLIENTE';
    const cu = (mm ? mm[2] : l).trim();
    if (cu) turnos.push({ etiqueta: et, cuerpo: cu });
  });
  if (!turnos.length) {
    return Object.assign({}, comun, { output: 'No recibi texto. Escribe lo que dijo la otra persona.' });
  }

  let silencio = false;
  let palabrasCliente = 0;
  turnos.forEach(function (t) {
    est.transcripcion.push(t.etiqueta + ': ' + t.cuerpo);
    if (t.etiqueta === 'CLIENTE') {
      const p = contarPalabras(t.cuerpo);
      palabrasCliente += p;
      est.turnosCliente += 1;
      if (p <= CORTO_PALABRAS) est.cortosSeguidos = (est.cortosSeguidos || 0) + 1;
      else est.cortosSeguidos = 0;
      if (est.cortosSeguidos >= TURNOS_CORTOS_RIESGO) { silencio = true; est.cortosSeguidos = 0; }
    }
  });
  while (est.transcripcion.join('\n').length > MAX_CARACTERES && est.transcripcion.length > 1) {
    est.transcripcion.shift();
  }

  const hayCliente = turnos.some(function (t) { return t.etiqueta === 'CLIENTE'; });
  const varios = turnos.length > 1;
  return Object.assign({}, comun, {
    clasificar: true,
    hablante: varios ? 'VARIOS (cada linea del TEXTO indica quien habla: YO o CLIENTE)' : turnos[0].etiqueta,
    hayCliente: hayCliente,
    lineas: turnos.length,
    textoCompromiso: varios ? turnos.map(function (t) { return t.etiqueta + ': ' + t.cuerpo; }).join('\n') : turnos[0].cuerpo,
    turnosNuevos: turnos, // para la transcripcion completa (pestaña "Transcripción" del Sheets)
    palabras: palabrasCliente,
    silencio: silencio,
    turnosCliente: est.turnosCliente
  });
}

/* ---------- Preparar clasificacion ---------- */
function prepararClasificacion(d, ia, ahoraMs) {
  let prompt = P.promptClasificacion(d, F.textoHoyLima(ahoraMs));
  if (d.soloImportante) prompt += P.IMPORTANTE;
  return peticionIA(ia, [{ role: 'user', content: prompt }], 700, 0.1);
}

/* ---------- Procesar turno ---------- */
// Palabras muy comunes del español que casi no existen en otros idiomas: si abundan, la frase es en español
// aunque traiga alguna palabra en inglés ("Yeah", "WhatsApp"). Evita que la IA "traduzca" español al inglés.
const PALABRAS_ES = new Set(('de la que el en y los se del las un por con una su para es al lo como mas pero sus le ya este si porque esta entre cuando muy sin sobre tambien me hasta hay donde quien desde todo nos durante todos uno les ni otros ese eso esto mi antes unos yo otro otra el tanto esa estos mucho nada cual poco ella estar estas algo nosotros mis tu te tus bueno ahi aqui pues entonces vamos tengo tiene tienes hacer puedo puede ver creo eh oye claro listo gracias hola usted ustedes nosotros estamos estoy esta').split(' '));
const PALABRAS_EN = new Set('the and is are you to of it that we for with this have be what can will my your do not on at but so they was were would could should i im its our there their about just yeah okay ok please thanks thank'.split(' '));
function pareceIngles(texto) {
  const ps = String(texto || '').toLowerCase().replace(/[^a-z' ]+/g, ' ').replace(/'/g, '').trim().split(/\s+/).filter(Boolean);
  if (ps.length < 3) return false;
  return ps.filter(function (w) { return PALABRAS_EN.has(w); }).length / ps.length >= 0.2;
}
const PALABRAS_EN_CORTAS = new Set('too very much sounds good great nice expensive cheap price sure yes right fine cool deal agree maybe later now how why when who where them cost budget contract send call meeting tomorrow today next week month'.split(' '));
// Frase de 2 palabras en inglés («Too expensive», «Sounds good»): tiene alguna palabra típica del inglés y ninguna del español
function pareceInglesCorto(texto) {
  const ps = String(texto || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z' ]+/g, ' ').replace(/'/g, '').trim().split(/\s+/).filter(Boolean);
  if (ps.length !== 2) return false;
  return ps.some(function (w) { return PALABRAS_EN.has(w) || PALABRAS_EN_CORTAS.has(w); }) && !ps.some(function (w) { return PALABRAS_ES.has(w); });
}
function pareceEspanol(texto) {
  const t = String(texto || '');
  if (/[ñ¿¡]/i.test(t)) return true;
  const ps = t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
  if (ps.length < 3) return false;
  const es = ps.filter(function (w) { return PALABRAS_ES.has(w); }).length;
  return es / ps.length >= 0.25;
}

const IDIOMAS = { es: 'espanol', en: 'ingles', zh: 'chino', ru: 'ruso', de: 'aleman', fr: 'frances', pt: 'portugues', it: 'italiano', ja: 'japones', ko: 'coreano', ar: 'arabe', hi: 'hindi', tr: 'turco', nl: 'neerlandes', pl: 'polaco', uk: 'ucraniano', sv: 'sueco', he: 'hebreo', vi: 'vietnamita', th: 'tailandes', id: 'indonesio' };

function procesarTurno(orig, resIA, ahoraMs) {
  const est = orig.est ? JSON.parse(JSON.stringify(orig.est)) : null;
  resIA = resIA || {};
  const bruto = String((resIA.choices && resIA.choices[0] && resIA.choices[0].message && resIA.choices[0].message.content) || resIA.text || resIA.output || '');
  let c = null;
  try {
    const mm = bruto.match(/\{[\s\S]*\}/);
    c = mm ? JSON.parse(mm[0]) : null;
  } catch (e) {
    c = null;
  }
  c = c || {}; // si la IA fallo, el turno sigue sin alerta ni compromiso

  // Falsas traducciones: una sola palabra ("copiloto." salía como inglés) o una "traducción" igual al original
  const sinMarcas = String(orig.textoCompromiso || '').replace(/\[[^\]]*\]/g, ' ').replace(/^[A-ZÁÉÍÓÚÑ ]{2,20}:/gm, ' ');
  const norm = function (x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); };
  const sinMarcasTrad = String(c.traduccion || '').replace(/\[[^\]]*\]/g, ' ');
  const parecido = function (a, b) {
    const pa = norm(a).split(' ').filter(Boolean), pb = new Set(norm(b).split(' ').filter(Boolean));
    if (!pa.length || !pb.size) return 0;
    return pa.filter(function (w) { return pb.has(w); }).length / Math.max(pa.length, pb.size);
  };
  // Una "traduccion" que repite casi lo mismo que se dijo no es traduccion (salia "[ingles]" en frases en espanol)
  // Con «Todos hablan español», solo se traduce si la frase claramente no es español (inglés evidente, otra escritura,
  // o la IA detecta otro idioma latino y la frase no parece español). Zoom a veces deforma palabras y la IA cree que es inglés.
  const iaIdioma = String(c.idioma || 'es').toLowerCase().slice(0, 2);
  const modoEspanol = orig.fraseIdiomaCliente !== 'si';
  const claramenteOtro = /[^\u0000-\u024F\s\p{P}\p{N}\p{S}]/u.test(sinMarcas) || pareceIngles(sinMarcas) || (iaIdioma === 'en' && pareceInglesCorto(sinMarcas)) || (iaIdioma !== 'en' && iaIdioma !== 'es' && !pareceEspanol(sinMarcas));
  // Con la app en inglés no se traduce el inglés al español (el usuario lo lee tal cual)
  const sinTraducir = orig.respuestaIngles && iaIdioma === 'en';
  const falsa = sinTraducir || contarPalabras(sinMarcas) <= 1 || (modoEspanol && (pareceEspanol(sinMarcas) || !claramenteOtro)) || (c.traduccion && (norm(sinMarcasTrad) === norm(sinMarcas) || parecido(sinMarcasTrad, sinMarcas) >= 0.8));
  const idioma = falsa ? 'es' : String(c.idioma || 'es').toLowerCase().slice(0, 2);
  const nombreIdioma = IDIOMAS[idioma] || idioma;
  const esCliente = orig.hablante === 'CLIENTE' || orig.hayCliente === true;
  const traduccion = (idioma !== 'es' && c.traduccion && c.traduccion !== 'null') ? String(c.traduccion) : '';

  if (est && traduccion && est.transcripcion.length) {
    if ((orig.lineas || 1) > 1) {
      est.transcripcion.push('(traduccion al espanol del bloque anterior, en ' + nombreIdioma + '): ' + traduccion);
    } else {
      est.transcripcion[est.transcripcion.length - 1] =
        orig.hablante + ' [' + nombreIdioma + ']: ' + orig.textoCompromiso + ' (en espanol: ' + traduccion + ')';
    }
  }

  // ---- Alerta ----
  const VALIDAS = ['precio', 'competencia', 'cierre', 'riesgo'];
  let alerta = (esCliente && VALIDAS.indexOf(c.alerta) >= 0) ? c.alerta : 'ninguna';
  let motivoRiesgo = '';
  if (alerta === 'riesgo') {
    motivoRiesgo = 'el cliente dijo: "' + (traduccion || orig.textoCompromiso) + '"' + (c.motivo ? ' (' + c.motivo + ')' : '');
    if (est) est.cortosSeguidos = 0;
  } else if (alerta === 'ninguna' && orig.silencio) {
    alerta = 'riesgo';
    motivoRiesgo = 'varios turnos cortos seguidos del cliente, poco compromiso';
  }

  // ---- Compromiso ----
  let recordatorioNuevo = 'ninguno';
  let tieneFecha = false;
  let recAccion = '', recResponsable = '', recFecha = '', recInicio = '', recFin = '';

  if (c.hay_compromiso === true && c.accion) {
    const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(c.fecha || '')) ? String(c.fecha) : null;
    const hora = /^\d{1,2}:\d{2}$/.test(String(c.hora || '')) ? String(c.hora).padStart(5, '0') : null;
    const conf = Number(c.confianza);
    const seguro = isNaN(conf) || conf >= 0.7;
    const rec = {
      accion: String(c.accion),
      responsable: String(c.responsable || 'por definir'),
      fecha: fecha ? fecha + (hora ? ' ' + hora : '') : 'sin fecha',
      hablante: orig.hablante,
      texto: orig.textoCompromiso + (traduccion ? ' (en espanol: ' + traduccion + ')' : '')
    };
    recAccion = rec.accion;
    recResponsable = rec.responsable;
    recFecha = rec.fecha;

    let repetido = false;
    if (est) {
      repetido = est.recordatorios.some(function (x) { return x.accion === rec.accion && x.fecha === rec.fecha; });
      if (!repetido) est.recordatorios.push(rec);
    }

    if (!repetido) {
      recordatorioNuevo = rec.accion + ' | ' + rec.responsable + ' | ' + rec.fecha;
      if (fecha && seguro) {
        let inicio = F.msDesdeLima(fecha, hora || '09:00');
        if (inicio !== null) {
          if (inicio < ahoraMs) inicio = F.enUnaHoraEnPunto(ahoraMs); // ya paso: en 1 hora
          recInicio = F.isoLima(inicio);
          recFin = F.isoLima(inicio + 30 * 60 * 1000);
          tieneFecha = true;
        }
      }
      // Los recordatorios con fecha se agregan desde la app (enlace a Google, Outlook o .ics)
      if (!tieneFecha) {
        recordatorioNuevo += ' (PENDIENTE: ' + (fecha ? 'compromiso poco claro' : 'no se dijo fecha') + ', no se agendo en Calendar)';
      }
    }
  }

  // Que tan importante es lo que se dijo (solo si la persona eligio "consejos solo cuando sea importante")
  const importante = c.importante === true || c.importante === 'true';
  const motivoImportante = importante && c.por_que && c.por_que !== 'null' ? String(c.por_que).slice(0, 200) : '';
  let listo = !orig.manual && esCliente && (alerta !== 'ninguna' || (orig.soloImportante ? importante : orig.palabras >= orig.minPalabras));
  // Saber cuándo callar: entre consejos automáticos hay una pausa que crece con la reunión
  // (menos de 15 min: 2 min; después: 4 min). Las alertas no esperan.
  let enPausa = false;
  const pz = pausaDe(orig.sessionId);
  if (listo && alerta === 'ninguna' && PAUSA_CONSEJOS) {
    const ahora = Date.now();
    const espera = (ahora - pz.inicio < 15 * 60000 ? 120 : 240) * 1000;
    if (pz.ultimo && ahora - pz.ultimo < espera) { listo = false; enPausa = true; }
  }
  if (listo) pz.ultimo = Date.now();

  const salida = Object.assign({}, orig, {
    idioma: idioma,
    nombreIdioma: nombreIdioma,
    traduccion: esCliente ? traduccion : '',
    alerta: alerta,
    motivoRiesgo: motivoRiesgo,
    recordatorioNuevo: recordatorioNuevo,
    recAccion: recAccion,
    recResponsable: recResponsable,
    recFecha: recFecha,
    recInicio: recInicio,
    recFin: recFin,
    motivoImportante: motivoImportante,
    listo: listo
  });

  salida.est = est;
  if (est) salida.recordatorios = textoRecordatorios(est.recordatorios);

  if (listo && est) {
    est.analisis = (est.analisis || 0) + 1;
    salida.numeroAnalisis = est.analisis;
    salida.recientes = est.transcripcion.slice(-orig.turnosRecientes).join('\n');
    salida.transcripcion = est.transcripcion.join('\n');
  } else {
    let msg = orig.manual
      ? 'Escuchando… (consejos automáticos apagados: toca «Dame un consejo ahora» cuando quieras uno).'
      : enPausa
      ? 'Escuchando... te doy el próximo consejo cuando haya algo nuevo. Si quieres uno ya, toca «Dame un consejo ahora».'
      : esCliente
      ? (orig.soloImportante && orig.palabras >= orig.minPalabras
        ? 'Escuchando... nada clave por ahora. Si quieres un consejo ya, pregúntame en el cuadro de abajo.'
        : 'Escuchando... frase muy corta. Escribe "analiza" si quieres un consejo ahora.')
      : 'Anotado lo que dijiste. Sigo atento al cliente.';
    if (salida.traduccion) msg = 'TRADUCCION (' + nombreIdioma + '): ' + salida.traduccion + '\n' + msg;
    if (recordatorioNuevo !== 'ninguno') msg += '\nRECORDATORIO GUARDADO: ' + recordatorioNuevo;
    if (recInicio && recAccion) msg += '\nRECORDATORIO FECHA: ' + recInicio + ' | ' + recFin + ' | ' + recAccion + ' | ' + recResponsable;
    salida.output = msg;
  }
  return salida;
}

/* ---------- Idioma de los consejos ---------- */
const NOMBRES_RESPUESTA = { en: 'INGLES', it: 'ITALIANO', pt: 'PORTUGUES', fr: 'FRANCES', de: 'ALEMAN' };
function idiomaRespuestaDe(perfil) {
  perfil = perfil || {};
  let c = '';
  if (perfil.idioma === 'otro') c = String(perfil.idiomaCual || (perfil.ui === 'en' ? 'en' : '')).toLowerCase().slice(0, 2);
  else if (perfil.ui === 'en') c = 'en';
  return NOMBRES_RESPUESTA[c] ? c : '';
}
function reglaIdioma(nom) {
  return 'IDIOMA DE RESPUESTA (MAS IMPORTANTE QUE CUALQUIER OTRA REGLA DE IDIOMA): la reunion es en ' + nom + '. ' +
    'Escribe TODO el contenido en ' + nom.toLowerCase() + ', nunca en espanol, aunque la transcripcion o estas instrucciones esten en espanol. Conserva EXACTAMENTE las etiquetas en espanol y en mayusculas ' +
    '(LECTURA:, LO CLAVE:, VALIDA:, DI AHORA:, PREGUNTA AHORA:, ALERTA:, SIGUIENTE PASO:, PROXIMO PASO:, CAMBIO DE ESTRATEGIA:, PREGUNTA ABIERTA:, ALTERNATIVA:, CALIFICACION:, QUE MAS:, POR QUE:, RECORDATORIO GUARDADO:) ' +
    'La cita de POR QUE va TEXTUAL en su idioma original, sin traducir. ' +
    'y escribe en ' + nom.toLowerCase() + ' solo lo que va despues de cada etiqueta. No agregues la linea "EN INGLES:".';
}

/* ---------- Preparar copiloto ---------- */
// La app en inglés: el contenido va en inglés, pero las etiquetas siguen en español (la app las lee y las muestra traducidas)
const IDIOMA_RESPUESTA_EN = 'IDIOMA DE RESPUESTA (MAS IMPORTANTE QUE CUALQUIER OTRA REGLA DE IDIOMA): el usuario usa la app en INGLES. ' +
  'Escribe TODO el contenido en ingles, nunca en espanol. Conserva EXACTAMENTE las etiquetas en espanol y en mayusculas ' +
  '(LECTURA:, LO CLAVE:, VALIDA:, DI AHORA:, PREGUNTA AHORA:, ALERTA:, SIGUIENTE PASO:, PROXIMO PASO:, CAMBIO DE ESTRATEGIA:, PREGUNTA ABIERTA:, ALTERNATIVA:, CALIFICACION:, QUE MAS:, POR QUE:, RECORDATORIO GUARDADO:) ' +
    'La cita de POR QUE va TEXTUAL en su idioma original, sin traducir. ' +
  'y escribe en ingles solo lo que va despues de cada etiqueta. No agregues la linea "EN INGLES:".';

function prepararCopiloto(d, ia) {
  const enVivo = d.modo === 'en_vivo';
  const sistemaBase = enVivo ? [P.VIVO_BASE, P.VIVO_ENFOQUE[d.enfoque] || P.VIVO_ENFOQUE.descubrimiento, P.VIVO_FORMATO].join('\n\n') : P.SISTEMA;
  // Reunión en otro idioma: se CAMBIA la regla «responde en español» (no se contradice) y se agrega la regla del idioma
  const nomResp = NOMBRES_RESPUESTA[d.respuestaIdioma] || (d.respuestaIngles ? 'INGLES' : '');
  const conPorQue = enVivo ? sistemaBase : (d.modo === 'objeciones' || d.modo === 'siguiente' || d.modo === 'que_mas' ? sistemaBase + '\n\nEVIDENCIA (agrega esta linea al final de tu respuesta):\n' + P.POR_QUE : sistemaBase);
  const sistemaFinal = nomResp
    ? conPorQue.replace(/Responde SIEMPRE en espanol,? aunque el cliente hable otro idioma[;.]?/g, 'Responde SIEMPRE en ' + nomResp.toLowerCase() + ', el idioma de la reunion;') + '\n\n' + reglaIdioma(nomResp)
    : conPorQue;
  let usuario = 'ENFOQUE: ' + d.enfoque + '\n' +
    'MODO: ' + d.modo + '\n' +
    'ALERTA: ' + (d.alerta || 'ninguna') + '\n' +
    (d.motivoImportante ? 'LO IMPORTANTE QUE SE DIJO: ' + d.motivoImportante + '\n' : '') +
    'MOTIVO DE RIESGO: ' + (d.motivoRiesgo || 'ninguno') + '\n' +
    'IDIOMA DEL CLIENTE: ' + (d.nombreIdioma || 'espanol') + '\n' +
    'TRADUCCION DEL ULTIMO TURNO: ' + (d.traduccion || 'no aplica (hablo en espanol)') + '\n' +
    'FRASE EN IDIOMA DEL CLIENTE: ' + (nomResp ? 'no' : (d.fraseIdiomaCliente || 'no')) + '\n' +
    'RECORDATORIO NUEVO: ' + (d.recordatorioNuevo || 'ninguno') + '\n' +
    (enVivo ? '' : 'RECORDATORIOS DE LA REUNION:\n' + (d.recordatorios || 'ninguno') + '\n') +
    'ESCENARIO: ' + d.escenario + '\n' +
    'OBJETIVO DE LA REUNION: ' + d.objetivo + '\n' +
    'CONTEXTO MIO: ' + String(d.contexto || '').slice(0, enVivo ? 600 : 3000) + '\n' +
    'OJO: el OBJETIVO, el CONTEXTO MIO y las REUNIONES ANTERIORES son informacion de fondo que yo escribi antes, NO se dijeron en esta reunion. ' +
    'No menciones nombres de empresas, personas ni temas que salgan solo de ahi como si se hubieran hablado; basa el consejo en lo que se dice en los ULTIMOS TURNOS. ' +
    'Si la conversacion todavia no toca el objetivo, puedes sugerir llevarla hacia el, sin inventar nombres.\n' +
    (d.historialPrevio ? 'REUNIONES ANTERIORES CON ESTA PERSONA O TEMA (son ANTECEDENTES, no se dijeron hoy: si usas una cifra o acuerdo de aqui, di de que reunion viene, ej. «en la reunión del 12 de dic»; no lo repitas entero):\n' + String(d.historialPrevio).slice(0, enVivo ? 1500 : 3500) + '\n' : '') +
    'ESTILO QUE QUIERO: ' + d.estilo + '\n\n' +
    (enVivo ? 'ULTIMOS TURNOS (YO = el usuario, CLIENTE = la otra parte):' : 'TRANSCRIPCION COMPLETA (YO = el usuario, CLIENTE = la otra parte):') + '\n' +
    (enVivo ? d.recientes : d.transcripcion);
  const previas = Array.isArray(d.sugerencias) ? d.sugerencias.filter(Boolean) : [];
  const cortePrevia = enVivo ? 150 : 400;
  const cuantas = enVivo ? 2 : 4;
  if (previas.length) {
    usuario += '\n\nTUS ULTIMAS SUGERENCIAS (no las repitas):\n' +
      previas.slice(-cuantas).map(function (s, i) { return (i + 1) + ') ' + String(s).slice(0, cortePrevia); }).join('\n');
  }
  const maxTok = enVivo ? 300 : 1500;
  return peticionIA(ia, [{ role: 'system', content: sistemaFinal }, { role: 'user', content: usuario }], maxTok, 0.5);
}

/* ---------- Leer respuesta ---------- */
function leerRespuesta(r, deEmpresa) {
  r = r || {};
  const texto = r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content;
  if (texto) return String(texto).trim();
  const motivo = (r.choices && r.choices[0] && r.choices[0].finish_reason && !r.error) ? 'sin respuesta (' + r.choices[0].finish_reason + ')' : require('./externos').motivoError(r);
  return deEmpresa
    ? '⚠️ La IA de COLLIX no respondió: ' + motivo + '. Si sigue pasando, avísale a quien administra COLLIX.'
    : '⚠️ Tu IA no respondió: ' + motivo + '. Revisa tu proveedor y tu clave en Ajustes → Tu IA.';
}

/* ---------- «¿Por qué?»: la cita tiene que existir de verdad ---------- */
function palabrasCita(s) {
  return String(s || '').replace(/(\d)[.,](?=\d{3}\b)/g, '$1').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
}
// Parecido de la cita con una línea: cuántos pares de palabras seguidas de la cita aparecen en la línea
function parecidoCita(q, l) {
  if (q.length < 2) return q.length && l.indexOf(q[0]) >= 0 ? 1 : 0;
  const pares = new Set(); for (let i = 0; i + 1 < l.length; i++) pares.add(l[i] + ' ' + l[i + 1]);
  let si = 0; for (let i = 0; i + 1 < q.length; i++) if (pares.has(q[i] + ' ' + q[i + 1])) si++;
  return si / (q.length - 1);
}
function quienDeLinea(linea) {
  const m = String(linea).match(/^\s*(?:\[\d{1,2}:\d{2}(?::\d{2})?\]\s*)?(YO|CLIENTE)\s*:\s*(?:\[([^\]]{1,60})\])?/i);
  if (!m) return '';
  return m[1].toUpperCase() === 'YO' ? 'tú' : (m[2] ? m[2].trim() : 'la otra parte');
}
function buscarCita(cita, texto) {
  const q = palabrasCita(cita);
  if (q.length < 3) return null;
  const lineas = String(texto || '').split(/\n+/).filter(function (l) { return l.trim(); });
  const solo = lineas.map(function (l) { return parecidoCita(q, palabrasCita(l.replace(/^\s*(?:\[\d{1,2}:\d{2}(?::\d{2})?\]\s*)?(?:YO|CLIENTE)\s*:\s*(?:\[[^\]]*\]\s*)?/i, ''))); });
  let mejor = null, nota = 0;
  solo.forEach(function (n, i) { if (n > nota) { nota = n; mejor = lineas[i]; } });
  // si no está entera en una sola intervención, puede abarcar dos seguidas: se atribuye a la que tiene más de la cita
  if (nota < 0.7) {
    for (let i = 0; i + 1 < lineas.length; i++) {
      const n = parecidoCita(q, palabrasCita(lineas[i] + ' ' + lineas[i + 1]));
      if (n > nota) { nota = n; mejor = solo[i + 1] > solo[i] ? lineas[i + 1] : lineas[i]; }
    }
  }
  return nota >= 0.7 ? { linea: mejor, nota: nota } : null;
}
// Revisa la línea «POR QUE:» del consejo: si la cita está en la reunión, agrega quién la dijo;
// si no aparece (la IA la inventó o la resumió), lo dice claro en vez de mostrar una cita falsa.
function verificarPorQue(texto, d) {
  d = d || {};
  const lineas = String(texto || '').split('\n');
  const i = lineas.findIndex(function (l) { return /^\s*POR QU[EÉ]\s*(\([^)]{0,40}\))?\s*:/i.test(l); });
  if (i < 0) return texto;
  const m = lineas[i].match(/^\s*POR QU[EÉ]\s*(?:\(([^)]{0,40})\))?\s*:\s*(.*)$/i);
  const anterior = /anterior/i.test(m[1] || '');
  const resto = (m[2] || '').trim();
  const c = resto.match(/[«"“]([^»"”]{3,400})[»"”]/);
  if (!c) { lineas[i] = 'POR QUE (sugerencia de la IA): no se apoya en una frase exacta de la reunión.'; return lineas.join('\n'); }
  const cita = c[1].trim();
  const enReunion = buscarCita(cita, [d.transcripcion || '', d.recientes || ''].join('\n'));
  const enAnteriores = !enReunion && d.historialPrevio ? buscarCita(cita, d.historialPrevio) : null;
  if (enReunion) {
    const quien = quienDeLinea(enReunion.linea);
    lineas[i] = 'POR QUE (dicho en esta reunión): «' + cita + '»' + (quien ? ' — ' + quien : '');
  } else if (enAnteriores || (anterior && d.historialPrevio && buscarCita(cita, d.historialPrevio))) {
    lineas[i] = 'POR QUE (reunión anterior): «' + cita + '»';
  } else {
    lineas[i] = 'POR QUE (sugerencia de la IA): no se apoya en una frase exacta de la reunión.';
  }
  return lineas.join('\n');
}

/* ---------- Responder ---------- */
function responder(d, sugerencia) {
  sugerencia = verificarPorQue(sugerencia, d);
  const trad = d.traduccion ? 'TRADUCCION (' + d.nombreIdioma + '): ' + d.traduccion + '\n\n' : '';
  let extra = '';
  if (d.recInicio && d.recAccion) {
    extra = '\nRECORDATORIO FECHA: ' + d.recInicio + ' | ' + d.recFin + ' | ' + d.recAccion + ' | ' + (d.recResponsable || '');
  }
  return trad + (sugerencia || '') + extra;
}

/* ---------- Preparar fila (Google Sheets) ---------- */
function filaSheets(d, respuesta, ahoraMs) {
  return [F.marcaLima(ahoraMs), d.sessionId, d.numeroAnalisis || '', d.modo || 'en_vivo', d.chatInput || '', respuesta];
}

/* ---------- Preguntale a tu IA ---------- */
const SISTEMA_PREGUNTAS = [
  'Eres el asistente personal del usuario durante una reunion. El usuario te escribe preguntas mientras la reunion sigue.',
  'Responde SIEMPRE en espanol, claro y directo: maximo 150 palabras, salvo que pida algo mas largo. Usa listas cortas cuando ayuden.',
  'Tu eres COLLIX, el asistente de reuniones con IA que el usuario esta usando: escucha Meet, Zoom, Teams o reuniones presenciales, sugiere en vivo que decir o preguntar, y al final analiza la reunion y la guarda en «Mis reuniones». Si te preguntan que es COLLIX o como funcionas, responde eso sin buscar en internet.',
  'Si la pregunta es sobre la reunion, usa la TRANSCRIPCION y el CONTEXTO DEL USUARIO. No inventes lo que no se dijo: si no esta en la transcripcion, dilo.',
  'Decide tu solo si necesitas internet: busca SOLO si la pregunta pide datos actuales o externos que no estan en la reunion (precios, tipo de cambio, noticias, empresas, competencia, normas). Si la pregunta es sobre la reunion o la puedes responder con lo que sabes, NO busques.',
  'Si buscaste en internet, usa datos actuales y menciona de donde salen. Nunca inventes cifras, precios ni nombres.',
  'Cuando un grafico ayude a entender numeros (comparar cosas o ver como cambian en el tiempo), agrega al FINAL un bloque exactamente asi:',
  '```grafico',
  '{"tipo": "barras", "titulo": "Titulo corto", "unidad": "USD", "etiquetas": ["A", "B", "C"], "series": [{"nombre": "Serie 1", "valores": [10, 20, 15]}]}',
  '```',
  'Reglas del grafico: usa "lineas" para cualquier valor a lo largo del tiempo (precios por dia, ventas por mes) y "barras" solo para comparar cosas distintas en un mismo momento; maximo 12 etiquetas y 3 series; cada serie con un valor numerico por etiqueta; solo numeros reales que conozcas, que se dijeron en la reunion o que encontraste. Si no tienes numeros reales, no hagas grafico.',
  'Si haces grafico, no repitas los mismos numeros en una tabla: escribe solo una o dos frases con lo importante (por ejemplo, cuanto subio o bajo). Si no hay grafico y una tabla ayuda, usa una tabla markdown corta.',
  'Si la pregunta depende del pais (moneda, precios, tipo de cambio, leyes, empresas) y el usuario no dice cual, usa el PAIS DEL USUARIO indicado en el contexto y dilo en tu respuesta.',
  'HOY es la FECHA DEL USUARIO indicada en el contexto (su hora local). Usala para "hoy", "ayer" o "esta semana"; nunca supongas otra fecha.'
].join('\n');

// "martes, 24 de noviembre de 2026, 23:43 (hora de America/Lima)": la IA y sus busquedas usan la fecha del usuario, no la del servidor (UTC)
function fechaUsuario(zona, ahora) {
  const ms = Number(ahora) || Date.now();
  let z = zona || 'America/Lima';
  try { new Intl.DateTimeFormat('es', { timeZone: z }); } catch (e) { z = 'America/Lima'; }
  const f = new Intl.DateTimeFormat('es-PE', { timeZone: z, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms));
  return f + ' (hora de ' + z + ')';
}

const EN_INGLES = '\n\nIDIOMA: el usuario usa la app en INGLES. Responde SIEMPRE en ingles, aunque la transcripcion o las instrucciones esten en espanol.';
function mensajesPregunta(p) {
  const perfil = p.perfil || {};
  const zona = String(p.zona || '').slice(0, 60);
  const PAISES = { 'America/Lima': 'Peru', 'America/Bogota': 'Colombia', 'America/Mexico_City': 'Mexico', 'America/Santiago': 'Chile', 'America/Argentina/Buenos_Aires': 'Argentina', 'America/Guayaquil': 'Ecuador', 'America/La_Paz': 'Bolivia', 'America/Caracas': 'Venezuela', 'Europe/Madrid': 'Espana', 'America/New_York': 'Estados Unidos', 'America/Los_Angeles': 'Estados Unidos', 'America/Chicago': 'Estados Unidos' };
  const pais = PAISES[zona] || (zona ? 'el pais de la zona horaria ' + zona : 'Peru');
  const contexto = 'CONTEXTO DEL USUARIO:\n' +
    'Pais del usuario: ' + pais + '\n' +
    'Fecha y hora del usuario: ' + fechaUsuario(zona, p.ahora) + '\n' +
    'Escenario: ' + (String(perfil.escenario || '').trim() || 'no indicado') + '\n' +
    'Objetivo: ' + (String(perfil.objetivo || '').trim() || 'no indicado') + '\n' +
    'Sobre mi: ' + (String(perfil.contexto || '').trim().slice(0, 1500) || 'no indicado') + '\n\n' +
    (p.historialPrevio ? 'REUNIONES ANTERIORES RELACIONADAS (ANTECEDENTES: no se dijeron en esta reunion; cuando uses algo de aqui, di de que reunion y fecha viene):\n' + String(p.historialPrevio).slice(0, 4000) + '\n\n' : '') +
    'TRANSCRIPCION DE LA REUNION (YO = el usuario, CLIENTE = la otra parte):\n' +
    (String(p.transcripcion || '').trim().slice(-30000) || '(todavia no hay conversacion)');
  const msgs = [{ role: 'user', content: contexto }, { role: 'assistant', content: 'Entendido. ¿Qué quieres saber?' }];
  (Array.isArray(p.historial) ? p.historial : []).slice(-6).forEach(function (h) {
    if (!h || !h.texto) return;
    msgs.push({ role: h.rol === 'ia' ? 'assistant' : 'user', content: String(h.texto).slice(0, 4000) });
  });
  msgs.push({ role: 'user', content: String(p.pregunta || '').slice(0, 2000) });
  return msgs;
}

/* ---------- Analisis final de la reunion (pestana "Análisis de reuniones" del Sheets) ---------- */
const ENCABEZADOS_ANALISIS = ['fecha', 'idReunion', 'inicio', 'fin', 'duracion', 'tipo de reunion', 'objetivo', 'participantes (quien hablo)',
  'resumen', 'temas tratados', 'puntos importantes', 'cifras y datos', 'acuerdos y compromisos', 'objeciones o dudas',
  'riesgos', 'proximos pasos', 'tono de la reunion', 'resultado frente al objetivo', 'recomendaciones'];

// Quien hablo y cuanto (lo cuenta el servidor, no la IA). Lineas "[hh:mm:ss] YO: ..." o "CLIENTE: [Nombre] ..."
function estadisticasHablantes(transcripcion, miNombre) {
  const por = {}; let total = 0; let inicio = '', fin = '';
  String(transcripcion || '').split(/\n+/).forEach(function (l) {
    const m = l.match(/^\s*(?:\[(\d{1,2}:\d{2}(?::\d{2})?)\]\s*)?(YO|CLIENTE)\s*:\s*(?:\[([^\]]{1,60})\]\s*)?([\s\S]*)$/i);
    if (!m || !m[4].trim()) return;
    if (m[1]) { if (!inicio) inicio = m[1]; fin = m[1]; }
    const quien = m[2].toUpperCase() === 'YO' ? (String(miNombre || '').trim() ? String(miNombre).trim() + ' (yo)' : 'Tú') : (m[3] ? m[3].trim() : 'Otra persona');
    const palabras = contarPalabras(m[4]);
    por[quien] = por[quien] || { intervenciones: 0, palabras: 0 };
    por[quien].intervenciones++; por[quien].palabras += palabras; total += palabras;
  });
  const lista = Object.keys(por).map(function (k) { return { nombre: k, intervenciones: por[k].intervenciones, palabras: por[k].palabras, porcentaje: total ? Math.round(por[k].palabras * 100 / total) : 0 }; })
    .sort(function (a, b) { return b.palabras - a.palabras; });
  return { lista: lista, totalPalabras: total, inicio: inicio, fin: fin };
}

function segundosEntre(inicio, fin) {
  const seg = function (h) { const p = String(h || '').split(':').map(Number); return p.length >= 2 && p.every(function (x) { return !isNaN(x); }) ? p[0] * 3600 + p[1] * 60 + (p[2] || 0) : null; };
  const a = seg(inicio), b = seg(fin);
  if (a === null || b === null) return null;
  let d = b - a; if (d < 0) d += 24 * 3600;
  return d;
}
function duracionTexto(inicio, fin) {
  const seg = function (h) { const p = String(h || '').split(':').map(Number); return p.length >= 2 ? p[0] * 3600 + p[1] * 60 + (p[2] || 0) : null; };
  const a = seg(inicio), b = seg(fin);
  if (a === null || b === null) return '';
  let d = b - a; if (d < 0) d += 24 * 3600;
  if (d < 60) return 'menos de 1 min';
  const h = Math.floor(d / 3600), m = Math.round((d % 3600) / 60);
  return h ? h + ' h ' + m + ' min' : m + ' min';
}

const SISTEMA_ANALISIS = 'Eres un analista de reuniones. Recibes la TRANSCRIPCION completa de una reunion y el contexto del usuario (YO). ' +
  'Escribe SIEMPRE en espanol. No inventes nada que no este en la transcripcion: si algo no se dijo, usa una lista vacia. ' +
  'REGLAS DE ORIGEN (obligatorias): 1) Lo unico que paso EN ESTA REUNION es lo que esta en la TRANSCRIPCION. ' +
  '2) Lo que viene de REUNIONES ANTERIORES va SOLO en "antecedentes", con el nombre y la fecha de esa reunion; nunca lo pongas en cifras_y_datos, acuerdos, resumen ni puntos_importantes como si se hubiera dicho hoy. ' +
  'Si en esta reunion se repite una cifra de antes, si va en cifras_y_datos (porque se dijo hoy). ' +
  '3) Un acuerdo o compromiso solo existe si alguien lo dijo o lo acepto en la transcripcion; tus ideas van en "recomendaciones", nunca en "acuerdos". ' +
  '4) "hora" es la hora [hh:mm:ss] de la linea de la transcripcion donde se dijo. ' +
  '5) El titulo y el resumen describen SOLO lo que de verdad se hablo en la transcripcion. El objetivo del usuario es lo que QUERIA lograr: usalo solo en "resultado"; no pongas el tema del objetivo en el titulo si no se hablo de el. ' +
  '6) Nunca escribas las etiquetas internas YO ni CLIENTE (tampoco "propuesta de YO"): usa nombres reales, "tú" para el usuario o "la otra persona". ' +
  '7) "cita" es la EVIDENCIA: copia TEXTUAL, palabra por palabra y en su idioma original, el fragmento de la TRANSCRIPCION (max 20 palabras) que respalda el dato, el acuerdo o la recomendacion. Si no hay un fragmento exacto, usa null; nunca la inventes ni la resumas. ' +
  'Responde SOLO con un JSON valido, sin markdown, con esta forma exacta:\n' +
  '{"titulo": "titulo corto de la reunion", "resumen": "5 a 8 lineas, solo de esta reunion", "participantes": [{"nombre": "...", "rol": "que papel tuvo (decisor, cliente, tecnico...)", "aporte": "de que hablo, 1 linea"}], ' +
  '"temas": ["tema y lo principal que se dijo"], "puntos_importantes": ["..."], "cifras_y_datos": [{"dato": "precio, presupuesto, cantidad, fecha, plazo o porcentaje", "quien": "quien lo dijo", "hora": "hh:mm:ss", "cita": "frase textual o null"}], ' +
  '"acuerdos": [{"accion": "...", "responsable": "...", "fecha": "fecha o sin fecha", "hora": "hh:mm:ss en que se acordo", "cita": "frase textual o null"}], "objeciones": ["duda u objecion y como se respondio"], "riesgos": ["..."], ' +
  '"proximos_pasos": ["..."], "antecedentes": [{"dato": "lo que viene de una reunion anterior y sirve para entender esta", "reunion": "titulo de esa reunion", "fecha": "aaaa-mm-dd"}], ' +
  '"tono": "positivo / neutral / dudoso / negativo y por que, 1 linea", "resultado": "que tanto se logro el objetivo del usuario y por que", "recomendaciones": [{"dato": "consejo concreto para la siguiente reunion", "cita": "frase textual que lo motiva o null"}]}';

function mensajesAnalisis(p) {
  const perfil = p.perfil || {};
  const tx = String(p.transcripcion || '').trim();
  const recorte = tx.length > 120000 ? '(inicio de la reunion omitido por largo)\n' + tx.slice(-120000) : tx;
  const sistema = perfil.ui === 'en'
    ? SISTEMA_ANALISIS.replace('Escribe SIEMPRE en espanol.', 'Escribe SIEMPRE en ingles (el usuario usa la app en ingles); las CLAVES del JSON se quedan exactamente como estan.')
    : SISTEMA_ANALISIS;
  return [{ role: 'system', content: sistema }, { role: 'user', content:
    'CONTEXTO DEL USUARIO:\nFecha: ' + fechaUsuario(String(p.zona || ''), p.ahora) + '\nMi nombre: ' + (String(p.miNombre || '').trim() || 'no indicado') +
    '\nTipo de reunion: ' + (String(perfil.escenario || '').trim() || 'no indicado') + '\nMi objetivo: ' + (String(perfil.objetivo || '').trim() || 'no indicado') +
    '\nSobre mi: ' + (String(perfil.contexto || '').trim().slice(0, 1500) || 'no indicado') +
    (p.historialPrevio ? '\n\n=== ANTECEDENTES: REUNIONES ANTERIORES (NO son de esta reunion; usalos solo en "antecedentes" y para comparar que avanzo) ===\n' + String(p.historialPrevio).slice(0, 4000) + '\n=== FIN DE LOS ANTECEDENTES ===' : '') +
    '\n\nIMPORTANTE AL REDACTAR: nunca escribas las etiquetas "YO" ni "CLIENTE" en el analisis. Al usuario llamalo por su nombre si se conoce, o "tú"; a las otras personas por su nombre o "la otra persona".' +
    '\n\nTRANSCRIPCION (YO = el usuario; CLIENTE = las otras personas, con su nombre entre corchetes cuando se sabe):\n' + recorte }];
}

function leerAnalisis(textoIA) {
  let j = null;
  try { const m = String(textoIA || '').match(/\{[\s\S]*\}/); j = m ? JSON.parse(m[0]) : null; } catch (e) { j = null; }
  return j;
}

/* ---------- Origen de cada dato y limpieza del analisis ----------
   Cada cifra y acuerdo dice de donde viene. Una cifra que no esta en la transcripcion nunca sale como «de esta reunión». */
// Pausa entre consejos automáticos (CONSEJO_PAUSA=0 la apaga, por ejemplo en pruebas)
const PAUSA_CONSEJOS = String(process.env.CONSEJO_PAUSA || '1') !== '0';
// Inicio de cada reunión y su último consejo automático (en memoria del servidor; se olvida a las 12 h)
const PAUSAS = new Map();
function pausaDe(sid) {
  const ahora = Date.now();
  let p = PAUSAS.get(sid);
  if (!p) { p = { inicio: ahora, ultimo: 0 }; PAUSAS.set(sid, p); }
  p.visto = ahora;
  if (PAUSAS.size > 2000) PAUSAS.forEach(function (v, k) { if (ahora - v.visto > 12 * 3600000) PAUSAS.delete(k); });
  return p;
}
const ETIQUETA_ORIGEN = { esta_reunion: 'Esta reunión', antecedente: 'Antecedente', ia: 'Sugerencia de COLLIX', externa: 'Fuente externa', no_confirmado: 'No confirmado' };
// «cinco mil quinientos» → 5500 (el reconocimiento de voz a veces escribe los números con letras)
const NUM_PAL = { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15,
  dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29,
  treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300,
  cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900 };
function palabrasANumeros(t) {
  const sinTilde = String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return sinTilde.replace(/\b(?:(?:cero|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieci\w+|veinti?\w*|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|ciento|\w+cientos|\w+cientas|quinientos|quinientas|mil|millon|millones)(?:\s+y\s+|\s+|$))+/gi, function (m) {
    let total = 0, actual = 0, vistos = 0;
    const ws = m.toLowerCase().trim().split(/\s+/).filter(function (w) { return w !== 'y'; });
    if (ws.length === 1 && /^(un|uno|una)$/.test(ws[0])) return m;      // «un», «una»: artículo, no número
    ws.forEach(function (w) {
      if (w === 'y') return;
      if (w === 'mil') { total += (actual || 1) * 1000; actual = 0; vistos++; return; }
      if (w === 'millon' || w === 'millones') { total += (actual || 1) * 1000000; actual = 0; vistos++; return; }
      if (NUM_PAL[w] !== undefined) { actual += NUM_PAL[w]; vistos++; }
    });
    return vistos ? ' ' + (total + actual) + ' ' : m;
  });
}
function numerosDe(t) {
  const out = new Set();
  palabrasANumeros(t).replace(/\d[\d.,]*\d|\d/g, function (m) {
    let x = m;
    if (/^\d{1,3}([.,]\d{3})+$/.test(x)) x = x.replace(/[.,]/g, '');      // 3,000 · 3.000 → 3000
    x = x.replace(',', '.').replace(/\.0+$/, '');
    if (x.replace(/\D/g, '').length) out.add(x);
    return m;
  });
  return out;
}
function textoPlano(v) { return typeof v === 'string' ? v : Object.values(v || {}).filter(function (x) { return typeof x === 'string'; }).join(' '); }
// Quita las marcas internas del sistema de cualquier texto que vea el usuario o un tercero
function sinEtiquetasInternas(t, nombreYo) {
  const yo = String(nombreYo || '').trim() || 'tú';
  return String(t)
    .replace(/\s*\((?:propuesta|idea|pregunta|comentario|dicho|seg[uú]n) de (?:YO|CLIENTE)\)/g, '')
    .replace(/\[(?:YO|CLIENTE)\]\s*/g, '')
    .replace(/\bYO\b(?=\s*[:,.)\s]|$)/g, yo)
    .replace(/\bCLIENTE\b/g, 'la otra persona');
}
function limpiarProfundo(v, nombreYo) {
  if (typeof v === 'string') return sinEtiquetasInternas(v, nombreYo);
  if (Array.isArray(v)) return v.map(function (x) { return limpiarProfundo(x, nombreYo); });
  if (v && typeof v === 'object') { const o = {}; Object.keys(v).forEach(function (k) { o[k] = limpiarProfundo(v[k], nombreYo); }); return o; }
  return v;
}
// a = analisis de la IA. Devuelve el analisis con origen en cifras, acuerdos y antecedentes, verificado contra la transcripcion.
function verificarAnalisis(a, transcripcion, historialPrevio, nombreYo) {
  a = limpiarProfundo(a || {}, nombreYo);
  const enTx = numerosDe(transcripcion);
  const enAntes = numerosDe(historialPrevio);
  const faltan = function (t) { return Array.from(numerosDe(t)).filter(function (n) { return !enTx.has(n); }); };
  const antecedentes = (Array.isArray(a.antecedentes) ? a.antecedentes : []).map(function (x) {
    x = typeof x === 'string' ? { dato: x } : Object.assign({}, x);
    x.origen = 'antecedente'; return x;
  }).filter(function (x) { return x.dato; });
  const cifras = [];
  (Array.isArray(a.cifras_y_datos) ? a.cifras_y_datos : []).forEach(function (x) {
    x = typeof x === 'string' ? { dato: x } : Object.assign({}, x);
    if (!x.dato) return;
    const f = faltan(textoPlano({ d: x.dato }));
    if (!f.length) { x.origen = 'esta_reunion'; cifras.push(x); return; }
    // La cifra no se dijo hoy: si viene de una reunion anterior es antecedente; si no, queda sin confirmar
    if (historialPrevio && f.every(function (n) { return enAntes.has(n); })) { antecedentes.push({ dato: x.dato, origen: 'antecedente' }); return; }
    x.origen = 'no_confirmado'; cifras.push(x);
  });
  const acuerdos = [];
  const recomendaciones = Array.isArray(a.recomendaciones) ? a.recomendaciones.slice() : [];
  (Array.isArray(a.acuerdos) ? a.acuerdos : []).forEach(function (x) {
    x = typeof x === 'string' ? { accion: x } : Object.assign({}, x);
    if (!x.accion) return;
    const f = faltan(x.accion + ' ' + (x.fecha || ''));
    if (f.length && historialPrevio && f.every(function (n) { return enAntes.has(n); })) { antecedentes.push({ dato: 'Acuerdo anterior: ' + x.accion, origen: 'antecedente' }); return; }
    x.origen = f.length ? 'no_confirmado' : 'esta_reunion'; acuerdos.push(x);
  });
  // Listas de texto: lo que tiene una cifra de una reunion anterior (y no de hoy) se marca como antecedente
  ['puntos_importantes', 'temas', 'proximos_pasos'].forEach(function (k) {
    if (!Array.isArray(a[k])) return;
    a[k] = a[k].map(function (x) {
      const t = textoPlano(x); const f = faltan(t);
      return (f.length && historialPrevio && f.every(function (n) { return enAntes.has(n); })) ? 'Antecedente (reunión anterior): ' + t : x;
    });
  });
  a.cifras_y_datos = cifras; a.acuerdos = acuerdos; a.antecedentes = antecedentes;
  a.recomendaciones = recomendaciones.map(function (x) { return typeof x === 'string' ? { dato: x, origen: 'ia' } : Object.assign({ origen: 'ia' }, x); });
  // «¿Por qué?»: solo queda la cita que de verdad está en la transcripción
  [a.cifras_y_datos, a.acuerdos, a.recomendaciones].forEach(function (lista) {
    lista.forEach(function (x) {
      if (!x || typeof x !== 'object') return;
      const c = typeof x.cita === 'string' ? x.cita.replace(/^[\s«"“]+|[\s»"”]+$/g, '').slice(0, 300) : '';
      if (c && buscarCita(c, transcripcion)) x.cita = c; else delete x.cita;
    });
  });
  a.verificado = 1;
  return a;
}
// Lo que el usuario corrigió en «Mis reuniones»: solo campos conocidos, textos con tope
const CAMPOS_TEXTO = ['titulo', 'resumen', 'tono', 'resultado'];
const CAMPOS_LISTA = ['temas', 'puntos_importantes', 'cifras_y_datos', 'acuerdos', 'objeciones', 'riesgos', 'proximos_pasos', 'antecedentes', 'recomendaciones', 'participantes'];
function analisisEditado(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const corta = function (v, n) { return String(v == null ? '' : v).slice(0, n); };
  const o = { verificado: 1, editado: 1 };
  CAMPOS_TEXTO.forEach(function (k) { if (x[k] != null) o[k] = corta(x[k], k === 'resumen' ? 6000 : 600); });
  CAMPOS_LISTA.forEach(function (k) {
    if (!Array.isArray(x[k])) return;
    o[k] = x[k].slice(0, 60).map(function (v) {
      if (typeof v === 'string') return corta(v, 800);
      if (!v || typeof v !== 'object') return '';
      const w = {}; Object.keys(v).slice(0, 8).forEach(function (kk) { if (typeof v[kk] === 'string' || typeof v[kk] === 'number') w[corta(kk, 30)] = corta(v[kk], 800); });
      return w;
    }).filter(function (v) { return typeof v === 'string' ? v.trim() : Object.keys(v).length; });
  });
  return o;
}

// Un dato con su etiqueta de origen, como texto: «[Esta reunión · 10:32] Presupuesto de S/ 5,000 — Ana»
function conOrigen(v) {
  if (typeof v === 'string') return v;
  v = v || {};
  const cita = v.cita ? ' (por qué: «' + v.cita + '»)' : '';
  const cuerpo = (v.accion ? [v.accion, v.responsable, v.fecha].filter(Boolean).join(' — ') : [v.dato, v.quien].filter(Boolean).join(' — ') || Object.keys(v).filter(function (k) { return k !== 'cita' && k !== 'origen' && k !== 'hora' && typeof v[k] === 'string'; }).map(function (k) { return v[k]; }).join(' — ')) + cita;
  if (!v.origen || !ETIQUETA_ORIGEN[v.origen] || v.origen === 'ia') return cuerpo;
  let et = ETIQUETA_ORIGEN[v.origen];
  if (v.origen === 'esta_reunion' && v.hora) et += ' · ' + String(v.hora).slice(0, 5);
  if (v.origen === 'antecedente' && (v.reunion || v.fecha) && !v.accion) et += ' · ' + [v.reunion, v.fecha].filter(Boolean).join(', ');
  return '[' + et + '] ' + cuerpo;
}

// Texto para la celda / la pantalla
function lista(x) { return (Array.isArray(x) ? x : []).filter(Boolean).map(function (v) { return '• ' + conOrigen(v); }).join('\n'); }

function filaAnalisis(a, est, extra) {
  const quien = est.lista.map(function (x) { return x.nombre + ': ' + x.porcentaje + '% (' + x.intervenciones + (x.intervenciones === 1 ? ' intervención)' : ' intervenciones)'); }).join('\n');
  const roles = (Array.isArray(a.participantes) ? a.participantes : []).map(function (x) { return '• ' + [x.nombre, x.rol, x.aporte].filter(Boolean).join(' — '); }).join('\n');
  return [extra.fecha, extra.sessionId, est.inicio, est.fin, duracionTexto(est.inicio, est.fin), extra.escenario || '', extra.objetivo || '',
    quien + (roles ? '\n\n' + roles : ''), String(a.resumen || ''), lista(a.temas), lista(a.puntos_importantes), lista(a.cifras_y_datos),
    lista(a.acuerdos), lista(a.objeciones), lista(a.riesgos), lista(a.proximos_pasos) + (Array.isArray(a.antecedentes) && a.antecedentes.length ? '\n\nAntecedentes de reuniones anteriores:\n' + lista(a.antecedentes) : ''),
    String(a.tono || ''), String(a.resultado || ''), lista(a.recomendaciones)];
}

function textoAnalisis(a, est) {
  const sec = function (t, v) { return v ? '**' + t + '**\n' + v + '\n\n' : ''; };
  const quien = est.lista.map(function (x) { return '• ' + x.nombre + ': ' + x.porcentaje + '% de lo hablado (' + x.intervenciones + (x.intervenciones === 1 ? ' intervención)' : ' intervenciones)'); }).join('\n');
  return ('📋 ' + (a.titulo || 'Análisis de la reunión') + (est.inicio ? ' · ' + est.inicio + '–' + est.fin + ' (' + duracionTexto(est.inicio, est.fin) + ')' : '') + '\n\n' +
    (a.objetivo_usuario ? 'Objetivo que pusiste en Ajustes: ' + a.objetivo_usuario + '\n\n' : '') +
    sec('Resumen', String(a.resumen || '')) + sec('Quién habló', quien) + sec('Temas', lista(a.temas)) + sec('Puntos importantes', lista(a.puntos_importantes)) +
    sec('Cifras y datos', lista(a.cifras_y_datos)) + sec('Acuerdos y compromisos', lista(a.acuerdos)) + sec('Objeciones o dudas', lista(a.objeciones)) +
    sec('Riesgos', lista(a.riesgos)) + sec('Próximos pasos', lista(a.proximos_pasos)) + sec('Antecedentes de reuniones anteriores', lista(a.antecedentes)) + sec('Tono', String(a.tono || '')) +
    sec('Resultado frente a tu objetivo', String(a.resultado || '')) + sec('Recomendaciones', lista(a.recomendaciones))).trim();
}

// Etiquetas: texto corto, sin repetir, maximo 10
function limpiarEtiquetas(x) {
  const lista = Array.isArray(x) ? x : String(x || '').split(',');
  const vistas = new Set(); const out = [];
  lista.forEach(function (e) {
    const t = String(e || '').replace(/[\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
    const k = t.toLowerCase();
    if (t && !vistas.has(k) && out.length < 10) { vistas.add(k); out.push(t); }
  });
  return out;
}

// Texto importado (pegado, .txt, .docx, subtitulos, PDF, foto) -> formato de transcripcion del copiloto:
// "[hh:mm:ss] YO: ..." para el usuario y "[hh:mm:ss] CLIENTE: [Nombre] ..." para los demas
function normalizarImportado(texto, miNombre) {
  const yo = String(miNombre || '').trim().toLowerCase();
  const lineas = String(texto || '').replace(/\r/g, '').split('\n');
  const out = [];
  lineas.forEach(function (l) {
    l = l.replace(/ /g, ' ').trim();
    if (!l) return;
    let hora = '';
    const mh = l.match(/^\[?(\d{1,2}:\d{2}(?::\d{2})?)(?:[.,]\d+)?\]?\s*[-–]?\s*/);
    if (mh) { hora = mh[1].split(':').length === 2 ? mh[1] + ':00' : mh[1]; l = l.slice(mh[0].length).trim(); }
    if (!l) return;
    let quien = '', dijo = l;
    const ms = l.match(/^([^:\[\]]{1,40}?):\s+(.+)$/);
    if (ms && !/^https?$/i.test(ms[1]) && ms[1].split(' ').length <= 5) { quien = ms[1].trim(); dijo = ms[2].trim(); }
    const pre = hora ? '[' + hora + '] ' : '';
    if (/^(yo|me|tú|tu|you)$/i.test(quien) || (yo && quien && quien.toLowerCase() === yo)) out.push(pre + 'YO: ' + dijo);
    else out.push(pre + 'CLIENTE: ' + (quien ? '[' + quien + '] ' : '') + dijo);
  });
  return out.join('\n');
}

// Historial de reuniones pasadas elegidas para esta reunion -> texto corto para la IA
function historialPrevio(filas, maxChars) {
  const lista = function (x, n) { return (Array.isArray(x) ? x : []).slice(0, n).map(function (v) {
    if (typeof v === 'string') return v;
    v = v || {}; return v.accion ? [v.accion, v.responsable, v.fecha].filter(Boolean).join(' — ') : Object.values(v).filter(Boolean).join(' — ');
  }).join('; '); };
  const partes = (filas || []).map(function (r) {
    const a = r.analisis || {};
    let f = ''; try { f = new Date(r.fecha).toISOString().slice(0, 10); } catch (e) {}
    return ['• ' + (r.titulo || 'Reunión') + (f ? ' (' + f + ')' : ''),
      a.resumen ? '  Resumen: ' + String(a.resumen).slice(0, 500) : '',
      lista(a.cifras_y_datos, 6) ? '  Cifras: ' + lista(a.cifras_y_datos, 6) : '',
      lista(a.acuerdos, 5) ? '  Acuerdos: ' + lista(a.acuerdos, 5) : '',
      lista(a.objeciones, 4) ? '  Objeciones: ' + lista(a.objeciones, 4) : '',
      lista(a.proximos_pasos, 4) ? '  Pendientes: ' + lista(a.proximos_pasos, 4) : ''].filter(Boolean).join('\n');
  });
  return partes.join('\n').slice(0, maxChars || 3500);
}

module.exports = { verificarPorQue, buscarCita,
  pareceEspanol,
  pareceIngles, EN_INGLES, historialPrevio, verificarAnalisis, conOrigen, segundosEntre, limpiarProfundo, analisisEditado, sinEtiquetasInternas, numerosDe, ETIQUETA_ORIGEN, normalizarImportado, limpiarEtiquetas, ENCABEZADOS_ANALISIS, estadisticasHablantes, duracionTexto, mensajesAnalisis, leerAnalisis, filaAnalisis, textoAnalisis, SISTEMA_PREGUNTAS, mensajesPregunta, fechaUsuario, registrar, prepararClasificacion, procesarTurno, prepararCopiloto, leerRespuesta, responder, filaSheets, contarPalabras };
