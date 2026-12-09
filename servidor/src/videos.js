'use strict';
// Videos y audios importados: se suben por partes, ffmpeg saca el audio, Whisper (instalado en este
// servidor, sin cuotas ni costo) lo transcribe y la transcripción se importa como una reunión más.
// Se procesa UN trabajo a la vez y con baja prioridad (nice) para no frenar al copiloto en vivo.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const DIR = process.env.VIDEOS_DIR || '/tmp/copiloto-videos';
const WHISPER = process.env.WHISPER_BIN || '/opt/whisper/whisper-cli';
const MODELO = process.env.WHISPER_MODELO || '/opt/whisper/ggml-small.bin';
const MAX_BYTES = Number(process.env.VIDEOS_MAX_MB || 1024) * 1024 * 1024;
const HILOS = String(process.env.WHISPER_HILOS || 2);

const trabajos = new Map();   // id -> trabajo
const cola = [];
let ocupado = false;

function disponible() {
  try { return fs.existsSync(WHISPER) && fs.existsSync(MODELO) && !!which('ffmpeg'); } catch (e) { return false; }
}
function which(bin) {
  const rutas = String(process.env.PATH || '/usr/local/bin:/usr/bin:/bin').split(':');
  for (const r of rutas) { try { fs.accessSync(path.join(r, bin), fs.constants.X_OK); return path.join(r, bin); } catch (e) { /* sigue */ } }
  return '';
}

function crear(email, datos) {
  if (!disponible()) return { ok: false, error: 'Los videos y audios todavía no están disponibles en este servidor (falta Whisper). Actualiza el servidor o avisa al administrador.' };
  const tam = Number(datos.tamano || 0);
  if (!(tam > 0)) return { ok: false, error: 'El archivo está vacío.' };
  if (tam > MAX_BYTES) return { ok: false, error: 'El archivo pesa más de ' + Math.round(MAX_BYTES / 1048576) + ' MB.' };
  // una sola subida a la vez por persona
  for (const t of trabajos.values()) if (t.email === email && (t.estado === 'subiendo' || t.estado === 'en_cola' || t.estado === 'audio' || t.estado === 'transcribiendo' || t.estado === 'analizando')) {
    return { ok: false, error: 'Ya tienes un video procesándose. Espera a que termine.' };
  }
  fs.mkdirSync(DIR, { recursive: true });
  const id = crypto.randomUUID();
  const t = { id: id, email: email, tam: tam, recibidos: 0, parte: 0, estado: 'subiendo', progreso: 0, error: '', reunionId: null,
    archivo: path.join(DIR, id + '.bin'), datos: datos, creado: Date.now() };
  fs.writeFileSync(t.archivo, Buffer.alloc(0));
  trabajos.set(id, t);
  limpiarViejos();
  return { ok: true, trabajoId: id };
}

function parte(email, id, n, buf) {
  const t = trabajos.get(id);
  if (!t || t.email !== email) return { ok: false, error: 'Subida no encontrada.' };
  if (t.estado !== 'subiendo') return { ok: false, error: 'Esa subida ya terminó.' };
  if (n !== t.parte) return { ok: false, error: 'Parte fuera de orden', esperada: t.parte };
  if (t.recibidos + buf.length > Math.min(t.tam, MAX_BYTES)) return { ok: false, error: 'El archivo es más grande de lo anunciado.' };
  fs.appendFileSync(t.archivo, buf);
  t.recibidos += buf.length; t.parte++;
  return { ok: true, recibidos: t.recibidos };
}

// procesarReunion(t, texto) -> la funcion del servidor que analiza y guarda (se inyecta para no depender de server.js)
let procesarReunion = null;
function conectar(fn) { procesarReunion = fn; }

function procesar(email, id) {
  const t = trabajos.get(id);
  if (!t || t.email !== email) return { ok: false, error: 'Subida no encontrada.' };
  if (t.estado !== 'subiendo') return { ok: true };
  if (t.recibidos !== t.tam) return { ok: false, error: 'La subida no está completa.' };
  t.estado = 'en_cola';
  cola.push(t);
  siguiente();
  return { ok: true };
}

function estado(email, id) {
  const t = trabajos.get(id);
  if (!t || t.email !== email) return { ok: false, error: 'No encontré ese trabajo.' };
  const enCola = t.estado === 'en_cola' ? cola.indexOf(t) + 1 : 0;
  return { ok: true, estado: t.estado, progreso: t.progreso, error: t.error, reunionId: t.reunionId, enCola: enCola };
}

