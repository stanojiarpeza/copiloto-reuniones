'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Fase 2: Mis reuniones (lista, documento, etiquetas, Word, borrar) y que cada persona solo ve lo suyo
process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.MIN_SEGUNDOS_REUNION = '0'; process.env.CLAVE_CIFRADO = 'k';
process.env.PUBLIC_DIR = '/home/claude/nodejs/copiloto-servidor/public'; process.env.RATE_LIMIT_PER_MIN = '5000';
const { execFileSync } = require('child_process'); const fs = require('fs');
const pgfalso = require('./pgfalso'); const db = require('../copiloto-servidor/src/db'); db.usar(new pgfalso.Pool());
const S = require('../copiloto-servidor/src/server');
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5433', '-U', 'postgres', '-At', '-c', q], { encoding: 'utf8' }).trim();
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA:', n, x === undefined ? '' : x); } };
sql('truncate usuarios cascade'); sql('drop table if exists reuniones');
const tok = 'm'.repeat(48), tok2 = 'n'.repeat(48);
sql("insert into usuarios(email, refresh_token_cifrado, hoja_id) values ('jefe@gmail.com', pgp_sym_encrypt('RT','k'), 'H'), ('otro@gmail.com', pgp_sym_encrypt('RT','k'), 'H2'); insert into dispositivos(token_hash,email) values (digest('" + tok + "','sha256'),'jefe@gmail.com'), (digest('" + tok2 + "','sha256'),'otro@gmail.com')");
(async function () {
  await db.prepararReuniones();
  const A = { titulo: 'Cotización ACME', resumen: 'ACME quiere internet para 20 personas.', participantes: [{ nombre: 'Carlos Ruiz', rol: 'decisor', aporte: 'presupuesto' }],
    temas: ['Internet oficina'], cifras_y_datos: ['Presupuesto: 5000 soles'], acuerdos: [{ accion: 'Enviar propuesta', responsable: 'YO', fecha: 'lunes' }], proximos_pasos: ['Llamar el lunes'], tono: 'positivo' };
  const id1 = await db.guardarReunion({ email: 'jefe@gmail.com', sessionId: 's1', titulo: 'Cotización ACME', fecha: '2026-12-01T10:00:00Z', inicio: '10:00:00', fin: '10:30:00', duracion: '30 min', tipo: 'Venta',
    etiquetas: ['Cliente ACME'], participantes: [{ nombre: 'Carlos Ruiz', porcentaje: 60, intervenciones: 3 }], analisis: A, transcripcion: '[10:00:00] CLIENTE: [Carlos Ruiz] tenemos 5000 soles' }, 'k');
  await db.guardarReunion({ email: 'jefe@gmail.com', sessionId: 's2', titulo: 'Equipo interno', fecha: '2026-12-04T10:00:00Z', analisis: { resumen: 'Planificación' }, transcripcion: 'x' }, 'k');
  await db.guardarReunion({ email: 'otro@gmail.com', sessionId: 's3', titulo: 'Secreto de otro', analisis: { resumen: 'no lo veas' }, transcripcion: 'x' }, 'k');
  await new Promise((r) => S.servidor.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + S.servidor.address().port;
  const post = async (b) => (await fetch(base + '/webhook/copiloto-reuniones', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })).json();
  let r = await post({ appToken: 'x'.repeat(48), accion: 'listar' });
  t('sin cuenta: no lista nada', !r.ok);
  r = await post({ appToken: tok, accion: 'listar' });
  t('lista solo las mías, la más reciente primero', r.ok && r.reuniones.map((x) => x.titulo).join('|') === 'Equipo interno|Cotización ACME', r.reuniones && r.reuniones.map((x) => x.titulo));
  t('trae las etiquetas para filtrar', r.etiquetas.some((e) => e.etiqueta === 'Cliente ACME' && Number(e.n) === 1));
  r = await post({ appToken: tok, accion: 'listar', etiqueta: 'Cliente ACME' });
  t('filtrar por etiqueta', r.reuniones.length === 1 && r.reuniones[0].titulo === 'Cotización ACME');
  r = await post({ appToken: tok, accion: 'listar', buscar: '5000' });
  t('buscar por una cifra del análisis', r.reuniones.length === 1);
  const idOtro = sql("select id from reuniones where email='otro@gmail.com'");
  r = await post({ appToken: tok, accion: 'ver', id: idOtro });
  t('NO puedo abrir la reunión de otra persona', !r.ok);
  r = await post({ appToken: tok, accion: 'borrar', id: idOtro });
  t('NO puedo borrar la de otra persona', !r.ok && sql("select count(*) from reuniones where email='otro@gmail.com'") === '1');
  r = await post({ appToken: tok, accion: 'ver', id: 'no-es-uuid' });
  t('id inválido se rechaza', !r.ok);

  // La página
  const { chromium } = require('playwright');
  const nav = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
  const ctx = await nav.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage(); const errores = []; p.on('pageerror', (e) => errores.push(e.message));
  await p.addInitScript((tk) => localStorage.setItem('copiloto.cuenta.token', tk), tok);
  await p.goto(base + '/reuniones.html'); await p.waitForTimeout(800);
  await p.waitForSelector('#lista .tarjeta', { timeout: 5000 }).catch(() => {});
  t('la página lista mis reuniones', /Equipo interno[\s\S]*Cotización ACME/.test(await p.textContent('#lista')) && !/Secreto/.test(await p.textContent('#lista')));
  await p.screenshot({ path: '/tmp/mis_reuniones_lista.png' });
  await p.click('text=Cotización ACME'); await p.waitForTimeout(800);
  const doc = await p.textContent('#doc');
  t('documento ordenado por secciones', /Resumen[\s\S]*Quién habló[\s\S]*Carlos Ruiz: 60%[\s\S]*Cifras y datos[\s\S]*5000 soles[\s\S]*Acuerdos[\s\S]*Enviar propuesta — tú — lunes[\s\S]*Próximos pasos/.test(doc), doc.slice(0, 300));
  t('transcripción descifrada dentro de "Ver"', /tenemos 5000 soles/.test(doc));
  await p.fill('#nuevaEtiqueta', 'Ventas'); await p.press('#nuevaEtiqueta', 'Enter'); await p.waitForTimeout(600);
  t('agregar etiqueta', sql("select array_to_string(etiquetas, ',') from reuniones where id='" + id1 + "'") === 'Cliente ACME,Ventas');
  await p.screenshot({ path: '/tmp/mis_reuniones_doc.png', fullPage: true });
  const [desc] = await Promise.all([p.waitForEvent('download'), p.click('#btnWord')]);
  const ruta = '/tmp/reunion_prueba.docx'; await desc.saveAs(ruta);
  t('nombre del Word con fecha y título', /^2026-12-01 Cotizacion ACME\.docx$/.test(desc.suggestedFilename()), desc.suggestedFilename());
  let txt = ''; try { txt = execFileSync('pandoc', ['-t', 'plain', ruta], { encoding: 'utf8' }); } catch (e) { txt = 'ERROR ' + e.message; }
  t('el Word se abre y tiene el contenido', /Cotización ACME/.test(txt) && /Cifras y datos/.test(txt) && /5000 soles/.test(txt), txt.slice(0, 200));
  p.once('dialog', (d) => d.accept()); await p.click('#btnBorrar'); await p.waitForTimeout(800);
  t('borrar mi reunión', sql("select count(*) from reuniones where id='" + id1 + "'") === '0' && !/Cotización ACME/.test(await p.textContent('#lista')));
  t('sin errores en la página', !errores.length, errores);
  await nav.close();
  console.log('prueba_mis_reuniones: ' + ok + ' bien, ' + mal + ' mal'); process.exit(mal ? 1 : 0);
})();
