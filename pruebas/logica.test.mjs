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
