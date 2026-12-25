'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Entrar con Microsoft (Outlook personal o de empresa): servidor + app, sin Google Sheets (todo en «Mis reuniones»)
process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.CLAVE_CIFRADO = 'k';
process.env.MS_CLIENT_ID = 'ms-app-123'; process.env.MS_CLIENT_SECRET = 'ms-secreto';
process.env.PUBLIC_DIR = '/home/claude/nodejs/copiloto-servidor/public'; process.env.RATE_LIMIT_PER_MIN = '5000';
const { execFileSync } = require('child_process');
const sqlq = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5433', '-U', 'postgres', '-At', '-c', q], { encoding: 'utf8' }).trim();
sqlq('truncate usuarios cascade');
sqlq("insert into usuarios(email, refresh_token_cifrado, hoja_id) values ('ana.google@gmail.com', pgp_sym_encrypt('RT','k'), 'HOJA-G')");

const PERSONAL = '9188040d-6c67-4c5b-b112-36a304b66dad';
let siguienteToken = null;   // lo que Microsoft «responde» al canjear el código
const canjes = [];
const jwt = (o) => 'x.' + Buffer.from(JSON.stringify(o)).toString('base64url') + '.y';
const realFetch = globalThis.fetch;
globalThis.fetch = async function (url, op) {
  url = String(url);
  if (url.startsWith('http://127.0.0.1')) return realFetch(url, op);
  const R = (o, st) => new Response(JSON.stringify(o), { status: st || 200 });
  if (url === 'https://login.microsoftonline.com/common/oauth2/v2.0/token') { canjes.push(String(op.body)); return R(siguienteToken || { error: 'invalid_grant' }, siguienteToken ? 200 : 400); }
  if (/oauth2|sheets/.test(url)) return R({ access_token: 'AT', expires_in: 3599 });
  return R({ choices: [{ message: { content: 'DI AHORA: hola' } }] });
};
const pgfalso = require('./pgfalso'); const db = require('../copiloto-servidor/src/db'); db.usar(new pgfalso.Pool());
let base = '';
process.env.URL_PUBLICA = 'http://127.0.0.1:0';   // se corrige abajo con el puerto real
const S = require('../copiloto-servidor/src/server');
const { chromium } = require('playwright');
let ok = 0, mal = 0; const t = (n, c, x) => { if (c) ok++; else { mal++; console.log('FALLA', n, x === undefined ? '' : String(x).slice(0, 500)); } };

async function inicio(origen) {
  const r = await realFetch(base + '/webhook/copiloto-microsoft-inicio?origen=' + origen, { redirect: 'manual' });
  const loc = r.headers.get('location') || '';
  return { status: r.status, loc, state: new URL(loc || 'http://x').searchParams.get('state') };
}
async function vuelta(qs) { const r = await realFetch(base + '/webhook/copiloto-microsoft-vuelta?' + qs); return r.text(); }
const datosDe = (html) => { const m = html.match(/var d=(\{.*?\}),o=/); return m ? JSON.parse(m[1].replace(/\\u003c/g, '<')) : {}; };

