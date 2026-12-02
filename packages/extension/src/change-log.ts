import {
  formatSourceLocation,
  PSEUDO_STATES,
  type ChangeOrigin,
  type ComponentRuntimeInfo,
  type CssLayerContext,
  type PseudoState,
  type StyleChangeInput,
} from '@domirror/shared';
import { isValidStyleToken } from './css-tokens.js';
import { isComponentRuntimeInfo, normalizeRuntimeInfo } from './runtime-format.js';
import { toProjectPath } from './source-path.js';
import { isValidViewport } from './viewport.js';

// 변경 내역 순수 로직(FR-7·FR-8·FR-9·E-1·E-4·E-6). 모든 함수는 새 배열을 돌려주고 입력을 바꾸지 않는다.
// 원래 값 판정(요소 단위, D-2)은 applier가 하고, 여기서는 그 결과(active)로 항목을 남기거나 지운다.

export interface LocalChange extends Omit<StyleChangeInput, 'source'> {
  /** null = 위치 없음 → 전송 제외(E-1). */
  source: StyleChangeInput['source'] | null;
  /** 새로고침·재활성화 뒤 저장소에서 복원된 항목(E-6). 페이지 표시가 사라졌을 수 있다. */
  stale: boolean;
  /** 프롬프트에만 쓰는 런타임 컴포넌트 정보. 전송 계약에는 넣지 않는다(FR-10·NFR-2). */
  component?: ComponentRuntimeInfo;
  /** 프롬프트 전용 폴백 출처(로컬, 전송 금지, INT-013 FR-3). */
  fallbackFrom?: string;
}

/**
 * 브레이크포인트 구분을 제외한 같은 요소·같은 속성 판정 기본 키(INT-022).
 * - 요소 자신의 소스 위치(`inherited === false`): 위치 + 속성. class 변화·반복 렌더링(E-2)과 무관하게 위치당 1건.
 * - 조상 위치·위치 없음: 서로 다른 요소가 합쳐지지 않도록 선택자 요약을 함께 쓴다.
 */
export function baseChangeKey(c: Pick<LocalChange, 'source' | 'selectorHint' | 'property'>): string {
  if (c.source && !c.source.inherited) return `${formatSourceLocation(c.source)}|${c.property}`;
  const where = c.source ? `${formatSourceLocation(c.source)} (조상)` : '(위치 없음)';
  return `${where}|${c.selectorHint}|${c.property}`;
}

/** 허용된 의사 상태 4종인지 검사한다(INT-024 E-8). */
export function isValidPseudoState(value: unknown): value is PseudoState {
  return typeof value === 'string' && (PSEUDO_STATES as readonly string[]).includes(value);
}

/**
 * 같은 요소·같은 속성·같은 뷰포트 구간·같은 의사 상태 판정 키(INT-022·INT-024).
 * `viewport`·`pseudoState`가 모두 없으면 `baseChangeKey`와 동일하다.
 */
export function changeKey(
  c: Pick<LocalChange, 'source' | 'selectorHint' | 'property' | 'viewport' | 'pseudoState'>,
): string {
  let key = baseChangeKey(c);
  if (c.viewport) key = `${key}|@${c.viewport.breakpoint}`;
  if (c.pseudoState) key = `${key}|${c.pseudoState}`;
  return key;
}

/** 원래 값: 작성 원문이 있으면 그것, 없으면 계산값. 요소의 새 값이 이와 같으면 그 요소는 변경이 없는 것으로 본다. */
export function originalValue(c: Pick<LocalChange, 'before'>): string {
  return (c.before.authored ?? c.before.computed).trim();
}

/**
 * 편집 1건을 기록한다. `active`는 그 key에 원래 값과 다른 요소가 남아 있는지다(요소 단위 판정은 applier, D-2).
 * - `active=false`: 그 key 항목을 제거한다(편집한 모든 요소가 각자 원래 값으로 돌아옴).
 * - `active=true`: 같은 key가 있으면 최초 before·id·createdAt·selectorHint·viewport를 유지하고 after만 바꾸며(stale 해제), 없으면 추가한다(FR-7·E-2·INT-022).
 *   after가 최초 before와 같아도 유지한다(같은 소스의 다른 요소가 원래 값과 다름).
 */
