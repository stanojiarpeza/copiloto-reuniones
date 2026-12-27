'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Pedidos del jefe (dic 2026): consejos en el idioma de la reunión, consejos automáticos on/off (apagado por defecto),
// botón «Copiar» la transcripción y reunión limpia después de «Terminar y analizar»
process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.MIN_SEGUNDOS_REUNION = '0'; process.env.CLAVE_CIFRADO = 'k';
process.env.PUBLIC_DIR = '/home/claude/nodejs/copiloto-servidor/public'; process.env.RATE_LIMIT_PER_MIN = '5000';
const { execFileSync } = require('child_process');
const sqlq = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5433', '-U', 'postgres', '-At', '-c', q], { encoding: 'utf8' }).trim();
sqlq('truncate usuarios cascade');
sqlq("insert into usuarios(email, refresh_token_cifrado, hoja_id) values ('jefe@gmail.com', pgp_sym_encrypt('RT','k'), 'H'); insert into dispositivos(token_hash,email) values (digest('" + 'z'.repeat(48) + "','sha256'),'jefe@gmail.com')");
const ANALISIS = { titulo: 'Prueba', resumen: 'Resumen de prueba.', participantes: [], temas: ['t'], puntos_importantes: [], cifras_y_datos: [], acuerdos: [], objeciones: [], riesgos: [], proximos_pasos: [], tono: 'neutral', resultado: 'ok', recomendaciones: [] };
const realFetch = globalThis.fetch; let pedidos = []; const analisisTx = [];
globalThis.fetch = async function (url, op) {
  url = String(url);
  if (url.startsWith('http://127.0.0.1')) return realFetch(url, op);
  const R = (o) => new Response(JSON.stringify(o), { status: 200 });
  if (/oauth2|sheets/.test(url)) return R({ access_token: 'AT', expires_in: 3599, spreadsheetId: 'H', sheets: [] });
  const b = JSON.parse(op.body); const todo = JSON.stringify(b.messages); pedidos.push(todo);
  if (/analista de reuniones/.test(todo)) { analisisTx.push(todo); return R({ choices: [{ message: { content: JSON.stringify(ANALISIS) } }] }); }
  if (/Responde SOLO con un JSON/.test(todo)) return R({ choices: [{ message: { content: '{"idioma":"es","alerta":"ninguna","importante":true,"por_que":"presupuesto","traduccion":null}' } }] });
  return R({ choices: [{ message: { content: 'DI AHORA: Pregunta qué incluye ese presupuesto.' } }] });
};
const pgfalso = require('./pgfalso'); const db = require('../copiloto-servidor/src/db'); db.usar(new pgfalso.Pool());
const S = require('../copiloto-servidor/src/server');
const { chromium } = require('playwright');
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA', n, x === undefined ? '' : String(x).slice(0, 500)); } };
const consejosPedidos = () => pedidos.filter((x) => /copiloto silencioso/.test(x));

