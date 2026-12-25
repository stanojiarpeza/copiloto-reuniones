// Si Teams/Zoom cambian sus botones y no se pueden activar solos, la insignia explica dónde tocar
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
const { chromium } = require('playwright'); const fs = require('fs');
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA', n, x || ''); } };
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1100, height: 800 } });
  const html = fs.readFileSync(__dirname + '/paginas/teams_viejo.html', 'utf8').replace('aria-label="Más acciones">···', 'aria-label="Opciones de la llamada">⋯').replace('Idioma y voz', 'Otra cosa');
  await pg.route('https://teams.microsoft.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
  await pg.goto('https://teams.microsoft.com/v2/');
  await pg.evaluate((c) => { window.__l = []; window.chrome = { runtime: { id: 'x', lastError: null, sendMessage(m, cb) { cb && cb({ appAbierta: true }); }, onMessage: { addListener(f) { window.__l.push(f); } } } }; (0, eval)(c);
    setInterval(() => window.__l[0]({ tipo: 'escuchando', activo: true }, {}, () => {}), 5000); window.__l[0]({ tipo: 'escuchando', activo: true }, {}, () => {}); }, fs.readFileSync('/home/claude/ext_140/reuniones.js', 'utf8'));
  const ins = () => pg.evaluate(() => document.querySelector('[data-copiloto]').textContent);
  await pg.waitForTimeout(2000);
  t('al inicio dice activando', /activando/.test(await ins()), await ins());
  await pg.waitForTimeout(33000);
  t('tras los intentos explica dónde tocar', /para escuchar.*Idioma y voz/.test(await ins()), await ins());
  // la persona los activa a mano -> lee normal
  await pg.evaluate(() => { document.getElementById('miDirecto').click(); window.__decir('Ana', 'Hola a todos'); });
  await pg.waitForTimeout(2500);
  t('luego lee los subtítulos', /leyendo subtítulos \(1 persona\)/.test(await ins()) && !/activé/.test(await ins()), await ins());
  await b.close(); console.log('prueba_sin_botones: ' + ok + ' bien, ' + mal + ' mal');
})();
