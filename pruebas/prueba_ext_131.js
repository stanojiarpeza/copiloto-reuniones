'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Extensión 1.3.1: al instalarse o actualizarse entra sola a Meet y a la app que ya estaban abiertos (sin recargar)
// Se simula con chrome.runtime.reload(): las copias viejas quedan huérfanas y Chrome dispara onInstalled (update)
const { chromium } = require('playwright');
const EXT = '/home/claude/ext_131';
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA:', n, x === undefined ? '' : x); } };
const MEET = `<!doctype html><html><body><div role="region" aria-label="Subtítulos" id="caja"></div>
<script>window.__decir=function(q,tx){var b=document.createElement('div');b.className='nMcdL';b.innerHTML='<img><span class=NWpY1d></span><div class=ygicle></div>';b.children[1].textContent=q;b.children[2].textContent=tx;document.getElementById('caja').appendChild(b);};</script></body></html>`;
const APP = `<!doctype html><html><body><script>window.__rec=[];window.addEventListener('message',function(e){if(e.data&&e.data.fuente==='copiloto-extension')window.__rec.push(e.data);});</script></body></html>`;
(async () => {
  require('fs').rmSync('/tmp/perfil-131', { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext('/tmp/perfil-131', { executablePath: '/usr/bin/google-chrome', headless: true,
    args: ['--disable-extensions-except=' + EXT, '--load-extension=' + EXT] });
  await ctx.route(/meet\.google\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: MEET }));
  await ctx.route(/copiloto-app\.duckdns\.org/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: APP }));
  let sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 10000 });
  const meet = await ctx.newPage(); await meet.goto('https://meet.google.com/abc-defg-hij');
  const app = await ctx.newPage(); await app.goto('https://copiloto-app.duckdns.org/');
  await new Promise((r) => setTimeout(r, 1500));
  await meet.evaluate(() => window.__decir('Ana Paz', 'Hola antes de actualizar'));
  await new Promise((r) => setTimeout(r, 2000));
  t('antes: funciona normal', (await app.evaluate(() => window.__rec.filter((m) => m.type === 'caption').length)) >= 1);
  await app.evaluate(() => { window.__rec = []; });
  // Lo que hace al instalarse/actualizarse: entrar en las pestañas abiertas (aquí ya tienen la copia viva: no debe duplicar)
  const r = await sw.evaluate(async () => { try { await entrarEnPestanasAbiertas(); return 'ok'; } catch (e) { return 'error ' + e.message; } });
  t('entra a las pestañas abiertas sin errores', r === 'ok', r);
  await new Promise((r2) => setTimeout(r2, 1000));
  await meet.evaluate(() => window.__decir('Carlos Ruiz', 'Tenemos un presupuesto de 5000 soles'));
  await new Promise((r2) => setTimeout(r2, 2500));
  const caps = await app.evaluate(() => window.__rec.filter((m) => m.type === 'caption'));
  t('sigue mandando subtítulos', caps.some((c) => c.speaker === 'Carlos Ruiz' && /5000/.test(c.text)), caps);
  t('sin duplicados (la copia viva no se repite)', caps.filter((c) => /5000/.test(c.text)).length === 1, caps.length);
  t('tiene el permiso scripting', (await sw.evaluate(() => chrome.runtime.getManifest().permissions)).includes('scripting'));
  console.log('prueba_ext_131: ' + ok + ' bien, ' + mal + ' mal');
  await ctx.close(); process.exit(mal ? 1 : 0);
})();
