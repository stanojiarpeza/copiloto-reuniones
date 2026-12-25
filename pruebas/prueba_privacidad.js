'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Evaluación UX, entrega 3 (privacidad): aviso a los participantes antes de escuchar, un solo indicador de escucha,
// tablas cerradas al exterior, plan y conservación (pago / gratis 90 días), solo IA interna en el piloto, política y términos.
process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.MIN_SEGUNDOS_REUNION = '0'; process.env.EMPRESA_PROVEEDOR = 'claude'; process.env.EMPRESA_CLAVE = 'sk-ant-x'; process.env.EMPRESA_CORREOS = '*'; process.env.EMPRESA_SOLO = 'si'; process.env.CLAVE_CIFRADO = 'k';
process.env.PUBLIC_DIR = '/home/claude/nodejs/copiloto-servidor/public'; process.env.RATE_LIMIT_PER_MIN = '5000';
const { execFileSync } = require('child_process');
const sqlq = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5433', '-U', 'postgres', '-At', '-c', q], { encoding: 'utf8' }).trim();
sqlq('truncate usuarios cascade'); try { sqlq('truncate reuniones'); } catch (e) {}
sqlq("insert into usuarios(email, refresh_token_cifrado, hoja_id) values ('jefe@gmail.com', pgp_sym_encrypt('RT','k'), 'H'); insert into dispositivos(token_hash,email) values (digest('" + 'z'.repeat(48) + "','sha256'),'jefe@gmail.com')");
const ANALISIS = { titulo: 'Prueba', resumen: 'Resumen de prueba.', participantes: [], temas: ['t'], puntos_importantes: [], cifras_y_datos: [], acuerdos: [], objeciones: [], riesgos: [], proximos_pasos: [], tono: 'neutral', resultado: 'ok', recomendaciones: [] };
const realFetch = globalThis.fetch; let pedidos = []; const analisisTx = [];
globalThis.fetch = async function (url, op) {
  url = String(url);
  if (url.startsWith('http://127.0.0.1')) return realFetch(url, op);
  const R = (o) => new Response(JSON.stringify(o), { status: 200 });
  if (/oauth2|sheets/.test(url)) return R({ access_token: 'AT', expires_in: 3599, spreadsheetId: 'H', sheets: [] });
  const b = JSON.parse(op.body); const todo = JSON.stringify(b.messages); pedidos.push(todo);
  if (/analista de reuniones/.test(todo)) { analisisTx.push(todo); return R({ choices: [{ message: { content: JSON.stringify(ANALISIS) } }] }); }
  if (/Responde SOLO con un JSON/.test(todo)) return R({ choices: [{ message: { content: '{"idioma":"es","alerta":"ninguna","importante":true,"por_que":"presupuesto","traduccion":null}' } }] });
  return R({ choices: [{ message: { content: 'DI AHORA: Pregunta qué incluye ese presupuesto.' } }] });
};
const pgfalso = require('./pgfalso'); const db = require('../copiloto-servidor/src/db'); db.usar(new pgfalso.Pool());
const S = require('../copiloto-servidor/src/server');
const { chromium } = require('playwright');
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA', n, x === undefined ? '' : String(x).slice(0, 500)); } };
const consejosPedidos = () => pedidos.filter((x) => /copiloto silencioso/.test(x));


