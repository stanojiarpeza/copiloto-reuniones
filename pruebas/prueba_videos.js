'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Videos/audios: subida por partes -> ffmpeg -> Whisper -> reunión importada (Whisper simulado; ffmpeg real)
process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.CLAVE_CIFRADO = 'k';
process.env.PUBLIC_DIR = '/home/claude/nodejs/copiloto-servidor/public'; process.env.RATE_LIMIT_PER_MIN = '5000';
process.env.EMPRESA_PROVEEDOR = 'claude'; process.env.EMPRESA_CLAVE = 'sk-ant-EMP'; process.env.EMPRESA_CORREOS = 'jefe@gmail.com'; process.env.EMPRESA_USD_MES = '5'; process.env.EMPRESA_USD_MES_TOTAL = '5';
process.env.WHISPER_BIN = '/tmp/whisperfalso/whisper-cli'; process.env.WHISPER_MODELO = '/tmp/whisperfalso/ggml-small.bin'; process.env.VIDEOS_DIR = '/tmp/copiloto-videos-prueba';
const { execFileSync } = require('child_process'); const fs = require('fs');
const pgfalso = require('./pgfalso'); const db = require('../copiloto-servidor/src/db'); db.usar(new pgfalso.Pool());
const S = require('../copiloto-servidor/src/server');
const V = require('../copiloto-servidor/src/videos');
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5433', '-U', 'postgres', '-At', '-c', q], { encoding: 'utf8' }).trim();
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA:', n, x === undefined ? '' : x); } };
sql('truncate usuarios cascade'); sql('drop table if exists reuniones'); sql('drop table if exists uso_empresa');
const tok = 'v'.repeat(48), tok2 = 'w'.repeat(48);
sql("insert into usuarios(email, refresh_token_cifrado, hoja_id) values ('jefe@gmail.com', pgp_sym_encrypt('RT','k'), 'H'), ('otro@gmail.com', pgp_sym_encrypt('RT','k'), 'H2'); insert into dispositivos(token_hash,email) values (digest('" + tok + "','sha256'),'jefe@gmail.com'), (digest('" + tok2 + "','sha256'),'otro@gmail.com')");
const realFetch = globalThis.fetch; const R = (o) => new Response(JSON.stringify(o), { status: 200 });
let analisisTx = '';
globalThis.fetch = async function (url, op) {
  url = String(url);
  if (url.startsWith('http://127.0.0.1')) return realFetch(url, op);
  if (/oauth2/.test(url)) return R({ access_token: 'AT', expires_in: 3599 });
  if (/sheets/.test(url)) { if (!op || !op.method || op.method === 'GET') return R({ sheets: [{ properties: { sheetId: 3, title: 'Análisis de reuniones' } }] }); return R({}); }
  const b = JSON.parse(op.body);
  if (/analista de reuniones/.test(b.system || '')) { analisisTx = b.messages[0].content; return R({ content: [{ type: 'text', text: JSON.stringify({ titulo: 'Video sede Surco', resumen: 'Cotización para 40 personas.' }) }], usage: { input_tokens: 500, output_tokens: 50 } }); }
  return R({ content: [{ type: 'text', text: 'ok' }] });
};
(async function () {
  const E = require('../copiloto-servidor/src/empresa'); E.conectarBd(db.sumarGastoEmpresa); await db.prepararEmpresa(); await db.prepararReuniones();
  await new Promise((r) => S.servidor.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + S.servidor.address().port;
  const api = async (b) => (await realFetch(base + '/webhook/copiloto-video', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })).json();
  const parte = async (tk, id, n, buf) => (await realFetch(base + '/webhook/copiloto-video-parte?trabajo=' + id + '&parte=' + n, { method: 'POST', headers: { 'x-app-token': tk, 'Content-Type': 'application/octet-stream' }, body: buf })).json();
  t('Whisper disponible (simulado)', V.disponible());
  // Partes: orden, dueño y tamaño
  let c = await api({ appToken: tok, accion: 'crear', tamano: 12000000 });
  t('crear subida', c.ok && c.trabajoId);
  const grande = fs.readFileSync('/tmp/imp/grande.bin');
  let r = await parte(tok, c.trabajoId, 1, grande.subarray(0, 100));
  t('parte fuera de orden se rechaza', !r.ok && r.esperada === 0);
  r = await parte(tok2, c.trabajoId, 0, grande.subarray(0, 100));
  t('otra persona no puede subir a mi trabajo', !r.ok);
  r = await parte(tok, c.trabajoId, 0, grande.subarray(0, 8 * 1024 * 1024)); const r2 = await parte(tok, c.trabajoId, 1, grande.subarray(8 * 1024 * 1024));
  t('dos partes de 8 MB + resto llegan completas', r.ok && r2.ok && r2.recibidos === 12000000);
  r = await parte(tok, c.trabajoId, 2, Buffer.from('extra'));
  t('no acepta más de lo anunciado', !r.ok);
  r = await api({ appToken: tok, accion: 'crear', tamano: 10 });
  t('una sola subida a la vez por persona', !r.ok && /Ya tienes un video/.test(r.error));
  r = await api({ appToken: tok, accion: 'procesar', trabajoId: c.trabajoId });
  // archivo sin audio valido -> error claro
  let e = {}; for (let i = 0; i < 30; i++) { await new Promise((x) => setTimeout(x, 300)); e = await api({ appToken: tok, accion: 'estado', trabajoId: c.trabajoId }); if (e.estado === 'error' || e.estado === 'listo') break; }
  t('un archivo que no es video da error claro', e.estado === 'error' && /audio/.test(e.error), e);
  t('y borra el archivo subido', fs.readdirSync('/tmp/copiloto-videos-prueba').length === 0, fs.readdirSync('/tmp/copiloto-videos-prueba'));
  // Video real desde la página
  const { chromium } = require('playwright');
  const nav = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
  const p = await nav.newPage({ viewport: { width: 1200, height: 1000 } }); const errores = []; p.on('pageerror', (x) => errores.push(x.message));
  await p.addInitScript((tk) => localStorage.setItem('copiloto.cuenta.token', tk), tok);
  await p.goto(base + '/reuniones.html#importar'); await p.waitForTimeout(500);
  await p.fill('#impEtiquetas', 'Sede Surco');
  await p.setInputFiles('#impArchivo', '/tmp/imp/reunion.mp4'); await p.waitForTimeout(300);
  t('reconoce el video', /Video listo/.test(await p.textContent('#impArchivoInfo')));
  await p.click('#impEnviar');
  await p.waitForFunction(() => /^#[0-9a-f-]{36}$/.test(location.hash), null, { timeout: 30000 }).catch(() => {});
  await p.waitForFunction(() => /Video sede Surco/.test(document.getElementById('doc').textContent), null, { timeout: 5000 }).catch(() => {});
  t('se sube, se transcribe y abre la reunión', /Video sede Surco/.test(await p.textContent('#doc')), await p.textContent('#impEstado'));
  t('la transcripción llegó con horas (duración 15 min)', /\[00:00:01\] CLIENTE: Buenos días/.test(analisisTx) && sql("select duracion || '|' || array_to_string(etiquetas, ',') || '|' || origen from reuniones where titulo='Video sede Surco'") === '15 min|Sede Surco|importada');
  t('no quedan archivos temporales', fs.readdirSync('/tmp/copiloto-videos-prueba').length === 0);
  t('sin errores', !errores.length, errores);
  await nav.close();
  console.log('prueba_videos: ' + ok + ' bien, ' + mal + ' mal'); process.exit(mal ? 1 : 0);
})();
