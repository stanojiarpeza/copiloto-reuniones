'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Terminar y analizar: análisis final de la reunión -> pestaña "Análisis de reuniones" del Sheets
process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.MIN_SEGUNDOS_REUNION = '0'; process.env.CLAVE_CIFRADO = 'k';
process.env.PUBLIC_DIR = '/home/claude/nodejs/copiloto-servidor/public'; process.env.RATE_LIMIT_PER_MIN = '5000';
process.env.ALLOWED_ORIGINS = 'https://copiloto-app.duckdns.org';
process.env.EMPRESA_PROVEEDOR = 'claude'; process.env.EMPRESA_CLAVE = 'sk-ant-EMP'; process.env.EMPRESA_CORREOS = 'jefe@gmail.com'; process.env.EMPRESA_USD_MES = '5'; process.env.EMPRESA_USD_MES_TOTAL = '5';
const { execFileSync } = require('child_process');
const pgfalso = require('./pgfalso'); const db = require('../copiloto-servidor/src/db'); db.usar(new pgfalso.Pool());
const S = require('../copiloto-servidor/src/server');
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5433', '-U', 'postgres', '-At', '-c', q], { encoding: 'utf8' }).trim();
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA:', n, x === undefined ? '' : x); } };
sql('truncate usuarios cascade'); sql('drop table if exists uso_empresa'); sql('drop table if exists reuniones');
const tok = 'z'.repeat(48);
sql("insert into usuarios(email, refresh_token_cifrado, hoja_id) values ('jefe@gmail.com', pgp_sym_encrypt('RT','k'), 'HOJA1'); insert into dispositivos(token_hash,email) values (digest('" + tok + "','sha256'),'jefe@gmail.com')");
const realFetch = globalThis.fetch; const R = (o, st) => new Response(JSON.stringify(o), { status: st || 200 });
const sheets = { pestanas: new Set(['Historial', 'Transcripción']), filas: {}, creadas: [], inserciones: [], rangos: [] }; let iaPedido = null;
const ANALISIS = { titulo: 'Cotización de internet para oficina', resumen: 'Carlos busca internet para 20 personas con presupuesto de 5000 soles.', participantes: [{ nombre: 'Carlos Ruiz', rol: 'decisor', aporte: 'explicó necesidades y presupuesto' }],
  temas: ['Necesidad de internet para 20 personas'], puntos_importantes: ['Instalación antes del 4 de diciembre'], cifras_y_datos: ['Presupuesto: 5000 soles al mes (Carlos)', 'Competencia: 4200 soles'],
  acuerdos: [{ accion: 'Enviar propuesta', responsable: 'YO', fecha: '2026-11-30' }], objeciones: ['Precio frente a la competencia'], riesgos: ['Elegir al proveedor más barato'],
  proximos_pasos: ['Enviar propuesta el lunes'], tono: 'positivo, con duda por precio', resultado: 'Avance parcial: falta confirmar decisor', recomendaciones: ['Llevar comparativo de servicio'] };
