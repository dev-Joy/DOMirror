import { describe, expect, it } from 'vitest';
import {
  PSEUDO_EDIT_ATTR,
  PSEUDO_MIRROR_ATTR,
  PSEUDO_TARGET_ATTR,
  type PseudoStyleSnapshot,
} from '../src/css-read.js';
import { PseudoStateController } from '../src/pseudo-state.js';

interface FakeStyleEl {
  tagName: string;
  attrs: Map<string, string>;
  textContent: string;
  parent: FakeContainer | null;
  setAttribute(name: string, value: string): void;
  hasAttribute(name: string): boolean;
  getAttribute(name: string): string | null;
  remove(): void;
}

class FakeContainer {
  children: FakeStyleEl[] = [];
  appendChild(node: FakeStyleEl): FakeStyleEl {
    node.parent = this;
    this.children.push(node);
    return node;
  }
}

function createFakeDom() {
  const head = new FakeContainer();
  const doc = {
    head,
    documentElement: head,
    createElement(tag: string): FakeStyleEl {
      const attrs = new Map<string, string>();
      const node: FakeStyleEl = {
        tagName: tag.toUpperCase(),
        attrs,
        textContent: '',
        parent: null,
        setAttribute(name: string, value: string) {
          attrs.set(name, value);
        },
        hasAttribute(name: string) {
          return attrs.has(name);
        },
        getAttribute(name: string) {
          return attrs.get(name) ?? null;
        },
        remove() {
          if (!node.parent) return;
          const idx = node.parent.children.indexOf(node);
          if (idx >= 0) node.parent.children.splice(idx, 1);
          node.parent = null;
        },
      };
      return node;
    },
  };

  function makeElement(root: unknown = doc): { el: Element; attrs: Map<string, string> } {
    const attrs = new Map<string, string>();
    const el = {
      ownerDocument: doc,
      getRootNode: () => root,
      setAttribute: (name: string, value: string) => attrs.set(name, value),
      removeAttribute: (name: string) => attrs.delete(name),
      getAttribute: (name: string) => attrs.get(name) ?? null,
      hasAttribute: (name: string) => attrs.has(name),
    } as unknown as Element;
    return { el, attrs };
  }

  return { doc, head, makeElement };
}

function makeSnapshot(overrides: Partial<PseudoStyleSnapshot> = {}): PseudoStyleSnapshot {
  return {
    authored: new Map([['background-color', '#2563eb']]),
    rules: [
      {
        declarations: [
          { property: 'background-color', value: '#2563eb', important: false },
          { property: 'color', value: '#ffffff', important: true },
        ],
        specificity: [0, 2, 0],
        order: 0,
      },
    ],
    inaccessibleSheets: 0,
    ...overrides,
  };
}

