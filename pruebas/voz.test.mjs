import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interpretar, separar } from '../voz.js';

// Miércoles 23 de diciembre de 2026, 10:00
const AHORA = new Date(2026, 11, 23, 10, 0);
const v = t => interpretar(t, AHORA);

test('mañana a las 3 de la tarde cita con el dentista', () => {
  const r = v('Mañana a las 3 de la tarde cita con el dentista');
  assert.equal(r.fecha, '2026-12-24'); assert.equal(r.horaInicio, '15:00'); assert.equal(r.horaFin, '16:00');
  assert.equal(r.tipo, 'cita'); assert.equal(r.titulo, 'Cita con el dentista');
});
test('recuérdame pagar la luz el 5 de enero, importante', () => {
  const r = v('Recuérdame pagar la luz el 5 de enero, importante');
  assert.equal(r.fecha, '2027-01-05'); assert.equal(r.tipo, 'tarea'); assert.equal(r.titulo, 'Pagar la luz');
  assert.equal(r.importante, true); assert.equal(r.todoElDia, true);
});
test('cumpleaños: anual y todo el día', () => {
  const r = v('El 14 de febrero cumpleaños de María');
  assert.equal(r.fecha, '2027-02-14'); assert.equal(r.tipo, 'cumple'); assert.equal(r.repetir.frec, 'anual');
  assert.equal(r.titulo, 'Cumpleaños de María');
});
test('todos los lunes y miércoles a las 7 de la mañana gimnasio', () => {
  const r = v('Todos los lunes y miércoles a las 7 de la mañana gimnasio');
  assert.deepEqual(r.repetir.dias, [1, 3]); assert.equal(r.horaInicio, '07:00'); assert.equal(r.titulo, 'Gimnasio');
  assert.equal(r.fecha, '2026-12-28');
});
test('el viernes de 2 a 4 reunión de trabajo', () => {
  const r = v('el viernes de 2 a 4 reunión de trabajo');
  assert.equal(r.fecha, '2026-12-25'); assert.equal(r.horaInicio, '14:00'); assert.equal(r.horaFin, '16:00');
  assert.equal(r.titulo, 'Reunión de trabajo');
});
test('pasado mañana a las 8 y media de la noche cena', () => {
  const r = v('pasado mañana a las ocho y media de la noche cena con amigos');
  assert.equal(r.fecha, '2026-12-25'); assert.equal(r.horaInicio, '20:30'); assert.equal(r.titulo, 'Cena con amigos');
});
test('en 3 días llamar a mamá, avísame 1 hora antes', () => {
  const r = v('en tres días llamar a mamá avísame una hora antes a las 10');
  assert.equal(r.fecha, '2026-12-26'); assert.equal(r.tipo, 'tarea'); assert.equal(r.aviso, 60);
  assert.equal(r.horaInicio, '10:00'); assert.equal(r.titulo, 'Llamar a mamá');
});
test('sin fecha y la hora ya pasó: mañana', () => {
  const r = v('a las 9 de la mañana sacar la basura');
  assert.equal(r.fecha, '2026-12-24'); assert.equal(r.horaInicio, '09:00');
});
test('separar un dictado largo', () => {
  assert.deepEqual(separar('mañana pagar la luz y también el viernes cita con el médico'), ['mañana pagar la luz', 'el viernes cita con el médico']);
});
