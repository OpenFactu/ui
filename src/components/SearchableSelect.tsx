import { Spinner } from './Spinner';
import { ControlField, describedBy } from './internal/ControlField';
import { fold, foldedRange } from '../internal/text';
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { adaptivePortal } from './internal/MobileOverlay';
import { resolveMobilePresentation, type MobilePresentation } from './internal/mobilePresentation';
import { useIsMobile } from '../hooks/useMediaQuery';
import { UiIcon } from '../icons';
import { useComponentDefaults } from '../context/ComponentDefaults';
import { optionCheckClass, optionRowClass, resolveItemClass, type ItemRenderState, type OptionCustomization, type SelectedStyle } from './internal/optionStyle';
import { cn } from '../utils';
import { usePopover } from '../hooks/usePopover';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll';
import { useI18n } from '../i18n/I18nProvider';

export interface SearchableSelectOption {
  value: string;
  label: string;
  secondaryLabel?: string;
  disabled?: boolean;
  /** Encabezado bajo el que se agrupa la opción. */
  group?: string;
  /** Nivel de anidamiento, para listas jerárquicas (categorías, plan contable). */
  depth?: number;
  /** Icono a la izquierda. */
  icon?: React.ReactNode;
  [key: string]: any;
}

/** @deprecated Usa `ItemRenderState`: es el mismo en toda la librería. */
export type SearchableSelectOptionState = ItemRenderState;
export type SearchableSelectSelectedStyle = SelectedStyle;

export interface SearchableSelectBaseProps extends OptionCustomization<SearchableSelectOption> {
  mobilePresentation?: MobilePresentation;
  options: SearchableSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  /** Etiqueta encima del control, asociada por `htmlFor`. */
  label?: React.ReactNode;
  /** Nombre accesible cuando no se muestra una etiqueta encima. */
  ariaLabel?: string;
  /**
   * Marca visible junto a la etiqueta y `aria-required` en el control. Explícito
   * porque esto no es un `<select>` nativo y la obligatoriedad se perdería.
   */
  required?: boolean;
  /** Texto de ayuda o de error bajo el control. */
  helperText?: string;
  error?: string;
  id?: string;
  /** Botón X para deseleccionar (en multiple cada chip ya tiene su X). */
  clearable?: boolean;
  /** Spinner en el listado (carga de opciones desde servidor). */
  loading?: boolean;
  /**
   * Modo servidor: se llama con el término de búsqueda y NO se filtra en
   * cliente — pasa las opciones ya filtradas.
   */
  onSearchChange?: (term: string) => void;
  emptyMessage?: string;
  /**
   * Permite crear una opción que no existe. Se llama con el texto tecleado y
   * debe devolver el valor a seleccionar (o nada para no seleccionar).
   */
  creatable?: boolean;
  onCreate?: (term: string) => string | void | Promise<string | void>;
  /** Texto del botón de crear. `{term}` se sustituye por lo tecleado. */
  createLabel?: string;
  /** Quedan más resultados por traer (paginación en servidor). */
  hasMore?: boolean;
  /** Se llama al llegar al final de la lista. */
  onLoadMore?: () => void;
  /** Resalta en negrita el texto que coincide con la búsqueda. Default true. */
  highlightMatch?: boolean;
  /** Ordena y agrupa por `group`. Default true si alguna opción trae grupo. */
  grouped?: boolean;
  /**
   * Selección múltiple: pinta cada elegida en el control. Por defecto, su icono, su nombre y una X. `remove` la quita (no
   * llega con el control desactivado); un botón dentro no abre la lista.
   */
  renderChip?: (option: SearchableSelectOption, helpers: { remove?: () => void }) => React.ReactNode;
}

export interface SearchableSelectSingleProps extends SearchableSelectBaseProps {
  multiple?: false;
  value: string;
  onChange: (value: string) => void;
}

export interface SearchableSelectMultipleProps extends SearchableSelectBaseProps {
  multiple: true;
  value: string[];
  onChange: (value: string[]) => void;
}

export type SearchableSelectProps = SearchableSelectSingleProps | SearchableSelectMultipleProps;

/** Parte en tres el texto para poder marcar en negrita lo que coincide. */
function splitMatch(text: string, term: string): [string, string, string] | null {
  const range = foldedRange(text, term);
  if (!range) return null;
  return [text.slice(0, range[0]), text.slice(range[0], range[1]), text.slice(range[1])];
}