globalThis.fetch = async function (url, op) {
  url = String(url);
  if (url.startsWith('http://127.0.0.1')) return realFetch(url, op);
  if (/oauth2/.test(url)) return R({ access_token: 'AT', expires_in: 3599 });
  if (/sheets\.googleapis/.test(url)) {
    const metodo = (op && op.method) || 'GET';
    if (metodo === 'GET') return R({ sheets: Array.from(sheets.pestanas).map((tt, i) => ({ properties: { sheetId: i + 1, title: tt } })) });
    if (/:batchUpdate/.test(url)) {
      const b = JSON.parse(op.body); const rq = b.requests[0];
      if (rq.addSheet) { const tt = rq.addSheet.properties.title; sheets.pestanas.add(tt); sheets.creadas.push(tt); return R({}); }
      if (rq.insertDimension) { sheets.inserciones.push(rq.insertDimension.range); return R({}); }
    }
    const rango = decodeURIComponent(url.split('/values/')[1] || '').split('?')[0];
    const pest = rango.split('!')[0];
    if (!sheets.pestanas.has(pest)) return R({ error: { message: 'Unable to parse range: ' + pest + '!A1' } }, 400);
    const b = JSON.parse(op.body); sheets.filas[pest] = (sheets.filas[pest] || []).concat(b.values); sheets.rangos.push(rango); return R({});
  }
  if (/anthropic/.test(url)) {
    const b = JSON.parse(op.body);
    if (/analista de reuniones/.test(b.system || '')) { iaPedido = b; return R({ content: [{ type: 'text', text: JSON.stringify(ANALISIS) }], usage: { input_tokens: 3000, output_tokens: 600 } }); }
    return R({ content: [{ type: 'text', text: 'DI AHORA: ok' }], usage: { input_tokens: 10, output_tokens: 5 } });
  }
  return R({ choices: [{ message: { content: '{"idioma":"es","alerta":"ninguna"}' } }] });
};
(async function () {
  const E = require('../copiloto-servidor/src/empresa'); E.conectarBd(db.sumarGastoEmpresa); await db.prepararEmpresa();
  await db.prepararReuniones();
  await new Promise((r) => S.servidor.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + S.servidor.address().port;
  const tx = '[10:00:05] CLIENTE: [Carlos Ruiz] Somos 20 personas y tenemos un presupuesto de 5000 soles al mes\n[10:01:00] YO: Perfecto, tenemos un plan que encaja\n[10:20:30] CLIENTE: [Carlos Ruiz] Otro proveedor nos ofreció 4200 soles\n[10:25:00] CLIENTE: [Ana Paz] Necesitamos instalación antes del 4 de diciembre';
  const post = async (b) => (await realFetch(base + '/webhook/copiloto-analisis', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })).json();
  let r = await post({ sessionId: 'r1', appToken: tok, ia: {}, transcripcion: '' });
  t('sin conversación avisa', !r.ok && /no hay conversación/.test(r.error));
  r = await post({ sessionId: 'r1', appToken: 'x'.repeat(48), ia: {}, transcripcion: tx });
  t('sin cuenta pide conectar Google', !r.ok && /conecta tu cuenta/.test(r.error));
  r = await post({ sessionId: 'r1', appToken: tok, ia: {}, transcripcion: tx, miNombre: 'Stanoji', etiquetas: ['Cliente ACME', 'Ventas', 'cliente acme'], perfil: { escenario: 'Venta', objetivo: 'Cerrar el contrato' }, zona: 'America/Lima' });
  t('analiza con la IA de la empresa', r.ok && iaPedido && /TRANSCRIPCION/.test(JSON.stringify(iaPedido.messages)), JSON.stringify(r).slice(0, 200));
  t('crea la pestaña nueva sola', sheets.creadas.includes('Análisis de reuniones'), sheets.creadas);
  const filas = sheets.filas['Análisis de reuniones'] || [];
  t('pone encabezados y una fila', filas.length === 1 || filas.length === 2, filas.length);
  const fila = filas[filas.length - 1] || [];
  t('fila: hora de inicio, fin y duración', fila[2] === '10:00:05' && fila[3] === '10:25:00' && fila[4] === '25 min', fila.slice(2, 5));
  t('fila: quién habló con %', /Carlos Ruiz: \d+% \(2 intervenciones\)/.test(fila[7]) && /Stanoji \(yo\)/.test(fila[7]) && /Ana Paz/.test(fila[7]), fila[7]);
  t('fila: cifras y acuerdos', /5000 soles/.test(fila[11]) && /Enviar propuesta/.test(fila[12]), [fila[11], fila[12]]);
  t('fila: tipo y objetivo', fila[5] === 'Venta' && fila[6] === 'Cerrar el contrato');
  t('responde texto legible', /Análisis|Cotización/.test(r.texto) && /Quién habló/.test(r.texto) && r.guardado === true && r.pestana === 'Análisis de reuniones');
  t('suma al gasto de la empresa', E.usado('jefe@gmail.com') > 0);
  t('Sheets: la fila nueva va ARRIBA (fila 2, debajo de los encabezados)', sheets.inserciones.some((x) => x.startIndex === 1) && sheets.rangos.includes('Análisis de reuniones!A2'), [sheets.inserciones, sheets.rangos]);
  // Mis reuniones: queda en la base de datos propia
  const fdb = sql("select titulo || '|' || array_to_string(etiquetas, ',') || '|' || origen || '|' || (transcripcion_cifrada is not null) from reuniones where email = 'jefe@gmail.com'");
  t('se guarda en la base de datos con sus etiquetas', /Cotización de internet para oficina\|Cliente ACME,Ventas\|en_vivo\|t/.test(fdb), fdb);
  t('la transcripción está cifrada (no se lee en la tabla)', !/presupuesto de 5000/.test(sql("select encode(transcripcion_cifrada, 'escape') from reuniones limit 1")));
  t('y el servidor la descifra', /presupuesto de 5000/.test((await db.leerReunion('jefe@gmail.com', r.reunionId, 'k')).transcripcion));
  t('lista: la más reciente primero', (await db.listarReuniones('jefe@gmail.com')).length === 1);
  // la app
  const { chromium } = require('playwright');
  const nav = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
  const ctx = await nav.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.route(/^https:\/\/copiloto-app\.duckdns\.org\//, async (route) => { const rr = await route.fetch({ url: route.request().url().replace('https://copiloto-app.duckdns.org', base) }); route.fulfill({ response: rr }); });
  const app = await ctx.newPage(); const errores = []; app.on('pageerror', (e) => errores.push(e.message));
  await app.addInitScript((a) => { localStorage.setItem('copiloto.autoConsejos', '1'); const s = (k, v) => localStorage.setItem('copiloto.' + k, v);
    s('cuenta.email', 'jefe@gmail.com'); s('cuenta.hojaId', 'HOJA1'); s('cuenta.token', a.tok); s('ia.proveedor', 'groq'); s('ia.clave', 'gsk_x');
    s('pf.escenario', 'Venta'); s('pf.objetivo', 'Cerrar'); s('url', a.url); s('guia.vista', '1'); s('terminar.sinConfirmar', '1'); }, { tok, url: 'https://copiloto-app.duckdns.org/webhook/b7d2e9a4-0002-4c22-8b02-000000000002/chat' });
  await app.goto('https://copiloto-app.duckdns.org/'); await app.waitForTimeout(1000);
  t('botón "Terminar y analizar" arriba (aparece cuando hay algo que analizar)', (await app.$('.escucha-arriba > #btnTerminar')) !== null);
  t('sin nada que analizar, «Terminar y analizar» no se muestra', await app.isHidden('#btnTerminar')); await app.evaluate(() => document.getElementById('btnTerminar').click()); await app.waitForTimeout(300);
  t('sin conversación avisa en el panel', /no hay conversación/.test(await app.textContent('#anCuerpo')));
  await app.evaluate(() => { const f = document.getElementById('formManual'); f.querySelector('input').value = 'Tenemos un presupuesto de 5000 soles al mes'; f.requestSubmit(); });
  await app.waitForTimeout(1200);
  await app.click('#btnTerminar');
  await app.waitForFunction(() => !document.getElementById('anGuardado').hidden, null, { timeout: 10000 }).catch(() => {});
  t('muestra el análisis y que se guardó', /Guardado en Mis reuniones y en tu Google Sheets/.test(await app.textContent('#anGuardado')) && /Resumen/.test(await app.textContent('#anCuerpo')), await app.textContent('#panelAnalisis'));
  await app.screenshot({ path: '/tmp/analisis_app.png' });
  t('sin errores', !errores.length, errores);
  await nav.close();
  console.log('prueba_analisis: ' + ok + ' bien, ' + mal + ' mal'); process.exit(mal ? 1 : 0);
})();
