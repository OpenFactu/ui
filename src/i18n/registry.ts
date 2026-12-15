/**
 * Catálogos de textos por idioma. La librería trae el español (`esMessages`); cualquier otro idioma, o un cambio de
 * unos pocos textos, se registra aquí o se pasa a `I18nProvider`. Lo que un catálogo no trae sale del idioma base
 * (`fr` para `fr-CA`) y, si tampoco, del español.
 *
 * ```ts
 * const baja = registerTranslations('en', { common: { close: 'Close' } }, { source: 'mi-app' });
 * baja(); // lo quita
 * ```
 */
import { esMessages, type Messages } from './messages';
import { isPlural, messageVariables } from './format';
import type { DeepPartial, MessageValue } from './types';

interface Entry { locale: string; messages: DeepPartial<Messages>; source: string }
const entries: Entry[] = [];
const listeners = new Set<() => void>();
let version = 0;
let defaultLocale = 'es';
const resolved = new Map<string, Messages>();
const notify = () => { version++; resolved.clear(); listeners.forEach((listener) => listener()); };

export function subscribeTranslations(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export const getTranslationsVersion = () => version;

const norm = (locale: string) => locale.trim().toLowerCase().replace(/_/g, '-');
const baseOf = (locale: string) => norm(locale).split('-')[0];

const isLeaf = (value: unknown): value is MessageValue => typeof value === 'string' || Array.isArray(value) || isPlural(value);

/** Forma de un valor del catálogo. `invalid` es lo que ningún componente sabría pintar (`null`, números, listas con huecos…). */
type Shape = 'text' | 'plural' | 'list' | 'group' | 'invalid';
function shapeOf(value: unknown): Shape {
  if (typeof value === 'string') return 'text';
  if (Array.isArray(value)) return value.every((item) => typeof item === 'string') ? 'list' : 'invalid';
  if (isPlural(value)) return Object.values(value).every((form) => typeof form === 'string') ? 'plural' : 'invalid';
  if (value && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto === Object.prototype || proto === null) return 'group';
  }
  return 'invalid';
}

/**
 * ¿Se puede poner `value` donde hoy está `current`? Tiene que ser de la misma forma (texto por texto, plural por plural
 * —con `other`— o un texto en su lugar, lista por lista de la misma longitud): un `null`, un plural sin `other` o un objeto donde había un texto
 * romperían el componente que lo pinta. Sin `current` (una clave que el catálogo no conoce) vale cualquier hoja bien
 * formada.
 */
function fits(current: unknown, value: unknown): boolean {
  const want = current === undefined ? undefined : shapeOf(current);
  const got = shapeOf(value);
  if (got === 'invalid' || got === 'group') return false;
  if (want === undefined) return true;
  // Un idioma sin plurales (japonés, chino) escribe un solo texto donde el español tiene `{ one, other }`.
  if (want === 'plural' && got === 'text') return true;
  if (want !== got) return false;
  return got !== 'list' || (value as unknown[]).length === (current as unknown[]).length;
}

/**
 * Funde `over` sobre `base` hoja a hoja; no toca ninguno de los dos. Lo que no tiene la forma del valor que sustituye
 * se descarta (avisa `validateTranslations`), así el texto sale del idioma de respaldo en vez de romper la interfaz.
 */
export function mergeMessages<T>(base: T, over: DeepPartial<T> | undefined): T {
  if (!over || shapeOf(over) !== 'group') return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [key, value] of Object.entries(over as Record<string, unknown>)) {
    if (value === undefined) continue;
    const current = out[key];
    if (shapeOf(value) === 'group' && (current === undefined || shapeOf(current) === 'group')) {
      out[key] = mergeMessages((current ?? {}) as never, value as never);
    } else if (fits(current, value)) {
      out[key] = value;
    }
  }
  return out as T;
}

const describe = (ref: unknown): string =>
  Array.isArray(ref) ? `una lista de ${ref.length} textos` : isPlural(ref) ? 'un plural con «other»' : 'un texto';

