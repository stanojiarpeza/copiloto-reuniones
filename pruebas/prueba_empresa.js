'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Modo empresa: la clave de la empresa vive en el servidor; quien esta en la lista no pega ninguna clave
process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.CLAVE_CIFRADO = 'k';
process.env.PUBLIC_DIR = '/home/claude/app_v17'; process.env.RATE_LIMIT_PER_MIN = '1000';
process.env.EMPRESA_PROVEEDOR = 'claude'; process.env.EMPRESA_CLAVE = 'sk-ant-EMPRESA-secreta';
process.env.EMPRESA_CORREOS = '@empresa.pe, jefe@gmail.com'; process.env.EMPRESA_USD_MES = '0.03'; process.env.EMPRESA_USD_MES_TOTAL = '5';
const { execFileSync } = require('child_process');
const pgfalso = require('./pgfalso'); const db = require('../copiloto-servidor/src/db'); db.usar(new pgfalso.Pool());
const S = require('../copiloto-servidor/src/server');
const E = require('../copiloto-servidor/src/empresa');
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5433', '-U', 'postgres', '-At', '-c', q], { encoding: 'utf8' }).trim();
let ok = 0, mal = 0; const t = (n, c, extra) => { if (c) ok++; else { mal++; console.log('FALLA:', n, extra || ''); } };
sql('truncate usuarios cascade'); sql('drop table if exists uso_empresa');
const tA = 'a'.repeat(48), tL = 'l'.repeat(48), tJ = 'j'.repeat(48);
[['ana@empresa.pe', tA], ['luis@gmail.com', tL], ['jefe@gmail.com', tJ]].forEach(([e, tk]) => sql("insert into usuarios(email, refresh_token_cifrado, hoja_id) values ('" + e + "', pgp_sym_encrypt('RT','k'), 'H'); insert into dispositivos(token_hash,email) values (digest('" + tk + "','sha256'),'" + e + "')"));
const realFetch = globalThis.fetch; const R = (o, st) => new Response(JSON.stringify(o), { status: st || 200 });
const llamadas = [];
globalThis.fetch = async function (url, op) {
  url = String(url);
  if (url.startsWith('http://127.0.0.1')) return realFetch(url, op);
  if (/oauth2|sheets/.test(url)) return R({ access_token: 'AT', expires_in: 3599 });
  const clave = (op.headers.Authorization || '').replace('Bearer ', '') || op.headers['x-api-key'] || '';
  llamadas.push(url.replace(/^https:\/\/([^/]+).*/, '$1') + ' ' + clave.slice(0, 14));
  if (url.includes('/v1/messages') && !JSON.parse(op.body).tools) {
    const bm = JSON.parse(op.body);
    const tm = /clasific|JSON|json/.test(JSON.stringify(bm)) ? '{"idioma":"es","traduccion":"","alerta":"ninguna"}' : 'DI AHORA: pregunta por el presupuesto.';
    return R({ content: [{ type: 'text', text: tm }], usage: { input_tokens: 6000, output_tokens: 300 }, stop_reason: 'end_turn' });
  }
  if (url.includes('/v1/messages')) return R({ content: [{ type: 'server_tool_use' }, { type: 'text', text: 'El dólar está a S/ 3.40.', citations: [{ url: 'https://www.bcrp.gob.pe/x', title: 'BCRP' }] }], usage: { input_tokens: 9000, output_tokens: 400, server_tool_use: { web_search_requests: 1 } } });
  const b = JSON.parse(op.body);
  const txt = /clasific|JSON|json/.test(JSON.stringify(b.messages)) ? '{"idioma":"es","traduccion":"","alerta":"ninguna"}' : 'DI AHORA: pregunta por el presupuesto.';
  return R({ choices: [{ message: { content: txt } }], usage: { prompt_tokens: 6000, completion_tokens: 300 } });
};
async function post(base, ruta, body) { const r = await realFetch(base + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return r.json(); }
(async function () {
  E.conectarBd(db.sumarGastoEmpresa); await db.prepararEmpresa();
  await new Promise((r) => S.servidor.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + S.servidor.address().port;
  const CHAT = '/webhook/b7d2e9a4-0002-4c22-8b02-000000000002/chat';
  // 1) estado
  let e = await post(base, '/webhook/copiloto-estado', { appToken: tA });
  t('ana es de la empresa', e.empresa.activo === true && e.empresa.nombre === 'Claude', JSON.stringify(e));
  t('nunca devuelve la clave', !JSON.stringify(e).includes('sk-ant'));
  e = await post(base, '/webhook/copiloto-estado', { appToken: tL });
  t('luis no es de la empresa', e.empresa.activo === false);
  e = await post(base, '/webhook/copiloto-estado', { appToken: tJ });
  t('correo suelto en la lista', e.empresa.activo === true);
  // 2) preguntar sin clave propia: usa la de la empresa y busca en internet con Claude
  llamadas.length = 0;
  let r = await post(base, '/webhook/copiloto-preguntar', { sessionId: 's1', appToken: tA, ia: { proveedor: 'groq', clave: '' }, pregunta: '¿dólar hoy?', buscar: true });
  t('responde con la IA de la empresa', r.ok && /3\.40/.test(r.respuesta) && r.busco, JSON.stringify(r));
  t('usó la clave de la empresa', llamadas.length === 1 && llamadas[0].includes('sk-ant-EMPRESA'), llamadas.join(' | '));
  const g1 = E.usado('ana@empresa.pe');
  t('midió el gasto (tokens + búsqueda)', Math.abs(g1 - (9000 / 1e6 * 0.10 + 400 / 1e6 * 0.50 + 0.01)) < 1e-9, g1);
  t('guardó el gasto en la base', Math.abs(Number(sql("select usd from uso_empresa where email='ana@empresa.pe'")) - g1) < 1e-9);
  // 3) luis sin clave: como siempre
  r = await post(base, '/webhook/copiloto-preguntar', { sessionId: 's2', appToken: tL, ia: { proveedor: 'groq', clave: '' }, pregunta: 'hola' });
  t('luis sin clave ve el aviso de siempre', !r.ok && /Falta configurar tu IA/.test(r.error));
  // 4) quien prefiere su propia clave
  llamadas.length = 0;
  r = await post(base, '/webhook/copiloto-preguntar', { sessionId: 's3', appToken: tA, ia: { proveedor: 'gemini', clave: 'AIzaPROPIA', usar: 'propia' }, pregunta: 'hola', buscar: false });
  t('usa su propia clave si lo elige', r.ok && llamadas[0].includes('AIzaPROPIA'), llamadas.join(' | '));
  t('eso no suma al gasto de la empresa', E.usado('ana@empresa.pe') === g1);
  // 5) copiloto en vivo (chat) con la clave de la empresa
  llamadas.length = 0;
  const out = await post(base, CHAT, { sessionId: 'reu1', chatInput: 'CLIENTE: [Juan] Me interesa pero no sé si tenemos presupuesto para esto este año', metadata: { appToken: tA, ia: { proveedor: 'groq', clave: '' }, perfil: { escenario: 'Venta', objetivo: 'cerrar' } } });
  const out2 = await post(base, CHAT, { sessionId: 'reu1', chatInput: 'analiza', metadata: { appToken: tA, ia: { proveedor: 'groq', clave: '' }, perfil: { escenario: 'Venta', objetivo: 'cerrar' } } });
  t('el copiloto en vivo funciona sin clave propia', !/Falta configurar/.test((out.output || '') + (out2.output || '')) && /presupuesto/.test(out2.output || ''), out.output + ' / ' + out2.output);
  t('las llamadas del copiloto usan la clave de la empresa', llamadas.length > 0 && llamadas.every((l) => l.includes('sk-ant-EMPRESA')), llamadas.join(' | '));
  const g2 = E.usado('ana@empresa.pe');
  t('el copiloto también suma al gasto', g2 > g1, g2);
  // 6) tope por persona: 0.03 USD
  for (let i = 0; i < 6; i++) { r = await post(base, '/webhook/copiloto-preguntar', { sessionId: 's1', appToken: tA, ia: { proveedor: 'groq', clave: '' }, pregunta: 'otra ' + i, buscar: true }); if (!r.ok) break; }
  t('se cortó al pasar 0,03 USD', E.usado('ana@empresa.pe') >= 0.03 && E.usado('ana@empresa.pe') < 0.03 + 0.012, E.usado('ana@empresa.pe'));
  t('al pasar el tope avisa con claridad', !r.ok && /Ya usaste la IA que te da tu empresa este mes/.test(r.error), JSON.stringify(r));
  e = await post(base, '/webhook/copiloto-estado', { appToken: tA });
  t('estado: agotado', e.empresa.agotado === 'persona' && e.empresa.porcentaje === 100, JSON.stringify(e));
  const chatAg = await post(base, CHAT, { sessionId: 'reu1', chatInput: 'analiza', metadata: { appToken: tA, ia: { proveedor: 'groq', clave: '' } } });
  t('el copiloto en vivo también avisa', /Ya usaste la IA que te da tu empresa/.test(chatAg.output || ''), chatAg.output);
  llamadas.length = 0;
  r = await post(base, '/webhook/copiloto-preguntar', { sessionId: 's1', appToken: tA, ia: { proveedor: 'gemini', clave: 'AIzaPROPIA' }, pregunta: 'sigo', buscar: false });
  t('agotado + clave propia guardada: sigue con la suya', r.ok && llamadas[0].includes('AIzaPROPIA'), llamadas.join(' | '));
  // 7) al reiniciar el servidor recuerda lo gastado
  const antes = E.usado('ana@empresa.pe'); E._reiniciar();
  E.cargar(await db.leerGastoEmpresa(E.mesActual()), E.mesActual()); E.conectarBd(db.sumarGastoEmpresa);
  t('tras reiniciar recuerda el gasto del mes', Math.abs(E.usado('ana@empresa.pe') - antes) < 1e-9, E.usado('ana@empresa.pe') + ' vs ' + antes);
  // 8) la app: jefe@gmail.com (dentro del tope) no ve ningún paso de clave
  const { chromium } = require('playwright');
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const pg = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errores = []; pg.on('pageerror', (x) => errores.push(x.message));
  await pg.addInitScript((a) => { localStorage.setItem('copiloto.autoConsejos', '1');
    if (localStorage.getItem('copiloto.url')) return;
    const s = (k, v) => localStorage.setItem('copiloto.' + k, v);
    s('url', a.u); s('cuenta.email', 'jefe@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', a.t); s('guia.vista', '1');
  }, { u: base + CHAT, t: tJ });
  await pg.goto(base + '/'); await pg.waitForTimeout(1200);
  t('app: guardó el estado de la empresa', await pg.evaluate(() => JSON.parse(localStorage.getItem('copiloto.empresa') || '{}').activo === true));
  t('app: sin aviso de configurar IA', !(await pg.isVisible('#avisoIA')));
  await pg.evaluate(() => { document.getElementById('panelAjustes').open = true; });
  t('app: Ajustes muestra la IA de la empresa', await pg.isVisible('#iaEmpresa') && !(await pg.isVisible('#iaClave')));
  console.log('   texto:', (await pg.textContent('#iaEmpresa')).replace(/\s+/g, ' ').trim().slice(0, 140));
  await pg.locator('#iaEmpresa').scrollIntoViewIfNeeded(); await pg.screenshot({ path: '/tmp/capturas/empresa_ajustes.png' });
  await pg.evaluate(() => window.__copiloto.abrirGuia(2)); await pg.waitForTimeout(300);
  t('app: la guía dice que la IA ya está lista', await pg.isVisible('#gEmpresa2') && !(await pg.isVisible('#gClave')));
  await pg.screenshot({ path: '/tmp/capturas/empresa_guia.png' });
  await pg.click('#gSaltar');
  await pg.click('#atPreguntar'); await pg.fill('#pTexto', '¿dólar hoy?'); await pg.click('#pEnviar');
  await pg.waitForFunction(() => /3\.40/.test(document.getElementById('pLista').textContent), null, { timeout: 8000 }).catch(() => {});
  t('app: «Pregúntale» funciona sin clave', /3\.40/.test(await pg.textContent('#pLista')));
  // quiere su propia clave: vuelven los campos
  await pg.evaluate(() => { document.getElementById('panelAjustes').open = true; });
  await pg.check('#iaPropia');
  t('app: «Prefiero mi propia clave» muestra los campos', await pg.isVisible('#iaClave'));
  t('errores en la página: ninguno', errores.length === 0, errores.join(' | '));
  await b.close(); S.servidor.close();
  console.log('prueba_empresa:', ok, 'bien,', mal, 'mal'); process.exit(mal ? 1 : 0);
})().catch((x) => { console.error(x); process.exit(1); });
