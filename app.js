// Lienzo · Calendario. Interfaz: el lienzo con los meses sueltos, la vista de
// mes, el editor de eventos, la agenda, los avisos y los ajustes.

import * as L from './logica.js';
import { exportarIcs, importarIcs } from './ics.js';
import * as N from './nativo.js';
import * as F from './festivos.js';
import * as V from './voz.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const COLORES = ['#2f6fde', '#e5484d', '#f76b15', '#d99a1e', '#30a46c', '#12a594', '#8e4ec6', '#d6409f', '#7c7a75'];
const COLOR_TIPO = { evento: COLORES[0], cita: COLORES[6], tarea: COLORES[4], cumple: COLORES[7] };
const colorDe = ev => ev.color || COLOR_TIPO[ev.tipo] || COLORES[0];
const PASO_PUNTOS = 24;
const W = L.ANCHO_MES, H = L.ALTO_MES;
const unos = () => Array(12).fill(1);

// ---------------------------------------------------------------------------
// Estado y guardado (todo en el teléfono, localStorage)

const ALMACEN = 'lienzo-calendario-v1';
const estado = cargar();

function cargar() {
  const base = {
    eventos: [],
    posiciones: L.DISPOSICIONES.almanaque.posiciones(),
    capas: [...Array(12).keys()],
    escalas: unos(),
    vista: null,
    ajustes: { inicioSemana: 1, bloqueado: false, guias: true, pais: 'CO', especiales: true, ver: {}, avisoDefecto: 15, pistaVista: false, anticipo: 30, anticipoTipos: { festivo: true, especial: true, cumple: true, importante: true } },
    ordenes: [],
    avisados: {},
  };
  try {
    const d = JSON.parse(localStorage.getItem(ALMACEN) || 'null');
    if (d && typeof d === 'object') {
      Object.assign(base, d, { ajustes: { ...base.ajustes, ...(d.ajustes || {}) } });
      if (!Array.isArray(base.posiciones) || base.posiciones.length !== 12) base.posiciones = L.DISPOSICIONES.almanaque.posiciones();
      if (!Array.isArray(base.capas) || base.capas.length !== 12) base.capas = [...Array(12).keys()];
      if (!Array.isArray(base.escalas) || base.escalas.length !== 12) base.escalas = unos();
      base.escalas = base.escalas.map(e => (Number.isFinite(e) ? L.limitarEscalaMes(e) : 1));
      delete base.ajustes.iman; // la grilla imantada se reemplazó por las guías
    }
  } catch { /* datos dañados: se empieza de cero */ }
  return base;
}

let guardadoFallo = false;
function guardar() {
  try { localStorage.setItem(ALMACEN, JSON.stringify(estado)); guardadoFallo = false; }
  catch { if (!guardadoFallo) tostada('No se pudo guardar en este teléfono'); guardadoFallo = true; }
}
let esperaGuardar = 0;
const guardarLuego = () => { clearTimeout(esperaGuardar); esperaGuardar = setTimeout(guardar, 400); };

const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// Cada cambio en los eventos pasa por acá.
function cambio() {
  indiceAnio = null;
  guardar();
  dibujarMeses();
  if (abierta('hoja-mes')) dibujarMesGrande();
  if (abierta('hoja-dia')) dibujarDiaHoras();
  if (abierta('hoja-agenda')) dibujarAgenda();
  programarAvisos();
  actualizarPanel();
}

// Mosaico del panel de control (APK): lo próximo de las dos semanas que vienen.
function actualizarPanel() {
  if (!N.nativo) return;
  const hoyK = L.hoy(), hasta = L.sumarDias(hoyK, 14);
  const idx = L.indice(estado.eventos, hoyK, hasta);
  const lista = [];
  // Día por día; dentro de cada día primero lo que tiene hora (un evento de
  // todo el día no tapa al de las 9) y después lo de todo el día.
  for (const k of [...idx.keys()].sort()) {
    const inicioDia = L.instante(k, '00:00'), finDia = L.instante(L.sumarDias(k, 1), '00:00');
    const pendientes = idx.get(k).filter(e => !(e.ev.tipo === 'tarea' && (e.ev.hechos || []).includes(e.ocurrencia)));
    const { todoElDia, conHora } = L.horarioDelDia(pendientes);
    for (const e of conHora) lista.push({ ini: inicioDia + e.ini * 6e4, fin: inicioDia + e.fin * 6e4, titulo: e.ev.titulo, todoElDia: false });
    for (const e of todoElDia) lista.push({ ini: inicioDia, fin: finDia, titulo: e.ev.titulo, todoElDia: true });
  }
  N.actualizarPanel(lista.slice(0, 40));
}

// ---------------------------------------------------------------------------
// Lienzo

const lienzo = $('#lienzo');

// Bordes del sistema (barra de estado, barra de gestos o botones de Android).
// Si Android ya dejó la app entre las barras, no hay que descontarlas otra vez:
// eso dejaba un hueco de más arriba y abajo en algunos teléfonos.
function ajustarBordes() {
  if (!N.nativo) return;
  const enUnCampo = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
  if (enUnCampo) return; // con el teclado abierto la medida no sirve
  const vertical = innerHeight >= innerWidth;
  const tapado = vertical ? screen.height - innerHeight : screen.width - innerWidth;
  const raiz = document.documentElement.style;
  if (tapado > 24) {
    raiz.setProperty('--arriba', '0px');
    raiz.setProperty('--abajo', '0px');
  } else {
    raiz.removeProperty('--arriba');
    raiz.removeProperty('--abajo');
  }
}
ajustarBordes();
addEventListener('resize', ajustarBordes);
const mundo = $('#mundo');
let anio = new Date().getFullYear();
let indiceAnio = null;
let vista = estado.vista || { x: 0, y: 0, escala: 1 };

function indiceDelAnio() {
  if (!indiceAnio) indiceAnio = L.indice(estado.eventos, `${anio}-01-01`, `${anio}-12-31`);
  return indiceAnio;
}

const tono = m => (205 + m * 30) % 360;

// Festivos del país elegido y fechas especiales (San Valentín, Día de la Madre…).
const fechasCache = new Map();
function fechasEspeciales(a) {
  const { pais, especiales } = estado.ajustes;
  const id = `${a}-${pais}-${especiales}`;
  if (!fechasCache.has(id)) {
    if (F.festivosGuardados(pais, a) === null) {
      F.bajarFestivos(pais, a).then(nuevo => { if (nuevo) { fechasCache.clear(); redibujarFechas(); } });
    }
    fechasCache.set(id, F.fechasDelAnio(a, pais, especiales));
  }
  return fechasCache.get(id);
}
const fechasDe = k => fechasEspeciales(+k.slice(0, 4)).get(k) || [];
// Filtro "Ver": qué tipos de días se marcan (todos, salvo los que se apaguen).
const FILTROS = [
  ['festivo', 'Festivos', '🎉', 'Fechas'], ['cumple', 'Cumpleaños', '🎂', 'Fechas'], ['especial', 'Fechas especiales', '⭐', 'Fechas'],
  ['evento', 'Eventos', '📌', 'Lo mío'], ['cita', 'Citas', '👤', 'Lo mío'], ['tarea', 'Tareas', '✅', 'Lo mío'],
];
const ICONO_FECHA = { festivo: '🎉', cumple: '🎂', especial: '⭐' };
// Un dibujito por mes, como detalle en la cabecera de cada tarjeta.
const EMOJI_MES = ['❄️', '💘', '🌱', '🌷', '🌸', '☀️', '🏖️', '🪁', '📚', '🎃', '🍂', '🎄'];
const veo = t => estado.ajustes.ver?.[t] !== false;
const visibles = lista => lista.filter(e => veo(e.ev.tipo || 'evento'));
// El cuadro del día se rellena: festivo > cumpleaños > fecha especial.
function claseFecha(k, lista = []) {
  const f = fechasDe(k);
  if (veo('festivo') && f.some(x => x.tipo === 'festivo')) return 'festivo';
  if (veo('cumple') && lista.some(e => e.ev.tipo === 'cumple')) return 'cumple';
  if (veo('especial') && f.some(x => x.tipo === 'especial')) return 'especial';
  return '';
}
const chipsFecha = k => fechasDe(k).filter(f => veo(f.tipo)).map(f => `<span class="chip-fecha ${f.tipo}">${f.tipo === 'festivo' ? '🎉 Festivo · ' : '⭐ '}${esc(f.nombre)}</span>`).join('');
function redibujarFechas() {
  dibujarMeses();
  if (abierta('hoja-mes')) dibujarMesGrande();
  if (abierta('hoja-dia')) dibujarDiaHoras();
}

function iniciales() {
  const ini = estado.ajustes.inicioSemana;
  return Array.from({ length: 7 }, (_, i) => L.DIAS_INICIAL[(i + ini) % 7]);
}

function dibujarMeses() {
  const idx = indiceDelAnio();
  const hoyK = L.hoy();
  const cab = iniciales().map(d => `<span>${d}</span>`).join('');
  let html = '';
  for (let m = 0; m < 12; m++) {
    let cuenta = 0;
    const dias = L.celdasMes(anio, m, estado.ajustes.inicioSemana).map(k => {
      if (!k) return '<span></span>';
      const todos = idx.get(k) || [];
      const lista = visibles(todos);
      cuenta += lista.filter(e => e.primero).length;
      const colores = [...new Set(lista.filter(e => e.ev.tipo !== 'cumple').map(e => colorDe(e.ev)))].slice(0, 3);
      const ds = L.diaSemana(k);
      const clases = [k === hoyK ? 'hoy' : '', ds === 0 || ds === 6 ? 'finde' : '', claseFecha(k, todos)].join(' ').trim();
      const puntos = colores.length ? `<span class="puntos">${colores.map(c => `<i style="--c:${c}"></i>`).join('')}</span>` : '';
      return `<span data-d="${k}"${clases ? ` class="${clases}"` : ''}><b>${+k.slice(8)}</b>${puntos}</span>`;
    }).join('');
    const actual = hoyK.startsWith(`${anio}-${String(m + 1).padStart(2, '0')}`) ? ' actual' : '';
    html += `<div class="mes${actual}" data-m="${m}" style="--tono:${tono(m)}">
      <div class="mes-cab"><span class="mes-emoji" aria-hidden="true">${EMOJI_MES[m]}</span><span class="mes-nombre">${L.MESES[m]}</span><span class="mes-cuenta">${cuenta ? cuenta : ''}</span></div>
      <div class="mes-sem">${cab}</div><div class="mes-dias">${dias}</div><span class="tirador" aria-hidden="true"></span></div>`;
  }
  mundo.innerHTML = html;
  posicionarTodos();
  if (typeof senalado === 'number') tarjeta(senalado)?.classList.add('senalado');
  $('#anio').textContent = anio;
}

const tarjeta = m => mundo.children[m];

const rect = m => L.rectMes(estado.posiciones[m], estado.escalas[m]);

function posicionar(m) {
  const el = tarjeta(m), p = estado.posiciones[m], e = estado.escalas[m];
  if (!el) return;
  // Se escala desde el centro (así "levantar" crece parejo); la esquina queda en p.
  el.style.transform = `translate(${p.x + W * (e - 1) / 2}px, ${p.y + H * (e - 1) / 2}px) scale(${e})`;
  el.style.zIndex = estado.capas.indexOf(m) + 1;
}
function posicionarTodos() { for (let m = 0; m < 12; m++) posicionar(m); }

function aplicarVista() {
  mundo.style.transform = `translate(${vista.x}px, ${vista.y}px) scale(${vista.escala})`;
  // Los puntos del fondo siguen al zoom, pero nunca quedan más juntos que 16 px
  // (alejado, una trama tan fina se ve como ruido).
  let paso = PASO_PUNTOS * vista.escala;
  while (paso < 16) paso *= 2;
  lienzo.style.setProperty('--paso', `${paso}px`);
  lienzo.style.setProperty('--px', `${vista.x % paso}px`);
  lienzo.style.setProperty('--py', `${vista.y % paso}px`);
}
const guardarVista = () => { estado.vista = { ...vista }; guardarLuego(); };

