import * as React from 'react';

/**
 * Pila de superposiciones abiertas. Escape solo debe cerrar la de arriba: si
 * cada una escuchara en `document` por su cuenta, una sola pulsación las
 * cerraría todas — incluida la de debajo, que nadie quería cerrar.
 *
 * Es una pila **compartida** por todas las superposiciones de la librería
 * (diálogos, paleta de comandos, paneles). Tener una por componente vuelve a
 * traer el mismo problema en cuanto se anidan dos distintos.
 */
interface Capa { id: string; orden: number }
const pila: Capa[] = [];

/**
 * Orden de apertura. Se toma **al renderizar** el paso a activo, no en el efecto: React ejecuta los efectos de los
 * hijos antes que los del padre, así que un diálogo y un menú suyo que se abren en el mismo commit se apilarían al
 * revés (el de fuera encima) y Escape cerraría el de fuera. Al renderizar, el padre siempre va antes que el hijo.
 */
let secuencia = 0;
export function nextOverlayOrder(): number {
  secuencia += 1;
  return secuencia;
}

/**
 * Número de orden que cambia solo cuando `activo` pasa de falso a verdadero, tomado durante el render (ver
 * {@link nextOverlayOrder}). Lo comparten la pila de Escape y las trampas de foco.
 */
export function useOverlayOrder(activo: boolean): number {
  const orden = React.useRef(0);
  const estaba = React.useRef(false);
  if (activo && !estaba.current) orden.current = nextOverlayOrder();
  estaba.current = activo;
  return orden.current;
}

/** La capa de arriba: la de mayor orden de apertura (a igualdad, la última en apilarse). */
export function topOf<T extends { orden: number }>(capas: readonly T[]): T | undefined {
  let top: T | undefined;
  for (const capa of capas) if (!top || capa.orden >= top.orden) top = capa;
  return top;
}

/**
 * Cierra con Escape mientras `activo`, pero solo si es la superposición de
 * arriba. El identificador debe ser estable durante la vida del componente
 * (`React.useId()` sirve).
 */
export function useEscapeStack(id: string, activo: boolean, alCerrar: () => void): void {
  // El callback va en una ref: si estuviera en las dependencias, una función nueva en cada render volvería a apilar la
  // capa y la pondría encima de otras que se abrieron después.
  const cerrar = React.useRef(alCerrar);
  cerrar.current = alCerrar;
  const orden = useOverlayOrder(activo);
  React.useEffect(() => {
    if (!activo) return;
    const capa: Capa = { id, orden };
    pila.push(capa);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (topOf(pila) !== capa) return;
      e.stopPropagation();
      cerrar.current();
    };
    // En `document`, no en un elemento concreto: si se escucha solo en el campo
    // de texto, en cuanto se pulsa cualquier botón de dentro el foco se va y
    // Escape deja de funcionar.
    document.addEventListener('keydown', onKey);
    return () => {
      const i = pila.indexOf(capa);
      if (i !== -1) pila.splice(i, 1);
      document.removeEventListener('keydown', onKey);
    };
  }, [id, activo, orden]);
}
