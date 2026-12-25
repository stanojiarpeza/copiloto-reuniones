'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Mismo guion en Meet, Zoom y Teams con la extensión real en Chrome y el Copiloto en el panel lateral:
// activar subtítulos solo, nombres correctos (también líneas seguidas y frases que Teams completa), consejo y análisis.
process.env.GOOGLE_CLIENT_ID = 'c'; process.env.GOOGLE_CLIENT_SECRET = 'x'; process.env.MIN_SEGUNDOS_REUNION = '0'; process.env.CLAVE_CIFRADO = 'k';
process.env.PUBLIC_DIR = '/home/claude/nodejs/copiloto-servidor/public'; process.env.RATE_LIMIT_PER_MIN = '5000'; process.env.ALLOWED_ORIGINS = 'https://copiloto-app.duckdns.org';
const fs = require('fs');
const { execFileSync } = require('child_process');
const sqlq = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5433', '-U', 'postgres', '-At', '-c', q], { encoding: 'utf8' }).trim();
sqlq('truncate usuarios cascade'); try { sqlq('truncate reuniones'); } catch (e) {}
sqlq("insert into usuarios(email, refresh_token_cifrado, hoja_id) values ('jefe@gmail.com', pgp_sym_encrypt('RT','k'), 'H'); insert into dispositivos(token_hash,email) values (digest('" + 'z'.repeat(48) + "','sha256'),'jefe@gmail.com')");
const realFetch = globalThis.fetch;
const pedidosIA = [];
globalThis.fetch = async function (url, op) {
  url = String(url);
  if (url.startsWith('http://127.0.0.1')) return realFetch(url, op);
  const R = (o) => new Response(JSON.stringify(o), { status: 200 });
  if (/oauth2|sheets/.test(url)) return R({ access_token: 'AT', expires_in: 3599, spreadsheetId: 'H', replies: [], sheets: [{ properties: { sheetId: 1, title: 'Historial' } }, { properties: { sheetId: 2, title: 'Transcripción' } }, { properties: { sheetId: 3, title: 'Análisis de reuniones' } }] });
  const b = JSON.parse(op.body); const todo = JSON.stringify(b.messages);
  pedidosIA.push(todo);
  if (/analista de reuniones/.test(todo)) return R({ choices: [{ message: { content: '{"titulo":"Reunión de prueba","resumen":"Se habló del presupuesto de 5000 soles.","participantes":[],"temas":["presupuesto"],"puntos_importantes":[],"cifras":[],"acuerdos":[],"riesgos":[],"proximos_pasos":[]}' } }] });
  if (/Responde SOLO con un JSON/.test(todo)) return R({ choices: [{ message: { content: '{"idioma":"es","alerta":"precio","motivo":"presupuesto","importante":true,"por_que":"presupuesto"}' } }] });
  return R({ choices: [{ message: { content: 'DI AHORA: Pregunta qué incluye ese presupuesto.\nPREGUNTA AHORA: ¿Para cuántas sedes?' } }] });
};
const pgfalso = require('./pgfalso'); const db = require('../copiloto-servidor/src/db'); db.usar(new pgfalso.Pool());
const S = require('../copiloto-servidor/src/server');
const { chromium } = require('playwright');
const EXT = '/home/claude/ext_140';
const resultados = {};
let ok = 0, mal = 0;
const t = (plat, n, c, x) => { (resultados[plat] = resultados[plat] || []).push((c ? '✔ ' : '✘ ') + n); if (c) ok++; else { mal++; console.log('FALLA [' + plat + ']:', n, x === undefined ? '' : String(x).slice(0, 400)); } };
const MEET = `<!doctype html><html><head><meta charset="utf-8"></head><body><div class="dkjMxf"><div class="oZRSLe"><div class="FKJK2b"><div class="HNwH4d"><span><button aria-label="Reencuadrar" disabled><i>frame_person</i></button><div class="ne2Ple-oshW8e-V67aGc" role="tooltip" aria-hidden="true">Reencuadrar</div></span><span><button aria-label="Fondos y efectos"><i>visual_effects</i></button><div role="tooltip" aria-hidden="true">Fondos y efectos</div></span></div><div class="CNjCjf"><div class="koV58"><div class="knW4sf"><div class="T4q2od"><div class="qRU4mf"><div class="qg7mD"><img class="SOQwsf" src="https://lh3.googleusercontent.com/a/ACg8ocJmiFotoDePerfilArnolsZ2Vg=s200-p-k-no-mo" alt=""></div></div></div></div></div></div><div class="nombre"><span class="notranslate">arnols P. Z.</span></div></div><div role="tooltip" class="ne2Ple-oshW8e-V67aGc">Más opciones para arnols P. Z.</div></div></div><button id=cc aria-label="Activar subtítulos (c)" aria-pressed="false">CC</button>
<script>window.__idiomaMeet='Español (México)';
document.getElementById('cc').onclick=function(){this.setAttribute('aria-pressed','true');var r=document.createElement('div');r.id='caja';r.setAttribute('role','region');r.setAttribute('aria-label','Subtítulos');document.body.appendChild(r);
  var cb=document.createElement('div'); cb.setAttribute('role','combobox'); cb.setAttribute('aria-label','Idioma de la reunión'); cb.id='comboIdioma'; cb.innerHTML='<i>language</i> <span>'+window.__idiomaMeet+'</span>'; document.body.appendChild(cb);
  cb.onclick=function(){ window.__clicsMeet=(window.__clicsMeet||[]).concat('combo'); var l=document.createElement('ul'); l.setAttribute('role','listbox'); l.id='listaMeet';
    ['Alemán','Español (España)','Español (México)','Francés','Inglés (Estados Unidos)','Inglés (Reino Unido)','Italiano'].forEach(function(t){ var o=document.createElement('li'); o.setAttribute('role','option'); o.textContent=t; o.onclick=function(){ window.__idiomaMeet=t; cb.querySelector('span').textContent=t; l.remove(); }; l.appendChild(o); });
    document.body.appendChild(l); };
};
window.__decir=function(q,tx){var c=document.getElementById('caja');if(!c)return false;var b=document.createElement('div');b.className='nMcdL';b.innerHTML='<img'+(q==='Tú'?' src="https://lh3.googleusercontent.com/a/ACg8ocJmiFotoDePerfilArnolsZ2Vg=s192-c-mo"':'')+'><span class=NWpY1d></span><div class=ygicle></div>';b.children[1].textContent=q;b.children[2].textContent=tx;c.appendChild(b);return true;};
window.__completar=function(tx){var x=document.querySelectorAll('.ygicle');x[x.length-1].textContent=tx;};</script></body></html>`;
const PLATAFORMAS = [
  { id: 'meet', url: 'https://meet.google.com/abc-defg-hij', ruta: /meet\.google\.com/, html: MEET, listo: () => !!document.getElementById('caja'), dice: 'Tú' },
  { id: 'meet-ingles', url: 'https://meet.google.com/xyz-abcd-efg', ruta: /meet\.google\.com/, html: MEET, idiomaApp: 'otro', dice: 'Tú', listo: () => !!document.getElementById('caja') && /Inglés/.test(window.__idiomaMeet) && !document.getElementById('listaMeet') },
  { id: 'meet-italiano', url: 'https://meet.google.com/ita-abcd-efg', ruta: /meet\.google\.com/, html: MEET, idiomaApp: 'otro', idiomaCual: 'it', dice: 'Tú', listo: () => !!document.getElementById('caja') && window.__idiomaMeet === 'Italiano' && !document.getElementById('listaMeet') },
  { id: 'zoom3-italiano', url: 'https://us08web.zoom.us/wc/33333333333/start', ruta: /us08web\.zoom\.us/, html: fs.readFileSync(__dirname + '/paginas/zoom3.html', 'utf8'), idiomaApp: 'otro', idiomaCual: 'it', yo: 'Stanoji Peña', listo: () => window.__estado().cc && window.__estado().idioma === 'Italiano' && window.__estado().menus === 0 },
  { id: 'teams-italiano', url: 'https://teams.cloud.microsoft/v2/', ruta: /teams\.cloud\.microsoft/, html: fs.readFileSync(__dirname + '/paginas/teams.html', 'utf8'), idiomaApp: 'otro', idiomaCual: 'it', listo: () => window.__estado().on && window.__estado().idioma === 'Italiano (Italia)' && window.__estado().menusAbiertos === 0 },
  { id: 'zoom', url: 'https://app.zoom.us/wc/81591650502/join', ruta: /app\.zoom\.us/, html: fs.readFileSync(__dirname + '/paginas/zoom.html', 'utf8'), listo: () => window.__estado().cc && window.__estado().panel },
  { id: 'zoom2', url: 'https://us05web.zoom.us/wc/79376470442/start', ruta: /us05web\.zoom\.us/, html: fs.readFileSync(__dirname + '/paginas/zoom2.html', 'utf8'), listo: () => window.__estado().cc && window.__estado().panel },
  { id: 'zoom2-ingles', url: 'https://us06web.zoom.us/wc/11111111111/start', ruta: /us06web\.zoom\.us/, html: fs.readFileSync(__dirname + '/paginas/zoom2.html', 'utf8'), idiomaApp: 'otro', listo: () => window.__estado().cc && window.__estado().panel },
  { id: 'zoom3', url: 'https://us02web.zoom.us/wc/73298012692/start', ruta: /us02web\.zoom\.us/, html: fs.readFileSync(__dirname + '/paginas/zoom3.html', 'utf8'), listo: () => window.__estado().cc && window.__estado().menus === 0 && window.__estado().clics.filter((c) => c === 'caret').length >= 2, yo: 'Stanoji Peña' },
  { id: 'zoom3-ingles', url: 'https://us07web.zoom.us/wc/22222222222/start', ruta: /us07web\.zoom\.us/, html: fs.readFileSync(__dirname + '/paginas/zoom3.html', 'utf8'), idiomaApp: 'otro', yo: 'Stanoji Peña', listo: () => window.__estado().cc && window.__estado().idioma === 'Inglés' && window.__estado().menus === 0 },
  { id: 'teams', url: 'https://teams.microsoft.com/v2/', ruta: /teams\.microsoft\.com/, html: fs.readFileSync(__dirname + '/paginas/teams.html', 'utf8'), listo: () => window.__estado().on && /Español/.test(window.__estado().idioma) },
  { id: 'teams-ingles', url: 'https://teams.microsoft.com/v2/#es', ruta: /teams\.microsoft\.com/, html: fs.readFileSync(__dirname + '/paginas/teams.html', 'utf8'), idiomaApp: 'otro', listo: () => window.__estado().on && /Inglés/.test(window.__estado().idioma) },
  { id: 'teams-menu', url: 'https://teams.live.com/v2/', ruta: /teams\.live\.com/, html: fs.readFileSync(__dirname + '/paginas/teams_viejo.html', 'utf8'), listo: () => window.__estado().on }
];
(async () => {
  await new Promise((r) => S.servidor.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + S.servidor.address().port;
  fs.rmSync('/tmp/perfil-3p', { recursive: true, force: true });
  fs.mkdirSync('/tmp/perfil-3p/Default', { recursive: true });
  fs.writeFileSync('/tmp/perfil-3p/Default/Preferences', JSON.stringify({ extensions: { ui: { developer_mode: true } } }));
  const ctx = await chromium.launchPersistentContext('/tmp/perfil-3p', { executablePath: '/usr/bin/google-chrome', headless: true, viewport: { width: 1100, height: 800 },
    args: ['--disable-extensions-except=' + EXT, '--load-extension=' + EXT] });
  for (const p of PLATAFORMAS) await ctx.route(p.ruta, (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: p.html }));
  await ctx.route(/^https:\/\/copiloto-app\.duckdns\.org\//, async (route) => { const rr = await route.fetch({ url: route.request().url().replace('https://copiloto-app.duckdns.org', base) }); route.fulfill({ response: rr }); });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 10000 });
  const extId = sw.url().split('/')[2];
  const panel = await ctx.newPage(); const errores = []; panel.on('pageerror', (e) => errores.push(e.message));
  await panel.addInitScript(() => { localStorage.setItem('copiloto.autoConsejos', '1'); localStorage.setItem('copiloto.autoConsejos', '1'); try { localStorage.setItem('copiloto.guia.vista', '1'); localStorage.setItem('copiloto.aviso.recordar', '1'); localStorage.setItem('copiloto.terminar.sinConfirmar', '1'); } catch (e) {} });
  await panel.goto('chrome-extension://' + extId + '/panel.html'); await panel.waitForTimeout(2000);
  let app = panel.frames().find((f) => /copiloto-app\.duckdns\.org/.test(f.url()));
  await app.evaluate(() => { const s = (k, v) => localStorage.setItem('copiloto.' + k, v); s('cuenta.email', 'jefe@gmail.com'); s('cuenta.hojaId', 'H'); s('cuenta.token', 'z'.repeat(48)); s('ia.proveedor', 'groq'); s('ia.clave', 'gsk_x'); s('pf.escenario', 'Venta'); s('pf.objetivo', 'Cerrar'); });

  for (const p of PLATAFORMAS.filter((x) => !process.env.SOLO || x.id === process.env.SOLO)) {
    const pg = await ctx.newPage(); await pg.goto(p.url); await pg.waitForTimeout(1200);
    await app.evaluate(([idi, cual]) => { localStorage.setItem('copiloto.idiomaReunion', idi); localStorage.setItem('copiloto.idiomaCual', cual); location.reload(); }, [p.idiomaApp || 'es', p.idiomaCual || 'en']); await panel.waitForTimeout(2500);
    app = panel.frames().find((f) => /copiloto-app\.duckdns\.org/.test(f.url()));
    const insignia = () => pg.evaluate(() => { const i = document.querySelector('[data-copiloto="insignia"]'); return i ? i.textContent : ''; });
    t(p.id, 'antes de Empezar, la insignia dice cómo empezar', (p.id === 'zoom' ? /Unirse al audio/ : /toca el ícono del Copiloto/).test(await insignia()), await insignia());
    // Empezar
    await app.evaluate(() => document.getElementById('btnEmpezar').click());
    if (p.id === 'zoom') {
      await pg.waitForTimeout(2500);
      t(p.id, 'sin audio, avisa «Unirse al audio»', /Unirse al audio/.test(await insignia()), await insignia());
      await pg.click('#btnAudio');      // esto lo hace la persona
    }
    if (p.id === 'zoom3') {
      await pg.waitForTimeout(3000);
      t(p.id, 'avisa que el micrófono está silenciado (sin quitar el silencio)', /micrófono está silenciado/.test(await insignia()) && await pg.evaluate(() => document.getElementById('btnMic').textContent === 'Activar audio'), await insignia());
    }
    const activo = await pg.waitForFunction(p.listo, null, { timeout: 40000 }).then(() => true).catch(() => false);
    if (/zoom/.test(p.id)) t(p.id, 'nunca toca los menús de audio o video', !(await pg.evaluate(() => window.__clics)).some((c) => /equivocado/.test(c)), await pg.evaluate(() => JSON.stringify(window.__clics)));
    if (/^zoom2/.test(p.id)) t(p.id, 'en la ventana del idioma elige ' + (p.idiomaApp === 'otro' ? 'Inglés' : 'Español'), (await pg.evaluate(() => window.__idiomaCC)) === (p.idiomaApp === 'otro' ? 'Inglés' : 'Español'), await pg.evaluate(() => window.__idiomaCC));
    const esperadoMeet = p.idiomaCual === 'it' ? 'Italiano' : (p.idiomaApp === 'otro' ? 'Inglés (Estados Unidos)' : 'Español (México)');
    if (/^meet/.test(p.id)) t(p.id, 'idioma de la reunión de Meet: ' + esperadoMeet, (await pg.evaluate(() => window.__idiomaMeet)) === esperadoMeet, await pg.evaluate(() => window.__idiomaMeet + ' ' + JSON.stringify(window.__clicsMeet || [])));
    if (/^zoom3/.test(p.id)) {
      const e = await pg.evaluate(() => window.__estado());
      const esp = p.idiomaCual === 'it' ? 'Italiano' : (p.idiomaApp === 'otro' ? 'Inglés' : 'Español');
      t(p.id, 'idioma de subtítulos de Zoom: ' + esp, e.idioma === esp, JSON.stringify(e));
      t(p.id, 'deja los menús cerrados', e.menus === 0, JSON.stringify(e));
    }
    if (p.id === 'teams-italiano') {
      const e = await pg.evaluate(() => window.__estado());
      t(p.id, 'pone Teams en Italiano (Italia)', e.idioma === 'Italiano (Italia)', JSON.stringify(e));
    }
    if (p.id === 'teams-ingles') {
      const e = await pg.evaluate(() => window.__estado());
      t(p.id, 'con «otro idioma», regresa Teams de Español a Inglés', e.idioma === 'Inglés (EE.UU.)', JSON.stringify(e));
      t(p.id, 'deja los menús cerrados', e.menusAbiertos === 0, JSON.stringify(e));
    }
    if (p.id === 'teams') {
      const e = await pg.evaluate(() => window.__estado());
      t(p.id, 'pone el idioma de la reunión en Español (México)', e.idioma === 'Español (México)', JSON.stringify(e));
      t(p.id, 'deja los menús cerrados', e.menusAbiertos === 0, JSON.stringify(e));
    }
    if (/^zoom2|^zoom3/.test(p.id)) t(p.id, 'abre «Más» una sola vez (sin ventanas repetidas)', (await pg.evaluate(() => window.__clics)).filter((c) => c === 'mas').length === 1, await pg.evaluate(() => JSON.stringify(window.__clics)));
    if (/zoom/.test(p.id) && !/^zoom3/.test(p.id)) t(p.id, 'responde solo la pregunta del idioma (Guardar)', (await pg.evaluate(() => window.__clics)).includes('guardar'), await pg.evaluate(() => JSON.stringify(window.__clics)));
    t(p.id, 'activa los subtítulos solo' + (/zoom[12]?$/.test(p.id) ? ' y abre la transcripción completa' : ''), activo, await pg.evaluate(() => window.__estado ? JSON.stringify(window.__estado()) : ''));
    // Conversación: el cliente dice algo importante, sigue en otra línea, y yo respondo
    if (p.id === 'zoom3') await pg.click('#btnMic');     // la persona activa su micrófono cuando quiere hablar
    await pg.evaluate(() => window.__decir('Carlos Ramos', 'Tenemos un presupuesto de 5000 soles al mes'));
    await pg.waitForTimeout(600);
    if (/zoom/.test(p.id)) await pg.evaluate(() => window.__decir('Carlos Ramos', 'y lo necesitamos para el viernes'));
    else await pg.evaluate(() => window.__completar('Tenemos un presupuesto de 5000 soles al mes y lo necesitamos para el viernes'));
    await pg.waitForTimeout(600);
    await pg.evaluate((yo) => window.__decir(yo, 'Perfecto, te envío la propuesta mañana'), p.dice || p.yo || 'arnols');
    await pg.waitForTimeout(4000);
    const turnos = await app.evaluate(() => document.getElementById('turnos').innerText);
    t(p.id, 'el nombre del cliente llega bien', /Carlos Ramos/.test(turnos), turnos);
    t(p.id, 'la continuación/frase completada llega con su nombre', /viernes/.test(turnos) && !/Participante/.test(turnos), turnos);
    if (/^meet/.test(p.id)) t(p.id, '«Tú» se cambia por mi nombre real', !/(^|\n)Tú\b/.test(turnos) && /arnols/.test(turnos), turnos);
    t(p.id, 'mi frase llega con mi nombre', turnos.includes(p.yo || 'arnols') && /propuesta mañana/.test(turnos), turnos);
    // Subtítulos invisibles: la llamada se ve completa, pero el copiloto los sigue leyendo (lo de arriba ya lo probó)
    const ocultos = async () => {
      for (const f of pg.frames()) {
        const r = await f.evaluate(() => { const e = document.querySelector('[data-copiloto-cc-oculto]'); if (!e) return null; const cs = getComputedStyle(e); return { pos: cs.position, clip: cs.clipPath, txt: (e.textContent || '').length }; }).catch(() => null);
        if (r) return r;
      }
      return null;
    };
    let oc = await ocultos();
    t(p.id, 'los subtítulos no se ven ni ocupan espacio (y siguen en la página)', !!oc && oc.pos === 'fixed' && /inset/.test(oc.clip) && oc.txt > 0, JSON.stringify(oc));
    await app.evaluate(() => { const c = document.getElementById('verSubs'); c.checked = true; c.dispatchEvent(new Event('change')); });
    await pg.waitForTimeout(2500);
    t(p.id, 'con «Ver los subtítulos» encendido, se vuelven a ver', !(await ocultos()));
    await app.evaluate(() => { const c = document.getElementById('verSubs'); c.checked = false; c.dispatchEvent(new Event('change')); });
    await pg.waitForTimeout(2500);
    t(p.id, 'al apagarlo, se ocultan otra vez', !!(await ocultos()));
    const ins = await insignia();
    t(p.id, 'insignia: leyendo subtítulos (2 personas) · los activé por ti', /leyendo subtítulos \(2 personas\)/.test(ins) && /activé por ti/.test(ins), ins);
    await pg.waitForTimeout(3000);
    const consejo = await app.evaluate(() => document.getElementById('consejo').innerText);
    t(p.id, 'llega el consejo', /Pregunta qué incluye ese presupuesto/.test(consejo), consejo);
    // Conversación larga: el encabezado con el nombre sale de la lista (Zoom solo dibuja lo visible)
    for (let i = 1; i <= 5; i++) {
      await pg.evaluate((i) => window.__decir('Carlos Ramos', 'Punto número ' + i + ' de la agenda'), i);
      await pg.waitForTimeout(400);
    }
    await pg.waitForTimeout(2500);
    const turnos2 = await app.evaluate(() => document.getElementById('turnos').innerText);
    t(p.id, 'conversación larga: todas las líneas con el nombre correcto', [1, 2, 3, 4, 5].every((i) => turnos2.includes('Punto número ' + i)) && !/Participante/.test(turnos2), turnos2);
    const veces = (turnos2.match(/Punto número 3 de la agenda/g) || []).length;
    t(p.id, 'sin líneas repetidas', veces === 1, 'aparece ' + veces + ' veces');
    await panel.screenshot({ path: '/tmp/tres_' + p.id + '_panel.png' });
    // Terminar y analizar
    await app.evaluate(() => document.getElementById('btnTerminar').click());
    const analizado = await app.waitForFunction(() => { const x = document.getElementById('panelAnalisis'); return x && !x.hidden && /presupuesto/i.test(x.innerText); }, null, { timeout: 20000 }).then(() => true).catch(() => false);
    t(p.id, 'Terminar y analizar guarda el análisis', analizado, await app.evaluate(() => { const x = document.getElementById('panelAnalisis'); return x ? x.innerText.slice(0, 300) : 'sin panel'; }));
    const fila = await (async () => { try { return sqlq("select origen || ' | ' || coalesce(titulo,'') from reuniones order by fecha desc limit 1"); } catch (e) { return 'db: ' + e.message; } })();
    t(p.id, 'queda en Mis reuniones (base de datos)', /Reunión de prueba|reuni/i.test(fila), fila);
    await pg.screenshot({ path: '/tmp/tres_' + p.id + '_reunion.png' });
    // Detener y limpiar para la siguiente plataforma
    await app.evaluate(() => { document.getElementById('btnEmpezar').click(); const b = document.getElementById('btnBorrar'); if (b) b.click(); });
    await panel.waitForTimeout(800);
    await app.evaluate(() => { try { const d = document.querySelector('dialog[open] button, .confirmar button'); if (d) d.click(); } catch (e) {} });
    await pg.close();
  }
  t('general', 'sin errores de JavaScript en el panel', !errores.length, errores);
  // Lo mismo que muestra Chrome en «Errores» de la extensión (chrome://extensions)
  const pe = await ctx.newPage(); await pe.goto('chrome://extensions/'); await pe.waitForTimeout(800);
  const info = await pe.evaluate((id) => new Promise((r) => chrome.developerPrivate.getExtensionInfo(id, (i) => r({ run: (i.runtimeErrors || []).map((e) => e.severity + ' | ' + e.message + ' | ' + e.source + ' | ' + (e.stackTrace || []).slice(0, 3).map((f) => f.url.split('/').pop() + ':' + f.lineNumber + ' ' + f.functionName).join(' < ')), man: (i.manifestErrors || []).map((e) => e.message) }))), extId).catch((e) => ({ run: ['no se pudo leer: ' + e.message], man: [] }));
  console.log('ERRORES CHROME:', JSON.stringify(info, null, 1));
  t('general', 'Chrome no muestra «Errores» en la extensión', !info.run.length && !info.man.length, JSON.stringify(info));
  await ctx.close();
  console.log('\n' + Object.keys(resultados).map((k) => k.toUpperCase() + '\n  ' + resultados[k].join('\n  ')).join('\n'));
  console.log('prueba_tres_plataformas: ' + ok + ' bien, ' + mal + ' mal'); process.exit(mal ? 1 : 0);
})();
