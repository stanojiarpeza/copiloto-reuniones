// Copiloto de Reuniones - lector de subtítulos (Meet, Zoom web, Teams web)
// Lee "quién habla + qué dice" de los subtítulos de la reunión y lo manda al Copiloto.
// Cada plataforma tiene su lector: primero busca la estructura conocida y, si cambió, usa una búsqueda general.
(() => {
  'use strict';
  // La copia más nueva siempre toma el control y la anterior se apaga sola. Así, al actualizar la extensión
  // con la reunión abierta, sigue transcribiendo sin recargar la página (antes la copia vieja se quedaba
  // «viva» pero sin poder recibir «Empezar»).
  const MI_TOKEN = Date.now().toString(36) + Math.random().toString(36).slice(2);
  window.__copilotoSubtitulosToken = MI_TOKEN;

  // Si quedó la insignia de una copia anterior (la extensión se actualizó con la reunión abierta), se quita
  if (window === window.top) document.querySelectorAll('[data-copiloto="insignia"]').forEach((n) => n.remove());
  const vivo = () => { if (window.__copilotoSubtitulosToken !== MI_TOKEN) return false; try { return !!chrome.runtime.id; } catch (e) { return false; } };

  const host = location.hostname;
  const PLATAFORMA = host.includes('meet.google') ? 'meet' : (host.includes('zoom') ? 'zoom' : 'teams');
  const NOMBRE_PLATAFORMA = { meet: 'Meet', zoom: 'Zoom', teams: 'Teams' }[PLATAFORMA];
  const ES_ARRIBA = window === window.top;

  const limpio = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  // Un nombre: corto y sin terminar en signo de frase. Puede terminar en inicial con punto ("stanoji arnols P. Z.")
  const pareceNombre = (s) => !!s && s.length <= 60 && s.split(' ').length <= 6 && !/[?!]$/.test(s) && (!/\.$/.test(s) || /(^|\s)\p{L}\.$/u.test(s));

  const ids = new WeakMap();
  const nombrePorHora = new Map();   // Zoom: hora de la línea -> quién la dijo
  let contador = 0;
  const idDe = (el) => { if (!ids.has(el)) ids.set(el, PLATAFORMA + '-' + Date.now().toString(36) + '-' + (++contador)); return ids.get(el); };

  /* ---------------- LECTORES ---------------- */

  function regionMeet() {
    return document.querySelector(
      '[role="region"][aria-label*="ubt" i], [role="region"][aria-label*="aption" i], [role="region"][aria-label*="egend" i]'
    );
  }

  // Como se activan los subtitulos en cada plataforma (lo muestra la insignia)
  const COMO_ACTIVAR = {
    meet: 'toca el botón CC (abajo)',
    zoom: 'toca «Mostrar subtítulos» (abajo)',
    teams: 'toca Más (···) → Idioma y voz → Subtítulos en directo'
  };
  let sinNombre = false;

  /* ---------------- SUBTÍTULOS AUTOMÁTICOS EN MEET ----------------
     Mientras el Copiloto escucha con subtítulos, la app avisa cada pocos segundos. Si en Meet los
     subtítulos están apagados, la extensión toca el botón CC por la persona (pocas veces, sin insistir). */
  let escuchaHasta = 0;            // hasta cuándo vale el último aviso de "estoy escuchando"
  let ccIntentos = 0, ccUltimo = 0, ccActivadoPorMi = false;
  function botonCCMeet() {
    const botones = Array.from(document.querySelectorAll('button[aria-label]'));
    const esCC = (b) => /subt[ií]tulo|caption/i.test(b.getAttribute('aria-label') || '');
    return botones.find((b) => esCC(b) && b.getAttribute('aria-pressed') === 'false') ||
      botones.find((b) => esCC(b) && b.getAttribute('aria-pressed') === null && /\b(activar|turn on|mostrar|show)\b/i.test(b.getAttribute('aria-label')));
  }
  /* ---------------- IDIOMA DE LOS SUBTÍTULOS (Meet, Zoom y Teams) ----------------
     El Copiloto manda: «es» (Todos hablan español), «otro:it» (otro idioma: inglés, italiano…) o «varios». */
  const IDIOMAS = {
    es: { palabras: ['espanol', 'spanish'], pref: /mexico|latin/, pref2: /espana|spain/ },
    en: { palabras: ['ingles', 'english'], pref: /estados unidos|ee ?uu|united states|\bus\b/ },
    it: { palabras: ['italiano', 'italian'], pref: /italia|italy/ },
    pt: { palabras: ['portugues', 'portuguese'], pref: /brasil|brazil/ },
    fr: { palabras: ['frances', 'french'], pref: /francia|france/, evita: /canad/ },
    de: { palabras: ['aleman', 'german'], pref: /alemania|germany/, evita: /suiza|switzerland/ }
  };
  const sinTildes = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[.()]/g, ' ').replace(/\s+/g, ' ').trim();
  function objetivoIdioma() {
    if (/^es/i.test(idiomaApp)) return 'es';
    const m = String(idiomaApp).match(/^otro(?::([a-z]{2}))?/i);
    return m ? ((m[1] || 'en').toLowerCase()) : '';
  }
  // ¿El texto (ej. «Idioma hablado de la reunión Inglés (EE.UU.)») menciona ese idioma?
  const mencionaIdioma = (texto, code) => { const t = ' ' + sinTildes(texto) + ' '; return (IDIOMAS[code] || IDIOMAS.en).palabras.some((w) => t.includes(' ' + w)); };
  // De una lista de opciones, la mejor para ese idioma (Español → México; Francés → Francia, no Canadá…)
  function opcionIdioma(opciones, code, txt) {
    const I = IDIOMAS[code] || IDIOMAS.en;
    const candidatas = opciones.filter((o) => I.palabras.some((w) => sinTildes(txt(o)).startsWith(w)));
    const ok = candidatas.filter((o) => !(I.evita && I.evita.test(sinTildes(txt(o)))));
    return ok.find((o) => I.pref && I.pref.test(sinTildes(txt(o)))) || ok.find((o) => I.pref2 && I.pref2.test(sinTildes(txt(o)))) || ok[0] || candidatas[0] || null;
  }

  // Idioma de la reunión en Meet: selector «Idioma de la reunión» junto a los subtítulos.
  //  «Todos hablan español» → Español.  «Todos hablan otro idioma» → Inglés (si quedó en español).  «Varios» → no se toca.
  let meetIdiomaListo = false, meetIdiomaIntentos = 0, meetIdiomaOcupado = false, meetIdiomaUltimo = 0;
  async function idiomaMeet() {
    const objetivo = objetivoIdioma();
    if (meetIdiomaListo || meetIdiomaOcupado || meetIdiomaIntentos >= 3 || !objetivo || Date.now() - meetIdiomaUltimo < 5000) return;
    const combo = Array.from(document.querySelectorAll('[role="combobox"]')).find((c) => visible(c) && !c.closest('[role="dialog"]') &&
      /^(idioma de la reuni[oó]n|meeting language|idioma de los subt[ií]tulos|caption language)/i.test(limpio(c.getAttribute('aria-label') || c.textContent)));
    if (!combo) return;
    if (mencionaIdioma(combo.textContent, objetivo)) { meetIdiomaListo = true; return; }
    meetIdiomaOcupado = true; meetIdiomaIntentos++; meetIdiomaUltimo = Date.now();
    try {
      await tocarYEsperar(combo, 900);
      const ops = Array.from(document.querySelectorAll('[role="option"], [role="menuitemradio"], li')).filter((o) => o.isConnected);
      const elegido = opcionIdioma(ops, objetivo, (o) => limpio(o.getAttribute('aria-label') || o.textContent).replace(/^(language|check)\s+/i, ''));
      if (elegido) {
        try { elegido.scrollIntoView({ block: 'center' }); } catch (e) { /* nada */ }
        await tocarYEsperar(elegido, 1000);
        // Si Meet pide confirmar el cambio de idioma
        const dlg = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"]')).find((d) => visible(d) && /idioma|language/i.test(d.textContent || ''));
        const ok = dlg && Array.from(dlg.querySelectorAll('button')).find((b) => visible(b) && /^(confirmar|confirm|cambiar|change|aceptar|ok|actualizar|update)$/i.test(etiqueta(b)));
        if (ok) await tocarYEsperar(ok, 800);
        meetIdiomaListo = true;
      } else cerrarMenus();
    } finally { meetIdiomaOcupado = false; }
  }

  /* ---------------- SUBTÍTULOS INVISIBLES ----------------
     Mientras el Copiloto escucha, los subtítulos de la plataforma no se ven ni ocupan espacio (la llamada se ve
     completa), pero siguen en la página, en su sitio y del mismo tamaño, para que el Copiloto los lea.
     Se apaga en el Copiloto: Ajustes → «Ver los subtítulos dentro de la reunión». */
  let ocultarCC = true;
  const ATR_OCULTO = 'data-copiloto-cc-oculto';
  function estiloOcultar() {
    if (document.getElementById('copiloto-estilo-cc')) return;
    const st = document.createElement('style');
    st.id = 'copiloto-estilo-cc';
    st.textContent = '[' + ATR_OCULTO + ']{position:fixed!important;left:0!important;right:auto!important;top:auto!important;bottom:0!important;' +
      'width:min(900px,100vw)!important;margin:0!important;transform:none!important;clip-path:inset(100%)!important;pointer-events:none!important;}';
    (document.head || document.documentElement).appendChild(st);
  }
  function cajaSubtitulos() {
    let el = null;
    if (PLATAFORMA === 'meet') el = regionMeet();
    else if (PLATAFORMA === 'teams') el = document.querySelector('[data-tid="closed-caption-renderer-wrapper"], #closed-captions-renderer, [data-tid="closed-caption-v2-virtual-list-content"]');
    else if (PLATAFORMA === 'zoom') el = document.querySelector('#live-transcription-subtitle, .live-transcription-subtitle__box');
    if (!el) return null;
    // Sube mientras el contenedor de arriba no muestre nada más (así se libera todo el espacio de los subtítulos)
    for (let i = 0; i < 4; i++) {
      const p = el.parentElement;
      if (!p || p === document.body || p === document.documentElement) break;
      const otros = Array.from(p.children).filter((c) => c !== el && c.tagName !== 'STYLE' && c.tagName !== 'SCRIPT' &&
        (limpio(c.textContent) || c.querySelector('img, video, canvas, button, [role="button"]')));
      if (otros.length) break;
      el = p;
    }
    return el;
  }
  function aplicarOcultar() {
    const activo = ocultarCC && Date.now() < escuchaHasta;
    const marcados = document.querySelectorAll('[' + ATR_OCULTO + ']');
    if (!activo) { marcados.forEach((x) => x.removeAttribute(ATR_OCULTO)); return; }
    const caja = cajaSubtitulos();
    marcados.forEach((x) => { if (x !== caja) x.removeAttribute(ATR_OCULTO); });
    if (caja && !caja.hasAttribute(ATR_OCULTO)) { estiloOcultar(); caja.setAttribute(ATR_OCULTO, ''); }
  }

  function asegurarCC() {
    if (PLATAFORMA !== 'meet') return asegurarCCOtros();
    if (!ES_ARRIBA) return;
    if (!(escuchaHasta > Date.now())) return;
    if (regionMeet()) { ccIntentos = 0; idiomaMeet(); return; }
    if (Date.now() - ccUltimo < 6000 || ccIntentos >= 5) return;
    const b = botonCCMeet();
    if (!b) return;                // todavía no entra a la llamada
    ccUltimo = Date.now(); ccIntentos++;
    tocarBoton(b);
    // Si en 2,5 s no aparecen los subtítulos, prueba el atajo de teclado de Meet ("c")
    setTimeout(() => {
      if (regionMeet()) { ccActivadoPorMi = true; pintarInsignia(); return; }
      atajoC();
      setTimeout(() => { if (regionMeet()) { ccActivadoPorMi = true; pintarInsignia(); } }, 2000);
    }, 2500);
  }
  /* ---------------- SUBTÍTULOS AUTOMÁTICOS EN ZOOM Y TEAMS ----------------
     Igual que en Meet: al tocar «Empezar», la extensión busca los botones por su nombre visible
     (español o inglés) y los toca por la persona. En Zoom además abre la «Transcripción completa»,
     que es donde Zoom muestra el nombre de quien habla. Pocos intentos, sin insistir. */
  const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
  const visible = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0';
  };
  const etiqueta = (el) => limpio(el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent);
  const CLICABLES = 'button, [role="button"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="option"], [role="tab"], a, li';
  function buscarBoton(re, excluir) {
    return Array.from(document.querySelectorAll(CLICABLES)).find((el) => {
      const e = etiqueta(el);
      return e && e.length <= 70 && re.test(e) && !(excluir && excluir.test(e)) && visible(el) &&
        !el.disabled && el.getAttribute('aria-disabled') !== 'true';
    }) || null;
  }
  // Botón «Más» de la barra de la reunión (abajo). Zoom lo llama a veces «Más controles de la reunión», etc.
  function botonMas() {
    const alto = window.innerHeight || 800;
    const abajo = Array.from(document.querySelectorAll('button, [role="button"]'))
      .filter((el) => visible(el) && el.getBoundingClientRect().top > alto * 0.6);   // solo la barra de abajo, no el menú de la web de Zoom
    const exacto = (x) => /^(m[aá]s|more|···|\.\.\.|…)$/i.test(x);
    // 1) El que dice exactamente «Más» (en su texto visible o en su nombre)
    const a = abajo.find((el) => exacto(limpio(el.textContent)) || exacto(limpio(el.getAttribute('aria-label') || '')));
    if (a) return a;
    // 2) «Más controles de la reunión»… pero nunca las flechitas de audio, video, participantes, chat, etc.
    const OTRO = /audio|micr[oó]fono|microphone|v[ií]deo|c[aá]mara|camera|participant|chat|compart|share|reac|seguridad|security|grabar|record/i;
    return abajo.find((el) => { const e = etiqueta(el); return e && e.length <= 60 && /^(more|m[aá]s)\b/i.test(e) && !OTRO.test(e); }) || null;
  }
  function cerrarMenus() {
    try {
      const op = { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true, composed: true };
      const d = document.activeElement || document.body;
      d.dispatchEvent(new KeyboardEvent('keydown', op)); d.dispatchEvent(new KeyboardEvent('keyup', op));
    } catch (e) { /* nada */ }
  }
  const OCULTAR = /\b(hide|ocultar|desactivar|turn off|stop|detener|apagar)\b/i;

  // Activos si ya hay texto, o si el botón ya dice «Ocultar subtítulos» (antes de que alguien hable no hay texto)
  const zoomSubtitulosActivos = () => !!document.querySelector('.lt-full-transcript__item, #live-transcription-subtitle, .live-transcription-subtitle__box, [class*="live-transcription-subtitle"]') ||
    !!buscarBoton(/^(hide captions?|ocultar (los )?subt[ií]tulos)$/i);
  const zoomTranscripcionAbierta = () => !!document.querySelector('.lt-full-transcript__item') ||
    Array.from(document.querySelectorAll('.lt-full-transcript, [class*="full-transcript"]')).some(visible);
  const teamsSubtitulosActivos = () => Array.from(document.querySelectorAll('[data-tid="closed-caption-text"], [data-tid="closed-caption-renderer-wrapper"], [data-tid="closed-caption-v2-virtual-list-content"], #closed-captions-renderer')).some((x) => visible(x) || !!x.textContent.trim());

  const RE = {
    zoomMostrar: /^(show captions|mostrar subt[ií]tulos|captions|subt[ií]tulos|cc|closed caption|live transcript|transcripci[oó]n en (vivo|directo))$/i,
    zoomMostrarMenu: /^(show captions?|mostrar (los )?subt[ií]tulos)$/i,
    zoomOpcionesCC: /(caption|subt[ií]tulo|transcript|transcripci[oó]n).*(option|opci[oó]n|opciones|setting|configuraci[oó]n|more|m[aá]s|arrow|flecha|men[uú])|(option|opci[oó]n|opciones|more|m[aá]s|arrow|flecha|men[uú]).*(caption|subt[ií]tulo)/i,
    zoomVerTodo: /(view|show|ver|mostrar) (the )?(la )?(full|completa)? ?transcri(pt|pci[oó]n)( completa)?|^(full transcript|transcripci[oó]n completa)$/i,
    mas: /^(more|m[aá]s|more actions|m[aá]s acciones|more options|m[aá]s opciones|\.\.\.|···|…)$/i,
    menuSubtitulos: /^(captions|subt[ií]tulos|captions and translation|subt[ií]tulos y traducci[oó]n)$/i,
    teamsIdioma: /^(language and speech|idioma y voz|idioma y habla|lenguaje y voz)$/i,
    teamsDirecto: /(turn on|show|start) live captions|(activar|mostrar|iniciar) (los )?subt[ií]tulos (en directo|en vivo|en tiempo real)|^(live captions|subt[ií]tulos en directo|subt[ií]tulos en vivo)$/i,
    zoomMicApagado: /^(unmute|activar (el )?(audio|micr[oó]fono|sonido)|reactivar (el )?(audio|sonido)|anular (el )?silencio|quitar (el )?silencio|desactivar silencio)( mi micr[oó]fono)?/i,
    zoomAudio: /^(join audio( by computer)?|join with computer audio|unirse al audio( por computadora)?|unirse con el audio de la computadora|conectar (el )?audio|unirse al audio de la computadora)$/i
  };

  let ccOcupado = false;
  // Algunos botones (menús de Teams/Zoom) se abren con el «pointerdown» y se vuelven a cerrar con el «click»:
  // primero se prueba un clic simple; si no cambió nada en la página, se prueba el toque completo del mouse.
  const menuAbierto = () => Array.from(document.querySelectorAll('[role="menu"], [role="menuitem"], [role="menuitemcheckbox"], [role="dialog"], [role="listbox"]')).some(visible);
  async function tocarYEsperar(b, ms) {
    if (!b) return false;
    const foto = () => [menuAbierto(), b.getAttribute('aria-expanded'), b.getAttribute('aria-pressed'), b.getAttribute('aria-checked'), b.getAttribute('data-tid'), etiqueta(b), b.isConnected,
      PLATAFORMA === 'meet' ? false : subtitulosOtros(), (document.body && document.body.innerText || '').length].join('|');
    const antes = foto();
    try { b.click(); } catch (e) { /* nada */ }
    await esperar(500);
    const cambio = foto() !== antes;
    if (!cambio) tocarBoton(b);
    await esperar(ms || 900);
    return true;
  }

  // La primera vez, Zoom pregunta el idioma de los subtítulos («Establecer el idioma…» → Guardar)
  async function confirmarIdiomaZoom() {
    const dlg = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"], .zm-modal, [class*="modal"], [class*="dialog"]'))
      .find((d) => visible(d) && /idioma de (los )?subt[ií]tulos|caption language|language for captions|subtitle language|idioma de la reuni[oó]n|speaking language|idioma hablado/i.test(d.textContent || ''));
    if (!dlg) return false;
    // Antes de Guardar, el idioma correcto según el Copiloto: «Todos hablan español» → Español; «otro idioma» → Inglés
    const objetivo = objetivoIdioma();
    if (objetivo) {
      const sel = dlg.querySelector('select');
      if (sel) {
        const op = opcionIdioma(Array.from(sel.options), objetivo, (o) => limpio(o.textContent));
        if (op && sel.value !== op.value) { sel.value = op.value; sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })); await esperar(400); }
      } else {
        const combo = Array.from(dlg.querySelectorAll('[role="combobox"], [aria-haspopup="listbox"], [aria-haspopup="true"], button')).find((b) => visible(b) && Object.keys(IDIOMAS).some((k) => mencionaIdioma(etiqueta(b), k)));
        if (combo && !mencionaIdioma(etiqueta(combo), objetivo)) {
          await tocarYEsperar(combo, 700);
          const op = opcionIdioma(Array.from(document.querySelectorAll('[role="option"], [role="menuitem"], [role="menuitemradio"], li')).filter(visible), objetivo, (o) => limpio(o.textContent));
          if (op) await tocarYEsperar(op, 700); else cerrarMenus();
        }
      }
    }
    const btn = Array.from(dlg.querySelectorAll('button, [role="button"]')).find((b) => visible(b) && /^(guardar|save|aceptar|ok|confirmar|confirm|listo|done|iniciar|start)$/i.test(etiqueta(b)));
    if (!btn) return false;
    tocarBoton(btn); await esperar(1200); return true;
  }

  let zoomSinTranscripcion = false;
  let idiomaApp = '';
  // La flechita ^ pegada al botón «Ocultar subtítulos» (Zoom no le pone un nombre claro): se busca por su posición
  function flechitaSubtitulos() {
    const cc = buscarBoton(/^(hide captions?|ocultar (los )?subt[ií]tulos)$/i);
    if (!cc) return null;
    const r = cc.getBoundingClientRect();
    let mejor = null, dist = 1e9;
    // a veces la flechita está DENTRO del mismo bloque del botón
    const dentro = Array.from(cc.querySelectorAll('button, [role="button"]')).find((b) => visible(b) && b.getBoundingClientRect().width <= 60);
    if (dentro) return dentro;
    let caja = cc.parentElement;
    for (let nivel = 0; caja && nivel < 3; nivel++, caja = caja.parentElement) {
      Array.from(caja.querySelectorAll('button, [role="button"]')).forEach((b) => {
        if (b === cc || b.contains(cc) || !visible(b)) return;
        const rb = b.getBoundingClientRect();
        if (rb.width > 60 || Math.abs((rb.top + rb.height / 2) - (r.top + r.height / 2)) > r.height * 1.5) return;   // pequeña y a la altura del botón
        // distancia horizontal (0 si se superpone con el botón, como la ^ de Zoom que va en la esquina)
        const d = rb.left > r.right ? rb.left - r.right : (rb.right < r.left ? r.left - rb.right : 0);
        if (d < 40 && d < dist) { dist = d; mejor = b; }
      });
      if (mejor) break;
    }
    return mejor;
  }

  // Idioma de los subtítulos de Zoom (flechita ^ de «Ocultar subtítulos» → «Idioma de subtítulos: Español ›» → lista)
  //  «Todos hablan español» → Español.  «Todos hablan otro idioma» → Inglés (si quedó en español).  «Varios» → no se toca.
  let zoomIdiomaListo = false, zoomIdiomaIntentos = 0;
  function filaIdiomaZoom() {
    return Array.from(document.querySelectorAll('[role="menuitem"], [role="button"], button, li, a, div'))
      .filter((x) => visible(x) && /^(idioma de (los )?subt[ií]tulos|caption language|subtitle language|language of captions)\s*:?/i.test(limpio(x.textContent)) && limpio(x.textContent).length < 60)
      .sort((a, b) => limpio(a.textContent).length - limpio(b.textContent).length)[0] || null;
  }
  async function idiomaZoom() {
    const objetivo = objetivoIdioma();
    if (zoomIdiomaListo || zoomIdiomaIntentos >= 3 || !objetivo || !zoomSubtitulosActivos()) return;
    const flecha = flechitaSubtitulos() || buscarBoton(/^(more options for captions|m[aá]s opciones (de|para) (los )?subt[ií]tulos)/i);
    if (!flecha) return;
    zoomIdiomaIntentos++;
    let fila = filaIdiomaZoom();
    if (!fila) { await tocarYEsperar(flecha, 800); fila = filaIdiomaZoom(); }
    if (!fila) { cerrarMenus(); return; }
    const actual = limpio(fila.textContent).replace(/^.*?:\s*/, '');
    if (mencionaIdioma(actual, objetivo)) { zoomIdiomaListo = true; cerrarMenus(); return; }
    await tocarYEsperar(fila, 800);
    const op = opcionIdioma(Array.from(document.querySelectorAll('.dropdown-item, [role="menuitemradio"], [role="option"], [role="menuitem"], li')), objetivo, (o) => limpio(o.textContent));
    if (!op) { cerrarMenus(); cerrarMenus(); return; }
    try { op.scrollIntoView({ block: 'center' }); } catch (e) { /* nada */ }
    await tocarYEsperar(op, 1000);
    await confirmarIdiomaZoom();      // por si Zoom pide confirmar
    zoomIdiomaListo = true;
    cerrarMenus();
  }

  async function activarZoom() {
    await confirmarIdiomaZoom();
    if (!zoomSubtitulosActivos()) {
      // a) Botón de la barra («Mostrar subtítulos» / «Subtítulos»)
      await tocarYEsperar(buscarBoton(RE.zoomMostrar, OCULTAR), 1200);
      await confirmarIdiomaZoom();
      // b) Si abrió un menú, la opción «Mostrar subtítulos»
      if (!zoomSubtitulosActivos()) { await tocarYEsperar(buscarBoton(RE.zoomMostrarMenu, OCULTAR), 1200); await confirmarIdiomaZoom(); }
      // c) Pantalla chica: Más → Subtítulos → Mostrar subtítulos
      if (!zoomSubtitulosActivos()) {
        if (await tocarYEsperar(botonMas(), 800)) {
          await tocarYEsperar(buscarBoton(RE.menuSubtitulos, OCULTAR), 800);
          if (!(await tocarYEsperar(buscarBoton(RE.zoomMostrarMenu, OCULTAR), 1200))) cerrarMenus();
          await confirmarIdiomaZoom();
        }
      }
    }
    // d) Transcripción completa (trae los nombres): está en la flechita ^ junto a «Ocultar subtítulos»
    if (zoomSubtitulosActivos() && !zoomTranscripcionAbierta()) {
      let ver = buscarBoton(RE.zoomVerTodo, OCULTAR);
      if (!ver && await tocarYEsperar(flechitaSubtitulos() || buscarBoton(RE.zoomOpcionesCC, OCULTAR), 900)) ver = buscarBoton(RE.zoomVerTodo, OCULTAR);
      if (ver) await tocarYEsperar(ver, 1200);
      else {
        // Esta cuenta de Zoom no ofrece la transcripción completa: no se vuelve a abrir el menú.
        // Los nombres se sacan de la foto o las iniciales del subtítulo.
        zoomSinTranscripcion = true;
        cerrarMenus();
      }
    }
    // e) Idioma de los subtítulos según el Copiloto
    if (zoomSubtitulosActivos()) await idiomaZoom();
  }

  // Teams: botón «Subtítulos» de la barra (closed-captions-button; con «-on» cuando están prendidos)
  const teamsBotonCC = () => document.querySelector('#closed-captions-button, [data-tid^="closed-captions-button"]');
  const teamsCCPrendido = () => { const b = teamsBotonCC(); return !!b && /-on$/.test(b.getAttribute('data-tid') || ''); };

  // Idioma hablado de la reunión: Teams viene en inglés y transcribe mal el español.
  // Si en el Copiloto eligieron «Todos hablan español», se cambia a Español una vez por reunión.
  let teamsIdiomaListo = false, teamsIdiomaIntentos = 0;
  // Qué idioma debe tener Teams según lo elegido en el Copiloto:
  //  «Todos hablan español» → Español.  «Todos hablan otro idioma» → Inglés (si Teams quedó en español).  «Varios» → no se toca.
  const objetivoTeams = () => objetivoIdioma();
  async function idiomaTeams() {
    const objetivo = objetivoTeams();
    if (teamsIdiomaListo || teamsIdiomaIntentos >= 3 || !objetivo) return;
    const mas = document.querySelector('#closed-captions-overflow-menu-button, [data-tid="closed-captions-overflow-menu-button"]');
    if (!mas || !visible(mas)) return;
    teamsIdiomaIntentos++;
    await tocarYEsperar(mas, 700);
    await tocarYEsperar(document.querySelector('[data-tid="closed-captions-settings-menu-trigger-button"]'), 700);
    const fila = document.querySelector('[data-tid="captions-settings-redesign-spoken-language"]');
    if (!fila) { cerrarMenus(); cerrarMenus(); return; }
    const actual = limpio(fila.textContent || '').replace(/^(idioma hablado de la reuni[oó]n|meeting spoken language)\s*/i, '');
    if (mencionaIdioma(actual, objetivo)) { teamsIdiomaListo = true; cerrarMenus(); cerrarMenus(); return; }
    await tocarYEsperar(fila, 900);
    const elegido = opcionIdioma(Array.from(document.querySelectorAll('[role="menuitemradio"], [role="menuitem"], [role="option"], li')), objetivo, (x) => limpio(x.textContent));
    if (!elegido) { cerrarMenus(); cerrarMenus(); cerrarMenus(); return; }
    try { elegido.scrollIntoView({ block: 'center' }); } catch (e) { /* nada */ }
    await tocarYEsperar(elegido, 1000);
    // Si Teams pide confirmar el cambio
    const dlg = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"]')).find(visible);
    const ok = dlg && Array.from(dlg.querySelectorAll('button, [role="button"]')).find((b) => visible(b) && /^(confirmar|confirm|actualizar|update|aceptar|ok|cambiar|change|guardar|save)$/i.test(etiqueta(b)));
    if (ok) await tocarYEsperar(ok, 1000);
    teamsIdiomaListo = true;
    cerrarMenus();
  }

  async function activarTeams() {
    if (!teamsSubtitulosActivos() && teamsBotonCC() && !teamsCCPrendido()) {
      await tocarYEsperar(teamsBotonCC(), 1500);   // el botón «Subtítulos» de la barra
    }
    if (teamsSubtitulosActivos() || teamsCCPrendido()) { await idiomaTeams(); return; }
    const mas = document.querySelector('#callingButtons-showMoreBtn, [data-tid="callingButtons-showMoreBtn"], [data-inp="callingButtons-showMoreBtn"]');
    if (!(await tocarYEsperar(visible(mas) ? mas : buscarBoton(RE.mas), 900))) return;
    let directo = buscarBoton(RE.teamsDirecto, OCULTAR);
    if (!directo && await tocarYEsperar(buscarBoton(RE.teamsIdioma), 900)) directo = buscarBoton(RE.teamsDirecto, OCULTAR);
    if (directo) await tocarYEsperar(directo, 1500); else cerrarMenus();
  }

  const listoOtros = () => PLATAFORMA === 'zoom' ? (zoomSubtitulosActivos() && (zoomTranscripcionAbierta() || zoomSinTranscripcion) && (zoomIdiomaListo || zoomIdiomaIntentos >= 3 || !objetivoIdioma()))
    : ((teamsSubtitulosActivos() || teamsCCPrendido()) && (teamsIdiomaListo || teamsIdiomaIntentos >= 3 || !objetivoTeams()));
  const subtitulosOtros = () => PLATAFORMA === 'zoom' ? zoomSubtitulosActivos() : teamsSubtitulosActivos();
  function asegurarCCOtros() {
    if (!(escuchaHasta > Date.now()) || ccOcupado) return;
    if (listoOtros()) {
      ccIntentos = 0;
      // Si la reunión está dentro de un marco (Zoom Workplace), avisa a la página de arriba para que no diga «activando…»
      if (!ES_ARRIBA) { try { window.top.postMessage({ copilotoSubtitulosEnMarco: true }, '*'); } catch (e) {} }
      return;
    }
    // 4 intentos seguidos; después sigue probando en silencio cada 30 s (el botón puede aparecer más tarde)
    if (Date.now() - ccUltimo < (ccIntentos >= 4 ? 10000 : 7000)) return;
    if (faltaAudioZoom()) return;   // sin audio Zoom no da subtítulos: primero la persona se une al audio
    // Solo actúa en el marco que tiene la barra de la reunión. Si no encuentra la barra, cuenta como intento fallido
    // (así, si la plataforma cambió sus botones, la insignia deja de decir «activando…» y explica dónde tocar)
    const sinBarra = (PLATAFORMA === 'zoom' && !buscarBoton(RE.zoomMostrar) && !botonMas() && !zoomSubtitulosActivos()) ||
      (PLATAFORMA === 'teams' && !teamsBotonCC() && !document.querySelector('#callingButtons-showMoreBtn, [data-tid="callingButtons-showMoreBtn"]') && !buscarBoton(RE.mas));
    if (sinBarra) { if (ES_ARRIBA) { ccUltimo = Date.now(); ccIntentos++; pintarInsignia(); } return; }
    ccOcupado = true; ccUltimo = Date.now(); ccIntentos++;
    const antes = subtitulosOtros();
    (PLATAFORMA === 'zoom' ? activarZoom() : activarTeams()).catch(() => {}).then(() => {
      ccOcupado = false;
      if (!antes && subtitulosOtros()) ccActivadoPorMi = true;
      leer();
    });
  }
  const faltaAudioZoom = () => PLATAFORMA === 'zoom' && !!buscarBoton(RE.zoomAudio);
  const micApagadoZoom = () => PLATAFORMA === 'zoom' && !!buscarBoton(RE.zoomMicApagado);

  // El Meet nuevo responde a la secuencia completa del mouse, no solo a click()
  function tocarBoton(b) {
    try {
      const r = b.getBoundingClientRect();
      const op = { bubbles: true, cancelable: true, composed: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true };
      b.dispatchEvent(new PointerEvent('pointerover', op)); b.dispatchEvent(new MouseEvent('mouseover', op));
      b.dispatchEvent(new PointerEvent('pointerdown', op)); b.dispatchEvent(new MouseEvent('mousedown', op));
      try { b.focus(); } catch (e) { /* nada */ }
      b.dispatchEvent(new PointerEvent('pointerup', op)); b.dispatchEvent(new MouseEvent('mouseup', op));
      b.click();
    } catch (e) { try { b.click(); } catch (e2) { /* nada */ } }
  }
  function atajoC() {
    try {
      const op = { key: 'c', code: 'KeyC', keyCode: 67, which: 67, bubbles: true, cancelable: true, composed: true };
      const destino = document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body;
      ['keydown', 'keypress', 'keyup'].forEach((t) => destino.dispatchEvent(new KeyboardEvent(t, op)));
    } catch (e) { /* nada */ }
  }

  const LECTORES = {
    meet() {
      const region = regionMeet();
      if (!region) return null;
      const out = [];
      // 1) Estructura conocida de Meet
      region.querySelectorAll('.nMcdL').forEach((b) => {
        const n = b.querySelector('.NWpY1d, .KcIKyf, .zs7s8d');
        const t = b.querySelector('.ygicle, .iTTPOb, .bh44bd');
        if (n && t && limpio(t.textContent)) out.push({ el: b, speaker: limpio(n.textContent), text: limpio(t.textContent) });
      });
      if (out.length) return out;
      // 2) Búsqueda general: cada foto de perfil marca el bloque de una persona
      const vistos = new Set();
      region.querySelectorAll('img').forEach((img) => {
        let nombreEl = img.parentElement;
        while (nombreEl && nombreEl !== region && !limpio(nombreEl.textContent)) nombreEl = nombreEl.parentElement;
        if (!nombreEl || nombreEl === region) return;
        const nombre = limpio(nombreEl.textContent);
        if (!pareceNombre(nombre)) return;
        let bloque = nombreEl.parentElement;
        while (bloque && bloque !== region && limpio(bloque.textContent).length <= nombre.length) bloque = bloque.parentElement;
        if (!bloque || vistos.has(bloque)) return;
        vistos.add(bloque);
        const todo = limpio(bloque.textContent);
        const texto = limpio(todo.startsWith(nombre) ? todo.slice(nombre.length) : todo.replace(nombre, ''));
        if (texto) out.push({ el: bloque, speaker: nombre, text: texto });
      });
      return out;
    },

    teams() {
      const textos = document.querySelectorAll('[data-tid="closed-caption-text"]');
      if (!textos.length) {
        // (ojo: no contar los botones «closed-captions-button…», que existen aunque los subtítulos estén apagados)
        return (document.querySelector('[data-tid="closed-caption-renderer-wrapper"], [data-tid="closed-caption-v2-virtual-list-content"], #closed-captions-renderer') || teamsCCPrendido()) ? [] : null;
      }
      const out = [];
      textos.forEach((t) => {
        const cont = t.closest('[data-tid="closed-caption-chat-message"], [data-tid="closed-caption-message"], .fui-ChatMessageCompact, [role="listitem"], li') || t.parentElement;
        const autor = cont && cont.querySelector('[data-tid="author"], [data-tid="closed-caption-author"], .ui-chat__message__author');
        const texto = limpio(t.textContent);
        if (texto) out.push({ el: cont || t, speaker: limpio(autor ? autor.textContent : '') || 'Participante', text: texto });
      });
      return out;
    },

    zoom() {
      const out = [];
      // 1) Panel "Transcripción completa": trae nombre y texto
      let ultimoNombre = '';
      // La lista de Zoom es "virtual": reutiliza elementos y su orden en la página no siempre es el orden en pantalla.
      // Se ordenan por su posición vertical para que cada línea sin nombre herede el nombre de quien está justo arriba.
      const items = Array.from(document.querySelectorAll('.lt-full-transcript__item')).map((it, i) => {
        const r = it.getBoundingClientRect();
        return { it, i, y: (r.height || r.width) ? r.top : Number.NaN };
      });
      if (items.every((x) => !Number.isNaN(x.y))) items.sort((a, b) => (a.y - b.y) || (a.i - b.i));
      items.map((x) => x.it).forEach((it) => {
        const n = it.querySelector('.lt-full-transcript__display-name, .lt-full-transcript__name');
        const m = it.querySelector('.lt-full-transcript__message, .lt-full-transcript__content, .lt-full-transcript__text');
        const nb = n && (n.querySelector('b') || n);
        if (nb && limpio(nb.textContent)) ultimoNombre = limpio(nb.textContent);
        const texto = limpio(m ? m.textContent : '');
        // Clave estable por hora + persona: Zoom reutiliza los elementos, así una línea vieja no se confunde con una nueva
        const sinMsg = limpio(it.textContent).replace(texto, ' ');
        const hora = (sinMsg.match(/(?<!\d)\d{1,2}:\d{2}(:\d{2})?(?!\d)/) || [])[0];
        // Si el encabezado con el nombre ya salió de la lista (Zoom solo dibuja lo que se ve), se usa el que ya conocíamos
        if (!ultimoNombre && hora && nombrePorHora.has(hora)) ultimoNombre = nombrePorHora.get(hora);   // y lo arrastra a las siguientes
        if (hora && ultimoNombre) nombrePorHora.set(hora, ultimoNombre);
        const quien = ultimoNombre || (hora && nombrePorHora.get(hora)) || '';
        if (texto) out.push({ el: it, key: hora ? 'zoom-' + hora + '-' + (quien || 'p') : '', speaker: quien || 'Participante', text: texto });
      });
      if (out.length) return out;
      // 2) Subtítulo que aparece sobre el video (a veces sin nombre)
      const sub = document.querySelector('#live-transcription-subtitle, .live-transcription-subtitle__box, [class*="live-transcription-subtitle"]');
      if (!sub) return null;
      const linea = limpio(sub.textContent);
      if (!linea) return [];
      const m = linea.match(/^([^:]{1,60}):\s*(.+)$/);      // "Nombre: texto"
      if (m && pareceNombre(limpio(m[1]))) return [{ el: sub, key: claveSubZoom(limpio(m[1]), limpio(m[2])), speaker: limpio(m[1]), text: limpio(m[2]) }];
      // Sin transcripción completa: el subtítulo trae solo la foto o las iniciales de quien habla.
      // Se busca esa misma foto (o iniciales) en los cuadros de video, que sí tienen el nombre.
      const fila = document.getElementById('live-transcription-subtitle') || sub;
      const quien = nombreDeAvatarZoom(fila) || hablanteActivoZoom();
      const texto = limpio((fila.querySelector('.live-transcription-subtitle__item') || fila).textContent) || linea;
      sinNombre = !quien;
      return [{ el: sub, key: claveSubZoom(quien || 'p', texto), speaker: quien || 'Participante', text: texto }];
    }
  };

  // Zoom reemplaza el texto del mismo subtítulo: si la frase nueva no continúa la anterior (o cambia quien habla),
  // es otra línea y lleva otra clave, para no borrar la anterior en el Copiloto.
  let subZoom = { n: 0, quien: '', texto: '' };
  function claveSubZoom(quien, texto) {
    const a = norm(subZoom.texto), b = norm(texto);
    const sigue = quien === subZoom.quien && a && b && (b.startsWith(a.slice(0, 25)) || a.startsWith(b.slice(0, 25)));
    if (!sigue) subZoom.n++;
    subZoom.quien = quien; subZoom.texto = texto;
    return 'zoom-sub-' + subZoom.n;
  }
  const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N} ]+/gu, '').replace(/\s+/g, ' ').trim();

  const nombrePorAvatar = new Map();   // foto o iniciales -> nombre
  // Solo letreros de nombre de los cuadros de video (no cualquier clase con "name", que trae textos sueltos)
  const ETIQUETA_NOMBRE = '.video-avatar__avatar-footer--main, [class*="avatar-footer--main"], [class*="avatar-name"], [class*="display-name"], [class*="displayname"]';
  function nombresEnPantalla() {
    const out = [];
    document.querySelectorAll(ETIQUETA_NOMBRE).forEach((n) => {
      if (n.closest('#live-transcription-subtitle, .live-transcription-subtitle__box, [data-copiloto]') || !visible(n)) return;
      const t = limpio(n.textContent).replace(/\s*\((t[uú]|you|yo|me|host|anfitri[oó]n|coanfitri[oó]n|co-host)\)\s*$/i, '');
      if (t && pareceNombre(t)) out.push({ el: n, t });
    });
    return out;
  }
  function iniciales(nombre) {
    const ps = limpio(nombre).split(' ').filter((w) => /^\p{L}/u.test(w));
    return ((ps[0] || '').charAt(0) + (ps.length > 1 ? ps[ps.length - 1].charAt(0) : '')).toUpperCase();
  }
  function nombreDeAvatarZoom(fila) {
    const img = fila.querySelector('img');
    const src = img && img.getAttribute('src');
    if (src) {
      if (nombrePorAvatar.has(src)) return nombrePorAvatar.get(src);
      const alt = limpio(img.getAttribute('alt') || img.getAttribute('title') || '');
      if (alt && pareceNombre(alt)) { nombrePorAvatar.set(src, alt); return alt; }
      // la misma foto en un cuadro de video o en la lista de participantes
      const iguales = Array.from(document.querySelectorAll('img')).filter((i) => i !== img && i.getAttribute('src') === src && !fila.contains(i));
      // En el cuadro de video, la foto trae el nombre en su «alt» (ej. alt="Stanoji Peña")
      for (const i of iguales) {
        const a = limpio(i.getAttribute('alt') || i.getAttribute('title') || '').replace(/\s*\((t[uú]|you|yo|me|host|anfitri[oó]n|coanfitri[oó]n|co-host)\)\s*$/i, '');
        if (a && pareceNombre(a)) { nombrePorAvatar.set(src, a); return a; }
      }
      for (const i of iguales) {
        let caja = i.parentElement;
        for (let nivel = 0; caja && nivel < 7; nivel++, caja = caja.parentElement) {
          const n = Array.from(caja.querySelectorAll(ETIQUETA_NOMBRE)).map((x) => limpio(x.textContent).replace(/\s*\((t[uú]|you|yo|me|host|anfitri[oó]n|coanfitri[oó]n|co-host)\)\s*$/i, '')).find(pareceNombre);
          if (n) { nombrePorAvatar.set(src, n); return n; }
        }
      }
      return '';
    }
    // Sin foto: Zoom pone las iniciales (ej. "EM"). Se comparan con los nombres de los cuadros de video.
    const ini = Array.from(fila.children).map((c) => limpio(c.textContent)).find((t) => /^\p{Lu}{1,3}$/u.test(t));
    if (!ini) return '';
    if (nombrePorAvatar.has('ini:' + ini)) return nombrePorAvatar.get('ini:' + ini);
    const cands = Array.from(new Set(nombresEnPantalla().map((x) => x.t))).filter((t) => iniciales(t) === ini || iniciales(t).charAt(0) + iniciales(t).charAt(1) === ini);
    if (cands.length === 1) { nombrePorAvatar.set('ini:' + ini, cands[0]); return cands[0]; }
    return '';
  }

  function hablanteActivoZoom() {
    const marco = document.querySelector('.speaker-active-container__video-frame, .speaker-bar-container__video-frame--active');
    if (!marco) return '';
    const el = marco.querySelector('.video-avatar__avatar-footer--main, .video-avatar__avatar-name, [class*="avatar-footer"]');
    const img = marco.querySelector('img[alt]');
    const t = limpio(el ? el.textContent : (img ? img.getAttribute('alt') : '')).replace(/\s*\((t[uú]|you|yo|me|host|anfitri[oó]n|coanfitri[oó]n|co-host)\)\s*$/i, '');
    return pareceNombre(t) ? t : '';
  }

  /* ---------------- TU PROPIO NOMBRE ---------------- */
  const ALIAS_YO = /^(t[uú]|you|yo|vous|du|voc[eê]|io|ich|jij|ty|me)$/i;
  let nombrePropioCache = '';
  let nombrePropioIntento = 0;
  // La foto de perfil sin el tamaño (Meet pide la misma foto en distintos tamaños: =s40, =s192…)
  const fotoBase = (src) => String(src || '').split('?')[0].replace(/=[swhcpk][0-9][^/]*$/i, '');
  function nombrePorFotoMeet(el) {
    const img = el && el.querySelector && el.querySelector('img[src]');
    const base = img && fotoBase(img.getAttribute('src'));
    if (!base || base.length < 20) return '';
    const bloqueSub = el.closest('[role="region"]') || el;
    const iguales = Array.from(document.querySelectorAll('img[src]')).filter((i) => !bloqueSub.contains(i) && fotoBase(i.getAttribute('src')) === base);
    for (const i of iguales) {
      const a = limpio(i.getAttribute('alt') || '');
      if (a && pareceNombre(a) && !ALIAS_YO.test(a) && !/foto|photo|avatar|perfil|profile|imagen|image/i.test(a)) return a;
      // el nombre escrito en el mismo cuadro de video (texto corto, no botones)
      let caja = i.parentElement;
      for (let nivel = 0; caja && nivel < 8; nivel++, caja = caja.parentElement) {
        // Solo texto VISIBLE que no sea de botones ni de sus globitos de ayuda («Reencuadrar», «Fondos y efectos»…)
        const botones = new Set(Array.from(caja.querySelectorAll('[aria-label]')).map((x) => limpio(x.getAttribute('aria-label'))));
        const hojas = Array.from(caja.querySelectorAll('div, span')).filter((x) => x.children.length === 0 && visible(x) &&
          !x.closest('button, [role="button"], [role="region"], [role="tooltip"], [aria-hidden="true"]'));
        const limpios = (lista) => lista.map((x) => limpio(x.textContent).replace(/\s*\((t[uú]|you|yo)(?=[,)\s])[^)]*\)\s*$/i, ''))
          .filter((t) => t && pareceNombre(t) && !ALIAS_YO.test(t) && /\p{L}/u.test(t) && t.length >= 3 && !botones.has(t));
        // Meet marca los nombres con «notranslate»: se prefieren
        const textos = limpios(hojas.filter((x) => x.classList.contains('notranslate'))).concat(limpios(hojas));
        if (textos.length) return textos[0];
      }
    }
    return '';
  }
  function nombrePropio(el) {
    if (nombrePropioCache) return nombrePropioCache;
    if (Date.now() - nombrePropioIntento < 8000) return '';   // no recorrer la página en cada lectura
    nombrePropioIntento = Date.now();
    // 0) Tu misma foto en tu cuadro de video, que tiene tu nombre escrito
    const porFoto = nombrePorFotoMeet(el);
    if (porFoto) { nombrePropioCache = porFoto; return porFoto; }
    const quitar = (t) => limpio(t).replace(/\s*\((t[uú]|you|yo)(?=[,)\s])[^)]*\)\s*$/i, '');
    // 1) «Carlos Ramos (You, presenting)» / «Carlos Ramos (Tú)» en la pantalla de la reunión
    const re = /^(.{2,60}?)\s*\((t[uú]|you|vous|du|voc[eê])(?=[,)\s])[^)]*\)$/i;
    const hojas = Array.from(document.querySelectorAll('span, div, b, strong')).filter((e) => e.children.length === 0);
    for (const e of hojas) {
      const t = limpio(e.textContent);
      if (t.length > 90) continue;
      const m = t.match(re);
      if (m && pareceNombre(limpio(m[1])) && !ALIAS_YO.test(limpio(m[1]))) { nombrePropioCache = limpio(m[1]); return nombrePropioCache; }
    }
    // 2) La cuenta de Google en Meet: «Cuenta de Google: Carlos Ramos (correo)»
    const cuenta = document.querySelector('a[aria-label^="Google Account:"], a[aria-label^="Cuenta de Google:"], [aria-label^="Google Account:"], [aria-label^="Cuenta de Google:"]');
    if (cuenta) {
      const t = quitar(cuenta.getAttribute('aria-label').replace(/^(Google Account|Cuenta de Google):\s*/i, '').split(/\s{2,}|\n|\(/)[0]);
      if (t && pareceNombre(t)) { nombrePropioCache = t; return t; }
    }
    return '';
  }

  /* ---------------- ENVÍO ---------------- */

  const enviados = new Map();   // blockId -> "speaker|text" del último envío
  let personas = new Set();
  let estado = { region: false, appAbierta: null, ultimo: 0 };

  // Qué reunión es (para que el Copiloto sepa cuándo empieza OTRA): código de Meet o número de reunión de Zoom.
  // En Teams la dirección no lo dice: ahí el Copiloto se guía por las pausas largas.
  function salaActual() {
    try {
      if (PLATAFORMA === 'meet') { const m = location.pathname.match(/\/([a-z]{3,4}-[a-z]{3,4}-[a-z]{3,4})/i); return m ? 'meet:' + m[1].toLowerCase() : ''; }
      if (PLATAFORMA === 'zoom') {
        const m = (location.pathname + location.search).match(/\/(?:wc|j|s)\/(\d{6,})|[?&](?:meetingid|mn)=(\d{6,})/i);
        if (m) return 'zoom:' + (m[1] || m[2]);
        try { const t = window.top.location.pathname.match(/\/(?:wc|j|s)\/(\d{6,})/); if (t) return 'zoom:' + t[1]; } catch (e) { /* otro origen */ }
      }
    } catch (e) { /* nada */ }
    return '';
  }

  function enviar(datos) {
    try {
      chrome.runtime.sendMessage(Object.assign({ destino: 'app', plataforma: PLATAFORMA, sala: salaActual() }, datos), (r) => {
        if (chrome.runtime.lastError) return;
        if (r) estado.appAbierta = r.appAbierta;
      });
    } catch (e) { /* la extensión se recargó: hay que recargar la página */ }
  }

  function leer() {
    if (!vivo()) { pintarInsignia(); return; }   // la extensión se actualizó: esta copia ya no hace nada
    let bloques = null;
    try { bloques = LECTORES[PLATAFORMA](); } catch (e) { bloques = null; }
    try { aplicarOcultar(); } catch (e) { /* nada */ }
    estado.region = bloques !== null;
    if (estado.region && !ES_ARRIBA) { try { window.top.postMessage({ copilotoSubtitulosEnMarco: true }, '*'); } catch (e) {} }
    (bloques || []).forEach((b) => {
      if (!b.text) return;
      // «Tú»/«You»: se cambia por tu nombre real (Meet lo muestra como «Carlos Ramos (You)») y se marca como tuyo
      let yo = false;
      if (ALIAS_YO.test(limpio(b.speaker))) { yo = true; const propio = nombrePropio(b.el); if (propio) b.speaker = propio; }
      else if (nombrePropioCache && b.speaker === nombrePropioCache) yo = true;
      const id = b.key || idDe(b.el);
      const firma = b.speaker + '|' + b.text;
      if (enviados.get(id) === firma) return;
      enviados.set(id, firma);
      if (!/^(participante|participant)$/i.test(b.speaker)) personas.add(b.speaker);
      estado.ultimo = Date.now();
      enviar({ type: 'caption', blockId: id, speaker: b.speaker, text: b.text, yo: yo, t: Date.now() });
    });
    asegurarCC();
    if (enviados.size > 400) { const claves = Array.from(enviados.keys()); claves.slice(0, 200).forEach((k) => enviados.delete(k)); }
    pintarInsignia();
  }

  let pendiente = false;
  function programar() {
    if (pendiente) return;
    pendiente = true;
    setTimeout(() => { pendiente = false; leer(); }, 250);
  }
  new MutationObserver(programar).observe(document.documentElement, { subtree: true, childList: true, characterData: true });
  setInterval(leer, 1500);

  /* ---------------- INSIGNIA EN LA REUNIÓN ---------------- */

  let insignia = null;
  let subtitulosEnMarco = false;
  window.addEventListener('message', (e) => { if (e.data && e.data.copilotoSubtitulosEnMarco) subtitulosEnMarco = true; });

  function pintarInsignia() {
    if (!vivo()) { if (insignia) { insignia.remove(); insignia = null; } return; }   // copia huérfana: no pinta nada
    const mostrar = estado.region || (ES_ARRIBA && !subtitulosEnMarco);
    if (!mostrar) { if (insignia) insignia.style.display = 'none'; return; }
    if (!insignia) {
      insignia = document.createElement('div');
      insignia.setAttribute('data-copiloto', 'insignia');
      insignia.style.cssText = 'position:fixed;left:12px;bottom:' + (PLATAFORMA === 'meet' ? 12 : 104) + 'px;z-index:2147483647;background:#0e1316;color:#e8eef1;' +
        'font:600 12px/1.35 system-ui,Segoe UI,sans-serif;padding:8px 10px;border-radius:10px;border:1px solid #5eead4;' +
        'box-shadow:0 4px 14px rgba(0,0,0,.35);max-width:320px;cursor:default;opacity:.92';
      insignia.title = 'Copiloto de Reuniones';
      (document.body || document.documentElement).appendChild(insignia);
    }
    insignia.style.display = '';
    let txt, borde = '#5eead4';
    const maxIntentos = PLATAFORMA === 'meet' ? 5 : 4;
    if (!estado.region && faltaAudioZoom()) {
      txt = 'Copiloto · Zoom: toca «Unirse al audio» (sin audio Zoom no genera subtítulos)';
      borde = '#f5b84b';
    } else if (!estado.region && escuchaHasta > Date.now() && ccIntentos < maxIntentos) {
      txt = 'Copiloto · activando los subtítulos de ' + NOMBRE_PLATAFORMA + '…';
      borde = '#f5b84b';
    } else if (!estado.region && !(escuchaHasta > Date.now())) {
      txt = 'Copiloto · toca el ícono del Copiloto (arriba a la derecha) y luego «Empezar»: los subtítulos los activo yo';
    } else if (!estado.region) {
      txt = 'Copiloto · para escuchar, ' + COMO_ACTIVAR[PLATAFORMA];
      borde = '#f5b84b';
    } else if (estado.appAbierta === false) {
      txt = 'Copiloto · subtítulos leídos, pero el Copiloto no está abierto: toca su ícono (arriba a la derecha)';
      borde = '#ff7a59';
    } else {
      const n = personas.size;
      txt = 'Copiloto · ' + NOMBRE_PLATAFORMA + ': leyendo subtítulos' + (n ? ' (' + n + (n === 1 ? ' persona)' : ' personas)') : '');
      if (ccActivadoPorMi) txt += ' · los activé por ti';
      // En Zoom, el subtitulo sobre el video a veces no trae el nombre: el panel de transcripcion si
      if (PLATAFORMA === 'zoom' && sinNombre && !zoomSinTranscripcion && !document.querySelector('.lt-full-transcript__item')) txt += ' · para ver nombres abre «Ver transcripción completa»';
    }
    if (escuchaHasta > Date.now() && micApagadoZoom()) txt += ' · tu micrófono está silenciado: actívalo cuando quieras hablar';
    if (insignia.textContent !== txt) insignia.textContent = txt;
    insignia.style.borderColor = borde;
  }

  /* ---------------- DIAGNÓSTICO (para ajustar el lector si la plataforma cambia) ---------------- */

  function diagnostico() {
    let bloques = null;
    try { bloques = LECTORES[PLATAFORMA](); } catch (e) { bloques = 'error: ' + e.message; }
    const candidatos = Array.from(document.querySelectorAll(
      '[role="region"][aria-label], [aria-live], [data-tid*="caption" i], [class*="caption" i], [class*="subtitle" i], [class*="transcript" i]'
    )).filter((el) => limpio(el.textContent)).slice(0, 6);
    const partes = candidatos.map((el, i) => {
      const html = el.outerHTML.replace(/<(svg|path|style|script)[\s\S]*?<\/\1>/gi, '').replace(/\s(src|srcset|href)="[^"]*"/gi, '');
      return '--- candidato ' + (i + 1) + ' ---\n' + html.slice(0, 6000);
    });
    return [
      'Copiloto · diagnóstico de subtítulos',
      'Plataforma: ' + NOMBRE_PLATAFORMA + ' · ' + location.origin + location.pathname,
      'Marco: ' + (ES_ARRIBA ? 'principal' : 'interno'),
      'Lector: ' + (bloques === null ? 'no encontró subtítulos' : (Array.isArray(bloques) ? bloques.length + ' bloques -> ' + JSON.stringify(bloques.slice(-3).map((b) => ({ quien: b.speaker, texto: b.text.slice(0, 80) }))) : bloques)),
      '',
      partes.join('\n\n') || '(no se encontraron elementos de subtítulos en esta página)'
    ].join('\n');
  }

  chrome.runtime.onMessage.addListener((msg, remitente, responder) => {
    if (!vivo()) return;   // copia vieja: la nueva responde
    if (msg && msg.tipo === 'escuchando') {
      if (msg.idioma && String(msg.idioma) !== idiomaApp) {
        idiomaApp = String(msg.idioma);
        teamsIdiomaListo = false; teamsIdiomaIntentos = 0; zoomIdiomaListo = false; zoomIdiomaIntentos = 0; meetIdiomaListo = false; meetIdiomaIntentos = 0; ccIntentos = 0;   // cambiaron el idioma en el Copiloto: se vuelve a ajustar
      }
      escuchaHasta = msg.activo ? Date.now() + 30000 : 0;
      ocultarCC = msg.ocultar !== false;   // por defecto, la llamada se ve completa (subtítulos invisibles)
      try { aplicarOcultar(); } catch (e) { /* nada */ }
      if (!msg.activo) ccIntentos = 0;
      asegurarCC(); pintarInsignia();
      return;
    }
    if (msg && msg.tipo === 'diagnostico') {
      if (!ES_ARRIBA && !estado.region) return;   // en marcos internos solo responde si ahí están los subtítulos
      responder({ texto: diagnostico(), region: estado.region, plataforma: NOMBRE_PLATAFORMA, personas: Array.from(personas) });
    }
  });

  leer();
})();

// Copia vieja tras actualizar la extensión: sus avisos («Extension context invalidated») no son fallas
window.addEventListener('unhandledrejection', (e) => { if (/Extension context invalidated|message (port|channel) (is )?closed|Receiving end does not exist/i.test(String(e.reason && e.reason.message || e.reason))) e.preventDefault(); });
window.addEventListener('error', (e) => { if (/Extension context invalidated/i.test(String(e.message))) e.preventDefault(); });
