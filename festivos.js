// Festivos y fechas especiales. Colombia se calcula acá (sin internet);
// los demás países vienen de la API pública Nager.Date y se guardan.
import { clave } from './logica.js';

const k = (a, m, d) => clave(new Date(a, m, d));
const sumar = (a, m, d, n) => k(a, m, d + n);

/** Domingo de Pascua (algoritmo de Meeus/Butcher). Devuelve [mes (0-11), día]. */
export function pascua(a) {
  const b = Math.floor(a / 100), c = a % 100, d = a % 19;
  const e = (19 * d + b - Math.floor(b / 4) - Math.floor((b - Math.floor((8 * b + 13) / 25)) / 3) + 15) % 30;
  const f = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - e - (c % 4)) % 7;
  const g = Math.floor((d + 11 * e + 22 * f) / 451);
  const mes = Math.floor((e + f - 7 * g + 114) / 31), dia = ((e + f - 7 * g + 114) % 31) + 1;
  return [mes - 1, dia];
}

// Ley Emiliani: el festivo pasa al lunes siguiente (si no cae lunes).
function aLunes(a, m, d) {
  const ds = new Date(a, m, d).getDay();
  return k(a, m, d + (ds === 1 ? 0 : (8 - ds) % 7));
}

/** Los 18 festivos de Colombia. */
export function festivosColombia(a) {
  const [pm, pd] = pascua(a);
  return [
    [k(a, 0, 1), 'Año Nuevo'],
    [aLunes(a, 0, 6), 'Día de los Reyes Magos'],
    [aLunes(a, 2, 19), 'Día de San José'],
    [sumar(a, pm, pd, -3), 'Jueves Santo'],
    [sumar(a, pm, pd, -2), 'Viernes Santo'],
    [k(a, 4, 1), 'Día del Trabajo'],
    [sumar(a, pm, pd, 43), 'Ascensión del Señor'],
    [sumar(a, pm, pd, 64), 'Corpus Christi'],
    [sumar(a, pm, pd, 71), 'Sagrado Corazón'],
    [aLunes(a, 5, 29), 'San Pedro y San Pablo'],
    [k(a, 6, 20), 'Día de la Independencia'],
    [k(a, 7, 7), 'Batalla de Boyacá'],
    [aLunes(a, 7, 15), 'La Asunción de la Virgen'],
    [aLunes(a, 9, 12), 'Día de la Raza'],
    [aLunes(a, 10, 1), 'Todos los Santos'],
    [aLunes(a, 10, 11), 'Independencia de Cartagena'],
    [k(a, 11, 8), 'Inmaculada Concepción'],
    [k(a, 11, 25), 'Navidad'],
  ].map(([fecha, nombre]) => ({ fecha, nombre }));
}

// n-ésimo día de la semana del mes (n = -1: el último).
function enesimo(a, m, diaSemana, n) {
  if (n > 0) {
    const primero = new Date(a, m, 1).getDay();
    return k(a, m, 1 + ((diaSemana - primero + 7) % 7) + (n - 1) * 7);
  }
  const ultimo = new Date(a, m + 1, 0);
  return k(a, m, ultimo.getDate() - ((ultimo.getDay() - diaSemana + 7) % 7));
}

