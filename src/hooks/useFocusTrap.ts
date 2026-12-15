import * as React from 'react';
import { useOverlayOrder } from '../internal/escapeStack';

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export interface FocusTrapEntry {
  element: HTMLElement;
  priority: number;
  /** Orden de apertura (ver `useOverlayOrder`): a igual prioridad manda la que se abrió después. */
  orden: number;
  /** A dónde vuelve el foco al cerrar, en orden de preferencia (el primero que siga en el documento). */
  restore: (HTMLElement | null)[];
}

const traps: FocusTrapEntry[] = [];

/** La trampa que manda: mayor prioridad y, a igualdad, la abierta después (o la última apilada). */
export function pickActiveTrap<T extends { priority: number; orden: number }>(list: readonly T[]): T | undefined {
  let top: T | undefined;
  for (const trap of list) {
    if (!top || trap.priority > top.priority || (trap.priority === top.priority && trap.orden >= top.orden)) top = trap;
  }
  return top;
}

/**
 * Cadena de elementos a los que devolver el foco. Si el foco venía de otra superposición (un diálogo que se cierra y
 * abre otro desde su botón), ese botón desaparece con ella: entonces se hereda su propia cadena, que acaba en quien
 * abrió la primera.
 */
export function restoreChain(previous: HTMLElement | null, open: readonly { element: { contains(node: unknown): boolean }; restore: (HTMLElement | null)[] }[]): (HTMLElement | null)[] {
  if (!previous) return [];
  const owner = [...open].reverse().find((trap) => trap.element.contains(previous));
  return owner ? [previous, ...owner.restore] : [previous];
}

/** El primer destino que sigue en el documento. */
export function firstConnected<T extends { isConnected: boolean }>(chain: readonly (T | null)[]): T | undefined {
  return chain.find((el): el is T => !!el && el.isConnected);
}

const activeTrap = () => pickActiveTrap(traps);

export interface UseFocusTrapOptions {
  enabled: boolean;
  /** Elemento que recibe el foco al abrir. Por defecto, el primero enfocable. */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  /** Devolver el foco al elemento que lo tenía antes. Default true. */
  restoreFocus?: boolean;
  /** Profundidad de superposición: solo la trampa superior captura Tab. A igualdad, manda la abierta después. */
  priority?: number;
  /**
   * Selector de la zona preferente para el foco inicial. Sirve para que el
   * foco caiga en el primer campo del formulario y no en el botón de cerrar,
   * que en el DOM va antes por estar en la cabecera.
   */
  preferredRegionSelector?: string;
}

/**
 * Retiene el foco dentro de un contenedor mientras está abierto: al llegar al
 * último elemento, Tab vuelve al primero (y Shift+Tab al revés). Al cerrar
 * devuelve el foco a donde estaba, de modo que quien abrió el diálogo con el
 * teclado no acaba al principio de la página.
 */
export function useFocusTrap(
  containerRef: React.RefObject<HTMLElement | null>,
  {
    enabled,
    initialFocusRef,
    restoreFocus = true,
    priority = 0,
    preferredRegionSelector,
  }: UseFocusTrapOptions,
): void {
  const orden = useOverlayOrder(enabled);
  React.useEffect(() => {
    if (!enabled || typeof document === 'undefined') return;
    const container = containerRef.current;
    if (!container) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const trap: FocusTrapEntry = { element: container, priority, orden, restore: restoreChain(previouslyFocused, traps) };
    traps.push(trap);

    const focusables = () =>
      Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );

    // Un frame de margen: el contenido puede montarse después del contenedor.
    const raf = requestAnimationFrame(() => {
      if (activeTrap() !== trap) return;
      const region = preferredRegionSelector
        ? container.querySelector<HTMLElement>(preferredRegionSelector)
        : null;
      const preferred = region
        ? Array.from(region.querySelectorAll<HTMLElement>(FOCUSABLE))[0]
        : undefined;
      const target = initialFocusRef?.current ?? preferred ?? focusables()[0] ?? container;
      target.focus({ preventScroll: true });
    });

    const onKeyDown = (event: KeyboardEvent) => {
      if (activeTrap() !== trap) return;
      if (event.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !container.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      const wasActive = activeTrap() === trap;
      const index = traps.indexOf(trap); if (index !== -1) traps.splice(index, 1);
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKeyDown);
      if (!wasActive || !restoreFocus) return;
      // Si al cerrar alguien ya llevó el foco a otra parte (un comando que enfoca un campo), no se le quita.
      const current = document.activeElement;
      if (current && current !== document.body && !container.contains(current)) return;
      // Si quien abrió ya no está (se fue con el diálogo que lo contenía), se prueba con el siguiente de la cadena.
      firstConnected(trap.restore)?.focus({ preventScroll: true });
    };
  }, [enabled, containerRef, initialFocusRef, restoreFocus, priority, orden]);
}
