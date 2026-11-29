// Exportar e importar .ics (iCalendar), el formato que entienden Google
// Calendar, el calendario del iPhone, Outlook, etc.

import { sumarDias } from './logica.js';

const FREC_A_ICS = { diaria: 'DAILY', laborables: 'WEEKLY', semanal: 'WEEKLY', mensual: 'MONTHLY', anual: 'YEARLY' };
const DIA_ICS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

const escapar = t => String(t || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
const desescapar = t => t.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
const fechaIcs = k => k.replace(/-/g, '');
const fechaHoraIcs = (k, h) => `${fechaIcs(k)}T${(h || '00:00').replace(':', '')}00`;

// Las líneas de .ics no deberían pasar de 75 bytes; se continúan con un espacio.
function plegar(linea) {
  const partes = [];
  let resto = linea;
  while (resto.length > 74) { partes.push(resto.slice(0, 74)); resto = ' ' + resto.slice(74); }
  partes.push(resto);
  return partes.join('\r\n');
}

export function exportarIcs(eventos) {
  const sello = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const l = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lienzo//Calendario//ES', 'CALSCALE:GREGORIAN'];
  for (const ev of eventos) {
    l.push('BEGIN:VEVENT', `UID:${ev.id}@lienzo-calendario`, `DTSTAMP:${sello}`, `SUMMARY:${escapar(ev.titulo)}`);
    const fin = ev.hasta && ev.hasta > ev.fecha ? ev.hasta : ev.fecha;
    if (ev.todoElDia) {
      l.push(`DTSTART;VALUE=DATE:${fechaIcs(ev.fecha)}`, `DTEND;VALUE=DATE:${fechaIcs(sumarDias(fin, 1))}`);
    } else {
      l.push(`DTSTART:${fechaHoraIcs(ev.fecha, ev.horaInicio)}`);
      l.push(`DTEND:${fechaHoraIcs(fin, ev.horaFin || ev.horaInicio)}`);
    }
    if (ev.lugar) l.push(`LOCATION:${escapar(ev.lugar)}`);
    const notas = [ev.con ? `Con: ${ev.con}` : '', ev.notas || ''].filter(Boolean).join('\n');
    if (notas) l.push(`DESCRIPTION:${escapar(notas)}`);
    const rep = ev.repetir;
    if (rep && rep.frec && rep.frec !== 'no') {
      let r = `RRULE:FREQ=${FREC_A_ICS[rep.frec]}`;
      if (rep.frec !== 'laborables' && rep.cada > 1) r += `;INTERVAL=${rep.cada}`;
      if (rep.frec === 'laborables') r += ';BYDAY=MO,TU,WE,TH,FR';
      if (rep.frec === 'semanal' && rep.dias && rep.dias.length) r += `;BYDAY=${rep.dias.map(d => DIA_ICS[d]).join(',')}`;
      if (rep.hasta) r += `;UNTIL=${fechaIcs(rep.hasta)}T235959`;
      l.push(r);
      for (const ex of ev.excepciones || []) {
        l.push(ev.todoElDia ? `EXDATE;VALUE=DATE:${fechaIcs(ex)}` : `EXDATE:${fechaHoraIcs(ex, ev.horaInicio)}`);
      }
    }
    if (ev.aviso != null && ev.aviso >= 0) {
      l.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapar(ev.titulo)}`, `TRIGGER:-PT${ev.aviso}M`, 'END:VALARM');
    }
    l.push('END:VEVENT');
  }
  l.push('END:VCALENDAR');
  return l.map(plegar).join('\r\n') + '\r\n';
}

// "20261129" o "20261129T153000" (con o sin Z) → { fecha, hora }
function leerFechaIcs(valor) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{0,2}(Z)?)?/.exec(valor);
  if (!m) return null;
  if (m[4] && m[6]) {
    // Hora UTC: pasarla a hora local.
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
    const p = n => String(n).padStart(2, '0');
    return { fecha: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, hora: `${p(d.getHours())}:${p(d.getMinutes())}` };
  }
  return { fecha: `${m[1]}-${m[2]}-${m[3]}`, hora: m[4] ? `${m[4]}:${m[5]}` : null };
}

/** Devuelve eventos en el formato de la app (sin id; los pone quien importa). */
export function importarIcs(texto) {
  const lineas = texto.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  const eventos = [];
  let ev = null, enAlarma = false;
  for (const linea of lineas) {
    if (linea === 'BEGIN:VEVENT') { ev = { props: {}, exdates: [], alarma: null }; continue; }
    if (!ev) continue;
    if (linea === 'BEGIN:VALARM') { enAlarma = true; continue; }
    if (linea === 'END:VALARM') { enAlarma = false; continue; }
    if (linea === 'END:VEVENT') { eventos.push(ev); ev = null; continue; }
    const i = linea.indexOf(':');
    if (i < 0) continue;
    const [nombre] = linea.slice(0, i).split(';');
    const valor = linea.slice(i + 1);
    if (enAlarma) {
      if (nombre === 'TRIGGER') {
        const m = /^-P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(valor);
        if (m) ev.alarma = (+(m[1] || 0)) * 10080 + (+(m[2] || 0)) * 1440 + (+(m[3] || 0)) * 60 + (+(m[4] || 0));
      }
      continue;
    }
    if (nombre === 'EXDATE') ev.exdates.push(...valor.split(','));
    else ev.props[nombre] = valor;
  }

  const salida = [];
  for (const { props, exdates, alarma } of eventos) {
    const ini = props.DTSTART && leerFechaIcs(props.DTSTART);
    if (!ini) continue;
    const fin = props.DTEND && leerFechaIcs(props.DTEND);
    const todoElDia = !ini.hora;
    let hasta = null;
    if (fin) {
      // En .ics el fin de un evento de todo el día es exclusivo.
      const ultimo = todoElDia ? sumarDias(fin.fecha, -1) : fin.fecha;
      if (ultimo > ini.fecha) hasta = ultimo;
    }
    const nuevo = {
      titulo: desescapar(props.SUMMARY || 'Sin título'),
      tipo: 'evento',
      fecha: ini.fecha,
      hasta,
      todoElDia,
      horaInicio: ini.hora,
      horaFin: fin && fin.hora ? fin.hora : null,
      lugar: props.LOCATION ? desescapar(props.LOCATION) : '',
      notas: props.DESCRIPTION ? desescapar(props.DESCRIPTION) : '',
      aviso: alarma,
      color: null,
      repetir: { frec: 'no' },
      excepciones: exdates.map(leerFechaIcs).filter(Boolean).map(x => x.fecha),
    };
    if (props.RRULE) {
      const r = Object.fromEntries(props.RRULE.split(';').map(p => p.split('=')));
      const dias = r.BYDAY ? r.BYDAY.split(',').map(d => DIA_ICS.indexOf(d.slice(-2))).filter(d => d >= 0) : [];
      const frec = { DAILY: 'diaria', WEEKLY: 'semanal', MONTHLY: 'mensual', YEARLY: 'anual' }[r.FREQ];
      if (frec) {
        nuevo.repetir = { frec, cada: +(r.INTERVAL || 1), hasta: r.UNTIL ? leerFechaIcs(r.UNTIL).fecha : null };
        if (frec === 'semanal') {
          if (dias.length === 5 && [1, 2, 3, 4, 5].every(d => dias.includes(d)) && nuevo.repetir.cada === 1) nuevo.repetir.frec = 'laborables';
          else nuevo.repetir.dias = dias;
        }
      }
    }
    salida.push(nuevo);
  }
  return salida;
}
