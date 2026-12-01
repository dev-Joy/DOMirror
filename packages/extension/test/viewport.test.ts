import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LocalChange } from '../src/change-log.js';
import type { LocalContentChange } from '../src/content-log.js';
import { findBreakpointConflictKeys, renderChanges } from '../src/panel.js';
import {
  breakpointOf,
  currentViewport,
  formatViewportLabel,
  isValidViewport,
  MOBILE_MAX_EXCLUSIVE,
  TABLET_MAX_EXCLUSIVE,
} from '../src/viewport.js';

const SOURCE = { file: 'src/App.tsx', line: 12, column: 5, inherited: false };

function styleChange(overrides: Partial<LocalChange> = {}): LocalChange {
  return {
    id: 'chg-1',
    source: SOURCE,
    selectorHint: 'div.card',
    property: 'padding-top',
    before: { authored: '8px', computed: '8px' },
    after: '16px',
    pageUrl: 'http://127.0.0.1:5173/',
    createdAt: '2026-12-01T00:00:00.000Z',
    stale: false,
    ...overrides,
  };
}

interface FakeNode {
  tagName: string;
  className: string;
  textContent: string;
  type: string;
  disabled: boolean;
  dataset: Record<string, string>;
  children: (FakeNode | string)[];
  append(...nodes: (FakeNode | string)[]): void;
  replaceChildren(...nodes: (FakeNode | string)[]): void;
  addEventListener(event: string, listener: () => void): void;
}

function createFakeElement(tag: string): FakeNode {
  const node: FakeNode = {
    tagName: tag.toUpperCase(),
    className: '',
    textContent: '',
    type: '',
    disabled: false,
    dataset: {},
    children: [],
    append(...nodes) {
      this.children.push(...nodes);
    },
    replaceChildren(...nodes) {
      this.children = [...nodes];
    },
    addEventListener() {
      // no-op
    },
  };
  return node;
}

function collectParagraphs(node: FakeNode | string): { className: string; text: string }[] {
  if (typeof node === 'string') return [];
  const out: { className: string; text: string }[] = [];
  if (node.tagName === 'P') out.push({ className: node.className, text: node.textContent });
  for (const child of node.children) out.push(...collectParagraphs(child));
  return out;
}

describe('viewport 유틸 (INT-022)', () => {
  it('경계값 기준으로 breakpointOf를 정확히 판정한다', () => {
    expect(MOBILE_MAX_EXCLUSIVE).toBe(768);
    expect(TABLET_MAX_EXCLUSIVE).toBe(1024);
    expect(breakpointOf(375)).toBe('mobile');
    expect(breakpointOf(767)).toBe('mobile');
    expect(breakpointOf(768)).toBe('tablet');
    expect(breakpointOf(1023)).toBe('tablet');
    expect(breakpointOf(1024)).toBe('desktop');
    expect(breakpointOf(1440)).toBe('desktop');
  });

  it('currentViewport는 정수·소수·음수를 정규화하고 구간을 계산한다', () => {
    expect(currentViewport(375)).toEqual({ width: 375, breakpoint: 'mobile' });
    expect(currentViewport(767.6)).toEqual({ width: 768, breakpoint: 'tablet' });
    expect(currentViewport(1023.4)).toEqual({ width: 1023, breakpoint: 'tablet' });
    expect(currentViewport(-10)).toEqual({ width: 0, breakpoint: 'mobile' });
  });

  it('isValidViewport는 정상 객체만 통과시키고 손상 값을 거부한다', () => {
    expect(isValidViewport({ width: 0, breakpoint: 'mobile' })).toBe(true);
    expect(isValidViewport({ width: 820, breakpoint: 'tablet' })).toBe(true);
    expect(isValidViewport({ width: 1440, breakpoint: 'desktop' })).toBe(true);

    expect(isValidViewport(null)).toBe(false);
    expect(isValidViewport(undefined)).toBe(false);
    expect(isValidViewport('mobile')).toBe(false);
    expect(isValidViewport({ width: -1, breakpoint: 'mobile' })).toBe(false);
    expect(isValidViewport({ width: 375.5, breakpoint: 'mobile' })).toBe(false);
    expect(isValidViewport({ width: NaN, breakpoint: 'mobile' })).toBe(false);
    expect(isValidViewport({ width: 1200, breakpoint: 'wide' })).toBe(false);
    expect(isValidViewport({ width: '375', breakpoint: 'mobile' })).toBe(false);
  });

  it('formatViewportLabel은 breakpoint · Npx 형식으로 만든다', () => {
    expect(formatViewportLabel({ width: 375, breakpoint: 'mobile' })).toBe('mobile · 375px');
    expect(formatViewportLabel({ width: 820, breakpoint: 'tablet' })).toBe('tablet · 820px');
    expect(formatViewportLabel({ width: 1440, breakpoint: 'desktop' })).toBe('desktop · 1440px');
  });
});

