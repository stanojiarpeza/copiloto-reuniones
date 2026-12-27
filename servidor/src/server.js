'use strict';
// Servidor del Copiloto de Reuniones: sirve la app (lo que antes estaba en Netlify) y hace el trabajo
// de los 3 flujos de n8n (copiloto, conectar Google y desconectar), con las mismas direcciones.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('./db');
const C = require('./copiloto');
const X = require('./externos');
const E = require('./empresa');
const empCfg = E.leerConfig(process.env);  // modo empresa: la clave de la empresa vive solo aqui

// ---------- Configuracion (variables de entorno, archivo .env) ----------
const cfg = {
  puerto: Number(process.env.PORT || 3000),
  publico: process.env.PUBLIC_DIR || path.join(__dirname, '..', 'public'),
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  msClientId: process.env.MS_CLIENT_ID || '',          // Entrar con Microsoft (Outlook): registro en Microsoft Entra
  msClientSecret: process.env.MS_CLIENT_SECRET || '',
  urlPublica: process.env.URL_PUBLICA || 'https://copiloto-app.duckdns.org',
  claveCifrado: process.env.CLAVE_CIFRADO || '',
  maxCuentas: Number(process.env.MAX_CUENTAS || 120),
  limiteDiario: Number(process.env.LIMITE_DIARIO || 300),
  // Una reunión en vivo más corta que esto se analiza pero no se guarda en «Mis reuniones» (decisión de la gerencia: 1 minuto)
  minSegundosReunion: process.env.MIN_SEGUNDOS_REUNION !== undefined && process.env.MIN_SEGUNDOS_REUNION !== '' ? Number(process.env.MIN_SEGUNDOS_REUNION) : 60,
  permitirSinCuenta: process.env.PERMITIR_SIN_CUENTA === 'true',
  origenes: String(process.env.ALLOWED_ORIGINS || 'https://copiloto-reuniones.netlify.app').split(',').map(function (s) { return s.trim(); }).filter(Boolean),
  peticionesPorMinuto: Number(process.env.RATE_LIMIT_PER_MIN || 120),        // por persona (token de su equipo)
  peticionesPorIpMinuto: Number(process.env.RATE_LIMIT_IP_PER_MIN || 3000),  // por direccion: una oficina entera comparte la misma
  sheetsHistorialMs: Number(process.env.SHEETS_HISTORIAL_S === undefined ? 45 : process.env.SHEETS_HISTORIAL_S) * 1000,
  sheetsTxMs: Number(process.env.SHEETS_TX_S === undefined ? 90 : process.env.SHEETS_TX_S) * 1000,
  dbHost: process.env.DB_HOST, dbPort: Number(process.env.DB_PORT || 5432), dbName: process.env.DB_NAME || 'postgres',
  dbUser: process.env.DB_USER, dbPassword: process.env.DB_PASSWORD, dbCaFile: process.env.DB_CA_FILE || '',
  dbSsl: process.env.DB_SSL || 'on', dbMax: Number(process.env.DB_POOL_MAX || 10)
};

const RUTA_CHAT = '/webhook/b7d2e9a4-0002-4c22-8b02-000000000002/chat';
const RUTA_CONECTAR = '/webhook/copiloto-conectar';
const RUTA_MS_INICIO = '/webhook/copiloto-microsoft-inicio';
const RUTA_MS_VUELTA = '/webhook/copiloto-microsoft-vuelta';
const RUTA_DESCONECTAR = '/webhook/copiloto-desconectar';
const RUTA_PREGUNTAR = '/webhook/copiloto-preguntar';
const RUTA_ESTADO = '/webhook/copiloto-estado';
const RUTA_ANALISIS = '/webhook/copiloto-analisis';
const RUTA_REUNIONES = '/webhook/copiloto-reuniones';
const RUTA_OPINION = '/webhook/copiloto-opinion';
const RUTA_IMPORTAR = '/webhook/copiloto-importar';
const RUTA_VIDEO = '/webhook/copiloto-video';
const RUTA_VIDEO_PARTE = '/webhook/copiloto-video-parte';
const V = require('./videos');
const PESTANA_ANALISIS = 'Análisis de reuniones';
const PESTANA_TX = 'Transcripción';
const ENCABEZADOS_TX = ['fecha', 'idReunion', 'quien', 'texto', 'traduccion'];

function log() { console.log.apply(console, [new Date().toISOString()].concat([].slice.call(arguments))); }

// ---------- Memoria de las reuniones en curso ----------
// Evita leer de Supabase toda la transcripcion en cada mensaje (ahorra transferencia del plan gratis).
// Se escribe siempre en Supabase; si el servidor se reinicia, se vuelve a leer de ahi.
const sesiones = new Map(); // sessionId -> { email, sesion, t }
const HORAS_MEMORIA = 3;
setInterval(function () {
  const limite = Date.now() - HORAS_MEMORIA * 3600 * 1000;
  sesiones.forEach(function (v, k) { if (v.t < limite) sesiones.delete(k); });
}, 10 * 60 * 1000).unref();

function recordarEnMemoria(sessionId, email, est, sugerencias) {
  if (sesiones.size > 5000) sesiones.delete(sesiones.keys().next().value);
  sesiones.set(sessionId, {
    email: email,
    t: Date.now(),
    sesion: {
      email: email, estado: est.estado || 'activa', transcripcion: est.transcripcion || [], turnos_cliente: est.turnosCliente || 0,
      cortos_seguidos: est.cortosSeguidos || 0, analisis: est.analisis || 0, recordatorios: est.recordatorios || [],
      sugerencias: sugerencias || []
    }
  });
}

// ---------- Accesos a Google Sheets (se reutilizan ~50 min en vez de pedir uno por fila) ----------
const accesos = new Map(); // email -> { token, hojaId, vence }

const renovando = new Map(); // email -> promesa en curso (dos filas a la vez = una sola renovacion)
function accesoSheets(email) {
  const a = accesos.get(email);
  if (a && a.vence > Date.now()) return Promise.resolve(a);
  if (renovando.has(email)) return renovando.get(email);
  const p = renovarAcceso(email).finally(function () { renovando.delete(email); });
  renovando.set(email, p);
  return p;
}
async function renovarAcceso(email) {
  const llave = await db.leerLlave(email, cfg.claveCifrado);
  if (!llave || !llave.rt) return null;
  const r = await X.postForm('https://oauth2.googleapis.com/token', {
    client_id: cfg.googleClientId, client_secret: cfg.googleClientSecret, refresh_token: llave.rt, grant_type: 'refresh_token'
  });
  if (!r.ok || !r.json.access_token) throw new Error('Google no renovó el acceso (' + (r.json.error || r.status) + ')');
  const nuevo = { token: r.json.access_token, hojaId: llave.hoja_id, vence: Date.now() + Math.max(60, (Number(r.json.expires_in) || 3600) - 600) * 1000 };
  accesos.set(email, nuevo);
  return nuevo;
}

