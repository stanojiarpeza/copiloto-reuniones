'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
process.env.GOOGLE_CLIENT_ID = 'cliente-prueba'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.CLAVE_CIFRADO = 'k';
process.env.PUBLIC_DIR = '/home/claude/app_v17'; process.env.RATE_LIMIT_PER_MIN = '1000';
const fs = require('fs'); const { execFileSync } = require('child_process');
const pgfalso = require('./pgfalso');
const db = require('../copiloto-servidor/src/db'); db.usar(new pgfalso.Pool());
const S = require('../copiloto-servidor/src/server');
const sql = function (q) { return execFileSync('psql', ['-h', '/tmp', '-p', '5433', '-U', 'postgres', '-At', '-c', q], { encoding: 'utf8' }).trim(); };
sql('truncate usuarios cascade');
const tok = 'c'.repeat(48);
sql("insert into usuarios(email, refresh_token_cifrado, hoja_id) values ('stanoji@gmail.com', pgp_sym_encrypt('RT','k'), 'HOJA123'); insert into dispositivos(token_hash,email) values (digest('" + tok + "','sha256'),'stanoji@gmail.com')");
const realFetch = globalThis.fetch; const R = function (o) { return new Response(JSON.stringify(o), { status: 200 }); };
let ultimaPregunta = null;
globalThis.fetch = async function (url, op) {
  url = String(url);
  if (url.startsWith('http://127.0.0.1')) return realFetch(url, op);
  if (/oauth2/.test(url)) return R({ access_token: 'AT', expires_in: 3599 });
  if (/sheets/.test(url)) return R({});
  if (/generateContent/.test(url)) {
    ultimaPregunta = JSON.parse(op.body);
    const q = ultimaPregunta.contents[ultimaPregunta.contents.length - 1].parts[0].text;
    if (/listo/.test(q)) return R({ candidates: [{ content: { parts: [{ text: 'listo' }] } }] });
    return R({ candidates: [{ content: { parts: [{ text: 'Encontré estos precios mensuales del plan de fibra de 300 Mbps:\n\n- **Tu plan:** 30 USD\n- **Competidor A:** 45 USD (lo mencionó el cliente)\n- **Competidor B:** 38 USD\n\nTu plan es el más barato: úsalo como argumento, pero pregunta qué valora más el cliente.\n\n```grafico\n{"tipo":"barras","titulo":"Precio mensual del plan 300 Mbps","unidad":"USD","etiquetas":["Tu plan","Competidor A","Competidor B"],"series":[{"nombre":"Precio","valores":[30,45,38]}]}\n```' }] },
      groundingMetadata: { groundingChunks: [{ web: { uri: 'https://www.ejemplo-telecom.pe/planes', title: 'ejemplo-telecom.pe' } }, { web: { uri: 'https://comparador.pe/fibra', title: 'comparador.pe' } }] } }] });
  }
  if (/chat\/completions/.test(url)) {
    const b = JSON.parse(op.body);
    if (b.messages[0].role === 'user') {
      const t = b.messages[0].content;
      const en = /expensive/.test(t);
      return R({ choices: [{ message: { content: JSON.stringify({ idioma: en ? 'en' : 'es', traduccion: en ? 'Es demasiado caro para nosotros' : null, alerta: /caro|expensive|precio/.test(t) ? 'precio' : 'ninguna', hay_compromiso: false }) } }] });
    }
    return R({ choices: [{ message: { content: 'ALERTA: precio - comparación\nDI AHORA: Entiendo, ¿con qué plan nos estás comparando?\nPREGUNTA AHORA: ¿Qué es lo más importante para ti?' } }] });
  }
  throw new Error('no simulada ' + url);
};
(async function () {
  await new Promise(function (r) { S.servidor.listen(0, '127.0.0.1', r); });
  const base = 'http://127.0.0.1:' + S.servidor.address().port;
  const { chromium } = require('playwright');
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const pg = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errores = []; pg.on('pageerror', (e) => errores.push(e.message));
  await pg.addInitScript(function (a) {
    if (localStorage.getItem('copiloto.url')) return;
    const s = (k, v) => localStorage.setItem('copiloto.' + k, v);
    s('url', a.u); s('cuenta.email', 'ana@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', a.t);
    s('ia.proveedor', 'groq'); s('ia.clave', 'gsk_' + 'x'.repeat(40)); s('guia.vista', '1');
    s('pf.escenario', 'Venta'); s('pf.objetivo', 'Que contraten el plan anual'); s('pf.contexto', 'Vendo software para clínicas');
  }, { u: base + '/webhook/b7d2e9a4-0002-4c22-8b02-000000000002/chat', t: tok });
  await pg.goto(base + '/'); await pg.waitForTimeout(700);
  const ok = (c, m) => console.log((c ? '  ✓ ' : '  ✗ ') + m);
  ok(await pg.isHidden('#perfilRapido'), 'sin perfiles guardados, no aparece el selector junto a Empezar');
  await pg.evaluate(() => { document.getElementById('panelAjustes').open = true; });
  await pg.click('#pfGuardarComo'); await pg.fill('#pfNombre', 'Clínicas'); await pg.press('#pfNombre', 'Enter');
  ok(/guardado/.test(await pg.textContent('#pfListaEstado')), 'guarda el perfil «Clínicas»');
  await pg.fill('#pfEscenario', 'Entrevista de trabajo'); await pg.dispatchEvent('#pfEscenario', 'change');
  await pg.fill('#pfObjetivo', 'Pasar a la segunda etapa'); await pg.dispatchEvent('#pfObjetivo', 'change');
  ok((await pg.textContent('#pfGuardarComo')) === 'Guardar los cambios', 'al editar, avisa que hay cambios sin guardar');
  await pg.evaluate(() => { localStorage.setItem('copiloto.perfil.actual', ''); }); // simular "nuevo"
  await pg.click('#pfLista'); await pg.selectOption('#pfLista', ''); 
  await pg.click('#pfGuardarComo'); await pg.fill('#pfNombre', 'Entrevistas'); await pg.click('#pfNombreOk');
  ok(await pg.isVisible('#perfilRapido'), 'con perfiles, aparece «Reunión: [perfil]» junto a Empezar');
  const opciones = await pg.locator('#prSelect option').allTextContents();
  ok(opciones.length === 3, 'el selector rápido lista los 2 perfiles: ' + opciones.slice(1).join(' | '));
  await pg.selectOption('#prSelect', 'Clínicas');
  const v = await pg.evaluate(() => [document.getElementById('pfEscenario').value, document.getElementById('pfObjetivo').value, localStorage.getItem('copiloto.pf.contexto')]);
  ok(v[0] === 'Venta' && v[1] === 'Que contraten el plan anual' && /clínicas/.test(v[2]), 'elegir «Clínicas» llena tipo, objetivo y contexto de una vez');
  await pg.locator('#bloquePerfil').scrollIntoViewIfNeeded(); await pg.screenshot({ path: '/tmp/capturas/perfiles_ajustes.png' });
  await pg.reload(); await pg.waitForTimeout(600);
  ok((await pg.inputValue('#prSelect')) === 'Clínicas', 'al recargar sigue elegido «Clínicas»');
  await pg.evaluate(() => window.scrollTo(0, 0)); await pg.screenshot({ path: '/tmp/capturas/perfiles_rapido.png', clip: { x: 0, y: 0, width: 1280, height: 520 } });
  await pg.evaluate(() => { document.getElementById('panelAjustes').open = true; });
  await pg.click('#pfBorrar'); ok(/Seguro/.test(await pg.textContent('#pfBorrar')), 'borrar pide confirmar con un segundo toque');
  await pg.click('#pfBorrar');
  ok((await pg.locator('#prSelect option').count()) === 2, 'tras borrar queda solo «Entrevistas»');
  console.log('errores:', errores.length ? errores : 'ninguno');
  await b.close(); S.servidor.close(); process.exit(0);
})();
