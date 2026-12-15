import { resolveItemClass, type ItemClassName, type ItemRenderState } from './internal/optionStyle';
import { useComponentDefaults } from '../context/ComponentDefaults';
import { Spinner } from './Spinner';
import { useRecentSearches } from '../internal/storage';
import { matchesAllWords } from '../internal/text';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { UiIcon } from '../icons';
import { cn } from '../utils';
import { useEscapeStack } from '../internal/escapeStack';
import { useScrollLock } from '../hooks/useScrollLock';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useBackdropDismiss } from '../internal/backdrop';
import { OverlayDepthContext } from './internal/overlayDepth';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useI18n } from '../i18n/I18nProvider';

export interface CommandItem {
  id: string;
  label: string;
  /** Segunda línea: ruta, descripción o contexto. */
  description?: string;
  icon?: React.ReactNode;
  /**
   * Dato corto alineado a la derecha: el código de un artículo, un importe, una
   * fecha. No confundir con `description`, que va como segunda línea.
   */
  meta?: React.ReactNode;
  /** Atajo que se muestra a la derecha (`['Ctrl', 'S']`). */
  shortcut?: string[];
  /** Texto extra por el que también debe encontrarse (sinónimos, código). */
  keywords?: string;
  onSelect: () => void;
  disabled?: boolean;
}

export interface CommandSection {
  key: string;
  label?: string;
  icon?: React.ReactNode;
  items: CommandItem[];
  /**
   * Acción del encabezado del grupo: el «ver todos» que lleva al listado
   * completo cuando los resultados son solo una muestra.
   */
  action?: { label: string; onSelect: () => void };
}

export interface CommandPaletteProps {
  /** Pinta el contenido de cada resultado. El rol, las flechas y el activar siguen siendo de la paleta. */
  renderItem?: (item: CommandItem, state: ItemRenderState) => React.ReactNode;
  /** Clases de la fila, que ganan a las de serie. También como función. */
  itemClassName?: ItemClassName<CommandItem>;
  open: boolean;
  onClose: () => void;
  /** Resultados ya agrupados. Con `onSearch` los calcula el consumidor. */
  sections: CommandSection[];
  /** Modo servidor: se llama con el término y NO se filtra en cliente. */
  onSearch?: (term: string) => void;
  debounceMs?: number;
  loading?: boolean;
  placeholder?: string;
  emptyMessage?: string;
  /**
   * Guarda las últimas búsquedas con esta clave y, con la caja vacía, las
   * ofrece en lugar del mensaje de vacío. `false` lo desactiva.
   */
  recentKey?: string | false;
  maxRecent?: number;
  /** Texto de ayuda del pie. `false` lo oculta. */
  footerHint?: React.ReactNode | false;
  className?: string;
}

/** Aplana las secciones para que el teclado recorra una sola lista. */
function flatten(sections: CommandSection[]): CommandItem[] {
  return sections.flatMap((s) => s.items.filter((i) => !i.disabled));
}

function matches(item: CommandItem, term: string): boolean {
  if (!term) return true;
  // Todas las palabras deben aparecer, en cualquier orden y sin mirar acentos: «fac acme» encuentra «Factura de Acme».
  return matchesAllWords(`${item.label} ${item.description ?? ''} ${item.keywords ?? ''}`, term);
}

/**
 * Paleta de comandos: buscar y ejecutar sin soltar el teclado.
 *
 * Se abre desde fuera (`open`), de modo que el atajo lo decide la aplicación;
 * {@link useCommandPalette} trae uno ya montado si no quieres pensarlo.
 */
