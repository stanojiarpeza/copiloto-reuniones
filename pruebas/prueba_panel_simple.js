'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Evaluación UX, entrega 4: panel simple (5 elementos), botones rápidos, historial de consejos, avisos fuera del consejo,
// transcripción plegable, Ajustes con «Avanzado», nombres editables, «Ver conversación completa», nombre COLLIX.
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
  return R({ choices: [{ message: { content: RESPUESTA } }] });
};
const pgfalso = require('./pgfalso'); const db = require('../copiloto-servidor/src/db'); db.usar(new pgfalso.Pool());
const S = require('../copiloto-servidor/src/server');
const { chromium } = require('playwright');
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA', n, x === undefined ? '' : String(x).slice(0, 500)); } };
let RESPUESTA = 'ALERTA: precio - pide descuento\nLO CLAVE: Tiene presupuesto de 5000 al mes\nPREGUNTA AHORA: ¿Qué incluye ese presupuesto?\nPROXIMO PASO: Enviar la propuesta el viernes';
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
      const s = (k, v) => localStorage.setItem('copiloto.' + k, v);
      s('fuente', 'mic'); s('guia.vista', '1'); s('aviso.recordar', '1'); s('cuenta.email', 'jefe@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', 'z'.repeat(48)); s('ia.proveedor', 'groq'); s('ia.clave', 'gsk_x'); s('pf.escenario', 'Venta'); s('pf.objetivo', 'Cerrar');
      Object.keys(extra || {}).forEach((k) => s(k, extra[k]));
    }, extra || {});
    await pg.goto(base + '/'); await pg.waitForTimeout(1200);
    await pg.click('#btnEmpezar'); await pg.waitForTimeout(300);
    return pg;
  }
  const decir = (pg, texto) => pg.evaluate((x) => { window.__copilotoVoz({ tipo: 'inicio' }); window.__copilotoVoz({ tipo: 'final', texto: x }); window.__copilotoVoz({ tipo: 'fin' }); }, texto);


  const C = require('../copiloto-servidor/src/copiloto');
  // ---------- Panel en la reunión ----------
  let pg = await abrir({ autoConsejos: '1', 'pf.objetivo': 'Que contraten el plan mensual' });
  t('nombre COLLIX en la cabecera y la pestaña', /COLLIX/.test(await pg.textContent('h1')) && (await pg.title()) === 'COLLIX');
  t('tablero con los 7 elementos (las 4 preguntas)', (await pg.$$('#tablero .tab-item')).length === 7);
  t('el objetivo sale de Ajustes', /plan mensual/.test(await pg.textContent('#tbObjetivo')));
  await decir(pg, 'Tenemos un presupuesto de cinco mil soles al mes pero queremos un descuento');
  await pg.waitForTimeout(4500);
  t('alerta en su recuadro (en rojo)', /pide descuento/.test(await pg.textContent('#tbAlerta')) && await pg.evaluate(() => document.querySelector('.t-alerta').classList.contains('on')));
  t('lo clave en su recuadro', /presupuesto de 5000/.test(await pg.textContent('#tbInsight')));
  t('qué preguntar en su recuadro', /Qué incluye ese presupuesto/.test(await pg.textContent('#tbPregunta')));
  t('próximo paso en su recuadro', /propuesta el viernes/.test(await pg.textContent('#tbPaso')));
  t('cada recuadro dice a qué hora se actualizó', /a las \d\d:\d\d/.test(await pg.textContent('#tbPreguntaH')));
  const pedido = consejosPedidos().slice(-1)[0] || '';
  t('a la IA se le piden los 5 elementos (LO CLAVE, PROXIMO PASO) sin repetir', /LO CLAVE/.test(pedido) && /PROXIMO PASO/.test(pedido) && /No repitas un consejo/.test(pedido));
  // Historial: el consejo nuevo no borra el anterior
  RESPUESTA = 'PREGUNTA AHORA: ¿Quién más decide la compra?';
  await decir(pg, 'Tengo que consultarlo con mi socio antes de firmar');
  await pg.waitForTimeout(4500);
  RESPUESTA = 'LO CLAVE: Decide con su socio\nPREGUNTA AHORA: ¿Cuándo pueden reunirse los dos?';
  await decir(pg, 'Mi socio vuelve de viaje la próxima semana y él firma');
  await pg.waitForTimeout(4500);
  t('el consejo nuevo actualiza su recuadro', /reunirse los dos/.test(await pg.textContent('#tbPregunta')));
  t('lo que no cambió se mantiene (próximo paso)', /propuesta el viernes/.test(await pg.textContent('#tbPaso')));
  t('consejos anteriores guardados con su hora', !(await pg.isHidden('#consejosPrevios')) && Number(await pg.textContent('#nPrevios')) >= 2);
  await pg.click('#consejosPrevios summary');
  const prev = await pg.textContent('#listaPrevios');
  t('el historial tiene los consejos de antes', /Qué incluye ese presupuesto/.test(prev) && /Quién más decide/.test(prev), prev);
  // Botones rápidos
  pedidos = []; RESPUESTA = 'OBJECIONES: precio alto → mostrar retorno';
  await pg.click('.rapidos [data-cmd="objeciones"]'); await pg.waitForTimeout(4000);
  t('botón rápido «Objeciones» junto al consejo', pedidos.some((x) => /objeciones/i.test(x)) && /precio alto/.test(await pg.textContent('#consejoCuerpo')), await pg.textContent('#consejoCuerpo'));
  // Transcripción plegable
  await pg.click('#btnPlegarTx'); await pg.waitForTimeout(200);
  t('la transcripción se puede ocultar', !(await pg.isVisible('#turnos')) && /Ver/.test(await pg.textContent('#btnPlegarTx')));
  await pg.click('#btnPlegarTx'); await pg.waitForTimeout(200);
  t('y volver a mostrar', await pg.isVisible('#turnos'));
  // Avisos del sistema: junto a Empezar, nunca en el consejo
  await pg.evaluate(() => document.getElementById('btnNueva').click()); await pg.waitForTimeout(400);
  t('«Reunión nueva lista» sale junto a Empezar y junto al botón', /Reunión nueva lista/.test(await pg.textContent('#avisoSistema')) && /Reunión nueva lista/.test(await pg.textContent('#nuevaEstado')));
  t('…y no en el recuadro de consejos', !/Reunión nueva lista/.test(await pg.textContent('#consejo')));
  t('reunión nueva: el tablero vuelve a empezar', /Sin alertas/.test(await pg.textContent('#tbAlerta')) && (await pg.isHidden('#consejosPrevios')));
  // Ajustes: lo técnico en «Avanzado»; borrar la cuenta aparte
  await pg.click('#btnAjustesArriba'); await pg.waitForTimeout(500);
  t('lo técnico va plegado en «Avanzado»', !(await pg.isVisible('#url')) && !(await pg.isVisible('#trozo')) && await pg.isVisible('#ajustesAvanzado summary'));
  await pg.click('#ajustesAvanzado summary'); await pg.waitForTimeout(200);
  t('al abrir «Avanzado» se ve', await pg.isVisible('#url'));
  t('«Borrar mi cuenta» va en su propia zona, aparte de «Desconectar»', await pg.isVisible('#zonaBorrar #btnGoogleBorrar') && !(await pg.evaluate(() => document.getElementById('btnGoogleDesconectar').parentNode.contains(document.getElementById('btnGoogleBorrar')))));
  t('«Empezar una reunión nueva» explica para qué sirve', /Terminar y analizar/.test(await pg.evaluate(() => document.getElementById('btnNueva').parentNode.textContent)));
  t('IA de la empresa explicada sin «tu empresa»', /Usas la IA de COLLIX/.test(await pg.textContent('#iaEmpresa')) && !/te la da tu empresa/.test(await pg.textContent('#iaEmpresa')));
  t('sin errores de JavaScript', !(pg.__errores || []).length, pg.__errores);
  await pg.close();

  // Nombres editables (subtítulos con nombre de cuenta)
  pg = await b.newPage({ viewport: { width: 1200, height: 900 } });
  pg.on('pageerror', (e) => console.log('pageerror', e.message));
  await pg.route(/^https:\/\/copiloto-app\.duckdns\.org\//, async (route) => { const rr = await route.fetch({ url: route.request().url().replace('https://copiloto-app.duckdns.org', base) }); route.fulfill({ response: rr }); });
  await pg.addInitScript(() => { const s = (k, v) => localStorage.setItem('copiloto.' + k, v); s('guia.vista', '1'); s('aviso.recordar', '1'); s('cuenta.email', 'jefe@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', 'z'.repeat(48)); s('pf.escenario', 'Venta'); s('pf.objetivo', 'Cerrar'); s('miNombre', 'Jefe'); });
  await pg.goto(base + '/'); await pg.waitForTimeout(1300);
  const sub = (quien, texto, id) => pg.evaluate((a) => window.postMessage({ fuente: 'copiloto-extension', type: 'caption', plataforma: 'meet', blockId: a[2], speaker: a[0], text: a[1], yo: false, t: Date.now() }, location.origin), [quien, texto, id]);
  await sub('juan.perez123', 'Hola', 'b0'); await pg.waitForTimeout(300);
  await pg.click('#btnEmpezar'); await pg.waitForTimeout(300);
  await sub('juan.perez123', 'Buenos días, revisemos la propuesta comercial completa hoy', 'b1'); await pg.waitForTimeout(5000);
  t('el nombre de quien habla se puede tocar para cambiarlo', (await pg.$$('.quien-t.renombrable')).length >= 1, await pg.evaluate(() => document.getElementById('turnos').innerHTML.slice(0, 600) + ' | ' + document.getElementById('btnEmpezar').textContent + ' | ' + document.getElementById('estado').textContent));
  pg.once('dialog', (d) => d.accept('Juan Pérez'));
  await pg.click('.quien-t.renombrable'); await pg.waitForTimeout(400);
  t('el nombre cambia en pantalla', /Juan Pérez/.test(await pg.textContent('#turnos')) && !/juan\.perez123/.test(await pg.textContent('#turnos')));
  await sub('juan.perez123', 'Y también quiero ver los precios del plan anual por favor', 'b2'); await pg.waitForTimeout(5000);
  const tx = await pg.evaluate(() => JSON.stringify(localStorage));
  t('lo que diga después ya sale con el nombre nuevo', !/juan\.perez123\] /.test(await pg.evaluate(() => Object.keys(localStorage).filter((k) => /^copiloto\.tx\./.test(k)).map((k) => localStorage.getItem(k)).join(''))) && /Juan Pérez/.test(tx));
  await pg.close();

  // Panel lateral: el consejo primero, la transcripción oculta, «Ver conversación completa» funciona
  pg = await b.newPage({ viewport: { width: 400, height: 900 } });
  await pg.route(/^https:\/\/copiloto-app\.duckdns\.org\//, async (route) => { const rr = await route.fetch({ url: route.request().url().replace('https://copiloto-app.duckdns.org', base) }); route.fulfill({ response: rr }); });
  await pg.addInitScript(() => { const s = (k, v) => localStorage.setItem('copiloto.' + k, v); s('guia.vista', '1'); s('aviso.recordar', '1'); s('cuenta.email', 'jefe@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', 'z'.repeat(48)); s('pf.escenario', 'Venta'); s('pf.objetivo', 'Cerrar'); s('ia.proveedor', 'groq'); s('ia.clave', 'gsk_x'); });
  await pg.goto(base + '/vacio-para-panel'); 
  await pg.setContent('<html><body style="margin:0"><iframe src="' + base + '/?modo=panel" style="border:0;width:' + (process.env.ANCHO || 400) + 'px;height:900px"></iframe></body></html>');
  await pg.waitForTimeout(2500);
  const fr = pg.frames().find((f) => /modo=panel/.test(f.url()));
  const cab = await fr.evaluate(() => { const ids = ['btnReuniones', 'btnAjustesArriba', 'btnDuda', 'btnGoogle', 'estado'].map((i) => document.getElementById(i)).filter((e) => e && e.offsetParent); const tops = ids.map((e) => { const r = e.getBoundingClientRect(); return Math.round((r.top + r.height / 2) / 12); }); const alt = ids.map((e) => Math.round(e.getBoundingClientRect().height)); return { filas: new Set(tops).size, alturas: alt, txt: document.getElementById('btnDuda').innerText.trim() }; });
  t('panel lateral: la cabecera cabe en una fila, botones del mismo alto', cab.filas <= 2 && Math.max(...cab.alturas.slice(0, 3)) - Math.min(...cab.alturas.slice(0, 3)) <= 2 && cab.txt === '🙋', JSON.stringify(cab));
  const anchos = await fr.evaluate(() => { const W = document.documentElement.clientWidth; const malos = Array.from(document.querySelectorAll('body *')).filter((e) => e.offsetParent && e.getBoundingClientRect().right > W + 1).slice(0, 6).map((e) => (e.id || e.className || e.tagName) + ':' + Math.round(e.getBoundingClientRect().right)); return { W: W, sw: document.documentElement.scrollWidth, malos: malos }; });
  t('panel lateral: sin desplazamiento horizontal', anchos.sw <= anchos.W + 1, JSON.stringify(anchos));
  t('panel lateral: la transcripción empieza oculta', fr && !(await fr.isVisible('#turnos')));
  const bx = await fr.evaluate(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(); return { tab: r('tablero').bottom, alto: innerHeight, emp: r('btnEmpezar').top }; });
  t('panel lateral (400 px): el tablero se ve sin desplazarse', bx.tab <= bx.alto, JSON.stringify(bx));
  await fr.fill('#qTexto', '¿Qué precio le doy?'); await fr.click('#qEnviar'); await pg.waitForTimeout(3500);
  await fr.click('#qVer', { timeout: 5000 }); await pg.waitForTimeout(600);
  t('panel lateral: «Ver conversación completa» muestra la conversación', await fr.isVisible('#panelIA') && /Qué precio le doy/.test(await fr.textContent('#panelIA')));
  // Panel lateral: «⚙️ Ajustes» abre los ajustes (antes no hacía nada)
  await fr.click('#btnAjustesArriba'); await pg.waitForTimeout(500);
  t('panel lateral: «⚙️ Ajustes» abre los ajustes', await fr.isVisible('#panelAjustes') && await fr.evaluate(() => document.getElementById('panelAjustes').open) && await fr.isVisible('#pfObjetivo'), JSON.stringify([await fr.isVisible('#panelAjustes'), await fr.evaluate(() => document.getElementById('panelAjustes').open), await fr.isVisible('#pfObjetivo'), await fr.evaluate(() => document.documentElement.className)]));
  await fr.click('#btnAjustesArriba'); await pg.waitForTimeout(300);
  t('panel lateral: tocarlo otra vez los oculta', !(await fr.isVisible('#pfObjetivo')));
  await fr.evaluate(() => window.scrollTo(0, 0));
  await pg.screenshot({ path: '/tmp/panel400.png', clip: { x: 0, y: 0, width: 400, height: 900 } });
  try { await fr.locator('#consejo').screenshot({ path: '/tmp/panel_consejo.png' }); } catch (e) {}
  await pg.close();

  // (la pausa entre consejos automáticos se prueba en prueba_pausa_consejos.js)
  await b.close();
  console.log('prueba_panel_simple: ' + ok + ' bien, ' + mal + ' mal'); process.exit(mal ? 1 : 0);
})().catch((e) => { console.log('ERROR', e); process.exit(1); });
