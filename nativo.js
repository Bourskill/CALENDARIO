// Puente con Android cuando la app corre como APK (Capacitor).
// En el navegador `nativo` es false y nada de esto se usa.

export const nativo = window.Capacitor?.isNativePlatform?.() === true;

const llamar = (plugin, metodo, opciones = {}) => window.Capacitor.nativePromise(plugin, metodo, opciones);
const AVISOS = 'LocalNotifications';
const CANAL = 'avisos';
// Android guarda una alarma por aviso; con unos cientos alcanza para meses.
const MAXIMO = 300;

// Los avisos nativos necesitan un id numérico; se deriva del id de texto.
function idNumerico(texto) {
  let h = 0;
  for (let i = 0; i < texto.length; i++) h = (Math.imul(h, 31) + texto.charCodeAt(i)) | 0;
  return (h & 0x7fffffff) || 1;
}

let canalListo = null;
function prepararCanal() {
  canalListo ??= llamar(AVISOS, 'createChannel', {
    id: CANAL, name: 'Avisos', description: 'Recordatorios de eventos, citas y tareas',
    importance: 4, visibility: 1, vibration: true,
  }).catch(() => {});
  return canalListo;
}

// 'granted' | 'denied' | 'prompt'
export async function permisoAvisos() {
  try {
    const { display } = await llamar(AVISOS, 'checkPermissions');
    return display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'prompt';
  } catch { return 'denied'; }
}

export async function pedirPermiso() {
  try {
    const { display } = await llamar(AVISOS, 'requestPermissions');
    return display === 'granted';
  } catch { return false; }
}

const aviso = (id, titulo, cuerpo, en) => ({
  id, title: titulo, body: cuerpo, channelId: CANAL, autoCancel: true,
  schedule: { at: new Date(en).toISOString(), allowWhileIdle: true },
});

// Reemplaza los avisos programados en el teléfono por los de `lista`
// ({ id, titulo, cuerpo, en }). Las llamadas se encadenan para no pisarse.
let cola = Promise.resolve();
export function sincronizarAvisos(lista) {
  cola = cola.then(async () => {
    if (await permisoAvisos() !== 'granted') return;
    await prepararCanal();
    const { notifications: pendientes = [] } = await llamar(AVISOS, 'getPending');
    if (pendientes.length) await llamar(AVISOS, 'cancel', { notifications: pendientes.map(n => ({ id: n.id })) });
    const ahora = Date.now();
    const futuros = lista.filter(a => a.en > ahora + 1000).slice(0, MAXIMO);
    if (futuros.length) {
      await llamar(AVISOS, 'schedule', { notifications: futuros.map(a => aviso(idNumerico(a.id), a.titulo, a.cuerpo, a.en)) });
    }
  }).catch(e => console.warn('No se pudieron programar los avisos', e));
  return cola;
}

export async function avisoDePrueba(titulo, cuerpo, enMs) {
  await prepararCanal();
  await llamar(AVISOS, 'schedule', { notifications: [aviso(idNumerico('prueba'), titulo, cuerpo, Date.now() + enMs)] });
}

// Guarda el archivo en el teléfono y abre "Compartir" (Drive, WhatsApp, Gmail, Archivos…).
export async function compartirArchivo(nombre, contenido) {
  const { uri } = await llamar('Filesystem', 'writeFile', { path: nombre, data: contenido, directory: 'CACHE', encoding: 'utf8' });
  try {
    await llamar('Share', 'share', { title: nombre, dialogTitle: `Guardar ${nombre}`, files: [uri] });
  } catch (e) {
    if (!/cancel/i.test(String(e?.message ?? e))) throw e;
  }
}

// Botón "atrás" de Android: la app decide qué cerrar en vez de salir.
export function alRetroceder(fn) {
  window.Capacitor.addListener('App', 'backButton', fn);
}
// Manda la app al fondo (como el botón de inicio), sin cerrarla.
export const minimizar = () => llamar('App', 'minimizeApp').catch(() => {});

// Mosaico del panel de control: le pasa los próximos eventos para mostrar.
export const actualizarPanel = proximos => llamar('PanelRapido', 'actualizar', { proximos }).catch(() => {});
// 'agregado' | 'ya-estaba' | 'no-agregado' | 'no-disponible'
export const pedirMosaico = () => llamar('PanelRapido', 'pedirAgregar').then(r => r.resultado).catch(() => 'no-disponible');

/* ---------- Actualizaciones ---------- */
const VERSION_URL = 'https://raw.githubusercontent.com/Bourskill/CALENDARIO/main/version.json';

/** Devuelve la versión publicada si es más nueva que la instalada, o null. */
export async function buscarActualizacion() {
  if (!nativo) return null;
  try {
    const [info, r] = await Promise.all([
      llamar('App', 'getInfo'),
      fetch(`${VERSION_URL}?t=${Date.now()}`, { cache: 'no-store' }),
    ]);
    if (!r.ok) return null;
    const remota = await r.json();
    return Number(remota.versionCode) > Number(info.build) ? { ...remota, actual: info.version } : null;
  } catch { return null; }
}

/** 'descargando' | 'permiso'. Avisa al terminar con alTerminarDescarga. */
export const descargarActualizacion = url => llamar('Actualizador', 'descargarEInstalar', { url }).then(r => r.resultado);
export const alTerminarDescarga = fn => window.Capacitor.addListener('Actualizador', 'descarga', d => fn(d.resultado));

/* ---------- Voz ---------- */
/** Abre el dictado del teléfono y devuelve las transcripciones posibles ([] si se canceló). */
export async function escucharVoz() {
  if (nativo) return (await llamar('Voz', 'escuchar', { idioma: 'es-CO' })).textos || [];
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!R) throw new Error('SIN_VOZ');
  return new Promise((ok, mal) => {
    const r = new R();
    r.lang = 'es-CO'; r.maxAlternatives = 3; r.interimResults = false;
    r.onresult = e => ok([...e.results[0]].map(x => x.transcript));
    r.onerror = e => (e.error === 'no-speech' || e.error === 'aborted' ? ok([]) : mal(new Error(e.error)));
    r.onend = () => ok([]);
    r.start();
  });
}
export const hayVoz = () => nativo || !!(window.SpeechRecognition || window.webkitSpeechRecognition);
