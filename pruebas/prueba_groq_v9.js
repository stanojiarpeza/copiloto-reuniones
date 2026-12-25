'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// v9: búsqueda con Groq más liviana y sin aviso cuando el modelo decide no buscar
const X = require('../copiloto-servidor/src/externos');
const C = require('../copiloto-servidor/src/copiloto');
let ok = 0, mal = 0; const t = (n, c) => { if (c) ok++; else { mal++; console.log('FALLA:', n); } };
const enviados = [];
let modo = 'notool';
globalThis.fetch = async function (url, op) {
  const b = JSON.parse(op.body); enviados.push({ url: String(url), b });
  const R = (o, s) => new Response(JSON.stringify(o), { status: s || 200 });
  if (b.tools) {
    if (modo === 'notool') return R({ error: { message: 'Tool choice is required, but model did not call a tool', type: 'invalid_request_error' } }, 400);
    return R({ choices: [{ message: { content: 'El dólar está a S/ 3.40 【1†L1-L2】', executed_tools: [{ search_results: { results: [{ title: 'BCRP', url: 'https://www.bcrp.gob.pe/x' }] } }] } }] });
  }
  if (modo === 'grande') return R({ error: { message: 'Request too large for model openai/gpt-oss-20b on tokens per minute (TPM): Limit 8000, Requested 12000', code: 'rate_limit_exceeded' } }, 413);
  return R({ choices: [{ message: { content: 'Un grafiti es arte urbano.' } }] });
};
(async function () {
  const larga = Array.from({ length: 3000 }, (_, i) => 'YO: frase número ' + i + ' de la reunión').join('\n');
  const msgs = C.mensajesPregunta({ transcripcion: larga, pregunta: 'busca que es un grafiti?', historial: [{ rol: 'ia', texto: 'x'.repeat(5000) }, { rol: 'yo', texto: 'hola' }] });
  const ia = { proveedor: 'groq', clave: 'gsk_x' };
  // 1) Groq no llama a la herramienta -> responde sin aviso naranja
  let r = await X.preguntarIA(ia, C.SISTEMA_PREGUNTAS, msgs, true);
  t('responde', r.texto === 'Un grafiti es arte urbano.'); t('sin aviso', !r.aviso); t('no dice que buscó', r.busco === false);
  // 2) Lo enviado a Groq está recortado (búsqueda y respuesta)
  const tam = enviados.map((e) => JSON.stringify(e.b.messages).length);
  t('búsqueda recortada (<20k car.)', tam[0] < 20000); t('respuesta recortada (<20k car.)', tam[1] < 20000);
  t('conserva lo más reciente', JSON.stringify(enviados[1].b.messages).includes('frase número 2999'));
  t('omite lo antiguo', !JSON.stringify(enviados[1].b.messages).includes('frase número 5 de'));
  t('avisa que se omitió', JSON.stringify(enviados[1].b.messages).includes('inicio de la reunión omitido'));
  // 3) Gemini no se recorta
  enviados.length = 0; modo = 'ok';
  await X.preguntarIA({ proveedor: 'gemini', clave: 'AIza' }, C.SISTEMA_PREGUNTAS, msgs, false);
  t('gemini completo', JSON.stringify(enviados[0].b.messages).length > 30000);
  // 4) Búsqueda real con Groq sigue funcionando
  enviados.length = 0;
  r = await X.preguntarIA(ia, C.SISTEMA_PREGUNTAS, msgs, true);
  t('busca', r.busco === true && /3.40/.test(r.texto) && !/【/.test(r.texto) && r.fuentes.length === 1);
  // 5) Petición demasiado grande -> mensaje claro
  modo = 'grande';
  r = await X.preguntarIA(ia, C.SISTEMA_PREGUNTAS, msgs, false);
  t('mensaje muy larga', /muy larga/.test(r.error || ''));
  console.log('prueba_groq_v9:', ok, 'bien,', mal, 'mal');
  process.exit(mal ? 1 : 0);
})();
