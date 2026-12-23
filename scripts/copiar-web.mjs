// Copia los archivos de la app web a www/, que es lo que Capacitor mete en el APK.
import { cpSync, rmSync, mkdirSync } from 'node:fs';

const ARCHIVOS = ['index.html', 'estilos.css', 'app.js', 'logica.js', 'ics.js', 'nativo.js', 'festivos.js', 'voz.js', 'manifest.webmanifest', 'sw.js', 'iconos'];
rmSync('www', { recursive: true, force: true });
mkdirSync('www');
for (const a of ARCHIVOS) cpSync(a, `www/${a}`, { recursive: true });
console.log('www/ listo');
