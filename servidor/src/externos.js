'use strict';
// Llamadas a la IA de cada persona y a Google (OAuth y Sheets). Nunca se guardan ni se registran las claves.

const E = require('./empresa'); // mide el gasto cuando se usa la IA de la empresa

const PROVEEDORES = {
  groq:   { url: 'https://api.groq.com/openai/v1/chat/completions', modelo: 'openai/gpt-oss-20b', extra: { reasoning_effort: 'low' } },
  gemini: { url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', modelo: 'gemini-3.5-flash-lite', extra: { reasoning_effort: 'low' } },
  openai: { url: 'https://api.openai.com/v1/chat/completions', modelo: 'gpt-4.1-mini', extra: {} },
  claude: { url: 'https://api.anthropic.com/v1/chat/completions', modelo: 'claude-haiku-5-5', extra: {}, sinTemperatura: true }
};

function peticionIA(ia, mensajes, maxTokens, temperatura) {
  ia = ia || {};
  const prov = PROVEEDORES[ia.proveedor] || PROVEEDORES.groq;
  const modelo = String(ia.modelo || '').trim() || prov.modelo;
  const body = Object.assign({ model: modelo, messages: mensajes, max_tokens: maxTokens }, prov.extra);
  // Los modelos nuevos de Claude rechazan "temperature" (deprecated): no se envia
  if (!prov.sinTemperatura) body.temperature = temperatura;
  return { url: prov.url, clave: ia.clave || '', body: body, nativoClaude: ia.proveedor === 'claude' };
}

// Claude por su API propia (/v1/messages): la compatible con OpenAI falla con los modelos nuevos.
// Devuelve el mismo formato que OpenAI ({choices:[{message:{content}}]}) para que el resto no cambie.
async function llamarClaude(pet, timeoutMs) {
  const b = pet.body || {};
  const sistema = (b.messages || []).filter(function (m) { return m.role === 'system'; }).map(function (m) { return m.content; }).join('\n\n');
  const msgs = (b.messages || []).filter(function (m) { return m.role !== 'system'; })
    .map(function (m) { return { role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '') }; });
  if (!msgs.length) msgs.push({ role: 'user', content: '.' });
  // Sin "pensar": los modelos nuevos piensan antes de responder y gastaban todo el max_tokens en eso
  const cuerpo = { model: b.model, max_tokens: Math.max(b.max_tokens || 0, 1500), messages: msgs, thinking: { type: 'disabled' } };
  if (sistema) cuerpo.system = sistema;
  const cab = { 'x-api-key': pet.clave, 'anthropic-version': '2023-06-01' };
  let r = await pedirJson('https://api.anthropic.com/v1/messages', cab, cuerpo, timeoutMs || 25000);
  let j = r.json || {};
  // Si el modelo no acepta apagar el pensamiento, se reintenta sin eso y con más espacio
  if (!r.ok && /thinking/i.test(JSON.stringify(j))) {
    delete cuerpo.thinking; cuerpo.max_tokens = 6000;
    r = await pedirJson('https://api.anthropic.com/v1/messages', cab, cuerpo, timeoutMs || 25000);
    j = r.json || {};
  }
  if (!r.ok) {
    const msg = (j.error && j.error.message) || j.message || ('error ' + r.status);
    return { error: { message: msg, type: j.error && j.error.type }, status: r.status };
  }
  const texto = (j.content || []).filter(function (c) { return c.type === 'text'; }).map(function (c) { return c.text || ''; }).join('').trim();
  if (!texto) return { error: { message: 'Claude respondió vacío (' + (j.stop_reason || 'sin motivo') + ')' } };
  return { choices: [{ message: { content: texto } }], usage: j.usage };
}

