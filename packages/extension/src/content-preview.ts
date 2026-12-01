import type { ContentChangeInput } from '@domirror/shared';
import { applyStyle, restoreStyle, type PrevInline, type RestoreOptions, type StyledElement } from './applier.js';
import {
  contentChangeKey,
  markContentStale,
  recordContentChange,
  removeContentChange,
  sendableContent,
  settleSentContent,
  type LocalContentChange,
  type LocalRemoveContentChange,
  type LocalTextContentChange,
} from './content-log.js';

// 텍스트 노드 미리보기(D-S2)와 요소 숨김 미리보기(D-S3). DOM 노드를 추가·제거·이동하지 않는다(NFR-2).

const SVG_NS = 'http://www.w3.org/2000/svg';
const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

const NON_EDITABLE_TAGS = new Set([
  'input',
  'textarea',
  'select',
  'option',
  'script',
  'style',
  'noscript',
  'template',
  'iframe',
  'canvas',
  'img',
  'video',
  'audio',
  'br',
  'hr',
]);

export const TEXT_EDIT_BLOCKED_CHILDREN_REASON =
  '자식 요소가 있어 텍스트를 직접 편집할 수 없습니다 — 안쪽 요소를 선택하세요';

export interface TextNodeLike {
  readonly nodeType: number;
  nodeValue: string | null;
}

export interface ContentElement extends StyledElement {
  readonly tagName: string;
  readonly namespaceURI?: string | null;
  readonly childNodes: ArrayLike<TextNodeLike>;
  readonly textContent?: string | null;
}

export type TextEditability = { editable: true; text: string } | { editable: false; reason: string };

function collectTextNodes(el: ContentElement): TextNodeLike[] {
  const nodes: TextNodeLike[] = [];
  for (let i = 0; i < el.childNodes.length; i++) {
    const child = el.childNodes[i];
    if (child && child.nodeType === TEXT_NODE) nodes.push(child);
  }
  return nodes;
}

/**
 * 선택 요소의 텍스트 직접 편집 가능 여부를 판정한다(FR-1·E-1·E-2·E-3·E-10).
 */
export function inspectTextEditability(el: ContentElement): TextEditability {
  if (el.namespaceURI === SVG_NS) {
    return { editable: false, reason: 'SVG 요소는 텍스트를 직접 편집할 수 없습니다' };
  }
  const tag = el.tagName.toLowerCase();
  if (NON_EDITABLE_TAGS.has(tag)) {
    return { editable: false, reason: `<${tag}> 요소는 텍스트를 직접 편집할 수 없습니다` };
  }
  for (let i = 0; i < el.childNodes.length; i++) {
    const child = el.childNodes[i];
    if (child && child.nodeType === ELEMENT_NODE) {
      return { editable: false, reason: TEXT_EDIT_BLOCKED_CHILDREN_REASON };
    }
  }
  const textNodes = collectTextNodes(el);
  if (textNodes.length === 0) {
    return { editable: false, reason: '편집할 텍스트가 없습니다' };
  }
  const text = textNodes.map((n) => n.nodeValue ?? '').join('');
  if (text.trim().length === 0) {
    return { editable: false, reason: '편집할 텍스트가 없습니다' };
  }
  return { editable: true, text };
}

