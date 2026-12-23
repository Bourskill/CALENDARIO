// Genera todos los íconos de la app (web y Android) desde un único diseño en SVG.
// Uso: npm run iconos            (escribe los archivos en iconos/ y en android/…/res)
//      npm run iconos -- --vista archivo.png   (además, una hoja de muestra)
import { Resvg } from '@resvg/resvg-js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const RES = join(RAIZ, 'android', 'app', 'src', 'main', 'res');
const i = process.argv.indexOf('--vista');
const VISTA = i > 0 ? process.argv[i + 1] : null;

/* El diseño vive en el espacio de 108×108 de los íconos adaptativos de Android:
   se ve el cuadro 18..90, y lo que cae dentro del círculo de radio 33 nunca se recorta. */

const COLOR = {
  cielo: ['#4f7bff', '#6a5cff', '#9b4cf2'],
  frente: ['#ff7d70', '#ee4a5b'], // cabecera del mes de adelante (coral)
  atras: ['#ffd15c', '#ffab2e'],  // cabecera del mes de atrás (ámbar)
  celda: '#e6e8f4',
  hoy: '#ee4a5b',
  azul: '#c9d7ff',
  rosa: '#ffd0e1',
};

// Los dos meses: centro, tamaño, radio de las esquinas, giro y alto de la cabecera.
const FRENTE = { x: 59, y: 60, w: 36, h: 38, r: 7, giro: 8, cab: 11 };
const ATRAS = { x: 45.5, y: 45.5, w: 31, h: 33, r: 6.5, giro: -11, cab: 9.5 };

const n = v => +v.toFixed(2);
const ubicar = c => `translate(${c.x} ${c.y}) rotate(${c.giro}) translate(${n(-c.w / 2)} ${n(-c.h / 2)})`;
const cabecera = c => `M0 ${c.cab}V${c.r}A${c.r} ${c.r} 0 0 1 ${c.r} 0H${n(c.w - c.r)}A${c.r} ${c.r} 0 0 1 ${c.w} ${c.r}V${c.cab}Z`;

function rejilla(c) {
  const lado = c.w * 0.139, hueco = c.w * 0.072;
  const x0 = (c.w - (4 * lado + 3 * hueco)) / 2;
  const y0 = c.cab + (c.h - c.cab - (3 * lado + 2 * hueco)) / 2;
  const celdas = [];
  for (let f = 0; f < 3; f++) for (let k = 0; k < 4; k++) {
    celdas.push({ f, k, x: n(x0 + k * (lado + hueco)), y: n(y0 + f * (lado + hueco)), lado: n(lado) });
  }
  return celdas;
}
const celdasSvg = (c, color) => rejilla(c).map(d =>
  `<rect x="${d.x}" y="${d.y}" width="${d.lado}" height="${d.lado}" rx="${n(d.lado * 0.28)}" fill="${color(d.f, d.k)}"/>`).join('');

const colorFrente = (f, k) => (f === 1 && k === 1 ? COLOR.hoy : f === 0 && k === 3 ? COLOR.azul : f === 2 && k === 2 ? COLOR.rosa : COLOR.celda);

const mes = (c, cab, color) => `<g transform="${ubicar(c)}">
    <rect width="${c.w}" height="${c.h}" rx="${c.r}" fill="#fff"/>
    <path d="${cabecera(c)}" fill="url(#${cab})"/>
    ${celdasSvg(c, color)}
  </g>`;

// Destello de cuatro puntas.
const destello = (x, y, s) => {
  const t = n(s * 0.16);
  return `<path transform="translate(${x} ${y})" d="M0 ${-s}C${t} ${-t} ${t} ${-t} ${s} 0C${t} ${t} ${t} ${t} 0 ${s}C${-t} ${t} ${-t} ${t} ${-s} 0C${-t} ${-t} ${-t} ${-t} 0 ${-s}Z"/>`;
};

const DEFS = `
  <linearGradient id="cielo" x1="18" y1="18" x2="90" y2="90" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="${COLOR.cielo[0]}"/><stop offset=".55" stop-color="${COLOR.cielo[1]}"/><stop offset="1" stop-color="${COLOR.cielo[2]}"/>
  </linearGradient>
  <radialGradient id="brillo" cx="30" cy="22" r="62" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fff" stop-opacity=".32"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
  </radialGradient>
  <pattern id="puntos" width="6" height="6" patternUnits="userSpaceOnUse">
    <circle cx="3" cy="3" r=".6" fill="#fff" fill-opacity=".2"/>
  </pattern>
  <linearGradient id="cab-frente" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${COLOR.frente[0]}"/><stop offset="1" stop-color="${COLOR.frente[1]}"/></linearGradient>
  <linearGradient id="cab-atras" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${COLOR.atras[0]}"/><stop offset="1" stop-color="${COLOR.atras[1]}"/></linearGradient>
  <filter id="sombra-frente" x="-40%" y="-40%" width="180%" height="190%"><feDropShadow dx="0" dy="2.4" stdDeviation="2.4" flood-color="#1c0f5e" flood-opacity=".4"/></filter>
  <filter id="sombra-atras" x="-40%" y="-40%" width="180%" height="190%"><feDropShadow dx="0" dy="1.4" stdDeviation="1.6" flood-color="#1c0f5e" flood-opacity=".3"/></filter>
  <filter id="halo" x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="2"/></filter>`;

