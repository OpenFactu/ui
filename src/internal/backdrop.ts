import * as React from 'react';

/**
 * ¿Es un clic en el fondo? Solo si el puntero **bajó y se soltó** sobre el propio fondo. Si bajó dentro del panel
 * (seleccionando texto) y se soltó fuera, el navegador dispara el `click` en el ancestro común, que es el fondo: no
 * debe cerrar.
 */
export function isBackdropClick(downTarget: unknown, clickTarget: unknown, backdrop: unknown): boolean {
  return backdrop != null && downTarget === backdrop && clickTarget === backdrop;
}

/** Distancia (px) que un dedo puede moverse y seguir siendo un toque y no el principio de un scroll. */
export const TAP_SLOP = 10;
/** ¿Se movió el dedo lo bastante para que no cuente como toque? */
export function movedBeyondTap(x0: number, y0: number, x1: number, y1: number, slop = TAP_SLOP): boolean {
  return Math.hypot(x1 - x0, y1 - y0) > slop;
}

export interface BackdropDismissProps {
  onPointerDown: (event: React.PointerEvent<HTMLElement>) => void;
  onClick: (event: React.MouseEvent<HTMLElement>) => void;
}

/**
 * Props para el fondo de un diálogo: cierra al pulsar en él, pero no cuando se arrastra una selección desde el panel
 * hasta fuera. Se apuntan en el elemento del fondo (el que recibe el clic).
 */
export function useBackdropDismiss(onDismiss: () => void, enabled = true): BackdropDismissProps {
  const down = React.useRef<EventTarget | null>(null);
  const latest = React.useRef(onDismiss);
  latest.current = onDismiss;
  return React.useMemo<BackdropDismissProps>(() => ({
    onPointerDown: (event) => { down.current = event.target; },
    onClick: (event) => {
      const ok = isBackdropClick(down.current, event.target, event.currentTarget);
      down.current = null;
      if (ok && enabled) latest.current();
    },
  }), [enabled]);
}