// Escribe filas en una pestaña del Sheets, con lo MAS RECIENTE ARRIBA (debajo de los encabezados):
// se insertan filas vacias en la fila 2 y se llenan con lo nuevo (el lote va de lo mas nuevo a lo mas viejo).
const idsPestanas = new Map(); // hojaId -> { titulo: sheetId }
async function idPestana(a, pestana, refrescar) {
  let m = idsPestanas.get(a.hojaId);
  if (!m || refrescar || m[pestana] === undefined) {
    const r = await X.googleJson('GET', 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(a.hojaId) + '?fields=sheets.properties(sheetId,title)', a.token);
    if (!r.ok) return { status: r.status, json: r.json };
    m = {};
    (r.json.sheets || []).forEach(function (h) { m[h.properties.title] = h.properties.sheetId; });
    idsPestanas.set(a.hojaId, m);
  }
  return { id: m[pestana] };
}

async function agregarFilas(email, pestana, filas) {
  let creada = false;
  const nuevasArriba = filas.slice().reverse();
  for (let intento = 0; intento < 3; intento++) {
    const a = await accesoSheets(email);
    if (!a) return;
    const base = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(a.hojaId);
    let r;
    const p = await idPestana(a, pestana, intento > 0);
    if (p.status) r = { ok: false, status: p.status, json: p.json };
    else if (p.id === undefined) {
      // Hojas creadas antes de esta version no tienen algunas pestañas: se crean solas
      if (!creada && (pestana === PESTANA_TX || pestana === PESTANA_ANALISIS)) {
        await crearPestana(a, pestana, pestana === PESTANA_TX ? ENCABEZADOS_TX : C.ENCABEZADOS_ANALISIS);
        idsPestanas.delete(a.hojaId); creada = true; continue;
      }
      throw new Error('no existe la pestaña ' + pestana);
    } else {
      r = await X.googleJson('POST', base + ':batchUpdate', a.token, { requests: [{ insertDimension: {
        range: { sheetId: p.id, dimension: 'ROWS', startIndex: 1, endIndex: 1 + nuevasArriba.length }, inheritFromBefore: false } }] });
      if (r.ok) {
        r = await X.googleJson('PUT', base + '/values/' + encodeURIComponent(pestana + '!A2') + '?valueInputOption=RAW', a.token, { values: nuevasArriba });
        if (r.ok) return;
      }
    }
    if (r.status === 401) { accesos.delete(email); continue; }
    // Google limita las escrituras por minuto de todo el proyecto: se espera y se reintenta
    if (r.status === 429 && intento < 2) { await new Promise(function (ok) { setTimeout(ok, 15000 * (intento + 1)); }); continue; }
    throw new Error('Sheets respondió ' + r.status);
  }
}


async function crearPestana(a, titulo, encabezados) {
  const base = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(a.hojaId);
  const r = await X.googleJson('POST', base + ':batchUpdate', a.token, {
    requests: [{ addSheet: { properties: { title: titulo, gridProperties: { frozenRowCount: 1 } } } }]
  });
  if (!r.ok && !/already exists|ya existe/i.test(JSON.stringify(r.json))) throw new Error('no se pudo crear la pestaña ' + titulo + ' (' + r.status + ')');
  await X.googleJson('PUT', base + '/values/' + encodeURIComponent(titulo + '!A1') + '?valueInputOption=RAW', a.token, { values: [encabezados] });
}

// ---------- Escrituras a Google Sheets por lotes ----------
// Google limita las escrituras por minuto de TODO el proyecto (todas las personas juntas). Con 100 personas
// a la vez, en vez de escribir una fila por mensaje, se juntan las de cada persona y se mandan cada pocos segundos:
// el historial cada 45 s y la transcripcion cada 90 s (o antes si se juntan 50 filas, o al cerrar la reunion).
function crearCola(pestana, intervaloMs) {
  const mapa = new Map(); // email -> { filas: [], timer }
  function enviar(email) {
    const p = mapa.get(email);
    if (!p) return Promise.resolve();
    if (p.timer) { clearTimeout(p.timer); p.timer = null; }
    const filas = p.filas;
    mapa.delete(email);
    if (!filas.length) return Promise.resolve();
    return agregarFilas(email, pestana, filas).catch(function (e) { log('[sheets ' + pestana + ']', e.message); });
  }
  function agregar(email, filas) {
    if (!email || !filas.length) return Promise.resolve();
    let p = mapa.get(email);
    if (!p) { p = { filas: [], timer: null }; mapa.set(email, p); }
    p.filas = p.filas.concat(filas);
    if (!intervaloMs || p.filas.length >= 50) return enviar(email);
    if (!p.timer) p.timer = setTimeout(function () { enviar(email); }, intervaloMs);
    return Promise.resolve();
  }
  function enviarTodo() { const t = []; mapa.forEach(function (v, email) { t.push(enviar(email)); }); return Promise.all(t); }
  return { mapa: mapa, agregar: agregar, enviar: enviar, enviarTodo: enviarTodo };
}
const colaHistorial = crearCola('Historial', cfg.sheetsHistorialMs);
const colaTx = crearCola(PESTANA_TX, cfg.sheetsTxMs);
const transcripciones = colaTx.mapa;
function agregarFila(email, fila) { return colaHistorial.agregar(email, [fila]); }
function enviarTranscripcion(email) { return colaTx.enviar(email); }

// Transcripcion completa: cada intervencion va a la pestaña "Transcripción"
function anotarTranscripcion(d, ahora) {
  if (!d.email || !Array.isArray(d.turnosNuevos) || !d.turnosNuevos.length) return;
  const marca = require('./fechas').marcaLima(ahora);
  const filas = d.turnosNuevos.map(function (t) { return [marca, d.sessionId, t.etiqueta, t.cuerpo, '']; });
  if (d.traduccion) filas[filas.length - 1][4] = d.traduccion;
  colaTx.agregar(d.email, filas);
}

// La transcripción COMPLETA de una reunión, leída de la pestaña "Transcripción" del Sheets de la persona
// (la copia del servidor guarda solo los últimos ~8000 caracteres, que es lo que la IA usa en vivo).
// Devuelve '' si no se puede leer. Cada línea con su hora: «[16:08:12] CLIENTE: [Ana] ...».
async function transcripcionDeSheets(email, sessionId) {
  try { await colaTx.enviar(email); } catch (e) { /* lo pendiente se intenta igual */ }
  for (let intento = 0; intento < 2; intento++) {
    const a = await accesoSheets(email);
    if (!a) return '';
    const r = await X.googleJson('GET', 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(a.hojaId) + '/values/' + encodeURIComponent(PESTANA_TX + '!A2:E') + '?majorDimension=ROWS', a.token, null, 60000);
    if (r.status === 401) { accesos.delete(email); continue; }
    if (!r.ok) return '';
    const filas = (r.json.values || []).filter(function (f) { return f && String(f[1] || '') === sessionId && String(f[3] || '').trim(); }).reverse();
    const lineas = [];
    filas.forEach(function (f) {
      const hora = (String(f[0] || '').match(/(\d{1,2}:\d{2}:\d{2})\s*$/) || [])[1];
      lineas.push((hora ? '[' + hora + '] ' : '') + String(f[2] || 'CLIENTE').trim() + ': ' + String(f[3]).trim());
      if (String(f[4] || '').trim()) lineas.push('(traduccion al espanol del bloque anterior): ' + String(f[4]).trim());
    });
    return lineas.join('\n');
  }
  return '';
}