export function recordChange(log: readonly LocalChange[], next: LocalChange, active: boolean): LocalChange[] {
  const key = changeKey(next);
  if (!active) return log.filter((c) => changeKey(c) !== key);
  const index = log.findIndex((c) => changeKey(c) === key);
  if (index === -1) return [...log, next];
  const existing = log[index];
  const { token: _prevToken, ...existingRest } = existing;
  const merged: LocalChange = {
    ...existingRest,
    after: next.after,
    stale: false,
    ...(next.styleProps !== undefined ? { styleProps: next.styleProps } : {}),
    ...(next.token !== undefined ? { token: next.token } : {}),
  };
  return log.map((c, i) => (i === index ? merged : c));
}

export function removeChange(log: readonly LocalChange[], id: string): LocalChange[] {
  return log.filter((c) => c.id !== id);
}

/** 전송 대상: 위치가 있는 항목만, 로컬 전용 필드(stale·component·fallbackFrom)를 뺀 형태로. */
export function sendable(log: readonly LocalChange[]): StyleChangeInput[] {
  const out: StyleChangeInput[] = [];
  for (const c of log) {
    if (c.source === null) continue;
    const { stale: _stale, component: _component, fallbackFrom: _fallbackFrom, source, ...rest } = c;
    out.push({ ...rest, source });
  }
  return out;
}

/**
 * 전송 성공 처리(FR-9·E-4). 응답을 기다리는 동안 편집·되돌리기가 잠겨 있으므로 보낸 항목은 로그에 그대로 있다.
 * 보낸 항목 s마다 대응 항목 c = 같은 id 항목, 없으면 같은 key의 보내지 않은 항목(불러오기 병합으로 id가 바뀐 경우, mergeLoaded):
 * - c.after가 보낸 값과 같으면 뺀다.
 * - 다르면(보내지 않은 값) 그대로 남긴다(E-4).
 * - c가 없으면 아무것도 하지 않는다(보낸 값은 서버에 있다).
 */
export function settleSent(log: readonly LocalChange[], sent: readonly StyleChangeInput[]): LocalChange[] {
  const sentIds = new Set(sent.map((s) => s.id));
  const out = [...log];
  for (const s of sent) {
    const key = changeKey(s);
    let index = out.findIndex((c) => c.id === s.id);
    if (index === -1) index = out.findIndex((c) => !sentIds.has(c.id) && changeKey(c) === key);
    if (index !== -1 && out[index].after.trim() === s.after.trim()) out.splice(index, 1);
  }
  return out;
}

/** 페이지에서 분리된 요소의 항목(key)을 stale로 표시한다(E-6·HMR). 바뀐 것이 없으면 입력 배열을 그대로 돌려준다. */
export function markStale(log: LocalChange[], keys: ReadonlySet<string>): LocalChange[] {
  if (keys.size === 0 || !log.some((c) => !c.stale && keys.has(changeKey(c)))) return log;
  return log.map((c) => (!c.stale && keys.has(changeKey(c)) ? { ...c, stale: true } : c));
}

/**
 * 불러온(복원) 항목과 불러오기 전에 이미 편집한 항목을 합친다.
 * 같은 id는 현재 항목이 우선하고, 같은 key면 복원 항목의 id·before·createdAt(최초 이전값, FR-7)에 현재 after를 얹는다.
 * `dirty`는 저장할 id, `removed`는 저장소에서 지울 id(복원 항목에 흡수된 현재 항목의 id)다.
 */
export function mergeLoaded(
  restored: readonly LocalChange[],
  current: readonly LocalChange[],
): { log: LocalChange[]; dirty: Set<string>; removed: Set<string> } {
  const currentIds = new Set(current.map((c) => c.id));
  const log = restored.filter((r) => !currentIds.has(r.id));
  const dirty = new Set<string>();
  const removed = new Set<string>();
  for (const c of current) {
    const key = changeKey(c);
    const index = log.findIndex((r) => changeKey(r) === key);
    if (index === -1) {
      log.push(c);
      dirty.add(c.id);
      continue;
    }
    const r = log[index];
    log[index] = {
      ...c,
      id: r.id,
      before: r.before,
      createdAt: r.createdAt,
      ...(r.viewport !== undefined ? { viewport: r.viewport } : {}),
      stale: false,
    };
    dirty.add(r.id);
    removed.add(c.id);
  }
  return { log, dirty, removed };
}

/** 이전·다음 목록 차이: 새로 생기거나 바뀐(객체가 다른) id와 사라진 id. */
export function diffLog(prev: readonly LocalChange[], next: readonly LocalChange[]): { dirty: Set<string>; removed: Set<string> } {
  const prevById = new Map(prev.map((c) => [c.id, c]));
  const nextIds = new Set(next.map((c) => c.id));
  const dirty = new Set(next.filter((c) => prevById.get(c.id) !== c).map((c) => c.id));
  const removed = new Set(prev.filter((c) => !nextIds.has(c.id)).map((c) => c.id));
  return { dirty, removed };
}

