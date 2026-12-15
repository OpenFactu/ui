import type { ResolvedTheme, ThemeInput } from './types';
import { THEME_PRESETS, type ThemePreset } from './presets';
import { isGlassTheme, resolveTheme } from './tokens';
import { contrastRatio, hexToRgb, isValidHex, normalizeHex } from './derive';
import { MOTION_CHARACTERS, MOTION_ROLES, SPRING_PRESETS, resolveSpring } from '../motion/presets';
import { dampingRatio, minDamping } from '../motion/spring';
import { checkThemeShape, isCssVarName, unsafeCssValue, type CssSafetyOptions } from './safety';

/**
 * Registro de temas y tokens.
 *
 * Los temas integrados son solo la semilla: un plugin puede aportar los suyos
 * en tiempo de ejecución sin tocar la librería ni recompilar nada.
 *
 * ```ts
 * const baja = registerThemePreset({
 *   id: 'acme-corporativo',
 *   label: 'Acme corporativo',
 *   description: 'Azul de marca sobre fondo claro.',
 *   theme: { mode: 'light', colors: { primary: '#123456', accent: '#0aa' } },
 * }, { source: 'plugin-acme' });
 *
 * baja(); // al desactivar el plugin
 * ```
 */

export interface RegisteredThemePreset extends ThemePreset {
  /** Quién lo aportó. Los integrados llevan 'builtin'. */
  source: string;
}

type Listener = () => void;

/**
 * Por id, una pila: el último registrado manda y, al darlo de baja, vuelve el anterior. Cada baja quita solo su propio
 * registro, de modo que si otro plugin lo sustituyó (`replace`), quitar el primero no se lleva el del segundo.
 */
const registered = new Map<string, RegisteredThemePreset[]>();
const listeners = new Set<Listener>();

/** Tokens extra por espacio de nombres (también una pila por nombre), para que un plugin pueda quitar los suyos. */
interface TokenEntry { vars: Record<string, string> }
const tokenNamespaces = new Map<string, TokenEntry[]>();

/** Quita `entry` de la pila `key` de `map`. Devuelve si estaba. */
function removeFromStack<T>(map: Map<string, T[]>, key: string, entry: T): boolean {
  const stack = map.get(key);
  if (!stack?.includes(entry)) return false;
  const kept = stack.filter((item) => item !== entry);
  if (kept.length) map.set(key, kept); else map.delete(key);
  return true;
}

/**
 * Instantánea cacheada del catálogo.
 *
 * `useSyncExternalStore` compara la instantánea con `Object.is` después de cada
 * render: si se construyera el array al vuelo en cada llamada, nunca coincidiría
 * consigo misma y React repintaría en bucle hasta reventar («Maximum update
 * depth exceeded»). Se invalida solo cuando el registro cambia de verdad.
 */
let presetsSnapshot: RegisteredThemePreset[] | null = null;
let tokensSnapshot: Record<string, string> | null = null;

/** Invalida solo la instantánea de lo que ha cambiado: registrar un tema no debe obligar a volver a aplicar los tokens. */
function notify(what: 'presets' | 'tokens' = 'presets'): void {
  if (what === 'presets') presetsSnapshot = null; else tokensSnapshot = null;
  for (const listener of [...listeners]) listener();
}

export interface RegisterThemeOptions {
  /** Identificador de quien registra; sirve para dar de baja en bloque. */
  source?: string;
  /**
   * Sustituye un id ya registrado en lugar de avisar. Default false. El sustituido no se pierde: vuelve cuando se da de
   * baja el nuevo.
   */
  replace?: boolean;
  /**
   * Admite `url()` en `backdrop` y `vars` (el navegador pedirá ese recurso). Default false: un tema que lo lleve no se
   * registra. Actívalo solo para temas escritos en tu código, nunca para uno importado.
   */
  allowUrls?: boolean;
}

/**
 * Añade un tema al catálogo. Devuelve la función de baja, para poder llamarla
 * al desactivar el plugin.
 */
