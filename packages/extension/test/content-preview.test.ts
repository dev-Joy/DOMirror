import { describe, expect, it } from 'vitest';
import { applyStyle } from '../src/applier.js';
import type { LocalChange } from '../src/change-log.js';
import type { LocalRemoveContentChange, LocalTextContentChange } from '../src/content-log.js';
import {
  ContentEditTracker,
  ContentPreviewer,
  inspectTextEditability,
  previewTextOf,
  TEXT_EDIT_BLOCKED_CHILDREN_REASON,
} from '../src/content-preview.js';
import { EditTracker } from '../src/edit-tracker.js';
import { wordDiff } from '../src/word-diff.js';
import { FakeContentElement, FakeTextNode } from './fake-element.js';

describe('inspectTextEditability & previewTextOf', () => {
  it('자식 요소가 섞인 요소와 비허용 태그·SVG·빈 텍스트를 차단한다 (AC-15, E-1, E-2, E-10)', () => {
    const withChild = new FakeContentElement({
      tagName: 'p',
      childNodes: [new FakeTextNode('안녕 '), { nodeType: 1, nodeValue: null }],
    });
    expect(inspectTextEditability(withChild)).toEqual({
      editable: false,
      reason: TEXT_EDIT_BLOCKED_CHILDREN_REASON,
    });

    const input = new FakeContentElement({ tagName: 'input', childNodes: [new FakeTextNode('abc')] });
    expect(inspectTextEditability(input).editable).toBe(false);

    const svgText = new FakeContentElement({
      tagName: 'text',
      namespaceURI: 'http://www.w3.org/2000/svg',
      childNodes: [new FakeTextNode('SVG')],
    });
    expect(inspectTextEditability(svgText).editable).toBe(false);

    const whitespaceOnly = new FakeContentElement({ tagName: 'div', childNodes: [new FakeTextNode('   \n\t  ')] });
    expect(inspectTextEditability(whitespaceOnly).editable).toBe(false);

    const empty = new FakeContentElement({ tagName: 'div', childNodes: [] });
    expect(inspectTextEditability(empty).editable).toBe(false);
  });

  it('여러 텍스트 노드를 이어 붙여 편집 가능으로 판정한다 (E-3)', () => {
    const el = new FakeContentElement({
      tagName: 'span',
      childNodes: [new FakeTextNode('Hello '), new FakeTextNode('World')],
    });
    expect(inspectTextEditability(el)).toEqual({ editable: true, text: 'Hello World' });
  });

  it('previewTextOf는 공백을 정규화하고 최대 80자로 자른다', () => {
    const longText = `  ${'가'.repeat(100)}  `;
    const el = new FakeContentElement({ tagName: 'p', childNodes: [new FakeTextNode(longText)] });
    const preview = previewTextOf(el);
    expect(preview.length).toBe(80);
    expect(preview.endsWith('…')).toBe(true);
  });
});

