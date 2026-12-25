'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Simula un Meet que solo dibuja subtítulos con requestAnimationFrame y mientras la pestaña está visible.
// Comprueba que con la extensión 1.2.1 los subtítulos siguen apareciendo con la pestaña detrás.
const EXT = process.argv[2] || '/home/claude/ext_121';
const fs = require('fs');
(async function () {
  const { chromium } = require('playwright');
  fs.rmSync('/tmp/perfil-bg', { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext('/tmp/perfil-bg', { executablePath: '/usr/bin/google-chrome', headless: process.env.VISIBLE !== '1',
    args: ['--disable-extensions-except=' + EXT, '--load-extension=' + EXT], viewport: { width: 1000, height: 700 }, ignoreDefaultArgs: ['--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling', '--disable-ipc-flooding-protection'] });
  const html = '<!doctype html><html><body><title>Meet</title><div role="region" aria-label="Subtítulos" id="caja"></div><script>' +
    'window.__cola=[];window.__vis=[];document.addEventListener("visibilitychange",()=>window.__vis.push(document.visibilityState));' +
    'function bucle(){ if(!document.hidden){ while(__cola.length){const [q,t]=__cola.shift();const b=document.createElement("div");b.className="nMcdL";b.innerHTML="<img><span class=NWpY1d></span><div class=ygicle></div>";b.children[1].textContent=q;b.children[2].textContent=t;document.getElementById("caja").appendChild(b);} } requestAnimationFrame(bucle);} requestAnimationFrame(bucle);' +
    'window.__decir=(q,t)=>__cola.push([q,t]);</script></body></html>';
  await ctx.route(/https:\/\/meet\.google\.com\/.*/, (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
  await ctx.route(/https:\/\/otra\.example\/.*/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>Otra</title>hola' }));
  const meet = await ctx.newPage();
  await meet.goto('https://meet.google.com/abc-defg-hij');
  await meet.evaluate(() => __decir('Ana', 'Hola, visible'));
  await meet.waitForTimeout(800);
  const visibles = await meet.evaluate(() => document.querySelectorAll('.nMcdL').length);
  let sw = ctx.serviceWorkers()[0]; if (!sw) sw = await ctx.waitForEvent('serviceworker');
  await sw.evaluate(() => new Promise((ok) => chrome.tabs.create({ url: 'https://otra.example/', active: true }, ok)));
  await meet.waitForTimeout(1500);
  const realOculta = await meet.evaluate(() => { const ifr = document.createElement('iframe'); document.body.appendChild(ifr); const d = Object.getOwnPropertyDescriptor(ifr.contentWindow.Document.prototype, 'hidden'); const v = d.get.call(document); ifr.remove(); return v; });
  await meet.evaluate(() => __decir('Luis', 'Esto se dice con la pestaña detrás'));
  await meet.waitForTimeout(3000);
  const r = await meet.evaluate(() => ({ total: document.querySelectorAll('.nMcdL').length, hidden: document.hidden, estado: document.visibilityState, eventos: window.__vis }));
  console.log(JSON.stringify({ ext: EXT, visibles, pestanaRealmenteOculta: realOculta, ...r }));
  await ctx.close();
})().catch((e) => { console.error(e); process.exit(1); });
