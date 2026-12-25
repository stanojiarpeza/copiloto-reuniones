'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
var omitidos = 0;
// Ejecuta el codigo ORIGINAL de los nodos de n8n v10.4 y el de Node.js con las mismas entradas y compara.
const assert = require('assert');
const vm = require('vm');
const F = require('../copiloto-servidor/src/fechas');
const C = require('../copiloto-servidor/src/copiloto');
const w = require('/home/claude/parte5/Copiloto_de_reuniones_v10.4.json');
const codigo = {}; w.nodes.forEach(function (n) { if (n.parameters.jsCode) codigo[n.name] = n.parameters.jsCode; });

const AHORA = Date.UTC(2026, 10, 18, 20, 30); // miercoles 18 nov 2026, 15:30 en Lima
// Luxon minimo para el codigo original (solo lo que usan esos nodos), apoyado en la hora fija
function Dt(ms) { this.ms = ms; this.isValid = ms !== null; }
Dt.prototype.setZone = function () { return this; };
Dt.prototype.setLocale = function () { return this; };
Dt.prototype.toFormat = function (f) { if (f === 'cccc yyyy-MM-dd HH:mm') return F.textoHoyLima(this.ms); if (f === 'yyyy-MM-dd HH:mm:ss') return F.marcaLima(this.ms); throw new Error(f); };
Dt.prototype.plus = function (o) { return new Dt(this.ms + (o.hours || 0) * 3600000 + (o.minutes || 0) * 60000); };
Dt.prototype.startOf = function () { return new Dt(this.ms - (this.ms % 3600000)); };
Dt.prototype.toISO = function () { return F.isoLima(this.ms); };
Dt.prototype.valueOf = function () { return this.ms; };
const DateTime = { now: function () { return new Dt(AHORA); }, fromISO: function (s) { const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(s); return new Dt(m ? F.msDesdeLima(m[1], m[2]) : null); } };

function correr(nombre, nodos, entrada) {
  const ctx = { DateTime: DateTime, $now: new Dt(AHORA), Buffer: Buffer, JSON: JSON,
    $: function (n) { return { first: function () { return { json: nodos[n] }; }, isExecuted: nodos[n] !== undefined }; },
    $input: { first: function () { return { json: entrada }; }, all: function () { return [{ json: entrada }]; } } };
  const r = vm.runInNewContext('(function(){' + codigo[nombre] + '\n})()', ctx);
  return JSON.parse(JSON.stringify(r[0].json));
}
const limpio = function (o) { return JSON.parse(JSON.stringify(o)); };
const cfg = { permitirSinCuenta: false, limiteDiario: 300 };
let n = 0;
// Campos nuevos de v15 (consejos solo cuando es importante) que n8n no tenia
const sinNuevos = function (o) { o = limpio(o); if (o && typeof o === 'object') { delete o.soloImportante; delete o.motivoImportante; delete o.respuestaIngles; delete o.respuestaIdioma; delete o.manual; } return o; };
function igual(a, b, msg) { assert.deepStrictEqual(sinNuevos(a), sinNuevos(b), msg); n++; }

const IA = { proveedor: 'groq', clave: 'k', modelo: '' };
const perfiles = [{}, { escenario: 'Entrevista', objetivo: 'Pasar a la segunda ronda', contexto: 'Soy dev', enfoque: 'cierre', estilo: 'directo' }];
const sesionPrevia = { email: 'a@b.com', estado: 'activa', transcripcion: ['CLIENTE: hola', 'YO: hola, cuéntame'], turnos_cliente: 1, cortos_seguidos: 2, analisis: 3,
  recordatorios: [{ accion: 'Llamar', responsable: 'YO', fecha: 'sin fecha' }], sugerencias: ['s1', 's2', 's3'] };
const textos = ['CLIENTE: me parece caro', 'YO: te envío la propuesta el viernes', 'CLIENTE: ok', 'sin etiqueta, del cliente con varias palabras',
  'YO: claro\nCLIENTE: sí\nCLIENTE: 我们觉得价格太高了，需要考虑一下', 'recordatorios', 'Resumen', 'siguiente paso', 'objeciones', 'cierra reunion', '   ', 'analiza'];
const filas = [{ email: 'a@b.com', uso_hoy: 2, sesion: sesionPrevia }, { email: 'a@b.com', uso_hoy: 0, sesion: null },
  { email: 'a@b.com', uso_hoy: 300, sesion: sesionPrevia }, { email: '', uso_hoy: 0, sesion: null },
  { email: 'otro@b.com', uso_hoy: 0, sesion: sesionPrevia }, { email: 'a@b.com', uso_hoy: 0, sesion: Object.assign({}, sesionPrevia, { estado: 'cerrada' }) }];
