import * as React from 'react';
import { mobileMenuKeyboard } from './internal/mobileMenuKeyboard';
import { adaptivePortal } from './internal/MobileOverlay';
import { resolveMobilePresentation, type MobilePresentation } from './internal/mobilePresentation';
import { useIsMobile } from '../hooks/useMediaQuery';
import { cn } from '../utils';
import { usePopover } from '../hooks/usePopover';
import { MenuItemButton, MenuSeparator, MenuItemShape, type MenuItemCustomization } from './internal/MenuItemButton';
import { useComponentDefaults } from '../context/ComponentDefaults';
import { useMessages } from '../i18n/I18nProvider';

export interface DropdownMenuItem extends MenuItemShape {}

export interface DropdownMenuProps extends MenuItemCustomization<DropdownMenuItem> {
  mobilePresentation?: MobilePresentation;
  items: DropdownMenuItem[];
  /** Trigger: cualquier nodo; se envuelve en un span clicable. */
  children: React.ReactNode;
  align?: 'start' | 'end';
  disabled?: boolean;
  className?: string;
  menuClassName?: string;
  /** Qué ofrece el menú: da nombre a la lista y titula la hoja en móvil. Por defecto, «Acciones». */
  menuTitle?: string;
  /**
   * Nombre accesible del disparador cuando su contenido es solo un icono. Así no hace falta meter un `<button>` dentro
   * (el disparador ya es un botón: uno dentro de otro confunde al lector de pantalla y al teclado).
   */
  'aria-label'?: string;
}

export const DropdownMenu: React.FC<DropdownMenuProps> = (rawProps) => {
  const {
  items,
  children,
  align = 'start',
  disabled = false,
  className,
  menuClassName,
  menuTitle,
  mobilePresentation = 'auto',
  'aria-label': ariaLabel,
  renderItem,
  itemClassName,
} = useComponentDefaults('DropdownMenu', rawProps);
  const common = useMessages('common');
  const mobile = useIsMobile();
  const presentation = resolveMobilePresentation(mobile, mobilePresentation, 'sheet');
  const [isOpen, setIsOpen] = React.useState(false);
  // Elemento enfocado (el resaltado sigue al foco). Foco real y no `aria-activedescendant`: es un `role="menu"` y el
  // lector de pantalla anuncia cada opción al recorrerla.
  const [activeIndex, setActiveIndex] = React.useState(-1);
  const menuId = React.useId();
  // Abierto con el teclado: al estar visible, el foco entra en la primera (o la última) opción.
  const pendingFocus = React.useRef<'first' | 'last' | null>(null);
  // Las refs de `usePopover`, que se leen al cerrar (el cierre se le pasa a él mismo, así que va antes).
  const refs = React.useRef<{ anchor?: React.RefObject<HTMLSpanElement | null>; menu?: React.RefObject<HTMLDivElement | null> }>({});

  // Al cerrar con el foco dentro del menú, vuelve al disparador **antes** de que la opción elegida actúe: si abre un
  // diálogo, este guardará el disparador como sitio al que volver, y no una opción que está a punto de desaparecer.
  const close = React.useCallback(() => {
    setIsOpen(false);
    pendingFocus.current = null;
    const { anchor, menu } = refs.current;
    if (typeof document !== 'undefined' && menu?.current?.contains(document.activeElement)) anchor?.current?.focus({ preventScroll: true });
  }, []);

  const { anchorRef, popoverRef, style, ready, mounted, popoverProps } = usePopover<HTMLSpanElement>({
    open: isOpen && !mobile,
    onClose: close,
    align,
    minWidth: 180,
    scrollStrategy: 'close',
  });
  refs.current = { anchor: anchorRef, menu: popoverRef };

  const focusItem = React.useCallback((which: 'first' | 'last') => {
    const options = Array.from(popoverRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []);
    (which === 'first' ? options[0] : options[options.length - 1])?.focus();
  }, [popoverRef]);

  React.useEffect(() => {
    if (!isOpen || mobile || !ready || !pendingFocus.current) return;
    const which = pendingFocus.current;
    pendingFocus.current = null;
    focusItem(which);
  }, [isOpen, mobile, ready, focusItem]);

  const openWith = (which: 'first' | 'last' | null) => {
    pendingFocus.current = mobile ? null : which;
    setActiveIndex(-1);
    setIsOpen(true);
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (disabled) return;
    if (!isOpen) {
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        openWith(event.key === 'ArrowUp' ? 'last' : 'first');
      }
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      // Abierto con el ratón, el foco se quedó en el disparador: las flechas lo llevan al menú.
      event.preventDefault();
      if (!mobile) focusItem(event.key === 'ArrowUp' ? 'last' : 'first');
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      close();
    }
  };

  // Dentro del menú: flechas, Inicio y Fin mueven el foco entre opciones (Intro y Espacio son los del botón); Tab
  // lo cierra y sigue desde el disparador, como en un menú nativo.
  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Tab' && !mobile) { close(); return; }
    mobileMenuKeyboard(event);
  };
  const handleMenuFocus = (event: React.FocusEvent<HTMLElement>) => {
    const option = (event.target as HTMLElement).closest('[role="menuitem"]');
    const options = Array.from(event.currentTarget.querySelectorAll('[role="menuitem"]'));
    setActiveIndex(option ? options.indexOf(option) : -1);
  };

  const menu =
    (isOpen || mounted) &&
    adaptivePortal(
      <div
        ref={popoverRef}
        id={menuId}
        role="menu"
        aria-label={menuTitle}
        {...(mobile ? undefined : popoverProps)}
        onKeyDown={handleMenuKeyDown}
        onFocus={handleMenuFocus}
        className={cn(
          'z-[var(--k-z-popover,999999)] min-w-[180px] rounded-[var(--k-radius-sm,4px)] border border-[var(--border-default,#e2e8f0)] bg-[var(--bg-card,#ffffff)] p-1 shadow-lg k-appear k-stagger',
          !ready && !mobile && 'invisible',
          menuClassName,
        )}
        style={style}
      >
        {items.map((item, i) => (
          <React.Fragment key={i}>
            {item.separatorBefore && <MenuSeparator />}
            <MenuItemButton
              item={item}
              active={i === activeIndex}
              index={i}
              onSelect={close}
              renderItem={renderItem}
              itemClassName={itemClassName}
            />
          </React.Fragment>
        ))}
      </div>,
      document.body,
      { open: isOpen, onClose: close, title: menuTitle ?? common.actions, presentation, anchorRef },
    );

  return (
    <>
      <span
        ref={anchorRef}
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-haspopup="menu"
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        onClick={() => {
          if (disabled) return;
          if (isOpen) close();
          else openWith(null);
        }}
        onKeyDown={handleKeyDown}
        className={cn('inline-flex', disabled && 'opacity-50 pointer-events-none', className)}
      >
        {children}
      </span>
      {menu}
    </>
  );
};