// Capa de fondo: degradado, los puntitos del lienzo y un brillo suave arriba a la izquierda.
const fondo = () => `<rect width="108" height="108" fill="url(#cielo)"/><rect width="108" height="108" fill="url(#puntos)"/><rect width="108" height="108" fill="url(#brillo)"/>`;

// Capa de adelante: el mes de atrás, el mes "levantado" con su sombra y los destellos.
const frente = () => `
  <circle cx="74.5" cy="35" r="3.4" fill="#fff" fill-opacity=".55" filter="url(#halo)"/>
  <g fill="#fff">${destello(74.5, 35, 4.8)}${destello(34, 74.5, 2.7)}<circle cx="80.5" cy="47" r=".95" fill-opacity=".85"/></g>
  <g filter="url(#sombra-atras)">${mes(ATRAS, 'cab-atras', () => COLOR.celda)}</g>
  <g filter="url(#sombra-frente)">${mes(FRENTE, 'cab-frente', colorFrente)}</g>`;

// Versión de un solo color (íconos con tema de Android 13+): sólo cuenta la opacidad.
function monocromo(tinta = '#000') {
  const forma = (c, extra = 0) => {
    const d = { ...c, w: c.w + 2 * extra, h: c.h + 2 * extra };
    return `<rect transform="${ubicar(d)}" width="${d.w}" height="${d.h}" rx="${c.r + extra}"/>`;
  };
  const hoy = rejilla(FRENTE).find(d => d.f === 1 && d.k === 1);
  return `<defs>
    <mask id="sin-frente" maskUnits="userSpaceOnUse" x="0" y="0" width="108" height="108">
      <rect width="108" height="108" fill="#fff"/><g fill="#000">${forma(FRENTE, 2.6)}</g>
    </mask>
    <mask id="huecos" maskUnits="userSpaceOnUse" x="0" y="0" width="108" height="108">
      <rect width="108" height="108" fill="#fff"/>
      <g transform="${ubicar(FRENTE)}" fill="#000">
        <rect y="${FRENTE.cab}" width="${FRENTE.w}" height="2"/>
        ${celdasSvg(FRENTE, () => '#000')}
      </g>
    </mask>
  </defs>
  <g fill="${tinta}">
    <g mask="url(#sin-frente)" fill-opacity=".5">${forma(ATRAS)}</g>
    <g mask="url(#huecos)">${forma(FRENTE)}</g>
    <circle transform="${ubicar(FRENTE)}" cx="${n(hoy.x + hoy.lado / 2)}" cy="${n(hoy.y + hoy.lado / 2)}" r="${n(hoy.lado * 0.34)}"/>
    ${destello(74.5, 35, 4.8)}${destello(34, 74.5, 2.7)}
  </g>`;
}

const svg = (viewBox, cuerpo) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="512" height="512"><defs>${DEFS}</defs>${cuerpo}</svg>\n`;
const recortado = (forma, cuerpo) => `<defs><clipPath id="recorte">${forma}</clipPath></defs><g clip-path="url(#recorte)">${cuerpo}</g>`;

const VISIBLE = '18 18 72 72';
const CUADRO_REDONDO = '<rect x="18" y="18" width="72" height="72" rx="16"/>';
const CIRCULO = '<circle cx="54" cy="54" r="36"/>';

export const DISENOS = {
  completo: svg(VISIBLE, recortado(CUADRO_REDONDO, fondo() + frente())),
  redondo: svg(VISIBLE, recortado(CIRCULO, fondo() + frente())),
  lleno: svg(VISIBLE, fondo() + frente()),
  enmascarable: svg('12 12 84 84', fondo() + frente()),
  capaFondo: svg('0 0 108 108', fondo()),
  capaFrente: svg('0 0 108 108', frente()),
  capaMonocromo: svg('0 0 108 108', monocromo()),
  // Pantalla de inicio de Android 12+: 288 de lado, se ve sólo el círculo central de 192.
  inicio: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 288 288" width="288" height="288"><defs>${DEFS}<clipPath id="c"><circle cx="144" cy="144" r="96"/></clipPath></defs>
    <g clip-path="url(#c)"><g transform="translate(144 144) scale(2.6667) translate(-54 -54)">${fondo()}${frente()}</g></g></svg>`,
};