// ---------- Limite de peticiones: por persona (y uno alto por direccion, contra abusos) ----------
// Muchas personas de una misma oficina salen a internet con la MISMA direccion: por eso el limite principal es por persona.
const visitas = new Map(); // clave -> { n, desde }
setInterval(function () { visitas.clear(); }, 10 * 60 * 1000).unref();
function permitido(clave, limite) {
  const ahora = Date.now();
  let v = visitas.get(clave);
  if (!v || ahora - v.desde > 60000) { v = { n: 0, desde: ahora }; visitas.set(clave, v); }
  v.n++;
  return v.n <= limite;
}

// ---------- Utilidades HTTP ----------
function responderJson(res, status, obj, cabeceras) {
  const cuerpo = JSON.stringify(obj);
  res.writeHead(status, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, cabeceras || {}));
  res.end(cuerpo);
}

function leerBinario(req, limite) {
  return new Promise(function (ok, mal) {
    let total = 0; const partes = [];
    req.on('data', function (c) {
      total += c.length;
      if (total > limite) { mal(Object.assign(new Error('demasiado grande'), { status: 413 })); req.destroy(); return; }
      partes.push(c);
    });
    req.on('end', function () { ok(Buffer.concat(partes)); });
    req.on('error', mal);
  });
}

function leerCuerpo(req, limite) {
  return new Promise(function (ok, mal) {
    let total = 0;
    const partes = [];
    req.on('data', function (c) {
      total += c.length;
      if (total > limite) { mal(Object.assign(new Error('demasiado grande'), { status: 413 })); req.destroy(); return; }
      partes.push(c);
    });
    req.on('end', function () {
      const txt = Buffer.concat(partes).toString('utf8');
      if (!txt) return ok({});
      try { ok(JSON.parse(txt)); } catch (e) { mal(Object.assign(new Error('JSON inválido'), { status: 400 })); }
    });
    req.on('error', mal);
  });
}

