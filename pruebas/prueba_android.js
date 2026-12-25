'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// App de Android: micrófono nativo, consejos como notificación, conectar Google dentro de la app y cosas solo de la web ocultas
process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.CLAVE_CIFRADO = 'k';
process.env.PUBLIC_DIR = '/home/claude/nodejs/copiloto-servidor/public'; process.env.RATE_LIMIT_PER_MIN = '5000';
const { execFileSync } = require('child_process');
const sqlq = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5433', '-U', 'postgres', '-At', '-c', q], { encoding: 'utf8' }).trim();
sqlq('truncate usuarios cascade');
sqlq("insert into usuarios(email, refresh_token_cifrado, hoja_id) values ('jefe@gmail.com', pgp_sym_encrypt('RT','k'), 'H'); insert into dispositivos(token_hash,email) values (digest('" + 'z'.repeat(48) + "','sha256'),'jefe@gmail.com')");
const realFetch = globalThis.fetch; const pedidos = []; const canjes = [];
globalThis.fetch = async function (url, op) {
  url = String(url);
  if (url.startsWith('http://127.0.0.1')) return realFetch(url, op);
  const R = (o) => new Response(JSON.stringify(o), { status: 200 });
  if (/oauth2\.googleapis\.com\/token/.test(url) && /grant_type=authorization_code/.test(String(op && op.body))) {
    canjes.push(String(op.body));
    const idt = 'x.' + Buffer.from(JSON.stringify({ aud: 'c', email: 'nuevo@gmail.com', email_verified: true })).toString('base64url') + '.y';
    return R({ access_token: 'AT2', id_token: idt, refresh_token: 'RT2', expires_in: 3599, scope: 'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/drive.file' });
  }
  if (/sheets\.googleapis\.com\/v4\/spreadsheets$/.test(url)) return R({ spreadsheetId: 'H2' });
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
  const b = await chromium.launch();
  const ruta = async (p) => p.route(/^https:\/\/copiloto-app\.duckdns\.org\//, async (route) => { const rr = await route.fetch({ url: route.request().url().replace('https://copiloto-app.duckdns.org', base) }); route.fulfill({ response: rr }); });
  const pg = await b.newPage({ viewport: { width: 400, height: 850 }, isMobile: true, hasTouch: true });
  const errores = []; pg.on('pageerror', (e) => errores.push(e.message));
  await ruta(pg);
  await pg.addInitScript(() => { localStorage.setItem('copiloto.autoConsejos', '1'); localStorage.setItem('copiloto.autoConsejos', '1');
    window.__llamadas = [];
    window.CopilotoAndroid = { empezar: (l) => __llamadas.push('empezar:' + l), detener: () => __llamadas.push('detener'), consejo: (t) => __llamadas.push('consejo:' + t), abrir: (u) => __llamadas.push('abrir:' + u), version: () => '1' };
    const s = (k, v) => localStorage.setItem('copiloto.' + k, v);
    s('fuente', 'mic'); s('guia.vista', '1'); s('aviso.recordar', '1'); s('terminar.sinConfirmar', '1'); s('cuenta.email', 'jefe@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', 'z'.repeat(48)); s('ia.proveedor', 'groq'); s('ia.clave', 'gsk_x'); s('pf.escenario', 'Venta'); s('pf.objetivo', 'Cerrar');
  });
  await pg.goto(base + '/'); await pg.waitForTimeout(1500);
  const voz = (ev) => pg.evaluate((ev) => window.__copilotoVoz(ev), ev);
  const llamadas = () => pg.evaluate(() => window.__llamadas.slice());
  t('la página usa la voz de Android', await pg.evaluate(() => typeof window.__copilotoVoz === 'function' && !!window.webkitSpeechRecognition));
  t('no dice «Usa Chrome o Edge»', !/Usa Chrome o Edge|no puede escuchar/.test(await pg.evaluate(() => document.body.innerText)));
  await pg.click('#btnEmpezar'); await pg.waitForTimeout(800);
  t('al tocar Empezar se enciende el micrófono de Android', (await llamadas()).some((x) => /^empezar:es/.test(x)), JSON.stringify(await llamadas()));
  // Simula a Android mandando frases (pantalla apagada: la página sigue viva)
  const frases = ['Buenos días, queremos cotizar el servicio para tres oficinas', 'Tenemos un presupuesto de tres mil soles mensuales y necesitamos empezar en enero', '¿Cuánto tiempo toma la instalación y qué incluye el soporte?'];
  for (const f of frases) {
    await voz({ tipo: 'inicio' });
    await voz({ tipo: 'parcial', texto: f.split(' ').slice(0, 4).join(' ') });
    await voz({ tipo: 'final', texto: f });
    await voz({ tipo: 'fin' });
    await pg.waitForTimeout(400);
  }
  await pg.waitForTimeout(5000);
  const tx = await pg.evaluate(() => document.getElementById('turnos').innerText);
  t('lo que escuchó Android aparece en la transcripción', /presupuesto de tres mil soles/i.test(tx) && /tres oficinas/i.test(tx), tx);
  t('el servidor recibió las frases', pedidos.some((x) => /tres mil soles/.test(x)), pedidos.length);
  t('no se detuvo entre frases', !(await llamadas()).includes('detener'), JSON.stringify(await llamadas()));
  const ll = await llamadas();
  t('el consejo se manda a Android (para la notificación)', ll.some((x) => /^consejo:/.test(x)), JSON.stringify(ll));
  await pg.click('#btnEmpezar'); await pg.waitForTimeout(1200);
  t('al detener se apaga el micrófono de Android', (await llamadas()).includes('detener'), JSON.stringify(await llamadas()));
  t('sin errores de JavaScript', !errores.length, errores);
  await pg.screenshot({ path: '/tmp/android_app.png' });

  // En Chrome del celular con ?vincularApp=1: el botón para volver a la app lleva la cuenta
  const pc = await b.newPage({ viewport: { width: 400, height: 850 } });
  await ruta(pc);
  await pc.addInitScript(() => { localStorage.setItem('copiloto.autoConsejos', '1'); localStorage.setItem('copiloto.autoConsejos', '1'); const s = (k, v) => localStorage.setItem('copiloto.' + k, v); s('guia.vista', '1'); s('aviso.recordar', '1'); s('terminar.sinConfirmar', '1'); s('cuenta.email', 'jefe@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', 'z'.repeat(48)); });
  await pc.goto(base + '/?vincularApp=1'); await pc.waitForTimeout(1500);
  const href = (await pc.getAttribute('#cajaVincularApp a', 'href').catch(() => '')) || '';
  let datos = {};
  try { const b64 = href.match(/d=([^#]+)/)[1].replace(/-/g, '+').replace(/_/g, '/'); datos = JSON.parse(Buffer.from(b64, 'base64').toString('utf8')); } catch (e) {}
  t('en Chrome aparece «Abrir en la app» con la cuenta', /^intent:\/\/vincular\?d=.*package=pe\.copiloto\.reuniones/.test(href) && datos['copiloto.cuenta.token'] === 'z'.repeat(48) && datos['copiloto.cuenta.email'] === 'jefe@gmail.com', href.slice(0, 120));
  await pc.screenshot({ path: '/tmp/android_vincular.png' });
  const pn = await b.newPage(); await ruta(pn); await pn.goto(base + '/'); await pn.waitForTimeout(800);
  t('en la web normal no aparece nada de la app', !(await pn.$('#cajaVincularApp')) && !(await pn.evaluate(() => typeof window.__copilotoVoz === 'function')));
  // Cosas solo de la computadora: ocultas dentro de la app
  const oculto = (sel) => pg.evaluate((sel) => { const e = document.querySelector(sel); return !e || getComputedStyle(e).display === 'none' || !e.offsetParent; }, sel);
  t('en la app no se ve «Instalar app» ni la extensión de Chrome', await oculto('#btnInstalar') && await oculto('#avisoExt') && await oculto('#gExtCaja'));
  t('en la app no se elige cómo escuchar (siempre micrófono)', await oculto('#fuente') && (await pg.evaluate(() => localStorage.getItem('copiloto.fuente'))) === 'mic');

  // Conectar Google DENTRO de la app (app 1.1): ventanita de Android -> código -> servidor
  const pa = await b.newPage({ viewport: { width: 400, height: 850 }, isMobile: true });
  const err2 = []; pa.on('pageerror', (e) => err2.push(e.message));
  await ruta(pa);
  await pa.addInitScript(() => { localStorage.setItem('copiloto.autoConsejos', '1'); localStorage.setItem('copiloto.autoConsejos', '1');
    window.__llamadas = [];
    window.CopilotoAndroid = { empezar: () => {}, detener: () => {}, consejo: () => {}, abrir: (u) => __llamadas.push('abrir:' + u), conectarGoogle: (c) => __llamadas.push('google:' + c), version: () => '1.1' };
    localStorage.setItem('copiloto.guia.vista', '1'); localStorage.setItem('copiloto.aviso.recordar', '1');
  });
  await pa.goto(base + '/'); await pa.waitForTimeout(1200);
  await pa.evaluate(() => document.getElementById('btnGoogleConectar').click()); await pa.waitForTimeout(300);
  let ll2 = await pa.evaluate(() => window.__llamadas.slice());
  t('«Conectar» abre la ventanita de Google de Android (no Chrome)', ll2.some((x) => /^google:\d+-.*apps\.googleusercontent\.com$/.test(x)) && !ll2.some((x) => /^abrir:/.test(x)), JSON.stringify(ll2));
  await pa.evaluate(() => window.__copilotoGoogle({ code: '4/CODIGO-ANDROID' })); await pa.waitForTimeout(2500);
  t('el servidor canjea el código de Android (sin dirección de regreso)', canjes.length === 1 && /code=4%2FCODIGO-ANDROID/.test(canjes[0]) && /redirect_uri=(&|$)/.test(canjes[0]), canjes.join(' | '));
  const cuenta = await pa.evaluate(() => ({ e: localStorage.getItem('copiloto.cuenta.email'), t: localStorage.getItem('copiloto.cuenta.token') }));
  t('queda conectado dentro de la app', /nuevo@gmail\.com/.test(cuenta.e || '') && (cuenta.t || '').length > 20, JSON.stringify(cuenta));
  t('la cuenta se guardó en el servidor', sqlq("select count(*) from usuarios where email='nuevo@gmail.com'") === '1');
  // Si el celular no puede (sin servicios de Google): se conecta por Chrome
  await pa.evaluate(() => { localStorage.removeItem('copiloto.cuenta.email'); localStorage.removeItem('copiloto.cuenta.token'); window.__llamadas.length = 0; });
  await pa.reload(); await pa.waitForTimeout(1000);
  await pa.evaluate(() => document.getElementById('btnGoogleConectar').click()); await pa.waitForTimeout(300);
  await pa.evaluate(() => window.__copilotoGoogle({ error: 'error' })); await pa.waitForTimeout(300);
  ll2 = await pa.evaluate(() => window.__llamadas.slice());
  t('si la ventanita falla, se conecta por Chrome', ll2.some((x) => /^abrir:.*vincularApp=1/.test(x)), JSON.stringify(ll2));
  // Si la persona cancela: no pasa nada raro
  await pa.evaluate(() => { window.__llamadas.length = 0; document.getElementById('btnGoogleConectar').click(); }); await pa.waitForTimeout(200);
  await pa.evaluate(() => window.__copilotoGoogle({ cancelado: true })); await pa.waitForTimeout(300);
  ll2 = await pa.evaluate(() => window.__llamadas.slice());
  t('si cancela, no abre Chrome', !ll2.some((x) => /^abrir:/.test(x)), JSON.stringify(ll2));
  t('sin errores de JavaScript al conectar', !err2.length, err2);
  // Con la app 1.0 (sin ventanita de Google) sigue funcionando por Chrome
  const pv = await b.newPage({ viewport: { width: 400, height: 850 }, isMobile: true });
  await ruta(pv);
  await pv.addInitScript(() => { localStorage.setItem('copiloto.autoConsejos', '1'); localStorage.setItem('copiloto.autoConsejos', '1'); window.__llamadas = []; window.CopilotoAndroid = { empezar: () => {}, detener: () => {}, consejo: () => {}, abrir: (u) => __llamadas.push('abrir:' + u), version: () => '1' }; localStorage.setItem('copiloto.guia.vista', '1'); localStorage.setItem('copiloto.aviso.recordar', '1'); });
  await pv.goto(base + '/'); await pv.waitForTimeout(1000);
  await pv.evaluate(() => document.getElementById('btnGoogleConectar').click()); await pv.waitForTimeout(300);
  t('la app 1.0 (ya instalada) sigue conectando por Chrome', (await pv.evaluate(() => window.__llamadas.slice())).some((x) => /^abrir:.*vincularApp=1/.test(x)));

  // Caso real: prueba corta donde SOLO hablas tú (YO) y tocas «Terminar y analizar» antes de 30 s
  const py = await b.newPage({ viewport: { width: 400, height: 850 }, isMobile: true });
  const err3 = []; py.on('pageerror', (e) => err3.push(e.message));
  await ruta(py);
  let analisisTx = null;
  py.on('request', (r) => { if (/copiloto-analisis/.test(r.url())) { try { analisisTx = JSON.parse(r.postData() || '{}').transcripcion || ''; } catch (e) {} } });
  await py.addInitScript(() => { localStorage.setItem('copiloto.autoConsejos', '1'); localStorage.setItem('copiloto.autoConsejos', '1');
    window.__llamadas = [];
    window.CopilotoAndroid = { empezar: (l) => __llamadas.push('empezar:' + l), detener: () => __llamadas.push('detener'), consejo: () => {}, abrir: () => {}, version: () => '1.2' };
    const s = (k, v) => localStorage.setItem('copiloto.' + k, v);
    s('fuente', 'mic'); s('guia.vista', '1'); s('aviso.recordar', '1'); s('terminar.sinConfirmar', '1'); s('cuenta.email', 'jefe@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', 'z'.repeat(48)); s('ia.proveedor', 'groq'); s('ia.clave', 'gsk_x'); s('pf.escenario', 'Venta'); s('pf.objetivo', 'Cerrar');
  });
  await py.goto(base + '/'); await py.waitForTimeout(1200);
  await py.click('#btnEmpezar'); await py.waitForTimeout(500);
  await py.evaluate(() => { const y = document.getElementById('btnYo'); if (y) y.click(); }); await py.waitForTimeout(200);
  for (const f of ['Hola, esta es una prueba del copiloto', 'Estoy probando que guarde la reunión aunque hable solo yo']) {
    await py.evaluate((f) => { window.__copilotoVoz({ tipo: 'inicio' }); window.__copilotoVoz({ tipo: 'final', texto: f }); window.__copilotoVoz({ tipo: 'fin' }); }, f);
    await py.waitForTimeout(400);
  }
  await py.click('#btnTerminar'); await py.waitForTimeout(4000);
  const anTexto = await py.evaluate(() => document.getElementById('anCuerpo').innerText);
  t('solo hablaste tú (menos de 30 s): igual se analiza', !/Todavía no hay conversación/.test(anTexto) && /prueba del copiloto/.test(analisisTx || '') && /hable solo yo/.test(analisisTx || ''), anTexto + ' | ' + analisisTx);
  t('tus frases quedan como YO en la transcripción', /YO: Hola, esta es una prueba/.test(analisisTx || ''), analisisTx);
  t('sin errores de JavaScript (solo tú)', !err3.length, err3);

  await b.close(); console.log('prueba_android: ' + ok + ' bien, ' + mal + ' mal'); process.exit(mal ? 1 : 0);
})();
