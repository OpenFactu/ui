import * as React from 'react';
import type { ResolvedTheme, ThemeInput, ThemeMode } from '../theme/types';
import { resolveTheme, themeToCssVars } from '../theme/tokens';
import { applyTheme } from '../theme/applyTheme';
import { detectPreset } from '../theme/presets';
import { getThemePreset, getRegisteredTokens, subscribeThemePresets } from '../theme/registry';
import { checkThemeShape } from '../theme/safety';

export interface ThemeContextValue {
  theme: ResolvedTheme;
  setTheme: (patch: ThemeInput | ((prev: ResolvedTheme) => ThemeInput)) => void;
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
  applyPreset: (presetId: string) => void;
  /** Id del preset activo, o `null` si el tema es a medida. */
  activePresetId: string | null;
  /** Mapa `--variable` → valor del tema actual. */
  cssVars: Record<string, string>;
}

const ThemeCtx = React.createContext<ThemeContextValue | null>(null);

export interface ThemeProviderProps {
  /**
   * Tema controlado. Si se pasa, manda sobre el estado interno: los setters del contexto (`setTheme`, `setMode`,
   * `toggleMode`, `applyPreset`) no lo cambian por su cuenta, sino que piden el cambio con `onThemeChange` y el padre
   * decide (`<ThemeProvider theme={t} onThemeChange={(_, next) => setT(next)}>`).
   */
  theme?: ThemeInput;
  /** Tema inicial cuando no está controlado. */
  defaultTheme?: ThemeInput;
  /**
   * Avisa de un cambio de tema. Recibe el tema resuelto y la entrada (`ThemeInput`) que lo produce: esa es la que hay
   * que guardar para controlar el provider.
   *
   * - **No controlado**: se llama cada vez que cambia el tema aplicado, también al montar (como siempre).
   * - **Controlado** (`theme`): solo cuando se pide un cambio desde el contexto, con la entrada siguiente ya fundida.
   *   Nunca devuelve el `theme` que llega por prop, así que pasar el resultado al estado del padre no entra en bucle.
   *   Guardar el `ResolvedTheme` del primer argumento también sirve: resuelto otra vez da lo mismo.
   */
  onThemeChange?: (theme: ResolvedTheme, input: ThemeInput) => void;
  /** Dónde escribir las variables. Default `document.documentElement`. */
  target?: HTMLElement | null | (() => HTMLElement | null);
  applyDarkClass?: boolean;
  injectFontLink?: boolean;
  /** Clave de localStorage donde persistir. `false` (default) no persiste. */
  storageKey?: string | false;
  children: React.ReactNode;
}

/**
 * Lo guardado en `localStorage` lo escribió este mismo provider con un tema de la app, así que `url()` vale (un preset
 * con `backdrop: url(…)` aplicado desde código debe sobrevivir a la recarga). Aun así se comprueba tipo y seguridad:
 * si lleva algo que podría salir del CSS, se avisa y se parte del tema por defecto.
 */
function readStored(storageKey: string | false): ThemeInput | null {
  if (!storageKey || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const errors = checkThemeShape(parsed, { allowUrls: true }).filter((issue) => issue.level === 'error');
    if (!errors.length) return parsed as ThemeInput;
    console.warn(`[openfactu/ui] Se ignora el tema guardado en «${storageKey}»: ${errors.map((issue) => `${issue.field} ${issue.message}`).join(' ')}`);
    return null;
  } catch {
    return null;
  }
}

/** Funde un parche sobre una entrada: el parche gana campo a campo y los colores se mezclan. */
function mergeInput(prev: ThemeInput, patch: ThemeInput): ThemeInput {
  return { ...prev, ...patch, colors: { ...prev.colors, ...patch.colors } };
}

/**
 * Provider opcional del tema.
 *
 * Los componentes de la librería leen variables CSS, nunca este contexto, así
 * que montarlo no es obligatorio: sirve para quien quiera manejar el tema con
 * estado de React en lugar de llamar a `applyTheme()` por su cuenta.
 *
 * Vuelve a aplicar el tema cuando un plugin registra o quita tokens (`registerTokens`).
 */