/**
 * Opciones que encajan con lo tecleado (sin acentos ni mayúsculas), primero las que empiezan por ello. Puro: la lista
 * y el teclado parten de aquí.
 */
export function filterSearchableOptions(options: readonly SearchableSelectOption[], term: string): SearchableSelectOption[] {
  const s = fold(term);
  const has = (text?: string) => !!text && fold(text).includes(s);
  const starts = (text?: string) => !!text && fold(text).startsWith(s);
  return options
    .filter((opt) => has(opt.label) || has(opt.secondaryLabel))
    .sort((a, b) => {
      const aStarts = starts(a.label) || starts(a.secondaryLabel);
      const bStarts = starts(b.label) || starts(b.secondaryLabel);
      if (aStarts && !bStarts) return -1;
      if (!aStarts && bStarts) return 1;
      return 0;
    });
}

/**
 * Opciones en el orden en que se ven: agrupadas por `group` en el orden de aparición de cada grupo, sin cambiar el
 * orden dentro de él. Las flechas, Inicio, Fin e Intro recorren esta misma lista; si siguieran la lista sin agrupar,
 * Intro elegiría otra opción que la resaltada.
 */
export function orderSearchableOptions(options: readonly SearchableSelectOption[], grouped: boolean): SearchableSelectOption[] {
  if (!grouped) return [...options];
  const groups = new Map<string, SearchableSelectOption[]>();
  for (const opt of options) {
    const key = opt.group ?? '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(opt);
  }
  return [...groups.values()].flat();
}