const aMundo = (x, y) => ({ x: (x - vista.x) / vista.escala, y: (y - vista.y) / vista.escala });
const limitarEscala = s => Math.min(3, Math.max(0.15, s));

function zoomEn(x, y, escala) {
  const w = aMundo(x, y);
  vista.escala = limitarEscala(escala);
  vista.x = x - w.x * vista.escala;
  vista.y = y - w.y * vista.escala;
  aplicarVista();
}

function animar(fn) {
  mundo.classList.add('animando');
  fn();
  clearTimeout(animar.t);
  animar.t = setTimeout(() => mundo.classList.remove('animando'), 480);
}

function encuadrarTodo(conAnimacion = true) {
  const hacer = () => { vista = L.encuadrar(L.caja(estado.posiciones, estado.escalas), innerWidth, innerHeight); aplicarVista(); guardarVista(); };
  conAnimacion ? animar(hacer) : hacer();
}

function centrarEnMes(m) {
  const r = rect(m);
  const escala = limitarEscala(Math.min((innerWidth - 40) / r.w, (innerHeight - 220) / r.h, 1.6));
  animar(() => {
    vista = {
      escala,
      x: innerWidth / 2 - (r.x + r.w / 2) * escala,
      y: (innerHeight - 30) / 2 - (r.y + r.h / 2) * escala,
    };
    aplicarVista();
  });
  guardarVista();
}

function traerAlFrente(m) {
  estado.capas = estado.capas.filter(x => x !== m).concat(m);
  for (let i = 0; i < 12; i++) tarjeta(i).style.zIndex = estado.capas.indexOf(i) + 1;
}

// --- Gestos: un dedo mueve el lienzo, mantener apretado un mes lo levanta,
// dos dedos acercan/alejan. Con un mes levantado, un segundo dedo lo agranda o
// achica. Con mouse, arrastrar un mes lo mueve directo y su esquina lo escala.

const punteros = new Map();
let gesto = null;
let esperaLevantar = 0;

lienzo.addEventListener('contextmenu', e => e.preventDefault());

lienzo.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  lienzo.setPointerCapture(e.pointerId);
  punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (punteros.size === 1) {
    const el = e.target.closest('.mes');
    if (el && e.target.closest('.tirador') && !estado.ajustes.bloqueado) {
      const m = +el.dataset.m;
      gesto = { tipo: 'tamano', id: e.pointerId, m };
      traerAlFrente(m);
      el.classList.add('escalando');
      lienzo.classList.add('arrastrando');
      return;
    }
    gesto = {
      tipo: 'pendiente', id: e.pointerId, x0: e.clientX, y0: e.clientY, vista0: { ...vista },
      m: el ? +el.dataset.m : null, dia: e.target.closest('[data-d]')?.dataset.d || null,
      directo: e.pointerType === 'mouse',
    };
    if (el && !estado.ajustes.bloqueado && !gesto.directo) {
      esperaLevantar = setTimeout(() => { if (gesto && gesto.tipo === 'pendiente') levantar(); }, 300);
    }
  } else if (punteros.size === 2) {
    clearTimeout(esperaLevantar);
    const [a, b] = [...punteros.values()];
    if (gesto && gesto.tipo === 'tarjeta') {
      // Segundo dedo sobre un mes levantado: pellizcar cambia su tamaño.
      const r = rect(gesto.m);
      gesto = {
        tipo: 'escalar', m: gesto.m, d0: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        e0: estado.escalas[gesto.m], centro: { x: r.x + r.w / 2, y: r.y + r.h / 2 },
      };
      dibujarGuias();
      return;
    }
    if (gesto && gesto.tipo === 'tamano') return;
    gesto = { tipo: 'pellizco', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, c0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, vista0: { ...vista } };
  }
});

lienzo.addEventListener('pointermove', e => {
  const p = punteros.get(e.pointerId);
  if (!p || !gesto) return;
  p.x = e.clientX; p.y = e.clientY;
  if (gesto.tipo === 'pendiente') {
    if (Math.hypot(p.x - gesto.x0, p.y - gesto.y0) < 8) return;
    clearTimeout(esperaLevantar);
    if (gesto.directo && gesto.m != null && !estado.ajustes.bloqueado) levantar(gesto.x0, gesto.y0);
    else { gesto.tipo = 'pan'; lienzo.classList.add('arrastrando'); }
  }
  if (gesto.tipo === 'pan' && e.pointerId === gesto.id) {
    vista.x = gesto.vista0.x + p.x - gesto.x0;
    vista.y = gesto.vista0.y + p.y - gesto.y0;
    aplicarVista();
  } else if (gesto.tipo === 'tarjeta' && e.pointerId === gesto.id) {
    gesto.libre = e.altKey;
    moverTarjeta(p.x, p.y);
  } else if (gesto.tipo === 'escalar' && punteros.size >= 2) {
    const [a, b] = [...punteros.values()];
    escalarMes(gesto.m, gesto.e0 * Math.hypot(a.x - b.x, a.y - b.y) / gesto.d0, gesto.centro);
  } else if (gesto.tipo === 'tamano' && e.pointerId === gesto.id) {
    const w = aMundo(p.x, p.y), q = estado.posiciones[gesto.m];
    escalarMes(gesto.m, Math.max((w.x - q.x) / W, (w.y - q.y) / H));
  } else if (gesto.tipo === 'pellizco' && punteros.size >= 2) {
    const [a, b] = [...punteros.values()];
    const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const v0 = gesto.vista0;
    const escala = limitarEscala(v0.escala * Math.hypot(a.x - b.x, a.y - b.y) / gesto.d0);
    const w = { x: (gesto.c0.x - v0.x) / v0.escala, y: (gesto.c0.y - v0.y) / v0.escala };
    vista = { escala, x: c.x - w.x * escala, y: c.y - w.y * escala };
    aplicarVista();
  }
});

function finPuntero(e) {
  if (!punteros.has(e.pointerId)) return;
  punteros.delete(e.pointerId);
  clearTimeout(esperaLevantar);
  if (!gesto) return;
  if (gesto.tipo === 'pendiente' && e.type === 'pointerup' && gesto.m != null) {
    // Primer toque: señala el mes (la lupa lo acerca); segundo toque: lo abre.
    if (senalado === gesto.m) abrirMes(anio, gesto.m);
    else senalar(gesto.m);
  } else if (gesto.tipo === 'pendiente' && e.type === 'pointerup') {
    senalar(null);
    dobleToque(e.clientX, e.clientY);
  } else if (gesto.tipo === 'tarjeta' && e.pointerId === gesto.id) {
    soltar();
  } else if (gesto.tipo === 'escalar' && punteros.size === 1) {
    // Queda un dedo: el mes sigue levantado y se puede seguir arrastrando.
    const [[id, p]] = [...punteros];
    const w = aMundo(p.x, p.y), q = estado.posiciones[gesto.m];
    gesto = { tipo: 'tarjeta', id, m: gesto.m, agarre: { x: w.x - q.x, y: w.y - q.y } };
    moverTarjeta(p.x, p.y);
    return;
  } else if (gesto.tipo === 'escalar' || (gesto.tipo === 'tamano' && e.pointerId === gesto.id)) {
    terminarEscala();
  } else if (gesto.tipo === 'pellizco' && punteros.size === 1) {
    // Queda un dedo: sigue moviendo el lienzo con ese.
    const [[id, p]] = [...punteros];
    gesto = { tipo: 'pan', id, x0: p.x, y0: p.y, vista0: { ...vista } };
    return;
  }
  if (punteros.size === 0) {
    gesto = null;
    lienzo.classList.remove('arrastrando');
    guardarVista();
  }
}
// Mes señalado y lupa: acercarse a él sin abrirlo, y moverse a otro.
let senalado = null;
function senalar(m) {
  senalado = m;
  $$('.mes.senalado').forEach(el => el.classList.remove('senalado'));
  if (m != null) tarjeta(m)?.classList.add('senalado');
  $('#senal').hidden = m == null;
  if (m != null) {
    $('#senal-nombre').textContent = L.MESES[m];
    $('#lupa').setAttribute('aria-label', `Acercarse a ${L.MESES[m]}`);
  }
}
$('#senal-abrir').addEventListener('click', () => { if (senalado != null) abrirMes(anio, senalado); });
$('#lupa').addEventListener('click', () => {
  if (senalado == null) return;
  const r = rect(senalado), cerca = Math.min((innerWidth - 40) / r.w, (innerHeight - 220) / r.h, 1.6);
  const centrado = Math.abs(vista.x + (r.x + r.w / 2) * vista.escala - innerWidth / 2) < 30;
  // Si ya está cerca y centrado, la lupa vuelve a mostrar todos.
  if (centrado && vista.escala >= cerca * 0.9) encuadrarTodo();
  else centrarEnMes(senalado);
});

// Filtro "Ver"
// Cuántos días de cada tipo hay en el año que se está viendo.
function cuentasDelAnio() {
  const c = Object.fromEntries(FILTROS.map(([t]) => [t, 0]));
  for (const lista of fechasEspeciales(anio).values()) for (const f of lista) c[f.tipo] = (c[f.tipo] || 0) + 1;
  const idx = L.indice(estado.eventos, `${anio}-01-01`, `${anio}-12-31`);
  for (const lista of idx.values()) for (const e of lista) if (e.primero) c[e.ev.tipo || 'evento']++;
  return c;
}
function dibujarFiltros() {
  const c = cuentasDelAnio();
  const encendidos = FILTROS.filter(([t]) => veo(t)).length;
  let html = `<div class="filtros-cab"><b>Mostrar</b><span class="espacio"></span>
    <button class="chip" data-todos="1"${encendidos === FILTROS.length ? ' disabled' : ''}>Todo</button>
    <button class="chip" data-todos="0"${encendidos === 0 ? ' disabled' : ''}>Nada</button></div>`;
  let grupo = '';
  for (const [t, n, ic, g] of FILTROS) {
    if (g !== grupo) html += `<div class="filtros-grupo">${grupo = g}</div>`;
    html += `<label class="filtro ${t}"><span class="burbuja">${ic}</span><span class="nombre">${n}<small>${c[t] || 0} en ${anio}</small></span>
      <input type="checkbox" class="interruptor" data-t="${t}"${veo(t) ? ' checked' : ''}></label>`;
  }
  $('#filtros').innerHTML = html;
  $('#abrir-filtros').classList.toggle('con-filtro', encendidos < FILTROS.length);
}
$('#filtros').addEventListener('change', e => {
  const t = e.target.dataset.t;
  if (!t) return;
  estado.ajustes.ver = { ...estado.ajustes.ver, [t]: e.target.checked };
  guardar(); dibujarFiltros(); redibujarFechas();
});
$('#filtros').addEventListener('click', e => {
  const b = e.target.closest('[data-todos]');
  if (!b) return;
  const si = b.dataset.todos === '1';
  estado.ajustes.ver = Object.fromEntries(FILTROS.map(([t]) => [t, si]));
  guardar(); dibujarFiltros(); redibujarFechas();
});
function mostrarFiltros(si) {
  if (si) dibujarFiltros();
  $('#filtros').hidden = !si;
  $('#abrir-filtros').setAttribute('aria-pressed', si);
}
$('#abrir-filtros').addEventListener('click', e => { e.stopPropagation(); mostrarFiltros($('#filtros').hidden); });
// Tocar fuera de la lista la cierra.
addEventListener('pointerdown', e => {
  if (!$('#filtros').hidden && !e.target.closest('#filtros, #abrir-filtros')) mostrarFiltros(false);
}, true);

// Doble toque en el fondo: acerca al doble en ese punto; si ya está muy cerca, encuadra todo.
let ultimoToque = null;
function dobleToque(x, y) {
  const ahora = Date.now();
  if (ultimoToque && ahora - ultimoToque.t < 320 && Math.hypot(x - ultimoToque.x, y - ultimoToque.y) < 40) {
    ultimoToque = null;
    if (vista.escala >= 1.2) { encuadrarTodo(); return; }
    animar(() => zoomEn(x, y, Math.min(1.6, vista.escala * 2)));
    guardarVista();
    return;
  }
  ultimoToque = { t: ahora, x, y };
}
lienzo.addEventListener('pointerup', finPuntero);
lienzo.addEventListener('pointercancel', finPuntero);