(async () => {
  const E = require('../copiloto-servidor/src/empresa'); E.conectarBd(db.sumarGastoEmpresa); await db.prepararEmpresa();
  await db.prepararReuniones(); await db.prepararPrivacidad();
  await new Promise((r) => S.servidor.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + S.servidor.address().port;
  const post = async (ruta, b) => (await realFetch(base + '/webhook/' + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })).json();
  const tok = 'z'.repeat(48);

  // ---------- Base de datos ----------
  const rls = sqlq("select string_agg(relname || '=' || relrowsecurity, ',' order by relname) from pg_class where relname in ('usuarios','sesiones','dispositivos','uso_diario','reuniones','uso_empresa') and relkind = 'r'");
  t('todas las tablas cerradas al exterior (RLS activado)', !/=f/.test(rls) && (rls.match(/=t/g) || []).length === 6, rls);
  t('cada cuenta tiene plan (por defecto gratuito)', sqlq("select plan from usuarios where email='jefe@gmail.com'") === 'gratis');
  let est = await post('copiloto-estado', { appToken: tok });
  t('la app sabe el plan y los días que se guardan', est.plan && est.plan.plan === 'gratis' && est.plan.dias === 90, JSON.stringify(est.plan));
  t('piloto: la IA es solo la interna', est.empresa && est.empresa.activo && est.empresa.solo === true, JSON.stringify(est.empresa));

  // Conservación: gratis 90 días; pago mientras dure; sesiones viejas a los 2 días
  sqlq("insert into usuarios(email, plan) values ('pago@acme.pe', 'pago'), ('vencido@acme.pe', 'pago') on conflict do nothing; update usuarios set plan_vence = now() - interval '1 day' where email = 'vencido@acme.pe'");
  for (const [e, d, sid] of [['jefe@gmail.com', 100, 'g-vieja'], ['jefe@gmail.com', 10, 'g-nueva'], ['pago@acme.pe', 400, 'p-vieja'], ['vencido@acme.pe', 120, 'v-vieja']])
    sqlq(`insert into reuniones (email, session_id, titulo, creada, duracion) values ('${e}', '${sid}', '${sid}', now() - interval '${d} days', '30 min')`);
  sqlq("insert into sesiones (session_id, email, actualizado) values ('ses-vieja', 'jefe@gmail.com', now() - interval '3 days'), ('ses-hoy', 'jefe@gmail.com', now())");
  const n = await db.limpiarDatosViejos();
  const quedan = sqlq("select string_agg(session_id, ',' order by session_id) from reuniones");
  t('plan gratuito: se borra la reunión de más de 90 días', !/g-vieja/.test(quedan) && /g-nueva/.test(quedan), quedan);
  t('plan de pago vigente: se guarda aunque tenga 400 días', /p-vieja/.test(quedan), quedan);
  t('suscripción vencida: vuelve a la regla de 90 días', !/v-vieja/.test(quedan), quedan);
  t('conversaciones sin movimiento en 2 días se borran', sqlq("select string_agg(session_id, ',') from sesiones") === 'ses-hoy' && n.sesiones === 1, JSON.stringify(n));
  sqlq("update usuarios set plan='pago', plan_vence = now() + interval '30 days' where email='jefe@gmail.com'");
  est = await post('copiloto-estado', { appToken: tok });
  t('plan de pago: la app muestra hasta cuándo', est.plan.plan === 'pago' && /^\d{4}-\d\d-\d\d$/.test(est.plan.vence), JSON.stringify(est.plan));
  sqlq("update usuarios set plan='gratis', plan_vence = null where email='jefe@gmail.com'");

  // Un usuario no puede ver las reuniones de otro
  const idOtro = sqlq("select id from reuniones where email='pago@acme.pe' limit 1");
  let r = await post('copiloto-reuniones', { appToken: tok, accion: 'ver', id: idOtro });
  t('no se puede abrir la reunión de otra persona', !r.ok, JSON.stringify(r).slice(0, 200));
  r = await post('copiloto-reuniones', { appToken: tok, accion: 'listar' });
  t('la lista solo trae las propias', r.ok && r.reuniones.every((x) => x.titulo !== 'p-vieja'), JSON.stringify(r.reuniones && r.reuniones.map((x) => x.titulo)));
  r = await post('copiloto-reuniones', { appToken: tok, accion: 'borrar', id: idOtro });
  t('no se puede borrar la reunión de otra persona', Number(sqlq("select count(*) from reuniones where id='" + idOtro + "'")) === 1);

  // Piloto: una clave propia no se usa; va siempre la IA interna
  const el = E.elegirIA(E.leerConfig(process.env), 'jefe@gmail.com', { usar: 'propia', proveedor: 'groq', clave: 'gsk_x' });
  t('piloto: aunque mande su clave, se usa la IA interna', el.empresa === true && el.ia.proveedor === 'claude', JSON.stringify({ e: el.empresa, p: el.ia && el.ia.proveedor }));

  // Política y términos publicados
  const pol = await (await realFetch(base + '/privacidad.html')).text();
  const ter = await (await realFetch(base + '/terminos.html')).text();
  t('política de privacidad publicada (borrador) con lo obligatorio', /Borrador pendiente de revisión legal/.test(pol) && /no graba ni guarda el audio/.test(pol) && /drive\.file/.test(pol) && /uso limitado/.test(pol) && /90 días/.test(pol) && /Extensión de COLLIX/.test(pol));
  t('términos de uso publicados', /Términos de uso de COLLIX/.test(ter) && /Avisar a las demás personas/.test(ter));

  // ---------- En la app ----------
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1200, height: 900 } });
  async function abrir(extra) {
    const pg = await ctx.newPage();
    pg.__errores = []; pg.on('pageerror', (e) => pg.__errores.push(e.message));
    await pg.route(/^https:\/\/copiloto-app\.duckdns\.org\//, async (route) => { const rr = await route.fetch({ url: route.request().url().replace('https://copiloto-app.duckdns.org', base) }); route.fulfill({ response: rr }); });
    await pg.addInitScript((extra) => {
      window.__copiado = null;
      try { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (x) => { window.__copiado = x; } }, configurable: true }); } catch (e) {}
      window.CopilotoAndroid = { empezar: () => { window.__nativo = (window.__nativo || 0) + 1; }, detener: () => {}, consejo: () => {}, abrir: () => {}, version: () => '1.2' };
      const s = (k, v) => { if (localStorage.getItem('copiloto.' + k) === null) localStorage.setItem('copiloto.' + k, v); };
      s('fuente', 'mic'); s('guia.vista', '1'); s('cuenta.email', 'jefe@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', 'z'.repeat(48)); s('pf.escenario', 'Venta'); s('pf.objetivo', 'Cerrar');
      Object.keys(extra || {}).forEach((k) => localStorage.setItem('copiloto.' + k, extra[k]));
    }, extra || {});
    await pg.goto(base + '/'); await pg.waitForTimeout(1300);
    return pg;
  }
  const pg = await abrir();
  await pg.click('#btnEmpezar'); await pg.waitForTimeout(300);
  t('al tocar Empezar, primero pide avisar a los participantes', await pg.isVisible('#dlgAviso'), JSON.stringify(pg.__errores));
  t('todavía no escucha (no empezó el micrófono)', !(await pg.evaluate(() => window.__nativo)) && /Empezar/.test(await pg.textContent('#btnEmpezar')));
  await pg.click('#avisoCancelar'); await pg.waitForTimeout(200);
  t('Cancelar: no escucha', !(await pg.isVisible('#dlgAviso')) && !(await pg.evaluate(() => window.__nativo)) && (await pg.isHidden('#barraEscucha')));
  await pg.click('#btnEmpezar'); await pg.waitForTimeout(200);
  await pg.click('#avisoCopiar'); await pg.waitForTimeout(200);
  await pg.screenshot({ path: '/tmp/priv_dialogo.png' });
  t('«Copiar el aviso» copia un mensaje para el chat', /uso COLLIX/.test(await pg.evaluate(() => window.__copiado)) && /Copiado/.test(await pg.textContent('#avisoCopiado')));
  await pg.click('#avisoOk'); await pg.waitForTimeout(600);
  t('«Ya avisé · Empezar»: empieza a escuchar', (await pg.evaluate(() => window.__nativo)) >= 1 && /Escuchando/.test(await pg.textContent('#btnEmpezar')), JSON.stringify([await pg.evaluate(() => window.__nativo), await pg.textContent('#btnEmpezar'), await pg.isVisible('#dlgAviso')]));
  t('barra de escucha visible arriba con punto y tiempo', await pg.isVisible('#barraEscucha') && /COLLIX está escuchando/.test(await pg.textContent('#beTexto')));
  await pg.waitForTimeout(2200);
  await pg.screenshot({ path: '/tmp/priv_barra.png', clip: { x: 0, y: 0, width: 1200, height: 420 } });
  t('el tiempo avanza', /^00:0[1-9]$/.test(await pg.textContent('#beTiempo')), await pg.textContent('#beTiempo'));
  t('el análisis sabrá que se avisó', (await pg.evaluate(() => localStorage.getItem('copiloto.aviso.sesion'))) === (await pg.textContent('#sesion')).trim());

  // Otra ventana de COLLIX ve que esta escucha (mismo navegador)
  const pg2 = await ctx.newPage();
  await pg2.route(/^https:\/\/copiloto-app\.duckdns\.org\//, async (route) => { const rr = await route.fetch({ url: route.request().url().replace('https://copiloto-app.duckdns.org', base) }); route.fulfill({ response: rr }); });
  await pg2.goto(base + '/'); await pg2.waitForTimeout(2500);
  t('otra ventana: muestra «escuchando en otra ventana»', await pg2.isVisible('#barraEscucha') && /otra ventana/.test(await pg2.textContent('#beTexto')) && /otra ventana/.test(await pg2.textContent('#estado')), await pg2.textContent('#estado'));
  await pg2.click('#beDetenerOtra'); await pg.waitForTimeout(800);
  t('«Detener allá» detiene la escucha de la primera ventana', /Empezar/.test(await pg.textContent('#btnEmpezar')) && (await pg.isHidden('#barraEscucha')), await pg.textContent('#btnEmpezar'));
  await pg2.waitForTimeout(2200);
  t('y la otra ventana deja de mostrar la barra', await pg2.isHidden('#barraEscucha'));
  await pg2.close();

  // Un solo juego de botones: la barra es solo el indicador; el botón principal pausa y sigue
  await pg.click('#btnEmpezar'); await pg.waitForTimeout(400);
  t('volver a empezar en la misma reunión no vuelve a preguntar', !(await pg.isVisible('#dlgAviso')) && /Escuchando/.test(await pg.textContent('#btnEmpezar')));
  t('la barra no repite botones (solo indicador)', (await pg.$$('#barraEscucha button:not([hidden])')).length === 0);
  t('el botón principal dice «⏸ Pausar»', /⏸ Pausar/.test(await pg.textContent('#btnEmpezar')));
  // simular que ya se dijo algo, para que haya reunión que pausar
  await pg.evaluate(() => { window.__copilotoVoz({ tipo: 'inicio' }); window.__copilotoVoz({ tipo: 'final', texto: 'Hola, revisemos la propuesta del plan anual completo' }); window.__copilotoVoz({ tipo: 'fin' }); });
  await pg.waitForTimeout(3000);
  const ses1 = (await pg.textContent('#sesion')).trim();
  await pg.click('#btnEmpezar'); await pg.waitForTimeout(400);
  t('pausar NO termina la reunión: la barra queda «En pausa»', /Seguir con la reunión/.test(await pg.textContent('#btnEmpezar')) && await pg.isVisible('#barraEscucha') && /En pausa/.test(await pg.textContent('#beTexto')), await pg.textContent('#btnEmpezar'));
  t('un solo «Terminar y analizar» visible', (await pg.$$('button:visible:text-matches("Terminar", "i")')).length === 1, (await pg.$$('button:visible:text-matches("Terminar", "i")')).length);
  // Un toque por error en «Terminar y analizar» no cierra la reunión
  await pg.evaluate(() => localStorage.removeItem('copiloto.terminar.sinConfirmar'));
  await pg.click('#btnTerminar'); await pg.waitForTimeout(300);
  t('«Terminar» pide un segundo toque (no cierra la reunión con uno)', /Toca otra vez/.test(await pg.textContent('#btnTerminar')) && /Seguir con la reunión/.test(await pg.textContent('#btnEmpezar')) && (await pg.isHidden('#panelAnalisis')), await pg.textContent('#btnTerminar'));
  await pg.waitForTimeout(4300);
  t('si no se vuelve a tocar, vuelve a «Terminar y analizar»', /^🏁 Terminar y analizar$/.test((await pg.textContent('#btnTerminar')).trim()));
  t('pausar y terminar se ven distintos', /Seguir/.test(await pg.textContent('#btnEmpezar')));
  await pg.click('#btnEmpezar'); await pg.waitForTimeout(500);
  t('mientras escucha, el botón dice «⏸ Pausar»', /⏸ Pausar/.test(await pg.textContent('#btnEmpezar')) && await pg.evaluate(() => document.getElementById('btnEmpezar').classList.contains('pausable')));
  t('«Seguir» continúa la MISMA reunión', /Escuchando/.test(await pg.textContent('#btnEmpezar')) && (await pg.textContent('#sesion')).trim() === ses1);
  await pg.click('#btnEmpezar'); await pg.waitForTimeout(300);

  // Ajustes: plan, IA interna, tope explicado, enlaces
  await pg.click('#btnAjustesArriba'); await pg.waitForTimeout(500);
  t('Ajustes muestra el plan y cuánto se guardan las reuniones', /plan: gratuito.*90 días/i.test(await pg.textContent('#planTexto')), await pg.textContent('#planTexto'));
  t('piloto: no se ofrece usar clave propia', await pg.isHidden('#iaPropia') || !(await pg.isVisible('#iaPropia')));
  t('dice qué IA se usa y el tope explicado', /Usas la IA de COLLIX/.test(await pg.textContent('#iaEmpresa')) && /tope mensual.*día 1/.test(await pg.textContent('#iaEmpresaUso')), await pg.textContent('#iaEmpresa'));
  t('enlaces a privacidad y términos', (await pg.$$('a[href="privacidad.html"]')).length >= 2 && (await pg.$$('a[href="terminos.html"]')).length >= 2);

  // «No volver a preguntar»
  const pg3 = await abrir({ 'aviso.sesion': '' });
  await pg3.click('#btnNueva').catch(() => {}); await pg3.waitForTimeout(300);
  await pg3.click('#btnEmpezar'); await pg3.waitForTimeout(200);
  await pg3.check('#avisoRecordar'); await pg3.click('#avisoOk'); await pg3.waitForTimeout(400);
  await pg3.click('#btnEmpezar'); await pg3.waitForTimeout(200);
  await pg3.evaluate(() => document.getElementById('btnNueva').click()); await pg3.waitForTimeout(300);
  await pg3.click('#btnEmpezar'); await pg3.waitForTimeout(300);
  t('«no volver a preguntar»: en la reunión siguiente empieza directo', !(await pg3.isVisible('#dlgAviso')) && /Escuchando/.test(await pg3.textContent('#btnEmpezar')));
  t('sin errores de JavaScript', !pg.__errores.length && !pg3.__errores.length, pg.__errores.concat(pg3.__errores));
  await b.close();
  console.log('prueba_privacidad: ' + ok + ' bien, ' + mal + ' mal'); process.exit(mal ? 1 : 0);
})().catch((e) => { console.log('ERROR', e); process.exit(1); });