(async () => {
  await new Promise((r) => S.servidor.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + S.servidor.address().port;
  const b = await chromium.launch();
  async function abrir(extra) {
    const pg = await b.newPage({ viewport: { width: 1200, height: 900 } });
    pg.__errores = []; pg.on('pageerror', (e) => pg.__errores.push(e.message));
    await pg.route(/^https:\/\/copiloto-app\.duckdns\.org\//, async (route) => { const rr = await route.fetch({ url: route.request().url().replace('https://copiloto-app.duckdns.org', base) }); route.fulfill({ response: rr }); });
    await pg.addInitScript((extra) => {
      window.__copiado = null;
      try { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (x) => { window.__copiado = x; } }, configurable: true }); } catch (e) {}
      window.CopilotoAndroid = { empezar: () => {}, detener: () => {}, consejo: () => {}, abrir: () => {}, version: () => '1.2' };
      localStorage.setItem('copiloto.encuesta.luego', String(Date.now()));   // la encuesta del piloto se prueba en prueba_piloto
      const s = (k, v) => localStorage.setItem('copiloto.' + k, v);
      s('fuente', 'mic'); s('guia.vista', '1'); s('aviso.recordar', '1'); s('terminar.sinConfirmar', '1'); s('cuenta.email', 'jefe@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', 'z'.repeat(48)); s('ia.proveedor', 'groq'); s('ia.clave', 'gsk_x'); s('pf.escenario', 'Venta'); s('pf.objetivo', 'Cerrar');
      Object.keys(extra || {}).forEach((k) => s(k, extra[k]));
    }, extra || {});
    await pg.goto(base + '/'); await pg.waitForTimeout(1200);
    await pg.click('#btnEmpezar'); await pg.waitForTimeout(300);
    return pg;
  }
  const decir = (pg, texto) => pg.evaluate((x) => { window.__copilotoVoz({ tipo: 'inicio' }); window.__copilotoVoz({ tipo: 'final', texto: x }); window.__copilotoVoz({ tipo: 'fin' }); }, texto);

  // 1) Consejos en el idioma de la reunión
  for (const [cod, nom] of [['en', 'INGLES'], ['it', 'ITALIANO']]) {
    pedidos = [];
    const pg = await abrir({ idiomaReunion: 'otro', idiomaCual: cod, autoConsejos: '1' });
    await decir(pg, 'We have a budget of five thousand dollars per month and we need it by Friday');
    await pg.waitForTimeout(4500);
    const c = consejosPedidos().slice(-1)[0] || '';
    t('reunión en ' + nom.toLowerCase() + ': el consejo se pide en ' + nom.toLowerCase(), new RegExp('la reunion es en ' + nom).test(c) && new RegExp('Responde SIEMPRE en ' + nom.toLowerCase()).test(c), c.slice(0, 400));
    t('reunión en ' + nom.toLowerCase() + ': ya no le dice «responde en español»', !/Responde SIEMPRE en espanol aunque/.test(c), c.slice(0, 400));
    await pg.close();
  }
  pedidos = [];
  let pg = await abrir({ autoConsejos: '1' });
  await decir(pg, 'Tenemos un presupuesto de cinco mil soles al mes y lo necesitamos para el viernes');
  await pg.waitForTimeout(4500);
  t('reunión en español: el consejo sigue en español', /Responde SIEMPRE en espanol/.test(consejosPedidos().slice(-1)[0] || ''));
  await pg.close();

  // Ajustes arriba y sin el cuadro de «Recordatorios detectados»
  pg = await abrir({});
  t('arriba está «⚙️ Ajustes» al lado de «Mis reuniones»', await pg.isVisible('#btnAjustesArriba') && (await pg.evaluate(() => document.getElementById('btnReuniones').nextElementSibling.id)) === 'btnAjustesArriba');
  await pg.click('#btnAjustesArriba'); await pg.waitForTimeout(800);
  t('«⚙️ Ajustes» abre los ajustes y los muestra', await pg.evaluate(() => { const a = document.getElementById('panelAjustes'); const r = a.getBoundingClientRect(); return a.open && r.top >= -5 && r.top < innerHeight; }));
  t('ya no aparece el cuadro «Recordatorios detectados»', !(await pg.isVisible('#recs')));
  await pg.evaluate(() => window.scrollTo(0, 0)); await pg.screenshot({ path: '/tmp/cabecera.png', clip: { x: 0, y: 0, width: 1200, height: 420 } });
  await pg.close();

  // 2) Consejos automáticos: apagados por defecto
  pedidos = [];
  pg = await abrir({});
  t('el interruptor «Automáticos» empieza apagado', !(await pg.isChecked('#autoConsejos')) && /Automáticos: no/.test(await pg.textContent('#autoConsejosTxt')));
  t('el contador dice que los consejos son solo cuando los pidas', /solo cuando los pidas/.test(await pg.textContent('#contador')), await pg.textContent('#contador'));
  await decir(pg, 'Tenemos un presupuesto de cinco mil soles al mes y lo necesitamos para el viernes');
  await pg.waitForTimeout(4500);
  t('apagado: aunque sea importante, NO sale consejo solo', consejosPedidos().length === 0, consejosPedidos().length);
  const tx1 = await pg.evaluate(() => document.getElementById('turnos').innerText);
  t('apagado: igual transcribe', /cinco mil soles/.test(tx1), tx1);
  t('apagado: el cuadro de consejos no muestra nada nuevo', !/Pregunta qué incluye/.test(await pg.textContent('#consejo')));
  await pg.click('#qConsejo'); await pg.waitForTimeout(4000);
  t('apagado: «Dame un consejo ahora» sí da el consejo', /Pregunta qué incluye/.test(await pg.textContent('#consejo')), await pg.textContent('#consejo'));
  // Encender
  await pg.click('.interruptor'); await pg.waitForTimeout(300);
  t('al tocarlo se enciende', await pg.isChecked('#autoConsejos') && /Automáticos: sí/.test(await pg.textContent('#autoConsejosTxt')));
  pedidos = [];
  await decir(pg, 'El otro proveedor nos ofrece cuatro mil doscientos soles, así que el precio es clave');
  await pg.waitForTimeout(4500);
  t('encendido: cuando es importante, el consejo sale solo', consejosPedidos().length >= 1, pedidos.length);
  t('el interruptor se recuerda', (await pg.evaluate(() => localStorage.getItem('copiloto.autoConsejos'))) === '1');

  // 3) Copiar la transcripción (con nombres y horas)
  await pg.click('#btnCopiarTx'); await pg.waitForTimeout(300);
  const copiado = await pg.evaluate(() => window.__copiado) || '';
  t('«📋 Copiar» copia toda la transcripción hasta ahora', /cinco mil soles/.test(copiado) && /cuatro mil doscientos/.test(copiado) && /^\[\d{2}:\d{2}:\d{2}\] /m.test(copiado), copiado);
  t('el botón confirma «✓ Copiado»', /Copiado/.test(await pg.textContent('#btnCopiarTx')));

  // 4) Terminar y analizar: lo siguiente empieza limpio
  const sesion1 = await pg.textContent('#sesion');
  await pg.click('#btnTerminar'); await pg.waitForTimeout(4500);
  t('se analizó y guardó', /Guardado en Mis reuniones/.test(await pg.textContent('#anGuardado')), await pg.textContent('#panelAnalisis'));
  t('el análisis se sigue viendo', await pg.isVisible('#panelAnalisis'));
  t('después de analizar: la transcripción queda vacía', !(await pg.evaluate(() => document.getElementById('turnos').innerText.trim())));
  t('después de analizar: el cuadro de consejos queda limpio y el aviso sale junto a Empezar', /Reunión analizada y guardada/.test(await pg.textContent('#avisoSistema')) && !/Reunión analizada/.test(await pg.textContent('#consejo')), await pg.textContent('#consejo'));
  t('después de analizar: es otra sesión', (await pg.textContent('#sesion')) !== sesion1);
  // Nueva reunión: el siguiente análisis NO trae nada de la anterior
  await pg.click('#btnEmpezar'); await pg.waitForTimeout(300);
  await decir(pg, 'Hola, esta es la segunda reunión sobre otro tema distinto');
  await pg.waitForTimeout(2500);
  const antes = analisisTx.length;
  await pg.click('#btnTerminar'); await pg.waitForTimeout(4500);
  const tx2 = analisisTx.slice(antes).join(' ');
  t('el segundo análisis solo tiene la segunda reunión', /segunda reunión/.test(tx2) && !/cinco mil soles/.test(tx2) && !/cuatro mil doscientos/.test(tx2), tx2.slice(0, 500));
  t('sin errores de JavaScript', !pg.__errores.length, pg.__errores);
  await pg.close();

  // 5) Otra reunión SIN haber tocado «Terminar y analizar»: si pasaron más de 15 min, empieza limpia
  const pv = await b.newPage({ viewport: { width: 1200, height: 900 } });
  await pv.clock.install();
  await pv.route(/^https:\/\/copiloto-app\.duckdns\.org\//, async (route) => { const rr = await route.fetch({ url: route.request().url().replace('https://copiloto-app.duckdns.org', base) }); route.fulfill({ response: rr }); });
  let preguntaTx = null;
  pv.on('request', (r) => { if (/copiloto-preguntar/.test(r.url())) { try { preguntaTx = JSON.parse(r.postData() || '{}').transcripcion || ''; } catch (e) {} } });
  await pv.addInitScript(() => {
    window.CopilotoAndroid = { empezar: () => {}, detener: () => {}, consejo: () => {}, abrir: () => {}, version: () => '1.2' };
    localStorage.setItem('copiloto.encuesta.luego', String(Date.now()));
    const s = (k, v) => localStorage.setItem('copiloto.' + k, v);
    s('fuente', 'mic'); s('guia.vista', '1'); s('aviso.recordar', '1'); s('terminar.sinConfirmar', '1'); s('cuenta.email', 'jefe@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', 'z'.repeat(48)); s('ia.proveedor', 'groq'); s('ia.clave', 'gsk_x'); s('pf.escenario', 'Venta'); s('pf.objetivo', 'Cerrar');
  });
  await pv.goto(base + '/'); await pv.waitForTimeout(1200);
  await pv.click('#btnEmpezar'); await pv.waitForTimeout(300);
  await decir(pv, 'Reunión vieja: el cliente ACME quiere cotizar veinte laptops');
  await pv.waitForTimeout(3000);
  await pv.click('#btnEmpezar'); await pv.waitForTimeout(300);   // detiene (sin analizar)
  const sesV = await pv.textContent('#sesion');
  await pv.clock.fastForward('20:00');                              // pasan 20 minutos
  await pv.click('#btnEmpezar'); await pv.waitForTimeout(500);   // empieza otra reunión
  t('otra reunión (20 min después, sin analizar): empieza en limpio', (await pv.textContent('#sesion')) !== sesV && !(await pv.evaluate(() => document.getElementById('turnos').innerText.includes('ACME'))), await pv.evaluate(() => document.getElementById('turnos').innerText));
  await decir(pv, 'Reunión nueva con otro cliente sobre impresoras');
  await pv.waitForTimeout(3000);
  await pv.fill('#qTexto', '¿Qué debería preguntar ahora?'); await pv.click('#qEnviar'); await pv.waitForTimeout(3000);
  t('«Preguntar» en la reunión nueva no trae nada de la anterior', /impresoras/.test(preguntaTx || '') && !/ACME/.test(preguntaTx || ''), preguntaTx);
  // Recargar a los pocos minutos SÍ sigue la misma reunión
  await pv.clock.fastForward('03:00');
  const sesN = await pv.textContent('#sesion');
  await pv.reload(); await pv.waitForTimeout(1500);
  t('recargar la página a los 3 min sigue la misma reunión', (await pv.textContent('#sesion')) === sesN);
  await b.close();
  console.log('prueba_novedades: ' + ok + ' bien, ' + mal + ' mal'); process.exit(mal ? 1 : 0);
})();