describe('ContentPreviewer', () => {
  it('텍스트 노드 2개 미리보기 → 되돌리기 후 노드별 nodeValue와 노드 수를 보존한다 (AC-4, E-3, NFR-2)', () => {
    const n1 = new FakeTextNode('Hello ');
    const n2 = new FakeTextNode('React');
    const el = new FakeContentElement({ tagName: 'p', childNodes: [n1, n2] });
    const previewer = new ContentPreviewer();

    expect(previewer.applyText('k1', el, 'Hi DOMirror')).toBe(true);
    expect(el.childNodes).toHaveLength(2);
    expect(n1.nodeValue).toBe('Hi DOMirror');
    expect(n2.nodeValue).toBe('');

    previewer.revert('k1');
    expect(el.childNodes).toHaveLength(2);
    expect(n1.nodeValue).toBe('Hello ');
    expect(n2.nodeValue).toBe('React');
  });

  it('텍스트를 원래 값으로 되돌리면 즉시 원복하고 false를 반환한다', () => {
    const n1 = new FakeTextNode('원본');
    const el = new FakeContentElement({ tagName: 'button', childNodes: [n1] });
    const previewer = new ContentPreviewer();

    expect(previewer.applyText('k1', el, '수정')).toBe(true);
    expect(n1.nodeValue).toBe('수정');

    expect(previewer.applyText('k1', el, '원본')).toBe(false);
    expect(n1.nodeValue).toBe('원본');
  });

  it('삭제 미리보기는 display: none !important를 쓰고 되돌리기 후 편집 전 인라인 style을 복원한다 (AC-5, NFR-2)', () => {
    const previewer = new ContentPreviewer();

    // 1) 원래 style 속성이 없는 요소
    const plain = new FakeContentElement({ tagName: 'div' });
    expect(plain.hasAttribute('style')).toBe(false);
    previewer.applyRemove('rm-plain', plain);
    expect(plain.style.getPropertyValue('display')).toBe('none');
    expect(plain.style.getPropertyPriority('display')).toBe('important');
    expect(previewer.isRemoved(plain)).toBe(true);

    previewer.revert('rm-plain');
    expect(plain.style.getPropertyValue('display')).toBe('');
    expect(plain.hasAttribute('style')).toBe(false);
    expect(previewer.isRemoved(plain)).toBe(false);

    // 2) 원래 인라인 display가 있던 요소
    const styled = new FakeContentElement({ tagName: 'div', initialStyle: { display: 'flex', color: 'red' } });
    previewer.applyRemove('rm-styled', styled);
    expect(styled.style.getPropertyValue('display')).toBe('none');
    expect(styled.style.getPropertyPriority('display')).toBe('important');

    previewer.revert('rm-styled');
    expect(styled.style.getPropertyValue('display')).toBe('flex');
    expect(styled.style.getPropertyPriority('display')).toBe('');
    expect(styled.style.getPropertyValue('color')).toBe('red');
    expect(styled.hasAttribute('style')).toBe(true);
  });

  it('삭제된 요소에 CSS display 편집이 일어나도 reapplyRemove 후 되돌리기 시 CSS 편집값을 복원한다 (E-7)', () => {
    const previewer = new ContentPreviewer();
    const el = new FakeContentElement({ tagName: 'div' });

    previewer.applyRemove('rm-1', el);
    expect(el.style.getPropertyValue('display')).toBe('none');

    // CSS 편집으로 display: flex !important가 적용된 상황
    applyStyle(el, 'display', 'flex');
    expect(el.style.getPropertyValue('display')).toBe('flex');

    // 삭제 숨김이 우선 보이도록 재적용
    previewer.reapplyRemove(el);
    expect(el.style.getPropertyValue('display')).toBe('none');
    expect(el.style.getPropertyPriority('display')).toBe('important');

    // 삭제를 되돌리면 CSS 편집값(flex !important)이 복원된다.
    previewer.revert('rm-1');
    expect(el.style.getPropertyValue('display')).toBe('flex');
    expect(el.style.getPropertyPriority('display')).toBe('important');
  });

  it('분리된 요소(isConnected=false)는 pruneDetached로 감지하고 revert에서 건드리지 않는다 (E-4)', () => {
    const n1 = new FakeTextNode('초기');
    const el = new FakeContentElement({ tagName: 'p', childNodes: [n1] });
    const previewer = new ContentPreviewer();

    previewer.applyText('k1', el, '변경');
    el.isConnected = false;

    const detached = previewer.pruneDetached();
    expect(detached).toEqual(new Set(['k1']));
    expect(n1.nodeValue).toBe('변경');
  });
});

