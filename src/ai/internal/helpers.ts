import type { AIDraft, AIModel, AIMessageData, AIMessagePart, AIArtifact } from '../types';

export { safeUrl } from '../../internal/url';

export function currentMessageParts(message: AIMessageData): AIMessagePart[] {
  return (message.versionId ? message.versions?.find(version => version.id === message.versionId) : message.versions?.[0])?.parts ?? message.parts;
}
export function messageText(message: AIMessageData): string {
  return currentMessageParts(message).map(part => part.type === 'text' ? part.text : part.type === 'code' ? part.code : part.type === 'diff' ? part.modified : part.type === 'audio' ? part.transcript ?? '' : '').filter(Boolean).join('\n\n');
}
export function remainingFileCount(max: number | undefined, existing: number): number | undefined { return max === undefined ? undefined : Math.max(0, max - existing); }
export function canSubmit(draft: AIDraft, model?: AIModel): boolean {
  return !model?.disabled && (!!draft.text.trim() || draft.attachments.length > 0) && draft.attachments.every(file =>
    (!file.status || file.status === 'ready') && model?.capabilities?.attachments !== false &&
    !(file.mediaType.startsWith('image/') && model?.capabilities?.images === false) &&
    !(file.mediaType.startsWith('audio/') && model?.capabilities?.audio === false));
}
export function suggestionQuery(text: string, caret: number): { kind: 'mention' | 'command'; query: string; start: number; end: number } | null {
  const match = /(?:^|\s)([@/])([^\s@/]*)$/.exec(text.slice(0, caret));
  if (!match) return null;
  return { kind: match[1] === '@' ? 'mention' : 'command', query: match[2], start: caret - match[2].length - 1, end: caret };
}
export function displayJson(value: unknown, unserializable = '[Contenido no serializable]'): string {
  if (typeof value === 'string') return value;
  try { return JSON.stringify(value, null, 2) ?? ''; } catch { return unserializable; }
}
/**
 * Documento de la vista previa HTML. Va en un marco con `sandbox` (origen opaco) y una CSP que no deja pedir nada fuera.
 * Lo que ninguna CSP impide es que el propio marco navegue (`location.href = 'https://…?d=' + texto`): por eso los
 * scripts van apagados salvo que se pidan (`scripts: true`), y el panel restablece el marco si sale de su documento.
 * - Sin scripts: `script-src 'none'` (además del `sandbox` sin `allow-scripts`).
 * - Los enlaces no navegan: `<base target="_blank">` los manda a una ventana que el `sandbox` no deja abrir y, con scripts,
 *   además se cancela el clic.
 * - `x-dns-prefetch-control: off` pide al navegador que no resuelva dominios por adelantado (un `<link rel="dns-prefetch">`
 *   podría llevar datos en el nombre). Es una capa más, no una garantía.
 */
export function htmlPreviewDocument(html: string, options: { scripts?: boolean } = {}): string {
  const scripts = Boolean(options.scripts);
  const policy = `default-src 'none'; script-src ${scripts ? "'unsafe-inline'" : "'none'"}; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`;
  const content = html.replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh\b[^>]*>/gi, '');
  const guard = scripts ? "<script>document.addEventListener('click',function(e){if(e.target.closest&&e.target.closest('a'))e.preventDefault()},true)</script>" : '';
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta http-equiv="x-dns-prefetch-control" content="off"><base target="_blank"><style>html{color-scheme:light}body{font-family:system-ui;margin:16px;overflow-wrap:anywhere}*{box-sizing:border-box}img{max-width:100%}</style>${guard}</head><body>${content}</body></html>`;
}
/** Si el HTML parece traer código que se ejecuta (para ofrecer «Ejecutar scripts» solo cuando sirve de algo). No es un filtro de seguridad. */
export function htmlHasScripts(html: string): boolean {
  return /<script\b|\son[a-z]+\s*=|javascript:/i.test(html);
}
export function artifactContent(artifact: AIArtifact): string {
  if ('content' in artifact) return artifact.content;
  if (artifact.kind === 'table') return JSON.stringify(artifact.rows, null, 2);
  return artifact.url;
}
export function downloadText(text: string, filename: string, type = 'text/plain'): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a'); link.href = url; link.download = filename.replace(/[/\\]/g, '-');
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function isBusy(status: string): boolean { return ['submitting', 'streaming', 'waiting'].includes(status); }