export function SearchableSelect(rawProps: SearchableSelectProps) {
  const props = useComponentDefaults('SearchableSelect', rawProps);
  const { messages: m, format } = useI18n();
  const ss = m.searchableSelect;
  const {
    options,
    placeholder: placeholderProp,
    disabled = false,
    className,
    id,
    clearable = false,
    loading = false,
    onSearchChange,
    emptyMessage: emptyMessageProp,
    creatable = false,
    onCreate,
    createLabel: createLabelProp,
    hasMore = false,
    onLoadMore,
    highlightMatch = true,
    grouped,
    mobilePresentation = 'auto',
    renderOption,
    selectedStyle = 'fill',
    optionClassName,
    renderValue,
    renderChip,
  } = props;
  const placeholder = placeholderProp ?? m.common.select;
  const emptyMessage = emptyMessageProp ?? m.common.noResults;
  const createLabel = createLabelProp ?? ss.create;
  const mobile = useIsMobile();
  const presentation = resolveMobilePresentation(mobile, mobilePresentation, 'fullscreen');

  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listboxId = React.useId();
  const generatedId = React.useId();
  const controlId = id || generatedId;

  const {
    anchorRef: wrapperRef,
    popoverRef: dropdownRef,
    style: popoverStyle,
    ready: coordsReady,
    mounted: popoverMounted,
    popoverProps,
  } = usePopover<HTMLDivElement>({
    open: isOpen && !mobile,
    onClose: () => setIsOpen(false),
    matchAnchorWidth: true,
    minWidth: 280,
    estimatedMaxHeight: 320,
    scrollStrategy: 'reposition',
  });

  const selectedValues = useMemo(
    () => (props.multiple ? props.value : props.value ? [props.value] : []),
    [props.multiple, props.value],
  );
  const isSelected = (optValue: string) => selectedValues.includes(optValue);

  const selectedOptions = useMemo(
    () => options.filter((opt) => selectedValues.includes(opt.value)),
    [options, selectedValues],
  );

  useEffect(() => {
    if (isOpen) {
      const t = setTimeout(() => inputRef.current?.focus(), 50);
      return () => clearTimeout(t);
    } else {
      setSearchTerm('');
      setHighlightedIndex(-1);
    }
  }, [isOpen]);

  // Con onSearchChange el filtrado/ordenación es responsabilidad del servidor.
  // Sin acentos ni mayúsculas: «facturacion» encuentra «Facturación».
  const filteredOptions = useMemo(
    () => (onSearchChange ? options : filterSearchableOptions(options, searchTerm)),
    [options, searchTerm, onSearchChange],
  );
  // Se agrupa DESPUÉS de filtrar. Lo que se pinta y lo que recorre el teclado es esta lista, en este orden.
  const useGroups = grouped ?? options.some((o) => o.group);
  const orderedOptions = useMemo(() => orderSearchableOptions(filteredOptions, useGroups), [filteredOptions, useGroups]);

  // Al cambiar la lista visible, resaltar la primera opción habilitada; si no
  // hay ninguna pero se puede crear, el resaltado va a la fila de crear, para
  // que Intro sirva sin tener que bajar con la flecha.
  useEffect(() => {
    if (!isOpen) return;
    const first = orderedOptions.findIndex((opt) => !opt.disabled);
    if (first !== -1) setHighlightedIndex(first);
    else if (creatable && searchTerm.trim()) setHighlightedIndex(orderedOptions.length);
    else setHighlightedIndex(-1);
  }, [isOpen, orderedOptions, creatable, searchTerm]);

  // Mantener visible la opción resaltada al navegar con teclado.
  useEffect(() => {
    if (highlightedIndex < 0) return;
    const el = listRef.current?.querySelector(`[data-opt-index="${highlightedIndex}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [highlightedIndex]);

  const selectOption = (opt: SearchableSelectOption) => {
    if (opt.disabled) return;
    if (props.multiple) {
      const next = isSelected(opt.value)
        ? props.value.filter((v) => v !== opt.value)
        : [...props.value, opt.value];
      props.onChange(next);
      inputRef.current?.focus();
    } else {
      props.onChange(opt.value);
      setIsOpen(false);
    }
  };

  const clearAll = () => {
    if (props.multiple) props.onChange([]);
    else props.onChange('');
  };

  const moveHighlight = (delta: 1 | -1) => {
    const enabled = orderedOptions
      .map((opt, i) => (opt.disabled ? -1 : i))
      .filter((i) => i !== -1);
    if (createIndex !== -1) enabled.push(createIndex);
    if (enabled.length === 0) return;
    const pos = enabled.indexOf(highlightedIndex);
    const next =
      pos === -1
        ? delta === 1
          ? enabled[0]
          : enabled[enabled.length - 1]
        : enabled[(pos + delta + enabled.length) % enabled.length];
    setHighlightedIndex(next);
  };

  const handleInputKeyDown = (event: React.KeyboardEvent) => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        moveHighlight(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        moveHighlight(-1);
        break;
      case 'Home':
        event.preventDefault();
        setHighlightedIndex(orderedOptions.findIndex((o) => !o.disabled));
        break;
      case 'End': {
        event.preventDefault();
        for (let i = orderedOptions.length - 1; i >= 0; i--) {
          if (!orderedOptions[i].disabled) {
            setHighlightedIndex(i);
            break;
          }
        }
        break;
      }
      case 'Enter': {
        event.preventDefault();
        if (highlightedIndex === createIndex && createIndex !== -1) {
          handleCreate();
          break;
        }
        const opt = orderedOptions[highlightedIndex];
        if (opt) selectOption(opt);
        break;
      }
      case 'Escape':
        // Marcado como atendido: quien esté por encima (la fila de una tabla editable) no debe cancelar por esto.
        event.preventDefault();
        setIsOpen(false);
        break;
    }
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent) => {
    if (disabled) return;
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
      event.preventDefault();
      setIsOpen(true);
    }
  };

  // Las filas se sacan de `orderedOptions`: el índice de cada opción es su posición en esa lista, la misma que usa el
  // teclado. Un encabezado se pinta cada vez que cambia el grupo.
  type Row =
    | { kind: 'header'; label: string }
    | { kind: 'option'; option: SearchableSelectOption; optionIndex: number }
    | { kind: 'create'; term: string };

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    let group: string | undefined;
    orderedOptions.forEach((option, optionIndex) => {
      const label = option.group ?? '';
      if (useGroups && label !== group) {
        group = label;
        if (label) out.push({ kind: 'header', label });
      }
      out.push({ kind: 'option', option, optionIndex });
    });
    const exact = filteredOptions.some(
      (o) => o.label.toLowerCase() === searchTerm.trim().toLowerCase(),
    );
    if (creatable && searchTerm.trim() && !exact) {
      out.push({ kind: 'create', term: searchTerm.trim() });
    }
    return out;
  }, [orderedOptions, filteredOptions, useGroups, creatable, searchTerm]);

  /** Índice de la fila «crear», o -1: se navega como una opción más. */
  const createIndex = creatable && rows.some((r) => r.kind === 'create') ? filteredOptions.length : -1;

  const handleCreate = async () => {
    const term = searchTerm.trim();
    if (!term) return;
    const created = await onCreate?.(term);
    if (typeof created === 'string') {
      if (props.multiple) props.onChange([...props.value, created]);
      else {
        props.onChange(created);
        setIsOpen(false);
      }
    }
    setSearchTerm('');
  };

  // La página siguiente la pide el mismo mecanismo que Table y List, en vez de
  // medir `scrollTop` a mano: así el aviso llega un poco antes del final y no
  // hay que escuchar cada evento de scroll de la lista.
  const { sentinelRef } = useInfiniteScroll({
    hasMore,
    onLoadMore: onLoadMore ?? (() => {}),
    loading,
    disabled: !onLoadMore || !isOpen,
    root: listRef,
    rootMargin: '80px',
  });

  const hasValue = selectedValues.length > 0;
  const activeDescendant =
    highlightedIndex >= 0 && orderedOptions[highlightedIndex]
      ? `${listboxId}-opt-${highlightedIndex}`
      : undefined;

  const dropdownContent =
    (isOpen || popoverMounted) &&
    (coordsReady || mobile) &&
    adaptivePortal(
      <div
        ref={dropdownRef}
          {...(mobile ? undefined : popoverProps)}
        className={cn(
          'z-[var(--k-z-popover,999999)] rounded-[var(--k-radius-sm,4px)] border border-[var(--border-default,#e2e8f0)] bg-[var(--bg-card,#ffffff)] p-1 shadow-lg k-appear flex flex-col',
        )}
        style={popoverStyle}
      >
        <div data-k-focus-surface="" className="flex items-center gap-2 border-b border-[var(--border-subtle)] focus-within:border-accent px-3 py-2 shrink-0">
          <UiIcon slot="search" className="h-3.5 w-3.5 shrink-0 text-[var(--fg-subtle)]" />
          <input
            ref={inputRef}
            data-k-focus-input=""
            role="combobox"
            aria-expanded={isOpen}
            aria-controls={listboxId}
            aria-activedescendant={activeDescendant}
            aria-autocomplete="list"
            className="w-full min-w-0 bg-transparent text-xs outline-none text-[var(--fg-default)] placeholder:text-[var(--fg-subtle)] h-7"
            placeholder={ss.search}
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              onSearchChange?.(e.target.value);
            }}
            onKeyDown={handleInputKeyDown}
          />
          {loading && (
            <Spinner size="xs" className="shrink-0" label={m.searchInput.searching} />
          )}
        </div>
        <div
          ref={listRef}
          id={listboxId}
          role="listbox"
          aria-multiselectable={props.multiple || undefined}
          className="max-h-[220px] overflow-y-auto space-y-1 p-1 scrollbar-thin scrollbar-thumb-[var(--border-default)]"
        >
          {rows.length > 0 ? (
            rows.map((row) => {
              if (row.kind === 'header') {
                return (
                  <div
                    key={`h-${row.label}`}
                    role="presentation"
                    className="px-2.5 pt-2 pb-1 text-[length:calc(10px*var(--k-text-scale,1))] font-mono font-semibold uppercase tracking-[1.5px] text-[var(--fg-subtle,#657486)]"
                  >
                    {row.label}
                  </div>
                );
              }
              if (row.kind === 'create') {
                const highlighted = highlightedIndex === createIndex;
                return (
                  <div
                    key="__create__"
                    id={`${listboxId}-opt-${createIndex}`}
                    data-opt-index={createIndex}
                    role="option"
                    aria-selected={false}
                    onClick={handleCreate}
                    onMouseEnter={() => setHighlightedIndex(createIndex)}
                    className={cn(
                      'flex items-center gap-2 rounded-[var(--k-radius-xs,2px)] px-2.5 py-1.5 text-[length:calc(12px*var(--k-text-scale,1))] cursor-pointer transition-colors text-accent',
                      highlighted && 'bg-[var(--bg-hover,#f1f5f9)]',
                    )}
                  >
                    <UiIcon slot="plus" className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{createLabel.replace('{term}', row.term)}</span>
                  </div>
                );
              }
              const opt = row.option;
              const idx = row.optionIndex;
              const selected = isSelected(opt.value);
              const highlighted = idx === highlightedIndex;
              const labelNode = (() => {
                const parts = highlightMatch ? splitMatch(opt.label, searchTerm) : null;
                if (!parts) return opt.label;
                const [before, hit, after] = parts;
                return (
                  <>
                    {before}
                    <mark className="bg-transparent text-inherit underline decoration-2 underline-offset-2">
                      {hit}
                    </mark>
                    {after}
                  </>
                );
              })();
              const content = (
                <div className="flex items-center gap-2 min-w-0">
                  {opt.icon && <span className="shrink-0">{opt.icon}</span>}
                  <div className="flex flex-col min-w-0">
                  <span className="font-semibold truncate">{labelNode}</span>
                  {opt.secondaryLabel && (
                    <span
                      className={cn(
                        'text-[length:calc(9px*var(--k-text-scale,1))] font-mono mt-0.5',
                        (!selected || selectedStyle !== 'fill') && 'text-[var(--fg-subtle)]',
                      )}
                    >
                      {opt.secondaryLabel}
                    </span>
                  )}
                  </div>
                </div>
              );
              const state: ItemRenderState = { selected, highlighted, disabled: Boolean(opt.disabled), query: searchTerm, label: labelNode, content };
              return (
                <div
                  key={opt.value}
                  id={`${listboxId}-opt-${idx}`}
                  data-opt-index={idx}
                  role="option"
                  aria-selected={selected}
                  aria-disabled={opt.disabled || undefined}
                  data-selected={selected || undefined}
                  data-highlighted={highlighted || undefined}
                  onClick={() => selectOption(opt)}
                  onMouseEnter={() => !opt.disabled && setHighlightedIndex(idx)}
                  style={opt.depth ? { paddingInlineStart: 10 + opt.depth * 14 } : undefined}
                  className={cn(
                    'group flex items-center justify-between gap-2 rounded-[var(--k-radius-xs,2px)] px-2.5 py-1.5 text-[length:calc(12px*var(--k-text-scale,1))] cursor-pointer transition-colors',
                    optionRowClass(selectedStyle, selected, highlighted),
                    opt.disabled && 'opacity-40 cursor-not-allowed',
                    resolveItemClass(optionClassName, opt, state),
                  )}
                >
                  {renderOption ? <div className="min-w-0 flex-1">{renderOption(opt, state)}</div> : content}
                  {selected && selectedStyle !== 'none' && <UiIcon slot="check" className={optionCheckClass(selectedStyle)} />}
                </div>
              );
            })
          ) : (
            <div className="py-6 text-center">
              <p className="text-[length:calc(10px*var(--k-text-scale,1))] font-bold uppercase tracking-widest text-[var(--fg-subtle,#657486)]">
                {loading ? m.common.loading : emptyMessage}
              </p>
            </div>
          )}
          <div ref={sentinelRef} aria-hidden="true" className="h-px w-full" />
          {hasMore && rows.length > 0 && (
            <div className="py-2 text-center text-[length:calc(10px*var(--k-text-scale,1))] font-mono uppercase tracking-widest text-[var(--fg-subtle,#657486)]">
              {loading ? ss.loadingMore : ss.scrollForMore}
            </div>
          )}
        </div>
      </div>,
      document.body,
      { open: isOpen, onClose: () => setIsOpen(false), title: typeof props.label === 'string' ? props.label : props.ariaLabel ?? placeholder, presentation, anchorRef: wrapperRef },
    );

  // Con etiqueta o mensaje, el `className` del consumidor va al envoltorio; sin
  // ellos el control ES la raíz y lo lleva él, como hasta ahora.
  const envuelto = Boolean(props.label || props.error || props.helperText);

  const control = (
    <div ref={wrapperRef} className={cn('relative w-full', !envuelto && className)}>
      <div
        id={controlId}
        role="combobox"
        data-k-control="search-select"
        aria-required={props.required || undefined}
        // Es un `div`: el `<label for>` de la etiqueta no le da nombre.
        aria-label={props.ariaLabel ?? (typeof props.label === 'string' ? props.label : props.label ? undefined : placeholder)}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={describedBy(controlId, props.error, props.helperText)}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-controls={isOpen ? listboxId : undefined}
        aria-disabled={disabled || undefined}
        tabIndex={disabled ? -1 : 0}
        onClick={() => !disabled && setIsOpen(!isOpen)}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          'flex w-full items-center justify-between gap-2 rounded-[var(--k-radius-xs,2px)] border border-[var(--border-default,#e2e8f0)] bg-[var(--bg-card,#ffffff)] text-[var(--fg-default,#0a1628)] px-3 py-2 text-[length:calc(13px*var(--k-text-scale,1))] transition-colors focus-visible:outline-none focus-visible:border-accent',
          disabled
            ? 'cursor-not-allowed opacity-50 bg-[var(--bg-muted)]'
            : 'cursor-pointer hover:border-[var(--border-strong)]',
          isOpen && 'border-accent',
          props.error && 'border-[var(--k-danger)]',
        )}
      >
        {props.multiple && hasValue ? (
          <span className="flex flex-wrap items-center gap-1 min-w-0">
            {selectedOptions.map((opt) => {
              const remove = () => (props.onChange as (v: string[]) => void)(selectedValues.filter((v) => v !== opt.value));
              if (renderChip) {
                return (
                  // Un botón dentro hace lo suyo sin abrir la lista; pulsar en el resto del chip la abre, como en los de serie.
                  <span
                    key={opt.value}
                    className="inline-flex min-w-0"
                    onClick={(e) => { if ((e.target as Element).closest('button, a, [role="button"]')) e.stopPropagation(); }}
                  >
                    {renderChip(opt, { remove: disabled ? undefined : remove })}
                  </span>
                );
              }
              return (
                <span
                  key={opt.value}
                  className="inline-flex items-center gap-1 rounded-[var(--k-radius-xs,2px)] bg-accent/10 dark:bg-accent/20 text-accent px-1.5 py-0.5 text-[length:calc(11px*var(--k-text-scale,1))] font-semibold max-w-[160px]"
                >
                  {opt.icon && <span className="shrink-0">{opt.icon}</span>}
                  <span className="truncate">{opt.label}</span>
                  {!disabled && (
                    <button type="button"
                      aria-label={format(m.common.removeItem, { name: String(opt.label) })}
                      className="k-search-select-remove k-hit shrink-0 hover:text-[var(--k-danger-fg)] transition-colors"
                      onKeyDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        remove();
                      }}
                    ><UiIcon slot="x" className="h-3 w-3" /></button>
                  )}
                </span>
              );
            })}
          </span>
        ) : hasValue && selectedOptions[0] && (renderValue || selectedOptions[0].icon) ? (
          <span className="flex items-center gap-2 min-w-0">
            {renderValue ? renderValue(selectedOptions[0]) : (
              <>
                <span className="shrink-0">{selectedOptions[0].icon}</span>
                <span className="truncate font-semibold">{selectedOptions[0].label}</span>
              </>
            )}
          </span>
        ) : (
          <span
            className={cn(
              'truncate font-semibold',
              !hasValue && 'text-[var(--fg-subtle)] font-normal',
            )}
          >
            {hasValue ? selectedOptions[0]?.label : placeholder}
          </span>
        )}
        <span className="flex items-center gap-1 shrink-0">
          {clearable && hasValue && !disabled && (
            // Un botón de verdad: se alcanza con el teclado y sus teclas no abren la lista.
            <button
              type="button"
              aria-label={props.multiple ? ss.clearAll : ss.clearSelection}
              className="k-hit inline-flex text-[var(--fg-subtle)] hover:text-[var(--k-danger-fg)] transition-colors"
              onKeyDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                clearAll();
              }}
            >
              <UiIcon slot="x" className="h-3.5 w-3.5" />
            </button>
          )}
          <UiIcon slot="chevron-down"
            className={cn(
              'h-3 w-3 text-[var(--fg-subtle)] transition-transform duration-200',
              isOpen && 'rotate-180',
            )}
          />
        </span>
      </div>
      {dropdownContent}
    </div>
  );

  if (!envuelto) return control;

  return (
    <ControlField id={controlId} label={props.label} helperText={props.helperText} error={props.error} required={props.required} className={className}>
      {control}
    </ControlField>
  );
}
