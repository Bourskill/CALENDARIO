// Lógica pura del calendario: fechas, repeticiones, avisos y disposiciones del
// lienzo. No toca el DOM, así se puede probar con Node (ver pruebas/).
//
// Las fechas viajan como claves "AAAA-MM-DD" en hora local: se comparan como
// texto y no sufren corrimientos por zona horaria ni cambios de horario.

export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio',
  'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
export const MESES_CORTOS = MESES.map(m => m.slice(0, 3));
export const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
export const DIAS_INICIAL = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];

const pad = n => String(n).padStart(2, '0');

export const clave = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const leer = k => { const [a, m, d] = k.split('-').map(Number); return new Date(a, m - 1, d); };
export const sumarDias = (k, n) => { const d = leer(k); d.setDate(d.getDate() + n); return clave(d); };
// Math.round absorbe la hora de más o de menos de los cambios de horario.
export const diferenciaDias = (a, b) => Math.round((leer(b) - leer(a)) / 864e5);
export const diasDelMes = (a, m) => new Date(a, m + 1, 0).getDate();
export const hoy = () => clave(new Date());
export const diaSemana = k => leer(k).getDay();

/** Fecha y hora (ms) de una clave + "HH:MM" en hora local. */
export function instante(k, hora) {
  const d = leer(k);
  const [h, mi] = (hora || '00:00').split(':').map(Number);
  d.setHours(h, mi, 0, 0);
  return d.getTime();
}

/** Duración en días extra (0 = un solo día). */
export const tramo = ev => (ev.hasta && ev.hasta > ev.fecha ? diferenciaDias(ev.fecha, ev.hasta) : 0);

/**
 * Fechas de inicio de cada repetición del evento que tocan el rango [desde, hasta]
 * (claves, ambos inclusive). Un evento de varios días cuenta si alguno de sus
 * días cae dentro.
 *
 * Repeticiones: diaria, laborables (lun-vie), semanal (con días elegidos),
 * mensual (mismo número de día; si el mes no lo tiene se salta, como el 31) y
 * anual (el 29 de febrero sólo en bisiestos). `cada` = cada cuántas.
 */
export function ocurrencias(ev, desde, hasta) {
  const extra = tramo(ev);
  const rep = ev.repetir || { frec: 'no' };
  const frec = rep.frec || 'no';
  const cada = Math.max(1, parseInt(rep.cada, 10) || 1);
  const tope = rep.hasta && rep.hasta < hasta ? rep.hasta : hasta;
  const excepciones = new Set(ev.excepciones || []);
  const salida = [];
  const sumar = k => {
    if (k < ev.fecha || k > tope || excepciones.has(k)) return;
    if (sumarDias(k, extra) < desde) return;
    salida.push(k);
  };

  if (frec === 'no') {
    if (ev.fecha <= hasta && sumarDias(ev.fecha, extra) >= desde && !excepciones.has(ev.fecha)) salida.push(ev.fecha);
    return salida;
  }

  // Primer inicio que podría tocar el rango.
  let inicio = sumarDias(desde, -extra);
  if (inicio < ev.fecha) inicio = ev.fecha;

  if (frec === 'diaria' || frec === 'laborables' || frec === 'semanal') {
    const dias = frec === 'semanal'
      ? new Set(rep.dias && rep.dias.length ? rep.dias : [diaSemana(ev.fecha)])
      : null;
    // Ancla de semanas: el domingo de la semana del primer evento.
    const ancla = sumarDias(ev.fecha, -diaSemana(ev.fecha));
    for (let k = inicio; k <= tope; k = sumarDias(k, 1)) {
      const ds = diaSemana(k);
      if (frec === 'diaria') {
        if (diferenciaDias(ev.fecha, k) % cada === 0) sumar(k);
      } else if (frec === 'laborables') {
        if (ds >= 1 && ds <= 5) sumar(k);
      } else if (dias.has(ds) && Math.floor(diferenciaDias(ancla, k) / 7) % cada === 0) {
        sumar(k);
      }
    }
    return salida;
  }

  if (frec === 'mensual' || frec === 'anual') {
    const paso = frec === 'anual' ? 12 * cada : cada;
    const base = leer(ev.fecha);
    const dia = base.getDate();
    const ini = leer(inicio);
    const mesesHastaInicio = (ini.getFullYear() - base.getFullYear()) * 12 + ini.getMonth() - base.getMonth();
    let i = Math.max(0, Math.floor(mesesHastaInicio / paso) - 1);
    for (;; i++) {
      const total = base.getMonth() + i * paso;
      const a = base.getFullYear() + Math.floor(total / 12);
      const m = ((total % 12) + 12) % 12;
      if (clave(new Date(a, m, 1)) > tope) break;
      if (dia <= diasDelMes(a, m)) sumar(clave(new Date(a, m, dia)));
    }
    return salida;
  }

  return salida;
}