/**
 * Avisos sobre un catálogo: claves que no existen, `{variables}` distintas de las del español, plurales sin `other` y
 * valores con otra forma que el original (que `mergeMessages` descarta).
 */
export function validateTranslations(messages: DeepPartial<Messages>, label = 'catálogo'): string[] {
  const issues: string[] = [];
  const walk = (over: unknown, base: unknown, path: string) => {
    if (!over || typeof over !== 'object' || Array.isArray(over)) return;
    for (const [key, value] of Object.entries(over as Record<string, unknown>)) {
      const at = path ? `${path}.${key}` : key;
      const ref = (base as Record<string, unknown> | undefined)?.[key];
      if (ref === undefined) { issues.push(`«${at}» no existe en el catálogo`); continue; }
      if (isLeaf(ref)) {
        if (isPlural(ref) && shapeOf(value) === 'group') { issues.push(`«${at}»: un plural necesita la forma «other»; se usará el original`); continue; }
        if (!fits(ref, value)) { issues.push(`«${at}» debería ser ${describe(ref)}; se usará el original`); continue; }
        const want = messageVariables(ref).join(','); const got = messageVariables(value as MessageValue).join(',');
        if (want !== got) issues.push(`«${at}» usa {${got}} y el original {${want}}`);
      } else if (shapeOf(value) !== 'group') {
        issues.push(`«${at}» debería ser un grupo de textos; se usará el original`);
      } else {
        walk(value, ref, at);
      }
    }
  };
  walk(messages, esMessages, '');
  if (issues.length) for (const issue of issues) console.warn(`[openfactu/ui] Traducciones (${label}): ${issue}.`);
  return issues;
}

/**
 * Registra textos para un idioma (`'en'`, `'pt-BR'`…). Se pueden registrar varios para el mismo idioma: el último
 * gana. Devuelve la función que lo quita.
 */
export function registerTranslations(locale: string, messages: DeepPartial<Messages>, options: { source?: string } = {}): () => void {
  const entry: Entry = { locale: norm(locale), messages, source: options.source ?? 'app' };
  validateTranslations(messages, `${locale}, ${entry.source}`);
  entries.push(entry); notify();
  return () => { const index = entries.indexOf(entry); if (index >= 0) { entries.splice(index, 1); notify(); } };
}

/** Quita de golpe todo lo registrado por una misma fuente. */
export function unregisterTranslationSource(source: string) {
  let changed = false;
  for (let index = entries.length - 1; index >= 0; index--) if (entries[index].source === source) { entries.splice(index, 1); changed = true; }
  if (changed) notify();
}

/** Idiomas con algún catálogo registrado. */
export const getRegisteredLocales = (): string[] => [...new Set(entries.map((entry) => entry.locale))];

/** Idioma que usan los componentes sin `I18nProvider` alrededor. Por defecto, `es`. */
export function setDefaultTranslationLocale(locale: string) { if (norm(locale) !== defaultLocale) { defaultLocale = norm(locale); notify(); } }
export const getDefaultTranslationLocale = () => defaultLocale;

/** Catálogo completo de un idioma: español ← idioma base ← idioma exacto (en el orden en que se registraron). */
export function getMessages(locale: string = defaultLocale): Messages {
  const key = norm(locale);
  let messages = resolved.get(key);
  if (!messages) {
    messages = esMessages as Messages;
    const base = baseOf(key);
    for (const entry of entries) if (entry.locale === base && base !== key) messages = mergeMessages<Messages>(messages, entry.messages);
    for (const entry of entries) if (entry.locale === key) messages = mergeMessages<Messages>(messages, entry.messages);
    resolved.set(key, messages);
  }
  return messages;
}

/** El catálogo español como objeto plano (copia), para pasárselo a quien traduzca (por ejemplo, en un JSON). */
export const translationTemplate = (): Messages => JSON.parse(JSON.stringify(esMessages));

/** Identidad con tipos: para escribir un catálogo en TypeScript con autocompletado y comprobación de claves. */
export const defineTranslations = (messages: DeepPartial<Messages>): DeepPartial<Messages> => messages;