// Por qué falló la IA, en palabras simples. Se decide por el código HTTP y el tipo de error del proveedor
// (antes se buscaba «401» o «permission» en todo el JSON y cualquier error salía como «clave no válida»).
function motivoError(j) {
  j = j || {};
  const st = Number(j.status || (j.error && j.error.status) || 0);
  const tipo = String((j.error && (j.error.type || j.error.code || j.error.status)) || '').toLowerCase();
  const msg = String((j.error && j.error.message) || j.message || '');
  const m = msg.toLowerCase();
  if (/credit balance|insufficient|billing|payment|saldo/.test(m)) return 'la cuenta de IA se quedó sin saldo (hay que recargar créditos)';
  if (st === 401 || /authentication|invalid.?api.?key|invalid x-api-key|incorrect api key|api key not valid/.test(tipo + ' ' + m)) return 'la clave no es válida';
  if (st === 403 || /permission/.test(tipo)) return 'la clave no tiene permiso para este modelo (' + msg.slice(0, 120) + ')';
  if (st === 429 || /rate.?limit|quota|resource_exhausted/.test(tipo + ' ' + m)) return 'llegó al límite de uso por minuto de la cuenta de IA (espera un poco)';
  if (st === 529 || st === 503 || /overloaded/.test(tipo + ' ' + m)) return 'la IA está saturada en este momento (vuelve a intentar en unos segundos)';
  if (/too large|413|context.?length|too long/.test(m) || st === 413) return 'la reunión es muy larga para esta IA; pide algo más corto';
  if (/model/.test(m) && /not.?found|does not exist|invalid model|unknown model|not supported/.test(m)) return 'el modelo no existe para este proveedor (' + msg.slice(0, 120) + ')';
  if (st >= 500) return 'la IA tuvo un error interno (' + st + '); vuelve a intentar';
  return msg ? msg.slice(0, 200) : 'sin respuesta';
}
function anotarError(donde, pet, j) {
  try { console.log(new Date().toISOString() + ' [ia] error ' + donde + ' · ' + ((pet && pet.body && pet.body.model) || '') + ' · ' + (j.status || '') + ' · ' + motivoError(j) + ' · ' + String((j.error && j.error.message) || j.message || '').slice(0, 200)); } catch (e) { /* nada */ }
}
const reintentable = function (j) { const st = Number((j && j.status) || 0); return st === 529 || st === 503 || st === 500 || /overloaded/i.test(JSON.stringify((j && j.error) || '')); };
const esperar = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

// Como el nodo HTTP de n8n con "never error": siempre devuelve un objeto, nunca lanza
async function llamarIA(pet, timeoutMs) {
  let j = await llamarIAUnaVez(pet, timeoutMs);
  if ((j.error || j.status) && !j.choices && reintentable(j)) { await esperar(1500); j = await llamarIAUnaVez(pet, timeoutMs); }   // saturada: un reintento
  if ((j.error || j.status) && !j.choices) anotarError((pet && pet.nativoClaude) ? 'claude' : String((pet && pet.url) || '').replace(/^https?:\/\/([^/]+).*/, '$1'), pet, j);
  return j;
}
async function llamarIAUnaVez(pet, timeoutMs) {
  if (pet && pet.nativoClaude) return llamarClaude(pet, timeoutMs);
  try {
    const res = await fetch(pet.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + pet.clave },
      body: JSON.stringify(pet.body),
      signal: AbortSignal.timeout(timeoutMs || 25000)
    });
    const texto = await res.text();
    let j;
    try { j = JSON.parse(texto); } catch (e) { j = { message: texto.slice(0, 300) }; }
    if (Array.isArray(j)) j = j[0] || {};
    if (!res.ok && j && typeof j === 'object') j.status = res.status;
    if (res.ok) E.medir(j, pet.body && pet.body.model, pet.body);
    return j || {};
  } catch (e) {
    return { message: e && e.name === 'TimeoutError' ? 'la IA tardó demasiado en responder' : 'no se pudo contactar a la IA (' + (e && e.message || 'error') + ')' };
  }
}

