'use strict';
// Modo empresa: la empresa pone UNA clave de IA en el servidor (.env) y sus personas usan el copiloto
// sin crear ni pegar claves. La clave nunca sale del servidor.
// Cada llamada a la IA se mide con los tokens que devuelve el proveedor y se suma al gasto del mes
// de esa persona; hay un tope por persona y un tope total por mes para que nunca haya sorpresas.
const { AsyncLocalStorage } = require('async_hooks');
const { fechaLima } = require('./fechas');

const als = new AsyncLocalStorage();

// USD por millón de tokens [entrada, salida] y USD por búsqueda en internet (noviembre de 2026)
const PRECIOS = [
  [/haiku-5-5/, 0.10, 0.50, 0.01],
  [/claude/, 2, 10, 0.01],
  [/flash-lite/, 0.30, 2.50, 0.035],
  [/gemini/, 1.5, 9, 0.035],
  [/gpt-4\.1-mini/, 0.40, 1.60, 0.01],
  [/gpt-6-luna|luna/, 0.10, 0.50, 0.01],
  [/gpt-oss-120b/, 0.15, 0.60, 0],
  [/gpt-oss-20b/, 0.075, 0.30, 0],
  [/deepseek/, 0.30, 1.20, 0.001]
];
const NOMBRES = { groq: 'Groq', gemini: 'Google Gemini', openai: 'OpenAI', claude: 'Claude' };

function leerConfig(env) {
  env = env || {};
  const correos = String(env.EMPRESA_CORREOS || '').split(/[,\s]+/).map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
  return {
    proveedor: String(env.EMPRESA_PROVEEDOR || '').trim().toLowerCase(),
    clave: String(env.EMPRESA_CLAVE || '').trim(),
    modelo: String(env.EMPRESA_MODELO || '').trim(),
    correos: correos,
    usdPersona: Number(env.EMPRESA_USD_MES || 3),      // tope por persona al mes
    usdTotal: Number(env.EMPRESA_USD_MES_TOTAL || 30),  // tope de toda la empresa al mes
    // Piloto: todos usan solo la IA interna de la empresa (no se aceptan claves propias)
    solo: /^(1|si|sí|true)$/i.test(String(env.EMPRESA_SOLO || '').trim())
  };
}

function activo(c) { return !!(c && c.clave && NOMBRES[c.proveedor] && c.correos.length); }

function elegible(c, email) {
  if (!activo(c) || !email) return false;
  const e = String(email).toLowerCase();
  return c.correos.some(function (x) { return x === '*' || x === e || (x.charAt(0) === '@' && e.endsWith(x)); });
}

// ---------- gasto del mes ----------
const gasto = new Map();      // "email|2026-11" -> USD
const total = new Map();      // "2026-11" -> USD
let guardarEnBd = null;       // function (email, mes, usd) -> Promise

function mesActual(ms) { return fechaLima(ms || Date.now()).slice(0, 7); }
function usado(email, mes) { return gasto.get(String(email).toLowerCase() + '|' + (mes || mesActual())) || 0; }
function usadoTotal(mes) { return total.get(mes || mesActual()) || 0; }

function sumar(email, usd, mes) {
  if (!(usd > 0)) return;
  mes = mes || mesActual();
  const k = String(email).toLowerCase() + '|' + mes;
  gasto.set(k, (gasto.get(k) || 0) + usd);
  total.set(mes, (total.get(mes) || 0) + usd);
  if (guardarEnBd) guardarEnBd(String(email).toLowerCase(), mes, usd).catch(function (e) { console.error('[empresa] no se guardó el gasto:', e.message); });
}

// Al arrancar: lo gastado este mes (para no empezar en cero tras reiniciar el servidor)
function cargar(filas, mes) {
  (filas || []).forEach(function (f) {
    const k = String(f.email).toLowerCase() + '|' + (f.mes || mes);
    gasto.set(k, Number(f.usd) || 0);
    total.set(f.mes || mes, (total.get(f.mes || mes) || 0) + (Number(f.usd) || 0));
  });
}

function conectarBd(fn) { guardarEnBd = fn; }

// 'persona' | 'total' | ''
function agotado(c, email) {
  if (usadoTotal() >= c.usdTotal) return 'total';
  if (usado(email) >= c.usdPersona) return 'persona';
  return '';
}

// ---------- medir cada llamada ----------
function precio(modelo) {
  for (let i = 0; i < PRECIOS.length; i++) if (PRECIOS[i][0].test(modelo || '')) return PRECIOS[i];
  return [null, 2, 10, 0.01];
}

