import * as React from 'react';
import { UiIcon } from '../icons';
import { cn } from '../utils';
import { DatePicker } from './DatePicker';
import { Button } from './Button';
import { Input } from './Input';
import { SearchInput } from './SearchInput';
import { Select } from './Select';
import { SearchableSelect } from './SearchableSelect';
import { useIsMobile } from '../hooks/useMediaQuery';
import { MobileOverlay } from './internal/MobileOverlay';
import { useI18n } from '../i18n/I18nProvider';
import type { OptionCustomization } from './internal/optionStyle';

export interface FilterBarConfig {
  key: string;
  label: string;
  /**
   * `search-select` es un desplegable con buscador, para listas largas
   * (interlocutores, artículos, plan contable).
   */
  type: 'text' | 'select' | 'search-select' | 'date';
  /** Con `icon`, `secondaryLabel` o datos propios, llegan tal cual al desplegable. */
  options?: { label: string; value: any; [key: string]: any }[];
  /** `renderOption`, `selectedStyle`, `optionClassName` y `renderValue` de `select` y `search-select`. */
  customize?: OptionCustomization<any>;
  placeholder?: string;
  /** Ancho del control en píxeles. Default 160. */
  width?: number;
}

export interface FilterBarProps {
  searchTerm: string;
  onSearchChange: (value: string) => void;
  activeFilters: Record<string, any>;
  onFilterChange: (key: string, value: any) => void;
  onClear: () => void;
  config: FilterBarConfig[];
  className?: string;
  searchPlaceholder?: string;
  /** Atajo que enfoca el buscador. Default 'mod+k'. `false` lo desactiva. */
  shortcut?: 'mod+k' | 'ctrl+k' | '/' | false;
  /** Fila de chips para retirar cada filtro sin perder el resto. */
  showActiveFilters?: boolean;
  /** Acciones de vista: exportación, densidad, etc. */
  actions?: React.ReactNode;
  /** Total después de aplicar filtros; se anuncia al cambiar. */
  resultCount?: number;
  ariaLabel?: string;
}

/**
 * Barra de búsqueda y filtros.
 *
 * Usa los controles de la librería, no los nativos: las opciones de un
 * `<select>` del sistema las pinta el sistema operativo y no hay forma de
 * tematizarlas —en modo oscuro se ven como de otra aplicación—, y un
 * `<input type="date">` abre el calendario del navegador, distinto en cada uno.
 */
