'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// La app en inglés cuando la reunión es «Todos hablan otro idioma → Inglés», y de vuelta al español
process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.CLAVE_CIFRADO = 'k';
process.env.PUBLIC_DIR = '/home/claude/nodejs/copiloto-servidor/public'; process.env.RATE_LIMIT_PER_MIN = '5000';
const { execFileSync } = require('child_process');
const sqlq = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5433', '-U', 'postgres', '-At', '-c', q], { encoding: 'utf8' }).trim();
sqlq('truncate usuarios cascade');
sqlq("insert into usuarios(email, refresh_token_cifrado, hoja_id) values ('jefe@gmail.com', pgp_sym_encrypt('RT','k'), 'H'); insert into dispositivos(token_hash,email) values (digest('" + 'z'.repeat(48) + "','sha256'),'jefe@gmail.com')");
const realFetch = globalThis.fetch; const pedidos = [];
globalThis.fetch = async function (url, op) {
  url = String(url);
  if (url.startsWith('http://127.0.0.1')) return realFetch(url, op);
  const R = (o) => new Response(JSON.stringify(o), { status: 200 });
  if (/oauth2|sheets/.test(url)) return R({ access_token: 'AT', expires_in: 3599 });
  const b = JSON.parse(op.body); const todo = JSON.stringify(b.messages); pedidos.push(todo);
  if (/Responde SOLO con un JSON/.test(todo)) return R({ choices: [{ message: { content: '{"idioma":"en","alerta":"ninguna","importante":true,"por_que":"budget","traduccion":"Tenemos un presupuesto"}' } }] });
  return R({ choices: [{ message: { content: 'DI AHORA: Ask what that budget includes.\nPREGUNTA AHORA: How many offices?' } }] });
};
const pgfalso = require('./pgfalso'); const db = require('../copiloto-servidor/src/db'); db.usar(new pgfalso.Pool());
const S = require('../copiloto-servidor/src/server');
const { chromium } = require('playwright');
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA', n, x === undefined ? '' : String(x).slice(0, 600)); } };
(async () => {
  await new Promise((r) => S.servidor.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + S.servidor.address().port;
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 1200, height: 900 } });
  await pg.route(/^https:\/\/copiloto-app\.duckdns\.org\//, async (route) => { const rr = await route.fetch({ url: route.request().url().replace('https://copiloto-app.duckdns.org', base) }); route.fulfill({ response: rr }); });
  await pg.addInitScript(() => {
    window.CopilotoAndroid = { empezar: () => {}, detener: () => {}, consejo: () => {}, abrir: () => {}, version: () => '1.2' };
    const s = (k, v) => localStorage.setItem('copiloto.' + k, v);
    s('fuente', 'mic'); s('guia.vista', '1'); s('aviso.recordar', '1'); s('cuenta.email', 'jefe@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', 'z'.repeat(48)); s('ia.proveedor', 'groq'); s('ia.clave', 'gsk_x'); s('pf.escenario', 'Venta'); s('pf.objetivo', 'Cerrar');
    s('idiomaReunion', 'otro'); s('idiomaCual', 'en');
  });
  await pg.goto(base + '/'); await pg.waitForTimeout(1200);
  await pg.click('#btnEmpezar'); await pg.waitForTimeout(400);
  await pg.evaluate(() => { window.__copilotoVoz({ tipo: 'inicio' }); window.__copilotoVoz({ tipo: 'final', texto: 'We have a budget of five thousand dollars per month and we need it by Friday' }); window.__copilotoVoz({ tipo: 'fin' }); });
  await pg.waitForTimeout(6000);
  const cons = pedidos.filter((x) => /DI AHORA|LECTURA/.test(x) && !/Responde SOLO con un JSON/.test(x));
  console.log('PEDIDOS', pedidos.length, 'CONSEJO', cons.length);
  console.log('TIENE_EN', cons.some((x) => /IDIOMA DE RESPUESTA/.test(x)));
  console.log(cons.slice(-1)[0] ? cons.slice(-1)[0].slice(0, 300) : pedidos.map((x) => x.slice(0, 150)).join('\n---\n'));
  await b.close(); process.exit(0);
})();
