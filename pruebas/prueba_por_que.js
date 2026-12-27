'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Mejoras del análisis «Collix vs Claude Meetings vs Granola» (dic 2026):
// 1) «🔎 Por qué» con cita textual comprobada en cada consejo y en el análisis; 2) panel privado con las 4 preguntas
// (qué está pasando, qué sigue, qué más, por qué); 3) aviso y consentimiento sin bot; 4) «Llevar a mi IA» con control;
// 5) página «Dónde están tus datos».
process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.MIN_SEGUNDOS_REUNION = '0'; process.env.CLAVE_CIFRADO = 'k';
process.env.PUBLIC_DIR = '/home/claude/nodejs/copiloto-servidor/public'; process.env.RATE_LIMIT_PER_MIN = '5000';
const { execFileSync } = require('child_process'); const fs = require('fs');
const sqlq = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5433', '-U', 'postgres', '-At', '-c', q], { encoding: 'utf8' }).trim();
sqlq('truncate usuarios cascade'); sqlq('drop table if exists reuniones');
const tok = 'z'.repeat(48);
sqlq("insert into usuarios(email, refresh_token_cifrado, hoja_id) values ('jefe@gmail.com', pgp_sym_encrypt('RT','k'), 'H'); insert into dispositivos(token_hash,email) values (digest('" + tok + "','sha256'),'jefe@gmail.com')");
const realFetch = globalThis.fetch; let pedidos = [];
let RESPUESTA = '';
globalThis.fetch = async function (url, op) {
  url = String(url);
  if (url.startsWith('http://127.0.0.1')) return realFetch(url, op);
  const R = (o) => new Response(JSON.stringify(o), { status: 200 });
  if (/oauth2|sheets/.test(url)) return R({ access_token: 'AT', expires_in: 3599, spreadsheetId: 'H', sheets: [] });
  const b = JSON.parse(op.body); const todo = JSON.stringify(b.messages); pedidos.push(todo);
  if (/Responde SOLO con un JSON/.test(todo) && !/analista de reuniones/.test(todo)) return R({ choices: [{ message: { content: '{"idioma":"es","alerta":"precio","motivo":"presupuesto","importante":true,"por_que":"presupuesto","traduccion":null}' } }] });
  return R({ choices: [{ message: { content: RESPUESTA } }] });
};
const pgfalso = require('./pgfalso'); const db = require('../copiloto-servidor/src/db'); db.usar(new pgfalso.Pool());
const S = require('../copiloto-servidor/src/server');
const C = require('../copiloto-servidor/src/copiloto');
const P = require('../copiloto-servidor/src/prompts');
const { chromium } = require('playwright');
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA', n, x === undefined ? '' : String(x).slice(0, 600)); } };

