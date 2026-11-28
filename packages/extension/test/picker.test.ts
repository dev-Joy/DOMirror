import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPicker, elementBlockedReason, frameBlockedReason } from '../src/picker.js';

describe('frameBlockedReason', () => {
  it('iframe·frame 태그는 iframe 사유로 차단한다', () => {
    expect(frameBlockedReason('IFRAME')).toBe('iframe');
    expect(frameBlockedReason('FRAME')).toBe('iframe');
    expect(frameBlockedReason('iframe')).toBe('iframe');
  });

  it('그 밖의 태그나 포커스 없음은 차단하지 않는다', () => {
    expect(frameBlockedReason('BODY')).toBeNull();
    expect(frameBlockedReason('BUTTON')).toBeNull();
    expect(frameBlockedReason('FRAMESET')).toBeNull();
    expect(frameBlockedReason(null)).toBeNull();
    expect(frameBlockedReason(undefined)).toBeNull();
  });
});

describe('elementBlockedReason (INT-013 AC-6)', () => {
  const html = { tagName: 'HTML' };
  const body = { tagName: 'BODY' };
  const doc = { documentElement: html, body };

  it('문서의 <html>·<body>는 root-element로 차단한다', () => {
    expect(elementBlockedReason(html, doc)).toBe('root-element');
    expect(elementBlockedReason(body, doc)).toBe('root-element');
  });

  it('일반 요소는 차단하지 않고 프레임은 iframe 사유다', () => {
    expect(elementBlockedReason({ tagName: 'DIV' }, doc)).toBeNull();
    expect(elementBlockedReason({ tagName: 'IFRAME' }, doc)).toBe('iframe');
  });

  it('이 문서의 body가 아닌 BODY 태그는 차단하지 않는다 (동일성 비교)', () => {
    expect(elementBlockedReason({ tagName: 'BODY' }, doc)).toBeNull();
    expect(elementBlockedReason({ tagName: 'HTML' }, { documentElement: undefined, body: null })).toBeNull();
  });
});

interface StubNode {
  className: string;
  hidden: boolean;
  textContent: string;
  offsetHeight: number;
  style: Record<string, string>;
  removed: boolean;
  classList: {
    classes: Set<string>;
    toggle(name: string, force?: boolean): void;
    remove(name: string): void;
  };
  remove(): void;
}

function makeStubDiv(): StubNode {
  const classes = new Set<string>();
  const node: StubNode = {
    className: '',
    hidden: false,
    textContent: '',
    offsetHeight: 17,
    style: {},
    removed: false,
    classList: {
      classes,
      toggle(name: string, force?: boolean) {
        if (force === undefined) {
          if (classes.has(name)) classes.delete(name);
          else classes.add(name);
        } else if (force) {
          classes.add(name);
        } else {
          classes.delete(name);
        }
      },
      remove(name: string) {
        classes.delete(name);
      },
    },
    remove() {
      node.removed = true;
    },
  };
  return node;
}

describe('Picker.highlight (INT-015 FR-6)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function setupPicker() {
    const html = { tagName: 'HTML' };
    const body = { tagName: 'BODY' };
    const appended: StubNode[] = [];

    vi.stubGlobal('document', {
      documentElement: html,
      body,
      activeElement: null,
      createElement: () => makeStubDiv(),
    });
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });

    const overlayRoot = {
      append: (...nodes: StubNode[]) => {
        appended.push(...nodes);
      },
    } as unknown as ShadowRoot;

    const picker = createPicker(() => {}, {
      overlayRoot,
      isOwn: () => false,
      onBlocked: () => {},
    });
    picker.start();
    const [outline, label] = appended;
    return { picker, outline, label, html, body };
  }

  function makeFakeElement(tagName: string, isConnected: boolean): Element {
    return {
      tagName,
      isConnected,
      parentElement: null,
      getBoundingClientRect: () => ({ left: 10, top: 40, width: 120, height: 32 }),
      getAttribute: () => null,
      closest: () => null,
    } as unknown as Element;
  }

  it('연결된 유효 요소를 지정 라벨로 프리뷰 하이라이트하고 null로 해제한다', () => {
    const { picker, outline, label } = setupPicker();
    const el = makeFakeElement('SECTION', true);

    picker.highlight(el, 'ProductCard');
    expect(outline.hidden).toBe(false);
    expect(outline.style.left).toBe('10px');
    expect(outline.style.width).toBe('120px');
    expect(label.hidden).toBe(false);
    expect(label.textContent).toBe('ProductCard');

    picker.highlight(null);
    expect(outline.hidden).toBe(true);
    expect(label.hidden).toBe(true);
  });

  it('비연결 요소나 차단 대상(body·iframe)은 프리뷰를 해제하고 표시하지 않는다', () => {
    const { picker, outline, label, body } = setupPicker();
    const valid = makeFakeElement('DIV', true);
    const detached = makeFakeElement('DIV', false);
    const iframe = makeFakeElement('IFRAME', true);

    picker.highlight(valid, 'Card');
    expect(outline.hidden).toBe(false);

    picker.highlight(detached, 'Card');
    expect(outline.hidden).toBe(true);
    expect(label.hidden).toBe(true);

    picker.highlight(valid, 'Card');
    picker.highlight(body as unknown as Element, 'Body');
    expect(outline.hidden).toBe(true);

    picker.highlight(valid, 'Card');
    picker.highlight(iframe, 'Frame');
    expect(outline.hidden).toBe(true);
  });

  it('stop() 호출 시 오버레이와 외부 프리뷰 상태를 정리한다', () => {
    const { picker, outline, label } = setupPicker();
    const valid = makeFakeElement('DIV', true);
    picker.highlight(valid, 'Card');
    picker.stop();
    expect(outline.removed).toBe(true);
    expect(label.removed).toBe(true);
  });
});
