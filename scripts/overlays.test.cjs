const test = require('node:test');
const assert = require('node:assert/strict');
const { render } = require('./test-support.cjs');

const { isBackdropClick, movedBeyondTap, TAP_SLOP } = require('../src/internal/backdrop.ts');
const { topOf, nextOverlayOrder } = require('../src/internal/escapeStack.ts');
const { pickActiveTrap, restoreChain, firstConnected } = require('../src/hooks/useFocusTrap.ts');

test('fondo: solo cierra si el puntero bajó y subió en el propio fondo', () => {
  const fondo = {}; const panel = {};
  assert.equal(isBackdropClick(fondo, fondo, fondo), true);
  // Seleccionar texto arrastrando desde el panel hasta fuera: el click llega al fondo, pero empezó dentro.
  assert.equal(isBackdropClick(panel, fondo, fondo), false);
  // Bajó en el fondo y se soltó en el panel: el click va al panel.
  assert.equal(isBackdropClick(fondo, panel, fondo), false);
  // Un click sin pointerdown previo (programático) no cierra.
  assert.equal(isBackdropClick(null, fondo, fondo), false);
  assert.equal(isBackdropClick(null, null, null), false);
});

test('toque o scroll: el dedo que se mueve más que el margen ya no es un toque', () => {
  assert.equal(movedBeyondTap(100, 100, 100, 100), false);
  assert.equal(movedBeyondTap(100, 100, 100 + TAP_SLOP, 100), false);
  assert.equal(movedBeyondTap(100, 100, 100, 100 + TAP_SLOP + 1), true);
  assert.equal(movedBeyondTap(0, 0, 8, 8), true, 'en diagonal cuenta la distancia, no cada eje');
});

test('pila de Escape: manda la de mayor orden de apertura, no la última en apilarse', () => {
  // El hijo se apila antes (sus efectos van primero) pero se renderizó después: va arriba.
  const padre = { id: 'padre', orden: 1 };
  const hijo = { id: 'hijo', orden: 2 };
  assert.equal(topOf([hijo, padre]), hijo);
  assert.equal(topOf([padre, hijo]), hijo);
  // A igualdad, la última apilada.
  const a = { id: 'a', orden: 3 }; const b = { id: 'b', orden: 3 };
  assert.equal(topOf([a, b]), b);
  assert.equal(topOf([]), undefined);
  const n = nextOverlayOrder();
  assert.ok(nextOverlayOrder() > n, 'el orden crece');
});

test('trampas de foco: prioridad primero y, a igualdad, la abierta después', () => {
  const modal = { priority: 0, orden: 1 };
  const panel = { priority: 0, orden: 2 };
  assert.equal(pickActiveTrap([panel, modal]), panel);
  // Un diálogo anidado (más profundo) gana aunque se abriera antes.
  const anidado = { priority: 1, orden: 1 };
  assert.equal(pickActiveTrap([anidado, panel]), anidado);
  assert.equal(pickActiveTrap([]), undefined);
});

test('devolver el foco: si el botón que abrió ya no está, hereda la cadena de su diálogo', () => {
  const opener = { isConnected: true };
  const botonDeA = { isConnected: true };
  const dialogoA = { element: { contains: (n) => n === botonDeA }, restore: [opener] };
  // B se abre desde un botón de A: la cadena acaba en quien abrió A.
  const cadenaB = restoreChain(botonDeA, [dialogoA]);
  assert.deepEqual(cadenaB, [botonDeA, opener]);
  // A se ha ido y su botón con él: B vuelve a quien abrió A.
  botonDeA.isConnected = false;
  assert.equal(firstConnected(cadenaB), opener);
  // Sin nada conectado, no se mueve el foco.
  opener.isConnected = false;
  assert.equal(firstConnected(cadenaB), undefined);
  // Abierto desde la página, la cadena es solo ese elemento.
  const suelto = { isConnected: true };
  assert.deepEqual(restoreChain(suelto, [dialogoA]), [suelto]);
  assert.deepEqual(restoreChain(null, [dialogoA]), []);
});

test('SSR: las superposiciones abiertas no rompen el render en servidor', () => {
  const React = require('react');
  const { Modal } = require('../src/components/Modal.tsx');
  const { Drawer } = require('../src/components/Drawer.tsx');
  const { BottomSheet } = require('../src/components/BottomSheet.tsx');
  const { CommandPalette } = require('../src/components/CommandPalette.tsx');
  const { Tooltip } = require('../src/components/Tooltip.tsx');
  const { DropdownMenu } = require('../src/components/DropdownMenu.tsx');
  const noop = () => {};
  // El diálogo se portalea al hidratar: en el servidor solo queda el ancla oculta.
  assert.match(render(Modal, { isOpen: true, onClose: noop, title: 'Hola' }, 'cuerpo'), /<span hidden/);
  assert.equal(render(Drawer, { open: true, onClose: noop, title: 'Panel' }, 'cuerpo'), '');
  assert.match(render(BottomSheet, { open: true, onClose: noop, title: 'Hoja' }, 'cuerpo'), /<span hidden/);
  assert.equal(render(CommandPalette, { open: true, onClose: noop, sections: [] }), '');
  assert.match(render(Tooltip, { content: 'Ayuda' }, React.createElement('button', null, 'X')), /<button>X<\/button>/);
  assert.match(render(DropdownMenu, { items: [{ label: 'Uno' }] }, 'Menú'), /aria-haspopup="menu"/);
});
