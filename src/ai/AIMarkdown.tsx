import * as React from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { cn } from '../utils';
import { UiIcon } from '../icons';
import { useI18n } from '../i18n/I18nProvider';
import { useComponentDefaults } from '../context/ComponentDefaults';
import { AICodeBlock } from './AICodeBlock';
import { safeUrl } from './internal/helpers';
import type { AISource, AIUIProps } from './types';
import { useAILabels, type AILabels } from './labels';
import { closeIncompleteMarkdown, splitMarkdownBlocks } from './internal/markdownStream';
import { remarkCitations } from './internal/remarkCitations';
import { AIInlineCitation } from './AIContext';

/**
 * Qué hacer con las imágenes remotas del texto (http, https o rutas; las `data:` y `blob:` se pintan siempre):
 * - `click`: un botón «Cargar imagen de ejemplo.com»; la imagen se pide al pulsarlo.
 * - `always`: se cargan solas.
 * - `never`: no se cargan; queda su texto alternativo.
 */
export type AIRemoteImages = 'click' | 'always' | 'never';

declare module '../context/ComponentDefaults' {
  interface ComponentDefaultsMap {
    AIMarkdown?: Pick<AIMarkdownProps, 'remoteImages'>;
  }
}

export interface AIMarkdownProps extends AIUIProps {
  children: string;
  onOpenCode?: (code: string, language?: string) => void;
  /** El texto aún está llegando: lo que el último bloque tenga a medias se cierra para que no se vea su sintaxis. */
  streaming?: boolean;
  /** Las fuentes de la respuesta: un `[1]` en el texto se convierte en su cita. Lo que no tenga fuente se queda como está. */
  sources?: AISource[];
  /**
   * Imágenes remotas. Pedir una imagen ya avisa a su servidor, y una respuesta manipulada (`![](https://otro.sitio/?d=…)`)
   * podría sacar datos de la conversación sin que nadie pulse nada. Por eso, de serie, no se piden hasta pulsar
   * «Cargar imagen». `always` recupera la carga automática. Default `click`.
   */
  remoteImages?: AIRemoteImages;
}
const PLUGINS = [remarkGfm];
const PLUGINS_CITED = [remarkGfm, remarkCitations];
const URL_TRANSFORM = (url: string, key: string) => safeUrl(url, key === 'src' ? 'media' : 'link');
/** Lo que no es `data:` ni `blob:` se pide a un servidor (también las rutas: `//otro.sitio/x.png` es otro dominio). */
const LOCAL_MEDIA = /^\s*(data|blob):/i;
/** El dominio de una imagen, para que la persona sepa a quién se la pide. Vacío si es una ruta de la propia app. */
function imageHost(src: string): string {
  try { const url = new URL(src, 'https://local.invalid'); return url.host === 'local.invalid' ? '' : url.host; } catch { return ''; }
}
/** Un bloque terminado no cambia su texto, así que no se vuelve a procesar aunque siga llegando respuesta. */
const MarkdownBlock = React.memo(function MarkdownBlock({ text, components, cited }: { text: string; components: Components; cited: boolean }) {
  return <ReactMarkdown remarkPlugins={cited ? PLUGINS_CITED : PLUGINS} skipHtml urlTransform={URL_TRANSFORM} components={components}>{text}</ReactMarkdown>;
});
type ImageLabels = Pick<AILabels, 'imageUnavailable' | 'imageBlocked' | 'loadImage' | 'loadImageFrom'>;
interface ImageSettings { policy: AIRemoteImages; allowed: ReadonlySet<string>; allow: (src: string) => void; labels: ImageLabels }
/**
 * Lo que permite cargar cada imagen vive en el `AIMarkdown`, no en la imagen: los bloques se rehacen (llegan fuentes, cambian
 * los textos) y una imagen ya aceptada no debe volver a pedir permiso.
 */