function correr(cmd, args, alLinea) {
  return new Promise(function (ok) {
    let err = '';
    const p = spawn('nice', ['-n', '15', cmd].concat(args), { stdio: ['ignore', 'pipe', 'pipe'] });
    const leer = function (b) { const s = b.toString(); err = (err + s).slice(-4000); if (alLinea) s.split(/\r?\n|\r/).forEach(alLinea); };
    p.stdout.on('data', leer); p.stderr.on('data', leer);
    p.on('error', function (e) { ok({ code: -1, err: e.message }); });
    p.on('close', function (code) { ok({ code: code, err: err }); });
  });
}

// .vtt de Whisper -> "[hh:mm:ss] texto" (sin hablantes: Whisper no distingue quien habla)
function vttATexto(vtt) {
  const out = []; let hora = '';
  String(vtt || '').replace(/\r/g, '').split('\n').forEach(function (l) {
    l = l.trim();
    if (!l || /^WEBVTT/.test(l)) return;
    const m = l.match(/^(\d{1,2}:)?(\d{1,2}):(\d{2})[.,]\d+\s*-->/);
    if (m) { const h = m[1] ? m[1].replace(':', '') : '0'; hora = String(h).padStart(2, '0') + ':' + m[2].padStart(2, '0') + ':' + m[3]; return; }
    out.push((hora ? '[' + hora + '] ' : '') + l);
    hora = '';
  });
  return out.join('\n');
}

async function siguiente() {
  if (ocupado) return;
  const t = cola.shift();
  if (!t) return;
  ocupado = true;
  const wav = path.join(DIR, t.id + '.wav');
  const base = path.join(DIR, t.id);
  try {
    t.estado = 'audio'; t.progreso = 0;
    const a = await correr('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', t.archivo, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav]);
    try { fs.unlinkSync(t.archivo); } catch (e) { /* ya no esta */ }
    if (a.code !== 0 || !fs.existsSync(wav)) throw new Error('no se pudo sacar el audio del archivo (¿tiene sonido?)');
    t.estado = 'transcribiendo';
    const idioma = /^[a-z]{2}$/.test(String(t.datos.idioma || '')) ? t.datos.idioma : 'es';
    const w = await correr(WHISPER, ['-m', MODELO, '-f', wav, '-l', idioma, '-t', HILOS, '-ovtt', '-of', base, '-pp'], function (l) {
      const m = l.match(/progress\s*=\s*(\d+)%/); if (m) t.progreso = Math.min(99, Number(m[1]));
    });
    try { fs.unlinkSync(wav); } catch (e) { /* ya no esta */ }
    if (w.code !== 0 || !fs.existsSync(base + '.vtt')) throw new Error('Whisper no pudo transcribir el audio');
    const texto = vttATexto(fs.readFileSync(base + '.vtt', 'utf8'));
    try { fs.unlinkSync(base + '.vtt'); } catch (e) { /* ya no esta */ }
    if (!texto.trim()) throw new Error('no se escuchó voz en el archivo');
    t.estado = 'analizando'; t.progreso = 100;
    const r = await procesarReunion(t, texto);
    if (!r || !r.ok) throw new Error((r && r.error) || 'no se pudo analizar');
    t.reunionId = r.reunionId || null;
    t.estado = 'listo';
  } catch (e) {
    t.estado = 'error'; t.error = e.message || String(e);
    [t.archivo, wav, base + '.vtt'].forEach(function (f) { try { fs.unlinkSync(f); } catch (er) { /* nada */ } });
  }
  t.datos = { titulo: t.datos.titulo };   // no guardar mas de lo necesario en memoria
  ocupado = false;
  setImmediate(siguiente);
}

// Subidas abandonadas (mas de 3 h) y trabajos viejos (mas de 1 dia) se borran
function limpiarViejos() {
  const ahora = Date.now();
  trabajos.forEach(function (t, id) {
    if (t.estado === 'subiendo' && ahora - t.creado > 3 * 3600000) { try { fs.unlinkSync(t.archivo); } catch (e) { /* nada */ } trabajos.delete(id); }
    else if ((t.estado === 'listo' || t.estado === 'error') && ahora - t.creado > 24 * 3600000) trabajos.delete(id);
  });
}

module.exports = { disponible, crear, parte, procesar, estado, conectar, vttATexto, _trabajos: trabajos };
