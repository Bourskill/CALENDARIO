// Interpreta frases dichas en voz alta ("mañana a las 3 de la tarde cita con el dentista")
// y las convierte en un evento del calendario. No usa internet: todo es local.

const pad = n => String(n).padStart(2, '0');
const clave = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const mas = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const NUMEROS = {
  un: 1, uno: 1, una: 1, primero: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19,
  veinte: 20, veintiuno: 21, veintiun: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25,
  veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cuarentaicinco: 45,
};

// Minúsculas, sin tildes y con los números escritos en palabras pasados a cifras.
function normalizar(t) {
  let s = ` ${t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')} `
    .replace(/[¿?¡!,;.]+(?!\d)/g, ' ')
    .replace(/treinta y uno/g, '31').replace(/cuarenta y cinco/g, '45');
  s = s.replace(/(?<=\s)[a-z]+(?=\s)/g, w => (w in NUMEROS && !['un', 'una'].includes(w) ? String(NUMEROS[w]) : w));
  return s.replace(/\s+/g, ' ');
}
const num = w => (/^\d+$/.test(w) ? +w : NUMEROS[w]);
const NUM = '(\\d{1,2}|un|una|uno)';
const DIA = `(${DIAS.join('|')})`;
const MES = `(${MESES.join('|')})`;

const PRIMERA_MAYUSCULA = t => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * @param {string} texto lo que se dictó
 * @param {Date} ahora
 * @returns {{titulo, tipo, fecha, todoElDia, horaInicio, horaFin, repetir, importante, aviso}}
 */
