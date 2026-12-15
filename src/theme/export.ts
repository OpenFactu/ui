import type { ThemeInput } from './types';
import { validateTheme, type ThemeIssue } from './registry';
import { checkThemeShape } from './safety';

/** Quita lo vacío para que lo exportado sea solo lo que el tema define de verdad. */
function prune(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(prune);
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .map(([key, item]) => [key, prune(item)] as const)
      .filter(([, item]) => item !== undefined && !(item && typeof item === 'object' && !Array.isArray(item) && !Object.keys(item).length));
    return entries.length ? Object.fromEntries(entries) : undefined;
  }
  return value === '' ? undefined : value;
}

/** El tema como JSON legible, listo para guardar o compartir. */
export function themeToJson(theme: ThemeInput): string {
  return JSON.stringify(prune(theme) ?? {}, null, 2);
}

export interface ThemeImport { theme?: ThemeInput; issues: ThemeIssue[] }
/**
 * Lee un tema exportado con {@link themeToJson}. Solo acepta datos: nunca ejecuta
 * nada, y devuelve los avisos de `validateTheme` para enseñarlos en la interfaz.
 *
 * El texto viene de fuera, así que se valida sin `allowUrls`: un valor que pida un
 * recurso (`url()`), que pueda salir de su variable CSS o del `<style>` (`}`, `<`,
 * `;`…) o que no sea del tipo esperado es un error y no se devuelve `theme`.
 */
export function themeFromJson(text: string): ThemeImport {
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return { issues: [{ level: 'error', field: 'json', message: 'No es un JSON válido.' }] }; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { issues: [{ level: 'error', field: 'json', message: 'Se esperaba un objeto de tema.' }] };
  const theme = parsed as ThemeInput;
  const { ok, issues } = validateTheme(theme, { allowUrls: false });
  return { theme: ok ? theme : undefined, issues };
}

/** Código listo para pegar: registra el tema como preset, por ejemplo desde un plugin. */
export function themeToPresetSource(preset: { id: string; label: string; description?: string; source?: string }, theme: ThemeInput): string {
  const body = themeToJson(theme).split('\n').map((line, index) => index ? `  ${line}` : line).join('\n');
  // Si el tema pide recursos (`url()` en `backdrop` o `vars`), el código generado tiene que permitirlo o no se registraría.
  const needsUrls = checkThemeShape(theme).some((issue) => issue.level === 'error') && !checkThemeShape(theme, { allowUrls: true }).some((issue) => issue.level === 'error');
  const parts = [preset.source ? `source: ${JSON.stringify(preset.source)}` : '', needsUrls ? 'allowUrls: true' : ''].filter(Boolean);
  const options = parts.length ? `, { ${parts.join(', ')} }` : '';
  return `import { registerThemePreset } from '@openfactu/ui';\n\nregisterThemePreset({\n  id: ${JSON.stringify(preset.id)},\n  label: ${JSON.stringify(preset.label)},\n  description: ${JSON.stringify(preset.description ?? '')},\n  theme: ${body},\n}${options});\n`;
}
