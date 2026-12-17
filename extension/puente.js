// Corre dentro de la página del Copiloto (pestaña o panel lateral): entrega a la app lo que llega de la reunión
(() => {
// La copia más nueva toma el control; la anterior deja de entregar y no se reconecta
const MI_TOKEN = Date.now().toString(36) + Math.random().toString(36).slice(2);
window.__copilotoPuenteToken = MI_TOKEN;
window.__copilotoPuenteVivo = () => { if (window.__copilotoPuenteToken !== MI_TOKEN) return false; try { return !!chrome.runtime.id; } catch (e) { return false; } };
const vivoPuente = window.__copilotoPuenteVivo;
const entregar = (msg) => {
  if (!vivoPuente()) return;
  if (msg && msg.destino === 'app') window.postMessage(Object.assign({ fuente: 'copiloto-extension' }, msg), location.origin);
};
// Puerto con la extensión (necesario en el panel lateral); si se corta (Chrome duerme la extensión), se vuelve a conectar
let puerto = null;
function conectar() {
  try {
    puerto = chrome.runtime.connect({ name: 'copiloto-app' });
    puerto.onMessage.addListener(entregar);
    puerto.onDisconnect.addListener(() => { void chrome.runtime.lastError; puerto = null; if (vivoPuente()) setTimeout(conectar, 1000); });
  } catch (e) { /* extensión recargada */ }
}
conectar();
// Respaldo: mensajes directos a la pestaña (versiones anteriores de la extensión)
chrome.runtime.onMessage.addListener(entregar);
// Y al revés: la app avisa cuándo está escuchando, para que la reunión active sus subtítulos
window.addEventListener('message', (e) => {
  if (!vivoPuente() || e.source !== window || !e.data || e.data.fuente !== 'copiloto-app') return;
  if (e.data.type !== 'escuchando') return;
  try { chrome.runtime.sendMessage({ destino: 'reunion', tipo: 'escuchando', activo: !!e.data.activo, idioma: String(e.data.idioma || ''), ocultar: e.data.ocultar !== false }, () => void chrome.runtime.lastError); } catch (er) { /* extensión recargada */ }
});
// Avisa a la app que la extensión está instalada (y si está en el panel lateral)
window.postMessage({ fuente: 'copiloto-extension', type: 'lista', version: chrome.runtime.getManifest().version, panel: window.top !== window }, location.origin);
})();

// Copia vieja tras actualizar la extensión: sus avisos («Extension context invalidated») no son fallas
window.addEventListener('unhandledrejection', (e) => { if (/Extension context invalidated|message (port|channel) (is )?closed|Receiving end does not exist/i.test(String(e.reason && e.reason.message || e.reason))) e.preventDefault(); });
window.addEventListener('error', (e) => { if (/Extension context invalidated/i.test(String(e.message))) e.preventDefault(); });
