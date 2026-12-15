import * as React from 'react';
import { logicalKey } from '../internal/roving';
import { UiIcon } from '../icons';
import { CodeEditor } from '../components/CodeEditor';
import { Table } from '../components/Table';
import { cn } from '../utils';
import { useAILabels } from './labels';
import type { AIArtifact, AIArtifactRenderer, AIUIProps } from './types';
import { AIIconButton, AICopyButton, AIThinking } from './internal/ui';
import { artifactContent, displayJson, downloadText, htmlHasScripts, htmlPreviewDocument, safeUrl } from './internal/helpers';
import { useComponentDefaults } from '../context/ComponentDefaults';
import { AIMarkdown } from './AIMarkdown';
import { AICodeActionBar } from './AICodeBlock';
import { useAICode, useCodeActions, type AICodeSelection } from './codeActions';

/** Editor de un artefacto de código con acciones de IA sobre la selección. */
function CodeArtifact({ artifact, onChange, labels }: AIUIProps & { artifact: Extract<AIArtifact, { content: string }>; onChange?: (id: string, content: string) => void }) {
  const l = useAILabels(labels); const handlers = useAICode();
  const [selection, setSelection] = React.useState<AICodeSelection | null>(null);
  const editable = !!onChange && artifact.editable !== false;
  const context = { code: artifact.content, language: artifact.language, title: artifact.title, source: 'artifact' as const, artifactId: artifact.id, selection: selection ?? undefined, ask: handlers.onAsk,
    apply: editable && selection ? (next: string) => { onChange!(artifact.id, artifact.content.slice(0, selection.start) + next + artifact.content.slice(selection.end)); setSelection(null); } : undefined };
  const actions = useCodeActions('selection', context);
  return <div className="ai-code-artifact" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setSelection(null); }}>
    <CodeEditor aria-label={artifact.title} value={artifact.content} onChange={content => onChange?.(artifact.id, content)} language={artifact.kind === 'html' ? 'html' : artifact.kind === 'markdown' ? 'markdown' : artifact.language} readOnly={!editable} minimal height="100%"
      onSelect={event => { const { selectionStart: start, selectionEnd: end, value } = event.currentTarget; setSelection(end > start ? { start, end, text: value.slice(start, end) } : null); }} />
    {selection && actions.length > 0 && <div className="ai-selection-bar" role="toolbar" aria-label={l.selectionActions}><AICodeActionBar actions={actions} context={context} max={3} labels={labels} /></div>}
  </div>;
}

/**
 * Scripts de la vista previa HTML:
 * - `ask`: empieza sin scripts y un aviso ofrece «Ejecutar scripts» para ese artefacto (vale para ese contenido; si cambia, se vuelve a preguntar).
 * - `always`: se ejecutan solos, aunque se pueden apagar desde el aviso.
 * - `never`: nunca.
 */
export type AIHtmlScripts = 'ask' | 'always' | 'never';

declare module '../context/ComponentDefaults' {
  interface ComponentDefaultsMap {
    AIArtifactPanel?: Pick<AIArtifactPanelProps, 'htmlScripts'>;
  }
}

export interface AIArtifactPanelProps extends AIUIProps {
  artifacts: AIArtifact[]; value?: string; onSelect: (id: string) => void; onClose?: (id: string) => void;
  onChange?: (id: string, content: string) => void; onDownload?: (artifact: AIArtifact) => void;
  renderers?: Partial<Record<AIArtifact['kind'], AIArtifactRenderer>>;
  /**
   * Scripts de los artefactos HTML. El marco no puede pedir nada fuera (CSP), pero un script sí puede navegar el propio
   * marco a otra dirección con lo que ve en ella, y eso ninguna CSP lo impide. Por eso, de serie, no se ejecutan hasta
   * pulsar «Ejecutar scripts». Con o sin scripts, si el marco sale de su documento se restablece, sin scripts y con un aviso.
   * `always` recupera la ejecución automática. Default `ask`.
   */
  htmlScripts?: AIHtmlScripts;
}
/** La decisión de la persona sobre los scripts de un artefacto, atada al contenido que vio. */
type ScriptChoice = { content: string; on: boolean };

