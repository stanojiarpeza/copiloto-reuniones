'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Bot de Meet contra un Meet simulado: pantalla previa -> espera de admisión -> llamada -> subtítulos -> fin
const { chromium } = require('playwright');
const { unirse } = require('../copiloto-bot/src/meet');
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA:', n, x === undefined ? '' : x); } };
const PREVIA = (modo) => `<!doctype html><html><body>
<div id=aviso><button>Entendido</button></div>
<input type="text" aria-label="Tu nombre">
<button aria-label="Desactivar micrófono" id=mic>m</button><button aria-label="Desactivar cámara" id=cam>c</button>
<button id=pedir>Solicitar unirse</button>
<script>
document.querySelector('#aviso button').onclick=()=>document.getElementById('aviso').remove();
['mic','cam'].forEach(i=>document.getElementById(i).onclick=function(){window['__'+i]=1;this.setAttribute('aria-label',this.getAttribute('aria-label').replace('Desactivar','Activar'));});
document.getElementById('pedir').onclick=function(){
  window.__nombre=document.querySelector('input').value;
  document.body.innerHTML='<p>Pidiendo unirse... Alguien de la llamada te dejará entrar pronto</p>';
  setTimeout(function(){
    if('${modo}'==='rechazo'){document.body.innerHTML='<p>No puedes unirte a esta llamada. Alguien de la llamada rechazó tu solicitud.</p>';return;}
    document.body.innerHTML='<button id=cc aria-label="Activar subtítulos (c)" aria-pressed="false">CC</button><button aria-label="Salir de la llamada" id=salir>x</button>';
    document.getElementById('cc').onclick=function(){this.setAttribute('aria-pressed','true');var r=document.createElement('div');r.id='caja';r.setAttribute('role','region');r.setAttribute('aria-label','Subtítulos');document.body.appendChild(r);};
    document.getElementById('salir').onclick=function(){window.__salio=1;};
  },1500);
};
window.__decir=function(q,tx){var c=document.getElementById('caja');if(!c)return false;var b=document.createElement('div');b.className='nMcdL';b.innerHTML='<img><span class=NWpY1d></span><div class=ygicle></div>';b.children[1].textContent=q;b.children[2].textContent=tx;c.appendChild(b);return b;};
window.__terminar=function(){document.body.innerHTML='<p>Has salido de la reunión</p>';};
</script></body></html>`;
(async () => {
  const nav = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
  let modo = 'normal';
  // el contexto del bot se crea dentro de unirse(): se intercepta a nivel de navegador
  const orig = nav.newContext.bind(nav);
  nav.newContext = async (o) => { const c = await orig(o); await c.route(/meet\.google\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PREVIA(modo) })); global.__ctx = c; return c; };

  // 1) enlace malo
  let err = ''; try { await unirse({ link: 'https://zoom.us/j/123', navegador: nav }); } catch (e) { err = e.message; }
  t('rechaza enlaces que no son de Meet', /no parece de Google Meet/.test(err));

  // 2) flujo normal
  const estados = []; const subs = [];
  const r = await unirse({ link: 'https://meet.google.com/abc-defg-hij', navegador: nav, nombre: 'Copiloto (bot)',
    alEstado: (e, d) => estados.push(e + (d ? ':' + d : '')), alSubtitulo: (c) => subs.push(c) });
  const page = global.__ctx.pages()[0];
  t('pasó por esperando_admision y en_reunion', estados.includes('esperando_admision') && estados.includes('en_reunion'), estados);
  t('escribió su nombre de bot y apagó mic y cámara', await page.evaluate(() => window.__nombre === 'Copiloto (bot)' && window.__mic === 1 && window.__cam === 1), await page.evaluate(() => [window.__nombre, window.__mic, window.__cam]));
  await page.waitForFunction(() => !!document.getElementById('caja'), null, { timeout: 8000 }).catch(() => {});
  t('activó los subtítulos solo', await page.evaluate(() => !!document.getElementById('caja')));
  await page.evaluate(() => window.__decir('Carlos Ruiz', 'Buenos días, queremos cotizar internet'));
  await page.waitForTimeout(800);
  const b = await page.evaluate(() => { const x = document.querySelector('.nMcdL .ygicle'); x.textContent = 'Buenos días, queremos cotizar internet para 20 personas'; return 1; });
  await page.evaluate(() => window.__decir('Ana Paz', 'Perfecto, ¿qué velocidad necesitan?'));
  await page.waitForTimeout(1200);
  t('llegan subtítulos con nombre', subs.some((s) => s.speaker === 'Carlos Ruiz' && /cotizar/.test(s.text)), subs);
  t('la frase que crece se reenvía con el mismo blockId', subs.filter((s) => s.speaker === 'Carlos Ruiz').length === 2 && new Set(subs.filter((s) => s.speaker === 'Carlos Ruiz').map((s) => s.blockId)).size === 1);
  t('segunda persona', subs.some((s) => s.speaker === 'Ana Paz'));
  await page.evaluate(() => window.__terminar());
  const fin = await Promise.race([r.terminado, new Promise((x) => setTimeout(() => x('timeout'), 12000))]);
  t('detecta que la reunión terminó', /terminó/.test(fin), fin);
  t('estado final terminado', estados[estados.length - 1].startsWith('terminado'), estados);
  console.log('   estados:', estados.join(' → '));

  // 3) rechazo
  modo = 'rechazo'; const est2 = [];
  const r2 = await unirse({ link: 'https://meet.google.com/abc-defg-hij', navegador: nav, alEstado: (e, d) => est2.push(e + (d ? ':' + d : '')) });
  const fin2 = await Promise.race([r2.terminado, new Promise((x) => setTimeout(() => x('timeout'), 8000))]);
  t('si lo rechazan, se va y avisa', /no lo dejó entrar/.test(fin2), fin2);

  // 4) salir a pedido
  modo = 'normal';
  const r3 = await unirse({ link: 'https://meet.google.com/abc-defg-hij', navegador: nav });
  const p3 = global.__ctx.pages()[0];
  await r3.salir('lo pidió la persona');
  t('salir a pedido toca "Salir de la llamada"', (await r3.terminado) === 'lo pidió la persona');
  await nav.close();
  console.log('prueba_bot_meet: ' + ok + ' bien, ' + mal + ' mal');
  process.exit(mal ? 1 : 0);
})();