lienzo.addEventListener('wheel', e => {
  e.preventDefault();
  zoomEn(e.clientX, e.clientY, vista.escala * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
  guardarVista();
}, { passive: false });

function levantar(x, y) {
  const p = punteros.get(gesto.id) || { x: gesto.x0, y: gesto.y0 };
  const desde = x != null ? { x, y } : p;
  const w = aMundo(desde.x, desde.y);
  const pos = estado.posiciones[gesto.m];
  gesto.tipo = 'tarjeta';
  gesto.agarre = { x: w.x - pos.x, y: w.y - pos.y };
  traerAlFrente(gesto.m);
  tarjeta(gesto.m).classList.add('levantado');
  lienzo.classList.add('arrastrando');
  navigator.vibrate?.(12);
  moverTarjeta(p.x, p.y);
  requestAnimationFrame(bordes);
}

function moverTarjeta(x, y) {
  const w = aMundo(x, y), m = gesto.m;
  estado.posiciones[m] = { x: Math.round(w.x - gesto.agarre.x), y: Math.round(w.y - gesto.agarre.y) };
  posicionar(m);
  // Guías: calculan dónde va a quedar el mes al soltarlo.
  gesto.destino = null;
  if (estado.ajustes.guias && !gesto.libre) {
    const otros = [];
    for (let i = 0; i < 12; i++) if (i !== m) otros.push(rect(i));
    const r = L.ajustarConGuias(rect(m), otros, 12 / vista.escala);
    if (r.ajustado) gesto.destino = r;
  }
  dibujarGuias();
}

// Cambia el tamaño de un mes. Con `centro` lo mantiene en su lugar (pellizco);
// sin él, la esquina de arriba a la izquierda queda fija (tirador).
function escalarMes(m, escala, centro = null) {
  let e = L.limitarEscalaMes(escala);
  if (Math.abs(e - 1) < 0.05) e = 1; // el tamaño original "imanta"
  e = Math.round(e * 100) / 100;
  estado.escalas[m] = e;
  if (centro) estado.posiciones[m] = { x: Math.round(centro.x - W * e / 2), y: Math.round(centro.y - H * e / 2) };
  posicionar(m);
  dibujarGuias();
}

function terminarEscala() {
  const m = gesto.m;
  tarjeta(m).classList.remove('levantado', 'escalando');
  gesto = null;
  dibujarGuias();
  guardar();
}

// Capa de guías en coordenadas de pantalla (encima del lienzo).
const capaGuias = $('#guias');
function dibujarGuias() {
  if (!gesto || !['tarjeta', 'escalar', 'tamano'].includes(gesto.tipo)) { capaGuias.innerHTML = ''; return; }
  const { escala: s, x: vx, y: vy } = vista;
  const sx = x => vx + x * s, sy = y => vy + y * s;
  let html = '';
  if (gesto.tipo === 'tarjeta' && gesto.destino) {
    const d = gesto.destino, r = rect(gesto.m);
    html += `<div class="fantasma" style="left:${sx(d.x)}px;top:${sy(d.y)}px;width:${r.w * s}px;height:${r.h * s}px"></div>`;
    for (const g of d.guias) {
      // eje x: una línea de alineación es vertical; un hueco entre meses, horizontal.
      const vertical = (g.eje === 'x') === (g.tipo === 'linea');
      const [x1, y1, x2, y2] = vertical
        ? [sx(g.en), sy(g.desde), sx(g.en), sy(g.hasta)]
        : [sx(g.desde), sy(g.en), sx(g.hasta), sy(g.en)];
      html += `<div class="guia ${g.tipo} ${vertical ? 'v' : 'h'}" style="left:${Math.min(x1, x2)}px;top:${Math.min(y1, y2)}px;${vertical ? `height:${Math.abs(y2 - y1)}px` : `width:${Math.abs(x2 - x1)}px`}"></div>`;
    }
  } else if (gesto.tipo !== 'tarjeta') {
    const r = rect(gesto.m);
    html += `<div class="etiqueta-tamano" style="left:${sx(r.x + r.w / 2)}px;top:${sy(r.y)}px">${Math.round(estado.escalas[gesto.m] * 100)} %</div>`;
  }
  capaGuias.innerHTML = html;
}

// Al llevar un mes contra el borde de la pantalla, el lienzo se corre solo.
function bordes() {
  if (!gesto || gesto.tipo !== 'tarjeta') return;
  const p = punteros.get(gesto.id);
  if (p) {
    const fuerza = (d, zona) => (d < zona ? 14 * (1 - d / zona) : 0);
    const dx = fuerza(p.x, 48) - fuerza(innerWidth - p.x, 48);
    const dy = fuerza(p.y, 96) - fuerza(innerHeight - p.y, 120);
    if (dx || dy) { vista.x += dx; vista.y += dy; aplicarVista(); moverTarjeta(p.x, p.y); }
  }
  requestAnimationFrame(bordes);
}

function soltar() {
  const m = gesto.m, el = tarjeta(m);
  if (gesto.destino) {
    // Se acomoda (con una animación corta) donde mostraban las guías.
    estado.posiciones[m] = { x: gesto.destino.x, y: gesto.destino.y };
    el.classList.add('asentando');
    setTimeout(() => el.classList.remove('asentando'), 220);
    posicionar(m);
  }
  el.classList.remove('levantado');
  gesto = null;
  dibujarGuias();
  if (!estado.ajustes.pistaVista) { estado.ajustes.pistaVista = true; mostrarPista(); }
  guardar();
}

$('#pista').addEventListener('click', () => { estado.ajustes.pistaVista = true; guardar(); mostrarPista(); });

function mostrarPista() {
  const el = $('#pista');
  if (estado.ajustes.pistaVista || estado.ajustes.bloqueado) { el.hidden = true; return; }
  el.textContent = matchMedia('(hover: hover) and (pointer: fine)').matches
    ? 'Arrastra un mes para ordenarlo a tu manera; tira de su esquina para cambiarle el tamaño'
    : 'Mantén apretado un mes y arrastralo para ordenarlo; pellizcalo con otro dedo para cambiarle el tamaño';
  el.hidden = false;
}

// ---------------------------------------------------------------------------
// Hojas (pantallas que se abren encima). El botón "atrás" del teléfono las cierra.

const pila = [];
const abierta = id => pila.includes(id);

function abrirHoja(id) {
  if (abierta(id)) return;
  pila.push(id);
  $('#' + id).classList.add('abierta');
  history.pushState({ hoja: id }, '');
}
function cerrarHoja() { if (pila.length) history.back(); }

addEventListener('popstate', () => {
  if (!$('#dialogo').hidden) {
    cerrarDialogo(null);
    if (pila.length) history.pushState({ hoja: pila.at(-1) }, '');
    return;
  }
  const id = pila.pop();
  if (id) $('#' + id).classList.remove('abierta');
});
$$('.hoja .volver').forEach(b => b.addEventListener('click', cerrarHoja));

// ---------------------------------------------------------------------------
// Diálogos y tostadas

let resolverDialogo = null;
function preguntar({ titulo, texto = '', opciones, campo = null }) {
  const d = $('#dialogo');
  d.innerHTML = `<h3>${esc(titulo)}</h3>${texto ? `<p>${esc(texto)}</p>` : ''}
    ${campo ? `<input class="campo" id="dialogo-campo" type="${campo.tipo || 'text'}" value="${esc(campo.valor || '')}" placeholder="${esc(campo.ayuda || '')}">` : ''}
    ${opciones.map((o, i) => `<button class="boton ${o.clase || ''}" data-i="${i}">${esc(o.texto)}</button>`).join('')}`;
  d.hidden = false; $('#velo').hidden = false;
  const entrada = $('#dialogo-campo');
  if (entrada) { entrada.focus(); entrada.select(); }
  return new Promise(res => {
    resolverDialogo = res;
    d.onclick = e => {
      const b = e.target.closest('button[data-i]');
      if (!b) return;
      const o = opciones[+b.dataset.i];
      cerrarDialogo(o.valor === undefined ? null : (campo && o.valor === true ? entrada.value : o.valor));
    };
    if (entrada) entrada.onkeydown = e => { if (e.key === 'Enter') cerrarDialogo(entrada.value); };
  });
}
function cerrarDialogo(valor) {
  $('#dialogo').hidden = true; $('#velo').hidden = true;
  const r = resolverDialogo; resolverDialogo = null;
  r?.(valor);
}
$('#velo').addEventListener('click', () => cerrarDialogo(null));

// Mensaje corto abajo; con `accion` muestra un botón (por ejemplo "Deshacer").
function tostada(texto, accion = null) {
  const t = $('#tostada');
  t.textContent = texto;
  if (accion) {
    const b = document.createElement('button');
    b.className = 'tostada-accion'; b.textContent = accion.texto;
    b.onclick = () => { t.classList.remove('visible'); accion.hacer(); };
    t.append(b);
  }
  t.classList.add('visible');
  clearTimeout(tostada.t);
  tostada.t = setTimeout(() => t.classList.remove('visible'), accion ? 5000 : 2600);
}

// ---------------------------------------------------------------------------
// Vista de mes y lista del día

let mesVista = { anio, mes: 0, dia: L.hoy() };

function abrirMes(a, m, dia) {
  const hoyK = L.hoy();
  const enMes = k => k && k.startsWith(`${a}-${String(m + 1).padStart(2, '0')}`);
  mesVista = { anio: a, mes: m, dia: enMes(dia) ? dia : enMes(hoyK) ? hoyK : L.clave(new Date(a, m, 1)) };
  dibujarMesGrande();
  abrirHoja('hoja-mes');
}

function moverMes(delta) {
  const d = new Date(mesVista.anio, mesVista.mes + delta, 1);
  const dia = Math.min(+mesVista.dia.slice(8), L.diasDelMes(d.getFullYear(), d.getMonth()));
  mesVista = { anio: d.getFullYear(), mes: d.getMonth(), dia: L.clave(new Date(d.getFullYear(), d.getMonth(), dia)) };
  dibujarMesGrande();
}
$('#mes-menos').addEventListener('click', () => moverMes(-1));
$('#mes-mas').addEventListener('click', () => moverMes(1));

function dibujarMesGrande() {
  const { anio: a, mes: m } = mesVista;
  $('#mes-titulo').textContent = `${L.MESES[m]} ${a}`;
  const celdas = L.celdasMes(a, m, estado.ajustes.inicioSemana);
  const idx = L.indice(estado.eventos, L.clave(new Date(a, m, 1)), L.clave(new Date(a, m, L.diasDelMes(a, m))));
  const hoyK = L.hoy();
  const html = celdas.map((k, i) => {
    if (!k) return '<span class="celda vacia"></span>';
    const todos = idx.get(k) || [];
    const lista = visibles(todos).filter(e => e.ev.tipo !== 'cumple');
    const ds = L.diaSemana(k);
    const col = i % 7;
    const marcas = lista.slice(0, 3).map(e => {
      const c = [!e.primero && col > 0 ? 'sigue' : '', !e.ultimo && col < 6 ? 'continua' : ''].join(' ').trim();
      return `<i style="--c:${colorDe(e.ev)}"${c ? ` class="${c}"` : ''}></i>`;
    }).join('') + (lista.length > 3 ? `<small>+${lista.length - 3}</small>` : '');
    const clases = ['celda', k === hoyK ? 'hoy' : '', k === mesVista.dia ? 'elegida' : '', ds === 0 || ds === 6 ? 'finde' : '', claseFecha(k, todos)].filter(Boolean).join(' ');
    return `<button class="${clases}" data-d="${k}" aria-label="${L.textoFechaLarga(k)}${lista.length ? `, ${lista.length} eventos` : ''}">${(cf => cf ? `<span class="ic-fecha" aria-hidden="true">${ICONO_FECHA[cf]}</span>` : '')(claseFecha(k, todos))}<span class="n">${+k.slice(8)}</span><span class="marcas">${marcas}</span></button>`;
  }).join('');
  $('#mes-grande').innerHTML = `<div class="sem">${iniciales().map(d => `<span>${d}</span>`).join('')}</div><div class="dias">${html}</div>`;
  dibujarDia(idx.get(mesVista.dia) || []);
}

function dibujarDia(lista) {
  const k = mesVista.dia;
  const hoyK = L.hoy();
  $('#dia-titulo').textContent = (k === hoyK ? 'Hoy, ' : k === L.sumarDias(hoyK, 1) ? 'Mañana, ' : '') + L.textoFechaLarga(k);
  const fechas = chipsFecha(k);
  $('#dia-lista').innerHTML = (fechas ? `<li class="fechas-dia">${fechas}</li>` : '')
    + (lista.length ? lista.map(e => itemHtml(e, k)).join('') + '<li class="ayuda-gestos">Desliza ← para borrar · → para marcar una tarea</li>'
      : '<li class="vacio">Nada programado. Mantén apretado un día para agregar algo ahí.</li>');
}

// Mantener apretado un día del mes: crea algo directo en esa fecha.
let presionDia = null;
$('#mes-grande').addEventListener('pointerdown', e => {
  const b = e.target.closest('[data-d]');
  if (!b) return;
  const x = e.clientX, y = e.clientY;
  presionDia = { x, y, t: setTimeout(() => { presionDia.hecho = true; navigator.vibrate?.(15); abrirEditor(null, b.dataset.d); }, 480) };
});
const soltarDia = e => { if (presionDia && !presionDia.hecho) clearTimeout(presionDia.t); };
$('#mes-grande').addEventListener('pointerup', soltarDia);
$('#mes-grande').addEventListener('pointercancel', soltarDia);
$('#mes-grande').addEventListener('pointermove', e => {
  if (presionDia && !presionDia.hecho && Math.hypot(e.clientX - presionDia.x, e.clientY - presionDia.y) > 10) clearTimeout(presionDia.t);
});
$('#mes-grande').addEventListener('contextmenu', e => e.preventDefault());
$('#mes-grande').addEventListener('click', e => {
  const b = e.target.closest('[data-d]');
  if (!b) return;
  if (presionDia?.hecho) { presionDia = null; return; }
  mesVista.dia = b.dataset.d;
  dibujarMesGrande();
  abrirDia(b.dataset.d);
});
$('#dia-ver').addEventListener('click', () => abrirDia(mesVista.dia));

// Deslizar el mes grande hacia los costados cambia de mes.
{
  let inicio = null;
  const g = $('#mes-grande');
  g.addEventListener('pointerdown', e => { inicio = { x: e.clientX, y: e.clientY }; });
  g.addEventListener('pointerup', e => {
    if (!inicio) return;
    const dx = e.clientX - inicio.x, dy = e.clientY - inicio.y;
    inicio = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) moverMes(dx < 0 ? 1 : -1);
  });
}