async function postForm(url, datos, timeoutMs) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(datos).toString(),
    signal: AbortSignal.timeout(timeoutMs || 15000)
  });
  let j = {};
  try { j = await res.json(); } catch (e) {}
  return { ok: res.ok, status: res.status, json: j || {} };
}

async function googleJson(metodo, url, token, cuerpo, timeoutMs) {
  const res = await fetch(url, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    signal: AbortSignal.timeout(timeoutMs || 15000)
  });
  let j = {};
  try { j = await res.json(); } catch (e) {}
  return { ok: res.ok, status: res.status, json: j || {} };
}

// ---------- Preguntale a tu IA: con o sin busqueda en internet ----------
// Cada proveedor busca en internet de forma distinta. Si la busqueda falla (por ejemplo, el plan gratis
// de Gemini no la incluye), se responde igual sin buscar y se avisa.
async function pedirJson(url, cabeceras, cuerpo, timeoutMs) {
  try {
    const res = await fetch(url, {
      method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, cabeceras),
      body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(timeoutMs || 45000)
    });
    const t = await res.text();
    let j; try { j = JSON.parse(t); } catch (e) { j = { message: t.slice(0, 300) }; }
    if (Array.isArray(j)) j = j[0] || {};
    if (res.ok) E.medir(j, (cuerpo && cuerpo.model) || (j && j.modelVersion), cuerpo);
    return { ok: res.ok, status: res.status, json: j || {} };
  } catch (e) {
    return { ok: false, status: 0, json: { message: e && e.name === 'TimeoutError' ? 'la IA tardó demasiado en responder' : 'no se pudo contactar a la IA' } };
  }
}