export function FilterBar({
  searchTerm,
  onSearchChange,
  activeFilters,
  onFilterChange,
  onClear,
  config,
  className,
  searchPlaceholder: searchPlaceholderProp,
  shortcut = 'mod+k',
  showActiveFilters = false,
  actions,
  resultCount,
  ariaLabel: ariaLabelProp,
}: FilterBarProps) {
  const { messages: m, format } = useI18n();
  const searchPlaceholder = searchPlaceholderProp ?? m.filterBar.searchPlaceholder;
  const ariaLabel = ariaLabelProp ?? m.filterBar.label;
  const mobile = useIsMobile();
  const filterButton = React.useRef<HTMLButtonElement>(null);
  const hayFiltros =
    Boolean(searchTerm) ||
    Object.values(activeFilters).some((v) => v !== '' && v !== null && v !== undefined);
  const activos = config.filter((f) => {
    const v = activeFilters[f.key];
    return v !== '' && v !== null && v !== undefined;
  }).length;
  // En pantalla estrecha los filtros se pliegan tras un botón: abiertos de
  // serie empujaban el listado varias líneas hacia abajo.
  const [abiertos, setAbiertos] = React.useState(false);

  const filterControls = <>{config.map((filter) => {
          const valor = activeFilters[filter.key] ?? '';
          const ancho = { width: mobile ? '100%' : filter.width ?? 160 };

          if (filter.type === 'select') {
            return (
              <div key={filter.key} style={ancho}>
                <Select
                  value={String(valor)}
                  ariaLabel={filter.label}
                  onChange={(v) => onFilterChange(filter.key, v)}
                  placeholder={filter.label}
                  // «Todos» (valor vacío) se lee como lo que es, un rótulo atenuado como el de la fecha o el
                  // buscador, no como un filtro puesto.
                  renderValue={(o) => (o.value === '' ? <span className="text-[var(--fg-subtle,#657486)]">{o.label}</span> : o.label)}
                  {...filter.customize}
                  options={[
                    { value: '', label: filter.label },
                    ...(filter.options ?? []).map((o) => ({ ...o, value: String(o.value) })),
                  ]}
                />
              </div>
            );
          }

          if (filter.type === 'search-select') {
            return (
              <div key={filter.key} style={ancho}>
                <SearchableSelect
                  ariaLabel={filter.label}
                  value={String(valor)}
                  onChange={(v) => onFilterChange(filter.key, v)}
                  placeholder={filter.placeholder ?? filter.label}
                  clearable
                  {...filter.customize}
                  options={(filter.options ?? []).map((o) => ({ ...o, value: String(o.value) }))}
                />
              </div>
            );
          }

          if (filter.type === 'date') {
            return (
              <div key={filter.key} style={ancho}>
                <DatePicker
                  ariaLabel={filter.label}
                  value={valor || null}
                  onChange={(v) => onFilterChange(filter.key, v ?? '')}
                  placeholder={filter.placeholder ?? filter.label}
                />
              </div>
            );
          }

          return (
            <div key={filter.key} style={ancho}>
              <Input
                value={valor}
                onChange={(e) => onFilterChange(filter.key, e.target.value)}
                placeholder={filter.placeholder ?? filter.label}
                aria-label={filter.label}
              />
            </div>
          );
        })}</>;

  return (
    <div
      role="search"
      aria-label={ariaLabel}
      className={cn(
        'k-filter-bar flex flex-wrap items-center gap-3 p-4 bg-[var(--bg-card,#ffffff)] border-b border-[var(--border-default,#e2e8f0)]',
        className,
      )}
    >
      <div className="flex flex-none w-full md:w-96 gap-2">
        <div className="flex-1 min-w-0">
          <SearchInput
            value={searchTerm}
            onChange={onSearchChange}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            shortcut={shortcut}
            clearable
          />
        </div>
        {config.length > 0 && (
          <Button
            ref={filterButton}
            type="button"
            variant="secondary"
            className="md:hidden shrink-0 gap-1.5"
            aria-expanded={abiertos}
            onClick={() => setAbiertos((v) => !v)}
          >
            <UiIcon slot="sliders-horizontal" size={14} />
            {activos > 0 ? format(m.filterBar.filtersCount, { count: activos }) : m.filterBar.filters}
            <UiIcon
              slot="chevron-down"
              size={14}
              className={cn('transition-transform', abiertos && 'rotate-180')}
            />
          </Button>
        )}
      </div>

      <div
        className={cn(
          'k-filter-inline flex flex-wrap items-center gap-2 max-md:w-full max-md:[&>div]:!w-full',
          !abiertos && 'max-md:hidden',
        )}
      >
        {filterControls}

        {hayFiltros && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1.5 px-3 h-9 text-[length:calc(11px*var(--k-text-scale,1))] font-mono font-medium text-[var(--k-danger-fg)] hover:bg-[var(--k-danger-bg)] rounded-[var(--k-radius-xs,2px)] transition-colors uppercase tracking-[1px]"
          >
            <UiIcon slot="x" size={12} />
            {m.filterBar.clear}
          </button>
        )}
      </div>
      {mobile && <MobileOverlay open={abiertos} onClose={() => setAbiertos(false)} title={m.filterBar.filters} presentation="sheet" anchorRef={filterButton}><div className="k-mobile-filters">
        {filterControls}<div className="k-mobile-filter-actions"><Button variant="secondary" onClick={onClear}>{m.filterBar.clearFilters}</Button><Button onClick={() => setAbiertos(false)}>{m.filterBar.showResults}</Button></div>
      </div></MobileOverlay>}
      {actions && <div className="ms-auto flex flex-wrap items-center gap-2">{actions}</div>}
      {(resultCount !== undefined || (showActiveFilters && hayFiltros)) && (
        <div className="flex w-full flex-wrap items-center gap-2 text-[length:calc(12px*var(--k-text-scale,1))] text-[var(--fg-muted,#52606f)]">
          {resultCount !== undefined && (
            <span role="status" className="me-1 tabular-nums">
              {resultCount} {resultCount === 1 ? 'resultado' : 'resultados'}
            </span>
          )}
          {showActiveFilters &&
            config
              .filter((filter) => {
                const value = activeFilters[filter.key];
                return value !== '' && value !== null && value !== undefined;
              })
              .map((filter) => {
                const value = activeFilters[filter.key];
                const label =
                  filter.options?.find((option) => String(option.value) === String(value))?.label ??
                  String(value);
                return (
                  <button
                    key={filter.key}
                    type="button"
                    onClick={() => onFilterChange(filter.key, '')}
                    aria-label={format(m.filterBar.removeFilter, { filter: filter.label, value: label })}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-[var(--k-radius-xs,2px)] border border-[var(--border-default,#e2e8f0)] bg-[var(--bg-muted,#f1f5f9)] px-2 py-1 hover:border-[var(--border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <span className="truncate">
                      {filter.label}:{' '}
                      <span className="font-medium text-[var(--fg-default,#0a1628)]">{label}</span>
                    </span>
                    <UiIcon slot="x" size={12} aria-hidden="true" className="shrink-0" />
                  </button>
                );
              })}
        </div>
      )}
    </div>
  );
}
