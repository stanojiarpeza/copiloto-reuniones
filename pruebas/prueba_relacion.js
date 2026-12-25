'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Fase 4: relacionar la reunión nueva con reuniones pasadas (por etiqueta o eligiendo reuniones)
process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.MIN_SEGUNDOS_REUNION = '0'; process.env.CLAVE_CIFRADO = 'k';
process.env.PUBLIC_DIR = '/home/claude/nodejs/copiloto-servidor/public'; process.env.RATE_LIMIT_PER_MIN = '5000';
process.env.ALLOWED_ORIGINS = 'https://copiloto-app.duckdns.org';
const { execFileSync } = require('child_process');
const pgfalso = require('./pgfalso'); const db = require('../copiloto-servidor/src/db'); db.usar(new pgfalso.Pool());
const S = require('../copiloto-servidor/src/server');
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5433', '-U', 'postgres', '-At', '-c', q], { encoding: 'utf8' }).trim();
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA:', n, x === undefined ? '' : x); } };
sql('truncate usuarios cascade'); sql('drop table if exists reuniones');
const tok = 'r'.repeat(48);
sql("insert into usuarios(email, refresh_token_cifrado, hoja_id) values ('jefe@gmail.com', pgp_sym_encrypt('RT','k'), 'H'); insert into dispositivos(token_hash,email) values (digest('" + tok + "','sha256'),'jefe@gmail.com')");
const realFetch = globalThis.fetch; const R = (o) => new Response(JSON.stringify(o), { status: 200 });
const vistos = { copiloto: [], preguntas: [], analisis: [] };
globalThis.fetch = async function (url, op) {
  url = String(url);
  if (url.startsWith('http://127.0.0.1')) return realFetch(url, op);
  if (/oauth2/.test(url)) return R({ access_token: 'AT', expires_in: 3599 });
  if (/sheets/.test(url)) { if (!op || !op.method || op.method === 'GET') return R({ sheets: [{ properties: { sheetId: 1, title: 'Historial' } }, { properties: { sheetId: 2, title: 'Transcripción' } }, { properties: { sheetId: 3, title: 'Análisis de reuniones' } }] }); return R({}); }
  const b = JSON.parse(op.body); const todo = JSON.stringify(b.messages);
  if (/analista de reuniones/.test(todo)) { vistos.analisis.push(todo); return R({ choices: [{ message: { content: JSON.stringify({ titulo: 'Segunda reunión ACME', resumen: 'Se avanzó.' }) } }] }); }
  if (/Responde SOLO con un JSON/.test(todo)) return R({ choices: [{ message: { content: '{"idioma":"es","alerta":"ninguna","importante":true,"por_que":"plazo"}' } }] });
  if (/Entendido\. ¿Qué quieres saber\?/.test(todo)) { vistos.preguntas.push(todo); return R({ choices: [{ message: { content: 'La vez pasada dijeron 5000 soles.' } }] }); }
  vistos.copiloto.push(todo); return R({ choices: [{ message: { content: 'DI AHORA: Retoma el presupuesto de 5000 soles.\nPREGUNTA AHORA: ¿Siguen con ese presupuesto?' } }] });
};
(async function () {
  await db.prepararReuniones();
  await db.guardarReunion({ email: 'jefe@gmail.com', sessionId: 'p1', titulo: 'Primera reunión ACME', fecha: '2026-11-20T10:00:00Z', etiquetas: ['Cliente ACME'],
    analisis: { resumen: 'ACME quiere internet para 20 personas.', cifras_y_datos: ['Presupuesto: 5000 soles al mes'], acuerdos: [{ accion: 'Enviar propuesta', responsable: 'YO', fecha: 'lunes' }], proximos_pasos: ['Demo técnica'] }, transcripcion: 'x' }, 'k');
  await db.guardarReunion({ email: 'jefe@gmail.com', sessionId: 'p2', titulo: 'Otra empresa', fecha: '2026-11-25T10:00:00Z', etiquetas: ['Beta'], analisis: { resumen: 'Nada que ver: 999 dólares.' }, transcripcion: 'x' }, 'k');
  await new Promise((r) => S.servidor.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + S.servidor.address().port;
  const { chromium } = require('playwright');
  const nav = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
  const ctx = await nav.newContext({ viewport: { width: 1366, height: 1000 } });
  await ctx.route(/^https:\/\/copiloto-app\.duckdns\.org\//, async (route) => { const rr = await route.fetch({ url: route.request().url().replace('https://copiloto-app.duckdns.org', base) }); route.fulfill({ response: rr }); });
  const app = await ctx.newPage(); const errores = []; app.on('pageerror', (e) => errores.push(e.message));
  await app.addInitScript((a) => { localStorage.setItem('copiloto.autoConsejos', '1'); const s = (k, v) => localStorage.setItem('copiloto.' + k, v);
    if (!localStorage.getItem('copiloto.cuenta.token')) { s('cuenta.email', 'jefe@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', a.tok); s('ia.proveedor', 'groq'); s('ia.clave', 'gsk_x');
      s('pf.escenario', 'Venta'); s('pf.objetivo', 'Cerrar'); s('url', a.url); s('guia.vista', '1'); s('terminar.sinConfirmar', '1'); } }, { tok, url: 'https://copiloto-app.duckdns.org/webhook/b7d2e9a4-0002-4c22-8b02-000000000002/chat' });
  await app.goto('https://copiloto-app.duckdns.org/'); await app.waitForTimeout(900);
  t('botón "Relacionar con reuniones pasadas" visible', await app.isVisible('#btnRelacion'));
  await app.click('#btnRelacion'); await app.waitForTimeout(800);
  t('muestra mis etiquetas y reuniones', /Cliente ACME/.test(await app.textContent('#relEtiquetas')) && /Primera reunión ACME[\s\S]*|Otra empresa/.test(await app.textContent('#relLista')));
  await app.click('#relEtiquetas button:has-text("Cliente ACME")'); await app.waitForTimeout(600);
  await app.screenshot({ path: '/tmp/relacion_panel.png', clip: { x: 0, y: 0, width: 1366, height: 700 } });
  await app.click('#relListo'); await app.waitForTimeout(200);
  t('queda el chip "🔗 Cliente ACME"', /Cliente ACME/.test(await app.textContent('#relChip')) && await app.isVisible('#relChip'));
  // Un turno con algo importante -> el copiloto recibe el historial
  await app.evaluate(() => { const f = document.getElementById('formManual'); f.querySelector('input').value = 'Necesitamos que esté listo para el 20 de diciembre con las mismas condiciones'; f.requestSubmit(); });
  await app.waitForTimeout(2000);
  const c = vistos.copiloto[vistos.copiloto.length - 1] || '';
  t('el copiloto recibe lo importante de la reunión pasada', /REUNIONES ANTERIORES/.test(c) && /Presupuesto: 5000 soles/.test(c) && /Enviar propuesta — YO — lunes/.test(c), c.slice(0, 300));
  t('y NO la reunión de otra etiqueta', !/999 dólares/.test(c));
  // Pregúntale
  await app.fill('#qTexto', '¿Qué presupuesto nos dijeron la vez pasada?'); await app.click('#qEnviar');
  await app.waitForFunction(() => /5000/.test((document.getElementById('qResp') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
  t('"Pregúntale a tu IA" también conoce las reuniones pasadas', /REUNIONES ANTERIORES RELACIONADAS/.test(vistos.preguntas[0] || '') && /5000 soles/.test(vistos.preguntas[0] || ''));
  // Terminar y analizar
  await app.click('#btnTerminar');
  await app.waitForFunction(() => !document.getElementById('anGuardado').hidden, null, { timeout: 10000 }).catch(() => {});
  t('el análisis final compara con lo anterior', /ANTECEDENTES: REUNIONES ANTERIORES/.test(vistos.analisis[0] || ''));
  t('la reunión nueva hereda la etiqueta', sql("select array_to_string(etiquetas, ',') from reuniones where titulo='Segunda reunión ACME'") === 'Cliente ACME');
  t('al terminar, la relación se limpia para la próxima', !(await app.isVisible('#relChip')));
  // Elegir reuniones sueltas
  await app.click('#btnRelacion'); await app.waitForTimeout(800);
  await app.click('#relLista label:has-text("Otra empresa") input'); await app.click('#relListo'); await app.waitForTimeout(200);
  t('también se pueden elegir reuniones sueltas', /Otra empresa/.test(await app.textContent('#relChip')));
  await app.reload(); await app.waitForTimeout(900);
  t('la relación se recuerda al recargar', /Otra empresa/.test(await app.textContent('#relChip')));
  await app.click('#relChip button'); await app.waitForTimeout(200);
  t('la × la quita', !(await app.isVisible('#relChip')));
  t('sin errores', !errores.length, errores);
  await nav.close();
  console.log('prueba_relacion: ' + ok + ' bien, ' + mal + ' mal'); process.exit(mal ? 1 : 0);
})();