/** Orden dentro de un día: primero los de todo el día, después por hora. */
export function compararEnDia(a, b) {
  const ta = a.ev.todoElDia || !a.primero ? '' : a.ev.horaInicio || '';
  const tb = b.ev.todoElDia || !b.primero ? '' : b.ev.horaInicio || '';
  return ta.localeCompare(tb) || a.ev.titulo.localeCompare(b.ev.titulo);
}

/**
 * Mapa clave → [{ ev, ocurrencia, primero, ultimo }] con todo lo que pasa cada
 * día del rango. Los eventos de varios días aparecen en cada día que abarcan.
 */
export function indice(eventos, desde, hasta) {
  const mapa = new Map();
  for (const ev of eventos) {
    const extra = tramo(ev);
    for (const oc of ocurrencias(ev, desde, hasta)) {
      for (let i = 0; i <= extra; i++) {
        const k = sumarDias(oc, i);
        if (k < desde || k > hasta) continue;
        if (!mapa.has(k)) mapa.set(k, []);
        mapa.get(k).push({ ev, ocurrencia: oc, primero: i === 0, ultimo: i === extra });
      }
    }
  }
  for (const lista of mapa.values()) lista.sort(compararEnDia);
  return mapa;
}

export const HORA_AVISO_TODO_EL_DIA = '09:00';

/** Momento (ms) en que suena el aviso de una ocurrencia, o null si no tiene. */
export function momentoAviso(ev, ocurrencia) {
  if (ev.aviso == null || ev.aviso === '' || ev.aviso < 0) return null;
  const hora = ev.todoElDia ? HORA_AVISO_TODO_EL_DIA : ev.horaInicio || HORA_AVISO_TODO_EL_DIA;
  return instante(ocurrencia, hora) - Number(ev.aviso) * 60000;
}

/**
 * Avisos que suenan entre `desdeMs` y `hastaMs`, ordenados.
 * Mira hasta una semana más adelante porque un aviso puede ser "1 semana antes".
 */
export function avisosEntre(eventos, desdeMs, hastaMs) {
  const desde = clave(new Date(desdeMs - 864e5));
  const hasta = clave(new Date(hastaMs + 15 * 864e5));
  const salida = [];
  for (const ev of eventos) {
    if (ev.aviso == null || ev.aviso === '') continue;
    for (const oc of ocurrencias(ev, desde, hasta)) {
      if ((ev.hechos || []).includes(oc)) continue;
      const en = momentoAviso(ev, oc);
      if (en != null && en >= desdeMs && en <= hastaMs) salida.push({ ev, ocurrencia: oc, en, id: `${ev.id}|${oc}|${en}` });
    }
  }
  return salida.sort((a, b) => a.en - b.en);
}

export const OPCIONES_AVISO = [
  [-1, 'Sin aviso'], [0, 'A la hora'], [5, '5 min antes'], [10, '10 min antes'],
  [15, '15 min antes'], [30, '30 min antes'], [60, '1 hora antes'], [120, '2 horas antes'],
  [1440, '1 día antes'], [2880, '2 días antes'], [10080, '1 semana antes'],
];

export function textoAviso(min) {
  const o = OPCIONES_AVISO.find(([v]) => v === Number(min));
  return o ? o[1] : `${min} min antes`;
}

export function textoRepeticion(rep) {
  if (!rep || !rep.frec || rep.frec === 'no') return '';
  const cada = Math.max(1, parseInt(rep.cada, 10) || 1);
  const nombres = {
    diaria: ['Todos los días', `Cada ${cada} días`],
    laborables: ['De lunes a viernes', 'De lunes a viernes'],
    semanal: ['Cada semana', `Cada ${cada} semanas`],
    mensual: ['Cada mes', `Cada ${cada} meses`],
    anual: ['Cada año', `Cada ${cada} años`],
  }[rep.frec];
  let t = nombres ? nombres[cada > 1 ? 1 : 0] : '';
  if (rep.frec === 'semanal' && rep.dias && rep.dias.length) {
    t += ': ' + [1, 2, 3, 4, 5, 6, 0].filter(d => rep.dias.includes(d)).map(d => DIAS[d].slice(0, 3).toLowerCase()).join(', ');
  }
  if (rep.hasta) t += ` hasta el ${textoFechaCorta(rep.hasta)}`;
  return t;
}

