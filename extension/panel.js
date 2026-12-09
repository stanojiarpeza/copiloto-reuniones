// Panel lateral: la app del Copiloto va dentro (iframe). Abajo, un diagnóstico de la pestaña de la reunión.
const diag = document.getElementById('diag');
const COMO = {
  Meet: 'En la barra de abajo toca el botón <b>CC</b> (o toca <b>Empezar</b> aquí: lo activo yo).',
  Zoom: 'Toca <b>Subtítulos</b> (CC) → <b>Mostrar subtítulos</b>.',
  Teams: 'Toca <b>Más (···)</b> → <b>Idioma y voz</b> → <b>Activar subtítulos en directo</b>.'
};
document.getElementById('btnDiag').addEventListener('click', () => {
  if (!diag.hidden) { diag.hidden = true; return; }
  diag.hidden = false; diag.textContent = 'Revisando la pestaña de la reunión…';
  chrome.tabs.query({ active: true, currentWindow: true }, (t) => {
    void chrome.runtime.lastError;
    if (!t || !t.length) { diag.textContent = 'No encontré la pestaña activa.'; return; }
    chrome.tabs.sendMessage(t[0].id, { tipo: 'diagnostico' }, (r) => {
      if (chrome.runtime.lastError || !r) { diag.innerHTML = 'Abre la <b>pestaña de la reunión</b> (Meet, Zoom web o Teams web) en esta ventana y vuelve a tocar.'; return; }
      if (r.region) diag.innerHTML = '<span class="ok">✓ ' + r.plataforma + ': leyendo subtítulos.</span><br>' + (r.personas.length ? 'Personas: ' + r.personas.map((p) => String(p).replace(/</g, '&lt;')).join(', ') : 'Aún nadie ha hablado.');
      else diag.innerHTML = '<span class="aviso">' + r.plataforma + ': no veo subtítulos.</span><br>' + (COMO[r.plataforma] || 'Actívalos en la reunión.');
    });
  });
});
