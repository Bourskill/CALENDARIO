// Pruebas de la lógica pura: node --test calendario/pruebas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../logica.js';
import { exportarIcs, importarIcs } from '../ics.js';

const ev = (o) => ({ id: 'x', titulo: 'T', fecha: '2026-01-31', ...o });

test('evento simple', () => {
  assert.deepEqual(L.ocurrencias(ev({}), '2026-01-01', '2026-01-31'), ['2026-01-31']);
  assert.deepEqual(L.ocurrencias(ev({}), '2026-02-01', '2026-02-28'), []);
});

test('varios días cuenta en el rango aunque empiece antes', () => {
  const e = ev({ hasta: '2026-02-02' });
  assert.deepEqual(L.ocurrencias(e, '2026-02-01', '2026-02-28'), ['2026-01-31']);
  const idx = L.indice([e], '2026-01-01', '2026-02-28');
  assert.deepEqual([...idx.keys()], ['2026-01-31', '2026-02-01', '2026-02-02']);
  assert.equal(idx.get('2026-02-02')[0].ultimo, true);
});

test('mensual el 31 salta meses cortos', () => {
  const e = ev({ repetir: { frec: 'mensual' } });
  assert.deepEqual(L.ocurrencias(e, '2026-01-01', '2026-06-30'), ['2026-01-31', '2026-03-31', '2026-05-31']);
});

test('anual 29 de febrero sólo en bisiestos', () => {
  const e = ev({ fecha: '2024-02-29', repetir: { frec: 'anual' } });
  assert.deepEqual(L.ocurrencias(e, '2024-01-01', '2029-01-01'), ['2024-02-29', '2028-02-29']);
});

test('semanal con días y cada 2 semanas', () => {
  // 2026-11-30 es lunes
  const e = ev({ fecha: '2026-11-30', repetir: { frec: 'semanal', cada: 2, dias: [1, 3] } });
  assert.deepEqual(L.ocurrencias(e, '2026-11-29', '2026-12-20'), ['2026-11-30', '2026-12-02', '2026-12-14', '2026-12-16']);
});

test('laborables, hasta y excepciones', () => {
  const e = ev({ fecha: '2026-11-27', repetir: { frec: 'laborables', hasta: '2026-12-03' }, excepciones: ['2026-12-01'] });
  assert.deepEqual(L.ocurrencias(e, '2026-11-01', '2026-12-31'), ['2026-11-27', '2026-11-30', '2026-12-02', '2026-12-03']);
});

test('diaria cada 3 desde un rango lejano', () => {
  const e = ev({ fecha: '2026-01-01', repetir: { frec: 'diaria', cada: 3 } });
  assert.deepEqual(L.ocurrencias(e, '2026-01-05', '2026-01-12'), ['2026-01-07', '2026-01-10']);
});

test('mensual cada 2 meses empezando lejos del rango', () => {
  const e = ev({ fecha: '2025-01-15', repetir: { frec: 'mensual', cada: 2 } });
  assert.deepEqual(L.ocurrencias(e, '2026-01-01', '2026-06-30'), ['2026-01-15', '2026-03-15', '2026-05-15']);
});

test('avisos: hora, todo el día y hechos', () => {
  const base = L.instante('2026-12-01', '00:00');
  const evs = [
    ev({ id: 'a', fecha: '2026-12-01', horaInicio: '10:00', aviso: 30 }),
    ev({ id: 'b', fecha: '2026-12-01', todoElDia: true, aviso: 0 }),
    ev({ id: 'c', fecha: '2026-12-01', horaInicio: '08:00', aviso: null }),
    ev({ id: 'd', fecha: '2026-12-02', horaInicio: '08:00', aviso: 1440, tipo: 'tarea', hechos: ['2026-12-02'] }),
  ];
  const r = L.avisosEntre(evs, base, base + 864e5);
  assert.deepEqual(r.map(a => [a.ev.id, new Date(a.en).getHours(), new Date(a.en).getMinutes()]), [['b', 9, 0], ['a', 9, 30]]);
});