export function textoFechaCorta(k) {
  const d = leer(k);
  return `${d.getDate()} ${MESES_CORTOS[d.getMonth()].toLowerCase()} ${d.getFullYear()}`;
}

export function textoFechaLarga(k) {
  const d = leer(k);
  return `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()].toLowerCase()}`;
}

/** Celdas de un mes para dibujar la grilla: null = hueco antes del día 1. */
export function celdasMes(anio, mes, inicioSemana = 1) {
  const primero = new Date(anio, mes, 1).getDay();
  const huecos = (primero - inicioSemana + 7) % 7;
  const celdas = Array(huecos).fill(null);
  for (let d = 1; d <= diasDelMes(anio, mes); d++) celdas.push(clave(new Date(anio, mes, d)));
  while (celdas.length % 7) celdas.push(null);
  return celdas;
}

// ---------------------------------------------------------------------------
// Disposiciones del lienzo. Cada una devuelve 12 posiciones {x, y} (esquina
// superior izquierda de cada mes) en coordenadas del lienzo.

export const ANCHO_MES = 224;
export const ALTO_MES = 244;
const SEP = 28;

function grilla(columnas, ordenColumnas = false) {
  const filas = Math.ceil(12 / columnas);
  return Array.from({ length: 12 }, (_, m) => {
    const c = ordenColumnas ? Math.floor(m / filas) : m % columnas;
    const f = ordenColumnas ? m % filas : Math.floor(m / columnas);
    return { x: c * (ANCHO_MES + SEP), y: f * (ALTO_MES + SEP) };
  });
}

export const DISPOSICIONES = {
  almanaque: { nombre: 'Almanaque (3 × 4)', posiciones: () => grilla(3) },
  apaisado: { nombre: 'Apaisado (4 × 3)', posiciones: () => grilla(4) },
  dosColumnas: { nombre: 'Dos columnas', posiciones: () => grilla(2) },
  columnas: { nombre: 'Trimestres en columnas', posiciones: () => grilla(4, true) },
  fila: { nombre: 'Una fila', posiciones: () => grilla(12) },
  columna: { nombre: 'Una columna', posiciones: () => grilla(1) },
  reloj: {
    nombre: 'Reloj (enero arriba)',
    posiciones: () => {
      const r = 560;
      return Array.from({ length: 12 }, (_, m) => {
        const ang = (m / 12) * 2 * Math.PI - Math.PI / 2 + Math.PI / 12;
        return { x: Math.round(r + r * Math.cos(ang)), y: Math.round(r + r * Math.sin(ang)) };
      });
    },
  },
  escalera: {
    nombre: 'Escalera',
    posiciones: () => Array.from({ length: 12 }, (_, m) => ({ x: m * 120, y: m * 150 })),
  },
  zigzag: {
    nombre: 'Serpentina (ida y vuelta)',
    posiciones: () => Array.from({ length: 12 }, (_, m) => {
      const f = Math.floor(m / 3);
      const c = f % 2 ? 2 - (m % 3) : m % 3;
      return { x: c * (ANCHO_MES + SEP), y: f * (ALTO_MES + SEP) };
    }),
  },
};

/** Caja que encierra a todos los meses. */
export function caja(posiciones) {
  const xs = posiciones.map(p => p.x);
  const ys = posiciones.map(p => p.y);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  return { x: x0, y: y0, ancho: Math.max(...xs) + ANCHO_MES - x0, alto: Math.max(...ys) + ALTO_MES - y0 };
}

/** Vista (desplazamiento y zoom) que encuadra la caja en una pantalla. */
export function encuadrar(c, anchoPantalla, altoPantalla, margen = { arriba: 80, abajo: 110, lados: 16 }) {
  const ancho = Math.max(50, anchoPantalla - margen.lados * 2);
  const alto = Math.max(50, altoPantalla - margen.arriba - margen.abajo);
  const escala = Math.min(1.6, Math.max(0.15, Math.min(ancho / c.ancho, alto / c.alto)));
  return {
    x: margen.lados + (ancho - c.ancho * escala) / 2 - c.x * escala,
    y: margen.arriba + (alto - c.alto * escala) / 2 - c.y * escala,
    escala,
  };
}
