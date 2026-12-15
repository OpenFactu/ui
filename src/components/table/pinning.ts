/**
 * Columnas fijadas de la tabla, sin React: en qué orden van y dónde se pega cada una. Probado en
 * `scripts/schedule.test.cjs`.
 *
 * Las claves son las mismas que las de `columnVisibility` (`col.id ?? col.header`). Fijar una columna la lleva al
 * principio (en el orden en que se fijó) y la deja pegada al borde de inicio al desplazarse en horizontal.
 */

export type ColumnPin = 'left' | 'right' | undefined;

/**
 * Orden en que se pintan las columnas visibles: primero las fijadas al inicio (en el orden de `pinned`), luego el
 * resto en su orden, y al final las que se declaran con `pin: 'right'` y no se han fijado al inicio. Devuelve también
 * cuántas van pegadas a cada lado.
 */
export function arrangeColumns<C>(
  visible: readonly C[],
  keyOf: (col: C) => string,
  pinned: readonly string[],
  pinOf: (col: C) => ColumnPin = () => undefined,
): { columns: C[]; start: number; end: number } {
  const byKey = new Map(visible.map((col) => [keyOf(col), col] as const));
  const startKeys = [...new Set(pinned)].filter((key) => byKey.has(key));
  const atStart = new Set(startKeys);
  const rest = visible.filter((col) => !atStart.has(keyOf(col)));
  const end = rest.filter((col) => pinOf(col) === 'right');
  const middle = rest.filter((col) => pinOf(col) !== 'right');
  return { columns: [...startKeys.map((key) => byKey.get(key)!), ...middle, ...end], start: startKeys.length, end: end.length };
}

/** Fija o suelta una columna. Al fijarla va detrás de las que ya lo estaban. */
export function togglePinned(pinned: readonly string[], key: string): string[] {
  return pinned.includes(key) ? pinned.filter((k) => k !== key) : [...pinned, key];
}

/**
 * Columnas fijadas de partida: la primera visible con `stickyFirstColumn` y las que declaran `pin: 'left'`, sin
 * repetir.
 */
export function declaredPins<C>(visible: readonly C[], keyOf: (col: C) => string, stickyFirstColumn: boolean, pinOf: (col: C) => ColumnPin): string[] {
  const keys: string[] = [];
  if (stickyFirstColumn && visible[0] && pinOf(visible[0]) !== 'right') keys.push(keyOf(visible[0]));
  for (const col of visible) if (pinOf(col) === 'left' && !keys.includes(keyOf(col))) keys.push(keyOf(col));
  return keys;
}

/** Distancia al borde de inicio de las `count` primeras celdas: la suma de los anchos de las anteriores. */
export function stickyStarts(widths: readonly number[], count: number): number[] {
  const out: number[] = [];
  let acc = 0;
  for (let i = 0; i < count && i < widths.length; i += 1) { out.push(acc); acc += widths[i]; }
  return out;
}

/** Distancia al borde final de las `count` últimas celdas, por índice de celda. */
export function stickyEnds(widths: readonly number[], count: number): Record<number, number> {
  const out: Record<number, number> = {};
  let acc = 0;
  for (let i = widths.length - 1; i >= widths.length - count && i >= 0; i -= 1) { out[i] = acc; acc += widths[i]; }
  return out;
}
