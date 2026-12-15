/** Matemática del tablero, sin React. Probada en `scripts/schedule.test.cjs`. */
import { formatMessage } from '../../i18n/format';
import { esMessages, type Messages } from '../../i18n/messages';

/**
 * Posición `pos` entre las tarjetas de un carril → índice en la columna entera. `lanes` es el carril de cada tarjeta
 * de la columna, en orden. Más allá de la última del carril se inserta justo después de ella (o al final si el carril
 * está vacío), para que la tarjeta no salte a otro carril al hacer `splice`.
 */
export function laneToColumnIndex(lanes: readonly string[], lane: string, pos: number): number {
  const own: number[] = [];
  lanes.forEach((l, i) => { if (l === lane) own.push(i); });
  if (pos < own.length) return own[Math.max(0, pos)];
  return own.length ? own[own.length - 1] + 1 : lanes.length;
}

/**
 * «Subir» o «Bajar» una tarjeta un puesto dentro de su carril. `laneIndices` son los índices en la columna de las
 * tarjetas del carril, en orden; `pos`, la posición de la tarjeta entre ellas. Devuelve el índice final en la columna
 * (el que espera `onCardMove`, ya sin la tarjeta) o `null` si ya está en el extremo. Sin carriles, `laneIndices` es la
 * columna entera y el resultado es `índice ± 1`.
 */
export function laneStepIndex(laneIndices: readonly number[], pos: number, delta: -1 | 1): number | null {
  const neighbour = laneIndices[pos + delta];
  if (neighbour === undefined || pos < 0 || pos >= laneIndices.length) return null;
  // Subiendo, ocupa el sitio de la vecina; bajando, al quitarla de su sitio la vecina corre uno arriba y la tarjeta
  // queda justo detrás de ella en su índice original.
  return neighbour;
}

/**
 * Índice final al soltar. El destino se calcula sobre la lista tal y como se ve, que en la misma columna todavía
 * incluye la tarjeta arrastrada: al moverla hacia abajo hay que restar uno. `null` si queda donde estaba.
 */
export function finalIndex(fromColumn: string, fromIndex: number, toColumn: string, toIndex: number): number | null {
  const same = fromColumn === toColumn;
  const index = same && toIndex > fromIndex ? toIndex - 1 : toIndex;
  return same && index === fromIndex ? null : index;
}

export type DueState = 'overdue' | 'today' | 'soon' | 'later';

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Urgencia de una fecha de vencimiento: vencida, hoy, en los próximos `soonDays` días o más adelante. */
export function dueState(due: Date, today: Date, soonDays = 2): DueState {
  const days = Math.round((dayStart(due) - dayStart(today)) / 86400000);
  if (days < 0) return 'overdue';
  if (days === 0) return 'today';
  return days <= soonDays ? 'soon' : 'later';
}

/** «Hoy», «Mañana», «Ayer» o «12 ago», con las palabras de `dates` (las del idioma activo; por defecto, español). */
export function dueLabel(due: Date, today: Date, dates: Messages['dates'] = esMessages.dates): string {
  const days = Math.round((dayStart(due) - dayStart(today)) / 86400000);
  if (days === 0) return dates.today;
  if (days === 1) return dates.tomorrow;
  if (days === -1) return dates.yesterday;
  return formatMessage(dates.dayMonthShort, { day: due.getDate(), month: dates.monthsShort[due.getMonth()] });
}

/**
 * Siguiente destino con teclado. `pos` es la posición final (ya sin la tarjeta) dentro de la celda; en la celda de
 * origen hay una tarjeta menos donde elegir. Devuelve el índice «tal y como se ve» que usa el arrastre con puntero.
 */
export function keyboardTarget(pos: number, cellLength: number, sameCell: boolean, fromIndex: number): number {
  const max = sameCell ? cellLength - 1 : cellLength;
  const clamped = Math.max(0, Math.min(max, pos));
  return sameCell && clamped >= fromIndex ? clamped + 1 : clamped;
}
