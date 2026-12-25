'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// La app en inglés cuando la reunión es «Todos hablan otro idioma → Inglés», y de vuelta al español
process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.CLAVE_CIFRADO = 'k';
process.env.PUBLIC_DIR = '/home/claude/nodejs/copiloto-servidor/public'; process.env.RATE_LIMIT_PER_MIN = '5000';
const { execFileSync } = require('child_process');
const sqlq = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5433', '-U', 'postgres', '-At', '-c', q], { encoding: 'utf8' }).trim();
sqlq('truncate usuarios cascade');
sqlq("insert into usuarios(email, refresh_token_cifrado, hoja_id) values ('jefe@gmail.com', pgp_sym_encrypt('RT','k'), 'H'); insert into dispositivos(token_hash,email) values (digest('" + 'z'.repeat(48) + "','sha256'),'jefe@gmail.com')");
const realFetch = globalThis.fetch; const pedidos = [];
globalThis.fetch = async function (url, op) {
  url = String(url);
  if (url.startsWith('http://127.0.0.1')) return realFetch(url, op);
  const R = (o) => new Response(JSON.stringify(o), { status: 200 });
  if (/oauth2|sheets/.test(url)) return R({ access_token: 'AT', expires_in: 3599 });
  const b = JSON.parse(op.body); const todo = JSON.stringify(b.messages); pedidos.push(todo);
  if (/Responde SOLO con un JSON/.test(todo)) return R({ choices: [{ message: { content: '{"idioma":"en","alerta":"ninguna","importante":true,"por_que":"budget","traduccion":"Tenemos un presupuesto"}' } }] });
  return R({ choices: [{ message: { content: 'DI AHORA: Ask what that budget includes.\nPREGUNTA AHORA: How many offices?' } }] });
};
const pgfalso = require('./pgfalso'); const db = require('../copiloto-servidor/src/db'); db.usar(new pgfalso.Pool());
const S = require('../copiloto-servidor/src/server');
const { chromium } = require('playwright');
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA', n, x === undefined ? '' : String(x).slice(0, 600)); } };
(async () => {
  await new Promise((r) => S.servidor.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + S.servidor.address().port;
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errores = []; pg.on('pageerror', (e) => errores.push(e.message));
  pg.on('response', async (r) => { if (r.url().includes('/api/') && r.status() >= 400) console.log('HTTP', r.status(), r.url(), (await r.text().catch(() => '')).slice(0, 200)); });
  pg.on('requestfailed', (r) => console.log('REQFAIL', r.url(), r.failure() && r.failure().errorText));
  await pg.route(/^https:\/\/copiloto-app\.duckdns\.org\//, async (route) => { const rr = await route.fetch({ url: route.request().url().replace('https://copiloto-app.duckdns.org', base) }); route.fulfill({ response: rr }); });
  await pg.addInitScript(() => { localStorage.setItem('copiloto.autoConsejos', '1'); localStorage.setItem('copiloto.autoConsejos', '1'); const s = (k, v) => localStorage.setItem('copiloto.' + k, v); s('guia.vista', '1'); s('terminar.sinConfirmar', '1'); s('cuenta.email', 'jefe@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', 'z'.repeat(48)); s('ia.proveedor', 'groq'); s('ia.clave', 'gsk_x'); s('pf.escenario', 'Venta'); s('pf.objetivo', 'Cerrar'); });
  await pg.goto(base + '/'); await pg.waitForTimeout(1500);
  const texto = () => pg.evaluate(() => document.body.innerText);
  t('empieza en español', /Empezar/.test(await texto()) && /Consejo de COLLIX/i.test(await texto()));
  // Todos hablan otro idioma → Inglés
  await pg.selectOption('#idiomaReunion', 'otro'); await pg.waitForTimeout(600);
  t('aparece «Which one?» con Inglés', await pg.isVisible('#idiomaCual') && /Which one\?/.test(await texto()), await texto());
  const tx = await texto();
  t('botones en inglés', /\bStart\b/.test(tx) && /Finish and analyze/.test(await pg.textContent('#btnTerminar')) && /Give me a tip now/.test(tx) && /Suggest a question/.test(tx), tx);
  t('sin textos principales en español', !/Dame un consejo ahora|Terminar y analizar|Propón una pregunta|Lo que se escucha/.test(tx), tx);
  t('placeholder en inglés', /Ask your AI/.test(await pg.getAttribute('#qTexto', 'placeholder') || ''), await pg.getAttribute('#qTexto', 'placeholder'));
  await pg.screenshot({ path: '/tmp/app_ingles.png', fullPage: false });
  // Consejo en inglés con etiquetas traducidas
  await pg.evaluate(() => { const c = document.getElementById('consejoCuerpo') || document.querySelector('#consejo .cuerpo, #consejo [data-texto]'); });
  const perfil = await pg.evaluate(() => JSON.stringify(typeof perfilReunion === 'function' ? perfilReunion() : null));
  // Italiano: la app vuelve a español
  await pg.selectOption('#idiomaCual', 'it'); await pg.waitForTimeout(600);
  const tx2 = await texto();
  t('con Italiano la app vuelve al español', /Empezar/.test(tx2) && /Dame un consejo ahora/.test(tx2) && !/Give me a tip now/.test(tx2), tx2);
  await pg.selectOption('#idiomaCual', 'en'); await pg.waitForTimeout(600);
  t('de nuevo en inglés', /Give me a tip now/.test(await texto()));
  await pg.selectOption('#idiomaReunion', 'es'); await pg.waitForTimeout(600);
  const tx3 = await texto();
  t('«Todos hablan español» vuelve al español', /Dame un consejo ahora/.test(tx3) && /Terminar y analizar/.test(await pg.textContent('#btnTerminar')) && !/\bStart\b/.test(tx3), tx3);
  t('el placeholder vuelve al español', /Pregúntale a tu IA/.test(await pg.getAttribute('#qTexto', 'placeholder') || ''), await pg.getAttribute('#qTexto', 'placeholder'));
  // Lo que se pide al servidor lleva ui: en
  await pg.selectOption('#idiomaReunion', 'otro'); await pg.waitForTimeout(400);
  const ui = await pg.evaluate(() => { try { return JSON.parse(localStorage.getItem('copiloto.idiomaCual') || '"en"'); } catch (e) { return localStorage.getItem('copiloto.idiomaCual'); } });
  // Pregúntale a tu IA → el servidor recibe la instrucción de responder en inglés
  await pg.fill('#qTexto', 'What should I ask now?'); await pg.click('#qEnviar'); await pg.waitForTimeout(3500); console.log('RESP', await pg.evaluate(() => (document.getElementById('qResp') || {}).innerText));
  t('el servidor pide la respuesta en inglés', pedidos.some((x) => /usa la app en INGLES/.test(x)), pedidos.length + ' pedidos; ' + (pedidos.slice(-1)[0] || '').slice(0, 300) + ' | perfil=' + await pg.evaluate(() => JSON.stringify(perfilReunion ? perfilReunion() : null)).catch((e) => e.message));
  t('sin errores de JavaScript', !errores.length, errores);
  // textos en español que quedan visibles (para revisar)
  const quedan = await pg.evaluate(() => { const out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { const e = n.parentElement; if (!e || e.closest('script,style,#turnos,#txLista,.burbuja,.v,.parrafo')) continue; const r = e.getBoundingClientRect(); if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden') continue; const s = n.nodeValue.trim(); if (/[áéíóúñ¿¡]|\b(de|la|el|tu|que|para|con|los|las)\b/i.test(s)) out.push(s.slice(0, 80)); } return out; });
  console.log('QUEDAN EN ESPAÑOL:', JSON.stringify(quedan));
  await pg.screenshot({ path: '/tmp/app_ingles2.png' });
  await b.close(); console.log('prueba_app_ingles: ' + ok + ' bien, ' + mal + ' mal'); process.exit(mal ? 1 : 0);
})();