export const CommandPalette: React.FC<CommandPaletteProps> = (rawProps) => {
  const {
  open,
  onClose,
  sections,
  onSearch,
  debounceMs = 200,
  loading = false,
  placeholder: placeholderProp,
  emptyMessage: emptyMessageProp,
  recentKey = false,
  maxRecent = 5,
  footerHint,
  className,
  renderItem,
  itemClassName,
} = useComponentDefaults('CommandPalette', rawProps);
  const { messages: m } = useI18n();
  const cp = m.commandPalette;
  const placeholder = placeholderProp ?? cp.placeholder;
  const emptyMessage = emptyMessageProp ?? m.common.noResults;
  const [term, setTerm] = React.useState('');
  const [activeIndex, setActiveIndex] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const listRef = React.useRef<HTMLDivElement>(null);
  const dialogRef = React.useRef<HTMLDivElement>(null);
  const depth = React.useContext(OverlayDepthContext);
  const debounced = useDebouncedValue(term, debounceMs);

  // Las últimas búsquedas se guardan en el navegador, no en el estado: lo que
  // se busca a menudo se busca también mañana.
  // Se releen al abrir: otra pestaña pudo cambiarlas.
  const { recent: recientes, remember: recordar, clear: olvidar } = useRecentSearches(recentKey, maxRecent, open);

  useScrollLock(open);
  // Es un diálogo modal: Tab no sale de él, el foco entra en la caja y al cerrar vuelve a donde estaba.
  useFocusTrap(dialogRef, { enabled: open, priority: depth, initialFocusRef: inputRef as React.RefObject<HTMLElement | null> });
  const backdrop = useBackdropDismiss(onClose);

  // Escape en `document` y no solo en el campo: al pulsar «ver todos» o una
  // búsqueda reciente el foco se va del input, y hasta ahora Escape dejaba de
  // cerrar la paleta. La pila es la misma que la de los diálogos, así que
  // abierta sobre uno solo se cierra ella.
  const idPaleta = React.useId();
  useEscapeStack(idPaleta, open, onClose);

  React.useEffect(() => {
    if (!onSearch) return;
    onSearch(debounced);
  }, [debounced, onSearch]);

  React.useEffect(() => {
    if (open) {
      setTerm('');
      setActiveIndex(0);
    }
  }, [open]);

  // Con `onSearch` el filtrado es del consumidor.
  const visible = React.useMemo<CommandSection[]>(() => {
    if (onSearch) return sections;
    return sections
      .map((s) => ({ ...s, items: s.items.filter((i) => matches(i, term)) }))
      .filter((s) => s.items.length > 0);
  }, [sections, term, onSearch]);

  const flat = React.useMemo(() => flatten(visible), [visible]);

  React.useEffect(() => setActiveIndex(0), [visible]);

  React.useEffect(() => {
    listRef.current
      ?.querySelector(`[data-cmd-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const run = (item: CommandItem) => {
    recordar(term);
    onClose();
    item.onSelect();
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        setActiveIndex((i) => (flat.length ? (i + 1) % flat.length : 0));
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActiveIndex((i) => (flat.length ? (i - 1 + flat.length) % flat.length : 0));
        break;
      case 'Home':
        event.preventDefault();
        setActiveIndex(0);
        break;
      case 'End':
        event.preventDefault();
        setActiveIndex(Math.max(0, flat.length - 1));
        break;
      case 'Enter': {
        event.preventDefault();
        const item = flat[activeIndex];
        if (item) run(item);
        break;
      }
      case 'Escape':
        // Lo gestiona `useEscapeStack`; aquí solo se evita que el navegador
        // vacíe el campo de búsqueda antes de cerrar.
        event.preventDefault();
        break;
    }
  };

  if (!open || typeof document === 'undefined') return null;

  let index = -1;

  return createPortal(
    <div
      className="k-command-overlay fixed inset-0 z-[var(--k-z-modal,99999)] flex items-start justify-center p-4 pt-[12vh] bg-[color-mix(in_srgb,var(--k-ink-900)_45%,transparent)] backdrop-blur-sm"
      {...backdrop}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={cp.label}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'w-full max-w-xl flex flex-col overflow-hidden rounded-[var(--k-radius-md,8px)] border border-[var(--border-default,#e2e8f0)] bg-[var(--bg-card,#ffffff)] shadow-xl',
          className,
        )}
      >
        <div data-k-focus-surface="" className="flex items-center gap-2.5 px-4 border-b border-[var(--border-default,#e2e8f0)]">
          <UiIcon slot="search" className="h-4 w-4 shrink-0 text-[var(--fg-subtle,#657486)]" />
          <input
            data-k-focus-input=""
            ref={inputRef}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            role="combobox"
            aria-expanded
            aria-controls="command-palette-list"
            aria-activedescendant={`command-item-${activeIndex}`}
            className="flex-1 min-w-0 h-12 bg-transparent text-[length:calc(14px*var(--k-text-scale,1))] outline-none text-[var(--fg-default,#0a1628)] placeholder:text-[var(--fg-subtle,#657486)]"
          />
          {loading && (
            <Spinner size="xs" className="shrink-0" label={cp.searching} />
          )}
        </div>

        <div
          ref={listRef}
          id="command-palette-list"
          role="listbox"
          className="max-h-[min(60vh,420px)] overflow-y-auto p-2"
        >
          {/* Las recientes solo sustituyen al vacío cuando de verdad no hay nada
              que enseñar: en modo cliente la caja vacía muestra el catálogo de
              comandos, que es para lo que está la paleta, y taparlo con el
              historial sería peor. */}
          {!term && recientes.length > 0 && (onSearch || flat.length === 0) ? (
            <div>
              <div className="flex items-center gap-1.5 px-2 pt-2 pb-1 text-[length:calc(10px*var(--k-text-scale,1))] font-mono font-semibold uppercase tracking-[1.5px] text-[var(--fg-subtle,#657486)]">
                <UiIcon slot="clock" className="h-3 w-3" />
                {cp.recent}
                <button
                  type="button"
                  onClick={olvidar}
                  className="ms-auto normal-case tracking-normal text-[length:calc(10px*var(--k-text-scale,1))] font-medium text-accent hover:underline"
                >
                  {m.common.erase}
                </button>
              </div>
              {recientes.map((texto) => (
                <button
                  key={texto}
                  type="button"
                  onClick={() => {
                    setTerm(texto);
                    inputRef.current?.focus();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-[var(--k-radius-xs,2px)] px-2.5 py-2 text-start text-[length:calc(13px*var(--k-text-scale,1))] text-[var(--fg-body,#2d3a4a)] transition-colors hover:bg-[var(--bg-hover)]"
                >
                  <UiIcon slot="clock" className="h-3.5 w-3.5 shrink-0 text-[var(--fg-subtle,#657486)]" />
                  {texto}
                </button>
              ))}
            </div>
          ) : flat.length === 0 ? (
            <p className="py-10 text-center text-[length:calc(11px*var(--k-text-scale,1))] font-mono uppercase tracking-widest text-[var(--fg-subtle,#657486)]">
              {loading ? cp.searchingLong : emptyMessage}
            </p>
          ) : (
            visible.map((section) => (
              <div key={section.key} className="mb-1 last:mb-0">
                {section.label && (
                  <div className="flex items-center gap-1.5 px-2 pt-2 pb-1 text-[length:calc(10px*var(--k-text-scale,1))] font-mono font-semibold uppercase tracking-[1.5px] text-[var(--fg-subtle,#657486)]">
                    {section.icon}
                    {section.label}
                    {section.action && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          section.action!.onSelect();
                        }}
                        className="ms-auto normal-case tracking-normal text-[length:calc(10px*var(--k-text-scale,1))] font-medium text-accent hover:underline"
                      >
                        {section.action.label}
                      </button>
                    )}
                  </div>
                )}
                {section.items.map((item) => {
                  if (item.disabled) {
                    return (
                      <div
                        key={item.id}
                        className="flex items-center gap-2.5 rounded-[var(--k-radius-xs,2px)] px-2.5 py-2 text-[length:calc(13px*var(--k-text-scale,1))] opacity-40"
                      >
                        {item.icon}
                        {item.label}
                      </div>
                    );
                  }
                  index += 1;
                  const i = index;
                  const active = i === activeIndex;
                  const content = (
                    <>
                      {item.icon && <span className="shrink-0">{item.icon}</span>}
                      <span className="flex-1 min-w-0 flex flex-col">
                        <span className="truncate text-[length:calc(13px*var(--k-text-scale,1))]">{item.label}</span>
                        {item.description && (
                          <span className="truncate text-[length:calc(11px*var(--k-text-scale,1))] text-[var(--fg-muted,#52606f)]">
                            {item.description}
                          </span>
                        )}
                      </span>
                      {item.meta && (
                        <span className="shrink-0 font-mono text-[length:calc(11px*var(--k-text-scale,1))] text-[var(--fg-subtle,#657486)]">
                          {item.meta}
                        </span>
                      )}
                      {item.shortcut && (
                        <span className="shrink-0 flex items-center gap-1">
                          {item.shortcut.map((k) => (
                            <kbd
                              key={k}
                              className="rounded-[var(--k-radius-xs,2px)] border border-[var(--border-default,#e2e8f0)] px-1.5 py-0.5 font-mono text-[length:calc(10px*var(--k-text-scale,1))] text-[var(--fg-subtle,#657486)]"
                            >
                              {k}
                            </kbd>
                          ))}
                        </span>
                      )}
                      {active && !item.shortcut && !item.meta && (
                        <UiIcon slot="corner-down-left" className="h-3.5 w-3.5 shrink-0 opacity-60" />
                      )}
                    </>
                  );
                  const state: ItemRenderState = { selected: false, highlighted: active, disabled: Boolean(item.disabled), query: term ?? '', label: item.label, content };
                  return (
                    <div
                      key={item.id}
                      id={`command-item-${i}`}
                      data-cmd-index={i}
                      role="option"
                      aria-selected={active}
                      onClick={() => run(item)}
                      onMouseEnter={() => setActiveIndex(i)}
                      className={cn(
                        'flex items-center gap-2.5 rounded-[var(--k-radius-xs,2px)] px-2.5 py-2 cursor-pointer transition-colors',
                        active ? 'bg-accent/10 text-accent' : 'text-[var(--fg-body,#2d3a4a)]',
                        resolveItemClass(itemClassName, item, state),
                      )}
                    >
                      {renderItem ? <span className="min-w-0 flex-1">{renderItem(item, state)}</span> : content}
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {footerHint !== false && (
          <div className="flex items-center gap-4 px-4 py-2 border-t border-[var(--border-default,#e2e8f0)] bg-[var(--bg-muted,#fafbfc)] text-[length:calc(10px*var(--k-text-scale,1))] text-[var(--fg-subtle,#657486)]">
            {footerHint ?? (
              <>
                <span className="flex items-center gap-1">
                  <kbd className="font-mono">↑↓</kbd> {cp.move}
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="font-mono">↵</kbd> {cp.open}
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="font-mono">{cp.escKey}</kbd> {cp.close}
                </span>
              </>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};

export interface UseCommandPaletteOptions {
  /** Atajo que la abre. Default 'mod+k' (Ctrl en Windows, ⌘ en Mac). */
  shortcut?: 'mod+k' | 'ctrl+k' | '/' | false;
}

/** Estado y atajo de teclado ya montados. */
export function useCommandPalette({ shortcut = 'mod+k' }: UseCommandPaletteOptions = {}) {
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (!shortcut) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (shortcut === '/') {
        if (event.key === '/' && !typing) {
          event.preventDefault();
          setOpen(true);
        }
        return;
      }
      const mod = shortcut === 'mod+k' ? event.metaKey || event.ctrlKey : event.ctrlKey;
      if (mod && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((v) => !v);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [shortcut]);

  return { open, setOpen, openPalette: () => setOpen(true), close: () => setOpen(false) };
}
