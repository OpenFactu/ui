// Fechas en husos con cambio de hora o lejos de UTC. Cada prueba fija `TZ` antes de crear fechas: Node vuelve a leer
// el huso al cambiar `process.env.TZ`, así que basta con este archivo (los demás siguen en el huso de la máquina).
process.env.TZ = 'UTC';
const test = require('node:test');
const assert = require('node:assert/strict');
require('./test-support.cjs');
const f = require('../src/internal/fechas.ts');
const g = require('../src/components/internal/gantt.ts');
const tf = require('../src/components/internal/tableFilters.ts');

const enHuso = (tz, fn) => { const antes = process.env.TZ; process.env.TZ = tz; try { fn(); } finally { process.env.TZ = antes; } };

test('fechas: «2026-07-06» es el 6 de julio también en UTC−5', () => enHuso('America/Bogota', () => {
  assert.equal(new Date(2026, 0, 1).getTimezoneOffset(), 300, 'el huso de la prueba está activo');
  const d = f.aFecha('2026-07-06');
  assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()], [2026, 6, 6, 12]);
  const i = f.aInstante('2026-07-06');
  assert.deepEqual([i.getDate(), i.getHours()], [6, 0], 'sin hora: medianoche local, no UTC');
  assert.equal(f.ymd(f.aFecha('2026-07-06')), '2026-07-06');
  assert.equal(f.aInstante('2026-07-06T09:30').getHours(), 9, 'con hora y sin zona, local como siempre');
  assert.equal(f.aInstante('2026-07-06T09:30:00Z').getUTCHours(), 9, 'con zona, se respeta');
  // Un Gantt con `start: '2026-07-06'` empieza el 6.
  const moved = g.applyDrag(f.aFecha('2026-07-06'), f.aFecha('2026-07-10'), 'mover', 1);
  assert.deepEqual([moved.start.getDate(), moved.end.getDate()], [7, 11]);
}));

test('fechas: arrastrar un evento al otro lado del cambio de hora conserva la hora de reloj', () => enHuso('Europe/Madrid', () => {
  // El 29 de marzo de 2026 a las 2:00 pasa a ser las 3:00.
  const viernes = new Date(2026, 2, 27, 10, 0);
  const lunes = f.sumarDias(viernes, 3);
  assert.deepEqual([lunes.getDate(), lunes.getHours(), lunes.getMinutes()], [30, 10, 0]);
  const vuelta = f.sumarDias(lunes, -3);
  assert.equal(vuelta.getTime(), viernes.getTime());
  // Y en octubre (25-oct-2026 a las 3:00 vuelven a ser las 2:00).
  const otono = f.sumarDias(new Date(2026, 9, 24, 9, 30), 1);
  assert.deepEqual([otono.getDate(), otono.getHours(), otono.getMinutes()], [25, 9, 30]);
  // A mediodía, el Gantt sigue moviendo días enteros.
  const g1 = g.applyDrag(f.aFecha(new Date(2026, 2, 27)), f.aFecha(new Date(2026, 2, 28)), 'mover', 2);
  assert.deepEqual([g1.start.getDate(), g1.start.getHours(), g1.end.getDate()], [29, 12, 30]);
  assert.equal(f.dias(f.aFecha('2026-03-28'), f.aFecha('2026-03-30')), 2);
}));

test('tabla: una fecha se busca por su día local, no por el de UTC', () => enHuso('America/Bogota', () => {
  const tarde = new Date(2026, 6, 31, 21, 0); // en UTC ya es 1 de agosto
  assert.equal(tf.searchableText(tarde), '2026-07-31');
  assert.ok(tf.matchesSearch([tarde], '2026-07-31'));
  assert.ok(tf.matchesFilter(tarde, { type: 'text' }, '07-31'));
  assert.equal(tf.searchableText(new Date(NaN)), '', 'una fecha inválida no rompe la búsqueda');
}));