describe('ContentEditTracker', () => {
  it('편집·삭제·전송 잠금·정산·되돌리기 수명주기를 관리한다', () => {
    const tracker = new ContentEditTracker();
    const n1 = new FakeTextNode('지금 시작하기');
    const el = new FakeContentElement({ tagName: 'button', childNodes: [n1] });
    const rmEl = new FakeContentElement({ tagName: 'p', childNodes: [new FakeTextNode('안내')] });

    const txtChange: LocalTextContentChange = {
      id: 'txt-1',
      kind: 'text',
      source: { file: 'src/App.tsx', line: 10, column: 3, inherited: false },
      selectorHint: 'button',
      before: '지금 시작하기',
      after: '무료로 시작하기',
      diff: wordDiff('지금 시작하기', '무료로 시작하기'),
      pageUrl: 'http://localhost:5173/',
      createdAt: '2026-11-29T00:00:00.000Z',
      stale: false,
    };
    const rmChange: LocalRemoveContentChange = {
      id: 'rm-1',
      kind: 'remove',
      source: { file: 'src/App.tsx', line: 15, column: 3, inherited: false },
      selectorHint: 'p',
      tag: 'p',
      textPreview: '안내',
      pageUrl: 'http://localhost:5173/',
      createdAt: '2026-11-29T00:00:00.000Z',
      stale: false,
    };

    let log = tracker.editText([], el, txtChange);
    log = tracker.removeElement(log, rmEl, rmChange);
    expect(log).toHaveLength(2);
    expect(n1.nodeValue).toBe('무료로 시작하기');
    expect(tracker.isRemoved(rmEl)).toBe(true);

    // 전송 중 잠금
    const sent = tracker.beginSend(log);
    expect(tracker.sending).toBe(true);
    expect(sent).toHaveLength(2);
    expect(tracker.revert(log, 'txt-1')).toBe(log);

    // 정산 후 잠금 해제
    log = tracker.endSend(log, sent);
    tracker.finishSend();
    expect(tracker.sending).toBe(false);
    expect(log).toEqual([]);
    // 전송 성공 후에도 페이지 표시는 유지되고, restoreAll로 원복된다.
    expect(n1.nodeValue).toBe('무료로 시작하기');
    expect(rmEl.style.getPropertyValue('display')).toBe('none');

    tracker.restoreAll();
    expect(n1.nodeValue).toBe('지금 시작하기');
    expect(rmEl.style.getPropertyValue('display')).toBe('');
  });
});