function unicas(fuentes) {
  const vistas = {};
  return fuentes.filter(function (f) {
    if (!f || !f.url || !/^https?:\/\//.test(f.url) || vistas[f.url]) return false;
    vistas[f.url] = 1; return true;
  }).slice(0, 8).map(function (f) { return { titulo: String(f.titulo || f.url).slice(0, 160), url: String(f.url) }; });
}


// El plan gratis de Groq acepta pocos tokens por minuto (unos 8000): una consulta con toda una reunión larga
// se rechaza siempre ("Request too large"), por más que se espere. Para Groq se manda solo lo más reciente.
const GROQ_TRANSCRIPCION = 12000; // caracteres de la transcripción (lo último de la reunión)
const GROQ_HISTORIAL = 1500;      // caracteres por mensaje anterior del chat
function compactarParaGroq(mensajes) {
  const marca = 'TRANSCRIPCION DE LA REUNION';
  return (mensajes || []).map(function (m, i) {
    let c = String(m.content || '');
    const k = c.indexOf(marca);
    if (k >= 0) {
      const salto = c.indexOf('\n', k);
      const cab = c.slice(0, salto + 1), tx = c.slice(salto + 1);
      if (tx.length > GROQ_TRANSCRIPCION) c = cab + '(...inicio de la reunión omitido; esto es lo más reciente...)\n' + tx.slice(-GROQ_TRANSCRIPCION);
    } else if (i < mensajes.length - 1 && c.length > GROQ_HISTORIAL) {
      c = c.slice(0, GROQ_HISTORIAL) + '...';
    }
    return { role: m.role, content: c };
  });
}

const BUSCADORES = {
  gemini: async function (ia, sistema, mensajes) {
    const modelo = String(ia.modelo || '').trim() || PROVEEDORES.gemini.modelo;
    const r = await pedirJson('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(modelo) + ':generateContent',
      { 'x-goog-api-key': ia.clave }, {
        systemInstruction: { parts: [{ text: sistema }] },
        contents: mensajes.map(function (m) { return { role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }; }),
        tools: [{ google_search: {} }],
        generationConfig: { maxOutputTokens: 1500, temperature: 0.4 }
      });
    const cand = r.json.candidates && r.json.candidates[0];
    const texto = cand && cand.content && (cand.content.parts || []).map(function (p) { return p.text || ''; }).join('').trim();
    if (!r.ok || !texto) return { error: r.json, status: r.status };
    const chunks = (cand.groundingMetadata && cand.groundingMetadata.groundingChunks) || [];
    return { texto: texto, fuentes: unicas(chunks.map(function (c) { return c.web && { titulo: c.web.title, url: c.web.uri }; })) };
  },
  // Groq retiró groq/compound-mini (sep. 2026); ahora se busca con la herramienta browser_search de los modelos gpt-oss
  groq: async function (ia, sistema, mensajes) {
    mensajes = compactarParaGroq(mensajes);
    // Todo en un solo mensaje: browser_search de Groq rechaza (400) algunas conversaciones por turnos
    const partes = [sistema];
    mensajes.forEach(function (m, i) {
      const ultimo = i === mensajes.length - 1;
      partes.push((ultimo ? 'PREGUNTA ACTUAL DEL USUARIO' : (m.role === 'assistant' ? 'TU RESPUESTA ANTERIOR' : 'USUARIO')) + ':\n' + m.content);
    });
    const r = await pedirJson(PROVEEDORES.groq.url, { Authorization: 'Bearer ' + ia.clave }, {
      model: 'openai/gpt-oss-120b', messages: [{ role: 'user', content: partes.join('\n\n').slice(-60000) }],
      tools: [{ type: 'browser_search' }], tool_choice: 'required', reasoning_effort: 'low', max_completion_tokens: 2500, temperature: 0.4
    });
    const msg = r.json.choices && r.json.choices[0] && r.json.choices[0].message;
    // El modelo decidió que no hacía falta buscar (pasa con preguntas generales): no es un error de la persona
    if (!r.ok && /did not call a tool|tool choice is required/i.test(JSON.stringify(r.json || {}))) return { error: r.json, status: r.status, sinBusqueda: true };
    if (!r.ok || !msg || !msg.content) return { error: r.json, status: r.status };
    // Quita las marcas de cita internas de gpt-oss, p. ej. 【1†L13-L18】
    msg.content = String(msg.content).replace(/\s*【[^】]*】/g, '');
    const fuentes = [];
    (msg.executed_tools || []).forEach(function (t) {
      const res = (t.search_results && (t.search_results.results || t.search_results)) || [];
      if (Array.isArray(res)) res.forEach(function (x) { if (x && x.url) fuentes.push({ titulo: x.title || x.url, url: x.url }); });
      if (!fuentes.length && typeof t.output === 'string') {
        (t.output.match(/https?:\/\/[^\s)\]"'<>]+/g) || []).slice(0, 6).forEach(function (u) { fuentes.push({ titulo: u.replace(/^https?:\/\/(www\.)?/, '').split('/')[0], url: u }); });
      }
    });
    return { texto: String(msg.content).trim(), fuentes: unicas(fuentes) };
  },
  openai: async function (ia, sistema, mensajes) {
    const modelo = String(ia.modelo || '').trim() || PROVEEDORES.openai.modelo;
    const r = await pedirJson('https://api.openai.com/v1/responses', { Authorization: 'Bearer ' + ia.clave }, {
      model: modelo, instructions: sistema, input: mensajes, tools: [{ type: 'web_search' }], max_tool_calls: 2, max_output_tokens: 1500
    });
    const textos = []; const fuentes = [];
    (r.json.output || []).forEach(function (o) {
      if (o.type !== 'message') return;
      (o.content || []).forEach(function (c) {
        if (c.type === 'output_text') {
          textos.push(c.text || '');
          (c.annotations || []).forEach(function (a) { if (a.type === 'url_citation') fuentes.push({ titulo: a.title, url: a.url }); });
        }
      });
    });
    const texto = textos.join('\n').trim();
    if (!r.ok || !texto) return { error: r.json, status: r.status };
    return { texto: texto, fuentes: unicas(fuentes) };
  },
  claude: async function (ia, sistema, mensajes) {
    const modelo = String(ia.modelo || '').trim() || PROVEEDORES.claude.modelo;
    const r = await pedirJson('https://api.anthropic.com/v1/messages', { 'x-api-key': ia.clave, 'anthropic-version': '2023-06-01' }, {
      model: modelo, max_tokens: 1500, system: sistema, messages: mensajes,
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 2 }]
    });
    const textos = []; const fuentes = []; let busco = false;
    (r.json.content || []).forEach(function (b) {
      if (b.type === 'server_tool_use' || b.type === 'web_search_tool_result') busco = true;
      if (b.type === 'text') {
        textos.push(b.text || '');
        (b.citations || []).forEach(function (c) { if (c.url) fuentes.push({ titulo: c.title, url: c.url }); });
      }
    });
    const texto = textos.join('').trim();
    if (!r.ok || !texto) return { error: r.json, status: r.status };
    // Claude decide solo si busca: solo se marca "busqué" si de verdad lo hizo
    return { texto: texto, fuentes: unicas(fuentes), busco: busco };
  }
};

