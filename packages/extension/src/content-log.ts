import {
  formatSourceLocation,
  type ComponentRuntimeInfo,
  type ContentChangeInput,
  type RemoveContentChange,
  type StyleChangeInput,
  type TextContentChange,
  type WordDiffPart,
} from '@domirror/shared';
import { isComponentRuntimeInfo, normalizeRuntimeInfo } from './runtime-format.js';
import { toProjectPath } from './source-path.js';
import { isValidViewport } from './viewport.js';
import { wordDiff } from './word-diff.js';

// 텍스트·요소 삭제 변경 내역 순수 로직(FR-3·FR-6·FR-9). 모든 함수는 새 배열을 돌려주고 입력을 바꾸지 않는다.

type LocalContentMeta = {
  /** null = 위치 없음 → 전송 제외(E-9). */
  source: StyleChangeInput['source'] | null;
  /** 새로고침·재활성화 뒤 저장소에서 복원된 항목(E-4). 페이지 표시가 사라졌을 수 있다. */
  stale: boolean;
  /** 프롬프트에만 쓰는 런타임 컴포넌트 정보. 전송 계약에는 넣지 않는다. */
  component?: ComponentRuntimeInfo;
  /** 프롬프트 전용 폴백 출처(로컬, 전송 금지). */
  fallbackFrom?: string;
};

export type LocalTextContentChange = Omit<TextContentChange, 'status' | 'source'> & LocalContentMeta;
export type LocalRemoveContentChange = Omit<RemoveContentChange, 'status' | 'source'> & LocalContentMeta;
export type LocalContentChange = LocalTextContentChange | LocalRemoveContentChange;

/**
 * 같은 요소·같은 종류(text/remove) 판정 키(FR-6).
 * - 요소 자신의 소스 위치(`inherited === false`): `<위치>|#<kind>`
 * - 조상 위치·위치 없음: `<위치>|<selectorHint>|#<kind>`
 */
export function contentChangeKey(c: Pick<LocalContentChange, 'source' | 'selectorHint' | 'kind'>): string {
  if (c.source && !c.source.inherited) return `${formatSourceLocation(c.source)}|#${c.kind}`;
  const where = c.source ? `${formatSourceLocation(c.source)} (조상)` : '(위치 없음)';
  return `${where}|${c.selectorHint}|#${c.kind}`;
}

/**
 * 텍스트·삭제 변경 1건을 기록한다(FR-3·FR-6).
 * - `active=false`: 그 key 항목을 제거한다.
 * - `active=true`: 같은 key가 있으면 최초 `id`·`createdAt`·`selectorHint`(및 text면 최초 `before`)를 유지하고 `after`·`diff`만 갱신한다.
 */
export function recordContentChange(
  log: readonly LocalContentChange[],
  next: LocalContentChange,
  active: boolean,
): LocalContentChange[] {
  const key = contentChangeKey(next);
  if (!active) return log.filter((c) => contentChangeKey(c) !== key);
  const index = log.findIndex((c) => contentChangeKey(c) === key);
  if (index === -1) return [...log, next];
  const existing = log[index];
  let merged: LocalContentChange;
  if (existing.kind === 'text' && next.kind === 'text') {
    merged = {
      ...existing,
      after: next.after,
      diff: wordDiff(existing.before, next.after),
      stale: false,
    };
  } else if (existing.kind === 'remove' && next.kind === 'remove') {
    merged = {
      ...existing,
      tag: next.tag,
      textPreview: next.textPreview,
      stale: false,
    };
  } else {
    merged = { ...next, stale: false };
  }
  return log.map((c, i) => (i === index ? merged : c));
}

export function removeContentChange(log: readonly LocalContentChange[], id: string): LocalContentChange[] {
  return log.filter((c) => c.id !== id);
}

/** 전송 대상: 위치가 있는 항목만, 로컬 전용 필드(`stale`·`component`·`fallbackFrom`)를 뺀 형태로(E-9). */
export function sendableContent(log: readonly LocalContentChange[]): ContentChangeInput[] {
  const out: ContentChangeInput[] = [];
  for (const c of log) {
    if (c.source === null) continue;
    const { stale: _stale, component: _component, fallbackFrom: _fallbackFrom, source, ...rest } = c;
    out.push({ ...rest, source } as ContentChangeInput);
  }
  return out;
}

/** 전송 성공 정산: 보낸 항목과 값이 일치하는 항목만 내역에서 뺀다. */
export function settleSentContent(
  log: readonly LocalContentChange[],
  sent: readonly ContentChangeInput[],
): LocalContentChange[] {
  const sentIds = new Set(sent.map((s) => s.id));
  const out = [...log];
  for (const s of sent) {
    const key = contentChangeKey(s);
    let index = out.findIndex((c) => c.id === s.id);
    if (index === -1) index = out.findIndex((c) => !sentIds.has(c.id) && contentChangeKey(c) === key);
    if (index === -1) continue;
    const current = out[index];
    if (current.kind === 'text' && s.kind === 'text') {
      if (current.after === s.after) out.splice(index, 1);
    } else if (current.kind === 'remove' && s.kind === 'remove') {
      out.splice(index, 1);
    }
  }
  return out;
}

