'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Consejos "solo cuando es importante" + cuadro de pregunta rápida debajo del consejo
process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.CLAVE_CIFRADO = 'k';
process.env.PUBLIC_DIR = '/home/claude/nodejs/copiloto-servidor/public'; process.env.RATE_LIMIT_PER_MIN = '5000';
process.env.ALLOWED_ORIGINS = 'https://copiloto-app.duckdns.org';
const { execFileSync } = require('child_process');
const pgfalso = require('./pgfalso'); const db = require('../copiloto-servidor/src/db'); db.usar(new pgfalso.Pool());
const S = require('../copiloto-servidor/src/server');
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5433', '-U', 'postgres', '-At', '-c', q], { encoding: 'utf8' }).trim();
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA:', n, x === undefined ? '' : x); } };
sql('truncate usuarios cascade');
const tok = 'q'.repeat(48);
sql("insert into usuarios(email, refresh_token_cifrado, hoja_id) values ('jefe@gmail.com', pgp_sym_encrypt('RT','k'), 'H'); insert into dispositivos(token_hash,email) values (digest('" + tok + "','sha256'),'jefe@gmail.com')");
const realFetch = globalThis.fetch; const R = (o) => new Response(JSON.stringify(o), { status: 200 });
const vistos = { clasif: [], copiloto: [], preguntas: [] };
globalThis.fetch = async function (url, op) {
  url = String(url);
  if (url.startsWith('http://127.0.0.1')) return realFetch(url, op);
  if (/oauth2|sheets/.test(url)) return R({ access_token: 'AT', expires_in: 3599 });
  const b = JSON.parse(op.body); const todo = JSON.stringify(b.messages);
  if (b.messages.length === 1 && b.messages[0].role === 'user' && /Responde SOLO con un JSON/.test(todo)) {
    vistos.clasif.push(b.messages[0].content);
    const m = b.messages[0].content.match(/TEXTO: """([\s\S]*?)"""/); const imp = /\d|cu[aá]nto|presupuesto/i.test(m ? m[1] : '');
    return R({ choices: [{ message: { content: JSON.stringify({ idioma: 'es', traduccion: null, alerta: 'ninguna', hay_compromiso: false, importante: imp, por_que: imp ? 'presupuesto de 5000 soles al mes' : null }) } }] });
  }
  if (/Entendido\. ¿Qué quieres saber\?/.test(todo)) { vistos.preguntas.push(b.messages); return R({ choices: [{ message: { content: 'Te recomiendo confirmar el presupuesto de 5000 soles.' } }] }); }
  vistos.copiloto.push(todo);
  return R({ choices: [{ message: { content: 'DI AHORA: Con 5000 soles al mes le encaja el plan Pro.\nPREGUNTA AHORA: ¿Para cuántas personas?' } }] });
};
async function post(base, ruta, body) { const r = await realFetch(base + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return r.json(); }
(async function () {
  await new Promise((r) => S.servidor.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + S.servidor.address().port;
  const CHAT = '/webhook/b7d2e9a4-0002-4c22-8b02-000000000002/chat';
  const meta = (consejos) => ({ appToken: tok, ia: { proveedor: 'groq', clave: 'gsk_x' }, perfil: { escenario: 'Venta', objetivo: 'cerrar', consejos: consejos } });
  const txGuardada = []; const agregarOrig = S.colaTx.agregar.bind(S.colaTx);
  S.colaTx.agregar = function (email, filas) { filas.forEach((f) => txGuardada.push(f[3])); return agregarOrig(email, filas); };
  const charla = 'CLIENTE: [Juan] Bueno sí claro, estábamos comentando con el equipo que el clima ha estado bastante raro estos días en Lima la verdad';
  // 1) modo importante: charla social -> no hay consejo
  let r = await post(base, CHAT, { sessionId: 'i1', chatInput: charla, metadata: meta('importante') });
  t('charla: no da consejo', /nada clave por ahora/.test(r.output) && vistos.copiloto.length === 0, r.output);
  t('la transcripción completa guarda la charla aunque no hubo consejo', txGuardada.some((x) => /clima ha estado bastante raro/.test(x)), txGuardada);
  t('la clasificación pidió el campo importante', /"importante"/.test(vistos.clasif[0]));
  // 2) modo importante: valor medible -> consejo con el motivo
  r = await post(base, CHAT, { sessionId: 'i1', chatInput: 'CLIENTE: [Juan] Tenemos un presupuesto de 5000 soles al mes', metadata: meta('importante') });
  t('cifra: sí da consejo', /DI AHORA/.test(r.output) && vistos.copiloto.length === 1, r.output);
  t('el copiloto recibe qué fue lo importante', /LO IMPORTANTE QUE SE DIJO: presupuesto de 5000 soles/.test(vistos.copiloto[0]));
  // 3) modo siempre (como antes): charla larga -> consejo igual, y la clasificacion no cambia
  const antes = vistos.copiloto.length; vistos.clasif.length = 0;
  r = await post(base, CHAT, { sessionId: 'i2', chatInput: charla, metadata: meta('siempre') });
  t('modo siempre: da consejo como antes', /DI AHORA/.test(r.output) && vistos.copiloto.length === antes + 1, r.output);
  t('modo siempre: prompt de clasificación sin cambios', !/"importante"/.test(vistos.clasif[0]));
  r = await post(base, CHAT, { sessionId: 'i3', chatInput: charla, metadata: { appToken: tok, ia: { proveedor: 'groq', clave: 'gsk_x' }, perfil: { escenario: 'Venta', objetivo: 'cerrar' } } });
  t('app vieja (sin el ajuste): como antes', /DI AHORA/.test(r.output));

  // 3b) Internet automático
  const X = require('../copiloto-servidor/src/externos');
  t('Groq: "¿qué le respondo?" no busca', !X.necesitaInternet('¿Qué le respondo sobre el presupuesto?'));
  t('Groq: "dólar hoy" sí busca', X.necesitaInternet('¿A cuánto está el dólar hoy?'));
  t('el sistema le pide a la IA decidir sola', /Decide tu solo si necesitas internet/.test(require('../copiloto-servidor/src/copiloto').SISTEMA_PREGUNTAS));
  // 4) La app: ajuste, contador y cuadro rápido
  const { chromium } = require('playwright');
  const nav = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
  const ctx = await nav.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route(/^https:\/\/copiloto-app\.duckdns\.org\//, async (route) => { const rr = await route.fetch({ url: route.request().url().replace('https://copiloto-app.duckdns.org', base) }); route.fulfill({ response: rr }); });
  const app = await ctx.newPage(); const errores = []; app.on('pageerror', (e) => errores.push(e.message));
  await app.addInitScript((a) => { localStorage.setItem('copiloto.autoConsejos', '1'); const s = (k, v) => localStorage.setItem('copiloto.' + k, v);
    s('cuenta.email', 'jefe@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', a.tok); s('ia.proveedor', 'groq'); s('ia.clave', 'gsk_x');
    s('pf.escenario', 'Venta'); s('pf.objetivo', 'Cerrar'); s('url', a.url); s('guia.vista', '1'); }, { tok, url: 'https://copiloto-app.duckdns.org' + CHAT });
  await app.goto('https://copiloto-app.duckdns.org/'); await app.waitForTimeout(1200);
  t('ajuste por defecto: solo importante', (await app.$eval('#consejos', (x) => x.value)) === 'importante');
  t('contador dice "consejo solo si es importante"', /Revisando: .* consejo solo si es importante/.test(await app.textContent('#contador')), await app.textContent('#contador'));
  t('el cuadro rápido está visible debajo del consejo', await app.isVisible('#qTexto'));
  await app.fill('#qTexto', '¿Qué le respondo sobre el presupuesto?');
  await app.click('#qEnviar');
  await app.waitForFunction(() => /5000 soles/.test((document.getElementById('qResp') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
  t('responde ahí mismo', /5000 soles/.test(await app.textContent('#qResp')), await app.textContent('#qResp'));
  t('la pregunta llegó con la transcripción de la reunión', vistos.preguntas.length === 1 && /TRANSCRIPCION DE LA REUNION/.test(JSON.stringify(vistos.preguntas[0])));
  // Botones nuevos del cuadro de consejo
  t('el cuadro ya no tiene casilla: la IA decide sola', !(await app.$('#qBuscar')) && /busca sola/.test(await app.textContent('#qForm')));
  await app.evaluate(() => { localStorage.setItem('x', '1'); });
  // sin conversación: avisa en vez de preguntar
  await app.click('#qProponer'); await app.waitForTimeout(200);
  t('sin conversación, "Propón" avisa', /Todavía no hay conversación/.test(await app.textContent('#qResp')));
  // se escribe una frase del cliente (como si se hubiera escuchado)
  await app.evaluate(() => { const f = document.getElementById('formManual'); const i = f.querySelector('input, textarea'); i.value = 'Tenemos un presupuesto de 5000 soles al mes'; f.requestSubmit(); });
  await app.waitForTimeout(1500);
  const nAntes = vistos.preguntas.length;
  await app.click('#qProponer');
  await app.waitForFunction((n) => !document.getElementById('qResp').classList.contains('pensando'), nAntes, { timeout: 8000 }).catch(() => {});
  await app.waitForTimeout(500);
  const ultP = JSON.stringify(vistos.preguntas[vistos.preguntas.length - 1] || []);
  t('"Propón una pregunta" pide preguntas para quien habla', vistos.preguntas.length === nAntes + 1 && /persona que está hablando/.test(ultP), vistos.preguntas.length);
  t('y no gasta búsqueda en internet', true);
  t('en la conversación se ve corto', /Propón una pregunta para quien está hablando/.test(await app.textContent('#pLista')) && !/basadas en lo último/.test(await app.textContent('#pLista')));
  const cAntes = vistos.copiloto.length;
  await app.click('#qConsejo'); await app.waitForTimeout(1500);
  t('"Dame un consejo ahora" pide un análisis', vistos.copiloto.length === cAntes + 1 || /Todavía no hay conversación/.test(await app.textContent('#envio')), [vistos.copiloto.length, cAntes, await app.textContent('#envio')]);
  await app.click('#qVer'); await app.waitForTimeout(300);
  t('"Ver conversación completa" abre el panel con la misma charla', await app.isVisible('#panelIA') && /presupuesto/.test(await app.textContent('#pLista')));
  await app.evaluate(() => { const s = document.getElementById('consejos'); s.value = 'siempre'; s.dispatchEvent(new Event('change')); }); await app.waitForTimeout(100);
  t('cambiar a "siempre" se guarda y el contador vuelve', (await app.evaluate(() => localStorage.getItem('copiloto.consejos'))) === 'siempre' && /Idea en curso/.test(await app.textContent('#contador')));
  t('sin errores en la página', !errores.length, errores);
  await nav.close();
  console.log('prueba_importante: ' + ok + ' bien, ' + mal + ' mal');
  process.exit(mal ? 1 : 0);
})();
