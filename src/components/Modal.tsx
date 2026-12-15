import { Spinner } from './Spinner';
import { useMergedRefs } from '../hooks/useMergedRefs';
import * as React from 'react';
import { OverlayDepthContext as ModalDepthContext } from './internal/overlayDepth';
import { usePortalTheme } from '../hooks/usePortalTheme';
import type { MobilePresentation } from './internal/mobilePresentation';
import { createPortal } from 'react-dom';
import { UiIcon } from '../icons';
import { useEscapeStack } from '../internal/escapeStack';
import { useBackdropDismiss } from '../internal/backdrop';
import { cn } from '../utils';
import { Button, type ButtonProps } from './Button';
import { useScrollLock } from '../hooks/useScrollLock';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useAnimatedPresence } from '../hooks/useAnimatedPresence';
import { useIsMobile } from '../hooks/useMediaQuery';
import { BottomSheet } from './BottomSheet';
import { useMessages } from '../i18n/I18nProvider';

export type ModalSize =
  | 'xs' | 'sm' | 'md' | 'lg' | 'xl'
  | '2xl' | '3xl' | '4xl' | '5xl' | '6xl' | '7xl'
  | 'full'
  /** Ancho de editor: w-[min(96vw,1100px)]. */
  | 'screen';

export type ModalTone = 'default' | 'info' | 'success' | 'warning' | 'danger';

export interface ModalAction {
  label: React.ReactNode;
  onClick?: () => void | Promise<void>;
  variant?: ButtonProps['variant'];
  icon?: React.ReactNode;
  disabled?: boolean;
  isLoading?: boolean;
  /** 'submit' envía el `<form>` interno cuando se usa `onSubmit`. */
  type?: 'button' | 'submit';
}

export interface ModalStep {
  key: string;
  label: string;
  description?: string;
  optional?: boolean;
}

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;

  // ── Cabecera ──────────────────────────────────────────────────────────
  title?: React.ReactNode;
  /** Nombre accesible cuando la cabecera se compone dentro del contenido. */
  ariaLabel?: string;
  mobilePresentation?: MobilePresentation;
  style?: React.CSSProperties;
  subtitle?: React.ReactNode;
  /** Antetítulo en versales pequeñas sobre el título. */
  eyebrow?: React.ReactNode;
  /** Icono en un chip a la izquierda del título. */
  icon?: React.ReactNode;
  tone?: ModalTone;
  /** Nodos extra en la cabecera, junto al botón de cerrar. */
  headerActions?: React.ReactNode;

  // ── Tamaño y disposición ──────────────────────────────────────────────
  size?: ModalSize;
  /**
   * @deprecated Usa `size`. Se mantiene por compatibilidad y, si se pasa,
   * tiene prioridad sobre `size`.
   */
  maxWidth?: ModalSize;
  /** Altura fija tipo editor: h-[min(92vh,760px)]. */
  fullHeight?: boolean;
  noBodyPadding?: boolean;
  /** 'body' (default): cabecera y pie fijos. 'container': scrollea el panel entero. */
  scrollBehavior?: 'body' | 'container';

  // ── Pie ───────────────────────────────────────────────────────────────
  /** Pie a medida. Tiene prioridad sobre las acciones. */
  footer?: React.ReactNode;
  primaryAction?: ModalAction;
  secondaryAction?: ModalAction;
  /** Acción alineada a la izquierda del pie. */
  tertiaryAction?: ModalAction;
  hideCancel?: boolean;
  cancelLabel?: string;

  // ── Formulario ────────────────────────────────────────────────────────
  /** Envuelve el cuerpo en un `<form>`; Intro envía y la acción primaria pasa a submit. */
  onSubmit?: (event: React.FormEvent<HTMLFormElement>) => void | Promise<void>;

  // ── Estado ────────────────────────────────────────────────────────────
  /** Capa de carga sobre el cuerpo (para cargar los datos del diálogo). */
  isLoading?: boolean;
  loadingLabel?: string;
  /** Operación en curso: inhabilita las acciones e impide cerrar. */
  isBusy?: boolean;
  /** Banda de error encima del pie. */
  error?: React.ReactNode;

  // ── Asistente por pasos ───────────────────────────────────────────────
  steps?: ModalStep[];
  /** Índice 0-based del paso actual. */
  currentStep?: number;
  onStepChange?: (index: number) => void;

  // ── Comportamiento ────────────────────────────────────────────────────
  zIndex?: number | string;
  /** Muestra la X y permite cerrar con Escape. Default true. */
  dismissible?: boolean;
  /** Cerrar al pulsar fuera. Default **false**: la mayoría son formularios. */
  closeOnOverlayClick?: boolean;
  closeOnEscape?: boolean;
  /** `alertdialog` para avisos y confirmaciones que interrumpen y esperan una respuesta. Default `dialog`. */
  role?: 'dialog' | 'alertdialog';
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  container?: HTMLElement | null;
  lockScroll?: boolean;

  className?: string;
  overlayClassName?: string;
  headerClassName?: string;
  bodyClassName?: string;
  footerClassName?: string;
  children: React.ReactNode;
}

