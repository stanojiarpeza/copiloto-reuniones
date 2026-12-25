'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Sin Playwright (fuerza las pestañas a "visibles"): Chrome real + CDP crudo, pestaña de verdad oculta
const EXT = process.argv[2]; const fs = require('fs'); const http = require('http'); const { spawn } = require('child_process');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = http.createServer((q, r) => {
  r.setHeader('content-type', 'text/html; charset=utf-8');
  if (q.url.startsWith('/otra')) return r.end('<title>Otra</title>hola');
  r.end('<!doctype html><html><body><title>Meet</title><div id="caja"></div><script>' +
    'window.__cola=[];window.__vis=[];document.addEventListener("visibilitychange",()=>window.__vis.push(document.visibilityState));' +
    'function bucle(){ if(!document.hidden){ while(__cola.length){const t=__cola.shift();const b=document.createElement("div");b.className="sub";b.textContent=t;document.getElementById("caja").appendChild(b);} } requestAnimationFrame(bucle);} requestAnimationFrame(bucle);' +
    'window.__decir=(t)=>__cola.push(t);</script></body></html>');
});
function conectar(url) {
  const ws = new WebSocket(url); let id = 0; const pend = {};
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d.result || d.error); delete pend[d.id]; } };
  const cmd = (method, params) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  return new Promise((r) => { ws.onopen = () => r({ cmd, ws }); });
}
(async function () {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port;
  fs.rmSync('/tmp/perfil-bg3', { recursive: true, force: true });
  const ch = spawn('/usr/bin/google-chrome', ['--user-data-dir=/tmp/perfil-bg3', '--remote-debugging-port=9334', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions-except=' + EXT, '--load-extension=' + EXT, '--window-size=1000,700', 'http://127.0.0.1:' + port + '/meet'], { stdio: 'ignore' });
  await espera(4000);
  const lista = await (await fetch('http://127.0.0.1:9334/json')).json();
  const pag = lista.find((t) => t.type === 'page' && t.url.includes('/meet'));
  const { cmd } = await conectar(pag.webSocketDebuggerUrl);
  const ev = async (e) => { const r = await cmd('Runtime.evaluate', { expression: e, returnByValue: true }); return r.result && r.result.value; };
  const real = '(()=>{const f=document.createElement("iframe");document.body.appendChild(f);const v=Object.getOwnPropertyDescriptor(f.contentWindow.Document.prototype,"hidden").get.call(document);f.remove();return v;})()';
  await ev('__decir("visible")'); await espera(800);
  const antes = await ev('document.querySelectorAll(".sub").length');
  const ver = await (await fetch('http://127.0.0.1:9334/json/version')).json();
  const b = await conectar(ver.webSocketDebuggerUrl);
  await b.cmd('Target.createTarget', { url: 'http://127.0.0.1:' + port + '/otra', newWindow: false, background: false });
  await espera(2000);
  const oculta = await ev(real);
  await ev('__decir("detras-1")'); await espera(2500); await ev('__decir("detras-2")'); await espera(2500);
  const despues = await ev('JSON.stringify({total:document.querySelectorAll(".sub").length, hidden:document.hidden, eventosVistosPorLaPagina:__vis})');
  console.log(EXT.split('/').pop(), JSON.stringify({ antes, pestanaRealmenteOculta: oculta }), despues);
  ch.kill('SIGKILL'); srv.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