export function interpretar(texto, ahora = new Date()) {
  let s = normalizar(texto);
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  const quitar = re => { const m = s.match(re); if (m) s = s.replace(m[0], ' '); return m; };
  let m;

  // ---- Importante ----
  const importante = !!quitar(/\s(es |muy )?(importante|urgente)\s/);

  // ---- Aviso: "avisame 1 hora antes", "con aviso de 30 minutos" ----
  let aviso = null;
  if ((m = quitar(new RegExp(`\\s(avisame|recuerdamelo|con aviso de|aviso de|avisar)\\s${NUM}\\s(minutos?|horas?|dias?|semanas?)(\\santes)?\\s`)))) {
    const n = num(m[2]), u = m[3];
    aviso = u.startsWith('min') ? n : u.startsWith('hora') ? n * 60 : u.startsWith('dia') ? n * 1440 : n * 10080;
  }

  // ---- Repetición ----
  let repetir = { frec: 'no' };
  if (quitar(/\s(todos los dias|cada dia|diariamente|a diario)\s/)) repetir = { frec: 'diaria', cada: 1 };
  else if (quitar(/\s(de lunes a viernes|entre semana|todos los dias laborables)\s/)) repetir = { frec: 'laborables', cada: 1 };
  else if ((m = quitar(new RegExp(`\\s(todos los|cada)\\s${DIA}s?((\\s(y|,)\\s?(los\\s)?${DIA}s?)*)\\s`)))) {
    const dias = [...m[0].matchAll(new RegExp(DIA, 'g'))].map(x => DIAS.indexOf(x[1]));
    repetir = { frec: 'semanal', cada: 1, dias: [...new Set(dias)].sort() };
  } else if (quitar(/\s(cada semana|todas las semanas|semanalmente)\s/)) repetir = { frec: 'semanal', cada: 1 };
  else if (quitar(/\s(cada mes|todos los meses|mensualmente)\s/)) repetir = { frec: 'mensual', cada: 1 };
  else if (quitar(/\s(cada ano|todos los anos|anualmente)\s/)) repetir = { frec: 'anual', cada: 1 };

  // ---- Hora ----
  let horaInicio = null, horaFin = null, parte = null;
  if ((m = quitar(/\s(de|en|por) la (manana|tarde|noche|madrugada)\s/))) parte = m[2];
  else if ((m = quitar(/\s(al |a )?(mediodia|medio dia)\s/))) { horaInicio = '12:00'; }
  else if ((m = quitar(/\s(a la |a )?medianoche\s/))) { horaInicio = '00:00'; }
  const leerHora = (h, min, ampm) => {
    let hh = num(h), mm = min ? +min : 0;
    if (hh == null || hh > 23 || mm > 59) return null;
    const p = ampm || parte;
    if (p && /pm|p m|tarde|noche/.test(p) && hh < 12) hh += 12;
    else if (p && /am|a m|manana|madrugada/.test(p) && hh === 12) hh = 0;
    else if (!p && hh >= 1 && hh <= 6) hh += 12; // "a las 3" casi siempre es de la tarde
    return `${pad(hh)}:${pad(mm)}`;
  };
  const H = `${NUM}(?::(\\d{2})|\\s(?:y\\s)?(media|cuarto|\\d{2}))?(?:\\s(am|pm|a m|p m))?`;
  const minDe = x => (x === 'media' ? '30' : x === 'cuarto' ? '15' : x);
  if ((m = quitar(new RegExp(`\\s(desde las|desde la|de las|de la|entre las|desde|de)\\s${H}\\s(hasta las|hasta la|a las|a la|y las|y la|hasta|a)\\s${H}\\s`)))) {
    horaInicio = leerHora(m[2], m[3] || minDe(m[4]), m[5]);
    horaFin = leerHora(m[7], m[8] || minDe(m[9]), m[10]);
    if (horaFin && horaInicio && horaFin <= horaInicio && !m[10] && +horaFin.slice(0, 2) < 12) horaFin = `${pad(+horaFin.slice(0, 2) + 12)}${horaFin.slice(2)}`;
  } else if ((m = quitar(new RegExp(`\\s(a las|a la|tipo|como a las|sobre las|para las|para la)\\s${H}(\\smenos cuarto)?\\s`)))) {
    horaInicio = leerHora(m[2], m[3] || minDe(m[4]), m[5]);
    if (horaInicio && m[6]) { const [h, mi] = horaInicio.split(':').map(Number); const t = h * 60 + mi - 15; horaInicio = `${pad(Math.floor(t / 60))}:${pad(t % 60)}`; }
  }
  if (!horaInicio && parte) horaInicio = { manana: '09:00', tarde: '15:00', noche: '20:00', madrugada: '05:00' }[parte];

  // ---- Fecha ----
  let fecha = null;
  const proximoDia = (d, saltar) => { let n = (d - hoy.getDay() + 7) % 7; if (n === 0 || saltar) n = n === 0 ? 7 : n + (saltar && n < 7 ? 7 : 0); return mas(hoy, n); };
  if (quitar(/\spasado manana\s/)) fecha = mas(hoy, 2);
  else if (quitar(/\s(manana)\s/)) fecha = mas(hoy, 1);
  else if (quitar(/\s(hoy|esta noche|esta tarde)\s/)) fecha = hoy;
  else if ((m = quitar(new RegExp(`\\s(en|dentro de)\\s${NUM}\\s(dias?|semanas?|mes|meses)\\s`)))) {
    const n = num(m[2]);
    if (m[3].startsWith('dia')) fecha = mas(hoy, n);
    else if (m[3].startsWith('semana')) fecha = mas(hoy, 7 * n);
    else { fecha = new Date(hoy); fecha.setMonth(fecha.getMonth() + n); }
  } else if ((m = quitar(new RegExp(`\\s(el |este |esta |para el )?(proximo |siguiente )?${DIA}( que viene| de la otra semana| de la proxima semana)?\\s`)))) {
    const d = DIAS.indexOf(m[3]);
    fecha = proximoDia(d, false);
    if (m[4] && /otra|proxima/.test(m[4])) fecha = mas(fecha, 7);
  } else if ((m = quitar(new RegExp(`\\s(el |para el )?(?:${DIA} )?(\\d{1,2})( de)? ${MES}( de (\\d{4}))?\\s`)))) {
    const d = +m[3], mes = MESES.indexOf(m[5]);
    let a = m[7] ? +m[7] : hoy.getFullYear();
    fecha = new Date(a, mes, d);
    if (!m[7] && fecha < hoy) fecha = new Date(a + 1, mes, d);
  } else if ((m = quitar(/\s(el |para el )?(\d{1,2})\/(\d{1,2})(\/(\d{2,4}))?\s/))) {
    let a = m[5] ? (+m[5] < 100 ? 2000 + +m[5] : +m[5]) : hoy.getFullYear();
    fecha = new Date(a, +m[3] - 1, +m[2]);
    if (!m[5] && fecha < hoy) fecha = new Date(a + 1, +m[3] - 1, +m[2]);
  } else if ((m = quitar(/\s(el dia|el)\s(\d{1,2})\s/))) {
    const d = +m[2];
    if (d >= 1 && d <= 31) {
      fecha = new Date(hoy.getFullYear(), hoy.getMonth(), d);
      if (fecha < hoy) fecha = new Date(hoy.getFullYear(), hoy.getMonth() + 1, d);
    }
  } else if ((m = quitar(/\s(la (semana|proxima semana|otra semana) que viene|la proxima semana|la otra semana)\s/))) {
    fecha = proximoDia(1, false);
  }
  if (!fecha && repetir.frec === 'semanal' && repetir.dias?.length) fecha = proximoDia(repetir.dias[0], false);
  if (!fecha) {
    // Sin fecha: hoy, o mañana si la hora ya pasó.
    fecha = hoy;
    if (horaInicio) {
      const [h, mi] = horaInicio.split(':').map(Number);
      if (h * 60 + mi <= ahora.getHours() * 60 + ahora.getMinutes()) fecha = mas(hoy, 1);
    }
  }

  // ---- Tipo ----
  const crudo = s;
  let tipo = 'evento';
  if (/\s(cumpleanos|cumple)\s/.test(crudo)) tipo = 'cumple';
  else if (/\s(cita|medico|medica|doctor|doctora|dentista|odontologo|odontologa|consulta|control|examen medico|entrevista|reunion con)\s/.test(crudo)) tipo = 'cita';
  else if (/^\s*((que )?(tengo que|debo|hay que) )?(pagar|comprar|llamar|enviar|mandar|entregar|recoger|hacer|terminar|llevar|sacar|renovar|tarea|estudiar)\s/.test(crudo.replace(/^\s*(recuerdame|recordarme|recordar|anota|anotar|apunta|apuntar|agenda|agendar|pon|ponme|un recordatorio|recordatorio)( de| para| que| a)?\s/, ' '))) tipo = 'tarea';
  if (tipo === 'cumple') { repetir = { frec: 'anual', cada: 1 }; horaInicio = null; horaFin = null; }

  // ---- Título: lo que queda, sin muletillas ----
  let titulo = s
    .replace(/^\s*(oye |hola |por favor )*/, ' ')
    .replace(/^\s*(recuerdame|recordarme|recordar|recuerda|anota|anotar|apunta|apuntar|agenda|agendar|agendame|programa|programar|pon|ponme|crea|crear|guarda|guardar|nuevo|nueva|un recordatorio|recordatorio|una cita|un evento|evento)(\s(de|para|que|a|el|la|una|un))*\s/, ' ')
    .replace(/^\s*(que )?(tengo que|debo|hay que|tengo|hay)\s(una |un )?/, ' ')
    .replace(/\s(por favor|porfa|gracias)\s/g, ' ')
    .replace(/\s+/g, ' ').trim()
    .replace(/^(de|para|que|a|el|la|en|y|con)\s/, '')
    .replace(/\s(de|para|que|a|el|la|en|y|con|las|los)$/, '')
    .trim();
  if (!titulo) titulo = tipo === 'cumple' ? 'Cumpleaños' : tipo === 'cita' ? 'Cita' : 'Recordatorio';
  // Recupera tildes y mayúsculas del texto original cuando se puede.
  titulo = recuperarTildes(titulo, texto);

  const todoElDia = !horaInicio;
  if (horaInicio && !horaFin) {
    const [h, mi] = horaInicio.split(':').map(Number);
    const t = Math.min(23 * 60 + 59, h * 60 + mi + 60);
    horaFin = `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
  }
  return {
    titulo: PRIMERA_MAYUSCULA(titulo), tipo, fecha: clave(fecha), todoElDia,
    horaInicio: todoElDia ? null : horaInicio, horaFin: todoElDia ? null : horaFin,
    repetir, importante: importante && tipo !== 'cumple', aviso,
  };
}

// Busca en el texto original cada palabra del título para devolverle sus tildes.
function recuperarTildes(titulo, original) {
  const palabras = original.split(/\s+/).map(w => w.replace(/[¿?¡!,;.]/g, ''));
  const mapa = new Map(palabras.map(w => [w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), w]));
  return titulo.split(' ').map(w => mapa.get(w) ?? w).join(' ');
}

/** Divide un dictado largo en varios recordatorios ("... y también ...", "otro: ..."). */
export function separar(texto) {
  return texto
    .split(/\s*(?:\.\s+|;\s*|\b(?:y también|y además|además|otro recordatorio|otra cosa|y otro|y otra)\b[:,]?\s*)/i)
    .map(t => t.trim()).filter(t => t.length > 2);
}