const SIZE_CLASSES: Record<ModalSize, string> = {
  xs: 'max-w-xs',
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
  '2xl': 'max-w-2xl',
  '3xl': 'max-w-3xl',
  '4xl': 'max-w-4xl',
  '5xl': 'max-w-5xl',
  '6xl': 'max-w-6xl',
  '7xl': 'max-w-7xl',
  full: 'max-w-[95vw]',
  screen: 'w-[min(96vw,1100px)] max-w-none',
};

const TONE_ICON: Record<Exclude<ModalTone, 'default'>, React.ReactNode> = {
  info: <UiIcon slot="info" size={18} />,
  success: <UiIcon slot="check-circle" size={18} />,
  warning: <UiIcon slot="alert-triangle" size={18} />,
  danger: <UiIcon slot="alert-circle" size={18} />,
};

const TONE_CHIP: Record<ModalTone, string> = {
  default: 'bg-accent/10 text-accent',
  info: 'bg-[var(--k-info-bg)] text-[var(--k-info-fg)]',
  success: 'bg-[var(--k-success-bg)] text-[var(--k-success-fg)]',
  warning: 'bg-[var(--k-warning-bg)] text-[var(--k-warning-fg)]',
  danger: 'bg-[var(--k-danger-bg)] text-[var(--k-danger-fg)]',
};

/** Profundidad de anidamiento, para apilar diálogos abiertos unos sobre otros. */



// ── Subcomponentes de composición ───────────────────────────────────────

export interface ModalHeaderProps {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  eyebrow?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: ModalTone;
  onClose?: () => void;
  dismissible?: boolean;
  actions?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
  id?: string;
}