export const ThemeProvider: React.FC<ThemeProviderProps> = ({
  theme: controlled,
  defaultTheme,
  onThemeChange,
  target,
  applyDarkClass = true,
  injectFontLink = true,
  storageKey = false,
  children,
}) => {
  const [internal, setInternal] = React.useState<ThemeInput>(
    () => readStored(storageKey) ?? defaultTheme ?? {},
  );
  const isControlled = controlled !== undefined;
  const input = controlled ?? internal;
  const resolved = React.useMemo(() => resolveTheme(input), [input]);
  // Los tokens de plugins entran en `applyTheme`: si cambian, hay que volver a aplicar.
  const tokens = React.useSyncExternalStore(subscribeThemePresets, getRegisteredTokens, getRegisteredTokens);

  // El callback y la entrada más reciente van por ref: un `onThemeChange` en línea no debe volver a disparar el
  // efecto en cada render del padre, y dos setters seguidos en controlado deben componerse.
  const callback = React.useRef(onThemeChange);
  callback.current = onThemeChange;
  const latest = React.useRef({ input, isControlled });
  latest.current = { input, isControlled };

  // useLayoutEffect: las variables tienen que estar escritas antes del pintado
  // para que no se vea un fogonazo con el tema anterior.
  React.useLayoutEffect(() => {
    const el = typeof target === 'function' ? target() : target;
    applyTheme(resolved, el ?? undefined, { applyDarkClass, injectFontLink });
  }, [resolved, target, applyDarkClass, injectFontLink, tokens]);

  React.useEffect(() => {
    if (!storageKey || typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(input));
    } catch {
      /* almacenamiento lleno o bloqueado: el tema ya está aplicado igualmente */
    }
  }, [storageKey, input]);

  // No controlado: avisa de cada tema aplicado (también al montar), como hasta ahora. Controlado: nunca desde aquí.
  React.useLayoutEffect(() => {
    if (!isControlled) callback.current?.(resolved, input);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolved]);

  const setTheme = React.useCallback<ThemeContextValue['setTheme']>((patch) => {
    const compute = (prev: ThemeInput) => mergeInput(prev, typeof patch === 'function' ? patch(resolveTheme(prev)) : patch);
    if (latest.current.isControlled) {
      const next = compute(latest.current.input);
      latest.current = { ...latest.current, input: next };
      callback.current?.(resolveTheme(next), next);
      return;
    }
    setInternal(compute);
  }, []);

  const value = React.useMemo<ThemeContextValue>(() => ({
    theme: resolved,
    setTheme,
    mode: resolved.mode,
    setMode: (mode) => setTheme({ mode }),
    toggleMode: () => setTheme((prev) => ({ mode: prev.mode === 'dark' ? 'light' : 'dark' })),
    applyPreset: (presetId) => {
      // Busca en el registro, no en la lista fija: así también sirve para
      // los temas que aporte un plugin.
      const preset = getThemePreset(presetId);
      if (preset) setTheme(preset.theme);
    },
    activePresetId: detectPreset(resolved),
    cssVars: { ...themeToCssVars(resolved), ...tokens },
  }), [resolved, setTheme, tokens]);

  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
};

/** Lanza si no hay `ThemeProvider` por encima. */
export function useTheme(): ThemeContextValue {
  const ctx = React.useContext(ThemeCtx);
  if (!ctx) throw new Error('useTheme debe usarse dentro de <ThemeProvider>');
  return ctx;
}

/** Devuelve `null` en lugar de lanzar cuando no hay provider. */
export function useThemeOptional(): ThemeContextValue | null {
  return React.useContext(ThemeCtx);
}

/**
 * Alias de {@link ThemeProvider} y {@link useTheme} con prefijo, para
 * aplicaciones que ya tienen su propio `ThemeProvider`/`useTheme` y necesitan
 * importar los dos en el mismo fichero durante una migración.
 */
export const UiThemeProvider = ThemeProvider;
export const useUiTheme = useTheme;