/** Días que se celebran aunque no sean feriado. */
export function especiales(a, pais) {
  const comunes = [
    [k(a, 1, 14), 'San Valentín ❤️'],
    [k(a, 2, 8), 'Día de la Mujer'],
    [k(a, 3, 22), 'Día de la Tierra'],
    [k(a, 9, 31), 'Halloween 🎃'],
    [k(a, 11, 24), 'Nochebuena'],
    [k(a, 11, 31), 'Fin de año 🎆'],
  ];
  const porPais = {
    CO: [
      [k(a, 3, 23), 'Día del Idioma'],
      [enesimo(a, 3, 6, -1), 'Día del Niño'],
      [enesimo(a, 4, 0, 2), 'Día de la Madre'],
      [k(a, 4, 15), 'Día del Maestro'],
      [enesimo(a, 5, 0, 3), 'Día del Padre'],
      [enesimo(a, 8, 6, 3), 'Amor y Amistad 💛'],
      [k(a, 11, 7), 'Día de las Velitas 🕯️'],
      [k(a, 11, 16), 'Empiezan las novenas'],
    ],
    MX: [[k(a, 3, 30), 'Día del Niño'], [k(a, 4, 10), 'Día de las Madres'], [enesimo(a, 5, 0, 3), 'Día del Padre'], [k(a, 10, 2), 'Día de Muertos']],
    US: [[enesimo(a, 4, 0, 2), "Mother's Day"], [enesimo(a, 5, 0, 3), "Father's Day"]],
    ES: [[enesimo(a, 4, 0, 1), 'Día de la Madre'], [k(a, 2, 19), 'Día del Padre']],
    AR: [[enesimo(a, 9, 0, 3), 'Día de la Madre'], [enesimo(a, 5, 0, 3), 'Día del Padre'], [k(a, 8, 21), 'Día de la Primavera']],
  };
  return [...comunes, ...(porPais[pais] || [[enesimo(a, 4, 0, 2), 'Día de la Madre'], [enesimo(a, 5, 0, 3), 'Día del Padre']])]
    .map(([fecha, nombre]) => ({ fecha, nombre }));
}

// --- Otros países: API Nager.Date, guardada en el teléfono.
const CACHE = 'calendario-festivos-v1';
let cache = {};
try { cache = JSON.parse(localStorage.getItem(CACHE) || '{}'); } catch { cache = {}; }
const pedidos = new Map();

/** Festivos guardados (o calculados) de un país y año; null si todavía no están. */
export function festivosGuardados(pais, a) {
  if (!pais) return [];
  if (pais === 'CO') return festivosColombia(a);
  return cache[`${pais}-${a}`] || null;
}

/** Baja los festivos de un país y año. Devuelve true si hay datos nuevos. */
export function bajarFestivos(pais, a) {
  const id = `${pais}-${a}`;
  if (!pais || pais === 'CO' || cache[id]) return Promise.resolve(false);
  if (!pedidos.has(id)) {
    pedidos.set(id, fetch(`https://date.nager.at/api/v3/PublicHolidays/${a}/${pais}`)
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(lista => {
        cache[id] = lista.filter(f => f.global !== false).map(f => ({ fecha: f.date, nombre: f.localName || f.name }));
        try { localStorage.setItem(CACHE, JSON.stringify(cache)); } catch { /* sin espacio */ }
        return true;
      })
      .catch(() => false)
      .finally(() => pedidos.delete(id)));
  }
  return pedidos.get(id);
}

// Países: la lista completa de la API (en español) o, sin internet, éstos.
const BASICOS = ['AR', 'BO', 'BR', 'CL', 'CO', 'CR', 'DO', 'EC', 'SV', 'GT', 'HN', 'MX', 'NI', 'PA', 'PY', 'PE', 'PR', 'UY', 'VE', 'ES', 'US', 'CA', 'GB', 'FR', 'DE', 'IT', 'PT'];
export async function paises() {
  let codigos = BASICOS;
  try {
    codigos = cache.__paises || (await (await fetch('https://date.nager.at/api/v3/AvailableCountries')).json()).map(p => p.countryCode);
    if (!cache.__paises) { cache.__paises = codigos; localStorage.setItem(CACHE, JSON.stringify(cache)); }
  } catch { /* sin internet: la lista básica */ }
  if (!codigos.includes('CO')) codigos = [...codigos, 'CO'];
  let nombre = c => c;
  try { const dn = new Intl.DisplayNames(['es'], { type: 'region' }); nombre = c => dn.of(c) || c; } catch { /* navegador viejo */ }
  return codigos.map(c => ({ codigo: c, nombre: nombre(c) })).sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
}

/** Mapa fecha → [{ nombre, tipo: 'festivo' | 'especial' }] para un año. */
export function fechasDelAnio(a, pais, conEspeciales) {
  const mapa = new Map();
  const poner = (f, tipo) => { if (!mapa.has(f.fecha)) mapa.set(f.fecha, []); mapa.get(f.fecha).push({ nombre: f.nombre, tipo }); };
  for (const f of festivosGuardados(pais, a) || []) poner(f, 'festivo');
  if (conEspeciales) for (const f of especiales(a, pais)) poner(f, 'especial');
  return mapa;
}