export const ModalHeader: React.FC<ModalHeaderProps> = ({
  title,
  subtitle,
  eyebrow,
  icon,
  tone = 'default',
  onClose,
  dismissible = true,
  actions,
  className,
  children,
  id,
}) => {
  const modalTexts = useMessages('modal');
  const chipIcon = icon ?? (tone !== 'default' ? TONE_ICON[tone] : null);
  return (
    <div
      data-sheet-handle
      className={cn(
        'shrink-0 px-6 py-4 border-b border-[var(--border-default,#e2e8f0)] flex items-start justify-between gap-4 bg-[var(--bg-card,#ffffff)]',
        className,
      )}
    >
      {children ?? (
        <div className="flex items-start gap-3 min-w-0">
          {chipIcon && (
            <span
              className={cn(
                'shrink-0 flex items-center justify-center h-9 w-9 rounded-[var(--k-radius-xs,2px)]',
                TONE_CHIP[tone],
              )}
            >
              {chipIcon}
            </span>
          )}
          <div className="min-w-0">
            {eyebrow && (
              <p className="text-[length:calc(10px*var(--k-text-scale,1))] font-mono font-semibold uppercase tracking-[1.5px] text-[var(--fg-subtle,#657486)] mb-0.5">
                {eyebrow}
              </p>
            )}
            {title && (
              <h2
                id={id}
                className="text-[length:calc(16px*var(--k-text-scale,1))] font-semibold font-display text-[var(--fg-default,#0a1628)] truncate"
              >
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-[length:calc(12px*var(--k-text-scale,1))] text-[var(--fg-subtle,#657486)] mt-0.5 leading-relaxed">
                {subtitle}
              </p>
            )}
          </div>
        </div>
      )}
      <div className="flex items-center gap-1 shrink-0">
        {actions}
        {dismissible && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={modalTexts.close}
            className="p-1.5 text-[var(--fg-subtle,#657486)] hover:text-[var(--fg-default,#0a1628)] hover:bg-[var(--bg-hover)] rounded-[var(--k-radius-xs,2px)] transition-colors"
          >
            <UiIcon slot="x" size={18} />
          </button>
        )}
      </div>
    </div>
  );
};

export interface ModalBodyProps {
  noPadding?: boolean;
  className?: string;
  children: React.ReactNode;
}

export const ModalBody: React.FC<ModalBodyProps> = ({ noPadding, className, children }) => (
  <div
    data-modal-body
    className={cn('flex-1 min-h-0 overflow-y-auto', !noPadding && 'p-6', className)}
  >
    {children}
  </div>
);

export interface ModalFooterProps {
  align?: 'end' | 'between' | 'start';
  className?: string;
  children: React.ReactNode;
}

export const ModalFooter: React.FC<ModalFooterProps> = ({
  align = 'end',
  className,
  children,
}) => (
  <div
    className={cn(
      'shrink-0 flex items-center gap-2 px-6 py-3 border-t border-[var(--border-default,#e2e8f0)] bg-[var(--bg-muted,#f8fafc)]',
      align === 'end' && 'justify-end',
      align === 'between' && 'justify-between',
      align === 'start' && 'justify-start',
      className,
    )}
  >
    {children}
  </div>
);

function renderAction(action: ModalAction | undefined, fallbackVariant: ButtonProps['variant'], busy: boolean) {
  if (!action) return null;
  return (
    <Button
      type={action.type ?? 'button'}
      variant={action.variant ?? fallbackVariant}
      onClick={action.onClick}
      disabled={action.disabled || busy}
      isLoading={action.isLoading}
    >
      {action.icon}
      {action.label}
    </Button>
  );
}

// ── Componente principal ────────────────────────────────────────────────

const ModalRoot: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  ariaLabel,
  mobilePresentation = 'auto',
  style,
  subtitle,
  eyebrow,
  icon,
  tone = 'default',
  headerActions,
  size = 'md',
  maxWidth,
  fullHeight = false,
  noBodyPadding = false,
  scrollBehavior = 'body',
  footer,
  primaryAction,
  secondaryAction,
  tertiaryAction,
  hideCancel = false,
  cancelLabel: cancelLabelProp,
  onSubmit,
  isLoading = false,
  loadingLabel: loadingLabelProp,
  isBusy = false,
  error,
  steps,
  currentStep = 0,
  onStepChange,
  zIndex,
  dismissible = true,
  closeOnOverlayClick = false,
  closeOnEscape = true,
  role = 'dialog',
  initialFocusRef,
  container,
  lockScroll = true,
  className,
  overlayClassName,
  headerClassName,
  bodyClassName,
  footerClassName,
  children,
}) => {
  const common = useMessages('common');
  const cancelLabel = cancelLabelProp ?? common.cancel;
  const loadingLabel = loadingLabelProp ?? common.loading;
  const depth = React.useContext(ModalDepthContext);
  const origin = React.useRef<HTMLSpanElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const titleId = React.useId();
  const { mounted, state, ref: presenceRef } = useAnimatedPresence({ open: isOpen });
  const narrow = useIsMobile();
  const presentation = mobilePresentation === 'auto' ? (fullHeight ? 'fullscreen' : 'sheet') : mobilePresentation;
  // En móvil, la presentación «hoja» es la `BottomSheet` común: arrastre con anclajes, inercia y la misma física en
  // diálogos, menús, selects y calendarios. La pantalla completa sigue siendo este diálogo.
  const asSheet = narrow && presentation === 'sheet';
  const inheritedTheme = usePortalTheme(origin, mounted);

  // Con la hoja, ella misma bloquea el scroll, atrapa el foco y atiende a Escape.
  useScrollLock(lockScroll && mounted && !asSheet);
  useFocusTrap(panelRef, {
    enabled: mounted && !asSheet,
    priority: depth,
    initialFocusRef,
    // Sin esto el foco iría al botón de cerrar, que en el DOM va antes.
    preferredRegionSelector: '[data-modal-body]',
  });

  const canDismiss = dismissible && !isBusy;
  useEscapeStack(titleId, mounted && closeOnEscape && canDismiss && !asSheet, onClose);

  // Solo cierra si el puntero bajó y subió en el fondo: arrastrar una selección desde el panel hasta fuera no cuenta.
  const backdrop = useBackdropDismiss(onClose, closeOnOverlayClick && canDismiss);

  const setPanelRef = useMergedRefs<HTMLDivElement>(panelRef, presenceRef as React.Ref<HTMLElement> as React.Ref<HTMLDivElement>);

  // La hoja gestiona su propia entrada y salida: no depende de la presencia de este diálogo.
  // Sin `document` (render en servidor) no hay a dónde portalear: el diálogo aparece al hidratar.
  if ((!mounted && !asSheet) || typeof document === 'undefined') return <span hidden ref={origin} />;

  const widthClass = SIZE_CLASSES[maxWidth ?? size] ?? SIZE_CLASSES.md;
  const resolvedZ = zIndex ?? `calc(var(--k-z-modal, 99999) + ${depth * 10})`;

  const hasActions = !!(primaryAction || secondaryAction || tertiaryAction || !hideCancel);
  const showFooter = footer !== undefined ? footer !== null : hasActions && !!primaryAction;

  const footerNode = footer ?? (
    showFooter ? (
      <ModalFooter align={tertiaryAction ? 'between' : 'end'} className={footerClassName}>
        {tertiaryAction && renderAction(tertiaryAction, 'ghost', isBusy)}
        <div className="flex items-center gap-2">
          {!hideCancel &&
            renderAction(
              secondaryAction ?? { label: cancelLabel, onClick: onClose },
              'secondary',
              isBusy,
            )}
          {renderAction(
            primaryAction ? { type: onSubmit ? 'submit' : 'button', ...primaryAction } : undefined,
            tone === 'danger' ? 'danger' : 'accent',
            isBusy,
          )}
        </div>
      </ModalFooter>
    ) : null
  );

  const mainContent = (
    <>
      {steps && steps.length > 0 && (
        <ol className="shrink-0 flex items-center gap-2 px-6 py-3 border-b border-[var(--border-default,#e2e8f0)]">
          {steps.map((step, i) => {
            const done = i < currentStep;
            const active = i === currentStep;
            return (
              <li key={step.key} className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => onStepChange?.(i)}
                  disabled={!onStepChange}
                  aria-current={active ? 'step' : undefined}
                  className={cn(
                    'flex items-center gap-1.5 text-[length:calc(12px*var(--k-text-scale,1))] transition-colors',
                    onStepChange && 'hover:text-accent',
                    active
                      ? 'text-accent font-medium'
                      : done
                        ? 'text-[var(--fg-body,#2d3a4a)]'
                        : 'text-[var(--fg-subtle,#657486)]',
                  )}
                >
                  <span
                    className={cn(
                      'flex items-center justify-center h-5 w-5 rounded-full text-[length:calc(10px*var(--k-text-scale,1))] font-mono font-semibold shrink-0',
                      active
                        ? 'bg-accent text-[color:var(--color-accent-fg)]'
                        : done
                          ? 'bg-accent/15 text-accent'
                          : 'bg-[var(--bg-hover)] text-[var(--fg-subtle,#657486)]',
                    )}
                  >
                    {done ? '✓' : i + 1}
                  </span>
                  <span className="truncate">{step.label}</span>
                </button>
                {i < steps.length - 1 && (
                  <span className="h-px w-4 bg-[var(--border-default)] shrink-0" />
                )}
              </li>
            );
          })}
        </ol>
      )}

      <div
        data-modal-body
        className={cn(
          scrollBehavior === 'body' ? 'flex-1 min-h-0 overflow-y-auto' : 'flex-1',
          !noBodyPadding && 'p-6',
          bodyClassName,
        )}
      >
        {isLoading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-12 text-[var(--fg-subtle,#657486)]">
            <Spinner size="md" label={loadingLabel} />
            <span className="font-mono text-[length:calc(11px*var(--k-text-scale,1))] tracking-wider uppercase">{loadingLabel}</span>
          </div>
        ) : (
          children
        )}
      </div>

      {error && (
        <div className="shrink-0 px-6 py-2.5 border-t border-[var(--k-danger)]/30 bg-[var(--k-danger-bg)] text-[length:calc(12px*var(--k-text-scale,1))] text-[var(--k-danger-fg)] flex items-center gap-2">
          <UiIcon slot="alert-circle" size={14} className="shrink-0" />
          {error}
        </div>
      )}
    </>
  );
  const bodyContent = <>{mainContent}{footerNode}</>;
  const hasHeader = !!(title || subtitle || eyebrow || icon || tone !== 'default');
  const header = hasHeader && (
    <ModalHeader
      id={titleId}
      title={title}
      subtitle={subtitle}
      eyebrow={eyebrow}
      icon={icon}
      tone={tone}
      onClose={onClose}
      dismissible={canDismiss}
      actions={headerActions}
      className={headerClassName}
    />
  );

  if (asSheet) {
    return (
      <>
        <span hidden ref={origin} />
        <ModalDepthContext.Provider value={depth + 1}>
          <BottomSheet
            open={isOpen}
            onClose={onClose}
            dismissible={canDismiss}
            snapPoints={['auto']}
            header={header || undefined}
            aria-label={ariaLabel ?? (typeof title === 'string' ? title : undefined)}
            initialFocusRef={initialFocusRef}
            // Con `onSubmit`, el pie va dentro del formulario (su botón envía): se desplaza con el contenido.
            footer={onSubmit ? undefined : footerNode}
            className={cn('k-modal-sheet', className)}
            zIndex={zIndex ?? (depth ? `calc(var(--k-z-modal, 99999) + ${depth * 10})` : undefined)}
          >
            {onSubmit ? <form onSubmit={onSubmit} className="flex flex-col">{bodyContent}</form> : mainContent}
          </BottomSheet>
        </ModalDepthContext.Provider>
      </>
    );
  }

  const panel = (
    <div
      ref={setPanelRef}
      role={role}
      aria-modal="true"
      aria-label={ariaLabel}
      aria-labelledby={!ariaLabel && title ? titleId : undefined}
      data-k-mobile-presentation={presentation}
      data-state={state}
      style={{ ...inheritedTheme, ...style }}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        'k-modal k-appear w-full flex flex-col rounded-[var(--k-radius-md,8px)] shadow-xl bg-[var(--bg-card,#ffffff)] border border-[var(--border-default,#e2e8f0)]',
        widthClass,
        fullHeight ? 'h-[min(92vh,760px)]' : 'max-h-[90vh]',
        scrollBehavior === 'container' ? 'overflow-y-auto' : 'overflow-hidden',
        className,
      )}
    >
      {(hasHeader || dismissible) && (
        <ModalHeader
          id={titleId}
          title={title}
          subtitle={subtitle}
          eyebrow={eyebrow}
          icon={icon}
          tone={tone}
          onClose={onClose}
          dismissible={canDismiss}
          actions={headerActions}
          className={headerClassName}
        />
      )}
      {onSubmit ? (
        <form onSubmit={onSubmit} className="flex flex-col flex-1 min-h-0">
          {bodyContent}
        </form>
      ) : (
        bodyContent
      )}
    </div>
  );

  return <><span hidden ref={origin} />{createPortal(
    <ModalDepthContext.Provider value={depth + 1}>
      <div
        data-state={state}
        style={{ zIndex: resolvedZ }}
        data-k-material={origin.current?.closest('[data-k-material]')?.getAttribute('data-k-material') ?? undefined}
        data-k-focus={origin.current?.closest('[data-k-focus]') ? '' : undefined}
        data-k-selection={origin.current?.closest('[data-k-selection]') ? '' : undefined}
        {...backdrop}
        className={cn(
          'k-modal-overlay fixed inset-0 flex items-center justify-center p-4 max-sm:items-end max-sm:p-0 bg-[color-mix(in_srgb,var(--k-ink-900)_45%,transparent)] backdrop-blur-sm k-scrim',
          overlayClassName,
        )}
      >
        {panel}
      </div>
    </ModalDepthContext.Provider>,
    container ?? document.body,
  )}</>;
};

type ModalComponent = React.FC<ModalProps> & {
  Header: typeof ModalHeader;
  Body: typeof ModalBody;
  Footer: typeof ModalFooter;
};

export const Modal = ModalRoot as ModalComponent;
Modal.Header = ModalHeader;
Modal.Body = ModalBody;
Modal.Footer = ModalFooter;
