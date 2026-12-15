/** Rellenar un texto del catálogo: `{variables}` y plurales. Puro. */
import type { MessageValue, MessageVars, PluralMessage } from './types';

const pluralRules = new Map<string, Intl.PluralRules>();

/** `Intl.PluralRules` reutilizado por idioma (si el idioma no existe, el de `es`). */
export function getPluralRules(lang: string): Intl.PluralRules {
  let rules = pluralRules.get(lang);
  if (!rules) {
    try { rules = new Intl.PluralRules(lang); } catch { rules = new Intl.PluralRules('es'); }
    pluralRules.set(lang, rules);
  }
  return rules;
}

export const isPlural = (value: unknown): value is PluralMessage =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && typeof (value as PluralMessage).other === 'string';

/** Elige la forma de un plural para `count`. Una forma que no sea texto cae en `other`. */
export function pickPlural(value: PluralMessage, count: number, lang = 'es'): string {
  if (count === 0 && typeof value.zero === 'string') return value.zero;
  const form = getPluralRules(lang).select(Number.isFinite(count) ? count : 0) as keyof PluralMessage;
  const text = value[form];
  return typeof text === 'string' ? text : value.other;
}

const warned = new Set<string>();

/**
 * Rellena un valor del catálogo. Un plural usa `vars.count` y cambia `#` por él; `{nombre}` se cambia por
 * `vars.nombre`. Una variable que falta se deja tal cual (y avisa una vez), para que se note sin romper la interfaz.
 * Un valor que no es texto, plural ni lista (un `null` o un objeto que llega por prop) da `''` en vez de lanzar.
 */
export function formatMessage(value: MessageValue | undefined, vars?: MessageVars, lang = 'es'): string {
  if (value === undefined || value === null) return '';
  if (Array.isArray(value)) return value.filter((item) => typeof item === 'string' || typeof item === 'number').join(', ');
  let text: string;
  if (typeof value === 'string') {
    text = value;
  } else if (isPlural(value)) {
    const count = Number(vars?.count ?? 0);
    text = pickPlural(value, count, lang).replace(/#/g, String(vars?.count ?? count));
  } else if (typeof value === 'number') {
    text = String(value);
  } else {
    return '';
  }
  if (!text.includes('{')) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => {
    const v = vars?.[name];
    if (v === undefined) {
      if (!warned.has(text)) { warned.add(text); console.warn(`[openfactu/ui] Falta la variable «${name}» en «${text}».`); }
      return match;
    }
    return String(v);
  });
}

/** Nombres de `{variables}` de un valor (en todas sus formas si es plural). */
export function messageVariables(value: MessageValue): string[] {
  const texts = typeof value === 'string' ? [value] : Array.isArray(value) || !value || typeof value !== 'object' ? [] : Object.values(value).filter((v): v is string => typeof v === 'string');
  const names = new Set<string>();
  for (const t of texts) for (const m of t.matchAll(/\{(\w+)\}/g)) names.add(m[1]);
  return [...names].sort();
}