// CORS: la app servida desde este mismo servidor no lo necesita; se permite la de Netlify mientras dure el cambio
function cabecerasCors(req) {
  const origen = req.headers.origin;
  if (!origen) return {};
  if (cfg.origenes.indexOf(origen) === -1) return null;
  return { 'Access-Control-Allow-Origin': origen, 'Vary': 'Origin', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' };
}
function mismoSitio(req) {
  const origen = req.headers.origin;
  if (!origen) return true;
  try { return new URL(origen).host === req.headers.host; } catch (e) { return false; }
}

// ---------- 1) Copiloto (antes: flujo "Copiloto de reuniones v10.4") ----------
function rutaChat(entrada) { return E.correr(function () { return rutaChatInterna(entrada); }); }
async function rutaChatInterna(entrada) {
  const ahora = Date.now();
  const metadata = entrada.metadata || {};
  const sessionId = String(entrada.sessionId || 'sin-sesion').slice(0, 200);
  const appToken = String(metadata.appToken || entrada.appToken || 'sin-token');
  entrada.sessionId = sessionId;

  // Leer sesion: la reunion en curso sale de la memoria si este servidor ya la tiene
  const enMemoria = sesiones.get(sessionId);
  const ctx = await db.leerContexto(sessionId, appToken, !enMemoria);
  let fila = { email: ctx.email || '', uso_hoy: ctx.uso_hoy, sesion: ctx.sesion || null };
  if (enMemoria) {
    if (enMemoria.email === fila.email) fila.sesion = enMemoria.sesion;
    else fila.sesion = (await db.leerContexto(sessionId, appToken, true)).sesion || null;
  }
  if (fila.sesion && typeof fila.sesion === 'string') { try { fila.sesion = JSON.parse(fila.sesion); } catch (e) { fila.sesion = null; } }

  // Modo empresa: si la persona esta en la lista, usa la IA de la empresa (su clave nunca sale del servidor)
  const elec = E.elegirIA(empCfg, fila.email, metadata.ia);
  if (elec.error) return { output: '⚠️ ' + elec.error };
  metadata.ia = elec.ia; entrada.metadata = metadata;
  if (elec.empresa) E.contador().email = fila.email;

  // Registrar turno
  let d = C.registrar(entrada, fila, cfg);
  const ia = metadata.ia || {};

  // Hay que clasificar -> IA: clasificar -> Procesar turno
  if (d.clasificar) {
    const resIA = await X.llamarIA(C.prepararClasificacion(d, ia, ahora), 25000);
    d = C.procesarTurno(d, resIA, ahora);
  }

  // Transcripcion completa (solo de quien tiene cuenta y su IA configurada)
  if (!d.noGuardar) anotarTranscripcion(d, ahora);


  // Guardar sesion (y sumar el uso del dia si se va a analizar)
  if (!d.noGuardar) {
    const g = await db.guardarSesion(d);
    if (g.sesionGuardada && d.est) recordarEnMemoria(sessionId, d.email, d.est, d.sugerencias);
  }

  // Hay que analizar -> IA: copiloto -> Leer respuesta -> Responder
  if (!d.listo) return { output: d.output || '' };
  d.historialPrevio = await historialRelacionado(d.email, (metadata.perfil || {}).relacion);
  const resCopiloto = await X.llamarIA(C.prepararCopiloto(d, ia), 25000);
  const output = C.responder(d, C.leerRespuesta(resCopiloto, !!elec.empresa));

  // Despues de responder: recordar la sugerencia y guardar la fila en el Sheets de la persona
  const cerrar = d.modo === 'cierre' && d.email;
  const m = sesiones.get(sessionId);
  if (m && m.email === d.email) m.sesion.sugerencias = (m.sesion.sugerencias || []).concat([output]).slice(-4);
  const despues = function () {
    db.recordarSugerencia(sessionId, d.email, output).catch(function (e) { log('[sugerencia]', e.message); });
    if (d.email) {
      agregarFila(d.email, C.filaSheets(d, output, ahora));
      if (cerrar) { colaHistorial.enviar(d.email); colaTx.enviar(d.email); }
    }
  };
  return { output: output, despues: despues };
}

// ---------- Preguntale a tu IA ----------
function rutaPreguntar(body) { return E.correr(function () { return rutaPreguntarInterna(body); }); }
async function rutaPreguntarInterna(body) {
  const ahora = Date.now();
  let ia = body.ia || {};
  const pregunta = String(body.pregunta || '').trim();
  const sessionId = String(body.sessionId || 'sin-sesion').slice(0, 200);
  if (!pregunta) return { ok: false, error: 'Escribe tu pregunta.' };
  const ctx = await db.leerContexto(sessionId, String(body.appToken || 'sin-token'), false);
  const email = ctx.email || '';
  if (!email && !cfg.permitirSinCuenta) return { ok: false, error: 'Primero conecta tu cuenta de Google (es una sola vez).' };
  const elec = E.elegirIA(empCfg, email, ia);
  if (elec.error) return { ok: false, error: elec.error };
  ia = elec.empresa ? Object.assign({}, elec.ia, { claveGroq: ia.claveGroq || '' }) : elec.ia;
  if (elec.empresa) E.contador().email = email;
  if (!ia.clave) return { ok: false, error: 'Falta configurar tu IA en Ajustes → Tu IA.' };
  if (email && Number(ctx.uso_hoy || 0) >= cfg.limiteDiario) return { ok: false, error: 'Llegaste al límite de ' + cfg.limiteDiario + ' análisis por hoy. Se reinicia a medianoche.' };

  body.historialPrevio = await historialRelacionado(email, (body.perfil || {}).relacion);
  if (body.resumenPrevio && !body.historialPrevio) return { ok: false, error: 'Esas reuniones todavía no tienen análisis guardado. Elige otras o analízalas primero en Mis reuniones.' };
  const sistemaPreguntas = (body.perfil && body.perfil.ui === 'en') ? C.SISTEMA_PREGUNTAS + C.EN_INGLES : C.SISTEMA_PREGUNTAS;
  const r = await X.preguntarIA(ia, sistemaPreguntas, C.mensajesPregunta(body), body.buscar !== false);
  if (r.error) return { ok: false, error: elec.empresa
    ? 'La IA de COLLIX no respondió: ' + r.error + '. Si sigue pasando, avísale a quien administra COLLIX.'
    : 'Tu IA no respondió: ' + r.error + '. Revisa tu proveedor y tu clave en Ajustes → Tu IA.' };
  if (email) {
    db.sumarUso(email).catch(function (e) { log('[uso]', e.message); });
    const fuentes = (r.fuentes || []).map(function (f) { return f.url; }).join(' ');
    agregarFila(email, [require('./fechas').marcaLima(ahora), sessionId, '', 'pregunta', pregunta, r.texto + (fuentes ? '\nFuentes: ' + fuentes : '')]);
  }
  return { ok: true, respuesta: r.texto, fuentes: r.fuentes || [], busco: !!r.busco, aviso: r.aviso || '', necesita: r.necesita || '' };
}

// ---------- Analisis final de la reunion: se guarda en la pestaña "Análisis de reuniones" ----------
function rutaAnalisis(body) { return E.correr(function () { return rutaAnalisisInterna(body); }); }
async function rutaAnalisisInterna(body, emailDirecto) {
  const ahora = Date.now();
  const sessionId = String(body.sessionId || 'sin-sesion').slice(0, 200);
  const transcripcion = String(body.transcripcion || '').trim();
  if (!transcripcion) return { ok: false, error: 'Todavía no hay conversación para analizar.' };
  // emailDirecto solo lo usa src/recuperar.js (en el servidor) para analizar conversaciones que nadie terminó
  const ctx = emailDirecto ? { email: emailDirecto } : await db.leerContexto(sessionId, String(body.appToken || 'sin-token'), false);
  const email = ctx.email || '';
  if (!email) return { ok: false, error: 'Primero conecta tu cuenta de Google (es una sola vez).' };
  const elec = E.elegirIA(empCfg, email, body.ia || {});
  if (elec.error) return { ok: false, error: elec.error };
  const ia = elec.ia;
  if (elec.empresa) E.contador().email = email;
  if (!ia.clave) return { ok: false, error: 'Falta configurar tu IA en Ajustes → Tu IA.' };
  const relacion = (body.perfil || {}).relacion;
  const p = Object.assign({}, body, { ahora: ahora, historialPrevio: await historialRelacionado(email, relacion) });
  const resIA = await X.llamarIA(X.peticionIA(ia, C.mensajesAnalisis(p), 3000, 0.3), 90000);
  const textoIA = resIA.choices && resIA.choices[0] && resIA.choices[0].message && resIA.choices[0].message.content;
  let a = C.leerAnalisis(textoIA);
  if (!a) return { ok: false, error: 'Tu IA no devolvió el análisis (' + ((resIA.error && resIA.error.message) || resIA.message || 'respuesta incompleta') + '). Intenta de nuevo.' };
  const est = C.estadisticasHablantes(transcripcion, body.miNombre);
  // Cada cifra y acuerdo con su origen, verificado contra lo que de verdad se dijo; sin etiquetas internas
  a = C.verificarAnalisis(a, transcripcion, p.historialPrevio, String(body.miNombre || '').trim());
  if (body.perfil && typeof body.perfil.avisoParticipantes === 'boolean') a.aviso_participantes = body.perfil.avisoParticipantes ? 'si' : 'no';
  if (body.perfil && String(body.perfil.objetivo || '').trim()) a.objetivo_usuario = String(body.perfil.objetivo).trim().slice(0, 300);
  const perfil = body.perfil || {};
  // Una reunión en vivo de menos de 1 minuto se analiza pero no se guarda en «Mis reuniones» (no son reuniones reales)
  const segundos = C.segundosEntre(est.inicio, est.fin);
  const muyCorta = body.origen !== 'importada' && segundos !== null && segundos < cfg.minSegundosReunion;
  const fila = C.filaAnalisis(a, est, { fecha: require('./fechas').marcaLima(ahora), sessionId: sessionId, escenario: perfil.escenario, objetivo: perfil.objetivo });
  db.sumarUso(email).catch(function (e) { log('[uso]', e.message); });
  // Antes, se termina de guardar el historial y la transcripcion pendientes de esta persona
  await Promise.all([colaHistorial.enviar(email), colaTx.enviar(email)]);
  let guardado = true;
  try { await agregarFilas(email, PESTANA_ANALISIS, [fila]); } catch (e) { guardado = false; log('[analisis]', e.message); }
  // Mis reuniones: la reunion completa queda en la base de datos propia (documento + etiquetas)
  let reunionId = null;
  if (!muyCorta) try {
    reunionId = await db.guardarReunion({ email: email, sessionId: sessionId, origen: body.origen === 'importada' ? 'importada' : 'en_vivo',
      titulo: String(a.titulo || '').slice(0, 200) || 'Reunión', fecha: body.fecha || null, inicio: est.inicio, fin: est.fin, duracion: C.duracionTexto(est.inicio, est.fin),
      tipo: perfil.escenario, objetivo: perfil.objetivo, etiquetas: C.limpiarEtiquetas([].concat(body.etiquetas || [], relacion && relacion.etiqueta ? [relacion.etiqueta] : [])), participantes: est.lista, analisis: a, transcripcion: transcripcion }, cfg.claveCifrado);
  } catch (e) { log('[reuniones]', e.message); }
  return { ok: true, guardado: guardado, pestana: PESTANA_ANALISIS, texto: C.textoAnalisis(a, est), reunionId: reunionId,
    noGuardada: muyCorta ? 'Duró menos de 1 minuto: se analizó, pero no se guardó en «Mis reuniones».' : '' };
}

// ---------- Reuniones relacionadas: lo importante de reuniones pasadas que la persona eligio ----------
// relacion = { ids: [uuid], etiqueta: 'Cliente ACME' } (viene en el perfil de la app). Se guarda 10 min por persona+eleccion.
const cacheRelacion = new Map();
async function historialRelacionado(email, relacion) {
  if (!email || !relacion) return '';
  const ids = (Array.isArray(relacion.ids) ? relacion.ids : []).map(String).filter(function (x) { return UUID.test(x); }).slice(0, 8);
  const etiqueta = String(relacion.etiqueta || '').slice(0, 40);
  if (!ids.length && !etiqueta) return '';
  const clave = email + '|' + ids.join(',') + '|' + etiqueta;
  const c = cacheRelacion.get(clave);
  if (c && Date.now() - c.t < 10 * 60000) return c.texto;
  let texto = '';
  try { texto = C.historialPrevio(await db.resumenesDe(email, ids, etiqueta, 5)); } catch (e) { log('[relacion]', e.message); }
  cacheRelacion.set(clave, { t: Date.now(), texto: texto });
  if (cacheRelacion.size > 500) cacheRelacion.delete(cacheRelacion.keys().next().value);
  return texto;
}

// ---------- Importar una reunion de afuera: texto pegado / archivo de texto (ya leido en la app) o PDF / foto (lo lee Claude) ----------
const MIMES_IMAGEN = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
function rutaImportar(body) { return E.correr(function () { return rutaImportarInterna(body); }); }
async function rutaImportarInterna(body) {
  const ctx = await db.leerContexto('importar', String(body.appToken || 'sin-token'), false);
  const email = ctx.email || '';
  if (!email) return { ok: false, error: 'Conecta tu cuenta de Google para importar reuniones.' };
  let texto = String(body.texto || '');
  const archivo = body.archivo || null;
  if (archivo && archivo.base64) {
    const mime = String(archivo.mime || '');
    const tipo = mime === 'application/pdf' ? 'pdf' : (MIMES_IMAGEN.includes(mime) ? 'imagen' : '');
    if (!tipo) return { ok: false, error: 'Ese tipo de archivo no se puede leer. Usa PDF, foto (JPG, PNG, WEBP), .txt, .docx, .vtt o .srt.' };
    const elec = E.elegirIA(empCfg, email, body.ia || {});
    if (elec.error) return { ok: false, error: elec.error };
    if (elec.ia.proveedor !== 'claude' || !elec.ia.clave) return { ok: false, error: 'Para leer PDF y fotos se necesita Claude (la IA de la empresa o tu clave de Claude en Ajustes → Tu IA).' };
    if (elec.empresa) E.contador().email = email;
    const ex = await X.extraerConClaude(elec.ia, { tipo: tipo, mime: mime, base64: String(archivo.base64) });
    if (ex.error) return { ok: false, error: 'No pude leer el archivo: ' + ex.error + '.' };
    texto = ex.texto;
  }
  texto = texto.slice(0, 200000);
  const transcripcion = C.normalizarImportado(texto, body.miNombre);
  if (C.contarPalabras(transcripcion) < 15) return { ok: false, error: 'Hay muy poco texto para analizar (mínimo unas 15 palabras).' };
  const sessionId = 'importada-' + require('crypto').randomUUID();
  const r = await rutaAnalisisInterna(Object.assign({}, body, { sessionId: sessionId, transcripcion: transcripcion, origen: 'importada',
    fecha: /^\d{4}-\d{2}-\d{2}$/.test(String(body.fecha || '')) ? body.fecha + 'T12:00:00-05:00' : null }));
  if (r.ok && body.titulo && r.reunionId) {
    try { await db.cambiarTitulo(email, r.reunionId, String(body.titulo).slice(0, 200)); } catch (e) { /* queda el titulo de la IA */ }
  }
  return r;
}

// ---------- Videos y audios: crear la subida, procesar y ver el estado ----------
V.conectar(function (t, texto) {
  return E.correr(function () { return rutaImportarInterna(Object.assign({}, t.datos, { texto: texto, archivo: null })); });
});
async function rutaVideo(body) {
  const ctx = await db.leerContexto('video', String(body.appToken || 'sin-token'), false);
  const email = ctx.email || '';
  if (!email) return { ok: false, error: 'Conecta tu cuenta de Google para importar videos.' };
  const accion = String(body.accion || '');
  if (accion === 'disponible') return { ok: true, disponible: V.disponible() };
  if (accion === 'crear') {
    return V.crear(email, { appToken: String(body.appToken), tamano: body.tamano, nombre: String(body.nombre || '').slice(0, 200), titulo: body.titulo, fecha: body.fecha,
      etiquetas: body.etiquetas, ia: body.ia, perfil: body.perfil, miNombre: body.miNombre, zona: body.zona, idioma: body.idioma });
  }
  if (accion === 'procesar') return V.procesar(email, String(body.trabajoId || ''));
  if (accion === 'estado') return V.estado(email, String(body.trabajoId || ''));
  return { ok: false, error: 'Acción no válida.' };
}

// ---------- Mis reuniones: listar, ver una, etiquetas y borrar (cada persona solo ve las suyas) ----------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Medición del piloto: encuesta («¿qué tan decepcionado estarías…?») y «Tengo una duda»
const RESPUESTAS_ENCUESTA = ['muy', 'algo', 'nada', 'no_uso'];
async function rutaOpinion(body) {
  const ctx = await db.leerContexto('opinion', String(body.appToken || 'sin-token'), false);
  const email = ctx.email || '';
  if (!email) return { ok: false, error: 'Conecta tu cuenta para enviar tu opinión.' };
  const tipo = String(body.tipo || '');
  if (tipo === 'toca') return { ok: true, toca: await db.tocaEncuesta(email) };
  if (tipo === 'encuesta') {
    const resp = String(body.respuesta || '');
    if (RESPUESTAS_ENCUESTA.indexOf(resp) < 0) return { ok: false, error: 'Respuesta no válida.' };
    await db.guardarOpinion(email, { tipo: 'encuesta', respuesta: resp, comentario: String(body.comentario || '').slice(0, 1000) });
    return { ok: true };
  }
  if (tipo === 'duda') {
    await db.guardarOpinion(email, { tipo: 'duda', respuesta: String(body.donde || '').slice(0, 60), comentario: String(body.comentario || '').slice(0, 1000) });
    return { ok: true };
  }
  return { ok: false, error: 'Tipo no válido.' };
}

async function rutaReuniones(body) {
  const ctx = await db.leerContexto('reuniones', String(body.appToken || 'sin-token'), false);
  const email = ctx.email || '';
  if (!email) return { ok: false, error: 'Conecta tu cuenta de Google para ver tus reuniones.' };
  const accion = String(body.accion || 'listar');
  const id = String(body.id || '');
  if (accion !== 'listar' && accion !== 'etiquetas' && !UUID.test(id)) return { ok: false, error: 'Reunión no válida.' };
  if (accion === 'listar') {
    const lista = await db.listarReuniones(email, { etiqueta: String(body.etiqueta || '').slice(0, 40), buscar: String(body.buscar || '').slice(0, 80), limite: body.limite });
    return { ok: true, reuniones: lista, etiquetas: await db.etiquetasDe(email) };
  }
  if (accion === 'etiquetas') return { ok: true, etiquetas: await db.etiquetasDe(email) };
  if (accion === 'ver') {
    const r = await db.leerReunion(email, id, cfg.claveCifrado);
    if (r && r.analisis) r.analisis = C.limpiarProfundo(r.analisis, '');   // reuniones viejas: sin etiquetas internas
    return r ? { ok: true, reunion: r } : { ok: false, error: 'No encontré esa reunión.' };
  }
  if (accion === 'cambiar_etiquetas') {
    const ok = await db.cambiarEtiquetas(email, id, C.limpiarEtiquetas(body.etiquetas));
    return ok ? { ok: true } : { ok: false, error: 'No encontré esa reunión.' };
  }
  if (accion === 'editar_analisis') {
    const a = C.analisisEditado(body.analisis);
    if (!a) return { ok: false, error: 'El análisis corregido no es válido.' };
    const ok = await db.cambiarAnalisis(email, id, a);
    return ok ? { ok: true, analisis: a } : { ok: false, error: 'No encontré esa reunión.' };
  }
  if (accion === 'borrar') {
    const ok = await db.borrarReunion(email, id);
    return ok ? { ok: true } : { ok: false, error: 'No encontré esa reunión.' };
  }
  return { ok: false, error: 'Acción no válida.' };
}

// ---------- 2) Conectar Google (antes: flujo "Conectar Google v2") ----------
async function rutaConectar(body) {
  const fallo = function (msg) { return { status: 400, json: { ok: false, error: msg } }; };
  const code = body && body.code;
  if (!code) return fallo('Falta el código de Google.');

  // Canjear codigo. La web usa la ventanita de Google ('postmessage'); la app de Android entrega su código sin dirección de regreso ('')
  const canjear = async function (regreso) {
    return (await X.postForm('https://oauth2.googleapis.com/token', {
      code: code, client_id: cfg.googleClientId, client_secret: cfg.googleClientSecret, redirect_uri: regreso, grant_type: 'authorization_code'
    })).json;
  };
  let r = await canjear(body.origen === 'android' ? '' : 'postmessage');
  if (body.origen === 'android' && r && r.error === 'redirect_uri_mismatch') r = await canjear('postmessage');

  // Validar respuesta
  if (!r.access_token || !r.id_token) {
    return fallo('Google no aceptó el código (' + (r.error_description || r.error || 'sin detalle') + ').');
  }
  let datos = {};
  try {
    const parte = r.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    datos = JSON.parse(Buffer.from(parte, 'base64').toString('utf8'));
  } catch (e) {
    return fallo('No se pudo leer la identidad de Google.');
  }
  if (datos.aud !== cfg.googleClientId) return fallo('El código no corresponde a esta app.');
  if (!datos.email || datos.email_verified === false) return fallo('La cuenta de Google no tiene un correo verificado.');
  if (!String(r.scope || '').includes('https://www.googleapis.com/auth/drive.file')) {
    return fallo('Falta el permiso de Google Drive. Vuelve a conectar y deja marcada esa casilla.');
  }
  const email = String(datos.email).toLowerCase();
  const refreshToken = r.refresh_token || '';

  // Buscar usuario y decidir hoja
  const u = await db.buscarUsuario(email);
  let hojaId = u.hoja_id || '';
  if (u.existe !== true && Number(u.total || 0) >= cfg.maxCuentas) {
    return fallo('La prueba ya alcanzó el máximo de ' + cfg.maxCuentas + ' cuentas. Habla con el encargado.');
  }
  if (!refreshToken && u.tiene_llave !== true) {
    return fallo('Google no entregó la autorización permanente. Quita el acceso de la app en myaccount.google.com/permissions y vuelve a conectar.');
  }

  // Crear hoja y poner encabezados (solo la primera vez)
  if (!hojaId) {
    const h = await X.googleJson('POST', 'https://sheets.googleapis.com/v4/spreadsheets', r.access_token, {
      properties: { title: 'Copiloto de reuniones - Historial', timeZone: 'America/Lima' },
      sheets: [{ properties: { title: 'Historial', gridProperties: { frozenRowCount: 1 } } },
               { properties: { title: PESTANA_TX, gridProperties: { frozenRowCount: 1 } } }]
    });
    if (!h.ok || !h.json.spreadsheetId) return fallo('No se pudo crear tu hoja de historial en Google Drive (' + h.status + ').');
    hojaId = h.json.spreadsheetId;
    const enc = await X.googleJson('PUT', 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(hojaId) + '/values/Historial!A1:F1?valueInputOption=RAW',
      r.access_token, { values: [['fecha', 'idReunion', 'numero', 'disparador', 'texto', 'analisis']] });
    if (!enc.ok) log('[conectar] no se pusieron encabezados:', enc.status);
    try {
      const enc2 = await X.googleJson('PUT', 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(hojaId) + '/values/' + encodeURIComponent(PESTANA_TX + '!A1') + '?valueInputOption=RAW',
        r.access_token, { values: [ENCABEZADOS_TX] });
      if (!enc2.ok) log('[conectar] no se pusieron encabezados de la transcripcion:', enc2.status);
    } catch (e) { log('[conectar] encabezados de la transcripcion:', e.message); }
  }

  // Guardar usuario (llave cifrada) y crear el token de este equipo
  const g = await db.guardarUsuario(email, refreshToken, cfg.claveCifrado, hojaId);
  if (!g) return fallo('No se pudo guardar tu cuenta. Intenta de nuevo.');
  accesos.delete(email);
  return { status: 200, json: { ok: true, email: g.email, hojaId: g.hoja_id, appToken: g.app_token, empresa: E.estado(empCfg, g.email) } };
}

// ---------- 3) Desconectar (antes: flujo "Desconectar") ----------
async function rutaDesconectar(body) {
  const r = await db.quitarEquipoOCuenta((body && body.appToken) || 'sin-token', !!(body && body.borrarTodo === true));
  if (r.email && Number(r.cuentas_borradas || 0) > 0) {
    accesos.delete(r.email);
    sesiones.forEach(function (v, k) { if (v.email === r.email) sesiones.delete(k); });
  }
  return { ok: true, email: r.email || null, cuentaBorrada: Number(r.cuentas_borradas || 0) > 0 };
}

// ---------- Archivos de la app ----------
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.zip': 'application/zip'
};
function servirArchivo(req, res, ruta) {
  let rel = decodeURIComponent(ruta.split('?')[0]);
  if (rel === '/' || rel === '') rel = '/index.html';
  const abs = path.normalize(path.join(cfg.publico, rel));
  if (abs.indexOf(path.normalize(cfg.publico) + path.sep) !== 0) { res.writeHead(403); return res.end(); }
  fs.stat(abs, function (err, st) {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('No encontrado'); }
    const ext = path.extname(abs).toLowerCase();
    // index.html y sw.js siempre frescos: asi cada version nueva de la app llega sola
    const sinCache = ext === '.html' || path.basename(abs) === 'sw.js' || ext === '.webmanifest';
    res.writeHead(200, {
      'Content-Type': TIPOS[ext] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': sinCache ? 'no-cache' : 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin'
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(abs).pipe(res);
  });
}

// ---------- Entrar con Microsoft (Outlook personal o de empresa) ----------
// Sin hoja de Google: su historial queda en «Mis reuniones» (la base de datos del Copiloto).
const MS_PERSONAL = '9188040d-6c67-4c5b-b112-36a304b66dad';   // directorio de las cuentas personales (Hotmail/Outlook)
const estadosMs = new Map();   // state -> { origen, vence }
const ORIGENES_MS = ['ventana', 'pagina', 'app', 'chrome-app'];
function urlVueltaMs() { return cfg.urlPublica.replace(/\/+$/, '') + RUTA_MS_VUELTA; }

function rutaMsInicio(req, res) {
  if (!cfg.msClientId || !cfg.msClientSecret) return paginaMs(res, 'ventana', { error: 'Entrar con Microsoft todavía no está activado en el servidor.' });
  const q = new URL(req.url, 'http://x').searchParams;
  const origen = ORIGENES_MS.includes(q.get('origen')) ? q.get('origen') : 'pagina';
  const ahora = Date.now();
  estadosMs.forEach(function (v, k) { if (v.vence < ahora) estadosMs.delete(k); });
  const state = crypto.randomBytes(24).toString('hex');
  estadosMs.set(state, { origen: origen, vence: ahora + 15 * 60 * 1000 });
  const url = 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize?' + new URLSearchParams({
    client_id: cfg.msClientId, response_type: 'code', redirect_uri: urlVueltaMs(), response_mode: 'query',
    scope: 'openid email profile', state: state, prompt: 'select_account'
  }).toString();
  res.writeHead(302, { Location: url, 'Cache-Control': 'no-store' });
  res.end();
}

