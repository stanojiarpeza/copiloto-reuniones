'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Caso del jefe (17 dic): reunión a las 7, siguió escuchando, a las 8 otra reunión -> salían mezcladas.
// Pedidos del jefe (dic 2026): consejos en el idioma de la reunión, consejos automáticos on/off (apagado por defecto),
// botón «Copiar» la transcripción y reunión limpia después de «Terminar y analizar»
process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.CLAVE_CIFRADO = 'k';
process.env.PUBLIC_DIR = '/home/claude/nodejs/copiloto-servidor/public'; process.env.RATE_LIMIT_PER_MIN = '5000';
const { execFileSync } = require('child_process');
const sqlq = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5433', '-U', 'postgres', '-At', '-c', q], { encoding: 'utf8' }).trim();
sqlq('truncate usuarios cascade');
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
  await new Promise((r) => S.servidor.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + S.servidor.address().port;
  const b = await chromium.launch();
  async function abrir() {
    const pv = await b.newPage({ viewport: { width: 1200, height: 900 } });
    pv.__errores = []; pv.on('pageerror', (e) => pv.__errores.push(e.message));
    await pv.clock.install();
    await pv.route(/^https:\/\/copiloto-app\.duckdns\.org\//, async (route) => { const rr = await route.fetch({ url: route.request().url().replace('https://copiloto-app.duckdns.org', base) }); route.fulfill({ response: rr }); });
    await pv.addInitScript(() => {
      const s = (k, v) => localStorage.setItem('copiloto.' + k, v);
      s('guia.vista', '1'); s('aviso.recordar', '1'); s('terminar.sinConfirmar', '1'); s('cuenta.email', 'jefe@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', 'z'.repeat(48)); s('ia.proveedor', 'groq'); s('ia.clave', 'gsk_x'); s('pf.escenario', 'Venta'); s('pf.objetivo', 'Cerrar'); s('miNombre', 'Jefe');
    });
    await pv.goto(base + '/'); await pv.waitForTimeout(1200);
    return pv;
  }
  let n = 0;
  const sub = (pv, sala, quien, texto) => pv.evaluate((a) => window.postMessage(Object.assign({ fuente: 'copiloto-extension', type: 'caption', plataforma: 'meet', t: Date.now() }, a), location.origin),
    { sala: sala, blockId: 'b' + (++n), speaker: quien, text: texto, yo: quien === 'Jefe' });
  const lineasTurnos = (pv) => pv.evaluate(() => document.getElementById('turnos').innerText);

  // «pausa»: sin saber la sala (extensión vieja), 34 min sin hablar = otra reunión. «sala»: entra a otra llamada.
  for (const caso of ['pausa', 'sala']) {
    analisisTx.length = 0;
    const pv = await abrir();
    const salaA = caso === 'pausa' ? '' : 'meet:aaa-bbbb-ccc';
    await sub(pv, salaA, 'Stanoji', 'Hola');   // la extensión avisa que está
    await pv.waitForTimeout(400);
    await pv.click('#btnEmpezar'); await pv.waitForTimeout(400);
    await sub(pv, salaA, 'Stanoji', 'Primera reunión de prueba interna del copiloto con los subtítulos activados');
    await sub(pv, salaA, 'Jefe', 'Muy bien la prueba interna, revisemos el botón de ajustes del copiloto');
    await pv.waitForTimeout(5000);
    const sesA = await pv.textContent('#sesion');
    // NO toca «Terminar y analizar» ni «Detener»: se queda escuchando y entra a otra reunión
    if (caso === 'pausa') await pv.clock.runFor('34:00');
    else await pv.clock.fastForward('02:00');
    const salaB = caso === 'pausa' ? '' : 'meet:ddd-eeee-fff';
    await sub(pv, salaB, 'Luis Paredes', 'Buenos días, hablemos de la alianza comercial y de la comisión');
    await pv.waitForTimeout(5000);
    await sub(pv, salaB, 'Jefe', 'Claro José, preferimos una comisión antes que equity');
    await pv.waitForTimeout(5000);
    const sesB = await pv.textContent('#sesion');
    const txA = analisisTx[0] || '';
    t(caso + ': la reunión anterior se guardó sola (sin tocar nada)', analisisTx.length === 1 && /prueba interna/.test(txA), analisisTx.length);
    t(caso + ': lo guardado de la anterior NO trae la reunión nueva', !/alianza comercial|comisi/.test(txA), txA.slice(-400));
    t(caso + ': la reunión nueva tiene otra sesión', sesB !== sesA);
    const tb = await lineasTurnos(pv);
    t(caso + ': la pantalla de la reunión nueva ya no muestra la anterior', !/prueba interna/.test(tb) && /alianza|comisi/.test(tb), tb);
    t(caso + ': avisa que empezó otra reunión', /Empezó otra reunión|se guardó sola/.test(await pv.evaluate(() => document.body.innerText)));
    // y al final «Terminar y analizar» solo tiene la nueva
    await pv.click('#btnTerminar'); await pv.waitForTimeout(6000);
    const txB = analisisTx[1] || '';
    t(caso + ': «Terminar y analizar» de la nueva no mezcla la anterior', /alianza comercial/.test(txB) && !/prueba interna/.test(txB), txB.slice(-500));
    t(caso + ': sin errores de JavaScript', !pv.__errores.length, pv.__errores);
    await pv.close();
  }

  // Lo que NO debe cortar la reunión: recargar o una pausa corta en la misma llamada
  analisisTx.length = 0;
  const pv = await abrir();
  await sub(pv, 'meet:aaa-bbbb-ccc', 'Stanoji', 'Hola'); await pv.waitForTimeout(400);
  await pv.click('#btnEmpezar'); await pv.waitForTimeout(400);
  await sub(pv, 'meet:aaa-bbbb-ccc', 'Stanoji', 'Empezamos la reunión con el cliente sobre precios');
  await pv.waitForTimeout(4000);
  const s1 = await pv.textContent('#sesion');
  await pv.clock.fastForward('08:00');
  await sub(pv, 'meet:aaa-bbbb-ccc', 'Jefe', 'Seguimos con los precios después de la pausa');
  await pv.waitForTimeout(4000);
  t('pausa de 8 min en la misma llamada: sigue la misma reunión', (await pv.textContent('#sesion')) === s1 && analisisTx.length === 0);
  await pv.reload(); await pv.waitForTimeout(1500);
  await sub(pv, 'meet:aaa-bbbb-ccc', 'Jefe', 'Hola de nuevo'); await pv.waitForTimeout(300);
  await pv.click('#btnEmpezar'); await pv.waitForTimeout(400);
  await sub(pv, 'meet:aaa-bbbb-ccc', 'Jefe', 'Después de recargar seguimos en la misma llamada');
  await pv.waitForTimeout(4000);
  t('recargar en la misma llamada: sigue la misma reunión', (await pv.textContent('#sesion')) === s1 && analisisTx.length === 0);
  // v71: en la MISMA sala, un silencio largo (34 min: subtítulos apagados, una presentación...) NO parte la reunión,
  // y a los 2 minutos sin nada aparece «No me llega nada»
  {
    analisisTx.length = 0;
    const pv = await abrir();
    await sub(pv, 'meet:aaa-bbbb-ccc', 'Stanoji', 'Hola'); await pv.waitForTimeout(400);
    await pv.click('#btnEmpezar'); await pv.waitForTimeout(400);
    await sub(pv, 'meet:aaa-bbbb-ccc', 'Jefe', 'Empezamos la reunión del directorio con la visión y misión');
    await pv.waitForTimeout(4000);
    const s0 = await pv.textContent('#sesion');
    t('al hablar no hay aviso de silencio', await pv.$eval('#avisoSilencio', (x) => x.hidden));
    await pv.clock.runFor('02:40');
    const av = await pv.$eval('#avisoSilencio', (x) => x.hidden ? '' : x.textContent);
    t('2 min sin nada: «No me llega nada… revisa los subtítulos»', /no me llega nada/.test(av) && /subtítulos/.test(av), av);
    await pv.clock.runFor('31:00');
    t('el aviso sigue mientras no llegue nada', /no me llega nada/.test(await pv.$eval('#avisoSilencio', (x) => x.hidden ? '' : x.textContent)));
    await sub(pv, 'meet:aaa-bbbb-ccc', 'Luis Paredes', 'Volvimos, sigamos con las metas y objetivos del 2027');
    await pv.waitForTimeout(4000);
    t('misma sala tras 34 min de silencio: SIGUE la misma reunión (no se parte)', (await pv.textContent('#sesion')) === s0 && analisisTx.length === 0, [await pv.textContent('#sesion'), s0, analisisTx.length]);
    t('cuando vuelve a llegar texto, el aviso se quita', await pv.$eval('#avisoSilencio', (x) => x.hidden));
    t('las dos partes quedan juntas en la pantalla', /visión y misión/.test(await lineasTurnos(pv)) && /metas y objetivos/.test(await lineasTurnos(pv)));
    // en pausa no hay aviso de silencio
    await pv.click('#btnEmpezar'); await pv.waitForTimeout(300);
    await pv.clock.runFor('05:00');
    t('en pausa no aparece el aviso de silencio', await pv.$eval('#avisoSilencio', (x) => x.hidden));
    await pv.close();
  }
  await b.close();
  console.log('prueba_reunion_sola: ' + ok + ' bien, ' + mal + ' mal'); process.exit(mal ? 1 : 0);
})();
