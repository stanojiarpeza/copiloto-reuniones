// Recupera las reuniones que nadie terminó: la conversación quedó guardada pero nunca se tocó «Terminar y analizar».
// Se corre en el servidor (la IA y la base de datos se usan desde ahí; nada sale del servidor):
//   cd /opt/n8n && docker compose exec -T copiloto node src/recuperar.js        -> solo muestra la lista
//   cd /opt/n8n && docker compose exec -T copiloto node src/recuperar.js si     -> las analiza y las guarda en «Mis reuniones» de cada dueño
//   cd /opt/n8n && docker compose exec -T copiloto node src/recuperar.js completar     -> lista las recuperadas que quedaron cortas
//   cd /opt/n8n && docker compose exec -T copiloto node src/recuperar.js completar si  -> las vuelve a analizar con la conversación completa
// La conversación completa se lee del Sheets de cada persona (pestaña «Transcripción»): la copia del servidor
// guarda solo los últimos ~8000 caracteres.
'use strict';
const S = require('./server');
const db = require('./db');
const E = require('./empresa');

const MIN_LINEAS = 10;

function hora(d) {
  return new Date(d).toLocaleString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
}

// La conversación más completa que haya: la del Sheets (con horas) o, si no se puede leer, la del servidor
async function textoCompleto(s) {
  const delServidor = (Array.isArray(s.transcripcion) ? s.transcripcion : []).join('\n');
  let delSheets = '';
  try { delSheets = await S.transcripcionDeSheets(s.email, s.session_id); } catch (e) { delSheets = ''; }
  return delSheets.length > delServidor.length ? { texto: delSheets, de: 'Sheets' } : { texto: delServidor, de: 'servidor' };
}

async function analizar(s, texto) {
  return S.analizarComo({ sessionId: s.session_id, transcripcion: texto, origen: 'en_vivo', fecha: new Date(s.inicio).toISOString(), perfil: {} }, s.email);
}

// Las reuniones que se guardaron con la copia corta del servidor: se completan con el Sheets y se vuelven a analizar
async function completar(hacer) {
  const lista = await db.reunionesConSesion(S.cfg.claveCifrado);
  const cortas = [];
  for (const s of lista) {
    const t = await textoCompleto(s);
    if (t.de === 'Sheets' && t.texto.length > Number(s.largo || 0) + 200) cortas.push({ s: s, t: t });
  }
  if (!cortas.length) { console.log('No hay reuniones cortadas: todas tienen su conversación completa.'); return { lista: 0, bien: 0 }; }
  console.log('Reuniones guardadas incompletas: ' + cortas.length);
  cortas.forEach(function (c) { console.log('- ' + c.s.email + ' · ' + hora(c.s.inicio) + ' · «' + String(c.s.titulo || '').slice(0, 70) + '» · tenía ' + c.s.largo + ' letras, completa tiene ' + c.t.texto.length); });
  if (!hacer) { console.log('\nPara volver a analizarlas con la conversación completa, corre lo mismo agregando: si'); return { lista: cortas.length, bien: 0 }; }
  let bien = 0;
  for (const c of cortas) {
    process.stdout.write('\nCompletando ' + c.s.email + ' (' + hora(c.s.inicio) + ')... ');
    try {
      const r = await analizar(c.s, c.t.texto);
      if (r.ok && r.reunionId) { bien++; console.log('LISTO: «' + ((r.texto || '').split('\n')[0] || 'Reunión').slice(0, 90) + '»'); }
      else console.log('NO: ' + (r.error || r.noGuardada || 'no se guardó'));
    } catch (e) { console.log('NO: ' + e.message); }
  }
  console.log('\nCompletadas: ' + bien + ' de ' + cortas.length + '. Se actualizaron en «Mis reuniones» (no se duplican).');
  return { lista: cortas.length, bien: bien };
}

async function main(hacer, yaConectado) {
  if (!yaConectado) {
    db.crearPool(S.cfg);
    if (E.activo(S.empCfg)) E.conectarBd(db.sumarGastoEmpresa);
  }
  const lista = await db.sesionesSinTerminar(MIN_LINEAS, 0);
  if (!lista.length) { console.log('No hay conversaciones sin terminar (de ' + MIN_LINEAS + ' líneas o más).'); return { lista: 0, bien: 0 }; }
  console.log('Conversaciones sin terminar: ' + lista.length);
  for (const s of lista) {
    console.log('- ' + s.email + ' · ' + hora(s.inicio) + ' a ' + hora(s.actualizado) + ' · ' + s.lineas + ' líneas · ' + s.session_id);
  }
  if (!hacer) { console.log('\nPara analizarlas y guardarlas en «Mis reuniones», corre lo mismo agregando: si'); return { lista: lista.length, bien: 0 }; }
  let bien = 0;
  for (const s of lista) {
    const t = await textoCompleto(s);
    process.stdout.write('\nAnalizando ' + s.email + ' (' + hora(s.inicio) + ', conversación del ' + t.de + ')... ');
    try {
      const r = await analizar(s, t.texto);
      if (r.ok && r.reunionId) { bien++; console.log('LISTO: «' + ((r.texto || '').split('\n')[0] || 'Reunión').slice(0, 90) + '»'); }
      else console.log('NO: ' + (r.error || r.noGuardada || 'no se guardó'));
    } catch (e) { console.log('NO: ' + e.message); }
  }
  console.log('\nRecuperadas: ' + bien + ' de ' + lista.length + '. Ya aparecen en «Mis reuniones» de cada persona.');
  return { lista: lista.length, bien: bien };
}

// Automático (lo llama el servidor cada 10 min): las que llevan «minutos» sin moverse. Cada una se intenta una sola vez.
const intentadas = new Set();
async function autoGuardar(minutos) {
  const lista = (await db.sesionesSinTerminar(MIN_LINEAS, minutos)).filter(function (s) { return !intentadas.has(s.session_id); });
  let bien = 0;
  for (const s of lista) {
    intentadas.add(s.session_id);
    if (intentadas.size > 5000) intentadas.delete(intentadas.values().next().value);
    try {
      const r = await analizar(s, (await textoCompleto(s)).texto);
      if (r.ok && r.reunionId) bien++;
    } catch (e) { /* se queda en la lista de intentadas */ }
  }
  return bien;
}

module.exports = { main, autoGuardar, completar };
if (require.main === module) (process.argv[2] === 'completar' ? (function () { db.crearPool(S.cfg); if (E.activo(S.empCfg)) E.conectarBd(db.sumarGastoEmpresa); return completar(process.argv[3] === 'si'); })() : main(process.argv[2] === 'si')).then(function () { process.exit(0); }, function (e) { console.error('Error:', e.message); process.exit(1); });
