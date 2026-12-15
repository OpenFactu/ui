/**
 * Utilidades de fecha compartidas por `Gantt` y `Calendar`.
 *
 * Interno: no se exporta del paquete. La librería no quiere ser una librería de
 * fechas, solo necesita lo justo para colocar barras y bloques sin arrastrar
 * una dependencia entera.
 *
 * Todo se normaliza a **mediodía** en lugar de a medianoche: al sumar días
 * cruzando un cambio de hora, medianoche puede caer en el día anterior o
 * saltarse uno, y las barras se desplazan una columna sin motivo aparente.
 */

import { esMessages } from '../i18n/messages';

export const DIA_MS = 86400000;
export const HORA_MS = 3600000;

/**
 * Texto ISO a `Date`. Una fecha sola (`2026-07-06`) es ese día en el huso local: `new Date('2026-07-06')` la lee como
 * medianoche UTC, y en América (UTC−5) eso ya es el día 5. Con hora (`2026-07-06T09:30`, con o sin zona) se deja a
 * `Date`, que sin zona ya la lee como local.
 */
export function deTextoIso(v: string): Date {
  const solo = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim());
  return solo ? new Date(Number(solo[1]), Number(solo[2]) - 1, Number(solo[3])) : new Date(v);
}

/** Normaliza a mediodía del mismo día, acepte `Date` o texto ISO. */
export function aFecha(v: Date | string): Date {
  const d = v instanceof Date ? new Date(v.getTime()) : deTextoIso(v);
  d.setHours(12, 0, 0, 0);
  return d;
}

/** Como {@link aFecha} pero conservando la hora: para calendarios con horas. */
export function aInstante(v: Date | string): Date {
  return v instanceof Date ? new Date(v.getTime()) : deTextoIso(v);
}

/**
 * Suma días de calendario conservando la hora de reloj: un evento de las 10:00 arrastrado al otro lado de un cambio
 * de hora sigue a las 10:00. Sumar `n × 24 h` al instante lo dejaba a las 9:00 o a las 11:00.
 */
export function sumarDias(d: Date, n: number): Date {
  const x = new Date(d.getTime());
  x.setDate(x.getDate() + n);
  return x;
}

export function sumarMinutos(d: Date, n: number): Date {
  return new Date(d.getTime() + n * 60000);
}

/** Días enteros entre dos fechas ya normalizadas a mediodía. */
export function dias(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / DIA_MS);
}

/** Meses abreviados en español (los componentes leen los del idioma activo: `dates.monthsShort`). */
export const MESES: string[] = [...esMessages.dates.monthsShort];

/** Meses en español (los componentes leen los del idioma activo: `dates.months`). */
export const MESES_LARGOS: string[] = [...esMessages.dates.months];

/** Empieza en domingo porque `Date.getDay()` devuelve 0 para domingo. */
export const DIAS_SEMANA: string[] = [...esMessages.dates.weekdaysShort];

export function esFinde(d: Date): boolean {
  return d.getDay() === 0 || d.getDay() === 6;
}

/** Lunes de la semana de `d`, a mediodía. La semana empieza en lunes. */
export function inicioDeSemana(d: Date): Date {
  const x = aFecha(d);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

/** Día 1 del mes de `d`, a mediodía. */
export function inicioDeMes(d: Date): Date {
  const x = aFecha(d);
  x.setDate(1);
  return x;
}

export function mismoDia(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Hora del día en decimal: 09:30 → 9.5. Es lo que posiciona los bloques. */
export function horaDecimal(d: Date): number {
  return d.getHours() + d.getMinutes() / 60;
}

/** `2026-07-22` a partir de año, mes (1–12) y día. Sin pasar por `Date`, que desplazaría el día según el huso. */
export function isoDate(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** `2026-07-22`, para usar como clave o para devolver al servidor. */
export function ymd(d: Date): string {
  return isoDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/** «enero» → «Enero». */
export const capitalizar = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

/** `09:30`. */
export function hhmm(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Coloca la parte de hora de `hora` sobre el día de `dia`. Al arrastrar un
 * bloque de un día a otro se conserva la hora, que es lo que se espera.
 */
export function conHoraDe(dia: Date, hora: Date): Date {
  const x = new Date(dia.getTime());
  x.setHours(hora.getHours(), hora.getMinutes(), 0, 0);
  return x;
}