test('celdas del mes con semana desde lunes', () => {
  const c = L.celdasMes(2026, 10, 1); // noviembre 2026 empieza domingo
  assert.equal(c.indexOf('2026-11-01'), 6);
  assert.equal(c.length % 7, 0);
  assert.equal(L.celdasMes(2026, 10, 0).indexOf('2026-11-01'), 0);
});

test('disposiciones: 12 meses sin repetir lugar', () => {
  for (const [k, d] of Object.entries(L.DISPOSICIONES)) {
    const p = d.posiciones();
    assert.equal(p.length, 12, k);
    assert.equal(new Set(p.map(q => `${q.x},${q.y}`)).size, 12, k);
  }
});

test('ics ida y vuelta', () => {
  const evs = [
    ev({ id: '1', titulo: 'Cita, médico; control', tipo: 'cita', fecha: '2026-12-03', horaInicio: '15:30', horaFin: '16:00', aviso: 60, lugar: 'Clínica', repetir: { frec: 'no' } }),
    ev({ id: '2', titulo: 'Vacaciones', todoElDia: true, fecha: '2026-12-20', hasta: '2026-12-27', repetir: { frec: 'no' } }),
    ev({ id: '3', titulo: 'Gimnasio', fecha: '2026-12-01', horaInicio: '07:00', repetir: { frec: 'semanal', cada: 1, dias: [2, 4] }, excepciones: ['2026-12-03'] }),
    ev({ id: '4', titulo: 'Trabajo', fecha: '2026-12-01', horaInicio: '09:00', repetir: { frec: 'laborables' } }),
  ];
  const vuelta = importarIcs(exportarIcs(evs));
  assert.equal(vuelta.length, 4);
  assert.equal(vuelta[0].titulo, 'Cita, médico; control');
  assert.equal(vuelta[0].horaInicio, '15:30');
  assert.equal(vuelta[0].aviso, 60);
  assert.equal(vuelta[1].todoElDia, true);
  assert.equal(vuelta[1].hasta, '2026-12-27');
  assert.deepEqual(vuelta[2].repetir.dias, [2, 4]);
  assert.deepEqual(vuelta[2].excepciones, ['2026-12-03']);
  assert.equal(vuelta[3].repetir.frec, 'laborables');
});

test('guías: alinea con el borde y deja la separación de siempre', () => {
  const W = L.ANCHO_MES, H = L.ALTO_MES;
  const otro = { x: 0, y: 0, w: W, h: H };
  // Casi a la derecha del otro, un poco más abajo: queda pegado con SEP y en la misma fila.
  const r = L.ajustarConGuias({ x: W + L.SEP + 7, y: 9, w: W, h: H }, [otro], 12);
  assert.equal(r.x, W + L.SEP);
  assert.equal(r.y, 0);
  assert.equal(r.ajustado, true);
  assert.ok(r.guias.some(g => g.eje === 'x' && g.tipo === 'separacion' && g.desde === W && g.hasta === W + L.SEP));
  assert.ok(r.guias.some(g => g.eje === 'y' && g.tipo === 'linea' && g.en === 0));
  // Lejos de todo: queda donde se suelta.
  const libre = L.ajustarConGuias({ x: 900, y: 900, w: W, h: H }, [otro], 12);
  assert.deepEqual([libre.x, libre.y, libre.guias.length, libre.ajustado], [900, 900, 0, false]);
});

test('guías: centra un mes más chico debajo de otro', () => {
  const W = L.ANCHO_MES, H = L.ALTO_MES;
  const grande = { x: 0, y: 0, w: W * 2, h: H * 2 };
  const chico = { x: W / 2 + 5, y: H * 2 + L.SEP + 4, w: W, h: H };
  const r = L.ajustarConGuias(chico, [grande], 12);
  assert.equal(r.x, W / 2);
  assert.equal(r.y, H * 2 + L.SEP);
});

