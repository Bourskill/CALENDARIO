# Calendario Space

Calendario para el celular en el que **los meses están sueltos sobre un lienzo**: cada mes se
puede arrastrar a donde uno lo imagina (en fila, en columna, en círculo, como sea), y ese orden
queda guardado.

Es una app web instalable (PWA): se abre desde el navegador del teléfono y se agrega a la
pantalla de inicio como una app más. No necesita servidor ni cuenta: todo se guarda en el
teléfono.

## Qué hace

- **Lienzo**: mantener apretado un mes lo levanta para arrastrarlo; arrastrar el fondo mueve el
  lienzo; pellizcar o tocar dos veces el fondo acerca o aleja. El candado fija los meses para que no se muevan sin querer.
  Mientras se arrastra, unas **guías automáticas** muestran dónde va a quedar el mes y lo alinean
  con los demás (se pueden apagar en "Ordenar"). Cada mes se puede **agrandar o achicar**:
  levantado, pellizcándolo con otro dedo; con mouse, tirando de su esquina. "Ordenar" trae
  modelos (almanaque, fila, columna, reloj, serpentina…), el tamaño de todos a la vez y órdenes
  propios guardados con nombre.
- **Vista del día**: tocar un mes del lienzo abre el mes, y ahí tocar un día abre su programación
  dividida por horas, haya o no algo.
  Tocar una hora libre crea un evento a esa hora; deslizar cambia de día.
- **Eventos, citas y tareas**: todo el día o con horario, de varios días, con color, lugar,
  notas y "con quién" (citas). Las tareas se tildan como hechas.
- **Repeticiones**: diaria, de lunes a viernes, semanal (eligiendo días), mensual y anual, cada
  N, con fecha de fin y borrando un solo día de la serie.
- **Avisos**: notificaciones desde "a la hora" hasta "1 semana antes".
- **Festivos y fechas especiales**: los 18 festivos de Colombia (Ley Emiliani y Semana Santa,
  calculados sin internet) en rojo, y fechas como San Valentín, Día de la Madre, Amor y Amistad o
  Halloween en azul. En Ajustes se cambia el país: los festivos de los demás países vienen de la
  API pública [Nager.Date](https://date.nager.at) y quedan guardados (`festivos.js`).
- **Agenda** de los próximos meses con buscador.
- **Importar y exportar .ics** (Google Calendar, iPhone, Outlook) y copia de seguridad en JSON.
- Funciona sin conexión y respeta el modo oscuro del teléfono. En la compu los menús se abren
  como un panel a la derecha (Escape los cierra; las flechas cambian de día o de mes).

### Sobre los avisos

Una app web no puede programar una notificación para cuando está cerrada del todo sin un
servidor de por medio. Los avisos suenan con la app abierta o en segundo plano, y si se pasaron
mientras estaba cerrada, suenan apenas se abre (hasta 2 horas tarde). Para avisos garantizados,
"Exportar .ics" lleva los avisos al calendario del teléfono. En iPhone los avisos sólo andan con
la app instalada en la pantalla de inicio (iOS 16.4 o más nuevo).

## Correrla en local

No tiene build ni dependencias. Cualquier servidor estático sirve:

```bash
cd CALENDARIO
python3 -m http.server 8080
```

y abrir `http://localhost:8080`. Para probarla en el celular hace falta HTTPS (lo exigen el
service worker y las notificaciones), así que conviene publicarla.

## Publicarla

En Netlify: **Add new site → Import an existing project → GitHub** y elegir este repositorio.
La configuración ya está en `netlify.toml` (sin build, se publica la raíz), así que no hay que
tocar nada más: cada `push` a `main` vuelve a publicar la app. También se puede arrastrar la
carpeta a app.netlify.com/drop.

Al cambiar archivos de la app, subir `VERSION` en `sw.js` para que los teléfonos que ya la
tienen instalada tomen la versión nueva.

## APK para Android

Desde la versión 1.6 la app revisa `version.json` al abrirse y ofrece actualizarse sola. Para publicar una versión nueva: subir `versionCode` en `android/app/build.gradle`, compilar, copiar el APK a `apk/CalendarioSpace.apk` y poner el mismo `versionCode` en `version.json`.

**Descargar:** [apk/CalendarioSpace.apk](https://github.com/Bourskill/CALENDARIO/raw/main/apk/CalendarioSpace.apk)
(abrir el link desde el celular e instalar; Android pide permiso para apps de fuera de Play Store).

La carpeta `android/` es la misma app web metida en una app Android con
[Capacitor](https://capacitorjs.com). En el APK los avisos los programa Android, así que suenan
aunque la app esté cerrada; exportar abre "Compartir"; el botón "atrás" cierra lo abierto y en el
lienzo manda la app al fondo. Trae un **mosaico para el panel de control** (ajustes rápidos) que
muestra lo próximo y abre la app (`MosaicoCalendario.java`; se agrega desde Ajustes o desde el
lápiz del panel). El puente con Android está en `nativo.js`.

Para compilar hace falta Node, Java 21 y el SDK de Android (`ANDROID_HOME`). Copiar
`firma.properties` y `firma/lienzo.keystore` (que no se suben al repositorio) dentro de `android/`,
y después:

```bash
npm install
npm run apk
```

El APK queda en `android/app/build/outputs/apk/release/app-release.apk`. Para cada versión nueva,
subir `versionCode` y `versionName` en `android/app/build.gradle`.

## Pruebas

```bash
cd CALENDARIO
npm run prueba
```

## Archivos

- `logica.js` — fechas, repeticiones, avisos y modelos de orden (sin DOM, se prueba con Node).
- `ics.js` — exportar e importar iCalendar.
- `app.js` — interfaz: lienzo y gestos, vista de mes, editor, agenda, avisos y ajustes.
- `sw.js` — funcionamiento sin conexión y apertura de la app al tocar un aviso.

## Íconos

Todos los íconos (web y Android, incluida la versión de un solo color de Android 13+ y la de la pantalla de inicio) salen de un único diseño en `scripts/iconos.mjs`. Para regenerarlos después de cambiar el diseño:

```bash
npm run iconos
```