(async () => {
  // ---------- 1) «¿Por qué?»: la cita tiene que existir ----------
  const d = { recientes: 'CLIENTE: [Ana Torres] Nos parece caro, tenemos un presupuesto de 5000 soles al mes\nYO: Entiendo, ¿qué incluye ese presupuesto?\nCLIENTE: [Ana Torres] We need it before March, honestly',
    historialPrevio: 'Reunión del 12 de dic: Ana pidió una demo antes del viernes 19.' };
  let r = C.verificarPorQue('LO CLAVE: presupuesto limitado\nPOR QUE: «tenemos un presupuesto de 5000 soles al mes»', d);
  t('cita real: se marca «dicho en esta reunión» con quién lo dijo', /POR QUE \(dicho en esta reunión\): «tenemos un presupuesto de 5000 soles al mes» — Ana Torres/.test(r), r);
  r = C.verificarPorQue('POR QUE: «Tenemos un PRESUPUESTO de 5,000 soles al mes!»', d);
  t('cita con mayúsculas y puntuación distintas: igual se reconoce', /dicho en esta reunión/.test(r), r);
  r = C.verificarPorQue('POR QUE: «we need it before March»', d);
  t('cita en inglés (idioma original): se reconoce', /dicho en esta reunión.*Ana Torres/.test(r), r);
  r = C.verificarPorQue('POR QUE: «entiendo qué incluye ese presupuesto»', d);
  t('cita de lo que dije yo: «tú»', /— tú$/.test(r), r);
  r = C.verificarPorQue('DI AHORA: ofrece un plan menor\nPOR QUE: «el cliente quiere firmar hoy mismo sin descuento»', d);
  t('cita inventada: NO se muestra, dice que es sugerencia de la IA', /POR QUE \(sugerencia de la IA\)/.test(r) && !/firmar hoy/.test(r), r);
  r = C.verificarPorQue('POR QUE (reunion anterior): «Ana pidió una demo antes del viernes 19»', d);
  t('cita de una reunión anterior: se marca «reunión anterior»', /POR QUE \(reunión anterior\): «Ana pidió una demo antes del viernes 19»/.test(r), r);
  r = C.verificarPorQue('POR QUE (reunion anterior): «Ana firmó el contrato ayer»', d);
  t('cita de reunión anterior inventada: tampoco se muestra', /sugerencia de la IA/.test(r) && !/firmó/.test(r), r);
  r = C.verificarPorQue('POR QUE: sin cita', d);
  t('sin cita: lo dice claro', /sugerencia de la IA/.test(r));
  t('consejo sin línea POR QUE: no se toca', C.verificarPorQue('DI AHORA: hola', d) === 'DI AHORA: hola');
  t('el prompt en vivo pide POR QUE textual y QUE MAS', /POR QUE:/.test(P.VIVO_FORMATO) && /TEXTUAL/.test(P.VIVO_FORMATO) && /QUE MAS:/.test(P.VIVO_FORMATO));
  t('el modo «qué más» existe en el prompt general', /MODO que_mas/.test(P.SISTEMA));

  // Análisis: las citas falsas se quitan, las reales quedan
  const tx = '[10:00:05] CLIENTE: [Ana Torres] tenemos un presupuesto de 5000 soles al mes\n[10:02:10] YO: te envío la propuesta el lunes';
  const a = C.verificarAnalisis({ cifras_y_datos: [{ dato: 'Presupuesto 5000 soles al mes', quien: 'Ana', hora: '10:00:05', cita: 'tenemos un presupuesto de 5000 soles al mes' }],
    acuerdos: [{ accion: 'Enviar la propuesta', responsable: 'tú', fecha: 'lunes', cita: 'te envío la propuesta el lunes' }, { accion: 'Llamar a Ana', responsable: 'tú', fecha: 'sin fecha', cita: 'te llamo mañana temprano sin falta' }],
    recomendaciones: [{ dato: 'Ofrecer plan anual', cita: 'presupuesto de 5000 soles al mes' }, 'Preparar casos de éxito'] }, tx, '', '');
  t('análisis: cita real de una cifra se queda', a.cifras_y_datos[0].cita === 'tenemos un presupuesto de 5000 soles al mes');
  t('análisis: cita real de un acuerdo se queda', a.acuerdos[0].cita === 'te envío la propuesta el lunes');
  t('análisis: cita inventada se quita', a.acuerdos[1] && !a.acuerdos[1].cita, JSON.stringify(a.acuerdos));
  t('análisis: la recomendación trae su porqué', a.recomendaciones[0].cita && a.recomendaciones[1].dato === 'Preparar casos de éxito' && !a.recomendaciones[1].cita);
  t('el texto del análisis (Sheets/correo) muestra el porqué', /por qué: «te envío la propuesta el lunes»/.test(C.textoAnalisis(a, { lista: [] })), C.textoAnalisis(a, { lista: [] }));
  t('el prompt del análisis pide «cita» textual', /"cita": "frase textual o null"/.test(fs.readFileSync('/home/claude/nodejs/copiloto-servidor/src/copiloto.js', 'utf8')));

  // ---------- 2) Panel privado con las 4 preguntas ----------
  await new Promise((rr) => S.servidor.listen(0, '127.0.0.1', rr));
  const base = 'http://127.0.0.1:' + S.servidor.address().port;
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 1200, height: 900 } });
  const errores = []; pg.on('pageerror', (e) => errores.push(e.message));
  await pg.route(/^https:\/\/copiloto-app\.duckdns\.org\//, async (route) => { const rr = await route.fetch({ url: route.request().url().replace('https://copiloto-app.duckdns.org', base) }); route.fulfill({ response: rr }); });
  await pg.addInitScript((tk) => {
    window.CopilotoAndroid = { empezar: () => {}, detener: () => {}, consejo: () => {}, abrir: () => {}, version: () => '1.2' };
    const s = (k, v) => localStorage.setItem('copiloto.' + k, v);
    s('fuente', 'mic'); s('guia.vista', '1'); s('aviso.recordar', '1'); s('cuenta.email', 'jefe@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', tk); s('ia.proveedor', 'groq'); s('ia.clave', 'gsk_x');
    s('pf.escenario', 'Venta'); s('pf.objetivo', 'Cerrar el plan'); s('autoConsejos', '1'); s('terminar.sinConfirmar', '1');
  }, tok);
  await pg.goto(base + '/'); await pg.waitForTimeout(1200);
  const titulos = await pg.$$eval('#tablero .tab-item .k', (xs) => xs.map((x) => x.textContent.trim()));
  t('las 4 preguntas en el panel', ['Qué está pasando', 'Qué sigue', 'Qué más', 'Por qué'].every((w) => titulos.some((x) => x.indexOf(w) >= 0)), titulos.join(' | '));
  t('«🔒 Solo tú lo ves» visible junto al consejo', /Solo tú lo ves/.test(await pg.textContent('#consejo .cab-consejo')));
  t('botón rápido «¿Qué más?»', !!(await pg.$('[data-cmd="que mas"]')));
  await pg.click('#btnEmpezar'); await pg.waitForTimeout(300);
  RESPUESTA = 'ALERTA: precio - presupuesto limitado\nLO CLAVE: Tiene 5000 soles al mes\nPREGUNTA AHORA: ¿Qué incluye ese presupuesto?\nQUE MAS: No mencionó quién aprueba el gasto\nPOR QUE: «tenemos un presupuesto de 5000 soles al mes»';
  await pg.evaluate(() => { const v = window.__copilotoVoz; v({ tipo: 'inicio' }); v({ tipo: 'final', texto: 'Nos parece caro, tenemos un presupuesto de 5000 soles al mes' }); v({ tipo: 'fin' }); });
  await pg.waitForFunction(() => /5000 soles al mes/.test((document.getElementById('tbPorque') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => {});
  const porque = await pg.textContent('#tbPorque');
  t('«Por qué» muestra la cita textual', /«tenemos un presupuesto de 5000 soles al mes»/.test(porque), porque);
  t('«Por qué» dice que se dijo en esta reunión y queda en verde', /Fuente: se dijo en esta reunión/.test(porque) && await pg.$eval('#tbPorqueCaja', (x) => x.classList.contains('cita')), porque);
  t('«Qué más» se llena', /quién aprueba el gasto/.test(await pg.textContent('#tbMas')));
  t('«Qué está pasando» se llena', /5000 soles al mes/.test(await pg.textContent('#tbInsight')));
  // consejo con cita inventada
  RESPUESTA = 'LO CLAVE: Quiere firmar\nPOR QUE: «quiero firmar hoy mismo el contrato completo»';
  await pg.click('#qConsejo'); await pg.waitForTimeout(2500);
  const porque2 = await pg.textContent('#tbPorque');
  t('cita inventada: «Sin cita: es una sugerencia de la IA», sin la frase falsa', /Sin cita: es una sugerencia de la IA/.test(porque2) && !/firmar hoy/.test(porque2) && !(await pg.$eval('#tbPorqueCaja', (x) => x.classList.contains('cita'))), porque2);
  // «¿Qué más?» pide el modo que_mas
  const antes = pedidos.length;
  RESPUESTA = 'QUE MAS: Preguntar por el plazo de implementación\nPOR QUE: sin cita';
  await pg.click('[data-cmd="que mas"]'); await pg.waitForTimeout(2500);
  t('«¿Qué más?» pide el modo que_mas con evidencia', pedidos.slice(antes).some((x) => /MODO: que_mas/.test(x) && /EVIDENCIA/.test(x)), pedidos.slice(antes).map((x) => x.slice(0, 200)).join(' || '));
  t('«¿Qué más?» actualiza su tarjeta', /plazo de implementación/.test(await pg.textContent('#tbMas')));

  // ---------- 3) Aviso y consentimiento sin bot ----------
  const pa = await b.newPage({ viewport: { width: 1200, height: 900 } });
  await pa.route(/^https:\/\/copiloto-app\.duckdns\.org\//, async (route) => { const rr = await route.fetch({ url: route.request().url().replace('https://copiloto-app.duckdns.org', base) }); route.fulfill({ response: rr }); });
  await pa.addInitScript((tk) => { const s = (k, v) => localStorage.setItem('copiloto.' + k, v); s('fuente', 'mic'); s('guia.vista', '1'); s('cuenta.email', 'jefe@gmail.com'); s('cuenta.token', tk); s('ia.proveedor', 'groq'); s('ia.clave', 'gsk_x'); window.CopilotoAndroid = { empezar: () => {}, detener: () => {}, consejo: () => {}, abrir: () => {}, version: () => '1.2' }; }, tok);
  await pa.goto(base + '/'); await pa.waitForTimeout(1000);
  await pa.click('#btnEmpezar'); await pa.waitForTimeout(300);
  const aviso = await pa.textContent('#dlgAviso');
  t('aviso: explica que sin bot nadie sabe que hay IA', !(await pa.$eval('#dlgAviso', (x) => x.hidden)) && /nadie sabrá que hay una IA escuchando/.test(aviso), aviso.slice(0, 300));
  t('aviso: frase para decirlo en voz alta', /dilo en voz alta/.test(aviso));
  t('aviso: botón «Alguien no está de acuerdo · No empezar»', /Alguien no está de acuerdo/.test(await pa.textContent('#avisoCancelar')));
  await pa.click('#avisoCancelar'); await pa.waitForTimeout(300);
  t('si alguien no está de acuerdo, no empieza', await pa.$eval('#dlgAviso', (x) => x.hidden) && !/Pausar/.test(await pa.textContent('#btnEmpezar')));
  t('aviso: enlace a «Dónde están tus datos»', !!(await pa.$('#dlgAviso a[href="datos.html#aviso"]')));

  // ---------- 5) Dónde están tus datos ----------
  const rd = await realFetch(base + '/datos.html'); const html = await rd.text();
  t('datos.html se publica', rd.status === 200 && /Dónde están tus datos/.test(html));
  t('datos.html: cada proveedor que interviene', ['Anthropic', 'Oracle', 'Supabase', 'Groq', 'Whisper', 'Google', 'Zoom', 'Microsoft'].every((w) => html.indexOf(w) >= 0));
  t('datos.html: sin bot, aviso y nunca guarda audio', /no entra a tu reunión/.test(html) && /id="aviso"/.test(html) && /Nunca graba ni guarda el audio/.test(html));
  t('enlaces a datos.html en Ajustes, pie y privacidad', /href="datos.html"/.test(fs.readFileSync('/home/claude/nodejs/copiloto-servidor/public/index.html', 'utf8')) && /href="datos.html"/.test(fs.readFileSync('/home/claude/nodejs/copiloto-servidor/public/privacidad.html', 'utf8')) && /href="datos.html"/.test(fs.readFileSync('/home/claude/nodejs/copiloto-servidor/public/reuniones.html', 'utf8')));

  // ---------- 4) Llevar a mi IA (con control de qué se comparte) + porqué en Mis reuniones ----------
  await db.prepararReuniones();
  await db.guardarReunion({ email: 'jefe@gmail.com', sessionId: 'r-ia', titulo: 'Propuesta para Ana', fecha: '2026-12-20T15:00:00Z', inicio: '10:00:05', fin: '10:30:00', duracion: '30 min',
    analisis: Object.assign({ titulo: 'Propuesta para Ana', resumen: 'Ana Torres revisó el presupuesto con Luis Paredes.', participantes: [{ nombre: 'Ana Torres', rol: 'decisora' }] }, a),
    participantes: [{ nombre: 'Ana Torres', porcentaje: 60, intervenciones: 3 }, { nombre: 'Luis Paredes', porcentaje: 40, intervenciones: 2 }],
    transcripcion: '[10:00:05] CLIENTE: [Ana Torres] tenemos un presupuesto de 5000 soles al mes\n[10:01:00] CLIENTE: [Luis Paredes] lo vemos el lunes' }, 'k');
  const pr = await b.newPage({ viewport: { width: 1200, height: 900 } });
  await pr.addInitScript((tk) => { localStorage.setItem('copiloto.cuenta.token', tk); window.__copiado = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (x) => { window.__copiado = x; } }, configurable: true }); }, tok);
  await pr.goto(base + '/reuniones.html'); await pr.waitForTimeout(800);
  await pr.click('text=Propuesta para Ana'); await pr.waitForTimeout(800);
  const doc = await pr.textContent('#doc');
  t('Mis reuniones: cada acuerdo muestra su «🔎» con la frase exacta', /🔎 «te envío la propuesta el lunes»/.test(doc), doc.slice(0, 600));
  t('Mis reuniones: la cita inventada no aparece', !/te llamo mañana temprano/.test(doc));
  t('botón «🤖 Llevar a mi IA»', !!(await pr.$('#btnMiIA')) && await pr.$eval('#panelIA', (x) => x.hidden));
  await pr.click('#btnMiIA');
  t('el panel explica que COLLIX no envía nada', /COLLIX no envía nada/.test(await pr.textContent('#panelIA')) && !(await pr.$eval('#panelIA', (x) => x.hidden)));
  await pr.click('#iaCopiar'); await pr.waitForTimeout(200);
  let md = await pr.evaluate(() => window.__copiado || '');
  t('copia el análisis en Markdown, sin transcripción por defecto', /^# Propuesta para Ana/.test(md) && /## Acuerdos y compromisos/.test(md) && !/## Transcripción completa/.test(md), md.slice(0, 400));
  await pr.check('#iaTx'); await pr.uncheck('#iaNombres'); await pr.click('#iaCopiar'); await pr.waitForTimeout(200);
  md = await pr.evaluate(() => window.__copiado || '');
  t('con transcripción y sin nombres: «Persona 1», «Persona 2»', /## Transcripción completa/.test(md) && !/Ana|Torres|Luis|Paredes/.test(md) && /Persona 1/.test(md) && /Persona 2/.test(md), md);
  await pr.uncheck('#iaTx'); await pr.uncheck('#iaAnalisis'); await pr.click('#iaCopiar'); await pr.waitForTimeout(200);
  t('si no marca nada, avisa', /Marca al menos/.test(await pr.textContent('#iaEstado')));
  await pr.check('#iaAnalisis');
  const ctx2 = pr.context();
  const [desc] = await Promise.all([pr.waitForEvent('download'), pr.click('#iaBajar')]);
  t('descarga el .md', /\.md$/.test(desc.suggestedFilename()), desc.suggestedFilename());
  t('enlaces para abrir Claude, ChatGPT y Gemini', (await pr.$$eval('#panelIA a', (xs) => xs.map((x) => x.href))).join(' ').match(/claude\.ai|chatgpt\.com|gemini\.google\.com/g).length === 3);
  t('sin errores de JavaScript', !errores.length, errores.join(' | '));

  await b.close();
  console.log('prueba_por_que: ' + ok + ' bien, ' + mal + ' mal');
  process.exit(mal ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