/** Vista previa HTML aislada. Si el marco carga otra cosa que su documento (ha navegado), se restablece con un aviso. */
function HtmlPreview({ artifact, policy, choice, onChoice, labels }: AIUIProps & { artifact: Extract<AIArtifact, { content: string }>; policy: AIHtmlScripts; choice?: ScriptChoice; onChoice: (on: boolean) => void }) {
  const l = useAILabels(labels);
  const scripts = policy !== 'never' && (choice?.content === artifact.content ? choice.on : policy === 'always');
  const document = React.useMemo(() => htmlPreviewDocument(artifact.content, { scripts }), [artifact.content, scripts]);
  const [navigated, setNavigated] = React.useState(false);
  const [generation, setGeneration] = React.useState(0);
  // Cada documento (o cada reinicio) es un marco nuevo: su primera carga es la suya; cualquier otra, una navegación.
  const sequence = React.useRef(0);
  const documentId = React.useMemo(() => { sequence.current += 1; return sequence.current; }, [document]);
  const frameKey = `${documentId}-${generation}`;
  const loaded = React.useRef<string | null>(null);
  const onLoad = () => {
    if (loaded.current !== frameKey) { loaded.current = frameKey; return; }
    // Ha salido de su documento. Lo que se llevara en la dirección ya se fue; se corta aquí para que no se repita en bucle.
    setNavigated(true);
    if (scripts) onChoice(false);
    setGeneration((value) => value + 1);
  };
  const offerScripts = policy !== 'never' && htmlHasScripts(artifact.content);
  return <div className="ai-html-frame">
    {navigated && <div className="ai-html-notice" data-tone="warning" role="status"><UiIcon slot="alert-triangle" size={14} /><span>{l.previewNavigated}</span><AIIconButton label={l.close} onClick={() => setNavigated(false)}><UiIcon slot="x" size={12} /></AIIconButton></div>}
    {offerScripts && <div className="ai-html-notice"><UiIcon slot={scripts ? 'play' : 'eye-off'} size={14} /><span>{scripts ? l.scriptsOn : l.scriptsOff}</span>
      <button type="button" className="ai-text-button" onClick={() => { setNavigated(false); onChoice(!scripts); }}>{scripts ? l.stopScripts : l.runScripts}</button></div>}
    <iframe key={frameKey} className="ai-html-preview" title={artifact.title} sandbox={scripts ? 'allow-scripts' : ''} referrerPolicy="no-referrer" srcDoc={document} onLoad={onLoad} />
  </div>;
}
function ArtifactView({ artifact, mode, onChange, renderers, labels, htmlScripts = 'ask', scriptChoice, onScriptChoice }: Omit<AIArtifactPanelProps, 'artifacts' | 'onSelect'> & { artifact: AIArtifact; mode: 'preview' | 'code'; scriptChoice?: ScriptChoice; onScriptChoice: (choice: ScriptChoice) => void }) {
  const l = useAILabels(labels);
  const [imageFailed, setImageFailed] = React.useState(false);
  React.useEffect(() => setImageFailed(false), [artifact.id]);
  if (renderers?.[artifact.kind]) return <>{renderers[artifact.kind]!(artifact)}</>;
  if (artifact.kind === 'code') return <CodeArtifact artifact={artifact} onChange={artifact.streaming ? undefined : onChange} labels={labels} />;
  // Un HTML a medias no se previsualiza: recargar el marco con cada trozo parpadearía y ejecutaría código sin terminar.
  if ((artifact.kind === 'html' && artifact.streaming) || ((artifact.kind === 'html' || artifact.kind === 'markdown') && mode === 'code')) return <CodeArtifact artifact={artifact} onChange={artifact.streaming ? undefined : onChange} labels={labels} />;
  if (artifact.kind === 'markdown') return <AIMarkdown streaming={artifact.streaming} labels={labels}>{artifact.content}</AIMarkdown>;
  if (artifact.kind === 'html') return <HtmlPreview artifact={artifact} policy={htmlScripts} choice={scriptChoice} onChoice={(on) => onScriptChoice({ content: artifact.content, on })} labels={labels} />;
  if (artifact.kind === 'table') return <Table<Record<string, unknown>> data={artifact.rows} rowKey={(_, index) => index} columns={artifact.columns.map(column => ({ id: column.key, header: column.label, cell: row => displayJson(row[column.key], l.unserializable) }))} emptyMessage={l.noResults} />;
  if (artifact.kind === 'image') return imageFailed || !safeUrl(artifact.url, 'media') ? <p className="ai-muted">{l.imageUnavailable}</p> : <img className="ai-artifact-image" src={safeUrl(artifact.url, 'media')} alt={artifact.alt ?? artifact.title} onError={() => setImageFailed(true)} />;
  if (artifact.kind === 'file') return <div className="ai-file-result"><UiIcon slot="file" size={32} /><strong>{artifact.title}</strong><p>{l.unsupportedFile}</p>{safeUrl(artifact.url, 'media') && <a className="ai-text-button" href={safeUrl(artifact.url, 'media')} download={artifact.filename ?? artifact.title}>{l.download}</a>}</div>;
  return null;
}
export function AIArtifactPanel(rawProps: AIArtifactPanelProps) {
  const { artifacts, value, onSelect, onClose, onChange, onDownload, renderers, htmlScripts, labels, className } = useComponentDefaults('AIArtifactPanel', rawProps);
  const l = useAILabels(labels);
  // Se guarda aquí, no en la vista: cambiar de pestaña y volver no debe olvidar lo que se decidió.
  const [scriptChoices, setScriptChoices] = React.useState<Record<string, ScriptChoice>>({});
  const artifact = artifacts.find(item => item.id === value) ?? artifacts[0];
  const [mode, setMode] = React.useState<'preview' | 'code'>('preview');
  const id = React.useId();
  React.useEffect(() => setMode('preview'), [artifact?.id]);
  const tabsRef = React.useRef<HTMLDivElement>(null);
  // Mientras llega, se sigue el final; si la persona sube a leer, se la deja en paz hasta que vuelva abajo.
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const following = React.useRef(true);
  const streaming = Boolean(artifact?.streaming);
  const scroller = () => bodyRef.current?.querySelector<HTMLElement>('textarea') ?? bodyRef.current;
  const size = artifact && 'content' in artifact ? artifact.content.length : 0;
  React.useEffect(() => { following.current = true; }, [artifact?.id]);
  React.useEffect(() => {
    if (!streaming || !following.current) return;
    const el = scroller();
    if (el) el.scrollTop = el.scrollHeight;
  }, [streaming, size]);
  if (!artifact) return <aside className={cn('ai-surface ai-artifact-panel ai-artifact-empty', className)}><UiIcon slot="file" size={26} /><p>{l.noResults}</p></aside>;
  const canSource = artifact.kind === 'html' || artifact.kind === 'markdown';
  return <aside className={cn('ai-surface ai-artifact-panel', className)} aria-label={l.results}>
    <div className="ai-artifact-tabs" role="tablist" aria-label={l.results} ref={tabsRef} onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) || (event.target as HTMLElement).getAttribute('role') !== 'tab') return;
      event.preventDefault(); const current = artifacts.findIndex(item => item.id === artifact.id);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? artifacts.length - 1 : (current + (logicalKey(event) === 'ArrowRight' ? 1 : -1) + artifacts.length) % artifacts.length;
      onSelect(artifacts[next].id); (tabsRef.current?.querySelectorAll('[role="tab"]')[next] as HTMLElement)?.focus();
    }}>{artifacts.map(item => <div className="ai-artifact-tab" role="presentation" key={item.id}><button type="button" role="tab" id={`${id}-${item.id}`} aria-controls={`${id}-panel`} aria-selected={item.id === artifact.id} tabIndex={item.id === artifact.id ? 0 : -1} onClick={() => onSelect(item.id)}>{item.title}</button>{onClose && <AIIconButton label={`${l.close}: ${item.title}`} onClick={() => onClose(item.id)}><UiIcon slot="x" size={12} /></AIIconButton>}</div>)}</div>
    <div className="ai-artifact-toolbar"><strong>{artifact.title}</strong>{streaming && <AIThinking>{l.artifactStreaming}</AIThinking>}<div className="ai-inline-actions">
      {canSource && <AIIconButton label={mode === 'preview' ? l.code : l.preview} onClick={() => setMode(current => current === 'preview' ? 'code' : 'preview')}>{mode === 'preview' ? <UiIcon slot="code-2" size={14} /> : <UiIcon slot="eye" size={14} />}</AIIconButton>}
      <AICopyButton text={artifactContent(artifact)} labels={labels} />
      <AIIconButton label={l.download} onClick={() => {
        if (onDownload) { onDownload(artifact); return; }
        if ('content' in artifact || artifact.kind === 'table') downloadText(artifactContent(artifact), artifact.filename ?? `${artifact.title}.${artifact.kind === 'table' ? 'json' : artifact.kind === 'markdown' ? 'md' : artifact.kind === 'html' ? 'html' : 'txt'}`);
        else { const url = safeUrl(artifact.url, 'media'); if (url) { const link = window.document.createElement('a'); link.href = url; link.download = artifact.filename ?? artifact.title; link.click(); } }
      }}><UiIcon slot="download" size={14} /></AIIconButton>
    </div></div>
    <div ref={bodyRef} data-streaming={streaming || undefined} onScrollCapture={(event) => { if (!streaming) return; const el = event.target as HTMLElement; following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48; }} id={`${id}-panel`} aria-labelledby={`${id}-${artifact.id}`} className={cn('ai-artifact-body', (artifact.kind === 'html' || artifact.kind === 'code' || artifact.kind === 'markdown' && mode === 'code') && 'ai-artifact-fill')} role="tabpanel"><ArtifactView key={artifact.id} artifact={artifact} mode={mode} onChange={onChange} renderers={renderers} htmlScripts={htmlScripts} scriptChoice={scriptChoices[artifact.id]} onScriptChoice={(choice) => setScriptChoices((current) => ({ ...current, [artifact.id]: choice }))} labels={labels} /></div>
  </aside>;
}