const clasificaciones = [
  {}, { choices: [{ message: { content: '{"idioma":"zh","traduccion":"Nos parece que el precio es muy alto","alerta":"riesgo","motivo":"puede ser temporal","hay_compromiso":false,"confianza":0.2}' } }] },
  { choices: [{ message: { content: 'ok {"idioma":"es","traduccion":null,"alerta":"precio","hay_compromiso":true,"accion":"Enviar propuesta","responsable":"YO","fecha":"2026-11-20","hora":"15:00","confianza":0.9}' } }] },
  { choices: [{ message: { content: '{"idioma":"en","traduccion":"Lo vemos","alerta":"cierre","hay_compromiso":true,"accion":"Reunirse","responsable":"AMBOS","fecha":"2026-11-17","hora":null,"confianza":0.95}' } }] },
  { choices: [{ message: { content: '{"idioma":"es","alerta":"ninguna","hay_compromiso":true,"accion":"Llamar","responsable":"CLIENTE","fecha":null,"confianza":0.8}' } }] },
  { choices: [{ message: { content: '{"idioma":"es","alerta":"competencia","hay_compromiso":true,"accion":"Revisar","responsable":"YO","fecha":"2026-11-25","confianza":0.4}' } }] },
  { error: { message: 'Rate limit reached' }, status: 429 }
];
const respuestasIA = [{ choices: [{ message: { content: '  DI AHORA: hola  ' } }] }, { error: { message: 'Invalid API Key' }, status: 401 },
  { error: { message: 'quota exhausted' } }, { error: { message: 'model xyz not found' } }, {}];

perfiles.forEach(function (perfil) {
  textos.forEach(function (texto) {
    filas.forEach(function (fila) {
      [IA, { proveedor: 'gemini', clave: '' }].forEach(function (ia) {
        const entrada = { sessionId: 'S', chatInput: texto, metadata: { ia: ia, perfil: perfil } };
        const orig = correr('Registrar turno', { 'Mensaje de la reunion': limpio(entrada) }, limpio(fila));
        const nuevo = C.registrar(limpio(entrada), limpio(fila), cfg);
        delete nuevo.chatInput; delete nuevo.turnosNuevos; delete orig.guardarEnCalendar;
        igual(nuevo, orig, 'registrar: ' + texto);
        const base = Object.assign({}, nuevo, { chatInput: entrada.chatInput });
        if (orig.clasificar) {
          const pc = correr('Preparar clasificacion', { 'Mensaje de la reunion': entrada }, orig);
          const pn = C.prepararClasificacion(base, ia, AHORA);
          igual({ ia_url: pn.url, ia_clave: pn.clave, ia_body: pn.body }, { ia_url: pc.ia_url, ia_clave: pc.ia_clave, ia_body: pc.ia_body }, 'clasificacion');
          clasificaciones.forEach(function (res) {
            // Cambio intencional (v9): no se traducen turnos de una palabra ni "traducciones" iguales al original
            const sm = String(base.textoCompromiso || '').replace(/\[[^\]]*\]/g, ' ').replace(/^[A-ZÁÉÍÓÚÑ ]{2,20}:/gm, ' ');
            let cj = {}; try { const mm = String((res.choices && res.choices[0].message.content) || res.text || res.output || '').match(/\{[\s\S]*\}/); cj = mm ? JSON.parse(mm[0]) : {}; } catch (e) {}
            const nz = function (x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); };
            if (cj.idioma && String(cj.idioma).slice(0, 2) !== 'es' && (C.contarPalabras(sm) <= 1 || C.pareceEspanol(sm) || (cj.traduccion && nz(cj.traduccion) === nz(sm)))) { omitidos = (typeof omitidos === 'number' ? omitidos : 0) + 1; return; }
            // Cambio intencional (v43): con «Todos hablan español» solo se traduce lo que claramente no es español
            if (cj.idioma && String(cj.idioma).slice(0, 2) !== 'es' && C.procesarTurno(limpio(base), limpio(res), AHORA).idioma === 'es') { omitidos = (typeof omitidos === 'number' ? omitidos : 0) + 1; return; }
            const po = correr('Procesar turno', { 'Registrar turno': Object.assign(limpio(orig), { guardarEnCalendar: false }) }, limpio(res));
            const pnn = C.procesarTurno(limpio(base), limpio(res), AHORA);
            ['guardarEnCalendar', 'recDescripcion'].forEach(function (k) { delete po[k]; });
            delete pnn.chatInput; delete pnn.turnosNuevos;
            igual(pnn, po, 'procesar');
            if (po.listo) {
              const co = correr('Preparar copiloto', { 'Mensaje de la reunion': entrada }, po);
              const cn = C.prepararCopiloto(pnn, ia);
              igual({ u: cn.url, b: cn.body }, { u: co.ia_url, b: co.ia_body }, 'copiloto en vivo');
            }
          });
        } else if (orig.listo) {
          const co = correr('Preparar copiloto', { 'Mensaje de la reunion': entrada }, orig);
          const cn = C.prepararCopiloto(nuevo, ia);
          igual({ u: cn.url, b: cn.body }, { u: co.ia_url, b: co.ia_body }, 'copiloto comando ' + texto);
        }
      });
    });
  });
});
respuestasIA.forEach(function (r) { igual(C.leerRespuesta(r), correr('Leer respuesta', {}, r).output, 'leer respuesta'); });
const dR = { traduccion: 'hola', nombreIdioma: 'ingles', recInicio: 'A', recFin: 'B', recAccion: 'X', recResponsable: 'YO' };
igual(C.responder(dR, 'sug'), correr('Responder', { 'Hay que analizar': dR, 'Leer respuesta': { output: 'sug' } }, {}).output, 'responder');
const dF = { email: 'a@b.com', sessionId: 'S', numeroAnalisis: 4, modo: 'resumen', chatInput: 'Resumen' };
igual(C.filaSheets(dF, 'texto', AHORA), correr('Preparar fila', { 'Recuperar datos': dF, 'Mensaje de la reunion': { chatInput: 'Resumen' } }, { output: 'texto' }).fila, 'fila sheets');
console.log('Equivalencia con n8n v10.4: ' + n + ' comparaciones idénticas');