// Para Groq (que busca siempre que se le pide): decide aqui si la pregunta necesita internet.
// Claude, Gemini y OpenAI deciden solos si buscan.
function necesitaInternet(pregunta) {
  const p = String(pregunta || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/\b(busca|buscar|buscame|investiga|googlea|en internet|en la web|fuente|noticia|noticias)\b/.test(p)) return true;
  if (/\b(reunion|transcripcion|dijo|dijeron|cliente|resumen|resume|que le (respondo|digo|pregunto)|objecion|propon)\b/.test(p)) return false;
  return /\b(hoy|actual|actualmente|ahora mismo|ultimo|ultima|reciente|este ano|20\d\d|precio|precios|cuesta|cuanto cobra|tarifa|dolar|tipo de cambio|clima|competencia|competidor|empresa|ruc|ley|norma|sunat|mercado|cotizacion|tasa|inflacion|ranking|mejor(es)? (plan|proveedor|opcion))\b/.test(p);
}

// Motivo corto y entendible de por que fallo la busqueda con Groq
function motivoGroq(g) {
  const d = JSON.stringify((g && g.error) || {});
  if (g && g.status === 401 || /invalid.*key|api key|unauthorized/i.test(d)) return 'la clave de Groq no es válida: créala de nuevo';
  if (g && g.status === 413 || /too large/i.test(d)) return 'la reunión es muy larga para el plan gratis de Groq';
  if (g && g.status === 429 || /rate|limit|quota|exhausted/i.test(d)) return 'llegaste al límite gratis de Groq por ahora; prueba en unos minutos';
  const m = g && g.error && ((g.error.error && g.error.error.message) || g.error.message);
  return 'Groq respondió ' + (g && g.status ? g.status : 'con error') + (m ? ': ' + String(m).slice(0, 140) : '');
}