// Correo confiable: en cuentas personales, el que verificó Microsoft; en cuentas de empresa, el usuario (UPN),
// cuyo dominio la empresa tuvo que demostrar que es suyo (el campo «email» de empresa lo puede escribir cualquiera)
function correoMs(d) {
  const valido = function (c) { c = String(c || '').trim().toLowerCase(); return /^[^\s@#]+@[^\s@]+\.[^\s@]+$/.test(c) ? c : ''; };
  if (d.tid === MS_PERSONAL) return valido(d.email) || valido(d.preferred_username);
  if (String(d.preferred_username || '').includes('#EXT#')) return '';   // invitado de otra empresa
  return valido(d.preferred_username);
}

async function rutaMsVuelta(req, res) {
  const q = new URL(req.url, 'http://x').searchParams;
  const st = estadosMs.get(String(q.get('state') || ''));
  if (st) estadosMs.delete(String(q.get('state')));
  const origen = st ? st.origen : 'pagina';
  const fallo = function (msg) { log('[microsoft]', msg); return paginaMs(res, origen, { error: msg }); };
  if (!st || st.vence < Date.now()) return fallo('La conexión con Microsoft venció. Vuelve a intentarlo.');
  if (q.get('error')) {
    const desc = String(q.get('error_description') || '');
    if (q.get('error') === 'access_denied' && !/AADSTS65004|consent/i.test(desc)) return paginaMs(res, origen, { cancelado: true });
    if (/AADSTS90094|AADSTS90095|admin/i.test(desc)) return fallo('Tu empresa pide que un administrador apruebe el Copiloto antes de usarlo. Pídeselo a tu área de sistemas.');
    return fallo('Microsoft no permitió entrar (' + String(q.get('error')) + ').');
  }
  const code = String(q.get('code') || '');
  if (!code) return fallo('Microsoft no devolvió el código.');
  const r = (await X.postForm('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
    client_id: cfg.msClientId, client_secret: cfg.msClientSecret, code: code, redirect_uri: urlVueltaMs(),
    grant_type: 'authorization_code', scope: 'openid email profile'
  })).json || {};
  if (!r.id_token) return fallo('Microsoft no aceptó el código (' + (r.error || 'sin detalle') + ').');
  let d = {};
  try { d = JSON.parse(Buffer.from(r.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')); }
  catch (e) { return fallo('No se pudo leer la identidad de Microsoft.'); }
  if (d.aud !== cfg.msClientId) return fallo('El código no corresponde a esta app.');
  if (!d.tid || !String(d.iss || '').startsWith('https://login.microsoftonline.com/' + d.tid + '/')) return fallo('La identidad de Microsoft no es válida.');
  const email = correoMs(d);
  if (!email) return fallo('Entra con tu propia cuenta de Outlook o de tu empresa (las cuentas de invitado no sirven).');
  const u = await db.buscarUsuario(email);
  if (u.existe !== true && Number(u.total || 0) >= cfg.maxCuentas) return fallo('La prueba ya alcanzó el máximo de ' + cfg.maxCuentas + ' cuentas. Habla con el encargado.');
  const g = await db.guardarUsuario(email, '', cfg.claveCifrado, '');
  if (!g || !g.app_token) return fallo('No se pudo guardar tu cuenta.');
  log('[microsoft] conectado', email.replace(/^(.).*@/, '$1***@'), d.tid === MS_PERSONAL ? '(personal)' : '(empresa)');
  return paginaMs(res, origen, { ok: true, email: g.email, hojaId: g.hoja_id || '', appToken: g.app_token, empresa: E.estado(empCfg, g.email) });
}

// Pagina de vuelta: deja la cuenta en este navegador y regresa al Copiloto (ventanita, pagina, app o Chrome -> app)
function paginaMs(res, origen, datos) {
  const json = JSON.stringify(Object.assign({ tipo: 'copiloto-microsoft' }, datos)).replace(/</g, '\\u003c');
  const destino = origen === 'chrome-app' ? '/?vincularApp=1' : '/';
  const html = '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Copiloto de Reuniones</title><style>body{font:16px/1.5 system-ui,sans-serif;display:flex;min-height:90vh;align-items:center;justify-content:center;background:#f4f7f6;color:#1f2a2e}' +
    '.c{max-width:360px;padding:24px;text-align:center}a{display:inline-block;margin-top:14px;padding:12px 18px;border-radius:10px;background:#0f766e;color:#fff;text-decoration:none;font-weight:700}</style></head>' +
    '<body><div class="c" id="c">Conectando…</div><script>(function(){var d=' + json + ',o=' + JSON.stringify(origen) + ',dest=' + JSON.stringify(destino) + ';' +
    'var c=document.getElementById("c");' +
    'if(d.ok){try{localStorage.setItem("copiloto.cuenta.email",d.email);localStorage.setItem("copiloto.cuenta.hojaId",d.hojaId||"");localStorage.setItem("copiloto.cuenta.token",d.appToken);' +
    'localStorage.setItem("copiloto.cuenta.proveedor","microsoft");localStorage.setItem("copiloto.google.omitido","");' +
    'localStorage.setItem("copiloto.empresa",JSON.stringify(d.empresa&&d.empresa.activo?d.empresa:{}));}catch(e){}}' +
    'if(o==="ventana"&&window.opener){try{window.opener.postMessage(d,location.origin);}catch(e){}window.close();}' +
    'if(d.ok){c.textContent="✓ Conectado. Volviendo al Copiloto…";location.replace(dest);return;}' +
    'c.textContent=d.cancelado?"No se conectó la cuenta.":("⚠️ "+d.error);var a=document.createElement("a");a.href="/";a.textContent="Volver al Copiloto";c.appendChild(document.createElement("br"));c.appendChild(a);' +
    '})();</script></body></html>';
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  res.end(html);
}

// ---------- Servidor ----------
const servidor = http.createServer(async function (req, res) {
  const ruta = (req.url || '/').split('?')[0];
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  try {
    if (ruta === '/healthz') {
      try { await db.ping(); return responderJson(res, 200, { status: 'ok' }); }
      catch (e) { return responderJson(res, 503, { status: 'sin base de datos' }); }
    }

    if (ruta === RUTA_MS_INICIO && req.method === 'GET') return rutaMsInicio(req, res);
    if (ruta === RUTA_MS_VUELTA && req.method === 'GET') return await rutaMsVuelta(req, res);
    const esApi = ruta === RUTA_CHAT || ruta === RUTA_CONECTAR || ruta === RUTA_DESCONECTAR || ruta === RUTA_PREGUNTAR || ruta === RUTA_ESTADO || ruta === RUTA_ANALISIS || ruta === RUTA_REUNIONES || ruta === RUTA_OPINION || ruta === RUTA_IMPORTAR || ruta === RUTA_VIDEO || ruta === RUTA_VIDEO_PARTE;
    if (!esApi) {
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
      return servirArchivo(req, res, ruta);
    }

    let cors = {};
    if (!mismoSitio(req)) {
      cors = cabecerasCors(req);
      if (cors === null) return responderJson(res, 403, { ok: false, error: 'Origen no permitido' });
    }
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    if (req.method !== 'POST') return responderJson(res, 405, { ok: false, error: 'Usa POST' }, cors);
    // Partes de un video: binario, sin limite por minuto (las limita la velocidad de subida), con token y trabajo activo
    if (ruta === RUTA_VIDEO_PARTE) {
      const ctxV = await db.leerContexto('video', String(req.headers['x-app-token'] || 'sin-token'), false);
      if (!ctxV.email) { req.resume(); return responderJson(res, 200, { ok: false, error: 'Conecta tu cuenta de Google.' }, cors); }
      const q = new URL(req.url, 'http://x').searchParams;
      const buf = await leerBinario(req, 9 * 1024 * 1024);
      return responderJson(res, 200, V.parte(ctxV.email, String(q.get('trabajo') || ''), Number(q.get('parte')), buf), cors);
    }
    if (!permitido('ip:' + ip, cfg.peticionesPorIpMinuto)) return responderJson(res, 429, { ok: false, error: 'Demasiadas peticiones. Espera un minuto.' }, cors);

    const body = await leerCuerpo(req, ruta === RUTA_IMPORTAR ? 14 * 1024 * 1024 : (ruta === RUTA_CHAT || ruta === RUTA_PREGUNTAR || ruta === RUTA_ANALISIS) ? 512 * 1024 : 16 * 1024);
    const quien = String((body.metadata && body.metadata.appToken) || body.appToken || body.code || ('ip:' + ip)).slice(0, 80);
    if (!permitido('p:' + quien, cfg.peticionesPorMinuto)) return responderJson(res, 429, { ok: false, error: 'Demasiadas peticiones. Espera un minuto.', output: '⚠️ Demasiadas peticiones seguidas. Espera un minuto.' }, cors);

    if (ruta === RUTA_CHAT) {
      const r = await rutaChat(body);
      responderJson(res, 200, { output: r.output }, cors);
      if (r.despues) setImmediate(r.despues);
      return;
    }
    if (ruta === RUTA_PREGUNTAR) {
      const r = await rutaPreguntar(body);
      return responderJson(res, 200, r, cors);
    }
    if (ruta === RUTA_VIDEO) {
      const r = await rutaVideo(body);
      return responderJson(res, 200, r, cors);
    }
    if (ruta === RUTA_IMPORTAR) {
      const r = await rutaImportar(body);
      return responderJson(res, 200, r, cors);
    }
    if (ruta === RUTA_OPINION) {
      const r = await rutaOpinion(body);
      return responderJson(res, 200, r, cors);
    }
    if (ruta === RUTA_REUNIONES) {
      const r = await rutaReuniones(body);
      return responderJson(res, 200, r, cors);
    }
    if (ruta === RUTA_ANALISIS) {
      const r = await rutaAnalisis(body);
      return responderJson(res, 200, r, cors);
    }
    if (ruta === RUTA_ESTADO) {
      // Que sabe la app de esta persona: si su empresa le da la IA y cuanto lleva usado (nunca la clave)
      const ctx = body.appToken ? await db.leerContexto('estado', String(body.appToken), false) : {};
      let plan = null;
      if (ctx.email) { try { plan = await db.planDe(ctx.email); } catch (e) { plan = null; } }
      return responderJson(res, 200, { ok: true, conectado: !!ctx.email, empresa: E.estado(empCfg, ctx.email || ''), microsoft: !!(cfg.msClientId && cfg.msClientSecret), plan: plan }, cors);
    }
    if (ruta === RUTA_CONECTAR) {
      const r = await rutaConectar(body);
      return responderJson(res, r.status, r.json, cors);
    }
    const r = await rutaDesconectar(body);
    return responderJson(res, 200, r, cors);
  } catch (e) {
    log('[error]', ruta, e.status || '', e.message);
    if (!res.headersSent) responderJson(res, e.status || 500, { ok: false, error: e.status ? e.message : 'Error interno del servidor', output: e.status ? undefined : '⚠️ El servidor del copiloto tuvo un problema. Intenta de nuevo en unos segundos.' });
  }
});

// Al apagar o reiniciar el servidor, manda lo que quede pendiente de las transcripciones
function apagar() {
  Promise.all([colaHistorial.enviarTodo(), colaTx.enviarTodo()]).finally(function () { process.exit(0); });
  setTimeout(function () { process.exit(0); }, 8000).unref();
}
process.on('SIGTERM', apagar);
process.on('SIGINT', apagar);

function iniciar() {
  const faltan = ['googleClientId', 'googleClientSecret', 'claveCifrado', 'dbHost', 'dbUser', 'dbPassword'].filter(function (k) { return !cfg[k]; });
  if (faltan.length) { console.error('Faltan variables en el .env:', faltan.join(', ')); process.exit(1); }
  db.crearPool(cfg);
  db.prepararReuniones().catch(function (e) { log('[reuniones] no se pudo preparar la tabla:', e.message); });
  // Privacidad: tablas cerradas al exterior, plan de cada cuenta y borrado de lo vencido (al arrancar y cada 12 h)
  db.prepararReuniones().then(function () { return db.prepararOpiniones(); }).then(function () { return db.prepararPrivacidad(); }).then(function () {
    const limpiar = function () { db.limpiarDatosViejos().then(function (n) { if (n.reuniones || n.sesiones) log('[privacidad] borradas', n.reuniones, 'reuniones vencidas y', n.sesiones, 'conversaciones viejas'); }).catch(function (e) { log('[privacidad] limpieza:', e.message); }); };
    limpiar(); setInterval(limpiar, 12 * 3600 * 1000).unref();
  }).catch(function (e) { log('[privacidad] no se pudo preparar:', e.message); });
  if (E.activo(empCfg)) {
    E.conectarBd(db.sumarGastoEmpresa);
    db.prepararEmpresa().then(function () { return db.leerGastoEmpresa(E.mesActual()); })
      .then(function (filas) { E.cargar(filas, E.mesActual()); log('Modo empresa: ' + empCfg.proveedor + ' para ' + empCfg.correos.length + ' correo(s)/dominio(s); gastado este mes: $' + E.usadoTotal().toFixed(2) + ' de $' + empCfg.usdTotal); })
      .catch(function (e) { log('[empresa] no se pudo leer el gasto del mes:', e.message); });
  } else if (empCfg.clave) log('[empresa] hay EMPRESA_CLAVE pero falta EMPRESA_PROVEEDOR o EMPRESA_CORREOS: el modo empresa está apagado');
  // Reuniones que nadie terminó (ventana cerrada o recargada): se analizan y se guardan solas en «Mis reuniones»
  const minAuto = Number(process.env.AUTO_GUARDAR_MIN || 30);
  if (minAuto > 0) {
    const auto = function () { require('./recuperar').autoGuardar(minAuto).then(function (n) { if (n) log('[auto] guardadas solas', n, 'reuniones que nadie terminó'); }).catch(function (e) { log('[auto]', e.message); }); };
    setTimeout(auto, 60000).unref(); setInterval(auto, 10 * 60000).unref();
  }
  servidor.listen(cfg.puerto, function () { log('Copiloto escuchando en el puerto ' + cfg.puerto + ' · app en ' + cfg.publico); });
}

module.exports = { servidor, cfg, empCfg, transcripcionDeSheets, analizarComo: function (body, email) { return E.correr(function () { return rutaAnalisisInterna(body, email); }); }, sesiones, accesos, transcripciones, enviarTranscripcion, colaHistorial, colaTx };

if (require.main === module) iniciar();