// ---------------------------------------------------------------------------
// Vista del día: la programación dividida por horas, haya o no algo.

const ALTO_HORA = 56;
let diaVista = L.hoy();
const dosDig = n => String(n).padStart(2, '0');
const textoMin = m => `${dosDig(Math.floor(m / 60))}:${dosDig(m % 60)}`;

function abrirDia(k) {
  diaVista = k;
  dibujarDiaHoras(true);
  abrirHoja('hoja-dia');
}

function moverDia(delta) {
  diaVista = L.sumarDias(diaVista, delta);
  dibujarDiaHoras(true);
}
$('#dia-menos').addEventListener('click', () => moverDia(-1));
$('#dia-mas').addEventListener('click', () => moverDia(1));
$('#dia-nuevo').addEventListener('click', () => abrirEditor(null, diaVista));

function dibujarDiaHoras(desplazar = false) {
  const k = diaVista, hoyK = L.hoy();
  const d = L.leer(k);
  const rel = k === hoyK ? 'Hoy · ' : k === L.sumarDias(hoyK, 1) ? 'Mañana · ' : k === L.sumarDias(hoyK, -1) ? 'Ayer · ' : '';
  $('#dia-h-titulo').innerHTML = `<small>${rel}${L.DIAS[d.getDay()]}</small>${d.getDate()} de ${L.MESES[d.getMonth()].toLowerCase()}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`;

  const { todoElDia, conHora } = L.horarioDelDia(L.indice(estado.eventos, k, k).get(k) || []);
  $('#dia-todo').innerHTML = chipsFecha(k) + todoElDia.map(({ ev, ocurrencia }) => {
    const hecho = ev.tipo === 'tarea' && (ev.hechos || []).includes(ocurrencia);
    return `<button class="chip-dia${hecho ? ' hecho' : ''}" data-id="${ev.id}" data-oc="${ocurrencia}" style="--c:${colorDe(ev)}">${ev.tipo === 'tarea' ? `<span class="tilde-mini">${hecho ? '✓' : ''}</span>` : ''}${ICONO_TIPO[ev.tipo] || ''}${esc(ev.titulo)}</button>`;
  }).join('');
  $('#dia-todo').hidden = !todoElDia.length && !fechasDe(k).length;

  const filas = Array.from({ length: 24 }, (_, h) => `<div class="hora-fila"><span>${dosDig(h)}:00</span></div>`).join('');
  const bloques = conHora.map(({ ev, ocurrencia, ini, fin, col, cols }) => {
    const hecho = ev.tipo === 'tarea' && (ev.hechos || []).includes(ocurrencia);
    const alto = Math.max(fin - ini, 30) / 60 * ALTO_HORA;
    const detalle = [ev.con ? `con ${ev.con}` : '', ev.lugar].filter(Boolean).join(' · ');
    return `<div class="bloque-ev${hecho ? ' hecho' : ''}${alto < 50 ? ' corto' : ''}" data-id="${ev.id}" data-oc="${ocurrencia}"
      style="--c:${colorDe(ev)};top:${ini / 60 * ALTO_HORA}px;height:${alto - 2}px;left:calc(${col} * 100% / ${cols});width:calc(100% / ${cols} - 3px)">
      ${ev.tipo === 'tarea' ? `<button class="tilde-mini" aria-label="${hecho ? 'Marcar pendiente' : 'Marcar hecha'}">${hecho ? '✓' : ''}</button>` : ''}
      <b>${ICONO_TIPO[ev.tipo] || ''}${esc(ev.titulo)}</b>
      <small>${textoMin(ini)}–${fin >= L.DIA_MIN ? '24:00' : textoMin(fin)}${detalle ? ` · ${esc(detalle)}` : ''}</small>
    </div>`;
  }).join('');
  const ahora = new Date();
  const minAhora = ahora.getHours() * 60 + ahora.getMinutes();
  const linea = k === hoyK ? `<div class="ahora" style="top:${minAhora / 60 * ALTO_HORA}px"></div>` : '';
  const h = $('#horario');
  h.innerHTML = `<div class="horas" style="--alto-hora:${ALTO_HORA}px">${filas}<div class="eventos">${bloques}</div>${linea}</div>`;
  if (desplazar) {
    const desde = k === hoyK ? minAhora - 90 : conHora.length ? conHora[0].ini - 30 : 8 * 60;
    h.scrollTop = Math.max(0, desde / 60 * ALTO_HORA);
  }
}

// La línea de "ahora" se mueve sola mientras la vista del día está abierta.
setInterval(() => { if (abierta('hoja-dia') && diaVista === L.hoy()) dibujarDiaHoras(); }, 60e3);

function tocarEventoDelDia(el, e) {
  const ev = estado.eventos.find(x => x.id === el.dataset.id);
  if (!ev) return;
  if (ev.tipo === 'tarea' && e.target.closest('.tilde-mini')) {
    ev.hechos = ev.hechos || [];
    const i = ev.hechos.indexOf(el.dataset.oc);
    i >= 0 ? ev.hechos.splice(i, 1) : ev.hechos.push(el.dataset.oc);
    cambio();
    return;
  }
  abrirEditor(ev, null, el.dataset.oc);
}
$('#dia-todo').addEventListener('click', e => { const el = e.target.closest('[data-id]'); if (el) tocarEventoDelDia(el, e); });

// Tocar un evento lo abre; tocar una hora libre crea uno a esa hora (de a media hora).
// Deslizar hacia los costados cambia de día.
{
  const h = $('#horario');
  let inicio = null, deslizo = false;
  h.addEventListener('pointerdown', e => { inicio = { x: e.clientX, y: e.clientY }; deslizo = false; });
  h.addEventListener('pointerup', e => {
    if (!inicio) return;
    const dx = e.clientX - inicio.x, dy = e.clientY - inicio.y;
    inicio = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) { deslizo = true; moverDia(dx < 0 ? 1 : -1); }
  });
  h.addEventListener('click', e => {
    if (deslizo) { deslizo = false; return; }
    const bloque = e.target.closest('.bloque-ev');
    if (bloque) { tocarEventoDelDia(bloque, e); return; }
    const horas = e.target.closest('.horas');
    if (!horas) return;
    const min = Math.floor((e.clientY - horas.getBoundingClientRect().top) / (ALTO_HORA / 2)) * 30;
    if (min >= 0 && min < L.DIA_MIN) abrirEditor(null, diaVista, null, textoMin(min));
  });
}

const ICONO_TIPO = { evento: '📌', cita: '👤', tarea: '✅', cumple: '🎂' };

function itemHtml({ ev, ocurrencia, primero, ultimo }, dia) {
  const hecho = ev.tipo === 'tarea' && (ev.hechos || []).includes(ocurrencia);
  let hora;
  if (ev.todoElDia) hora = '<b>Todo</b>el día';
  else if (primero && ultimo) hora = `<b>${ev.horaInicio || ''}</b>${ev.horaFin || ''}`;
  else if (primero) hora = `<b>${ev.horaInicio || ''}</b>sigue`;
  else if (ultimo) hora = `<b>hasta</b>${ev.horaFin || ''}`;
  else hora = '<b>Todo</b>el día';
  const extra = L.tramo(ev);
  const detalle = [
    extra && dia ? `Día ${L.diferenciaDias(ocurrencia, dia) + 1} de ${extra + 1}` : '',
    ev.con ? `con ${ev.con}` : '',
    ev.lugar,
    L.textoRepeticion(ev.repetir),
    ev.aviso != null && ev.aviso >= 0 ? `🔔 ${L.textoAviso(ev.aviso)}` : '',
  ].filter(Boolean).join(' · ');
  return `<li class="item${hecho ? ' hecho' : ''}" data-id="${ev.id}" data-oc="${ocurrencia}" style="--c:${colorDe(ev)}">
    <span class="franja"></span><span class="hora">${hora}</span>
    <span class="burbuja" aria-hidden="true">${ICONO_TIPO[ev.tipo] || ICONO_TIPO.evento}</span>
    <span class="texto"><b>${esc(ev.titulo)}</b>${detalle ? `<small>${esc(detalle)}</small>` : ''}</span>
    ${ev.tipo === 'tarea' ? `<button class="tilde" aria-label="${hecho ? 'Marcar pendiente' : 'Marcar hecha'}">${hecho ? '✓' : ''}</button>` : ''}
  </li>`;
}