describe('findBreakpointConflictKeys', () => {
  it('같은 baseChangeKey에 서로 다른 breakpoint 구간이 2개 이상이면 충돌 집합에 포함한다', () => {
    const mobile = styleChange({ id: 'c1', viewport: { width: 375, breakpoint: 'mobile' } });
    const desktop = styleChange({ id: 'c2', viewport: { width: 1440, breakpoint: 'desktop' } });
    const otherProp = styleChange({ id: 'c3', property: 'color', viewport: { width: 375, breakpoint: 'mobile' } });

    const conflicts = findBreakpointConflictKeys([mobile, desktop, otherProp]);
    expect(conflicts.size).toBe(1);
    expect(conflicts.has('src/App.tsx:12:5|padding-top')).toBe(true);
    expect(conflicts.has('src/App.tsx:12:5|color')).toBe(false);
  });

  it('단일 구간만 있으면 충돌 집합이 비어 있다', () => {
    const onlyMobile = styleChange({ id: 'c1', viewport: { width: 375, breakpoint: 'mobile' } });
    expect(findBreakpointConflictKeys([onlyMobile]).size).toBe(0);
  });

  it('viewport 없는 레거시 항목과 특정 구간 항목이 같은 속성에 공존하면 충돌로 감지한다', () => {
    const legacy = styleChange({ id: 'c1' });
    const mobile = styleChange({ id: 'c2', viewport: { width: 375, breakpoint: 'mobile' } });
    const conflicts = findBreakpointConflictKeys([legacy, mobile]);
    expect(conflicts.has('src/App.tsx:12:5|padding-top')).toBe(true);
  });
});

describe('renderChanges — 뷰포트 줄 및 충돌 경고 (DOM 스텁)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const noopHandlers = {
    onRevert: () => {},
    onRevertAll: () => {},
    onRevertContent: () => {},
  };

  function setupDocumentStub(): FakeNode {
    vi.stubGlobal('document', {
      createElement: (tag: string) => createFakeElement(tag),
      createTextNode: (text: string) => text,
    });
    return createFakeElement('section');
  }

  it('스타일·콘텐츠 항목에 viewport가 있으면 muted 줄을 렌더하고, 없으면 생략한다', () => {
    const container = setupDocumentStub();
    const withVp = styleChange({ id: 's1', viewport: { width: 375, breakpoint: 'mobile' } });
    const withoutVp = styleChange({ id: 's2', property: 'color' });
    const contentLog: LocalContentChange[] = [
      {
        id: 't1',
        kind: 'text',
        source: SOURCE,
        selectorHint: 'h1.title',
        before: '이전',
        after: '이후',
        diff: [
          { op: 'delete', text: '이전' },
          { op: 'insert', text: '이후' },
        ],
        pageUrl: 'http://127.0.0.1:5173/',
        createdAt: '2026-12-01T00:00:00.000Z',
        viewport: { width: 820, breakpoint: 'tablet' },
        stale: false,
      },
      {
        id: 'r1',
        kind: 'remove',
        source: SOURCE,
        selectorHint: 'p.sub',
        tag: 'p',
        textPreview: '부제',
        pageUrl: 'http://127.0.0.1:5173/',
        createdAt: '2026-12-01T00:00:00.000Z',
        stale: false,
      },
    ];

    renderChanges(container as unknown as HTMLElement, [withVp, withoutVp], noopHandlers, false, contentLog);
    const paragraphs = collectParagraphs(container);
    expect(paragraphs).toContainEqual({ className: 'muted', text: 'mobile · 375px' });
    expect(paragraphs).toContainEqual({ className: 'muted', text: 'tablet · 820px' });
    expect(paragraphs.filter((p) => p.text.includes('다른 구간 변경과 같은 속성'))).toHaveLength(0);
  });

  it('같은 속성에 다른 구간 항목이 공존하면 warn 경고 줄을 렌더한다', () => {
    const container = setupDocumentStub();
    const mobile = styleChange({ id: 's1', viewport: { width: 375, breakpoint: 'mobile' } });
    const desktop = styleChange({ id: 's2', after: '32px', viewport: { width: 1440, breakpoint: 'desktop' } });

    renderChanges(container as unknown as HTMLElement, [mobile, desktop], noopHandlers);
    const paragraphs = collectParagraphs(container);
    const warns = paragraphs.filter(
      (p) => p.className === 'warn' && p.text === '다른 구간 변경과 같은 속성 — 화면 미리보기는 마지막 적용값만 보임',
    );
    expect(warns).toHaveLength(2);
  });
});
