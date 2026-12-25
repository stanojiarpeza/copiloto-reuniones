// Al actualizar la extensión con la reunión abierta, la copia nueva toma el control (sin recargar la página)
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
const { chromium } = require('playwright'); const fs = require('fs');
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA', n, x || ''); } };
const MEET = `<!doctype html><html><head><meta charset="utf-8"></head><body><span>arnols (Tú)</span><button id=cc aria-label="Activar subtítulos (c)" aria-pressed="false">CC</button>
<script>document.getElementById('cc').onclick=function(){this.setAttribute('aria-pressed','true');var r=document.createElement('div');r.id='caja';r.setAttribute('role','region');r.setAttribute('aria-label','Subtítulos');document.body.appendChild(r);};
window.__decir=function(q,tx){var c=document.getElementById('caja');if(!c)return false;var b=document.createElement('div');b.className='nMcdL';b.innerHTML='<img><span class=NWpY1d></span><div class=ygicle></div>';b.children[1].textContent=q;b.children[2].textContent=tx;c.appendChild(b);return true;};</script></body></html>`;
(async () => {
  const codigo = fs.readFileSync('/home/claude/ext_140/reuniones.js', 'utf8');
  const b = await chromium.launch(); const pg = await b.newPage();
  await pg.route('https://meet.google.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: MEET }));
  await pg.goto('https://meet.google.com/abc-defg-hij');
  // copia 1 (la versión anterior)
  await pg.evaluate((c) => { window.__env = []; window.__oyentes = [];
    window.chrome = { runtime: { id: 'x', lastError: null, sendMessage(m, cb) { window.__env.push(m); cb && cb({ appAbierta: true }); }, onMessage: { addListener(f) { window.__oyentes.push(f); } } } };
    (0, eval)(c); }, codigo);
  await pg.waitForTimeout(800);
  // se actualiza la extensión: Chrome vuelve a inyectar en el mismo mundo
  await pg.evaluate((c) => { (0, eval)(c); }, codigo);
  await pg.waitForTimeout(800);
  // «Empezar» llega a todos los oyentes registrados: solo la copia nueva debe actuar y activar el CC
  await pg.evaluate(() => window.__oyentes.forEach((f) => f({ tipo: 'escuchando', activo: true }, {}, () => {})));
  await pg.waitForFunction(() => !!document.getElementById('caja'), null, { timeout: 10000 }).catch(() => {});
  t('la copia nueva activa los subtítulos', await pg.evaluate(() => !!document.getElementById('caja')));
  await pg.evaluate(() => window.__decir('Ana', 'hola después de actualizar'));
  await pg.waitForTimeout(2500);
  const caps = await pg.evaluate(() => window.__env.filter((m) => m.type === 'caption' && /después de actualizar/.test(m.text)).length);
  t('la frase se envía una sola vez (sin copias duplicadas)', caps === 1, 'enviada ' + caps + ' veces');
  const ins = await pg.evaluate(() => document.querySelectorAll('[data-copiloto="insignia"]').length);
  t('una sola insignia', ins === 1, ins);
  await b.close(); console.log('prueba_recarga_ext: ' + ok + ' bien, ' + mal + ' mal');
})();