function alTocarItem(e) {
  const li = e.target.closest('.item');
  if (!li) return;
  const ev = estado.eventos.find(x => x.id === li.dataset.id);
  if (!ev) return;
  if (e.target.closest('.tilde')) {
    ev.hechos = ev.hechos || [];
    const i = ev.hechos.indexOf(li.dataset.oc);
    i >= 0 ? ev.hechos.splice(i, 1) : ev.hechos.push(li.dataset.oc);
    cambio();
    return;
  }
  abrirEditor(ev, null, li.dataset.oc);
}
// Deslizar un elemento: a la izquierda lo borra (con "Deshacer"); a la derecha marca la tarea.
function deslizarItems(lista) {
  let g = null;
  lista.addEventListener('pointerdown', e => {
    const li = e.target.closest('.item');
    if (li && e.button === 0) g = { li, x: e.clientX, y: e.clientY, dx: 0, activo: false };
  });
  lista.addEventListener('pointermove', e => {
    if (!g) return;
    g.dx = e.clientX - g.x;
    if (!g.activo) {
      if (Math.abs(e.clientY - g.y) > 12) { g = null; return; }
      if (Math.abs(g.dx) < 14) return;
      g.activo = true; g.li.classList.add('deslizando');
    }
    g.li.style.translate = `${g.dx}px 0`;
    g.li.dataset.lado = g.dx < 0 ? 'borrar' : 'hecho';
  });
  const fin = () => {
    if (!g) return;
    const { li, dx, activo } = g; g = null;
    if (!activo) return;
    li.classList.remove('deslizando'); li.style.translate = '';
    const ev = estado.eventos.find(x => x.id === li.dataset.id);
    // Evita que el "click" posterior abra el editor.
    lista.addEventListener('click', ev2 => ev2.stopImmediatePropagation(), { capture: true, once: true });
    if (!ev || Math.abs(dx) < 90) return;
    if (dx < 0) borrarRapido(ev, li.dataset.oc);
    else if (ev.tipo === 'tarea') {
      ev.hechos = ev.hechos || [];
      const i = ev.hechos.indexOf(li.dataset.oc);
      i >= 0 ? ev.hechos.splice(i, 1) : ev.hechos.push(li.dataset.oc);
      cambio(); tostada(i >= 0 ? 'Tarea pendiente' : 'Tarea hecha ✓');
    } else abrirEditor(ev, null, li.dataset.oc);
  };
  lista.addEventListener('pointerup', fin);
  lista.addEventListener('pointercancel', fin);
}
function borrarRapido(ev, ocurrencia) {
  const antes = estado.eventos.slice(), excAntes = ev.excepciones;
  const repite = ev.repetir?.frec && ev.repetir.frec !== 'no';
  if (repite && ocurrencia) ev.excepciones = [...(ev.excepciones || []), ocurrencia];
  else estado.eventos = estado.eventos.filter(x => x !== ev);
  cambio();
  tostada(repite ? 'Se quitó este día de la serie' : 'Eliminado', {
    texto: 'Deshacer', hacer: () => { estado.eventos = antes; ev.excepciones = excAntes; cambio(); },
  });
}
deslizarItems($('#dia-lista'));
deslizarItems($('#agenda-lista'));
$('#dia-lista').addEventListener('click', alTocarItem);
$('#agenda-lista').addEventListener('click', alTocarItem);

// ---------------------------------------------------------------------------
// Editor de eventos

const form = $('#formulario');
let editando = null; // { ev | null, ocurrencia }
let colorElegido = null;
let diasElegidos = [];

form.aviso.innerHTML = L.OPCIONES_AVISO.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
$('#aviso-defecto').innerHTML = form.aviso.innerHTML;

const sumarHora = (h, min) => {
  const [a, b] = h.split(':').map(Number);
  const t = Math.min(23 * 60 + 59, a * 60 + b + min);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

function abrirEditor(ev, fecha, ocurrencia = null, hora = null) {
  editando = { ev, ocurrencia };
  const ahora = new Date();
  const horaSig = hora || `${String(Math.min(23, ahora.getHours() + 1)).padStart(2, '0')}:00`;
  const d = ev || {
    titulo: '', tipo: 'evento', todoElDia: false, fecha: fecha || L.hoy(), hasta: null,
    horaInicio: horaSig, horaFin: sumarHora(horaSig, 60), repetir: { frec: 'no' },
    aviso: estado.ajustes.avisoDefecto, con: '', lugar: '', notas: '', color: null,
  };
  $('#editor-titulo').textContent = ev ? (ev.repetir?.frec && ev.repetir.frec !== 'no' ? 'Editar serie' : 'Editar') : 'Nuevo';
  form.titulo.value = d.titulo;
  form.tipo.value = d.tipo || 'evento';
  form.todoElDia.checked = !!d.todoElDia;
  form.fecha.value = d.fecha;
  form.hasta.value = d.hasta || d.fecha;
  form.horaInicio.value = d.horaInicio || horaSig;
  form.horaFin.value = d.horaFin || sumarHora(form.horaInicio.value, 60);
  form.frec.value = d.repetir?.frec || 'no';
  form.cada.value = d.repetir?.cada || 1;
  form.repHasta.value = d.repetir?.hasta || '';
  diasElegidos = [...(d.repetir?.dias || [])];
  form.aviso.value = d.aviso == null ? -1 : d.aviso;
  form.importante.checked = !!d.importante;
  form.querySelector('.importante').hidden = d.tipo === 'cumple';
  $('#ayuda-importante').textContent = diasAnticipo() ? `Te aviso ${textoDias(diasAnticipo())} antes` : 'El aviso anticipado está apagado en Ajustes';
  if (form.aviso.selectedIndex < 0) form.aviso.value = -1;
  form.con.value = d.con || '';
  form.lugar.value = d.lugar || '';
  form.notas.value = d.notas || '';
  colorElegido = d.color || null;
  $('#eliminar').hidden = !ev;
  actualizarEditor();
  abrirHoja('hoja-editor');
  if (!ev) setTimeout(() => form.titulo.focus(), 300);
}

function actualizarEditor() {
  form.classList.toggle('sin-hora', form.todoElDia.checked);
  form.classList.toggle('es-cita', form.tipo.value === 'cita');
  const frec = form.frec.value;
  $('#repeticion').classList.toggle('visible', frec !== 'no');
  $('#unidad').textContent = { diaria: 'días', laborables: 'semanas', semanal: 'semanas', mensual: 'meses', anual: 'años' }[frec] || '';
  form.cada.closest('label').hidden = frec === 'laborables';
  const ds = $('#dias-semana');
  ds.classList.toggle('visible', frec === 'semanal');
  if (frec === 'semanal' && !diasElegidos.length && form.fecha.value) diasElegidos = [L.diaSemana(form.fecha.value)];
  const orden = Array.from({ length: 7 }, (_, i) => (i + estado.ajustes.inicioSemana) % 7);
  ds.innerHTML = orden.map(d => `<button type="button" data-dia="${d}" aria-pressed="${diasElegidos.includes(d)}" aria-label="${L.DIAS[d]}">${L.DIAS_INICIAL[d]}</button>`).join('');
  const actual = colorElegido || COLOR_TIPO[form.tipo.value];
  $('#colores').innerHTML = COLORES.map(c => `<button type="button" data-c="${c}" style="--c:${c}" aria-pressed="${c === actual}" aria-label="Color"></button>`).join('');
}

form.addEventListener('change', e => {
  // Un cumpleaños es de todo el día y se repite cada año.
  if (e.target.name === 'tipo' && e.target.value === 'cumple' && !editando?.ev) {
    form.todoElDia.checked = true;
    form.frec.value = 'anual';
  }
  if (e.target.name === 'fecha' && (!form.hasta.value || form.hasta.value < form.fecha.value)) form.hasta.value = form.fecha.value;
  if (e.target.name === 'hasta' && form.hasta.value && form.hasta.value < form.fecha.value) form.hasta.value = form.fecha.value;
  if (e.target.name === 'horaInicio' && form.hasta.value === form.fecha.value && form.horaFin.value <= form.horaInicio.value) {
    form.horaFin.value = sumarHora(form.horaInicio.value, 60);
  }
  actualizarEditor();
});
$('#dias-semana').addEventListener('click', e => {
  const b = e.target.closest('[data-dia]');
  if (!b) return;
  const d = +b.dataset.dia;
  diasElegidos = diasElegidos.includes(d) ? diasElegidos.filter(x => x !== d) : [...diasElegidos, d];
  if (!diasElegidos.length) diasElegidos = [d];
  actualizarEditor();
});
$('#colores').addEventListener('click', e => {
  const b = e.target.closest('[data-c]');
  if (!b) return;
  colorElegido = b.dataset.c === COLOR_TIPO[form.tipo.value] ? null : b.dataset.c;
  actualizarEditor();
});

form.addEventListener('submit', e => { e.preventDefault(); guardarEditor(); });
// Los cumpleaños siempre se avisan con anticipación; no hace falta marcarlos.
form.addEventListener('change', e => { if (e.target.name === 'tipo') form.querySelector('.importante').hidden = form.tipo.value === 'cumple'; });
$('#guardar').addEventListener('click', guardarEditor);

async function guardarEditor() {
  const titulo = form.titulo.value.trim();
  if (!titulo) { form.titulo.focus(); tostada('Pon un título'); return; }
  if (!form.fecha.value) { tostada('Falta la fecha'); return; }
  // Al crear algo nuevo se pregunta si es importante (salvo cumpleaños o si ya se marcó).
  if (!editando.ev && form.tipo.value !== 'cumple' && !form.importante.checked && diasAnticipo()) {
    const r = await preguntar({
      titulo: '¿Es importante?',
      texto: `Si lo es, te aviso ${textoDias(diasAnticipo())} antes para que te prepares.`,
      opciones: [{ texto: `⭐ Sí, avisarme ${textoDias(diasAnticipo())} antes`, valor: 'si', clase: 'fuerte' }, { texto: 'No', valor: 'no' }],
    });
    if (r == null) return;
    form.importante.checked = r === 'si';
  }
  const frec = form.frec.value;
  const aviso = +form.aviso.value;
  const datos = {
    titulo,
    tipo: form.tipo.value,
    todoElDia: form.todoElDia.checked,
    fecha: form.fecha.value,
    hasta: form.hasta.value && form.hasta.value > form.fecha.value ? form.hasta.value : null,
    horaInicio: form.todoElDia.checked ? null : form.horaInicio.value || null,
    horaFin: form.todoElDia.checked ? null : form.horaFin.value || null,
    repetir: frec === 'no' ? { frec: 'no' } : {
      frec,
      cada: Math.max(1, +form.cada.value || 1),
      hasta: form.repHasta.value || null,
      ...(frec === 'semanal' ? { dias: [...diasElegidos].sort() } : {}),
    },
    aviso: aviso >= 0 ? aviso : null,
    con: form.tipo.value === 'cita' ? form.con.value.trim() : '',
    lugar: form.lugar.value.trim(),
    notas: form.notas.value.trim(),
    color: colorElegido,
    importante: form.tipo.value !== 'cumple' && form.importante.checked,
  };
  if (editando.ev) Object.assign(editando.ev, datos);
  else estado.eventos.push({ id: nuevoId(), creado: Date.now(), excepciones: [], hechos: [], ...datos });
  cambio();
  cerrarHoja();
  tostada(editando.ev ? 'Cambios guardados' : 'Agregado');
  if (datos.aviso != null) {
    if (N.nativo) N.permisoAvisos().then(p => { if (p === 'prompt') setTimeout(pedirPermisoAvisos, 500); });
    else if ('Notification' in window && Notification.permission === 'default') setTimeout(pedirPermisoAvisos, 500);
  }
}

$('#eliminar').addEventListener('click', async () => {
  const { ev, ocurrencia } = editando;
  if (!ev) return;
  const repite = ev.repetir?.frec && ev.repetir.frec !== 'no';
  const r = await preguntar({
    titulo: `¿Eliminar “${ev.titulo}”?`,
    texto: repite ? 'Se repite. ¿Qué quieres borrar?' : '',
    opciones: [
      ...(repite && ocurrencia ? [{ texto: `Sólo el ${L.textoFechaCorta(ocurrencia)}`, valor: 'uno' }] : []),
      { texto: repite ? 'Toda la serie' : 'Eliminar', valor: 'todo', clase: 'peligro' },
      { texto: 'Cancelar' },
    ],
  });
  if (!r) return;
  if (r === 'uno') ev.excepciones = [...(ev.excepciones || []), ocurrencia];
  else estado.eventos = estado.eventos.filter(x => x !== ev);
  cambio();
  cerrarHoja();
  tostada('Eliminado');
});

// ---------------------------------------------------------------------------
// Agenda

function dibujarAgenda() {
  const q = $('#buscar').value.trim().toLowerCase();
  const hoyK = L.hoy();
  const desde = q ? L.sumarDias(hoyK, -365) : hoyK;
  const hasta = L.sumarDias(hoyK, q ? 730 : 120);
  const coincide = ev => !q || [ev.titulo, ev.lugar, ev.notas, ev.con].some(t => (t || '').toLowerCase().includes(q));
  const idx = L.indice(estado.eventos.filter(coincide), desde, hasta);
  const dias = [...idx.keys()].sort();
  let html = '', total = 0;
  for (const k of dias) {
    const lista = q ? idx.get(k).filter(e => e.primero) : idx.get(k);
    if (!lista.length) continue;
    const rel = k === hoyK ? 'Hoy' : k === L.sumarDias(hoyK, 1) ? 'Mañana' : '';
    const d = L.leer(k);
    html += `<div class="grupo${rel === 'Hoy' ? ' es-hoy' : ''}">${rel || L.DIAS[d.getDay()]}<small>${d.getDate()} de ${L.MESES[d.getMonth()].toLowerCase()}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}</small></div>`;
    html += `<ul class="lista">${lista.map(e => itemHtml(e, k)).join('')}</ul>`;
    if ((total += lista.length) > 300) break;
  }
 $('#agenda-lista').innerHTML = (q ? '' : tarjetaHoy()) + (html || `<p class="vacio">${q ? 'No encontré nada con eso.' : 'No hay nada en los próximos cuatro meses.'}</p>`);
}
// Tarjeta de arriba de la agenda: hoy en grande y cuántos días faltan para lo que viene.
function tarjetaHoy() {
  const hoyK = L.hoy(), d = L.leer(hoyK);
  const idx = L.indice(estado.eventos, hoyK, L.sumarDias(hoyK, 365));
  const deHoy = (idx.get(hoyK) || []).length;
  const faltan = k => { const n = L.diferenciaDias(hoyK, k); return n === 0 ? 'hoy' : n === 1 ? 'mañana' : `en ${n} días`; };
  const proximos = [];
  const prox = [...idx.keys()].sort().find(k => k > hoyK);
  if (prox) { const e = idx.get(prox)[0].ev; proximos.push([ICONO_TIPO[e.tipo] || '📌', e.titulo, prox]); }
  for (const [tipo, ic] of [['festivo', '🎉'], ['especial', '⭐']]) {
    for (const a of [d.getFullYear(), d.getFullYear() + 1]) {
      const k = [...fechasEspeciales(a).keys()].sort().find(k => k > hoyK && fechasDe(k).some(f => f.tipo === tipo));
      if (k) { proximos.push([ic, fechasDe(k).find(f => f.tipo === tipo).nombre, k]); break; }
    }
  }
  return `<div class="hoy-tarjeta" style="--tono:${tono(d.getMonth())}">
    <div class="hoy-fecha"><span class="hoy-num">${d.getDate()}</span><span><b>${L.DIAS[d.getDay()]}</b>${L.MESES[d.getMonth()]} ${d.getFullYear()}</span><span class="hoy-emoji">${EMOJI_MES[d.getMonth()]}</span></div>
    <p class="hoy-resumen">${deHoy ? `Tienes ${deHoy} ${deHoy === 1 ? 'cosa' : 'cosas'} para hoy` : 'Día libre: no tienes nada programado'}</p>
    ${proximos.length ? `<ul class="cuentas">${proximos.map(([ic, t, k]) => `<li><span class="burbuja">${ic}</span><span>${esc(t)}<small>${L.textoFechaCorta(k)}</small></span><b>${faltan(k)}</b></li>`).join('')}</ul>` : ''}
  </div>`;
}
$('#buscar').addEventListener('input', dibujarAgenda);

// ---------------------------------------------------------------------------
// Recordatorios por voz: dictas, la app interpreta y tú confirmas.

let pendientesVoz = [];
function resumenVoz(p) {
  const d = L.leer(p.fecha), hoyK = L.hoy();
  const dia = p.fecha === hoyK ? 'Hoy' : p.fecha === L.sumarDias(hoyK, 1) ? 'Mañana' : `${L.DIAS[d.getDay()]} ${d.getDate()} de ${L.MESES[d.getMonth()].toLowerCase()}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`;
  return [dia, p.todoElDia ? 'todo el día' : `${p.horaInicio}–${p.horaFin}`, L.textoRepeticion(p.repetir),
    p.aviso != null ? `🔔 ${L.textoAviso(p.aviso)}` : '', p.importante ? '⭐ importante' : ''].filter(Boolean).join(' · ');
}
function dibujarVoz() {
  $('#voz-lista').innerHTML = pendientesVoz.map((p, i) => `<li class="voz-item" style="--c:${COLOR_TIPO[p.tipo]}">
    <span class="burbuja">${ICONO_TIPO[p.tipo] || '📌'}</span>
    <span class="texto"><input class="voz-titulo" data-i="${i}" value="${esc(p.titulo)}" aria-label="Título"><small>${esc(resumenVoz(p))}</small><small class="voz-oido">«${esc(p.oido)}»</small></span>
    <span class="voz-acciones">
      <button class="chip fuerte" data-guardar="${i}">Guardar</button>
      <button class="chip" data-editar="${i}">Editar</button>
      <button class="boton-icono" data-quitar="${i}" aria-label="Descartar">✕</button>
    </span></li>`).join('');
  $('#voz-guardar-todo').hidden = pendientesVoz.length < 2;
}
function agregarDictado(texto) {
  const partes = V.separar(texto);
  for (const t of partes.length ? partes : [texto]) pendientesVoz.unshift({ ...V.interpretar(t), oido: t });
  dibujarVoz();
}
function guardarVoz(i) {
  const p = pendientesVoz[i];
  const ev = {
    id: nuevoId(), creado: Date.now(), excepciones: [], hechos: [], con: '', lugar: '', notas: '', color: null,
    titulo: p.titulo, tipo: p.tipo, todoElDia: p.todoElDia, fecha: p.fecha, hasta: null,
    horaInicio: p.horaInicio, horaFin: p.horaFin, repetir: p.repetir, importante: p.importante,
    aviso: p.aviso ?? (p.todoElDia ? null : estado.ajustes.avisoDefecto),
  };
  estado.eventos.push(ev);
  pendientesVoz.splice(i, 1);
  cambio(); dibujarVoz();
  return ev;
}
async function escucharYAnotar() {
  const mic = $('#microfono');
  if (!N.hayVoz()) { tostada('Este navegador no reconoce voz; escríbelo abajo'); $('#voz-texto').focus(); return; }
  mic.classList.add('escuchando');
  try {
    const [texto] = await N.escucharVoz();
    if (texto) { agregarDictado(texto); navigator.vibrate?.(20); }
  } catch (e) {
    tostada(/SIN_VOZ|not-allowed/.test(String(e?.message || e?.code || e)) ? 'No hay reconocimiento de voz disponible' : 'No te entendí, intenta otra vez');
  } finally { mic.classList.remove('escuchando'); }
}
$('#abrir-voz').addEventListener('click', () => { dibujarVoz(); abrirHoja('hoja-voz'); setTimeout(escucharYAnotar, 350); });
$('#microfono').addEventListener('click', escucharYAnotar);
$('#voz-escribir').addEventListener('submit', e => {
  e.preventDefault();
  const t = $('#voz-texto').value.trim();
  if (t) { agregarDictado(t); $('#voz-texto').value = ''; }
});
$('#voz-lista').addEventListener('input', e => { const i = e.target.dataset.i; if (i != null) pendientesVoz[i].titulo = e.target.value; });
$('#voz-lista').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.guardar != null) { guardarVoz(+b.dataset.guardar); tostada('Guardado ✓'); }
  else if (b.dataset.editar != null) { const ev = guardarVoz(+b.dataset.editar); abrirEditor(ev, null, ev.fecha); }
  else if (b.dataset.quitar != null) { pendientesVoz.splice(+b.dataset.quitar, 1); dibujarVoz(); }
});
$('#voz-guardar-todo').addEventListener('click', () => {
  const n = pendientesVoz.length;
  while (pendientesVoz.length) guardarVoz(0);
  tostada(`${n} recordatorios guardados ✓`);
});
$('#abrir-agenda').addEventListener('click', () => { dibujarAgenda(); abrirHoja('hoja-agenda'); });

