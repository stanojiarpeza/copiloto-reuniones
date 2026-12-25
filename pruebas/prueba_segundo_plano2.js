'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
const EXT = process.argv[2]; const fs = require('fs'); const { spawn } = require('child_process');
(async function () {
  fs.rmSync('/tmp/perfil-bg2', { recursive: true, force: true });
  const ch = spawn('/usr/bin/google-chrome', ['--user-data-dir=/tmp/perfil-bg2', '--remote-debugging-port=9333', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions-except=' + EXT, '--load-extension=' + EXT, '--window-size=1000,700', 'about:blank'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 3000));
  const { chromium } = require('playwright');
  const br = await chromium.connectOverCDP('http://127.0.0.1:9333');
  const ctx = br.contexts()[0];
  const html = '<!doctype html><html><body><title>Meet</title><div role="region" aria-label="Subtítulos" id="caja"></div><script>' +
    'window.__cola=[];window.__vis=[];document.addEventListener("visibilitychange",()=>window.__vis.push(document.visibilityState));' +
    'function bucle(){ if(!document.hidden){ while(__cola.length){const [q,t]=__cola.shift();const b=document.createElement("div");b.className="nMcdL";b.innerHTML="<img><span class=NWpY1d></span><div class=ygicle></div>";b.children[1].textContent=q;b.children[2].textContent=t;document.getElementById("caja").appendChild(b);} } requestAnimationFrame(bucle);} requestAnimationFrame(bucle);' +
    'window.__decir=(q,t)=>__cola.push([q,t]);</script></body></html>';
  await ctx.route(/https:\/\/meet\.google\.com\/.*/, (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
  await ctx.route(/https:\/\/otra\.example\/.*/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>Otra</title>hola' }));
  const meet = ctx.pages()[0];
  await meet.goto('https://meet.google.com/abc-defg-hij');
  await meet.evaluate(() => __decir('Ana', 'Hola, visible')); await meet.waitForTimeout(800);
  const visibles = await meet.evaluate(() => document.querySelectorAll('.nMcdL').length);
  const cdp = await br.newBrowserCDPSession(); await cdp.send('Target.createTarget', { url: 'https://otra.example/', newWindow: false, background: false });
  await meet.waitForTimeout(2000);
  const realOculta = await meet.evaluate(() => { const ifr = document.createElement('iframe'); document.body.appendChild(ifr); const d = Object.getOwnPropertyDescriptor(ifr.contentWindow.Document.prototype, 'hidden'); const v = d.get.call(document); ifr.remove(); return v; });
  await meet.evaluate(() => __decir('Luis', 'Con la pestaña detrás'));
  await meet.waitForTimeout(4000);
  const r = await meet.evaluate(() => ({ total: document.querySelectorAll('.nMcdL').length, hidden: document.hidden, eventos: window.__vis }));
  console.log(JSON.stringify({ ext: EXT.split('/').pop(), visibles, pestanaRealmenteOculta: realOculta, ...r }));
  await br.close().catch(() => {}); ch.kill('SIGKILL');
})().catch((e) => { console.error(e); process.exit(1); });