// Devuelve { texto, fuentes, busco, aviso, necesita } o { error } con un mensaje para la persona
async function preguntarIA(ia, sistema, mensajes, buscar) {
  ia = ia || {};
  let aviso = '', necesita = '';
  const buscador = BUSCADORES[ia.proveedor] || BUSCADORES.groq;
  const esGroqProv = !BUSCADORES[ia.proveedor] || ia.proveedor === 'groq';
  const ultima = (mensajes[mensajes.length - 1] || {}).content;
  if (buscar && esGroqProv && !necesitaInternet(ultima)) buscar = false;
  if (buscar) {
    const r = await buscador(ia, sistema, mensajes);
    if (r.texto) return { texto: r.texto, fuentes: r.fuentes || [], busco: r.busco !== false, aviso: '' };
    const detalle = JSON.stringify(r.error || {});
    if (r.status === 401 || /authentication|invalid.?api.?key|invalid x-api-key|incorrect api key/i.test(detalle)) return { error: 'la clave no es válida' };
    // Plan B gratis: buscar con Groq si la persona tiene clave de Groq (la del audio)
    const claveGroq = ia.proveedor === 'groq' ? '' : String(ia.claveGroq || '').trim();
    if (/^gsk_/.test(claveGroq)) {
      const g = await BUSCADORES.groq({ clave: claveGroq }, sistema, mensajes);
      if (g.texto) return { texto: g.texto, fuentes: g.fuentes || [], busco: true, aviso: 'Busqué en internet con tu clave de Groq.' };
      if (!g.sinBusqueda) aviso = 'Intenté buscar en internet con tu clave de Groq, pero no funcionó (' + motivoGroq(g) + '). Esta vez respondí con lo que ya sé.';
    } else if (ia.proveedor === 'groq') {
      if (!r.sinBusqueda) aviso = 'No pude buscar en internet con tu clave de Groq (' + motivoGroq(r) + '), así que respondí con lo que ya sé.';
    } else {
      aviso = 'Para buscar en internet gratis, agrega tu clave de Groq aquí abajo. Esta vez respondí con lo que ya sé.';
      necesita = 'groq';
    }
  }
  const esGroq = !PROVEEDORES[ia.proveedor] || ia.proveedor === 'groq';
  const pet = peticionIA(ia, [{ role: 'system', content: sistema }].concat(esGroq ? compactarParaGroq(mensajes) : mensajes), 1500, 0.4);
  const j = await llamarIA(pet, 45000);
  const texto = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
  if (texto) return { texto: String(texto).trim(), fuentes: [], busco: false, aviso: aviso, necesita: necesita };
  return { error: motivoError(j) };
}

// Importar reuniones: Claude lee un PDF o una foto y devuelve la conversacion como texto
// bloque = { tipo: 'pdf' | 'imagen', mime, base64 }
async function extraerConClaude(ia, bloque) {
  const contenido = bloque.tipo === 'pdf'
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: bloque.base64 } }
    : { type: 'image', source: { type: 'base64', media_type: bloque.mime, data: bloque.base64 } };
  const instruccion = 'Este archivo es de una reunion (transcripcion, acta, chat, pizarra, notas o captura). ' +
    'Copia TODO el contenido de la conversacion como texto plano, en espanol si esta en espanol, sin resumir ni inventar. ' +
    'Si se sabe quien habla, escribe cada intervencion en su propia linea con el formato "Nombre: lo que dijo". ' +
    'Si hay horas, ponlas al inicio entre corchetes, por ejemplo "[10:05] Ana: ...". ' +
    'Si es una pizarra, acta o notas sin hablantes, copia el texto tal cual, linea por linea. ' +
    'Si no hay nada legible, responde solo: SIN TEXTO';
  const r = await pedirJson('https://api.anthropic.com/v1/messages', { 'x-api-key': ia.clave, 'anthropic-version': '2023-06-01' },
    { model: (PROVEEDORES.claude || {}).modelo || 'claude-haiku-5-5', max_tokens: 8000, thinking: { type: 'disabled' },
      messages: [{ role: 'user', content: [contenido, { type: 'text', text: instruccion }] }] }, 120000);
  const j = r.json || {};
  if (!r.ok) return { error: (j.error && j.error.message) || j.message || ('error ' + r.status) };
  const texto = (j.content || []).filter(function (c) { return c.type === 'text'; }).map(function (c) { return c.text || ''; }).join('').trim();
  if (!texto || /^SIN TEXTO$/i.test(texto)) return { error: 'no encontré texto legible en el archivo' };
  return { texto: texto };
}

module.exports = { motivoError, extraerConClaude, compactarParaGroq, PROVEEDORES, peticionIA, llamarIA, postForm, googleJson, preguntarIA, necesitaInternet };
