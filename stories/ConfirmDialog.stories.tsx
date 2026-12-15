import * as React from 'react';
import type { Story } from '@ladle/react';
import { ConfirmDialog } from '../src/components/ConfirmDialog';
import { Button } from '../src/components/Button';
import { usePopup } from '../src/context/PopupContext';

export const Peligro: Story = () => {
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Eliminar factura
      </Button>
      <ConfirmDialog
        open={open}
        tone="danger"
        title="Eliminar factura"
        message="Esta acción no se puede deshacer. ¿Seguro que quieres eliminar FAC/2026/0042?"
        confirmLabel="Eliminar"
        loading={loading}
        onConfirm={() => {
          setLoading(true);
          setTimeout(() => {
            setLoading(false);
            setOpen(false);
          }, 900);
        }}
        onCancel={() => setOpen(false)}
      />
    </>
  );
};

export const Neutro: Story = () => {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button variant="accent" onClick={() => setOpen(true)}>
        Contabilizar
      </Button>
      <ConfirmDialog
        open={open}
        tone="info"
        title="Contabilizar factura"
        message="La factura pasará a estado contabilizada y se asignará número definitivo."
        onConfirm={() => setOpen(false)}
        onCancel={() => setOpen(false)}
      />
    </>
  );
};

/** `closeAll()` resuelve las preguntas pendientes como descartadas: `await confirm()` devuelve `false`. */
export const CerrarTodos: Story = () => {
  const popup = usePopup();
  const [resultado, setResultado] = React.useState('—');
  const preguntar = async () => {
    setResultado('esperando…');
    setTimeout(() => popup.closeAll(), 1500);
    try {
      const ok = await popup.confirm({ title: 'Sesión a punto de caducar', message: 'Se cerrará sola en un momento.' });
      setResultado(`confirm → ${ok}`);
    } finally {
      setResultado((r) => `${r} · finally`);
    }
  };
  return (
    <div className="flex items-center gap-3">
      <Button onClick={preguntar}>Preguntar y cerrar todo</Button>
      <span data-testid="resultado" className="text-[13px]">{resultado}</span>
    </div>
  );
};
CerrarTodos.storyName = 'Cerrar todos';
