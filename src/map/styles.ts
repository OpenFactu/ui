import * as React from 'react';
import { esMessages } from '../i18n/messages';

/** Un estilo de mapa: de dónde salen las teselas y cómo se tiñen. */
export interface MapStyleDefinition {
  id: string;
  /** Nombre para el selector. */
  label: string;
  /** Plantilla de teselas con `{z}`, `{x}`, `{y}` y opcionalmente `{s}`. */
  tileUrl: string;
  subdomains?: string;
  /** Atribución que exige el proveedor. */
  attribution?: string;
  /** Filtro CSS aplicado a las teselas (para derivar estilos monocromos de uno en color, sin pedir más teselas). */
  filter?: string;
  /** Filtro que sustituye al anterior cuando el tema está en modo oscuro. */
  darkFilter?: string;
  /** El mapa resultante es oscuro: el marco y los controles toman su tono. */
  tone?: 'light' | 'dark';
  maxZoom?: number;
}

const OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION = '© OpenStreetMap';

const DARK_FROM_LIGHT = 'invert(1) hue-rotate(180deg) brightness(0.92) contrast(0.9) saturate(0.8)';

/**
 * Estilos incluidos. Todos salen de las teselas de OpenStreetMap con un filtro distinto: no piden clave ni otro
 * proveedor. Para estilos de un proveedor (Mapbox, MapTiler, CARTO con clave…), regístralos con `registerMapStyle`.
 */
const STYLE_NAMES = esMessages.map.styles;
const BUILT_IN: MapStyleDefinition[] = [
  { id: 'standard', label: STYLE_NAMES.standard, tileUrl: OSM, attribution: OSM_ATTRIBUTION, darkFilter: DARK_FROM_LIGHT, tone: 'light' },
  { id: 'light', label: STYLE_NAMES.light, tileUrl: OSM, attribution: OSM_ATTRIBUTION, filter: 'saturate(0.3) brightness(1.1) contrast(0.88)', tone: 'light' },
  { id: 'dark', label: STYLE_NAMES.dark, tileUrl: OSM, attribution: OSM_ATTRIBUTION, filter: DARK_FROM_LIGHT, tone: 'dark' },
  { id: 'mono', label: STYLE_NAMES.mono, tileUrl: OSM, attribution: OSM_ATTRIBUTION, filter: 'grayscale(1) contrast(1.08) brightness(1.06)', tone: 'light' },
  { id: 'mono-dark', label: STYLE_NAMES['mono-dark'], tileUrl: OSM, attribution: OSM_ATTRIBUTION, filter: 'grayscale(1) invert(1) contrast(1.15) brightness(0.78)', tone: 'dark' },
];

/**
 * Por id, una pila: el último registrado manda y, al quitarlo, vuelve el anterior. Los incluidos están siempre en el
 * fondo de la suya, así que sustituir `standard` no lo pierde: al dar de baja el sustituto, vuelve el de serie.
 */
const registry = new Map<string, MapStyleDefinition[]>(BUILT_IN.map((style) => [style.id, [style]]));
const builtIns = new Set<MapStyleDefinition>(BUILT_IN);
const listeners = new Set<() => void>();
const top = (stack: MapStyleDefinition[]) => stack[stack.length - 1];
let snapshot: readonly MapStyleDefinition[] = [...registry.values()].map(top);
const emit = () => { snapshot = [...registry.values()].map(top); listeners.forEach((listener) => listener()); };

/**
 * Añade (o sustituye) un estilo de mapa: tu propio proveedor de teselas, un estilo corporativo, un mapa de calor ya
 * renderizado… Queda disponible en el selector de estilos y como `mapStyle="mi-id"`. Devuelve la función que lo quita:
 * quita solo este registro y, si tapaba a otro con el mismo id (también a uno incluido), ese vuelve.
 *
 * ```ts
 * registerMapStyle({ id: 'empresa', label: 'Empresa', tileUrl: 'https://tiles.miempresa.com/{z}/{x}/{y}.png', attribution: '© Mi empresa' });
 * ```
 */
export function registerMapStyle(style: MapStyleDefinition): () => void {
  if (!style.id || !/\{z\}/.test(style.tileUrl) || !/\{x\}/.test(style.tileUrl) || !/\{y\}/.test(style.tileUrl)) {
    throw new Error(`El estilo de mapa «${style.id}» necesita un tileUrl con {z}, {x} e {y}.`);
  }
  // Una copia: el mismo objeto registrado dos veces tiene que darse de baja dos veces.
  const entry = { ...style };
  registry.set(style.id, [...(registry.get(style.id) ?? []), entry]);
  emit();
  return () => {
    const stack = registry.get(style.id);
    if (!stack?.includes(entry)) return;
    const kept = stack.filter((item) => item !== entry);
    if (kept.length) registry.set(style.id, kept); else registry.delete(style.id);
    emit();
  };
}

/** Quita todo lo registrado con ese id; si era uno incluido, vuelve el de serie (los incluidos no se pueden quitar). */
export function unregisterMapStyle(id: string): void {
  const stack = registry.get(id);
  if (!stack) return;
  const kept = stack.filter((item) => builtIns.has(item));
  if (kept.length === stack.length) return;
  if (kept.length) registry.set(id, kept); else registry.delete(id);
  emit();
}

export const getMapStyles = (): readonly MapStyleDefinition[] => snapshot;
export const getMapStyle = (id: string): MapStyleDefinition => {
  const stack = registry.get(id) ?? registry.get('standard')!;
  return top(stack);
};

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** Estilos registrados, reactivo: el selector se actualiza si un plugin añade uno. */
export function useMapStyles(): readonly MapStyleDefinition[] {
  return React.useSyncExternalStore(subscribe, getMapStyles, getMapStyles);
}

/** `true` si el documento está en modo oscuro (`.dark` en `<html>`), reactivo. */
export function useDarkMode(): boolean {
  const [dark, setDark] = React.useState(false);
  React.useEffect(() => {
    const read = () => setDark(document.documentElement.classList.contains('dark') || !!document.querySelector('[data-theme-mode="dark"]'));
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme-mode'] });
    return () => observer.disconnect();
  }, []);
  return dark;
}
