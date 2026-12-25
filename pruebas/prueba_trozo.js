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
  async function probar(guardado, elegido) {
    const pg = await (await b.newContext()).newPage();
    await pg.addInitScript(function (a) {
      if (a.g) localStorage.setItem('copiloto.trozo', a.g);
      if (a.e) localStorage.setItem('copiloto.trozo.elegido', '1');
      localStorage.setItem('copiloto.guia.vista', '1');
    }, { g: guardado, e: elegido });
    await pg.goto(base + '/'); await pg.waitForTimeout(500);
    const v = await pg.inputValue('#trozo'); await pg.close(); return v;
  }
  console.log('usuario nuevo →', await probar('', false), '(debe ser 10000)');
  console.log('tenía 5000 por defecto →', await probar('5000', false), '(debe ser 10000)');
  console.log('eligió 5000 a propósito →', await probar('5000', true), '(debe quedar 5000)');
  console.log('tenía 8000 →', await probar('8000', false), '(debe quedar 8000)');
  await b.close(); S.servidor.close(); process.exit(0);
})();
