// Copiloto de Reuniones - mantiene vivos los subtítulos (Meet, Zoom, Teams) aunque la pestaña quede detrás.
// Chrome "duerme" las pestañas ocultas y Meet deja de dibujar los subtítulos; este script
// (que corre dentro de la página de Meet) le dice que sigue visible y no deja que se congelen sus animaciones.
(() => {
  'use strict';
  if (window.__copilotoVisible) return;
  window.__copilotoVisible = true;
  try {
    const desc = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
    const ocultaDeVerdad = () => { try { return desc && desc.get ? desc.get.call(document) : false; } catch (e) { return false; } };

    // 1) La pestaña "siempre visible"
    const fijar = (nombre, valor) => {
      try { Object.defineProperty(Document.prototype, nombre, { configurable: true, get: () => valor }); } catch (e) {}
    };
    fijar('hidden', false);
    fijar('webkitHidden', false);
    fijar('visibilityState', 'visible');
    fijar('webkitVisibilityState', 'visible');

    // 2) Meet no se entera de los cambios de visibilidad (nuestro propio aviso sí se procesa abajo)
    const pendientes = new Map();
    const alCambiar = (e) => {
      e.stopImmediatePropagation();
      if (ocultaDeVerdad()) {
        // Lo que esperaba el próximo cuadro se ejecuta ya: si no, se quedaría congelado hasta volver
        pendientes.forEach((p) => { try { cancelar(p.real); } catch (er) {} p.temporizador = setTimeout(p.correr, 0); });
      }
    };
    ['visibilitychange', 'webkitvisibilitychange'].forEach((t) => {
      window.addEventListener(t, alCambiar, true);
      document.addEventListener(t, (e) => e.stopImmediatePropagation(), true);
    });

    // 3) requestAnimationFrame no se detiene en segundo plano (pasa a un temporizador).
    //    Solo en Meet: Zoom y Teams usan video con WebAssembly y no se les toca la animación.
    if (!/meet\.google\.com$/.test(location.hostname)) return;
    const pedir = window.requestAnimationFrame.bind(window);
    const cancelar = window.cancelAnimationFrame.bind(window);
    let n = 0;
    window.requestAnimationFrame = function (cb) {
      const id = 'c' + (++n);
      const p = { real: 0, temporizador: 0, correr: null };
      let hecho = false;
      p.correr = (t) => {
        if (hecho) return; hecho = true;
        pendientes.delete(id);
        if (p.temporizador) clearTimeout(p.temporizador);
        try { cb(typeof t === 'number' ? t : performance.now()); } catch (e) { /* error de la propia página: no se anota a la extensión */ }
      };
      if (ocultaDeVerdad()) p.temporizador = setTimeout(p.correr, 50);
      else p.real = pedir(p.correr);
      pendientes.set(id, p);
      return id;
    };
    window.cancelAnimationFrame = function (id) {
      const p = pendientes.get(id);
      if (!p) { try { cancelar(id); } catch (e) {} return; }
      pendientes.delete(id);
      if (p.real) cancelar(p.real);
      if (p.temporizador) clearTimeout(p.temporizador);
    };
  } catch (e) { /* si algo falla, Meet sigue funcionando como siempre */ }
})();