export function registerThemePreset(
  preset: ThemePreset,
  { source = 'plugin', replace = false, allowUrls = false }: RegisterThemeOptions = {},
): () => void {
  if (THEME_PRESETS.some((p) => p.id === preset.id)) {
    console.warn(
      `[openfactu/ui] El tema «${preset.id}» choca con uno integrado; usa otro id.`,
    );
    return () => {};
  }
  if (registered.has(preset.id) && !replace) {
    console.warn(`[openfactu/ui] El tema «${preset.id}» ya estaba registrado; se ignora.`);
    return () => {};
  }

  const report = validateTheme(preset.theme, { allowUrls });
  for (const issue of report.issues) {
    if (issue.level === 'error') {
      console.error(`[openfactu/ui] Tema «${preset.id}»: ${issue.message}`);
    } else {
      console.warn(`[openfactu/ui] Tema «${preset.id}»: ${issue.message}`);
    }
  }
  if (!report.ok) return () => {};

  const entry: RegisteredThemePreset = { ...preset, source };
  registered.set(preset.id, [...(registered.get(preset.id) ?? []), entry]);
  notify();
  // Quita solo este registro: si otro lo sustituyó después, el suyo se queda.
  return () => { if (removeFromStack(registered, preset.id, entry)) notify(); };
}

/** Da de baja un id entero (todos sus registros). Para quitar solo el tuyo, usa la función que devuelve el registro. */
export function unregisterThemePreset(id: string): void {
  if (registered.delete(id)) notify();
}

/** Da de baja de golpe todo lo aportado por una misma fuente; si tapaba a otro registro del mismo id, vuelve ese. */
export function unregisterThemeSource(source: string): void {
  let changed = false;
  for (const [id, stack] of [...registered]) {
    const kept = stack.filter((preset) => preset.source !== source);
    if (kept.length === stack.length) continue;
    changed = true;
    if (kept.length) registered.set(id, kept); else registered.delete(id);
  }
  if (changed) notify();
}

/** Catálogo completo: primero los integrados, después los registrados. */
export function getThemePresets(): RegisteredThemePreset[] {
  if (!presetsSnapshot) {
    presetsSnapshot = [
      ...THEME_PRESETS.map((p) => ({ ...p, source: 'builtin' })),
      ...[...registered.values()].map((stack) => stack[stack.length - 1]),
    ];
  }
  return presetsSnapshot;
}

export function getThemePreset(id: string): RegisteredThemePreset | undefined {
  return getThemePresets().find((p) => p.id === id);
}

/** Avisa cuando entra o sale un tema o un token, para repintar el selector o volver a aplicar el tema. */
export function subscribeThemePresets(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// ── Tokens aportados por plugins ────────────────────────────────────────

/**
 * Registra variables CSS propias de un plugin. Se aplican después de las de la
 * librería, así que también sirven para sobreescribir un token concreto.
 *
 * ```ts
 * registerTokens('plugin-acme', { '--acme-sidebar-width': '280px' });
 * ```
 */
export function registerTokens(
  namespace: string,
  vars: Record<string, string | number>,
): () => void {
  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(vars)) {
    const name = key.startsWith('--') ? key : `--${key}`;
    // Son de código (un plugin), así que `url()` vale; lo que saldría del valor o del `<style>`, no.
    const problem = !isCssVarName(name) ? 'no es un nombre de variable CSS válido'
      : typeof value === 'number' && !Number.isFinite(value) ? 'no es un número finito'
      : unsafeCssValue(String(value), { allowUrls: true });
    if (problem) { console.warn(`[openfactu/ui] Tokens «${namespace}»: se omite «${key}» (${problem}).`); continue; }
    normalized[name] = String(value);
  }
  const entry: TokenEntry = { vars: normalized };
  tokenNamespaces.set(namespace, [...(tokenNamespaces.get(namespace) ?? []), entry]);
  notify('tokens');
  // Quita solo este registro: si el mismo espacio se volvió a registrar después, el nuevo sigue.
  return () => { if (removeFromStack(tokenNamespaces, namespace, entry)) notify('tokens'); };
}

/** Quita un espacio de nombres entero (todos sus registros). */
export function unregisterTokens(namespace: string): void {
  if (tokenNamespaces.delete(namespace)) notify('tokens');
}

/**
 * Todos los tokens registrados, ya mezclados (de cada espacio, el último registro). Lo consume `applyTheme`; la
 * instantánea solo cambia cuando cambia el registro, así que sirve para `useSyncExternalStore` con
 * {@link subscribeThemePresets}.
 */