/** 삭제 항목의 텍스트 미리보기: 공백을 정규화해 최대 80자로 자른다(FR-5). */
export function previewTextOf(el: ContentElement, maxLength = 80): string {
  const raw =
    el.textContent ??
    collectTextNodes(el)
      .map((n) => n.nodeValue ?? '')
      .join('');
  const normalized = raw.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, Math.max(0, maxLength - 1))}…`;
}

interface TextNodeSnapshot {
  node: TextNodeLike;
  original: string;
}

interface TextElementState {
  nodes: TextNodeSnapshot[];
  original: string;
  after: string;
}

interface RemoveElementState {
  prev: PrevInline;
}

/**
 * 텍스트·삭제 미리보기 적용 이력.
 * - 텍스트: 각 텍스트 노드의 최초 `nodeValue`를 보관하고 첫 노드에 새 값을 쓴다(E-3).
 * - 삭제: `applier.ts`의 `applyStyle`/`restoreStyle`로 인라인 `display: none !important`를 적용·복원한다(D-S3).
 */
export class ContentPreviewer {
  readonly #textByKey = new Map<string, Map<ContentElement, TextElementState>>();
  readonly #removeByKey = new Map<string, Map<ContentElement, RemoveElementState>>();
  readonly #removedElements = new Map<ContentElement, RemoveElementState>();
  readonly #textOriginals = new Map<ContentElement, TextNodeSnapshot[]>();
  readonly #removeOriginals = new Map<ContentElement, PrevInline>();
  readonly #hadStyleAttribute = new Map<ContentElement, boolean>();
  #suspended = false;

  #restoreOptions(el: ContentElement): RestoreOptions {
    return { removeEmptyStyleAttribute: this.#hadStyleAttribute.get(el) === false };
  }

  /**
   * 텍스트 미리보기를 적용한다. `after`가 이 요소의 원래 텍스트와 같으면 원래 노드 값으로 복원한다.
   * 반환값: 해당 key에 원래 값과 다른 요소가 남아 있는지.
   */
  applyText(key: string, el: ContentElement, after: string): boolean {
    let record = this.#textByKey.get(key);
    let state = record?.get(el);
    if (!state) {
      const nodes = collectTextNodes(el);
      if (nodes.length === 0) return (record?.size ?? 0) > 0;
      const snapshots: TextNodeSnapshot[] = nodes.map((node) => ({ node, original: node.nodeValue ?? '' }));
      const original = snapshots.map((s) => s.original).join('');
      if (!this.#textOriginals.has(el)) this.#textOriginals.set(el, snapshots);
      if (!record) this.#textByKey.set(key, (record = new Map()));
      state = { nodes: snapshots, original, after };
      record.set(el, state);
    }

    if (after === state.original) {
      for (const s of state.nodes) s.node.nodeValue = s.original;
      record!.delete(el);
      if (record!.size === 0) {
        this.#textByKey.delete(key);
        return false;
      }
      return true;
    }

    state.after = after;
    state.nodes[0].node.nodeValue = after;
    for (let i = 1; i < state.nodes.length; i++) state.nodes[i].node.nodeValue = '';
    return true;
  }

  /** 요소 숨김 미리보기를 적용한다(`display: none !important`, D-S3). */
  applyRemove(key: string, el: ContentElement): boolean {
    if (!this.#hadStyleAttribute.has(el)) this.#hadStyleAttribute.set(el, el.hasAttribute('style'));
    let record = this.#removeByKey.get(key);
    if (!record) this.#removeByKey.set(key, (record = new Map()));
    const existing = this.#removedElements.get(el);
    if (existing) {
      if (!record.has(el)) record.set(el, existing);
      return true;
    }
    const prev = applyStyle(el, 'display', 'none');
    if (!this.#removeOriginals.has(el)) this.#removeOriginals.set(el, prev);
    const state: RemoveElementState = { prev };
    record.set(el, state);
    this.#removedElements.set(el, state);
    return true;
  }

  /**
   * 삭제 추적 중인 요소의 숨김(`display: none !important`)을 일시 해제해 직전 인라인 `display`로 복원한다(E-7).
   * 삭제 추적 상태 자체는 유지하며, 호출 측은 CSS `display` 편집 직후 `reapplyRemove(el)`로 숨김을 다시 적용해야 한다.
   */
  suspendRemove(el: ContentElement): boolean {
    const state = this.#removedElements.get(el);
    if (!state) return false;
    restoreStyle(el, 'display', state.prev, this.#restoreOptions(el));
    return true;
  }

  /**
   * 삭제 추적 중인 요소에 CSS `display` 편집이 덮어써진 뒤 숨김을 다시 적용한다(E-7).
   * 현재 인라인 `display`를 새 복원값(`prev`)으로 갱신해 삭제 되돌리기 시 CSS 편집값이 돌아오게 한다.
   */
  reapplyRemove(el: ContentElement): void {
    const state = this.#removedElements.get(el);
    if (!state) return;
    state.prev = applyStyle(el, 'display', 'none');
  }

  /**
   * 삭제 추적 중인 연결된(`isConnected`) 모든 요소의 숨김(`display: none !important`)을 보강한다(E-7).
   * 이미 `display: none !important`가 유지 중인 요소는 건너뛰어 직전 복원값(`prev`)이 오염되지 않게 한다.
   */
  reapplyAllRemoved(): void {
    for (const el of this.#removedElements.keys()) {
      if (!el.isConnected) continue;
      if (el.style.getPropertyValue('display') === 'none' && el.style.getPropertyPriority('display') === 'important') {
        continue;
      }
      this.reapplyRemove(el);
    }
  }

  /** 모든 미전송 텍스트·삭제 미리보기를 일시 해제해 원본으로 복원한다(INT-025, 멱등). */
  suspendAll(): void {
    if (this.#suspended) return;
    this.#suspended = true;
    for (const el of this.#removedElements.keys()) {
      if (el.isConnected) this.suspendRemove(el);
    }
    for (const record of this.#textByKey.values()) {
      for (const [el, state] of record) {
        if (!el.isConnected) continue;
        for (const s of state.nodes) s.node.nodeValue = s.original;
      }
    }
  }

  /** 일시 해제했던 미전송 텍스트·삭제 미리보기를 일괄 재적용한다(INT-025, 멱등). */
  resumeAll(): void {
    if (!this.#suspended) return;
    this.#suspended = false;
    for (const record of this.#textByKey.values()) {
      for (const [el, state] of record) {
        if (!el.isConnected) continue;
        state.nodes[0].node.nodeValue = state.after;
        for (let i = 1; i < state.nodes.length; i++) state.nodes[i].node.nodeValue = '';
      }
    }
    this.reapplyAllRemoved();
  }

  isRemoved(el: ContentElement): boolean {
    return this.#removedElements.has(el);
  }

  /** 변경 항목(key)에 연결된 현재 추적 요소 목록을 반환한다(INT-023 FR-1). */
  elementsFor(key: string): ContentElement[] {
    const textRecord = this.#textByKey.get(key);
    if (textRecord) return [...textRecord.keys()];
    const removeRecord = this.#removeByKey.get(key);
    if (removeRecord) return [...removeRecord.keys()];
    return [];
  }

  /** 항목(key) 단위 원복. 문서에 연결된(`isConnected`) 요소만 복원하며, 원본 보기 중에는 내부 맵만 정리한다(E-4·INT-025). */
  revert(key: string): void {
    const textRecord = this.#textByKey.get(key);
    if (textRecord) {
      this.#textByKey.delete(key);
      for (const [el, state] of textRecord) {
        if (this.#suspended || !el.isConnected) continue;
        for (const s of state.nodes) s.node.nodeValue = s.original;
      }
    }
    const removeRecord = this.#removeByKey.get(key);
    if (removeRecord) {
      this.#removeByKey.delete(key);
      for (const [el, state] of removeRecord) {
        this.#removedElements.delete(el);
        if (this.#suspended || !el.isConnected) continue;
        restoreStyle(el, 'display', state.prev, this.#restoreOptions(el));
      }
    }
  }

  /** 전송 성공 후 항목 추적을 끝낸다. 페이지 표시는 유지하고 `restoreAll`용 최초 값은 남긴다. */
  forget(key: string): void {
    this.#textByKey.delete(key);
    const removeRecord = this.#removeByKey.get(key);
    if (removeRecord) {
      this.#removeByKey.delete(key);
      for (const el of removeRecord.keys()) this.#removedElements.delete(el);
    }
  }

  /** 문서에서 분리된 요소를 원복 대상에서 빼고 요소를 잃은 key를 반환한다(E-4). */
  pruneDetached(): Set<string> {
    const keys = new Set<string>();
    for (const [key, record] of this.#textByKey) {
      for (const el of record.keys()) {
        if (el.isConnected) continue;
        record.delete(el);
        keys.add(key);
      }
      if (record.size === 0) this.#textByKey.delete(key);
    }
    for (const [key, record] of this.#removeByKey) {
      for (const el of record.keys()) {
        if (el.isConnected) continue;
        record.delete(el);
        this.#removedElements.delete(el);
        keys.add(key);
      }
      if (record.size === 0) this.#removeByKey.delete(key);
    }
    return keys;
  }

  /** 처음 손대기 전 상태로 모두 되돌린다(NFR-2). */
  restoreAll(): void {
    for (const [el, snapshots] of this.#textOriginals) {
      if (!el.isConnected) continue;
      for (const s of snapshots) s.node.nodeValue = s.original;
    }
    for (const [el, prev] of this.#removeOriginals) {
      if (!el.isConnected) continue;
      restoreStyle(el, 'display', prev, this.#restoreOptions(el));
    }
    this.#textByKey.clear();
    this.#removeByKey.clear();
    this.#removedElements.clear();
    this.#textOriginals.clear();
    this.#removeOriginals.clear();
    this.#hadStyleAttribute.clear();
    this.#suspended = false;
  }
}

/**
 * 텍스트·삭제 편집 상태 조정기(미리보기 + 변경 로그 + 전송 중 잠금).
 * `EditTracker`와 같은 수명주기를 따른다.
 */
export class ContentEditTracker {
  readonly #previewer = new ContentPreviewer();
  #sending = false;

  get sending(): boolean {
    return this.#sending;
  }

  editText(log: readonly LocalContentChange[], el: ContentElement, change: LocalTextContentChange): LocalContentChange[] {
    if (this.#sending) return log as LocalContentChange[];
    const key = contentChangeKey(change);
    return recordContentChange(log, change, this.#previewer.applyText(key, el, change.after));
  }

  removeElement(
    log: readonly LocalContentChange[],
    el: ContentElement,
    change: LocalRemoveContentChange,
  ): LocalContentChange[] {
    if (this.#sending) return log as LocalContentChange[];
    const key = contentChangeKey(change);
    return recordContentChange(log, change, this.#previewer.applyRemove(key, el));
  }

  revert(log: readonly LocalContentChange[], id: string): LocalContentChange[] {
    if (this.#sending) return log as LocalContentChange[];
    const target = log.find((c) => c.id === id);
    if (!target) return log as LocalContentChange[];
    this.#previewer.revert(contentChangeKey(target));
    return removeContentChange(log, id);
  }

  revertAll(log: readonly LocalContentChange[]): LocalContentChange[] {
    if (this.#sending) return log as LocalContentChange[];
    for (const c of log) this.#previewer.revert(contentChangeKey(c));
    return [];
  }

  beginSend(log: readonly LocalContentChange[]): ContentChangeInput[] {
    const changes = sendableContent(log);
    if (changes.length > 0) this.#sending = true;
    return changes;
  }

  /** 변경 항목(key)에 연결된 현재 추적 요소 목록을 반환한다(INT-023 FR-1). */
  elementsFor(key: string): ContentElement[] {
    return this.#previewer.elementsFor(key);
  }

  endSend(log: readonly LocalContentChange[], sent: readonly ContentChangeInput[]): LocalContentChange[] {
    for (const s of sent) this.#previewer.forget(contentChangeKey(s));
    return settleSentContent(log, sent);
  }

  finishSend(): void {
    this.#sending = false;
  }

  pruneDetached(log: LocalContentChange[]): LocalContentChange[] {
    return markContentStale(log, this.#previewer.pruneDetached());
  }

  isRemoved(el: ContentElement): boolean {
    return this.#previewer.isRemoved(el);
  }

  suspendRemove(el: ContentElement): boolean {
    return this.#previewer.suspendRemove(el);
  }

  reapplyRemove(el: ContentElement): void {
    this.#previewer.reapplyRemove(el);
  }

  reapplyAllRemoved(): void {
    this.#previewer.reapplyAllRemoved();
  }

  suspendAll(): void {
    if (this.#sending) return;
    this.#previewer.suspendAll();
  }

  resumeAll(): void {
    if (this.#sending) return;
    this.#previewer.resumeAll();
  }

  restoreAll(): void {
    this.#previewer.restoreAll();
  }
}