describe('PseudoStateController (INT-024 FR-3·FR-5·FR-7·NFR-4·E-5·E-9)', () => {
  it('activate 시 마커 속성 부여 및 미러 <style> 주입(!important 보존), deactivate 시 완전 정리', () => {
    const { head, makeElement } = createFakeDom();
    const { el, attrs } = makeElement();
    const ctrl = new PseudoStateController();

    const active = ctrl.activate(el, ':hover', makeSnapshot({ inaccessibleSheets: 1 }));
    expect(active).toEqual({ element: el, state: ':hover', inaccessibleSheets: 1, matchedRuleCount: 1 });
    expect(ctrl.getActive()).toEqual(active);

    const token = attrs.get(PSEUDO_TARGET_ATTR);
    expect(token).toBeTruthy();
    expect(head.children).toHaveLength(1);
    expect(head.children[0].hasAttribute(PSEUDO_MIRROR_ATTR)).toBe(true);
    expect(head.children[0].textContent).toContain(`[${PSEUDO_TARGET_ATTR}="${token}"]`);
    expect(head.children[0].textContent).toContain('background-color: #2563eb;');
    expect(head.children[0].textContent).toContain('color: #ffffff !important;');

    ctrl.deactivate();
    expect(ctrl.getActive()).toBeNull();
    expect(attrs.has(PSEUDO_TARGET_ATTR)).toBe(false);
    expect(head.children).toHaveLength(0);
  });

  it('매칭 규칙 0건이면 미러 <style>을 주입하지 않고 상태만 활성화한다 (E-2)', () => {
    const { head, makeElement } = createFakeDom();
    const { el, attrs } = makeElement();
    const ctrl = new PseudoStateController();

    const active = ctrl.activate(el, ':focus', { authored: new Map(), rules: [], inaccessibleSheets: 0 });
    expect(active.matchedRuleCount).toBe(0);
    expect(attrs.has(PSEUDO_TARGET_ATTR)).toBe(true);
    expect(head.children).toHaveLength(0);
  });

  it('상태별 편집 setEdit / removeEdit / 재활성화 시 미러 뒤에 편집 <style>을 !important로 주입한다', () => {
    const { head, makeElement } = createFakeDom();
    const { el } = makeElement();
    const ctrl = new PseudoStateController();

    ctrl.activate(el, ':hover', makeSnapshot());
    ctrl.setEdit(el, ':hover', 'background-color', '#10b981; } body { color: red');
    expect(head.children).toHaveLength(2);
    expect(head.children[0].hasAttribute(PSEUDO_MIRROR_ATTR)).toBe(true);
    expect(head.children[1].hasAttribute(PSEUDO_EDIT_ATTR)).toBe(true);
    expect(head.children[1].textContent).toContain('background-color: #10b981  body  color: red !important;');

    // 다른 상태로 전환 후 다시 :hover를 켜면 기존 편집분이 유지되어 주입된다.
    ctrl.activate(el, ':focus', { authored: new Map(), rules: [], inaccessibleSheets: 0 });
    expect(head.children).toHaveLength(0);

    ctrl.activate(el, ':hover', makeSnapshot());
    expect(head.children).toHaveLength(2);
    expect(head.children[1].hasAttribute(PSEUDO_EDIT_ATTR)).toBe(true);

    ctrl.removeEdit(el, ':hover', 'background-color');
    expect(head.children).toHaveLength(1);
    expect(head.children[0].hasAttribute(PSEUDO_MIRROR_ATTR)).toBe(true);
  });

  it('ShadowRoot 내부 요소는 해당 ShadowRoot에 <style>을 주입하고 dispose 시 모두 정리한다 (E-5)', () => {
    const { head, makeElement } = createFakeDom();
    const shadow = Object.assign(new FakeContainer(), { host: {} });
    const { el, attrs } = makeElement(shadow);
    const ctrl = new PseudoStateController();

    ctrl.activate(el, ':active', makeSnapshot());
    ctrl.setEdit(el, ':active', 'opacity', '0.8');

    expect(head.children).toHaveLength(0);
    expect(shadow.children).toHaveLength(2);

    ctrl.dispose();
    expect(shadow.children).toHaveLength(0);
    expect(attrs.has(PSEUDO_TARGET_ATTR)).toBe(false);
    expect(ctrl.getActive()).toBeNull();
  });

  it('setEditsSuspended(true/false)는 미러 <style>을 유지한 채 편집 <style>만 일시 해제·재적용한다 (INT-025)', () => {
    const { head, makeElement } = createFakeDom();
    const { el } = makeElement();
    const ctrl = new PseudoStateController();

    ctrl.activate(el, ':hover', makeSnapshot());
    ctrl.setEdit(el, ':hover', 'color', 'crimson');
    expect(head.children).toHaveLength(2);

    ctrl.setEditsSuspended(true);
    expect(head.children).toHaveLength(1);
    expect(head.children[0].hasAttribute(PSEUDO_MIRROR_ATTR)).toBe(true);

    ctrl.setEditsSuspended(false);
    expect(head.children).toHaveLength(2);
    expect(head.children[1].hasAttribute(PSEUDO_EDIT_ATTR)).toBe(true);
    expect(head.children[1].textContent).toContain('color: crimson !important;');

    ctrl.dispose();
    expect(head.children).toHaveLength(0);
  });
});
