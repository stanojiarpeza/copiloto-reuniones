'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Evaluación UX (19 dic): la tarifa de 3,000 soles de la 1.ª reunión salió como dicha en la presencial.
// Ahora cada dato dice de dónde viene, no hay etiquetas internas, no se guardan reuniones de menos de 1 minuto,
// se puede corregir el análisis y borrar la cuenta borra también las reuniones.
process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.CLAVE_CIFRADO = 'k';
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
const ANALISIS_VIEJO = { titulo: 'Cotización de internet para oficina', resumen: 'Carlos busca internet para 20 personas con presupuesto de 5000 soles.', participantes: [{ nombre: 'Carlos Ruiz', rol: 'decisor', aporte: 'explicó necesidades y presupuesto' }],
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

// La IA se equivoca como en la evaluación: pone la tarifa de la reunión anterior como si fuera de hoy
let ANALISIS = { titulo: 'Reunión presencial con el cliente', resumen: 'YO presentó la propuesta (propuesta de YO) y el cliente pidió plazos.',
  cifras_y_datos: ['Tarifa desde 3,000 soles', { dato: 'Plazo de 15 días', quien: 'Ana', hora: '09:05:10' }, 'Descuento del 35%'],
  acuerdos: [{ accion: 'Enviar cotización con la tarifa de 3,000 soles', responsable: 'YO', fecha: 'sin fecha' }, { accion: 'Agendar visita técnica', responsable: 'CLIENTE', fecha: 'viernes' }],
  puntos_importantes: ['El cliente quiere pagar en dos partes', 'Precio base 3000 soles'], recomendaciones: ['Llevar un caso de éxito'], proximos_pasos: ['Visita técnica'] };
const C = require('../copiloto-servidor/src/copiloto');
(async function () {
  const E = require('../copiloto-servidor/src/empresa'); E.conectarBd(db.sumarGastoEmpresa); await db.prepararEmpresa();
  await db.prepararReuniones();
  await new Promise((r) => S.servidor.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + S.servidor.address().port;
  const post = async (ruta, b) => (await realFetch(base + '/webhook/' + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })).json();

  // 1.ª reunión (Meet): ahí sí se dijo la tarifa
  ANALISIS = Object.assign({}, ANALISIS_VIEJO, { titulo: 'Primera reunión de venta', cifras_y_datos: ['Tarifa desde 3,000 soles (Stanoji)'] });
  const tx1 = '[08:00:00] YO: Nuestra tarifa es desde 3,000 soles al mes\n[08:03:00] CLIENTE: [Ana] Lo consulto con mi socio';
  let r = await post('copiloto-analisis', { sessionId: 'u1', appToken: tok, ia: {}, transcripcion: tx1, miNombre: 'Stanoji', perfil: { escenario: 'Venta' } });
  const id1 = r.reunionId;
  t('la 1.ª reunión se guarda', r.ok && id1, JSON.stringify(r).slice(0, 200));
  t('en la 1.ª reunión la tarifa sale como «Esta reunión»', /\[Esta reunión\] Tarifa desde 3,000 soles/.test(r.texto), r.texto);

  // 2.ª reunión (presencial), relacionada con la 1.ª: NUNCA se dijo la tarifa
  ANALISIS = JSON.parse(JSON.stringify(Object.assign({}, ANALISIS_VIEJO, { titulo: 'Reunión presencial con el cliente', resumen: 'YO presentó la propuesta (propuesta de YO) y el cliente pidió plazos.',
    cifras_y_datos: ['Tarifa desde 3,000 soles', { dato: 'Plazo de 15 días', quien: 'Ana', hora: '09:05:10' }, 'Descuento del 35%'],
    acuerdos: [{ accion: 'Enviar cotización con la tarifa de 3,000 soles', responsable: 'YO', fecha: 'sin fecha' }, { accion: 'Agendar visita técnica', responsable: 'CLIENTE', fecha: 'viernes' }],
    puntos_importantes: ['El cliente quiere pagar en dos partes', 'Precio base 3000 soles'], recomendaciones: ['Llevar un caso de éxito'], proximos_pasos: ['Visita técnica'] })));
  const tx2 = '[09:00:00] YO: Gracias por recibirnos\n[09:05:10] CLIENTE: [Ana] Necesitamos todo en quince días\n[09:07:00] CLIENTE: [Ana] Y pagar en dos partes; agendemos una visita técnica el viernes';
  iaPedido = null;
  r = await post('copiloto-analisis', { sessionId: 'u2', appToken: tok, ia: {}, transcripcion: tx2, miNombre: 'Stanoji', perfil: { escenario: 'Venta', relacion: { ids: [id1] } } });
  t('la 2.ª reunión se analiza', r.ok && r.reunionId, JSON.stringify(r).slice(0, 200));
  const pedido = JSON.stringify(iaPedido && iaPedido.messages);
  t('a la IA le llegan los antecedentes separados y marcados', /ANTECEDENTES: REUNIONES ANTERIORES \(NO son de esta reunion/.test(pedido) && /FIN DE LOS ANTECEDENTES/.test(pedido));
  t('a la IA se le prohíbe pasar antecedentes como si fueran de hoy', /REGLAS DE ORIGEN/.test(JSON.stringify(iaPedido && iaPedido.system)));
  const tx = r.texto;
  t('CASO DE LA EVALUACIÓN: la tarifa de 3,000 ya NO sale como dicha en la presencial', !/\[Esta reunión[^\]]*\] Tarifa desde 3,000/.test(tx), tx);
  t('la tarifa sale como antecedente de la reunión anterior', /Antecedentes de reuniones anteriores[\s\S]*\[Antecedente\] Tarifa desde 3,000 soles/.test(tx), tx);
  t('el acuerdo con la tarifa vieja pasa a antecedente', /\[Antecedente\] Acuerdo anterior: Enviar cotización/.test(tx) && !/\[Esta reunión\] Enviar cotización/.test(tx), tx);
  t('un punto con la cifra vieja queda marcado como antecedente', /Antecedente \(reunión anterior\): Precio base 3000/.test(tx), tx);
  t('lo dicho hoy sale con su hora', /\[Esta reunión · 09:05\] Plazo de 15 días — Ana/.test(tx), tx);
  t('una cifra que nadie dijo queda «No confirmado»', /\[No confirmado\] Descuento del 35%/.test(tx), tx);
  t('sin etiquetas internas (YO, CLIENTE, «propuesta de YO»)', !/\bYO\b|\bCLIENTE\b|propuesta de/.test(tx) && /Stanoji presentó la propuesta y el cliente/.test(tx), tx);

  // Lo guardado en «Mis reuniones» y el Word: los mismos orígenes
  const v = await post('copiloto-reuniones', { appToken: tok, accion: 'ver', id: r.reunionId });
  const a2 = v.reunion.analisis;
  t('guardado: cada cifra y acuerdo tiene origen', a2.verificado === 1 && a2.cifras_y_datos.every((x) => x.origen) && a2.acuerdos.every((x) => x.origen), JSON.stringify(a2.cifras_y_datos));
  t('guardado: la tarifa está en antecedentes', a2.antecedentes.some((x) => /3,000/.test(x.dato) && x.origen === 'antecedente'));
  t('las recomendaciones van como sugerencia de COLLIX', a2.recomendaciones.every((x) => x.origen === 'ia'));
  t('«cinco mil» dicho con letras cuenta como 5000', C.numerosDe('nos cobran cinco mil soles').has('5000'));

  // Corregir el análisis antes de compartirlo
  r = await post('copiloto-reuniones', { appToken: tok, accion: 'editar_analisis', id: v.reunion.id, analisis: Object.assign({}, a2, { resumen: 'Resumen corregido por mí.', titulo: 'Visita a ACME', cifras_y_datos: ['[Esta reunión · 09:05] Plazo de 15 días — Ana'] }) });
  const v2 = await post('copiloto-reuniones', { appToken: tok, accion: 'ver', id: v.reunion.id });
  t('se puede corregir el resumen y queda guardado', r.ok && v2.reunion.analisis.resumen === 'Resumen corregido por mí.' && v2.reunion.titulo === 'Visita a ACME' && v2.reunion.analisis.editado === 1, JSON.stringify(r).slice(0, 200));
  r = await post('copiloto-reuniones', { appToken: tok, accion: 'editar_analisis', id: v.reunion.id, analisis: 'texto' });
  t('un análisis corregido inválido se rechaza', !r.ok);

  // Reuniones viejas con etiquetas internas: al abrirlas ya no se ven
  sql("update reuniones set analisis = jsonb_set(analisis, '{resumen}', '\"YO habló con CLIENTE (propuesta de YO)\"') where id = '" + id1 + "'");
  const v3 = await post('copiloto-reuniones', { appToken: tok, accion: 'ver', id: id1 });
  t('reunión vieja: al abrirla no se ven etiquetas internas', !/\bYO\b|\bCLIENTE\b|propuesta de/.test(v3.reunion.analisis.resumen), v3.reunion.analisis.resumen);

  // Reunión de menos de 1 minuto: se analiza pero no se guarda
  r = await post('copiloto-analisis', { sessionId: 'u3', appToken: tok, ia: {}, transcripcion: '[10:00:00] YO: Hola\n[10:00:30] CLIENTE: [Ana] Hola, te llamo luego', miNombre: 'Stanoji', perfil: {} });
  t('menos de 1 minuto: se analiza pero no se guarda en Mis reuniones', r.ok && !r.reunionId && /menos de 1 minuto/.test(r.noGuardada), JSON.stringify(r).slice(0, 200));
  sql("insert into reuniones (email, session_id, origen, titulo, duracion) values ('jefe@gmail.com', 'vacia', 'en_vivo', 'Reunión', 'menos de 1 min')");
  const lista = await post('copiloto-reuniones', { appToken: tok, accion: 'listar' });
  t('las reuniones vacías que ya existían no aparecen en la lista', lista.ok && !lista.reuniones.some((x) => x.duracion === 'menos de 1 min') && lista.reuniones.length === 2, JSON.stringify(lista.reuniones.map((x) => x.titulo)));
  r = await post('copiloto-analisis', { sessionId: 'u4', appToken: tok, ia: {}, transcripcion: '[videos] CLIENTE: [Ana] hola', origen: 'importada', miNombre: 'Stanoji', perfil: {} });
  t('las importadas sin horas sí se guardan', r.ok && r.reunionId, JSON.stringify(r).slice(0, 200));

  // Borrar la cuenta borra también sus reuniones y conversaciones (como promete el aviso)
  sql("insert into sesiones (session_id, email, transcripcion, estado) values ('s-del', 'jefe@gmail.com', '[]'::jsonb, 'x') on conflict do nothing");
  const antes = Number(sql("select count(*) from reuniones where email='jefe@gmail.com'"));
  r = await post('copiloto-desconectar', { appToken: tok, borrarTodo: true });
  t('antes de borrar había reuniones', antes >= 3, antes);
  t('borrar la cuenta borra todas sus reuniones', Number(sql("select count(*) from reuniones where email='jefe@gmail.com'")) === 0);
  t('borrar la cuenta borra sus conversaciones en curso', Number(sql("select count(*) from sesiones where email='jefe@gmail.com'")) === 0);
  t('borrar la cuenta borra el usuario', Number(sql("select count(*) from usuarios where email='jefe@gmail.com'")) === 0);

  S.servidor.close();
  console.log('prueba_origen_datos: ' + ok + ' bien, ' + mal + ' mal'); process.exit(mal ? 1 : 0);
})().catch((e) => { console.log('ERROR', e); process.exit(1); });
