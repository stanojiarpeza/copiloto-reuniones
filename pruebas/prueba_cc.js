'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Extension 1.3.0: cuando el Copiloto escucha, enciende sola los subtitulos de Meet; y la app avisa si llegan en ingles
process.env.ALLOWED_ORIGINS = 'https://copiloto-app.duckdns.org';
process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.CLAVE_CIFRADO = 'k';
process.env.PUBLIC_DIR = '/home/claude/app_v17'; process.env.RATE_LIMIT_PER_MIN = '5000';
const EXT = process.argv[2] || '/home/claude/ext_130';
const fs = require('fs'); const { execFileSync } = require('child_process');
const pgfalso = require('./pgfalso'); const db = require('../copiloto-servidor/src/db'); db.usar(new pgfalso.Pool());
const S = require('../copiloto-servidor/src/server');
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5433', '-U', 'postgres', '-At', '-c', q], { encoding: 'utf8' }).trim();
sql('truncate usuarios cascade');
const tok = 'd'.repeat(48);
sql("insert into usuarios(email, refresh_token_cifrado, hoja_id) values ('stanoji@gmail.com', pgp_sym_encrypt('RT','k'), 'H'); insert into dispositivos(token_hash,email) values (digest('" + tok + "','sha256'),'stanoji@gmail.com')");
const realFetch = globalThis.fetch; const R = (o) => new Response(JSON.stringify(o), { status: 200 });
globalThis.fetch = async function (url, op) {
  url = String(url);
  if (url.startsWith('http://127.0.0.1')) return realFetch(url, op);
  if (/oauth2|sheets/.test(url)) return R({ access_token: 'AT', expires_in: 3599 });
  const b = JSON.parse(op.body);
  if (b.messages[0].role === 'user') return R({ choices: [{ message: { content: '{"idioma":"es","alerta":"ninguna","hay_compromiso":false}' } }] });
  return R({ choices: [{ message: { content: 'DI AHORA: ok' } }] });
};
// Meet simulado: los subtitulos empiezan APAGADOS; el boton CC los enciende (como el Meet real)
const MEET = '<title>Meet</title><button id="cc" aria-label="Activar subtítulos (c)" aria-pressed="false">CC</button><button aria-label="Salir de la llamada">x</button>' +
  '<script>document.getElementById("cc").addEventListener("click", function () { var on = this.getAttribute("aria-pressed") === "true"; this.setAttribute("aria-pressed", String(!on)); this.setAttribute("aria-label", (on ? "Activar" : "Desactivar") + " subtítulos (c)"); window.__clics = (window.__clics || 0) + 1;' +
  ' var r = document.getElementById("caja"); if (!on && !r) { r = document.createElement("div"); r.id = "caja"; r.setAttribute("role", "region"); r.setAttribute("aria-label", "Subtítulos"); document.body.appendChild(r); } else if (on && r) r.remove(); });' +
  'window.__decir = function (quien, texto) { var c = document.getElementById("caja"); if (!c) return false; var b = document.createElement("div"); b.className = "nMcdL"; b.innerHTML = "<img><span class=NWpY1d></span><div class=ygicle></div>"; b.children[1].textContent = quien; b.children[2].textContent = texto; c.appendChild(b); return true; };</script>';
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA:', n, x === undefined ? '' : x); } };
(async function () {
  await new Promise((r) => S.servidor.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + S.servidor.address().port;
  const { chromium } = require('playwright');
  fs.rmSync('/tmp/perfil-cc', { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext('/tmp/perfil-cc', { executablePath: '/usr/bin/google-chrome', headless: true,
    args: ['--disable-extensions-except=' + EXT, '--load-extension=' + EXT], viewport: { width: 1280, height: 800 } });
  await ctx.route(/https:\/\/meet\.google\.com\/.*/, (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><html><body>' + MEET + '</body></html>' }));
  await ctx.route(/^https:\/\/copiloto-app\.duckdns\.org\//, async (route) => { const r = await route.fetch({ url: route.request().url().replace('https://copiloto-app.duckdns.org', base) }); route.fulfill({ response: r }); });
  let sw = ctx.serviceWorkers()[0]; if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 10000 });
  t('versión 1.3.0', (await sw.evaluate(() => chrome.runtime.getManifest().version)) === '1.3.0');
  const app = await ctx.newPage(); const errores = []; app.on('pageerror', (e) => errores.push(e.message));
  await app.addInitScript((a) => { localStorage.setItem('copiloto.autoConsejos', '1'); const s = (k, v) => localStorage.setItem('copiloto.' + k, v);
    s('cuenta.email', 'stanoji@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', a.tok); s('ia.proveedor', 'groq'); s('ia.clave', 'gsk_x');
    s('pf.escenario', 'Venta'); s('pf.objetivo', 'Cerrar'); s('url', a.url); s('fuente', 'subs'); s('miNombre', 'Stanoji Arpeza'); s('guia.vista', '1'); s('aviso.recordar', '1'); s('idiomaReunion', 'es'); },
  { tok, url: 'https://copiloto-app.duckdns.org/webhook/b7d2e9a4-0002-4c22-8b02-000000000002/chat' });
  await app.goto('https://copiloto-app.duckdns.org/'); await app.waitForTimeout(1200);
  const meet = await ctx.newPage(); await meet.goto('https://meet.google.com/abc-defg-hij'); await meet.waitForTimeout(1000);
  t('al entrar, los subtítulos están apagados', !(await meet.evaluate(() => !!document.getElementById('caja'))));
  t('sin escuchar, la extensión NO toca el CC', !(await meet.evaluate(() => window.__clics || 0)));
  await app.bringToFront(); await app.click('#btnEmpezar'); await app.waitForTimeout(400);
  console.log('   app dice:', (await app.textContent('#subsEstado')).slice(0, 110));
  t('la app menciona que en Meet los activa sola', /los activo yo/.test(await app.textContent('#subsEstado')));
  await meet.waitForFunction(() => !!document.getElementById('caja'), null, { timeout: 8000 }).catch(() => {});
  t('al empezar, la extensión encendió el CC de Meet', await meet.evaluate(() => !!document.getElementById('caja') && window.__clics === 1), await meet.evaluate(() => window.__clics));
  const ins = await meet.evaluate(() => (document.querySelector('[data-copiloto="insignia"]') || {}).textContent || '');
  console.log('   insignia:', ins);
  await meet.evaluate(() => window.__decir('John Smith', 'Hola, estamos revisando proveedores de internet para la oficina y queremos cotizar'));
  await app.waitForFunction(() => /proveedores/.test(document.body.innerText), null, { timeout: 6000 }).catch(() => {});
  t('los subtítulos llegan a la app', /proveedores/.test(await app.innerText('body')));
  t('insignia: los activé por ti', /los activé por ti/.test(await meet.evaluate(() => document.querySelector('[data-copiloto="insignia"]').textContent)));
  // la persona apaga los subtitulos a mano: la extension los vuelve a encender (pocas veces)
  await meet.click('#cc'); await meet.waitForTimeout(7500);
  t('si se apagan mientras escucha, los vuelve a encender', await meet.evaluate(() => !!document.getElementById('caja')));
  // al detener, ya no los toca
  await app.bringToFront(); await app.click('#btnEmpezar'); await app.waitForTimeout(600);
  const clicsAntes = await meet.evaluate(() => window.__clics);
  await meet.click('#cc'); await meet.waitForTimeout(7500);
  t('detenido: no vuelve a encenderlos', (await meet.evaluate(() => window.__clics)) === clicsAntes + 1 && !(await meet.evaluate(() => !!document.getElementById('caja'))));
  // aviso de idioma: Meet transcribe en ingles una reunion en espanol
  await meet.click('#cc'); await app.bringToFront(); await app.click('#btnEmpezar'); await app.waitForTimeout(600);
  t('aviso de idioma oculto al empezar', await app.evaluate(() => document.getElementById('avisoIdiomaSubs').hidden));
  const frasesRaras = ['Well the price for you is in the way that we have', 'So they say that it is not the time for this one', 'And we were with the people of the other company', 'But if you can do it then we will go with them'];
  for (const f of frasesRaras) { await meet.evaluate((x) => window.__decir('Juan Pérez', x), f); await meet.waitForTimeout(300); }
  await app.waitForTimeout(800);
  t('avisa que los subtítulos llegan en inglés', !(await app.evaluate(() => document.getElementById('avisoIdiomaSubs').hidden)));
  console.log('   aviso:', (await app.textContent('#avisoIdiomaSubs')).slice(0, 150));
  await app.locator('#avisoIdiomaSubs').scrollIntoViewIfNeeded(); await app.screenshot({ path: '/tmp/capturas/aviso_idioma.png' });
  await app.click('#avisoIdiomaOk');
  t('«Ya lo cambié» lo oculta', await app.evaluate(() => document.getElementById('avisoIdiomaSubs').hidden));
  // en espanol normal no avisa
  await app.evaluate(() => { document.getElementById('avisoIdiomaSubs').hidden = true; });
  for (let i = 0; i < 6; i++) await meet.evaluate((x) => window.__decir('Juan Pérez', x), 'Bueno, nosotros queremos saber cuál es el precio para la oficina de Lima y cuándo pueden instalar el servicio de internet');
  await app.waitForTimeout(600);
  t('en español no hay aviso', await app.evaluate(() => document.getElementById('avisoIdiomaSubs').hidden));
  t('errores en la app: ninguno', !errores.length, errores.join(' | '));
  await ctx.close(); S.servidor.close();
  console.log('prueba_cc:', ok, 'bien,', mal, 'mal'); process.exit(mal ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