// ---------------------------------------------------------------------------
// Ordenar los meses

function miniatura(posiciones, escalas = unos()) {
  const c = L.caja(posiciones, escalas);
  const pad = 20;
  return `<svg viewBox="${c.x - pad} ${c.y - pad} ${c.ancho + pad * 2} ${c.alto + pad * 2}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    ${posiciones.map((p, m) => { const r = L.rectMes(p, escalas[m]); return `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="24" vector-effect="non-scaling-stroke"/>
      <text x="${r.x + r.w / 2}" y="${r.y + r.h / 2}" dy=".35em" text-anchor="middle">${m + 1}</text>`; }).join('')}</svg>`;
}

const promedioEscala = () => Math.round(estado.escalas.reduce((a, b) => a + b, 0) / 12 * 20) * 5;
function dibujarTamanoTodos() {
  const v = promedioEscala();
  $('#tamano-todos').value = v;
  $('#tamano-todos').dataset.antes = v;
  $('#tamano-valor').textContent = `${v} %`;
}

function dibujarOrdenar() {
  $('#modelos').innerHTML = Object.entries(L.DISPOSICIONES).map(([k, d]) =>
    `<button class="modelo" data-k="${k}">${miniatura(d.posiciones())}<span>${d.nombre}</span></button>`).join('');
  $('#mis-ordenes').innerHTML = estado.ordenes.length
    ? estado.ordenes.map((o, i) => `<div class="orden-guardado"><span>${esc(o.nombre)}</span><button class="chip fuerte" data-usar="${i}">Usar</button><button class="chip" data-borrar="${i}" aria-label="Borrar">✕</button></div>`).join('')
    : '<p class="ayuda">Todavía no guardaste ninguno. Acomoda los meses y guardalo para volver a él cuando quieras.</p>';
  $('#guias-activas').checked = estado.ajustes.guias;
  dibujarTamanoTodos();
}

function aplicarPosiciones(posiciones, escalas = unos()) {
  animar(() => {
    estado.posiciones = posiciones.map(p => ({ ...p }));
    estado.escalas = [...escalas];
    posicionarTodos();
    vista = L.encuadrar(L.caja(estado.posiciones, estado.escalas), innerWidth, innerHeight);
    aplicarVista();
  });
  guardarVista();
  guardar();
}

$('#modelos').addEventListener('click', e => {
  const b = e.target.closest('[data-k]');
  if (!b) return;
  cerrarHoja();
  setTimeout(() => aplicarPosiciones(L.DISPOSICIONES[b.dataset.k].posiciones()), 200);
});
$('#mis-ordenes').addEventListener('click', async e => {
  const usar = e.target.closest('[data-usar]'), borrar = e.target.closest('[data-borrar]');
  if (usar) {
    const o = estado.ordenes[+usar.dataset.usar];
    cerrarHoja(); setTimeout(() => aplicarPosiciones(o.posiciones, o.escalas || unos()), 200);
  }
  if (borrar) {
    const o = estado.ordenes[+borrar.dataset.borrar];
    if (await preguntar({ titulo: `¿Borrar “${o.nombre}”?`, opciones: [{ texto: 'Borrar', valor: true, clase: 'peligro' }, { texto: 'Cancelar' }] })) {
      estado.ordenes.splice(+borrar.dataset.borrar, 1); guardar(); dibujarOrdenar();
    }
  }
});
$('#guardar-orden').addEventListener('click', async () => {
  const nombre = await preguntar({
    titulo: 'Guardar este orden', campo: { valor: `Mi orden ${estado.ordenes.length + 1}`, ayuda: 'Nombre' },
    opciones: [{ texto: 'Guardar', valor: true, clase: 'fuerte' }, { texto: 'Cancelar' }],
  });
  if (!nombre || !nombre.trim()) return;
  estado.ordenes.push({ nombre: nombre.trim(), posiciones: estado.posiciones.map(p => ({ ...p })), escalas: [...estado.escalas] });
  guardar(); dibujarOrdenar(); tostada('Orden guardado');
});
$('#guias-activas').addEventListener('change', e => {
  estado.ajustes.guias = e.target.checked; guardar();
  tostada(e.target.checked ? 'Guías activadas' : 'Guías desactivadas: los meses quedan donde los sueltas');
});

