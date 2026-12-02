import type {
  BeforeValue,
  CssLayerContext,
  InstanceCount,
  PseudoState,
  StyleToken,
  Viewport,
  WordDiffPart,
} from '@domirror/shared';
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
  before: BeforeValue;
  after: string;
  pageUrl: string;
  createdAt: string;
  stale: boolean;
  instanceCount?: InstanceCount;
  token?: StyleToken;
  viewport?: Viewport;
  pseudoState?: PseudoState;
  cssContext?: CssLayerContext;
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
  const before: BeforeValue = {
    authored: c.before.authored,
    computed: c.before.computed,
    ...(c.before.layer !== undefined ? { layer: c.before.layer } : {}),
    ...(c.before.unlayered !== undefined ? { unlayered: c.before.unlayered } : {}),
    ...(c.before.important !== undefined ? { important: c.before.important } : {}),
  };
  return {
    id: c.id,
    source: c.source,
    selectorHint: c.selectorHint,
    property: c.property,
    before,
    after: c.after,
    pageUrl: c.pageUrl,
    createdAt: c.createdAt,
    stale: c.stale,
    ...(c.instanceCount !== undefined ? { instanceCount: c.instanceCount } : {}),
    ...(c.token !== undefined ? { token: c.token } : {}),
    ...(c.viewport !== undefined ? { viewport: c.viewport } : {}),
    ...(c.pseudoState !== undefined ? { pseudoState: c.pseudoState } : {}),
    ...(c.cssContext !== undefined ? { cssContext: c.cssContext } : {}),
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

interface CssGroup {
  decls: Array<{ property: string; after: string }>;
  externalSource?: string;
  winningUnlayered: boolean;
  winningImportant: boolean;
}

function groupStylesForCss(items: readonly LocalChange[]): Map<string, CssGroup> {
  const grouped = new Map<string, CssGroup>();
  for (const s of items) {
    const base = s.selectorHint.trim();
    const key = base === '' ? '' : s.pseudoState ? `${base}${s.pseudoState}` : base;
    let group = grouped.get(key);
    if (!group) {
      group = { decls: [], winningUnlayered: false, winningImportant: false };
      grouped.set(key, group);
    }
    group.decls.push({ property: s.property, after: s.after });
    if (s.source?.origin === 'node_modules' && group.externalSource === undefined) {
      group.externalSource = s.source.externalPackage ?? 'node_modules';
    }
    if (s.cssContext?.winningUnlayered === true || (s.cssContext === undefined && s.source?.origin === 'node_modules')) {
      group.winningUnlayered = true;
    }
    if (s.cssContext?.winningImportant === true || s.before.important === true) {
      group.winningImportant = true;
    }
  }
  return grouped;
}

function boostClassSelector(selector: string): string | null {
  if (selector.includes('#')) return null;
  const match = /^(.*?)(\.[A-Za-z_-][\w-]*)((?::[A-Za-z-]+(?:\([^)]*\))?)*)$/.exec(selector);
  if (!match) return null;
  const [, prefix, cls, pseudo] = match;
  return `${prefix}${cls}${cls}${pseudo}`;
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

  const hasLayerOrExternal = styles.some((s) => s.cssContext !== undefined || s.source?.origin === 'node_modules');

  if (!hasLayerOrExternal) {
    const grouped = groupStylesForCss(styles);
    for (const [selector, group] of grouped) {
      if (selector === '') {
        const lines = group.decls.map((d) => `  ${escapeCssComment(d.property)}: ${escapeCssComment(d.after)};`).join('\n');
        blocks.push(`/* unknown selector\n${lines}\n*/`);
      } else {
        const lines = group.decls.map((d) => `  ${d.property}: ${d.after};`).join('\n');
        blocks.push(`${selector} {\n${lines}\n}`);
      }
    }
  } else {
    const mergedDocumentLayers: string[] = [];
    const seenLayers = new Set<string>(['domirror-override']);
    for (const s of styles) {
      for (const layer of s.cssContext?.documentLayers ?? []) {
        if (!seenLayers.has(layer)) {
          seenLayers.add(layer);
          mergedDocumentLayers.push(layer);
        }
      }
    }

    const layeredStyles: LocalChange[] = [];
    const unlayeredStyles: LocalChange[] = [];
    for (const s of styles) {
      if (mergedDocumentLayers.length > 0 && s.cssContext?.winningUnlayered !== true) {
        layeredStyles.push(s);
      } else {
        unlayeredStyles.push(s);
      }
    }

    if (layeredStyles.length > 0) {
      blocks.push(
        `/* DOMirror overrides — @layer order */\n@layer ${mergedDocumentLayers.join(', ')}, domirror-override;`,
      );
      const layeredRules: string[] = [];
      for (const [selector, group] of groupStylesForCss(layeredStyles)) {
        const ruleLines: string[] = [];
        if (group.externalSource !== undefined) {
          ruleLines.push(`  /* source: ${escapeCssComment(group.externalSource)} (node_modules) — internal override */`);
        }
        if (group.winningImportant) {
          ruleLines.push(
            '  /* warning: target property won by !important — earlier @layer !important outranks later @layer !important */',
          );
        }
        if (selector === '') {
          const decls = group.decls
            .map((d) => `    ${escapeCssComment(d.property)}: ${escapeCssComment(d.after)};`)
            .join('\n');
          ruleLines.push(`  /* unknown selector\n${decls}\n  */`);
        } else {
          const decls = group.decls.map((d) => `    ${d.property}: ${d.after};`).join('\n');
          ruleLines.push(`  ${selector} {\n${decls}\n  }`);
        }
        layeredRules.push(ruleLines.join('\n'));
      }
      blocks.push(`@layer domirror-override {\n${layeredRules.join('\n\n')}\n}`);
    }

    if (unlayeredStyles.length > 0) {
      const unlayeredGroups = groupStylesForCss(unlayeredStyles);
      const needsUnlayeredHeader = unlayeredStyles.some(
        (s) => s.cssContext?.winningUnlayered === true || s.source?.origin === 'node_modules',
      );
      const unlayeredBlocks: string[] = [];
      for (const [selector, group] of unlayeredGroups) {
        const ruleLines: string[] = [];
        if (group.externalSource !== undefined) {
          ruleLines.push(`/* source: ${escapeCssComment(group.externalSource)} (node_modules) — internal override */`);
        }
        if (group.winningImportant) {
          ruleLines.push('/* warning: target property won by !important — verify override priority */');
        }
        if (selector === '') {
          const decls = group.decls
            .map((d) => `  ${escapeCssComment(d.property)}: ${escapeCssComment(d.after)};`)
            .join('\n');
          ruleLines.push(`/* unknown selector\n${decls}\n*/`);
        } else {
          let emittedSelector = selector;
          if (group.externalSource !== undefined && group.winningUnlayered) {
            const boosted = boostClassSelector(selector);
            if (boosted !== null) {
              ruleLines.push(`/* specificity boosted from: ${escapeCssComment(selector)} */`);
              emittedSelector = boosted;
            }
          }
          const decls = group.decls.map((d) => `  ${d.property}: ${d.after};`).join('\n');
          ruleLines.push(`${emittedSelector} {\n${decls}\n}`);
        }
        unlayeredBlocks.push(ruleLines.join('\n'));
      }
      if (needsUnlayeredHeader) {
        blocks.push(
          `/* DOMirror overrides — unlayered (import last in entry; target won by unlayered rule) */\n${unlayeredBlocks.join('\n\n')}`,
        );
      } else {
        blocks.push(...unlayeredBlocks);
      }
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