const ImageSettingsContext = React.createContext<ImageSettings | null>(null);
function MarkdownImage({ src, alt }: { src?: string; alt?: string }) {
  const settings = React.useContext(ImageSettingsContext)!;
  const { format } = useI18n();
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => setFailed(false), [src]);
  const l = settings.labels;
  if (!src || failed) return <span className="ai-muted">{alt || l.imageUnavailable}</span>;
  if (!LOCAL_MEDIA.test(src) && settings.policy !== 'always' && !settings.allowed.has(src)) {
    if (settings.policy === 'never') return <span className="ai-muted">{alt ? `${l.imageBlocked}: ${alt}` : l.imageBlocked}</span>;
    const host = imageHost(src);
    return <button type="button" className="ai-remote-image" onClick={() => settings.allow(src)}>
      <UiIcon slot="eye" size={14} />
      <span>{alt && <span className="ai-remote-image-alt">{alt}</span>}<span>{host ? format(l.loadImageFrom, { host }) : l.loadImage}</span></span>
    </button>;
  }
  return <img src={src} alt={alt ?? ''} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}
export const AIMarkdown = React.memo(function AIMarkdown(rawProps: AIMarkdownProps) {
  const { children, onOpenCode, streaming, sources, remoteImages = 'click', labels, className } = useComponentDefaults('AIMarkdown', rawProps);
  const l = useAILabels(labels);
  // Una función nueva en cada render no debe rehacer los bloques: se llama a la última, y solo importa si la hay o no.
  const openCode = React.useRef(onOpenCode);
  openCode.current = onOpenCode;
  const hasOpenCode = Boolean(onOpenCode);
  const [allowed, setAllowed] = React.useState<ReadonlySet<string>>(() => new Set());
  const allow = React.useCallback((src: string) => setAllowed((current) => new Set(current).add(src)), []);
  // Con `labels`, `useAILabels` da un objeto nuevo en cada render: se memoriza por los textos, no por el objeto, para no repintar las imágenes.
  const { imageUnavailable, imageBlocked, loadImage, loadImageFrom } = l;
  const imageSettings = React.useMemo<ImageSettings>(() => ({ policy: remoteImages, allowed, allow, labels: { imageUnavailable, imageBlocked, loadImage, loadImageFrom } }),
    [remoteImages, allowed, allow, imageUnavailable, imageBlocked, loadImage, loadImageFrom]);
  const components = React.useMemo<Components>(() => ({
    a: ({ href, children }) => href ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> : <span>{children}</span>,
    img: ({ src, alt }) => <MarkdownImage src={typeof src === 'string' ? src : undefined} alt={alt} />,
    table: ({ children }) => <div className="ai-md-table"><table>{children}</table></div>,
    input: ({ type, checked, disabled }) => <input type={type} checked={checked} disabled={disabled} readOnly aria-label={checked ? l.taskDone : l.taskPending} />,
    pre: ({ children }) => {
      const child = React.Children.toArray(children).find(React.isValidElement) as React.ReactElement<{ children?: React.ReactNode; className?: string }> | undefined;
      const code = String(child?.props.children ?? '').replace(/\n$/, '');
      const language = /language-([^\s]+)/.exec(child?.props.className ?? '')?.[1];
      return <AICodeBlock code={code} language={language} labels={labels} onOpen={hasOpenCode ? (...args) => openCode.current?.(...args) : undefined} />;
    },
    ...(sources?.length ? { 'ai-cite': ({ refs }: { refs?: string }) => {
      const numbers = (refs ?? '').split(',').filter(Boolean);
      const found = numbers.flatMap((n) => { const source = sources[Number(n) - 1]; return source ? [source] : []; });
      return found.length ? <AIInlineCitation sources={found} label={numbers.join(', ')} labels={labels} /> : <>{numbers.map((n) => `[${n}]`).join('')}</>;
    } } as unknown as Components : null),
  }), [hasOpenCode, labels, l.taskDone, l.taskPending, sources]);
  const blocks = React.useMemo(() => {
    const list = splitMarkdownBlocks(children);
    if (streaming && list.length) list[list.length - 1] = closeIncompleteMarkdown(list[list.length - 1]);
    return list;
  }, [children, streaming]);
  return <ImageSettingsContext.Provider value={imageSettings}>
    <div className={cn('ai-surface ai-markdown', className)} data-streaming={streaming || undefined}>{blocks.map((text, index) => (text ? <MarkdownBlock key={index} text={text} components={components} cited={Boolean(sources?.length)} /> : null))}</div>
  </ImageSettingsContext.Provider>;
});
