'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Fase 3: importar reuniones (texto pegado, .vtt, .docx, PDF y foto) -> Mis reuniones
process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.CLAVE_CIFRADO = 'k';
process.env.PUBLIC_DIR = '/home/claude/nodejs/copiloto-servidor/public'; process.env.RATE_LIMIT_PER_MIN = '5000';
process.env.EMPRESA_PROVEEDOR = 'claude'; process.env.EMPRESA_CLAVE = 'sk-ant-EMP'; process.env.EMPRESA_CORREOS = 'jefe@gmail.com'; process.env.EMPRESA_USD_MES = '5'; process.env.EMPRESA_USD_MES_TOTAL = '5';
const { execFileSync } = require('child_process');
const pgfalso = require('./pgfalso'); const db = require('../copiloto-servidor/src/db'); db.usar(new pgfalso.Pool());
const S = require('../copiloto-servidor/src/server');
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5433', '-U', 'postgres', '-At', '-c', q], { encoding: 'utf8' }).trim();
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA:', n, x === undefined ? '' : x); } };
sql('truncate usuarios cascade'); sql('drop table if exists reuniones'); sql('drop table if exists uso_empresa');
const tok = 'i'.repeat(48), tokOtro = 'o'.repeat(48);
sql("insert into usuarios(email, refresh_token_cifrado, hoja_id) values ('jefe@gmail.com', pgp_sym_encrypt('RT','k'), 'H'), ('sinclaude@gmail.com', pgp_sym_encrypt('RT','k'), 'H2'); insert into dispositivos(token_hash,email) values (digest('" + tok + "','sha256'),'jefe@gmail.com'), (digest('" + tokOtro + "','sha256'),'sinclaude@gmail.com')");
const realFetch = globalThis.fetch; const R = (o, st) => new Response(JSON.stringify(o), { status: st || 200 });
const vistos = { extraer: [], analisis: [] };
globalThis.fetch = async function (url, op) {
  url = String(url);
  if (url.startsWith('http://127.0.0.1')) return realFetch(url, op);
  if (/oauth2/.test(url)) return R({ access_token: 'AT', expires_in: 3599 });
  if (/sheets\.googleapis/.test(url)) { if (!op || !op.method || op.method === 'GET') return R({ sheets: [{ properties: { sheetId: 9, title: 'Análisis de reuniones' } }] }); return R({}); }
  if (/anthropic/.test(url)) {
    const b = JSON.parse(op.body);
    const c0 = b.messages[0].content;
    if (Array.isArray(c0)) { vistos.extraer.push(c0[0].type); return R({ content: [{ type: 'text', text: '[09:00] Marta Ríos: Revisamos el contrato de mantenimiento anual por 12000 soles.\n[09:20] Yo: Confirmo la renovación para marzo y envío la orden de compra esta semana.' }], usage: { input_tokens: 500, output_tokens: 80 } }); }
    if (/analista de reuniones/.test(b.system || '')) { vistos.analisis.push(b.messages[0].content); const tx = b.messages[0].content; return R({ content: [{ type: 'text', text: JSON.stringify({ titulo: 'Título de la IA', resumen: 'Resumen: ' + tx.slice(-80) }) }], usage: { input_tokens: 900, output_tokens: 100 } }); }
  }
  return R({ choices: [{ message: { content: '{}' } }] });
};
(async function () {
  const E = require('../copiloto-servidor/src/empresa'); E.conectarBd(db.sumarGastoEmpresa); await db.prepararEmpresa(); await db.prepararReuniones();
  await new Promise((r) => S.servidor.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + S.servidor.address().port;
  const post = async (b) => (await realFetch(base + '/webhook/copiloto-importar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })).json();
  let r = await post({ appToken: tok, texto: 'hola' });
  t('muy poco texto: avisa', !r.ok && /muy poco texto/.test(r.error));
  r = await post({ appToken: tokOtro, archivo: { mime: 'application/pdf', base64: 'JVBERi0=' }, ia: { proveedor: 'groq', clave: 'gsk' } });
  t('PDF sin Claude: avisa que hace falta Claude', !r.ok && /se necesita Claude/.test(r.error));
  r = await post({ appToken: tok, archivo: { mime: 'application/zip', base64: 'AAAA' } });
  t('tipo raro: avisa', !r.ok && /no se puede leer/.test(r.error));

  // La página
  const { chromium } = require('playwright');
  const nav = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
  const p = await nav.newPage({ viewport: { width: 1200, height: 1000 } }); const errores = []; p.on('pageerror', (e) => errores.push(e.message));
  await p.addInitScript((tk) => { localStorage.setItem('copiloto.cuenta.token', tk); localStorage.setItem('copiloto.miNombre', 'Stanoji'); }, tok);
  await p.goto(base + '/reuniones.html'); await p.waitForTimeout(600);
  await p.click('#abrirImportar'); await p.waitForTimeout(200);
  t('abre el panel de importar con la fecha de hoy', await p.isVisible('#vistaImportar') && /^\d{4}-\d{2}-\d{2}$/.test(await p.inputValue('#impFecha')));
  await p.screenshot({ path: '/tmp/importar.png', fullPage: true });
  // 1) pegar texto
  await p.fill('#impTitulo', 'Llamada con Banco Sur'); await p.fill('#impFecha', '2026-11-20'); await p.fill('#impEtiquetas', 'Banco Sur, Ventas');
  await p.fill('#impTexto', 'Pedro Díaz: Queremos migrar 300 cuentas al plan empresarial antes de fin de año.\nYo: Perfecto Pedro, te envío la propuesta con precios el lunes y coordinamos una demo.');
  await p.click('#impEnviar');
  await p.waitForFunction(() => /^#[0-9a-f-]{36}$/.test(location.hash), null, { timeout: 8000 }).catch(() => {});
  t('pegar texto: se analiza y abre el documento', /Llamada con Banco Sur/.test(await p.textContent('#doc')), await p.textContent('#impEstado'));
  const fila = sql("select titulo || '|' || origen || '|' || array_to_string(etiquetas, ',') || '|' || to_char(fecha at time zone 'America/Lima', 'YYYY-MM-DD') from reuniones where titulo = 'Llamada con Banco Sur'");
  t('queda con título, origen importada, etiquetas y fecha', fila === 'Llamada con Banco Sur|importada|Banco Sur,Ventas|2026-11-20', fila);
  t('el texto llegó con hablantes (yo y cliente)', /CLIENTE: \[Pedro Díaz\] Queremos migrar/.test(vistos.analisis[0]) && /YO: Perfecto Pedro/.test(vistos.analisis[0]), vistos.analisis[0] && vistos.analisis[0].slice(-200));
  // 2) subtitulos .vtt
  await p.goto(base + '/reuniones.html#importar'); await p.waitForTimeout(400);
  await p.setInputFiles('#impArchivo', '/tmp/imp/reunion.vtt'); await p.waitForTimeout(400);
  t('.vtt: se convierte a texto con hora y nombre', /\[00:00:05\] Ana Paz: Buenos días/.test(await p.inputValue('#impTexto')) && /\[00:12:30\] Carlos Ruiz: Nuestro presupuesto/.test(await p.inputValue('#impTexto')), await p.inputValue('#impTexto'));
  await p.click('#impEnviar'); await p.waitForFunction(() => /^#[0-9a-f-]{36}$/.test(location.hash), null, { timeout: 8000 }).catch(() => {});
  t('.vtt: guardado con duración calculada', sql("select duracion from reuniones where origen='importada' order by creada desc limit 1") === '12 min');
  // 3) .docx comprimido
  await p.goto(base + '/reuniones.html#importar'); await p.waitForTimeout(400);
  await p.setInputFiles('#impArchivo', '/tmp/imp/acta.docx'); await p.waitForTimeout(800);
  t('.docx: lee el texto (aunque venga comprimido)', /Luis Gómez: Necesitamos 50 licencias/.test(await p.inputValue('#impTexto')) && /Yo: Perfecto, el precio/.test(await p.inputValue('#impTexto')), await p.inputValue('#impTexto') + ' | ' + await p.textContent('#impArchivoInfo'));
  // 4) PDF y 5) foto: los lee Claude
  for (const [f, tipo] of [['/tmp/imp/acta.pdf', 'document'], ['/tmp/imp/foto.png', 'image']]) {
    await p.goto(base + '/reuniones.html#importar'); await p.waitForTimeout(400);
    await p.setInputFiles('#impArchivo', f); await p.waitForTimeout(800);
    await p.click('#impEnviar'); await p.waitForFunction(() => /^#[0-9a-f-]{36}$/.test(location.hash), null, { timeout: 8000 }).catch(() => {});
    t((tipo === 'document' ? 'PDF' : 'foto') + ': Claude lo lee y se guarda', vistos.extraer.includes(tipo) && /Marta Ríos/.test(await p.textContent('#doc')), [vistos.extraer, await p.textContent('#impEstado')]);
  }
  t('4 reuniones importadas (texto, vtt, pdf, foto)', sql("select count(*) from reuniones where origen='importada'") === '4');
  t('sin errores en la página', !errores.length, errores);
  await nav.close();
  console.log('prueba_importar: ' + ok + ' bien, ' + mal + ' mal'); process.exit(mal ? 1 : 0);
})();