export function getRegisteredTokens(): Record<string, string> {
  if (!tokensSnapshot) {
    const out: Record<string, string> = {};
    for (const stack of tokenNamespaces.values()) Object.assign(out, stack[stack.length - 1].vars);
    tokensSnapshot = out;
  }
  return tokensSnapshot;
}

// ── Validación ──────────────────────────────────────────────────────────

export interface ThemeIssue {
  level: 'error' | 'warning';
  field: string;
  message: string;
}

export interface ThemeValidation {
  ok: boolean;
  issues: ThemeIssue[];
  resolved?: ResolvedTheme;
}

/** Contraste mínimo del texto sobre su fondo (WCAG AA para texto normal). */
const MIN_TEXT_CONTRAST = 4.5;
/** Mínimo para elementos no textuales, como bordes o marcas. */
const MIN_UI_CONTRAST = 3;

/**
 * Comprueba que un tema es aplicable, seguro y que se va a poder leer.
 *
 * Son error (el tema no se registra ni se importa): los colores mal formados, los tipos que no cuadran (un texto donde
 * va un número, números no finitos, enumerados desconocidos que irían tal cual al CSS) y cualquier valor que pueda
 * salir de su variable CSS o de un `<style>` (`<`, `{`, `}`, `;`, `\`, `expression(`, `@import`…) o pedir un recurso
 * (`url()`, salvo `options.allowUrls` en `backdrop` y `vars`). Los problemas de contraste y los valores fuera de rango
 * son aviso, porque a veces son deliberados y al resolver se acotan.
 */
