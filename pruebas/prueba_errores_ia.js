'use strict';
// Error de la reunión del 25 dic: COLLIX decía «la clave no es válida» aunque la clave funcionaba.
// Ahora el motivo sale del código HTTP y del tipo de error del proveedor, se reintenta si la IA está saturada y queda en el registro.
process.env.CONSEJO_PAUSA = '0';
const X = require('../copiloto-servidor/src/externos');
const C = require('../copiloto-servidor/src/copiloto');
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA', n, x === undefined ? '' : x); } };
const m = X.motivoError;
t('sin saldo', /sin saldo/.test(m({ status: 400, error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } })));
t('clave inválida (401)', m({ status: 401, error: { type: 'authentication_error', message: 'invalid x-api-key' } }) === 'la clave no es válida');
t('sin permiso (403)', /no tiene permiso/.test(m({ status: 403, error: { type: 'permission_error', message: 'no access to model' } })));
t('IA saturada (529)', /saturada/.test(m({ status: 529, error: { type: 'overloaded_error', message: 'Overloaded' } })));
t('un «401» suelto dentro del mensaje ya NO se toma como clave inválida', !/clave/.test(m({ status: 429, error: { type: 'rate_limit_error', message: 'Number of request tokens has exceeded your per-minute rate limit (req_0114017)' } })));
t('un 500 con «permission» en el texto no es «clave no válida»', !/clave no es válida/.test(m({ status: 500, error: { message: 'internal error checking permissions' } })));
t('tiempo de espera', /tardó/.test(m({ message: 'la IA tardó demasiado en responder' })));
t('modo empresa: el mensaje no culpa a «tu clave»', /La IA de COLLIX no respondió: la IA está saturada/.test(C.leerRespuesta({ status: 529, error: { type: 'overloaded_error' } }, true)) && !/tu clave/.test(C.leerRespuesta({ status: 529, error: { type: 'overloaded_error' } }, true)));
t('clave propia: sí indica revisar la clave', /Revisa tu proveedor y tu clave/.test(C.leerRespuesta({ status: 401, error: { type: 'authentication_error' } }, false)));
(async () => {
  // Reintento cuando la IA está saturada
  let llamadas = 0; const real = global.fetch; const logs = []; const rl = console.log; console.log = (x) => { logs.push(String(x)); };
  global.fetch = async () => { llamadas++; return llamadas === 1 ? new Response(JSON.stringify({ error: { type: 'overloaded_error', message: 'Overloaded' } }), { status: 529 }) : new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200 }); };
  let j = await X.llamarIA({ url: 'https://api.groq.com/x', clave: 'k', body: { model: 'm' } }, 5000);
  t('IA saturada: reintenta una vez y responde', llamadas === 2 && j.choices && j.choices[0].message.content === 'ok', llamadas);
  llamadas = 0;
  global.fetch = async () => { llamadas++; return new Response(JSON.stringify({ error: { type: 'authentication_error', message: 'bad key' } }), { status: 401 }); };
  j = await X.llamarIA({ url: 'https://api.groq.com/x', clave: 'k', body: { model: 'm' } }, 5000);
  console.log = rl; global.fetch = real;
  t('clave inválida: no reintenta', llamadas === 1);
  t('el error queda en el registro del servidor (sin la clave)', logs.some((x) => /\[ia\] error .* 401 .* la clave no es válida/.test(x)) && !logs.some((x) => /\bk\b.*bad key/.test(x) && /clave: k/.test(x)), logs);
  console.log('prueba_errores_ia: ' + ok + ' bien, ' + mal + ' mal'); process.exit(mal ? 1 : 0);
})();
