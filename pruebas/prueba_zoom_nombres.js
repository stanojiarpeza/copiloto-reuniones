// Zoom: transcripción completa con elementos en orden "virtual" (DOM distinto al de pantalla)
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
const { chromium } = require('playwright');
const fs = require('fs');
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA', n, x || ''); } };
(async () => {
  const codigo = fs.readFileSync('/home/claude/ext_140/reuniones.js', 'utf8');
  const b = await chromium.launch(); const pg = await b.newPage();
  const it = (top, nombre, hora, msg) => `<div class="lt-full-transcript__item" style="position:absolute;top:${top}px;left:0;height:40px;width:400px">${nombre ? `<span class="lt-full-transcript__display-name">${nombre}</span>` : ''}<span class="t">${hora}</span><div class="lt-full-transcript__message">${msg}</div></div>`;
  // DOM: arnols arriba en el DOM, pero en pantalla Carlos va primero
  const HTML = '<html><body><div style="position:relative;height:400px">' +
    it(120, '', '19:59:20', 'Y sigo hablando yo, Carlos') +
    it(160, 'arnols', '19:59:30', 'Ahora hablo yo, arnols') +
    it(40, 'Carlos Ramos', '19:59:16', 'Yeah, claro, por eso estoy haciendo otras videollamadas') +
    it(80, '', '19:59:18', 'los tres tienen que funcionar') +
    '</div></body></html>';
  await pg.route('https://app.zoom.us/**', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: HTML }));
  await pg.goto('https://app.zoom.us/wc/123/join');
  await pg.evaluate((c) => {
    window.__env = [];
    window.chrome = { runtime: { id: 'x', lastError: null, sendMessage(m, cb) { window.__env.push(m); cb && cb({ appAbierta: true }); }, onMessage: { addListener() {} } } };
    (0, eval)(c);
  }, codigo);
  await pg.waitForTimeout(2000);
  const env = await pg.evaluate(() => window.__env.filter((m) => m.type === 'caption').map((m) => m.speaker + ' | ' + m.text + ' | ' + m.blockId));
  const de = (txt) => (env.find((e) => e.includes(txt)) || '').split(' | ')[0];
  t('Carlos 1', de('otras videollamadas') === 'Carlos Ramos', env);
  t('continuación de Carlos', de('los tres tienen') === 'Carlos Ramos', env);
  t('segunda continuación de Carlos', de('sigo hablando yo') === 'Carlos Ramos', env);
  t('arnols', de('Ahora hablo yo') === 'arnols', env);
  t('claves por hora', env.every((e) => / \| zoom-19:59:\d\d-/.test(e)), env);
  // Zoom reutiliza un elemento: cambia su contenido a otra línea -> nueva clave, no pisa la anterior
  await pg.evaluate(() => { const x = document.querySelectorAll('.lt-full-transcript__item')[1]; x.querySelector('.t').textContent = '19:59:40'; x.querySelector('.lt-full-transcript__message').textContent = 'Nueva línea de arnols'; });
  await pg.waitForTimeout(2000);
  const env2 = await pg.evaluate(() => window.__env.filter((m) => m.type === 'caption').map((m) => m.blockId));
  t('línea nueva con clave nueva', new Set(env2).size === env2.length, env2);
  await b.close();
  console.log('prueba_zoom_nombres: ' + ok + ' bien, ' + mal + ' mal');
})();
