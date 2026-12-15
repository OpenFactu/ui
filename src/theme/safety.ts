/**
 * Seguridad de los valores de un tema.
 *
 * Casi todo lo que trae un tema acaba escrito tal cual en variables CSS, y `themeToCssText` lo mete en un `<style>`
 * (SSR). Un tema importado (`themeFromJson`, `localStorage`) son datos de fuera: aquí se decide qué valores pueden
 * llegar al CSS. Puro, sin DOM.
 */
import type { ThemeIssue } from './registry';

export interface CssSafetyOptions {
  /**
   * Permite `url()` (e `image-set()`, `image()`…), que hacen que el navegador pida un recurso. Solo tiene sentido en
   * `backdrop` y `vars`, y solo para temas escritos en código: un tema importado nunca debe poder pedir nada a otro
   * servidor. Default false.
   */
  allowUrls?: boolean;
}

/**
 * Longitud máxima de un valor: sobra para una malla de degradados, una pila de fuentes o la curva `linear()` de un
 * muelle que rebota mucho (unos 3000 caracteres en el peor caso).
 */
const MAX_LENGTH = 8000;

/** Funciones de CSS que cargan un recurso externo. */
const RESOURCE_FUNCTION = /(?:^|[^\w-])(?:url|src|image|image-set|-webkit-image-set|cross-fade|-webkit-cross-fade|element|-moz-element|paint)\s*\(/i;
/** Lo que nunca tiene que ver con un valor y sí con escapar de él: código antiguo de IE, esquemas ejecutables, reglas. */
const NEVER = /expression\s*\(|javascript:|vbscript:|behavior\s*:|-moz-binding|@import|@/i;

/**
 * Por qué un valor no puede ir a una variable CSS, o `null` si puede.
 *
 * Se rechaza lo que sirve para salir del valor o del `<style>` (`<`, `{`, `}`, `;`, `\`, comentarios, saltos de línea,
 * comillas o paréntesis sin cerrar), lo que ejecuta algo (`expression(`, `javascript:`), las reglas `@` y, salvo que
 * se permita, lo que pide recursos (`url(`…).
 */
export function unsafeCssValue(value: string, { allowUrls = false }: CssSafetyOptions = {}): string | null {
  if (typeof value !== 'string') return 'no es un texto';
  if (value.length > MAX_LENGTH) return `pasa de ${MAX_LENGTH} caracteres`;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return 'lleva caracteres de control o saltos de línea';
  if (/[<>{};\\]/.test(value)) return 'lleva caracteres que no caben en un valor CSS (< > { } ; \\)';
  if (value.includes('/*') || value.includes('*/')) return 'lleva comentarios';
  if (NEVER.test(value)) return 'lleva algo ejecutable o una regla @';
  if (!allowUrls && RESOURCE_FUNCTION.test(value)) return 'carga un recurso externo (url(), image-set()…)';
  let quote = '';
  let depth = 0;
  for (const char of value) {
    if (quote) { if (char === quote) quote = ''; continue; }
    if (char === '"' || char === "'") quote = char;
    else if (char === '(') depth += 1;
    else if (char === ')' && --depth < 0) return 'cierra un paréntesis que no abrió';
  }
  if (quote) return 'deja unas comillas sin cerrar';
  if (depth) return 'deja un paréntesis sin cerrar';
  return null;
}

/** ¿Es un nombre válido de propiedad personalizada (`--algo`)? */
export const isCssVarName = (name: string): boolean => /^--[A-Za-z0-9_-]+$/.test(name);

// ── Comprobación de la forma de un tema ─────────────────────────────────

const HEX_FIELDS = new Set([
  'primary', 'accent', 'primaryHover', 'primaryFg', 'accentFg', 'line', 'line2', 'surface',
  'success', 'warning', 'danger', 'info', 'successFg', 'warningFg', 'dangerFg', 'infoFg',
  'successBg', 'warningBg', 'dangerBg', 'infoBg', 'successOn', 'warningOn', 'dangerOn', 'infoOn', 'accentOn',
  'bgApp', 'bgCard', 'bgSidebar', 'sidebarFg', 'sidebarFgMuted', 'sidebarHover', 'sidebarActive',
  'bgMuted', 'bgHover', 'fgDefault', 'fgBody', 'fgMuted', 'fgSubtle', 'borderDefault', 'borderSubtle', 'borderStrong',
]);
const SCALE_KEYS: Record<'accentScale' | 'ink', string[]> = { accentScale: ['50', '100', '500', '600', '900'], ink: ['900', '800', '700', '500', '400'] };
const ROLES = ['enter', 'exit', 'pop', 'move', 'gesture'];
const TOP_LEVEL = new Set(['mode', 'colors', 'typography', 'radius', 'shadows', 'zIndex', 'material', 'border', 'focus', 'selection', 'backdrop', 'backdropMotion', 'density', 'motion', 'vars']);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const isHex = (value: string) => /^#?(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim());

/**
 * Revisa el tipo y la seguridad de **cada** campo de un tema, sin mirar contraste ni rangos (eso lo hace
 * `validateTheme`). Devuelve errores para lo que no se puede aplicar o es peligroso: tipos que no cuadran, números no
 * finitos, enumerados desconocidos que irían tal cual al CSS, colores que no son hexadecimales y valores que
 * {@link unsafeCssValue} rechaza; y avisos para lo que se ignora (campos que no existen).
 */
export function checkThemeShape(theme: unknown, options: CssSafetyOptions = {}): ThemeIssue[] {
  const issues: ThemeIssue[] = [];
  const error = (field: string, message: string) => issues.push({ level: 'error', field, message });
  const warn = (field: string, message: string) => issues.push({ level: 'warning', field, message });

  if (!isPlainObject(theme)) { error('theme', 'Se esperaba un objeto de tema.'); return issues; }

  const object = (field: string, value: unknown): value is Record<string, unknown> => {
    if (value === undefined) return false;
    if (!isPlainObject(value)) { error(field, 'debería ser un objeto.'); return false; }
    return true;
  };
  const number = (field: string, value: unknown) => {
    if (value === undefined) return;
    if (typeof value !== 'number' || !Number.isFinite(value)) error(field, `«${String(value)}» no es un número finito.`);
  };
  const css = (field: string, value: unknown, allowUrls = false) => {
    if (value === undefined) return;
    if (typeof value !== 'string') { error(field, 'debería ser un texto.'); return; }
    const problem = unsafeCssValue(value, { allowUrls });
    if (problem) error(field, `valor rechazado: ${problem}.`);
  };
  const oneOf = (field: string, value: unknown, allowed: readonly string[]) => {
    if (value === undefined) return;
    if (typeof value !== 'string' || !allowed.includes(value)) error(field, `«${String(value)}» no es uno de: ${allowed.join(', ')}.`);
  };
  const keys = (field: string, value: Record<string, unknown>, known: readonly string[]) => {
    for (const key of Object.keys(value)) if (!known.includes(key)) warn(`${field}.${key}`, 'no existe en el tema; se ignora.');
  };

  for (const key of Object.keys(theme)) if (!TOP_LEVEL.has(key)) warn(key, 'no existe en el tema; se ignora.');

  oneOf('mode', theme.mode, ['light', 'dark']);

  if (object('colors', theme.colors)) {
    for (const [key, value] of Object.entries(theme.colors)) {
      const field = `colors.${key}`;
      if (key === 'accentScale' || key === 'ink') {
        if (!object(field, value)) continue;
        keys(field, value, SCALE_KEYS[key]);
        for (const [step, hex] of Object.entries(value)) {
          if (typeof hex !== 'string' || !isHex(hex)) error(`${field}.${step}`, `«${String(hex)}» no es un color hexadecimal válido.`);
        }
      } else if (!HEX_FIELDS.has(key)) {
        warn(field, 'no existe en el tema; se ignora.');
      } else if (value !== undefined && typeof value !== 'string') {
        error(field, `«${String(value)}» no es un color hexadecimal válido.`);
      }
      // Los textos que no son hexadecimales los marca `validateTheme` con su mensaje de siempre.
    }
  }

  if (object('typography', theme.typography)) {
    const t = theme.typography;
    keys('typography', t, ['fontFamily', 'scale', 'sans', 'display', 'mono']);
    if (t.fontFamily !== undefined && (typeof t.fontFamily !== 'string' || !/^[\w-]{1,64}$/.test(t.fontFamily))) error('typography.fontFamily', 'debería ser el id de una fuente.');
    number('typography.scale', t.scale);
    css('typography.sans', t.sans); css('typography.display', t.display); css('typography.mono', t.mono);
  }

  if (typeof theme.radius === 'string') oneOf('radius', theme.radius, ['none', 'sm', 'md', 'lg']);
  else if (object('radius', theme.radius)) {
    keys('radius', theme.radius, ['xs', 'sm', 'md', 'lg', 'full']);
    for (const [key, value] of Object.entries(theme.radius)) css(`radius.${key}`, value);
  }

  if (object('shadows', theme.shadows)) {
    keys('shadows', theme.shadows, ['sm', 'md', 'lg', 'xl', 'overlay']);
    for (const [key, value] of Object.entries(theme.shadows)) css(`shadows.${key}`, value);
  }

  if (object('zIndex', theme.zIndex)) {
    keys('zIndex', theme.zIndex, ['sticky', 'dropdown', 'overlay', 'modal', 'popover', 'toast', 'tooltip']);
    for (const [key, value] of Object.entries(theme.zIndex)) number(`zIndex.${key}`, value);
  }

  if (object('material', theme.material)) {
    const m = theme.material;
    keys('material', m, ['blur', 'alpha', 'saturate', 'border', 'highlight']);
    number('material.blur', m.blur); number('material.alpha', m.alpha); number('material.saturate', m.saturate);
    css('material.border', m.border); css('material.highlight', m.highlight);
  }

  if (object('border', theme.border)) { keys('border', theme.border, ['width']); number('border.width', theme.border.width); }

  if (object('focus', theme.focus)) {
    const f = theme.focus;
    keys('focus', f, ['width', 'offset', 'color', 'style', 'enabled']);
    number('focus.width', f.width); number('focus.offset', f.offset);
    css('focus.color', f.color); oneOf('focus.style', f.style, ['solid', 'dashed', 'dotted']);
  }

  if (object('selection', theme.selection)) {
    keys('selection', theme.selection, ['background', 'color', 'enabled']);
    css('selection.background', theme.selection.background); css('selection.color', theme.selection.color);
  }

  css('backdrop', theme.backdrop, options.allowUrls);
  oneOf('backdropMotion', theme.backdropMotion, ['none', 'drift']);

  if (typeof theme.density !== 'string') number('density', theme.density);

  if (object('motion', theme.motion)) {
    const m = theme.motion;
    keys('motion', m, ['speed', 'easing', 'character', 'springs', 'stagger', 'enterScale', 'enterBlur']);
    if (typeof m.speed !== 'string') number('motion.speed', m.speed);
    css('motion.easing', m.easing);
    if (m.character !== undefined && typeof m.character !== 'string') error('motion.character', 'debería ser un texto.');
    number('motion.stagger', m.stagger); number('motion.enterScale', m.enterScale); number('motion.enterBlur', m.enterBlur);
    if (object('motion.springs', m.springs)) {
      keys('motion.springs', m.springs, ROLES);
      for (const [role, spring] of Object.entries(m.springs)) {
        if (spring === undefined || typeof spring === 'string') continue;
        if (!object(`motion.springs.${role}`, spring)) continue;
        for (const [key, value] of Object.entries(spring)) {
          if (!['stiffness', 'damping', 'mass', 'duration', 'bounce'].includes(key)) warn(`motion.springs.${role}.${key}`, 'no existe en un muelle; se ignora.');
          else number(`motion.springs.${role}.${key}`, value);
        }
        if (!('stiffness' in spring) && !('duration' in spring)) error(`motion.springs.${role}`, 'un muelle necesita `stiffness` y `damping`, o `duration`.');
        else if ('stiffness' in spring && !('damping' in spring)) error(`motion.springs.${role}`, 'falta `damping`.');
      }
    }
  }

  if (object('vars', theme.vars)) {
    for (const [key, value] of Object.entries(theme.vars)) {
      const name = key.startsWith('--') ? key : `--${key}`;
      if (!isCssVarName(name)) { error(`vars.${key}`, 'no es un nombre de variable CSS válido.'); continue; }
      if (typeof value === 'number') number(`vars.${key}`, value);
      else css(`vars.${key}`, value, options.allowUrls);
    }
  }

  return issues;
}