const EXTERNAL_PACKAGE_MAX = 200;

function isValidChangeOrigin(value: unknown): value is ChangeOrigin {
  return value === 'project' || value === 'node_modules';
}

function sanitizeSourceOrigin(source: StyleChangeInput['source']): StyleChangeInput['source'] {
  const { origin: rawOrigin, externalPackage: rawPkg, ...rest } = source;
  const origin = isValidChangeOrigin(rawOrigin) ? rawOrigin : undefined;
  const externalPackage =
    typeof rawPkg === 'string' && rawPkg.trim() !== '' && rawPkg.length <= EXTERNAL_PACKAGE_MAX ? rawPkg : undefined;
  return {
    ...rest,
    ...(origin !== undefined ? { origin } : {}),
    ...(externalPackage !== undefined ? { externalPackage } : {}),
  };
}

function isValidCssLayerContext(value: unknown): value is CssLayerContext {
  if (!value || typeof value !== 'object') return false;
  const ctx = value as Partial<CssLayerContext>;
  if (!Array.isArray(ctx.documentLayers) || ctx.documentLayers.length > 200) return false;
  if (ctx.documentLayers.some((item) => typeof item !== 'string' || item === '' || item.length > EXTERNAL_PACKAGE_MAX)) {
    return false;
  }
  if (ctx.winningLayer !== null && (typeof ctx.winningLayer !== 'string' || ctx.winningLayer.length > EXTERNAL_PACKAGE_MAX)) {
    return false;
  }
  if (typeof ctx.winningUnlayered !== 'boolean') return false;
  if (ctx.winningImportant !== undefined && typeof ctx.winningImportant !== 'boolean') return false;
  return true;
}

/** 저장소에서 읽은 항목을 복원 상태로 표시한다(E-6). 형태가 맞지 않는 값은 버리고 styleProps는 제거하며 경로를 정규화한다(INT-016·INT-017·INT-018·INT-022). */
export function restoreStale(entries: readonly unknown[], root?: string | null): LocalChange[] {
  return entries.filter(isLocalChange).map((c) => {
    const {
      styleProps: _styleProps,
      component: rawComponent,
      token: rawToken,
      viewport: rawViewport,
      cssContext: rawCssContext,
      ...rest
    } = c;
    const source = rest.source
      ? sanitizeSourceOrigin({ ...rest.source, file: toProjectPath(rest.source.file, root) })
      : null;
    const component = isComponentRuntimeInfo(rawComponent) ? normalizeRuntimeInfo(rawComponent, root) : undefined;
    const token = isValidStyleToken(rawToken) ? { name: rawToken.name, value: rawToken.value } : undefined;
    const viewport = isValidViewport(rawViewport)
      ? { width: rawViewport.width, breakpoint: rawViewport.breakpoint }
      : undefined;
    const cssContext = isValidCssLayerContext(rawCssContext)
      ? {
          documentLayers: [...rawCssContext.documentLayers],
          winningLayer: rawCssContext.winningLayer,
          winningUnlayered: rawCssContext.winningUnlayered,
          ...(rawCssContext.winningImportant !== undefined ? { winningImportant: rawCssContext.winningImportant } : {}),
        }
      : undefined;
    return {
      ...rest,
      source,
      ...(component !== undefined ? { component } : {}),
      ...(token !== undefined ? { token } : {}),
      ...(viewport !== undefined ? { viewport } : {}),
      ...(cssContext !== undefined ? { cssContext } : {}),
      stale: true,
    };
  });
}

function isLocalChange(value: unknown): value is LocalChange {
  if (!value || typeof value !== 'object') return false;
  const c = value as Partial<LocalChange>;
  return (
    typeof c.id === 'string' &&
    typeof c.property === 'string' &&
    typeof c.after === 'string' &&
    typeof c.selectorHint === 'string' &&
    typeof c.pageUrl === 'string' &&
    typeof c.createdAt === 'string' &&
    !!c.before &&
    typeof c.before.computed === 'string' &&
    (c.before.authored === null || typeof c.before.authored === 'string') &&
    (c.source === null || (!!c.source && typeof c.source.file === 'string')) &&
    (c.pseudoState === undefined || isValidPseudoState(c.pseudoState))
  );
}