// Todos a la vez: agranda o achica cada mes y también las distancias entre
// ellos, así el orden se mantiene igual.
$('#tamano-todos').addEventListener('input', e => {
  const v = +e.target.value, antes = +e.target.dataset.antes || 100;
  e.target.dataset.antes = v;
  $('#tamano-valor').textContent = `${v} %`;
  const f = v / antes, c = L.caja(estado.posiciones, estado.escalas);
  for (let m = 0; m < 12; m++) {
    const p = estado.posiciones[m];
    estado.escalas[m] = L.limitarEscalaMes(Math.round(estado.escalas[m] * f * 100) / 100);
    estado.posiciones[m] = { x: Math.round(c.x + (p.x - c.x) * f), y: Math.round(c.y + (p.y - c.y) * f) };
  }
  posicionarTodos();
  guardarLuego();
});
$('#tamano-original').addEventListener('click', () => {
  const iguales = estado.escalas.every(e => e === estado.escalas[0]);
  const f = 1 / estado.escalas[0], c = L.caja(estado.posiciones, estado.escalas);
  animar(() => {
    for (let m = 0; m < 12; m++) {
      const r = rect(m), p = estado.posiciones[m];
      // Si todos tenían el mismo tamaño se achica el orden entero; si no, cada mes desde su centro.
      estado.posiciones[m] = iguales
        ? { x: Math.round(c.x + (p.x - c.x) * f), y: Math.round(c.y + (p.y - c.y) * f) }
        : { x: Math.round(r.x + r.w / 2 - W / 2), y: Math.round(r.y + r.h / 2 - H / 2) };
      estado.escalas[m] = 1;
    }
    posicionarTodos();
  });
  dibujarTamanoTodos();
  guardar();
  tostada('Todos los meses al tamaño original');
});
$('#encuadrar').addEventListener('click', () => { cerrarHoja(); setTimeout(() => encuadrarTodo(), 200); });
$('#abrir-ordenar').addEventListener('click', () => { dibujarOrdenar(); abrirHoja('hoja-ordenar'); });

// Candado: con el candado puesto los meses no se pueden levantar.
function dibujarCandado() {
  const b = $('#candado'), fijo = estado.ajustes.bloqueado;
  lienzo.classList.toggle('fijo', fijo);
  b.setAttribute('aria-pressed', fijo);
  b.querySelector('.ic').textContent = fijo ? '🔒' : '🔓';
  b.querySelector('span:last-child').textContent = fijo ? 'Fijos' : 'Sueltos';
  b.setAttribute('aria-label', fijo ? 'Meses fijos: toca para soltarlos' : 'Meses sueltos: toca para fijarlos');
}
$('#candado').addEventListener('click', () => {
  estado.ajustes.bloqueado = !estado.ajustes.bloqueado;
  guardar(); dibujarCandado(); mostrarPista();
  tostada(estado.ajustes.bloqueado ? 'Meses fijos: ya no se mueven' : 'Meses sueltos: mantén apretado uno para moverlo');
});

// ---------------------------------------------------------------------------
// Barra de arriba

function cambiarAnio(a) {
  if (!Number.isFinite(a) || a < 1900 || a > 2200) return;
  anio = a; indiceAnio = null; dibujarMeses();
  if (!$("#filtros").hidden) dibujarFiltros();
}
$('#anio-menos').addEventListener('click', () => cambiarAnio(anio - 1));
$('#anio-mas').addEventListener('click', () => cambiarAnio(anio + 1));
$('#anio').addEventListener('click', async () => {
  const v = await preguntar({ titulo: 'Ir al año', campo: { tipo: 'number', valor: anio }, opciones: [{ texto: 'Ir', valor: true, clase: 'fuerte' }, { texto: 'Cancelar' }] });
  if (v) cambiarAnio(parseInt(v, 10));
});
$('#ir-hoy').addEventListener('click', () => {
  const d = new Date();
  if (anio !== d.getFullYear()) cambiarAnio(d.getFullYear());
  centrarEnMes(d.getMonth());
});
const fechaNueva = () => abierta('hoja-dia') ? diaVista : abierta('hoja-mes') ? mesVista.dia : L.hoy();
let presionMas = null;
$('#nuevo').addEventListener('click', () => {
  if (presionMas?.hecho) { presionMas = null; return; }
  abrirEditor(null, fechaNueva());
});
// Mantener apretado "+": elegir directo qué crear.
$('#nuevo').addEventListener('pointerdown', () => {
  presionMas = { t: setTimeout(async () => {
    presionMas.hecho = true; navigator.vibrate?.(15);
    const tipo = await preguntar({ titulo: '¿Qué quieres agregar?', opciones: [
      { texto: '📌 Evento', valor: 'evento' }, { texto: '👤 Cita', valor: 'cita' },
      { texto: '✅ Tarea', valor: 'tarea' }, { texto: '🎂 Cumpleaños', valor: 'cumple' }, { texto: 'Cancelar' },
    ] });
    if (!tipo) return;
    abrirEditor(null, fechaNueva());
    const r = form.querySelector(`input[name="tipo"][value="${tipo}"]`);
    if (r) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
  }, 480) };
});
['pointerup', 'pointercancel', 'pointerleave'].forEach(t => $('#nuevo').addEventListener(t, () => { if (presionMas && !presionMas.hecho) clearTimeout(presionMas.t); }));
$('#nuevo').addEventListener('contextmenu', e => e.preventDefault());

// ---------------------------------------------------------------------------
// Avisos (notificaciones)

let temporizadores = [];

function programarAvisos() {
  if (N.nativo) { programarAvisosNativos(); return; }
  temporizadores.forEach(clearTimeout);
  temporizadores = [];
  const ahora = Date.now();
  // Los que se pasaron hace poco (app cerrada o teléfono dormido) suenan ahora.
  for (const a of L.avisosEntre(estado.eventos, ahora - 2 * 3600e3, ahora + 36 * 3600e3)) {
    if (estado.avisados[a.id]) continue;
    const espera = a.en - ahora;
    if (espera <= 0) dispararAviso(a);
    else temporizadores.push(setTimeout(() => dispararAviso(a), espera));
  }
  for (const a of anticipados(ahora - 2 * 3600e3, ahora + 36 * 3600e3)) {
    if (estado.avisados[a.id]) continue;
    const disparar = () => {
      estado.avisados[a.id] = Date.now(); guardar();
      if (document.visibilityState === 'visible') tostada(`🔔 ${a.titulo} — ${a.cuerpo}`);
      mostrarNotificacion(a.titulo, a.cuerpo, a.id);
    };
    const espera = a.en - ahora;
    if (espera <= 0) disparar(); else temporizadores.push(setTimeout(disparar, espera));
  }
  for (const [id, t] of Object.entries(estado.avisados)) if (t < ahora - 3 * 864e5) delete estado.avisados[id];
}

function cuandoTexto(ev, oc) {
  const hoyK = L.hoy();
  const dia = oc === hoyK ? 'Hoy' : oc === L.sumarDias(hoyK, 1) ? 'Mañana' : L.textoFechaLarga(oc);
  return `${dia}${ev.todoElDia || !ev.horaInicio ? '' : ' a las ' + ev.horaInicio}`;
}

const cuerpoAviso = (ev, ocurrencia) =>
  [cuandoTexto(ev, ocurrencia), ev.con ? `con ${ev.con}` : '', ev.lugar].filter(Boolean).join(' · ');

// En el APK los avisos los programa Android: suenan aunque la app esté cerrada.
let esperaAvisosNativos;
function programarAvisosNativos() {
  clearTimeout(esperaAvisosNativos);
  esperaAvisosNativos = setTimeout(() => {
    const ahora = Date.now();
    const lista = L.avisosEntre(estado.eventos, ahora, ahora + 90 * 864e5)
      .map(a => ({ id: a.id, titulo: a.ev.titulo, cuerpo: cuerpoAviso(a.ev, a.ocurrencia), en: a.en }));
    // Primero los anticipados (pocos y valiosos), después los avisos comunes.
    N.sincronizarAvisos([...anticipados(ahora, ahora + 120 * 864e5), ...lista].sort((a, b) => a.en - b.en));
  }, 300);
}

// ---- Avisos con anticipación (festivos, especiales, cumpleaños e importantes) ----
const diasAnticipo = () => Math.max(0, Math.min(90, estado.ajustes.anticipo ?? 30));
const textoDias = n => n === 1 ? '1 día' : n % 7 === 0 && n <= 28 ? (n === 7 ? '1 semana' : `${n / 7} semanas`) : `${n} días`;
const TIPOS_ANTICIPO = [['festivo', '🎉 Festivos'], ['especial', '⭐ Fechas especiales'], ['cumple', '🎂 Cumpleaños'], ['importante', '📌 Importantes']];
const anticipoDe = t => estado.ajustes.anticipoTipos?.[t] !== false;
// Avisos que suenan a las 9:00, N días antes de cada fecha, entre desdeMs y hastaMs.
function anticipados(desdeMs, hastaMs) {
  const n = diasAnticipo();
  if (!n) return [];
  const salida = [];
  const sumar = (k, icono, nombre, tipo, id) => {
    const d = L.leer(L.sumarDias(k, -n)); d.setHours(9, 0, 0, 0);
    const en = d.getTime();
    if (en < desdeMs || en > hastaMs) return;
    const fecha = L.leer(k);
    salida.push({
      id: `ant|${id}|${k}|${n}`, en,
      titulo: `${icono} ${nombre}`,
      cuerpo: `Faltan ${textoDias(n)}: ${L.DIAS[fecha.getDay()].toLowerCase()} ${fecha.getDate()} de ${L.MESES[fecha.getMonth()].toLowerCase()}${tipo === 'festivo' ? ' (festivo)' : ''}`,
    });
  };
  const desdeK = L.sumarDias(L.clave(new Date(desdeMs)), n - 1), hastaK = L.sumarDias(L.clave(new Date(hastaMs)), n + 1);
  for (let a = +desdeK.slice(0, 4); a <= +hastaK.slice(0, 4); a++) {
    for (const [k, lista] of fechasEspeciales(a)) {
      if (k < desdeK || k > hastaK) continue;
      for (const f of lista) if (anticipoDe(f.tipo)) sumar(k, f.tipo === 'festivo' ? '🎉' : '⭐', f.nombre, f.tipo, f.nombre);
    }
  }
  for (const ev of estado.eventos) {
    const t = ev.tipo === 'cumple' ? 'cumple' : ev.importante ? 'importante' : null;
    if (!t || !anticipoDe(t)) continue;
    for (const oc of L.ocurrencias(ev, desdeK, hastaK)) sumar(oc, t === 'cumple' ? '🎂' : '⭐', ev.titulo, t, ev.id);
  }
  return salida;
}
function dibujarAnticipo() {
  const n = diasAnticipo();
  $('#anticipo').value = n;
  $('#anticipo-valor').textContent = n ? textoDias(n) : 'Apagado';
  $('#anticipo-tipos').innerHTML = TIPOS_ANTICIPO.map(([t, nombre]) =>
    `<label class="chip-check"><input type="checkbox" data-t="${t}"${anticipoDe(t) ? ' checked' : ''}${n ? '' : ' disabled'}><span>${nombre}</span></label>`).join('');
}
$('#anticipo').addEventListener('input', e => {
  estado.ajustes.anticipo = +e.target.value;
  $('#anticipo-valor').textContent = +e.target.value ? textoDias(+e.target.value) : 'Apagado';
});
$('#anticipo').addEventListener('change', () => { guardar(); dibujarAnticipo(); programarAvisos(); });
$('#anticipo-tipos').addEventListener('change', e => {
  const t = e.target.dataset.t;
  if (!t) return;
  estado.ajustes.anticipoTipos = { ...estado.ajustes.anticipoTipos, [t]: e.target.checked };
  guardar(); programarAvisos();
});

function dispararAviso({ ev, ocurrencia, id }) {
  estado.avisados[id] = Date.now();
  guardar();
  const cuerpo = cuerpoAviso(ev, ocurrencia);
  if (document.visibilityState === 'visible') { tostada(`🔔 ${ev.titulo} — ${cuerpo}`); navigator.vibrate?.([80, 60, 80]); }
  mostrarNotificacion(ev.titulo, cuerpo, id);
}

