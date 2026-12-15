// Copiloto de Reuniones - puente con la app de Android.
// 1) Dentro de la app: el micrófono lo maneja Android (sigue escuchando con la pantalla apagada o en otra app).
//    Se presenta a la página igual que el reconocimiento de voz de Chrome, así el resto de la app no cambia.
// 2) En Chrome del celular (?vincularApp=1): después de conectar Google, un botón pasa la cuenta a la app.
(function () {
  'use strict';
  var A = window.CopilotoAndroid;

  if (A) {
    // Dentro de la app: se escucha con el micrófono del celular y se ocultan las cosas que son solo de la computadora
    document.documentElement.classList.add('en-android');
    try { if (localStorage.getItem('copiloto.fuente') !== 'mic') localStorage.setItem('copiloto.fuente', 'mic'); } catch (e) {}
    var estilo = document.createElement('style');
    estilo.textContent = 'html.en-android #btnInstalar, html.en-android #avisoExt, html.en-android #gExtCaja, html.en-android #gExtOk,' +
      ' html.en-android label:has(> #fuente), html.en-android .solo-escritorio { display: none !important; }';
    document.head.appendChild(estilo);
    var actual = null;
    var NativoSR = function () {
      this.lang = 'es-PE'; this.continuous = true; this.interimResults = true;
      this.onstart = null; this.onresult = null; this.onerror = null; this.onend = null; this.onaudiostart = null;
      this._res = []; this._vivo = false;
    };
    NativoSR.prototype.start = function () {
      actual = this; this._res = [];
      try { A.empezar(String(this.lang || 'es-PE')); } catch (e) {}
    };
    NativoSR.prototype.stop = NativoSR.prototype.abort = function () {
      var yo = this;
      // Si enseguida se crea otro (reinicio), Android sigue escuchando; si no, se detiene de verdad
      setTimeout(function () { if (actual === yo) { actual = null; try { A.detener(); } catch (e) {} } }, 400);
      if (yo._vivo) { yo._vivo = false; setTimeout(function () { if (yo.onend) yo.onend(); }, 0); }
    };
    var evento = function (r) {
      var results = r._res.map(function (x) { var a = [{ transcript: x.t, confidence: 0.9 }]; a.isFinal = x.f; return a; });
      return { resultIndex: 0, results: results };
    };
    // Android llama aquí: { tipo: 'inicio' | 'parcial' | 'final' | 'fin' | 'error', texto, error }
    window.__copilotoVoz = function (ev) {
      var r = actual;
      if (!r || !ev) return;
      if (ev.tipo === 'inicio') {
        if (r._vivo) return;
        r._vivo = true; r._res = [];
        if (r.onaudiostart) r.onaudiostart();
        if (r.onstart) r.onstart();
      } else if (ev.tipo === 'parcial' || ev.tipo === 'final') {
        if (!r._vivo) { r._vivo = true; if (r.onstart) r.onstart(); }
        r._res = [{ t: String(ev.texto || ''), f: ev.tipo === 'final' }];
        if (r.onresult) r.onresult(evento(r));
      } else if (ev.tipo === 'fin') {
        if (!r._vivo) return;
        r._vivo = false;
        if (r.onend) r.onend();
        r._res = [];
      } else if (ev.tipo === 'error') {
        if (r.onerror) r.onerror({ error: ev.error || 'network' });
      }
    };
    window.SpeechRecognition = window.webkitSpeechRecognition = NativoSR;
    window.copilotoAndroid = { avisarConsejo: function (t) { try { A.consejo(String(t || '').slice(0, 600)); } catch (e) {} } };
    return;
  }

  // ---------- En Chrome del celular: pasar la cuenta a la app ----------
  var pide = /[?&]vincularApp=1/.test(location.search);
  try { if (pide) sessionStorage.setItem('copiloto.vincularApp', '1'); else pide = sessionStorage.getItem('copiloto.vincularApp') === '1'; } catch (e) {}
  if (!pide) return;
  function enlace() {
    var datos = {};
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf('copiloto.') === 0) { var v = localStorage.getItem(k); if (v !== null && v.length < 3000) datos[k] = v; }
    }
    var b64 = btoa(unescape(encodeURIComponent(JSON.stringify(datos)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return 'intent://vincular?d=' + b64 + '#Intent;scheme=copiloto;package=pe.copiloto.reuniones;end';
  }
  var ultimo = null;
  function pintar() {
    var conectado = !!(localStorage.getItem('copiloto.cuenta.token') && localStorage.getItem('copiloto.cuenta.email'));
    if (ultimo === conectado && document.getElementById('cajaVincularApp')) return;
    ultimo = conectado;
    var caja = document.getElementById('cajaVincularApp');
    if (!caja) {
      caja = document.createElement('div'); caja.id = 'cajaVincularApp';
      caja.style.cssText = 'position:sticky;top:0;z-index:50;margin:0 0 12px;padding:14px;border-radius:12px;background:#0f766e;color:#fff;font:15px/1.4 system-ui,sans-serif;text-align:center';
      document.body.insertBefore(caja, document.body.firstChild);
    }
    caja.replaceChildren();
    if (!conectado) { caja.textContent = '📱 Conecta tu cuenta de Google aquí (toca «Conectar Google»). Después aparecerá el botón para volver a la app.'; return; }
    var t = document.createElement('div'); t.textContent = '✓ Cuenta conectada. Toca el botón para pasarla a la app del Copiloto:'; t.style.marginBottom = '10px';
    var a = document.createElement('a'); a.href = enlace(); a.textContent = '📱 Abrir en la app del Copiloto';
    a.style.cssText = 'display:inline-block;padding:12px 18px;border-radius:10px;background:#fff;color:#0f766e;font-weight:700;text-decoration:none';
    caja.appendChild(t); caja.appendChild(a);
  }
  var iniciar = function () { pintar(); setInterval(pintar, 1500); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
