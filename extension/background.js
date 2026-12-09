// Pasa los subtítulos de la pestaña de la reunión al Copiloto (pestaña o panel lateral), y los avisos del Copiloto a la reunión
const APP = ['https://copiloto-app.duckdns.org/*'];
const REUNIONES = ['https://meet.google.com/*', 'https://*.zoom.us/*', 'https://teams.microsoft.com/*', 'https://teams.live.com/*', 'https://teams.cloud.microsoft/*'];

// v1.4: el ícono abre el Copiloto en el panel lateral, al lado de la reunión
function panelAlClic() { try { chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {}); } catch (e) { /* Chrome viejo */ } }
chrome.runtime.onStartup.addListener(panelAlClic);
panelAlClic();

// La app (en una pestaña o dentro del panel lateral) se conecta con un "puerto": asi le llegan los subtitulos
// aunque no sea una pestaña (el panel lateral no lo es).
const puertos = new Set();
chrome.runtime.onConnect.addListener((p) => {
  if (p.name !== 'copiloto-app') return;
  puertos.add(p);
  p.onDisconnect.addListener(() => { void chrome.runtime.lastError; puertos.delete(p); });
});

chrome.runtime.onMessage.addListener((msg, remitente, responder) => {
  if (!msg) return;
  if (msg.destino === 'app') {
    const conPuerto = new Set();
    puertos.forEach((p) => {
      try { p.postMessage(msg); if (p.sender && p.sender.tab && p.sender.frameId === 0) conPuerto.add(p.sender.tab.id); } catch (e) { puertos.delete(p); }
    });
    // Pestañas de la app con una version vieja del puente (sin puerto)
    chrome.tabs.query({ url: APP }, (pestanas) => {
      void chrome.runtime.lastError;
      (pestanas || []).forEach((t) => {
        if (!conPuerto.has(t.id)) chrome.tabs.sendMessage(t.id, msg, () => void chrome.runtime.lastError);
      });
      try { responder({ appAbierta: puertos.size > 0 || !!(pestanas && pestanas.length) }); } catch (e) {}
    });
    return true; // respuesta asincrona
  }
  if (msg.destino === 'reunion') {
    chrome.tabs.query({ url: REUNIONES }, (pestanas) => {
      void chrome.runtime.lastError;
      (pestanas || []).forEach((t) => {
        chrome.tabs.sendMessage(t.id, msg, () => void chrome.runtime.lastError);
      });
    });
  }
});

// Al instalar o actualizar: entra sola a las pestañas que YA estaban abiertas (Meet, Zoom, Teams y la app),
// asi el usuario no tiene que recargar la reunion.
async function entrarEnPestanasAbiertas() {
  const inyectar = (tabId, op) => chrome.scripting.executeScript(Object.assign({ target: { tabId: tabId, allFrames: !!op.todos } }, op.extra || {}, { files: op.files }))
    .catch(() => {});
  const reuniones = await chrome.tabs.query({ url: REUNIONES });
  for (const t of reuniones) {
    await inyectar(t.id, { files: ['siempre-visible.js'], todos: true, extra: { world: 'MAIN' } });
    await inyectar(t.id, { files: ['reuniones.js'], todos: true });
  }
  const apps = await chrome.tabs.query({ url: APP });
  for (const t of apps) await inyectar(t.id, { files: ['puente.js'] });
}
chrome.runtime.onInstalled.addListener((d) => {
  panelAlClic();
  if (d.reason === 'install' || d.reason === 'update') entrarEnPestanasAbiertas().catch(() => {});
});

// Nada de «Errores» en chrome://extensions: los avisos normales de Chrome (pestaña cerrada, página en caché) no son fallas
self.addEventListener('unhandledrejection', (e) => e.preventDefault());