async function mostrarNotificacion(titulo, cuerpo, tag) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const opciones = { body: cuerpo, tag, icon: 'iconos/icono-192.png', badge: 'iconos/icono-192.png', vibrate: [80, 60, 80] };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) { await reg.showNotification(titulo, opciones); return; }
  } catch { /* sin service worker: se usa la notificación común */ }
  try { new Notification(titulo, opciones); } catch { /* navegador sin soporte */ }
}

async function pedirPermisoAvisos() {
  if (N.nativo) {
    const ok = await N.pedirPermiso();
    dibujarEstadoAvisos();
    if (ok) programarAvisos();
    tostada(ok ? 'Avisos activados' : 'Avisos desactivados: se activan en Ajustes de Android');
    return;
  }
  if (!('Notification' in window)) { tostada('Este navegador no permite avisos'); return; }
  const r = await Notification.requestPermission();
  dibujarEstadoAvisos();
  tostada(r === 'granted' ? 'Avisos activados' : 'Avisos desactivados en el navegador');
}

async function dibujarEstadoAvisos() {
  const p = N.nativo ? { granted: 'granted', denied: 'denied', prompt: 'default' }[await N.permisoAvisos()]
    : 'Notification' in window ? Notification.permission : 'no';
  $('#estado-avisos').textContent = { granted: 'Avisos activados ✓', denied: 'Bloqueados en el navegador', default: 'Avisos sin activar', no: 'Este navegador no permite avisos' }[p];
  $('#activar-avisos').hidden = p !== 'default';
}
$('#activar-avisos').addEventListener('click', pedirPermisoAvisos);
$('#probar-aviso').addEventListener('click', async () => {
  if (N.nativo) {
    if (await N.permisoAvisos() !== 'granted') await pedirPermisoAvisos();
    if (await N.permisoAvisos() !== 'granted') return;
    await N.avisoDePrueba('Aviso de prueba', 'Así te van a llegar los recordatorios', 5000);
    tostada('En 5 segundos llega un aviso de prueba (puedes cerrar la app)');
    return;
  }
  if ('Notification' in window && Notification.permission === 'default') await pedirPermisoAvisos();
  tostada('En 5 segundos llega un aviso de prueba');
  setTimeout(() => mostrarNotificacion('Aviso de prueba', 'Así te van a llegar los recordatorios', 'prueba'), 5000);
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { programarAvisos(); dibujarMeses(); }
});
setInterval(programarAvisos, 3600e3);

// ---------------------------------------------------------------------------
// Ajustes: semana, importar/exportar, instalar

function dibujarAjustes() {
  dibujarEstadoAvisos();
  $('#aviso-defecto').value = estado.ajustes.avisoDefecto ?? -1;
  dibujarAnticipo();
  $('#inicio-semana').value = estado.ajustes.inicioSemana;
  $('#especiales').checked = estado.ajustes.especiales;
  const sel = $('#pais');
  if (!sel.options.length) sel.innerHTML = `<option value="CO">Colombia</option>`;
  sel.value = estado.ajustes.pais || '';
  F.paises().then(lista => {
    sel.innerHTML = '<option value="">Ninguno</option>' + lista.map(p => `<option value="${p.codigo}">${esc(p.nombre)}</option>`).join('');
    sel.value = estado.ajustes.pais || '';
  });
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  $('#panel-rapido').hidden = !N.nativo;
  if (N.nativo) $('#ayuda-avisos').textContent = 'Los avisos los programa Android: suenan aunque la app esté cerrada o el teléfono se haya reiniciado.';
  $('#ayuda-instalar').textContent = N.nativo ? '' : standalone ? 'La app está instalada en este teléfono.'
    : ios ? 'Para instalarla en el iPhone: toca Compartir y después “Agregar a inicio”. Los avisos en iPhone sólo funcionan con la app instalada.'
      : instalador ? '' : 'Para instalarla: en el menú del navegador, “Instalar app” o “Agregar a la pantalla principal”.';
}
$('#agregar-mosaico').addEventListener('click', async () => {
  actualizarPanel();
  const r = await N.pedirMosaico();
  tostada({
    'agregado': 'Listo: ya está en tu panel de control',
    'ya-estaba': 'Ya está en tu panel de control',
    'no-agregado': 'No se agregó. Puedes agregarlo desde el lápiz del panel',
  }[r] || 'Agregalo desde el lápiz (editar) del panel de control');
});
$('#abrir-ajustes').addEventListener('click', () => { dibujarAjustes(); abrirHoja('hoja-ajustes'); });
$('#aviso-defecto').addEventListener('change', e => { estado.ajustes.avisoDefecto = +e.target.value; guardar(); });
$('#pais').addEventListener('change', async e => {
  estado.ajustes.pais = e.target.value;
  guardar(); fechasCache.clear(); redibujarFechas();
  const pais = e.target.value;
  if (pais && pais !== 'CO' && F.festivosGuardados(pais, anio) === null) {
    tostada('Bajando festivos…');
    if (!(await F.bajarFestivos(pais, anio))) tostada('No se pudieron bajar los festivos (¿sin internet?)');
  }
});
$('#especiales').addEventListener('change', e => { estado.ajustes.especiales = e.target.checked; guardar(); fechasCache.clear(); redibujarFechas(); });
$('#inicio-semana').addEventListener('change', e => { estado.ajustes.inicioSemana = +e.target.value; guardar(); dibujarMeses(); });

let instalador = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); instalador = e; $('#instalar').hidden = false; });
$('#instalar').addEventListener('click', async () => {
  if (!instalador) return;
  instalador.prompt();
  await instalador.userChoice;
  instalador = null; $('#instalar').hidden = true; dibujarAjustes();
});

async function entregarArchivo(nombre, contenido, tipo) {
  if (N.nativo) {
    try { await N.compartirArchivo(nombre, contenido); } catch { tostada('No se pudo guardar el archivo'); }
    return;
  }
  const archivo = new File([contenido], nombre, { type: tipo });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [archivo] })) {
    try { await navigator.share({ files: [archivo], title: nombre }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(archivo);
  a.download = nombre;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

function elegirArchivo(acepta) {
  const input = $('#archivo');
  input.accept = acepta;
  input.value = '';
  return new Promise(res => { input.onchange = () => res(input.files[0] || null); input.click(); });
}

$('#exportar-ics').addEventListener('click', () => {
  if (!estado.eventos.length) { tostada('No hay eventos para exportar'); return; }
  entregarArchivo('calendario.ics', exportarIcs(estado.eventos), 'text/calendar');
});
$('#importar-ics').addEventListener('click', async () => {
  const f = await elegirArchivo('.ics,text/calendar');
  if (!f) return;
  try {
    const nuevos = importarIcs(await f.text());
    if (!nuevos.length) { tostada('No encontré eventos en ese archivo'); return; }
    for (const n of nuevos) estado.eventos.push({ id: nuevoId(), creado: Date.now(), hechos: [], ...n });
    cambio();
    tostada(`Importé ${nuevos.length} evento${nuevos.length === 1 ? '' : 's'}`);
  } catch { tostada('No pude leer ese archivo'); }
});
$('#exportar-copia').addEventListener('click', () => {
  const { eventos, posiciones, capas, ajustes, ordenes } = estado;
  entregarArchivo(`lienzo-copia-${L.hoy()}.json`, JSON.stringify({ app: 'lienzo-calendario', version: 1, eventos, posiciones, capas, ajustes, ordenes }, null, 1), 'application/json');
});
$('#importar-copia').addEventListener('click', async () => {
  const f = await elegirArchivo('.json,application/json');
  if (!f) return;
  let d;
  try { d = JSON.parse(await f.text()); } catch { tostada('Ese archivo no es una copia válida'); return; }
  if (!d || d.app !== 'lienzo-calendario' || !Array.isArray(d.eventos)) { tostada('Ese archivo no es una copia de esta app'); return; }
  const ok = await preguntar({
    titulo: 'Restaurar copia', texto: `Reemplaza lo que hay ahora por ${d.eventos.length} eventos y el orden de meses de la copia.`,
    opciones: [{ texto: 'Restaurar', valor: true, clase: 'fuerte' }, { texto: 'Cancelar' }],
  });
  if (!ok) return;
  Object.assign(estado, {
    eventos: d.eventos,
    posiciones: Array.isArray(d.posiciones) && d.posiciones.length === 12 ? d.posiciones : estado.posiciones,
    capas: Array.isArray(d.capas) && d.capas.length === 12 ? d.capas : estado.capas,
    ajustes: { ...estado.ajustes, ...(d.ajustes || {}) },
    ordenes: Array.isArray(d.ordenes) ? d.ordenes : [],
  });
  cambio(); dibujarCandado(); encuadrarTodo();
  tostada('Copia restaurada');
});
$('#borrar-todo').addEventListener('click', async () => {
  const ok = await preguntar({
    titulo: '¿Borrar todo?', texto: 'Se borran todos los eventos de este teléfono. El orden de los meses se mantiene.',
    opciones: [{ texto: 'Borrar todos los eventos', valor: true, clase: 'peligro' }, { texto: 'Cancelar' }],
  });
  if (!ok) return;
  estado.eventos = []; estado.avisados = {};
  cambio(); tostada('Listo, calendario vacío');
});

// ---------------------------------------------------------------------------
// Arranque

dibujarFiltros();
dibujarMeses();
dibujarCandado();
if (estado.vista) aplicarVista(); else encuadrarTodo(false);
mostrarPista();
programarAvisos();
addEventListener('resize', () => aplicarVista());

actualizarPanel();

// Botón "atrás" de Android: cierra lo que esté abierto (diálogo, editor, día, mes…)
// y recién en el lienzo manda la app al fondo, sin cerrarla.
if (N.nativo) {
  N.alRetroceder(() => {
    if (!$('#dialogo').hidden) cerrarDialogo(null);
    else if (pila.length) cerrarHoja();
    else N.minimizar();
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') actualizarPanel(); });
}

// Actualizaciones: al abrir, mira en GitHub si hay una versión nueva del APK.
let ultimaRevision = 0;
async function revisarActualizacion() {
  if (Date.now() - ultimaRevision < 3600e3) return;
  ultimaRevision = Date.now();
  const nueva = await N.buscarActualizacion();
  if (!nueva || estado.ajustes.omitirVersion === nueva.versionCode) return;
  const r = await preguntar({
    titulo: `Hay una actualización (${nueva.versionName})`,
    texto: nueva.novedades || 'Hay una versión nueva de Calendario Space.',
    opciones: [{ texto: 'Actualizar', valor: 'si' }, { texto: 'Más tarde', valor: 'luego' }, { texto: 'Omitir esta versión', valor: 'omitir' }],
  });
  if (r === 'omitir') { estado.ajustes.omitirVersion = nueva.versionCode; guardar(); return; }
  if (r !== 'si') return;
  const res = await N.descargarActualizacion(nueva.apk).catch(() => 'error');
  if (res === 'permiso') tostada('Permite “instalar apps desconocidas” y toca Actualizar otra vez');
  else if (res === 'descargando') tostada('Descargando… se abrirá el instalador al terminar');
  else tostada('No se pudo descargar la actualización');
}
if (N.nativo) {
  N.alTerminarDescarga(r => { if (r !== 'listo') tostada('La descarga falló'); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') revisarActualizacion(); });
  setTimeout(revisarActualizacion, 1500);
}

if (!N.nativo && 'serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => { /* sin modo sin conexión */ });
}

// Teclado (compu): Escape cierra lo que esté abierto; las flechas cambian de día o de mes.
addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (!$('#dialogo').hidden) cerrarDialogo(null); else cerrarHoja();
    return;
  }
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || !pila.length) return;
  const arriba = pila.at(-1), delta = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (!delta) return;
  if (arriba === 'hoja-dia') moverDia(delta);
  else if (arriba === 'hoja-mes') moverMes(delta);
});

// Para pruebas automáticas y depuración desde la consola.
window.__calendario = { estado, L };