(async () => {
  await new Promise((r) => S.servidor.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + S.servidor.address().port;
  // el servidor arma la dirección de vuelta con URL_PUBLICA: se lee al arrancar, así que se prueba con la que quedó
  const i1 = await inicio('ventana');
  t('Entrar con Microsoft lleva a la página de Microsoft', i1.status === 302 && /^https:\/\/login\.microsoftonline\.com\/common\/oauth2\/v2\.0\/authorize\?/.test(i1.loc), i1.status + ' ' + i1.loc);
  const q1 = new URL(i1.loc).searchParams;
  t('pide solo nombre y correo (permiso mínimo)', q1.get('scope') === 'openid email profile' && q1.get('client_id') === 'ms-app-123' && /\/webhook\/copiloto-microsoft-vuelta$/.test(q1.get('redirect_uri')) && (i1.state || '').length >= 32, i1.loc);

  // 1) Cuenta personal (Hotmail)
  siguienteToken = { id_token: jwt({ aud: 'ms-app-123', tid: PERSONAL, iss: 'https://login.microsoftonline.com/' + PERSONAL + '/v2.0', email: 'Luis@Hotmail.com', preferred_username: 'luis@hotmail.com' }) };
  let d = datosDe(await vuelta('code=COD1&state=' + i1.state));
  t('cuenta personal: queda conectada', d.ok === true && d.email === 'luis@hotmail.com' && (d.appToken || '').length > 20 && d.hojaId === '', JSON.stringify(d));
  t('canjea el código con el secreto del servidor', canjes.length === 1 && /client_secret=ms-secreto/.test(canjes[0]) && /code=COD1/.test(canjes[0]), canjes[0]);
  t('cuenta personal: guardada sin llave de Google ni hoja', sqlq("select (refresh_token_cifrado is null)::text || '|' || coalesce(hoja_id,'') from usuarios where email='luis@hotmail.com'") === 'true|');
  t('el mismo código no sirve dos veces (state usado)', datosDe(await vuelta('code=COD1&state=' + i1.state)).ok !== true);

  // 2) Cuenta de empresa: se usa el usuario (dominio verificado por la empresa), no el campo «email» que cualquiera escribe
  const i2 = await inicio('pagina');
  siguienteToken = { id_token: jwt({ aud: 'ms-app-123', tid: 'tid-empresa', iss: 'https://login.microsoftonline.com/tid-empresa/v2.0', email: 'ana.google@gmail.com', preferred_username: 'Ana.Perez@Empresa.com.pe' }) };
  d = datosDe(await vuelta('code=COD2&state=' + i2.state));
  t('cuenta de empresa: usa el usuario de la empresa, no un correo ajeno', d.ok === true && d.email === 'ana.perez@empresa.com.pe', JSON.stringify(d));
  t('nadie se mete a la cuenta de Google de otro', sqlq("select count(*) from dispositivos where email='ana.google@gmail.com'") === '0');

  // 3) Invitado de otra empresa: no
  const i3 = await inicio('pagina');
  siguienteToken = { id_token: jwt({ aud: 'ms-app-123', tid: 'tid-x', iss: 'https://login.microsoftonline.com/tid-x/v2.0', preferred_username: 'pepe_gmail.com#EXT#@empresa.onmicrosoft.com' }) };
  d = datosDe(await vuelta('code=COD3&state=' + i3.state));
  t('cuenta de invitado: no entra', d.ok !== true && /invitado/.test(d.error || ''), JSON.stringify(d));

  // 4) Código de otra app / emisor falso
  const i4 = await inicio('pagina');
  siguienteToken = { id_token: jwt({ aud: 'otra-app', tid: PERSONAL, iss: 'https://login.microsoftonline.com/' + PERSONAL + '/v2.0', email: 'x@hotmail.com' }) };
  t('código de otra app: rechazado', datosDe(await vuelta('code=COD4&state=' + i4.state)).ok !== true);
  const i5 = await inicio('pagina');
  siguienteToken = { id_token: jwt({ aud: 'ms-app-123', tid: PERSONAL, iss: 'https://malo.com/v2.0', email: 'x@hotmail.com' }) };
  t('emisor falso: rechazado', datosDe(await vuelta('code=COD5&state=' + i5.state)).ok !== true);
  t('sin state válido: rechazado', datosDe(await vuelta('code=COD6&state=inventado')).ok !== true);
  // 5) Cancelar / empresa que exige aprobación del administrador
  const i6 = await inicio('pagina');
  t('si cancela: no se conecta y no muestra error', datosDe(await vuelta('error=access_denied&error_description=user+cancelled&state=' + i6.state)).cancelado === true);
  const i7 = await inicio('pagina');
  t('empresa que exige aprobación: lo explica', /administrador/.test(datosDe(await vuelta('error=consent_required&error_description=AADSTS90094+admin+consent&state=' + i7.state)).error || ''));

  // 6) De punta a punta en el navegador: botón -> ventanita de Microsoft -> conectado, sin Sheets, con Mis reuniones
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const errores = [];
  await ctx.route(/^https:\/\/login\.microsoftonline\.com\/common\/oauth2\/v2\.0\/authorize/, (route) => {
    const st = new URL(route.request().url()).searchParams.get('state');
    route.fulfill({ status: 302, headers: { Location: base + '/webhook/copiloto-microsoft-vuelta?code=COD-NAV&state=' + st } });
  });
  await ctx.route(/^https:\/\/copiloto-app\.duckdns\.org\//, async (route) => { const rr = await route.fetch({ url: route.request().url().replace('https://copiloto-app.duckdns.org', base) }); route.fulfill({ response: rr }); });
  const pg = await ctx.newPage(); pg.on('pageerror', (e) => errores.push(e.message));
  await pg.addInitScript(() => { localStorage.setItem('copiloto.autoConsejos', '1'); localStorage.setItem('copiloto.autoConsejos', '1'); localStorage.setItem('copiloto.guia.vista', '1'); });
  await pg.goto(base + '/'); await pg.waitForTimeout(1200);
  t('el botón de arriba dice «Conectar cuenta» (no solo Google)', (await pg.textContent('#btnGoogle')).trim() === 'Conectar cuenta', await pg.textContent('#btnGoogle'));
  t('el aviso dice «conectar tu cuenta (Google u Outlook)»', /conectar tu cuenta \(Google u Outlook\)/.test(await pg.textContent('#avisoGuiaTxt')), await pg.textContent('#avisoGuiaTxt'));
  await pg.click('#btnGoogle'); await pg.waitForTimeout(400);
  t('el botón de arriba abre la guía para elegir Google u Outlook', await pg.isVisible('#gMicrosoft') && await pg.isVisible('#gConectar'));
  await pg.evaluate(() => { const c = document.querySelector('#guia .guia-cerrar, #gCerrar'); if (c) c.click(); else document.getElementById('guia').hidden = true; }); await pg.waitForTimeout(200);
  await pg.evaluate(() => document.querySelector('#avisoGuia button').click()); await pg.waitForTimeout(400);
  t('el servidor avisa que Microsoft está activado', (await (await realFetch(base + '/webhook/copiloto-estado', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json()).microsoft === true);
  await pg.screenshot({ path: '/tmp/guia_microsoft.png' });
  t('el paso 1 de la guía muestra «Entrar con Microsoft»', await pg.isVisible('#gMicrosoft') && await pg.isVisible('#gConectar'));
  siguienteToken = { id_token: jwt({ aud: 'ms-app-123', tid: PERSONAL, iss: 'https://login.microsoftonline.com/' + PERSONAL + '/v2.0', email: 'jefe@outlook.com' }) };
  const [ventana] = await Promise.all([ctx.waitForEvent('page'), pg.click('#gMicrosoft')]);
  await ventana.waitForEvent('close', { timeout: 8000 }).catch(() => {});
  await pg.waitForTimeout(800);
  const cuenta = await pg.evaluate(() => ({ e: localStorage.getItem('copiloto.cuenta.email'), t: localStorage.getItem('copiloto.cuenta.token'), p: localStorage.getItem('copiloto.cuenta.proveedor'), h: localStorage.getItem('copiloto.cuenta.hojaId') }));
  t('la ventanita se cierra y la app queda conectada', ventana.isClosed() && cuenta.e === 'jefe@outlook.com' && (cuenta.t || '').length > 20 && cuenta.p === 'microsoft' && !cuenta.h, JSON.stringify(cuenta));
  await pg.waitForTimeout(1300);
  t('la guía pasa al paso 2 (ya conectado)', await pg.isVisible('#gTitulo2'));
  await pg.evaluate(() => { const g = document.getElementById('guia'); if (g && !g.hidden) { const c = g.querySelector('#gCerrar, [data-cerrar], .guia-cerrar'); if (c) c.click(); else g.hidden = true; } });
  await pg.evaluate(() => { document.getElementById('panelAjustes').open = true; }); await pg.waitForTimeout(200);
  const est = await pg.textContent('#googleEstado');
  t('en Ajustes dice que está con Microsoft y que se guarda en Mis reuniones', /Conectado con Microsoft \(jefe@outlook\.com\)/.test(est) && /Mis reuniones/.test(est) && (await pg.textContent('#tituloCuenta')) === 'Tu cuenta (Microsoft)', est);
  t('no ofrece abrir Google Sheets', await pg.evaluate(() => document.getElementById('anSheets').hidden) && /Mis reuniones/.test(await pg.textContent('#txSheets')));
  // «Ver mi historial» lleva a Mis reuniones
  await pg.click('#atHistorial'); await pg.waitForTimeout(1200);
  t('«Ver mi historial» abre Mis reuniones', /reuniones\.html/.test(pg.url()), pg.url());
  // La sesión sirve para el servidor (estado)
  const st = await (await realFetch(base + '/webhook/copiloto-estado', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ appToken: cuenta.t }) })).json();
  t('el servidor reconoce la cuenta de Microsoft', st.conectado === true, JSON.stringify(st));
  // Desconectar
  await pg.goto(base + '/'); await pg.waitForTimeout(1000);
  await pg.evaluate(() => { document.getElementById('panelAjustes').open = true; }); await pg.waitForTimeout(200);
  await pg.click('#btnGoogleDesconectar'); await pg.waitForTimeout(800);
  t('desconectar: sin mencionar Google Drive', /Desconectado en este equipo\.$/.test((await pg.textContent('#googleEstado')).trim()) && !(await pg.evaluate(() => localStorage.getItem('copiloto.cuenta.proveedor'))), await pg.textContent('#googleEstado'));
  t('sin errores de JavaScript', !errores.length, errores);

  // 7) App de Android 1.1 (sin login adentro): se entra por Chrome y se vuelve con «Abrir en la app»
  const pa = await ctx.newPage();
  await pa.addInitScript(() => { localStorage.setItem('copiloto.autoConsejos', '1'); localStorage.setItem('copiloto.autoConsejos', '1'); window.__llamadas = []; window.CopilotoAndroid = { empezar: () => {}, detener: () => {}, consejo: () => {}, abrir: (u) => __llamadas.push('abrir:' + u), conectarGoogle: () => {}, version: () => '1.1' }; localStorage.setItem('copiloto.guia.vista', '1'); });
  await pa.goto(base + '/'); await pa.waitForTimeout(1000);
  await pa.evaluate(() => document.getElementById('btnMicrosoftConectar').click()); await pa.waitForTimeout(300);
  const ll = await pa.evaluate(() => window.__llamadas.slice());
  t('app 1.1: abre Chrome con el inicio de Microsoft', ll.some((x) => /^abrir:.*copiloto-microsoft-inicio\?origen=chrome-app$/.test(x)), JSON.stringify(ll));
  // lo que pasa en Chrome: vuelve a la página de «Abrir en la app»
  const pc = await ctx.newPage();
  siguienteToken = { id_token: jwt({ aud: 'ms-app-123', tid: PERSONAL, iss: 'https://login.microsoftonline.com/' + PERSONAL + '/v2.0', email: 'cel@outlook.com' }) };
  await pc.goto(base + '/webhook/copiloto-microsoft-inicio?origen=chrome-app'); await pc.waitForTimeout(2500);
  const href = (await pc.getAttribute('#cajaVincularApp a', 'href').catch(() => '')) || '';
  let datos = {}; try { datos = JSON.parse(Buffer.from(href.match(/d=([^#]+)/)[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')); } catch (e) {}
  t('en Chrome aparece «Abrir en la app» con la cuenta de Microsoft', /vincularApp=1/.test(pc.url()) && datos['copiloto.cuenta.email'] === 'cel@outlook.com' && datos['copiloto.cuenta.proveedor'] === 'microsoft', pc.url() + ' ' + href.slice(0, 80));
  // 8) App de Android 1.2: entra con Microsoft dentro de la app
  const p2 = await ctx.newPage();
  await p2.addInitScript(() => { localStorage.setItem('copiloto.autoConsejos', '1'); localStorage.setItem('copiloto.autoConsejos', '1'); window.__llamadas = []; window.CopilotoAndroid = { empezar: () => {}, detener: () => {}, consejo: () => {}, abrir: (u) => __llamadas.push('abrir:' + u), conectarGoogle: () => {}, version: () => '1.2' }; localStorage.setItem('copiloto.guia.vista', '1'); });
  await p2.goto(base + '/'); await p2.waitForTimeout(1000);
  siguienteToken = { id_token: jwt({ aud: 'ms-app-123', tid: PERSONAL, iss: 'https://login.microsoftonline.com/' + PERSONAL + '/v2.0', email: 'dentro@outlook.com' }) };
  await p2.evaluate(() => document.getElementById('btnMicrosoftConectar').click()); await p2.waitForTimeout(3000);
  t('app 1.2: entra con Microsoft sin salir de la app', (await p2.evaluate(() => localStorage.getItem('copiloto.cuenta.email'))) === 'dentro@outlook.com' && !(await p2.evaluate(() => window.__llamadas.length)) && new URL(p2.url()).pathname === '/', p2.url());
  await b.close();
  console.log('prueba_microsoft: ' + ok + ' bien, ' + mal + ' mal'); process.exit(mal ? 1 : 0);
})();
