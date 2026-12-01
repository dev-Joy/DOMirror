import type { InstanceCount, PseudoState, StyleToken, Viewport, WordDiffPart } from '@domirror/shared';
import type { LocalChange } from './change-log.js';
import type { LocalContentChange } from './content-log.js';

// 변경 내역 JSON·CSS 직렬화 및 브라우저 기본 Blob 파일 다운로드(INT-025).

export interface ExportMeta {
  pageUrl: string;
  exportedAt?: string;
}

export interface ExportStyleRecord {
  id: string;
  source: LocalChange['source'];
  selectorHint: string;
  property: string;
  before: { authored: string | null; computed: string };
  after: string;
  pageUrl: string;
  createdAt: string;
  stale: boolean;
  instanceCount?: InstanceCount;
  token?: StyleToken;
  viewport?: Viewport;
  pseudoState?: PseudoState;
}

export type ExportContentRecord =
  | {
      id: string;
      kind: 'text';
      source: LocalContentChange['source'];
      selectorHint: string;
      before: string;
      after: string;
      diff: WordDiffPart[];
      pageUrl: string;
      createdAt: string;
      stale: boolean;
      viewport?: Viewport;
    }
  | {
      id: string;
      kind: 'remove';
      source: LocalContentChange['source'];
      selectorHint: string;
      tag: string;
      textPreview: string;
      pageUrl: string;
      createdAt: string;
      stale: boolean;
      viewport?: Viewport;
    };

export interface ExportPayload {
  schemaVersion: 1;
  exportedAt: string;
  pageUrl: string;
  summary: {
    styleCount: number;
    contentCount: number;
  };
  styles: ExportStyleRecord[];
  contents: ExportContentRecord[];
}

function toExportStyleRecord(c: LocalChange): ExportStyleRecord {
  return {
    id: c.id,
    source: c.source,
    selectorHint: c.selectorHint,
    property: c.property,
    before: { authored: c.before.authored, computed: c.before.computed },
    after: c.after,
    pageUrl: c.pageUrl,
    createdAt: c.createdAt,
    stale: c.stale,
    ...(c.instanceCount !== undefined ? { instanceCount: c.instanceCount } : {}),
    ...(c.token !== undefined ? { token: c.token } : {}),
    ...(c.viewport !== undefined ? { viewport: c.viewport } : {}),
    ...(c.pseudoState !== undefined ? { pseudoState: c.pseudoState } : {}),
  };
}

function toExportContentRecord(c: LocalContentChange): ExportContentRecord {
  if (c.kind === 'text') {
    return {
      id: c.id,
      kind: 'text',
      source: c.source,
      selectorHint: c.selectorHint,
      before: c.before,
      after: c.after,
      diff: c.diff,
      pageUrl: c.pageUrl,
      createdAt: c.createdAt,
      stale: c.stale,
      ...(c.viewport !== undefined ? { viewport: c.viewport } : {}),
    };
  }
  return {
    id: c.id,
    kind: 'remove',
    source: c.source,
    selectorHint: c.selectorHint,
    tag: c.tag,
    textPreview: c.textPreview,
    pageUrl: c.pageUrl,
    createdAt: c.createdAt,
    stale: c.stale,
    ...(c.viewport !== undefined ? { viewport: c.viewport } : {}),
  };
}

/** 변경 내역을 구조화된 JSON 문자열(2-space indent)로 직렬화한다. 메모리 전용 `props`·`component`·`fallbackFrom`은 제외한다. */
export function serializeChangesJson(
  styles: readonly LocalChange[],
  contents: readonly LocalContentChange[],
  meta: ExportMeta,
): string {
  const payload: ExportPayload = {
    schemaVersion: 1,
    exportedAt: meta.exportedAt ?? new Date().toISOString(),
    pageUrl: meta.pageUrl,
    summary: {
      styleCount: styles.length,
      contentCount: contents.length,
    },
    styles: styles.map(toExportStyleRecord),
    contents: contents.map(toExportContentRecord),
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

// CSS 주석 종료 시퀀스 충돌을 막기 위해 `*/`를 `*\/`로 이스케이프한다(E-5).
export function escapeCssComment(text: string): string {
  return text.replace(/\*\//g, '*\\/');
}

/** 변경 내역을 셀렉터별 CSS 선언 블록 + 콘텐츠 주석 블록 문자열로 직렬화한다. */
export function serializeChangesCss(
  styles: readonly LocalChange[],
  contents: readonly LocalContentChange[],
  meta: ExportMeta,
): string {
  const exportedAt = meta.exportedAt ?? new Date().toISOString();
  const blocks: string[] = [
    `/* DOMirror exported changes\n * Exported at: ${escapeCssComment(exportedAt)}\n * Page URL: ${escapeCssComment(meta.pageUrl)}\n */`,
  ];

  const grouped = new Map<string, Array<{ property: string; after: string }>>();
  for (const s of styles) {
    const base = s.selectorHint.trim();
    const key = base === '' ? '' : s.pseudoState ? `${base}${s.pseudoState}` : base;
    let decls = grouped.get(key);
    if (!decls) {
      decls = [];
      grouped.set(key, decls);
    }
    decls.push({ property: s.property, after: s.after });
  }

  for (const [selector, decls] of grouped) {
    if (selector === '') {
      const lines = decls.map((d) => `  ${escapeCssComment(d.property)}: ${escapeCssComment(d.after)};`).join('\n');
      blocks.push(`/* unknown selector\n${lines}\n*/`);
    } else {
      const lines = decls.map((d) => `  ${d.property}: ${d.after};`).join('\n');
      blocks.push(`${selector} {\n${lines}\n}`);
    }
  }

  if (contents.length > 0) {
    const commentLines = contents.map((c) => {
      const selector = escapeCssComment(c.selectorHint.trim() || 'unknown selector');
      if (c.kind === 'text') {
        return `/* [text] ${selector}: "${escapeCssComment(c.before)}" -> "${escapeCssComment(c.after)}" */`;
      }
      return `/* [remove] ${selector}: <${escapeCssComment(c.tag)}> "${escapeCssComment(c.textPreview)}" */`;
    });
    blocks.push(commentLines.join('\n'));
  }

  return `${blocks.join('\n\n')}\n`;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** 로컬 시각 기반 내보내기 파일명을 생성한다(`domirror-changes-YYYYMMDD-HHmmss.{json|css}`). */
export function buildExportFilename(format: 'json' | 'css', now: Date = new Date()): string {
  const yyyy = now.getFullYear();
  const mm = pad2(now.getMonth() + 1);
  const dd = pad2(now.getDate());
  const hh = pad2(now.getHours());
  const mi = pad2(now.getMinutes());
  const ss = pad2(now.getSeconds());
  return `domirror-changes-${yyyy}${mm}${dd}-${hh}${mi}${ss}.${format}`;
}

/** 브라우저 기본 Blob 다운로드를 트리거하고 임시 `<a>` 제거 및 Object URL 해제를 보장한다(FR-5·E-8). */
export function triggerBlobDownload(
  content: string,
  mimeType: string,
  filename: string,
  doc: Document = document,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  (doc.body ?? doc.documentElement).append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