test('caja con meses de distinto tamaño', () => {
  const pos = Array.from({ length: 12 }, () => ({ x: 0, y: 0 }));
  pos[1] = { x: 500, y: 100 };
  const escalas = Array(12).fill(1); escalas[1] = 2;
  const c = L.caja(pos, escalas);
  assert.deepEqual(c, { x: 0, y: 0, ancho: 500 + L.ANCHO_MES * 2, alto: 100 + L.ALTO_MES * 2 });
});

test('horario del día: todo el día, varios días y eventos que se pisan', () => {
  const e = (o) => ({ ev: { id: o.id, titulo: o.id, ...o }, ocurrencia: '2026-03-10', primero: o.primero ?? true, ultimo: o.ultimo ?? true });
  const { todoElDia, conHora } = L.horarioDelDia([
    e({ id: 'feriado', todoElDia: true }),
    e({ id: 'tarea', horaInicio: null }),
    e({ id: 'a', horaInicio: '09:00', horaFin: '10:30' }),
    e({ id: 'b', horaInicio: '10:00', horaFin: '11:00' }),
    e({ id: 'c', horaInicio: '12:00' }),
    e({ id: 'viaje', horaInicio: '22:00', horaFin: '08:00', ultimo: false }),
    e({ id: 'vuelta', horaInicio: '20:00', horaFin: '07:00', primero: false }),
  ]);
  assert.deepEqual(todoElDia.map(x => x.ev.id), ['feriado', 'tarea']);
  const por = Object.fromEntries(conHora.map(x => [x.ev.id, x]));
  assert.deepEqual([por.a.ini, por.a.fin, por.a.col, por.a.cols], [540, 630, 0, 2]);
  assert.deepEqual([por.b.col, por.b.cols], [1, 2]);
  assert.deepEqual([por.c.ini, por.c.fin, por.c.cols], [720, 780, 1]);
  assert.deepEqual([por.viaje.ini, por.viaje.fin], [1320, 1440]);
  assert.deepEqual([por.vuelta.ini, por.vuelta.fin], [0, 420]);
});

test('guías: la separación sólo cuenta entre meses enfrentados', () => {
  const W = L.ANCHO_MES, H = L.ALTO_MES;
  const arriba = { x: 0, y: 0, w: W, h: H };
  const abajo = { x: 0, y: H + L.SEP, w: W, h: H };
  // A la derecha del de arriba: se alinea con su borde superior; el de abajo no marca hueco.
  const r = L.ajustarConGuias({ x: W + L.SEP + 5, y: 6, w: W, h: H }, [arriba, abajo], 12);
  assert.deepEqual([r.x, r.y], [W + L.SEP, 0]);
  assert.ok(!r.guias.some(g => g.eje === 'y' && g.tipo === 'separacion'));
});

test('festivos de Colombia 2026 (Ley Emiliani y Pascua)', async () => {
  const F = await import('../festivos.js');
  assert.deepEqual(F.pascua(2026), [3, 5]);
  assert.deepEqual(F.festivosColombia(2026).map(f => f.fecha), [
    '2026-01-01', '2026-01-12', '2026-03-23', '2026-04-02', '2026-04-03', '2026-05-01', '2026-05-18',
    '2026-06-08', '2026-06-15', '2026-06-29', '2026-07-20', '2026-08-07', '2026-08-17', '2026-10-12',
    '2026-11-02', '2026-11-16', '2026-12-08', '2026-12-25',
  ]);
  const esp = Object.fromEntries(F.especiales(2026, 'CO').map(f => [f.nombre, f.fecha]));
  assert.equal(esp['San Valentín ❤️'], '2026-02-14');
  assert.equal(esp['Día de la Madre'], '2026-05-10');
  assert.equal(esp['Amor y Amistad 💛'], '2026-09-19');
  assert.equal(esp['Día del Niño'], '2026-04-25');
});
