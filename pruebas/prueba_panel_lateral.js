'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Extensión 1.4.0: el Copiloto dentro del panel lateral (iframe) recibe los subtítulos de Meet por el "puerto"
process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.CLAVE_CIFRADO = 'k';
process.env.PUBLIC_DIR = '/home/claude/nodejs/copiloto-servidor/public'; process.env.RATE_LIMIT_PER_MIN = '5000'; process.env.ALLOWED_ORIGINS = 'https://copiloto-app.duckdns.org';
const { execFileSync } = require('child_process');
const sqlq = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5433', '-U', 'postgres', '-At', '-c', q], { encoding: 'utf8' }).trim();
sqlq('truncate usuarios cascade');
sqlq("insert into usuarios(email, refresh_token_cifrado, hoja_id) values ('jefe@gmail.com', pgp_sym_encrypt('RT','k'), 'H'); insert into dispositivos(token_hash,email) values (digest('" + 'z'.repeat(48) + "','sha256'),'jefe@gmail.com')");
const realFetch = globalThis.fetch;
globalThis.fetch = async function (url, op) {
  url = String(url);
  if (url.startsWith('http://127.0.0.1')) return realFetch(url, op);
  const R = (o) => new Response(JSON.stringify(o), { status: 200 });
  if (/oauth2|sheets/.test(url)) return R({ access_token: 'AT', expires_in: 3599 });
  const b = JSON.parse(op.body); const todo = JSON.stringify(b.messages);
  if (/Responde SOLO con un JSON/.test(todo)) return R({ choices: [{ message: { content: '{"idioma":"es","alerta":"ninguna","importante":true,"por_que":"presupuesto"}' } }] });
  return R({ choices: [{ message: { content: 'DI AHORA: Pregunta qué incluye ese presupuesto.\nPREGUNTA AHORA: ¿Para cuántas sedes?' } }] });
};
const pgfalso = require('./pgfalso'); const db = require('../copiloto-servidor/src/db'); db.usar(new pgfalso.Pool());
const S = require('../copiloto-servidor/src/server');
const { chromium } = require('playwright');
const EXT = '/home/claude/ext_140';
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA:', n, x === undefined ? '' : x); } };
const MEET = `<!doctype html><html><body><button id=cc aria-label="Activar subtítulos (c)" aria-pressed="false">CC</button>
<script>window.__clics=0;document.getElementById('cc').onclick=function(){window.__clics++;this.setAttribute('aria-pressed','true');var r=document.createElement('div');r.id='caja';r.setAttribute('role','region');r.setAttribute('aria-label','Subtítulos');document.body.appendChild(r);};
window.__decir=function(q,tx){var c=document.getElementById('caja');if(!c)return false;var b=document.createElement('div');b.className='nMcdL';b.innerHTML='<img><span class=NWpY1d></span><div class=ygicle></div>';b.children[1].textContent=q;b.children[2].textContent=tx;c.appendChild(b);return true;};</script></body></html>`;
(async () => {
  await new Promise((r) => S.servidor.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + S.servidor.address().port;
  require('fs').rmSync('/tmp/perfil-140', { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext('/tmp/perfil-140', { executablePath: '/usr/bin/google-chrome', headless: true, viewport: { width: 420, height: 900 },
    args: ['--disable-extensions-except=' + EXT, '--load-extension=' + EXT] });
  await ctx.route(/meet\.google\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: MEET }));
  await ctx.route(/^https:\/\/copiloto-app\.duckdns\.org\//, async (route) => { const rr = await route.fetch({ url: route.request().url().replace('https://copiloto-app.duckdns.org', base) }); route.fulfill({ response: rr }); });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 10000 });
  const id = sw.url().split('/')[2];
  t('manifest 1.4.0 con panel lateral', await sw.evaluate(() => { const m = chrome.runtime.getManifest(); return m.version === '1.4.27' && m.side_panel.default_path === 'panel.html' && m.permissions.includes('sidePanel') && !m.action.default_popup; }));
  const comp = await sw.evaluate(async () => { try { return JSON.stringify(await chrome.sidePanel.getPanelBehavior()); } catch (e) { return 'error ' + e.message; } });
  t('el ícono abre el panel lateral', /"openPanelOnActionClick":true/.test(comp), comp);
  const meet = await ctx.newPage(); await meet.goto('https://meet.google.com/abc-defg-hij');
  // El panel lateral (se abre como página para la prueba)
  const panel = await ctx.newPage(); const errores = []; panel.on('pageerror', (e) => errores.push(e.message));
  await panel.addInitScript(() => { localStorage.setItem('copiloto.autoConsejos', '1'); localStorage.setItem('copiloto.autoConsejos', '1'); try { localStorage.setItem('copiloto.guia.vista', '1'); localStorage.setItem('copiloto.aviso.recordar', '1'); } catch (e) {} });
  await panel.goto('chrome-extension://' + id + '/panel.html'); await panel.waitForTimeout(2500);
  const app = panel.frames().find((f) => /copiloto-app\.duckdns\.org/.test(f.url()));
  t('la app carga dentro del panel', !!app);
  t('la app se pone en modo panel', await app.evaluate(() => document.documentElement.classList.contains('modo-panel')));
  t('en el panel, sin cuenta, pide conectar en una pestaña', await app.isVisible('#panelConectar'));
  // Con cuenta (como si se hubiera conectado en la pestaña)
  await app.evaluate(() => { const s = (k, v) => localStorage.setItem('copiloto.' + k, v); s('cuenta.email', 'jefe@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', 'z'.repeat(48)); s('ia.proveedor', 'groq'); s('ia.clave', 'gsk_x'); s('pf.escenario', 'Venta'); s('pf.objetivo', 'Cerrar'); });
  await app.evaluate(() => location.reload()); await panel.waitForTimeout(2500);
  const app2 = panel.frames().find((f) => /copiloto-app\.duckdns\.org/.test(f.url()));
  t('con cuenta ya no pide conectar', !(await app2.isVisible('#panelConectar')));
  t('detecta la extensión (no muestra "Falta la extensión")', !(await app.isVisible('#avisoExt')));
  await panel.screenshot({ path: '/tmp/panel_lateral_real.png' });
  // Empezar en modo subtitulos y hablar en Meet
  await sw.evaluate(() => { self.__vistos = []; chrome.runtime.onMessage.addListener((m, r) => { self.__vistos.push((m.destino || '') + ':' + (m.tipo || m.type || '') + ':' + (r.tab ? 'tab' : 'notab') + ':' + (r.url || '').slice(0, 40)); }); });
  const appB = panel.frames().find((f) => /copiloto-app\.duckdns\.org/.test(f.url()));
  await appB.evaluate(() => { const b = document.getElementById('btnEmpezar'); b.click(); });
  await meet.waitForFunction(() => !!document.getElementById('caja'), null, { timeout: 15000 }).catch(() => {});
  const autoCC = await meet.evaluate(() => !!document.getElementById('caja'));
  t('al tocar Empezar, activa los subtítulos de Meet', autoCC && await meet.evaluate(() => !!document.getElementById('caja')));
  await meet.evaluate(() => window.__decir('Carlos Ruiz', 'Tenemos un presupuesto de 5000 soles al mes'));
  await panel.waitForTimeout(2500);
  const turnos = await appB.evaluate(() => document.getElementById('turnos').innerText);
  t('los subtítulos de Meet llegan al panel lateral con el nombre', /Carlos Ruiz/.test(turnos) && /5000 soles/.test(turnos), turnos);
  // Diagnóstico del pie (desde el panel, la "pestaña activa" en la prueba es el propio panel: debe avisar sin romperse)
  await panel.click('#btnDiag'); await panel.waitForTimeout(500);
  t('el diagnóstico responde', (await panel.textContent('#diag')).length > 10);
  await panel.waitForTimeout(2500);
  t('el consejo llega al panel', /Pregunta qué incluye ese presupuesto/.test(await appB.evaluate(() => document.getElementById('consejo').innerText)));
  await panel.screenshot({ path: '/tmp/panel_lateral_real2.png' });
  t('sin errores en el panel', !errores.length, errores);
  await ctx.close();
  console.log('prueba_panel_lateral: ' + ok + ' bien, ' + mal + ' mal'); process.exit(mal ? 1 : 0);
})();