export function validateTheme(theme: ThemeInput, options: CssSafetyOptions = {}): ThemeValidation {
  const issues: ThemeIssue[] = checkThemeShape(theme, options);
  if (issues.some((i) => i.level === 'error')) return { ok: false, issues };
  const colors = theme.colors ?? {};

  for (const [field, value] of Object.entries(colors)) {
    if (typeof value !== 'string') continue;
    if (!isValidHex(normalizeHex(value))) {
      issues.push({
        level: 'error',
        field: `colors.${field}`,
        message: `«${value}» no es un color hexadecimal válido.`,
      });
    }
  }
  if (issues.some((i) => i.level === 'error')) return { ok: false, issues };

  if (!colors.primary || !colors.accent) {
    issues.push({
      level: 'error',
      field: 'colors',
      message: 'Faltan `primary` y/o `accent`, que son los dos únicos obligatorios.',
    });
    return { ok: false, issues };
  }

  const resolved = resolveTheme(theme);
  const pair = (fg: string, bg: string) => contrastRatio(hexToRgb(fg), hexToRgb(bg));

  const checks: Array<[string, number, number, string]> = [
    ['colors.fgDefault', pair(resolved.colors.fgDefault, resolved.colors.bgCard), MIN_TEXT_CONTRAST, 'el texto principal sobre las tarjetas'],
    ['colors.fgBody', pair(resolved.colors.fgBody, resolved.colors.bgCard), MIN_TEXT_CONTRAST, 'el texto corriente sobre las tarjetas'],
    ['colors.fgSubtle', pair(resolved.colors.fgSubtle, resolved.colors.bgCard), MIN_TEXT_CONTRAST, 'el texto atenuado sobre las tarjetas'],
    ['colors.accentFg', pair(resolved.colors.accentFg, resolved.colors.accent), MIN_TEXT_CONTRAST, 'el texto sobre el color de acento'],
    ['colors.primaryFg', pair(resolved.colors.primaryFg, resolved.colors.primary), MIN_TEXT_CONTRAST, 'el texto sobre el color primario'],
    ['colors.borderDefault', pair(resolved.colors.borderDefault, resolved.colors.bgCard), 1.15, 'los bordes sobre las tarjetas'],
    ['colors.accent', pair(resolved.colors.accent, resolved.colors.bgCard), MIN_UI_CONTRAST, 'el acento sobre las tarjetas'],
  ];

  for (const [field, ratio, min, what] of checks) {
    if (ratio < min) {
      issues.push({
        level: 'warning',
        field,
        message: `${what} queda en ${ratio.toFixed(2)}:1, por debajo de ${min}:1.`,
      });
    }
  }

  // Densidad, movimiento, texto y material: los valores fuera de rango se acotan al resolver; aquí se avisa.
  const range = (field: string, value: unknown, min: number, max: number) => {
    if (typeof value === 'number' && (value < min || value > max)) {
      issues.push({ level: 'warning', field, message: `${value} queda fuera de ${min}–${max}; se ajustará.` });
    }
  };
  range('material.blur', theme.material?.blur, 0, 80);
  range('material.alpha', theme.material?.alpha, 0.05, 1);
  range('material.saturate', theme.material?.saturate, 0.5, 3);
  range('density', theme.density, 0.6, 1.6);
  range('motion.speed', theme.motion?.speed, 0, 4);
  range('motion.stagger', theme.motion?.stagger, 0, 200);
  range('motion.enterScale', theme.motion?.enterScale, 0.6, 1);
  range('motion.enterBlur', theme.motion?.enterBlur, 0, 24);
  if (theme.motion?.character && !(theme.motion.character in MOTION_CHARACTERS)) {
    issues.push({ level: 'warning', field: 'motion.character', message: `«${theme.motion.character}» no es un carácter conocido (${Object.keys(MOTION_CHARACTERS).join(', ')}); se usará el actual.` });
  }
  for (const role of MOTION_ROLES) {
    const input = theme.motion?.springs?.[role];
    if (input === undefined) continue;
    if (typeof input === 'string' && !(input in SPRING_PRESETS)) { issues.push({ level: 'warning', field: `motion.springs.${role}`, message: `«${input}» no es un preset de muelle (${Object.keys(SPRING_PRESETS).join(', ')}).` }); continue; }
    const physics = resolveSpring(input);
    const ratio = dampingRatio(physics);
    if (physics.damping < minDamping(physics.mass)) {
      // Con amortiguación 0 (o casi) no se pararía nunca: se acota al mínimo que lo deja quieto en 10 s.
      issues.push({ level: 'warning', field: `motion.springs.${role}`, message: `una amortiguación de ${physics.damping} no deja que el muelle se pare; se subirá a ${minDamping(physics.mass).toFixed(2)}.` });
    } else if (physics.stiffness < 1 || physics.stiffness > 2000 || physics.damping > 200 || physics.mass < 0.1 || physics.mass > 20) {
      issues.push({ level: 'warning', field: `motion.springs.${role}`, message: 'rigidez, amortiguación o masa fuera de lo razonable (1–2000, 0–200, 0,1–20); el movimiento puede verse roto.' });
    } else if (ratio < 0.15) {
      issues.push({ level: 'warning', field: `motion.springs.${role}`, message: `rebota demasiado (razón de amortiguación ${ratio.toFixed(2)}): tardará mucho en quedarse quieto.` });
    }
  }
  range('typography.scale', theme.typography?.scale, 0.8, 1.4);

  if (isGlassTheme(resolved)) {
    if (resolved.backdrop === 'none') {
      issues.push({ level: 'warning', field: 'backdrop', message: 'Un tema de cristal sin `backdrop` no tiene nada que difuminar y se verá como uno plano.' });
    } else {
      // Peor caso: la superficie translúcida sobre cada color del fondo. Es una estimación
      // (los degradados se miden por sus colores hexadecimales), pero atrapa el error típico
      // de poner texto oscuro sobre un fondo vivo.
      const surface = hexToRgb(resolved.colors.bgCard);
      const text = hexToRgb(resolved.colors.fgDefault);
      const alpha = resolved.material.alpha;
      const worst = (resolved.backdrop.match(/#[0-9a-f]{6}|#[0-9a-f]{3}/gi) ?? []).reduce<number>((min, hex) => {
        const behind = hexToRgb(normalizeHex(hex));
        const mixed = surface.map((channel, i) => Math.round(channel * alpha + behind[i] * (1 - alpha))) as [number, number, number];
        return Math.min(min, contrastRatio(text, mixed));
      }, Infinity);
      if (worst < MIN_TEXT_CONTRAST) {
        issues.push({ level: 'warning', field: 'material.alpha', message: `el texto principal sobre el cristal queda en ${worst.toFixed(2)}:1 en la zona más clara/viva del fondo, por debajo de ${MIN_TEXT_CONTRAST}:1. Sube \`alpha\` u oscurece el fondo.` });
      }
    }
  }

  return { ok: true, issues, resolved };
}
