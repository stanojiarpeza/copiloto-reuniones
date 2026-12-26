'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Evaluación UX, entrega 5 (piloto): encuesta «¿qué tan decepcionado estarías…?» y botón «Tengo una duda».
// Evaluación UX, entrega 3 (privacidad): aviso a los participantes antes de escuchar, un solo indicador de escucha,
// tablas cerradas al exterior, plan y conservación (pago / gratis 90 días), solo IA interna en el piloto, política y términos.
process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.MIN_SEGUNDOS_REUNION = '0'; process.env.CLAVE_CIFRADO = 'k';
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
  await db.prepararReuniones(); await db.prepararOpiniones(); await db.prepararPrivacidad();
  try { sqlq('truncate opiniones'); sqlq('truncate reuniones'); } catch (e) {}
  await new Promise((r) => S.servidor.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + S.servidor.address().port;
  const post = async (ruta, b) => (await realFetch(base + '/webhook/' + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })).json();
  const tok = 'z'.repeat(48);

  // ---------- Servidor ----------
  let r = await post('copiloto-opinion', { appToken: 'malo', tipo: 'duda', comentario: 'x' });
  t('sin cuenta no se guarda nada', !r.ok);
  r = await post('copiloto-opinion', { appToken: tok, tipo: 'toca' });
  t('con menos de 3 reuniones no toca la encuesta', r.ok && r.toca === false);
  for (let i = 0; i < 3; i++) sqlq(`insert into reuniones (email, session_id, titulo, duracion) values ('jefe@gmail.com', 'r${i}', 'r${i}', '20 min')`);
  r = await post('copiloto-opinion', { appToken: tok, tipo: 'toca' });
  t('desde la 3.ª reunión toca la encuesta', r.ok && r.toca === true);
  r = await post('copiloto-opinion', { appToken: tok, tipo: 'encuesta', respuesta: 'cualquiera' });
  t('una respuesta inválida se rechaza', !r.ok);
  r = await post('copiloto-opinion', { appToken: tok, tipo: 'encuesta', respuesta: 'muy', comentario: 'Me salva en las ventas' });
  t('la encuesta se guarda', r.ok && sqlq("select respuesta || '|' || comentario from opiniones where tipo='encuesta'") === 'muy|Me salva en las ventas');
  r = await post('copiloto-opinion', { appToken: tok, tipo: 'toca' });
  t('ya respondida: no vuelve a salir en 30 días', r.ok && r.toca === false);
  r = await post('copiloto-opinion', { appToken: tok, tipo: 'duda', comentario: 'No sé relacionar reuniones', donde: 'escuchando' });
  t('la duda se guarda con dónde estaba', r.ok && sqlq("select respuesta || '|' || comentario from opiniones where tipo='duda'") === 'escuchando|No sé relacionar reuniones');
  t('se guarda cuántos minutos lleva usando COLLIX', /^\d+$/.test(sqlq("select minutos_de_uso from opiniones where tipo='duda'")));
  t('la tabla de opiniones está cerrada al exterior', sqlq("select relrowsecurity from pg_class where relname='opiniones'") === 't');

  // ---------- En la app ----------
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1200, height: 900 } });
  async function abrir() {
    const pg = await ctx.newPage();
    pg.__errores = []; pg.on('pageerror', (e) => pg.__errores.push(e.message));
    await pg.route(/^https:\/\/copiloto-app\.duckdns\.org\//, async (route) => { const rr = await route.fetch({ url: route.request().url().replace('https://copiloto-app.duckdns.org', base) }); route.fulfill({ response: rr }); });
    await pg.addInitScript(() => {
      window.CopilotoAndroid = { empezar: () => {}, detener: () => {}, consejo: () => {}, abrir: () => {}, version: () => '1.3' };
      const s = (k, v) => localStorage.setItem('copiloto.' + k, v);
      s('fuente', 'mic'); s('guia.vista', '1'); s('aviso.recordar', '1'); s('terminar.sinConfirmar', '1'); s('cuenta.email', 'jefe@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', 'z'.repeat(48)); s('pf.escenario', 'Venta'); s('pf.objetivo', 'Cerrar'); s('ia.proveedor', 'groq'); s('ia.clave', 'gsk_x');
    });
    await pg.goto(base + '/'); await pg.waitForTimeout(1300);
    return pg;
  }
  const pg = await abrir();
  t('botón «Tengo una duda» en la cabecera', await pg.isVisible('#btnDuda'));
  await pg.click('#btnDuda'); await pg.waitForTimeout(200);
  t('abre un cuadro para escribir la duda', await pg.isVisible('#dlgDuda') && await pg.isVisible('#dudaTexto'));
  await pg.fill('#dudaTexto', '¿Dónde cambio el idioma?');
  await pg.click('#dudaEnviar'); await pg.waitForTimeout(700);
  t('se envía y agradece', /Gracias/.test(await pg.textContent('#dudaEstado')) && sqlq("select count(*) from opiniones where comentario = '¿Dónde cambio el idioma?' and respuesta = 'inicio'") === '1');
  await pg.waitForTimeout(1900);
  t('el cuadro se cierra solo', !(await pg.isVisible('#dlgDuda')));

  // Encuesta después de analizar (con 3+ reuniones y sin respuesta en 30 días)
  sqlq("delete from opiniones where tipo = 'encuesta'");
  await pg.evaluate(() => { window.__copilotoVoz({ tipo: 'inicio' }); });
  await pg.click('#btnEmpezar'); await pg.waitForTimeout(300);
  await pg.evaluate(() => { window.__copilotoVoz({ tipo: 'final', texto: 'Revisemos la propuesta del plan anual para el equipo de ventas' }); window.__copilotoVoz({ tipo: 'fin' }); });
  await pg.waitForTimeout(3000);
  await pg.click('#btnTerminar'); await pg.waitForTimeout(6500);
  t('después de analizar aparece la encuesta', await pg.isVisible('#dlgEncuesta'), JSON.stringify([await pg.textContent('#anGuardado').catch(() => ''), await pg.textContent('#anCuerpo').catch(() => ''), await pg.textContent('#turnos'), pg.__errores]));
  t('Enviar empieza desactivado hasta elegir', await pg.isDisabled('#encEnviar'));
  await pg.click('.opc-enc[data-r="algo"]'); await pg.fill('#encComentario', 'Falta que funcione en iPhone');
  await pg.click('#encEnviar'); await pg.waitForTimeout(800);
  t('la respuesta de la encuesta se guarda', sqlq("select respuesta || '|' || comentario from opiniones where tipo='encuesta'") === 'algo|Falta que funcione en iPhone');
  t('nada de la reunión se envía con la encuesta ni con la duda', sqlq("select count(*) from opiniones where comentario ilike '%propuesta del plan anual%'") === '0');
  // «Dar mi opinión» desde Ajustes, y «Ahora no»
  await pg.waitForTimeout(1600);
  await pg.click('#btnAjustesArriba'); await pg.waitForTimeout(400);
  await pg.click('#lnkOpinion'); await pg.waitForTimeout(200);
  t('Ajustes tiene «Dar mi opinión sobre COLLIX»', await pg.isVisible('#dlgEncuesta'));
  await pg.click('#encLuego'); await pg.waitForTimeout(200);
  t('«Ahora no» la cierra y la pospone', !(await pg.isVisible('#dlgEncuesta')) && Number(await pg.evaluate(() => localStorage.getItem('copiloto.encuesta.luego'))) > 0);
  t('sin errores de JavaScript', !pg.__errores.length, pg.__errores);
  await b.close();

  // Borrar la cuenta borra también sus opiniones
  r = await post('copiloto-desconectar', { appToken: tok, borrarTodo: true });
  t('borrar la cuenta borra sus opiniones', sqlq("select count(*) from opiniones where email = 'jefe@gmail.com'") === '0');
  S.servidor.close();
  console.log('prueba_piloto: ' + ok + ' bien, ' + mal + ' mal'); process.exit(mal ? 1 : 0);
})().catch((e) => { console.log('ERROR', e); process.exit(1); });
