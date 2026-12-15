import { useComponentDefaults } from '../context/ComponentDefaults';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../utils';
import { usePopover, PopoverPlacement } from '../hooks/usePopover';

export interface TooltipProps {
  content: React.ReactNode;
  side?: PopoverPlacement;
  /** Retardo de apertura en ms. Default 300. */
  delay?: number;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
  /** Clases de la burbuja, que ganan a las de serie. */
  contentClassName?: string;
}

export const Tooltip: React.FC<TooltipProps> = (rawProps) => {
  const {
  content,
  side = 'top',
  delay = 300,
  disabled = false,
  children,
  className,
  contentClassName,
} = useComponentDefaults('Tooltip', rawProps);
  const [isOpen, setIsOpen] = React.useState(false);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const { anchorRef, popoverRef, style, ready, mounted, popoverProps } = usePopover<HTMLSpanElement>({
    open: isOpen,
    onClose: () => setIsOpen(false),
    preferredPlacement: side,
    offset: 6,
    estimatedMaxHeight: 40,
    scrollStrategy: 'close',
  });

  React.useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const clearTimer = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  };
  // Ratón y foco llaman los dos a `show`: sin limpiar antes, el primer temporizador quedaría huérfano y reabriría la
  // burbuja después de `hide`.
  const show = () => {
    if (disabled) return;
    clearTimer();
    timerRef.current = setTimeout(() => { timerRef.current = null; setIsOpen(true); }, delay);
  };
  const hide = () => {
    clearTimer();
    setIsOpen(false);
  };
  const tooltipId = React.useId();
  const visible = (isOpen || mounted) && !disabled;
  // La descripción va en el elemento que recibe el foco (el hijo), que es lo que anuncia el lector de pantalla; si no
  // es un único elemento, en el envoltorio. Solo mientras la burbuja está montada: apuntar a un id ausente es un error.
  const describedBy = visible ? tooltipId : undefined;
  const single = React.isValidElement<{ 'aria-describedby'?: string }>(children) && children.type !== React.Fragment ? children : null;
  const trigger = single && describedBy
    ? React.cloneElement(single, { 'aria-describedby': [single.props['aria-describedby'], describedBy].filter(Boolean).join(' ') })
    : children;

  return (
    <>
      <span
        ref={anchorRef}
        className={cn('inline-flex', className)}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        aria-describedby={single ? undefined : describedBy}
      >
        {trigger}
      </span>
      {visible &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            id={tooltipId}
            role="tooltip"
            {...popoverProps}
            className={cn(
              'z-[var(--k-z-popover,999999)] max-w-[280px] rounded-[var(--k-radius-sm,4px)] bg-[var(--fg-default)] px-2 py-1 text-[length:calc(11px*var(--k-text-scale,1))] font-medium text-[var(--bg-card)] shadow-lg pointer-events-none k-appear duration-150',
              !ready && 'invisible',
              contentClassName,
            )}
            style={style}
          >
            {content}
          </div>,
          document.body,
        )}
    </>
  );
};