const png = (texto, lado) => new Resvg(texto, { fitTo: { mode: 'width', value: Math.round(lado) } }).render().asPng();
function escribir(ruta, datos) { mkdirSync(dirname(ruta), { recursive: true }); writeFileSync(ruta, datos); }

const DENSIDAD = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

if (!process.argv.includes('--solo-vista')) {
  // Web
  escribir(join(RAIZ, 'iconos', 'icono.svg'), DISENOS.completo);
  escribir(join(RAIZ, 'iconos', 'icono-192.png'), png(DISENOS.completo, 192));
  escribir(join(RAIZ, 'iconos', 'icono-512.png'), png(DISENOS.completo, 512));
  escribir(join(RAIZ, 'iconos', 'icono-enmascarable-512.png'), png(DISENOS.enmascarable, 512));
  escribir(join(RAIZ, 'iconos', 'icono-180.png'), png(DISENOS.lleno, 180));
  // Android
  for (const [nombre, d] of Object.entries(DENSIDAD)) {
    const dir = join(RES, `mipmap-${nombre}`);
    escribir(join(dir, 'ic_launcher_background.png'), png(DISENOS.capaFondo, 108 * d));
    escribir(join(dir, 'ic_launcher_foreground.png'), png(DISENOS.capaFrente, 108 * d));
    escribir(join(dir, 'ic_launcher_monochrome.png'), png(DISENOS.capaMonocromo, 108 * d));
    escribir(join(dir, 'ic_launcher.png'), png(DISENOS.completo, 48 * d));
    escribir(join(dir, 'ic_launcher_round.png'), png(DISENOS.redondo, 48 * d));
    if (d >= 2) escribir(join(RES, `drawable-${nombre}`, 'splash_icono.png'), png(DISENOS.inicio, 288 * d));
  }
  console.log('Íconos generados.');
}

// Hoja de muestra: el ícono con distintas máscaras, fondos y tamaños.
if (VISTA) {
  const b64 = (t, lado) => `data:image/png;base64,${png(t, lado).toString('base64')}`;
  const formas = {
    círculo: CIRCULO,
    squircle: '<rect x="18" y="18" width="72" height="72" rx="26"/>',
    cuadrado: '<rect x="18" y="18" width="72" height="72" rx="12"/>',
    gota: '<path d="M54 18H90V54A36 36 0 1 1 54 18Z"/>',
  };
  const con = f => svg(VISIBLE, recortado(f, fondo() + frente()));
  const temaOscuro = svg(VISIBLE, recortado(CIRCULO, '<rect width="108" height="108" fill="#2e3150"/>') + monocromo('#c9ccff'));
  let x = 30, cuerpo = '';
  const fila = (y, fondoColor, etiqueta) => {
    let s = `<rect x="0" y="${y - 20}" width="1400" height="250" fill="${fondoColor}"/><text x="30" y="${y}" font-size="18" fill="${fondoColor === '#f3efe6' ? '#333' : '#eee'}">${etiqueta}</text>`;
    x = 30;
    for (const f of Object.values(formas)) { s += `<image x="${x}" y="${y + 15}" width="180" height="180" href="${b64(con(f), 360)}"/>`; x += 205; }
    for (const lado of [96, 64, 48]) { s += `<image x="${x}" y="${y + 15 + (180 - lado) / 2}" width="${lado}" height="${lado}" href="${b64(con(formas.círculo), lado * 2)}"/>`; x += lado + 30; }
    return s;
  };
  cuerpo += fila(40, '#f3efe6', 'Fondo claro — círculo, squircle, cuadrado, gota y tamaños reales');
  cuerpo += fila(290, '#15161c', 'Fondo oscuro');
  cuerpo += `<rect x="0" y="520" width="1400" height="260" fill="#1f2133"/><text x="30" y="540" font-size="18" fill="#eee">Ícono con tema (Android 13+) y pantalla de inicio</text>
    <image x="30" y="560" width="180" height="180" href="${b64(temaOscuro, 360)}"/>
    <rect x="260" y="555" width="190" height="210" rx="18" fill="#f6f4ef"/><image x="275" y="580" width="160" height="160" href="${b64(DISENOS.inicio, 320)}"/>
    <rect x="480" y="555" width="190" height="210" rx="18" fill="#17181b"/><image x="495" y="580" width="160" height="160" href="${b64(DISENOS.inicio, 320)}"/>`;
  const hoja = `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="780" viewBox="0 0 1400 780">${cuerpo}</svg>`;
  writeFileSync(VISTA, new Resvg(hoja, { font: { loadSystemFonts: true } }).render().asPng());
  console.log('Muestra en', VISTA);
}