describe('EditTracker + ContentEditTracker 연동 (E-7, NFR-2)', () => {
  const source = { file: 'src/App.tsx', line: 20, column: 3, inherited: false } as const;

  const makeRemoveChange = (id = 'rm-1'): LocalRemoveContentChange => ({
    id,
    kind: 'remove',
    source,
    selectorHint: 'div.card',
    tag: 'div',
    textPreview: '카드',
    pageUrl: 'http://localhost:5173/',
    createdAt: '2026-11-30T00:00:00.000Z',
    stale: false,
  });

  const makeDisplayChange = (after: string, beforeComputed = 'block', id = 'css-1'): LocalChange => ({
    id,
    source,
    selectorHint: 'div.card',
    property: 'display',
    before: { computed: beforeComputed, authored: null },
    after,
    pageUrl: 'http://localhost:5173/',
    createdAt: '2026-11-30T00:00:00.000Z',
    stale: false,
  });

  /** content.ts의 #edit('display', ...) 연동 시퀀스를 그대로 재현한다. */
  const editDisplayWhileRemoved = (
    editTracker: EditTracker,
    contentTracker: ContentEditTracker,
    cssLog: LocalChange[],
    el: FakeContentElement,
    after: string,
    beforeComputed = 'block',
  ): LocalChange[] => {
    const suspended = contentTracker.suspendRemove(el);
    try {
      return editTracker.edit(cssLog, el, makeDisplayChange(after, beforeComputed));
    } finally {
      if (suspended) contentTracker.reapplyRemove(el);
    }
  };

  it('① 삭제 먼저 → CSS display 편집 → revertAll 후 원본 인라인으로 복원되며 display: none !important가 남지 않는다', () => {
    const editTracker = new EditTracker();
    const contentTracker = new ContentEditTracker();

    // 원래 style 속성이 없던 요소
    const plain = new FakeContentElement({ tagName: 'div' });
    let contentLog = contentTracker.removeElement([], plain, makeRemoveChange('rm-plain'));
    let cssLog = editDisplayWhileRemoved(editTracker, contentTracker, [], plain, 'flex');

    expect(plain.style.getPropertyValue('display')).toBe('none');
    expect(plain.style.getPropertyPriority('display')).toBe('important');

    contentLog = contentTracker.revertAll(contentLog);
    cssLog = editTracker.revertAll(cssLog);
    expect(contentLog).toEqual([]);
    expect(cssLog).toEqual([]);
    expect(plain.style.getPropertyValue('display')).toBe('');
    expect(plain.style.getPropertyPriority('display')).toBe('');
    expect(plain.hasAttribute('style')).toBe(false);

    // 원래 인라인 display가 있던 요소
    const styled = new FakeContentElement({ tagName: 'div', initialStyle: { display: 'inline-block', color: 'red' } });
    contentLog = contentTracker.removeElement([], styled, makeRemoveChange('rm-styled'));
    cssLog = editDisplayWhileRemoved(editTracker, contentTracker, [], styled, 'flex', 'inline-block');

    contentTracker.revertAll(contentLog);
    editTracker.revertAll(cssLog);
    expect(styled.style.getPropertyValue('display')).toBe('inline-block');
    expect(styled.style.getPropertyPriority('display')).toBe('');
    expect(styled.style.getPropertyValue('color')).toBe('red');
    expect(styled.hasAttribute('style')).toBe(true);
  });

  it('② 삭제 먼저 → CSS display 편집 → dispose(restoreAll) 후 원본 인라인으로 복원된다', () => {
    const editTracker = new EditTracker();
    const contentTracker = new ContentEditTracker();
    const el = new FakeContentElement({ tagName: 'div', initialStyle: { display: 'grid' } });

    contentTracker.removeElement([], el, makeRemoveChange());
    editDisplayWhileRemoved(editTracker, contentTracker, [], el, 'flex', 'grid');

    expect(el.style.getPropertyValue('display')).toBe('none');
    expect(el.style.getPropertyPriority('display')).toBe('important');

    // Session.dispose() 순서: contentTracker.restoreAll() → editTracker.restoreAll()
    contentTracker.restoreAll();
    editTracker.restoreAll();
    expect(el.style.getPropertyValue('display')).toBe('grid');
    expect(el.style.getPropertyPriority('display')).toBe('');
  });

  it('③ 삭제 먼저 → CSS display 편집 → 삭제 되돌리기(flex 표시) → CSS display 되돌리기(원본 복원)', () => {
    const editTracker = new EditTracker();
    const contentTracker = new ContentEditTracker();
    const el = new FakeContentElement({ tagName: 'div' });

    let contentLog = contentTracker.removeElement([], el, makeRemoveChange());
    let cssLog = editDisplayWhileRemoved(editTracker, contentTracker, [], el, 'flex');

    expect(el.style.getPropertyValue('display')).toBe('none');

    // 삭제 되돌리기 → CSS 편집값(flex !important) 표시
    contentLog = contentTracker.revert(contentLog, 'rm-1');
    expect(contentLog).toEqual([]);
    expect(el.style.getPropertyValue('display')).toBe('flex');
    expect(el.style.getPropertyPriority('display')).toBe('important');

    // CSS display 되돌리기 → 원본 인라인 복원
    cssLog = editTracker.revert(cssLog, 'css-1');
    expect(cssLog).toEqual([]);
    expect(el.style.getPropertyValue('display')).toBe('');
    expect(el.style.getPropertyPriority('display')).toBe('');
    expect(el.hasAttribute('style')).toBe(false);
  });

  it('④ 삭제 먼저 → CSS display 편집 → CSS 되돌리기 + reapplyAllRemoved() → 숨김 유지 → 삭제 되돌리기 → 원본 복원', () => {
    const editTracker = new EditTracker();
    const contentTracker = new ContentEditTracker();
    const el = new FakeContentElement({ tagName: 'div', initialStyle: { display: 'block' } });
    // 비선택·비영향 다른 삭제 요소의 prev가 오염되지 않는지도 함께 검증한다.
    const otherRemoved = new FakeContentElement({ tagName: 'section', initialStyle: { display: 'inline-flex' } });

    let contentLog = contentTracker.removeElement([], el, makeRemoveChange('rm-1'));
    contentLog = contentTracker.removeElement(contentLog, otherRemoved, {
      ...makeRemoveChange('rm-2'),
      source: { file: 'src/Other.tsx', line: 5, column: 1, inherited: false },
      selectorHint: 'section.other',
    });
    let cssLog = editDisplayWhileRemoved(editTracker, contentTracker, [], el, 'flex');

    // CSS display 되돌리기 후 reapplyAllRemoved() 호출
    cssLog = editTracker.revert(cssLog, 'css-1');
    contentTracker.reapplyAllRemoved();
    expect(cssLog).toEqual([]);
    expect(el.style.getPropertyValue('display')).toBe('none');
    expect(el.style.getPropertyPriority('display')).toBe('important');

    // 삭제 되돌리기 → 원본 복원
    contentLog = contentTracker.revert(contentLog, 'rm-1');
    expect(el.style.getPropertyValue('display')).toBe('block');
    expect(el.style.getPropertyPriority('display')).toBe('');

    // 영향받지 않은 다른 삭제 요소도 원본 display가 보존된다.
    contentLog = contentTracker.revert(contentLog, 'rm-2');
    expect(contentLog).toEqual([]);
    expect(otherRemoved.style.getPropertyValue('display')).toBe('inline-flex');
    expect(otherRemoved.style.getPropertyPriority('display')).toBe('');
  });

  it('⑤ 다중 텍스트 노드 + 삭제 미리보기 3회 왕복 후 revertAll 시 100% 원복하며 멱등하다 (INT-025 AC-1·AC-2·E-3)', () => {
    const n1 = new FakeTextNode('Hello ');
    const n2 = new FakeTextNode('World');
    const textEl = new FakeContentElement({ tagName: 'p', childNodes: [n1, n2] });
    const rmEl = new FakeContentElement({ tagName: 'div', initialStyle: { display: 'grid' } });
    const previewer = new ContentPreviewer();

    previewer.applyText('txt-1', textEl, '안녕 DOMirror');
    previewer.applyRemove('rm-1', rmEl);

    for (let i = 0; i < 3; i++) {
      previewer.suspendAll();
      previewer.suspendAll(); // 멱등
      expect(n1.nodeValue).toBe('Hello ');
      expect(n2.nodeValue).toBe('World');
      expect(rmEl.style.getPropertyValue('display')).toBe('grid');
      expect(rmEl.style.getPropertyPriority('display')).toBe('');

      previewer.resumeAll();
      previewer.resumeAll(); // 멱등
      expect(n1.nodeValue).toBe('안녕 DOMirror');
      expect(n2.nodeValue).toBe('');
      expect(rmEl.style.getPropertyValue('display')).toBe('none');
      expect(rmEl.style.getPropertyPriority('display')).toBe('important');
    }

    previewer.revert('txt-1');
    previewer.revert('rm-1');
    expect(n1.nodeValue).toBe('Hello ');
    expect(n2.nodeValue).toBe('World');
    expect(rmEl.style.getPropertyValue('display')).toBe('grid');
    expect(rmEl.style.getPropertyPriority('display')).toBe('');
  });

  it('⑥ E-7 스타일 display + 삭제 동일 요소 결합 왕복 3회 후 revertAll 시 원본 display로 복원된다 (INT-025 E-2)', () => {
    const editTracker = new EditTracker();
    const contentTracker = new ContentEditTracker();
    const el = new FakeContentElement({ tagName: 'div', initialStyle: { display: 'inline-block' } });

    let contentLog = contentTracker.removeElement([], el, makeRemoveChange('rm-1'));
    let cssLog = editDisplayWhileRemoved(editTracker, contentTracker, [], el, 'flex', 'inline-block');

    for (let i = 0; i < 3; i++) {
      // 원본 보기: contentTracker.suspendAll() → editTracker.suspendPreview()
      contentTracker.suspendAll();
      editTracker.suspendPreview();
      expect(el.style.getPropertyValue('display')).toBe('inline-block');
      expect(el.style.getPropertyPriority('display')).toBe('');

      // 변경 보기: editTracker.resumePreview() → contentTracker.resumeAll()
      editTracker.resumePreview();
      contentTracker.resumeAll();
      expect(el.style.getPropertyValue('display')).toBe('none');
      expect(el.style.getPropertyPriority('display')).toBe('important');
    }

    contentLog = contentTracker.revertAll(contentLog);
    cssLog = editTracker.revertAll(cssLog);
    expect(contentLog).toEqual([]);
    expect(cssLog).toEqual([]);
    expect(el.style.getPropertyValue('display')).toBe('inline-block');
    expect(el.style.getPropertyPriority('display')).toBe('');
  });

  it('⑦ 원본 보기 중 삭제 항목을 개별 되돌리기해도 나머지 원본 표시가 깨지지 않고 재적용 시 CSS 편집값이 보인다 (INT-025 E-2+E-4)', () => {
    const editTracker = new EditTracker();
    const contentTracker = new ContentEditTracker();
    const el = new FakeContentElement({ tagName: 'div', initialStyle: { display: 'block' } });

    let contentLog = contentTracker.removeElement([], el, makeRemoveChange('rm-1'));
    const cssLog = editDisplayWhileRemoved(editTracker, contentTracker, [], el, 'flex', 'block');

    // 원본 보기 진입
    contentTracker.suspendAll();
    editTracker.suspendPreview();
    expect(el.style.getPropertyValue('display')).toBe('block');

    // 원본 보기 중 삭제 항목 개별 되돌리기: DOM은 원본(block)을 유지하고 내부 삭제 맵만 제거한다.
    contentLog = contentTracker.revert(contentLog, 'rm-1');
    expect(contentLog).toEqual([]);
    expect(contentTracker.isRemoved(el)).toBe(false);
    expect(el.style.getPropertyValue('display')).toBe('block');

    // 변경 보기 복귀: CSS display: flex !important만 재적용된다.
    editTracker.resumePreview();
    contentTracker.resumeAll();
    expect(el.style.getPropertyValue('display')).toBe('flex');
    expect(el.style.getPropertyPriority('display')).toBe('important');

    editTracker.revertAll(cssLog);
    expect(el.style.getPropertyValue('display')).toBe('block');
    expect(el.style.getPropertyPriority('display')).toBe('');
  });

  it('⑧ isConnected=false 요소는 suspendAll/resumeAll에서 안전하게 건너뛰고, sending 중에는 무시한다 (INT-025 E-1·E-7)', () => {
    const n1 = new FakeTextNode('초기');
    const detachedText = new FakeContentElement({ tagName: 'p', childNodes: [n1] });
    const detachedRm = new FakeContentElement({ tagName: 'div' });
    const previewer = new ContentPreviewer();

    previewer.applyText('t1', detachedText, '변경');
    previewer.applyRemove('r1', detachedRm);
    detachedText.isConnected = false;
    detachedRm.isConnected = false;

    expect(() => previewer.suspendAll()).not.toThrow();
    expect(n1.nodeValue).toBe('변경');
    expect(detachedRm.style.getPropertyValue('display')).toBe('none');
    expect(() => previewer.resumeAll()).not.toThrow();

    // ContentEditTracker sending 중 무시
    const tracker = new ContentEditTracker();
    const el = new FakeContentElement({ tagName: 'div' });
    const log = tracker.removeElement([], el, makeRemoveChange('rm-send'));
    tracker.beginSend(log);
    tracker.suspendAll();
    expect(el.style.getPropertyValue('display')).toBe('none');
    tracker.finishSend();
  });
});