// Cuánto costó una respuesta del proveedor (sirve para OpenAI, Claude, Gemini y Groq)
function costo(json, modelo, cuerpoEnviado) {
  const j = json || {};
  const u = j.usage || {}, um = j.usageMetadata || {};
  let ent = u.prompt_tokens != null ? u.prompt_tokens : u.input_tokens != null ? u.input_tokens : um.promptTokenCount;
  let sal = u.completion_tokens != null ? u.completion_tokens : u.output_tokens != null ? u.output_tokens : (um.candidatesTokenCount || 0) + (um.thoughtsTokenCount || 0);
  if (ent == null) {
    // El proveedor no dijo cuánto usó: se estima por el tamaño (unos 4 caracteres por token)
    if (!(j.choices || j.content || j.output || j.candidates)) return 0; // falló: no se cobra
    ent = Math.ceil(JSON.stringify(cuerpoEnviado || '').length / 4);
    sal = sal || 500;
  }
  ent = Number(ent) || 0; sal = Number(sal) || 0;
  if (u.cache_read_input_tokens) ent += Number(u.cache_read_input_tokens) * 0.1;
  let busquedas = 0;
  if (u.server_tool_use && u.server_tool_use.web_search_requests) busquedas = Number(u.server_tool_use.web_search_requests) || 0;
  else if (Array.isArray(j.output)) busquedas = j.output.filter(function (o) { return o && o.type === 'web_search_call'; }).length;
  else if (j.candidates && j.candidates[0] && j.candidates[0].groundingMetadata) busquedas = 1;
  const p = precio(modelo || (cuerpoEnviado && cuerpoEnviado.model) || j.model || j.modelVersion);
  return ent / 1e6 * p[1] + sal / 1e6 * p[2] + busquedas * p[3];
}

// Lo llaman externos.js tras cada respuesta de la IA. Solo cuenta si la petición es de alguien de la empresa.
function medir(json, modelo, cuerpoEnviado) {
  const s = als.getStore();
  if (!s || !s.email) return;
  const usd = costo(json, modelo, cuerpoEnviado);
  s.usd = (s.usd || 0) + usd;
  sumar(s.email, usd);
}

// Corre fn con un "contador" propio; quien la llame pone contador.email cuando sabe que usa la IA de la empresa
function correr(fn) { return als.run({ email: '', usd: 0 }, fn); }
function contador() { return als.getStore() || null; }

// ---------- qué IA usa esta petición ----------
function elegirIA(c, email, iaCliente) {
  iaCliente = iaCliente || {};
  const propia = !c.solo && iaCliente.usar === 'propia' && !!iaCliente.clave;
  if (propia || !elegible(c, email)) return { ia: iaCliente, empresa: false };
  const ag = agotado(c, email);
  if (!ag) return { ia: { proveedor: c.proveedor, clave: c.clave, modelo: c.modelo }, empresa: true };
  if (iaCliente.clave && !c.solo) return { ia: iaCliente, empresa: false };
  if (c.solo) return { error: ag === 'total' ? 'La IA de la empresa llegó a su tope de este mes. Avísale a quien administra COLLIX.'
    : 'Llegaste a tu tope de uso de este mes: los consejos y análisis se pausan hasta el día 1. Si necesitas más, avísale a quien administra COLLIX.' };
  return {
    error: ag === 'total'
      ? 'La IA que da tu empresa llegó a su tope de este mes. Avísale a quien administra el copiloto, o pon tu propia clave en Ajustes → Tu IA.'
      : 'Ya usaste la IA que te da tu empresa este mes (se renueva el día 1). Si necesitas más, avísale a quien administra el copiloto o pon tu propia clave en Ajustes → Tu IA.'
  };
}

// Lo que la app puede saber (nunca la clave)
function estado(c, email) {
  if (!elegible(c, email)) return { activo: false };
  const u = usado(email);
  return {
    activo: true,
    proveedor: c.proveedor,
    nombre: NOMBRES[c.proveedor],
    porcentaje: Math.min(100, Math.round(u / c.usdPersona * 100)),
    agotado: agotado(c, email),
    solo: !!c.solo
  };
}

function _reiniciar() { gasto.clear(); total.clear(); guardarEnBd = null; }

module.exports = { leerConfig, activo, elegible, elegirIA, estado, medir, costo, correr, contador, cargar, conectarBd, mesActual, usado, usadoTotal, agotado, _reiniciar };