/** 페이지에서 분리된 요소의 항목(key)을 stale로 표시한다(E-4). 바뀐 것이 없으면 입력 배열을 그대로 돌려준다. */
export function markContentStale(log: LocalContentChange[], keys: ReadonlySet<string>): LocalContentChange[] {
  if (keys.size === 0 || !log.some((c) => !c.stale && keys.has(contentChangeKey(c)))) return log;
  return log.map((c) => (!c.stale && keys.has(contentChangeKey(c)) ? { ...c, stale: true } : c));
}

/** 불러온(복원) 항목과 불러오기 전에 이미 편집한 항목을 합친다. */
export function mergeLoadedContent(
  restored: readonly LocalContentChange[],
  current: readonly LocalContentChange[],
): { log: LocalContentChange[]; dirty: Set<string>; removed: Set<string> } {
  const currentIds = new Set(current.map((c) => c.id));
  const log = restored.filter((r) => !currentIds.has(r.id));
  const dirty = new Set<string>();
  const removed = new Set<string>();
  for (const c of current) {
    const key = contentChangeKey(c);
    const index = log.findIndex((r) => contentChangeKey(r) === key);
    if (index === -1) {
      log.push(c);
      dirty.add(c.id);
      continue;
    }
    const r = log[index];
    if (r.kind === 'text' && c.kind === 'text') {
      log[index] = {
        ...c,
        id: r.id,
        before: r.before,
        diff: wordDiff(r.before, c.after),
        createdAt: r.createdAt,
        ...(r.viewport !== undefined ? { viewport: r.viewport } : {}),
        stale: false,
      };
    } else {
      log[index] = {
        ...c,
        id: r.id,
        createdAt: r.createdAt,
        ...(r.viewport !== undefined ? { viewport: r.viewport } : {}),
        stale: false,
      };
    }
    dirty.add(r.id);
    removed.add(c.id);
  }
  return { log, dirty, removed };
}

/** 이전·다음 목록 차이: 새로 생기거나 바뀐(객체가 다른) id와 사라진 id. */
export function diffContentLog(
  prev: readonly LocalContentChange[],
  next: readonly LocalContentChange[],
): { dirty: Set<string>; removed: Set<string> } {
  const prevById = new Map(prev.map((c) => [c.id, c]));
  const nextIds = new Set(next.map((c) => c.id));
  const dirty = new Set(next.filter((c) => prevById.get(c.id) !== c).map((c) => c.id));
  const removed = new Set(prev.filter((c) => !nextIds.has(c.id)).map((c) => c.id));
  return { dirty, removed };
}

/** 저장소에서 읽은 항목을 복원 상태로 표시한다(FR-9·NFR-6). 형태가 맞지 않는 값은 버리고 경로를 정규화한다. */
export function restoreStaleContent(entries: readonly unknown[], root?: string | null): LocalContentChange[] {
  return entries.filter(isLocalContentChange).map((c) => {
    const { component: rawComponent, viewport: rawViewport, ...rest } = c;
    const source = rest.source ? { ...rest.source, file: toProjectPath(rest.source.file, root) } : null;
    const component = isComponentRuntimeInfo(rawComponent) ? normalizeRuntimeInfo(rawComponent, root) : undefined;
    const viewport = isValidViewport(rawViewport)
      ? { width: rawViewport.width, breakpoint: rawViewport.breakpoint }
      : undefined;
    return {
      ...rest,
      source,
      ...(component !== undefined ? { component } : {}),
      ...(viewport !== undefined ? { viewport } : {}),
      stale: true,
    } as LocalContentChange;
  });
}

function isWordDiffPart(value: unknown): value is WordDiffPart {
  if (!value || typeof value !== 'object') return false;
  const p = value as Partial<WordDiffPart>;
  return (p.op === 'equal' || p.op === 'insert' || p.op === 'delete') && typeof p.text === 'string';
}

function isLocalContentChange(value: unknown): value is LocalContentChange {
  if (!value || typeof value !== 'object') return false;
  const c = value as Partial<LocalContentChange>;
  const commonOk =
    typeof c.id === 'string' &&
    typeof c.selectorHint === 'string' &&
    typeof c.pageUrl === 'string' &&
    typeof c.createdAt === 'string' &&
    (c.source === null || (!!c.source && typeof c.source.file === 'string'));
  if (!commonOk) return false;

  if (c.kind === 'text') {
    return typeof c.before === 'string' && typeof c.after === 'string' && Array.isArray(c.diff) && c.diff.every(isWordDiffPart);
  }
  if (c.kind === 'remove') {
    return typeof c.tag === 'string' && typeof c.textPreview === 'string';
  }
  return false;
}
