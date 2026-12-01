// 의사 상태(:hover·:focus·:focus-visible·:active) 강제 미리보기 및 상태별 편집 오버라이드 관리(INT-024).
// 대상 요소에는 전용 마커 속성(data-domirror-pseudo-target)만 부여하고, 스타일은 전용 <style> 2개로 격리한다.

import type { PseudoState } from '@domirror/shared';
import {
  PSEUDO_EDIT_ATTR,
  PSEUDO_MIRROR_ATTR,
  PSEUDO_TARGET_ATTR,
  type PseudoStyleSnapshot,
} from './css-read.js';

export interface ActivePseudoState {
  element: Element;
  state: PseudoState;
  inaccessibleSheets: number;
  matchedRuleCount: number;
}

interface InternalActive extends ActivePseudoState {
  token: string;
}

function sanitizeProperty(property: string): string {
  return property.replace(/[^A-Za-z0-9_-]/g, '');
}

function sanitizeValue(value: string): string {
  return value.replace(/[;{}\r\n]/g, '').trim();
}

function containerFor(el: Element): ParentNode | null {
  const root = typeof el.getRootNode === 'function' ? el.getRootNode() : null;
  const doc = el.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
  const isShadow =
    (typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot) ||
    (root !== null && root !== doc && 'host' in root);
  if (isShadow && root) return root as ShadowRoot;
  return doc?.head ?? doc?.documentElement ?? null;
}

export class PseudoStateController {
  #active: InternalActive | null = null;
  #mirrorStyle: HTMLStyleElement | null = null;
  #editStyle: HTMLStyleElement | null = null;
  readonly #edits = new Map<Element, Map<PseudoState, Map<string, string>>>();
  #editsSuspended = false;
  #seq = 0;

  /**
   * 대상 요소에 의사 상태를 활성화한다. 기존 활성 상태가 있으면 먼저 해제한다(FR-1·FR-3).
   * 매칭 규칙은 `<style data-domirror-pseudo-mirror>`로, 기존 상태별 편집분은 `<style data-domirror-pseudo-edit>`로 주입한다.
   */
  activate(el: Element, state: PseudoState, snapshot: PseudoStyleSnapshot): ActivePseudoState {
    if (this.#active) this.deactivate();

    const token = `ps-${++this.#seq}`;
    el.setAttribute(PSEUDO_TARGET_ATTR, token);

    const container = containerFor(el);
    if (container && snapshot.rules.length > 0) {
      const blocks: string[] = [];
      for (const rule of snapshot.rules) {
        const decls: string[] = [];
        for (const d of rule.declarations) {
          const prop = sanitizeProperty(d.property);
          const val = sanitizeValue(d.value);
          if (!prop || !val) continue;
          decls.push(`${prop}: ${val}${d.important ? ' !important' : ''};`);
        }
        if (decls.length > 0) {
          blocks.push(`[${PSEUDO_TARGET_ATTR}="${token}"] { ${decls.join(' ')} }`);
        }
      }
      if (blocks.length > 0) {
        const doc = el.ownerDocument ?? document;
        const style = doc.createElement('style');
        style.setAttribute(PSEUDO_MIRROR_ATTR, '');
        style.textContent = blocks.join('\n');
        container.appendChild(style);
        this.#mirrorStyle = style;
      }
    }

    this.#active = {
      element: el,
      state,
      inaccessibleSheets: snapshot.inaccessibleSheets,
      matchedRuleCount: snapshot.rules.length,
      token,
    };
    this.#syncEditStyle();
    return this.getActive()!;
  }

  /** 활성 의사 상태를 해제하고 마커 속성과 주입 `<style>` 요소를 DOM에서 완전히 제거한다(FR-7·NFR-4). */
  deactivate(): void {
    if (this.#active) {
      this.#active.element.removeAttribute(PSEUDO_TARGET_ATTR);
    }
    this.#mirrorStyle?.remove();
    this.#mirrorStyle = null;
    this.#editStyle?.remove();
    this.#editStyle = null;
    this.#active = null;
  }

  /** 상태별 편집값을 저장하고, 해당 `(el, state)`가 현재 활성 중이면 오버라이드 `<style>`을 즉시 갱신한다(FR-5). */
  setEdit(el: Element, state: PseudoState, property: string, value: string): void {
    let byState = this.#edits.get(el);
    if (!byState) this.#edits.set(el, (byState = new Map()));
    let byProp = byState.get(state);
    if (!byProp) byState.set(state, (byProp = new Map()));
    byProp.set(property, value);

    if (this.#active && this.#active.element === el && this.#active.state === state) {
      this.#syncEditStyle();
    }
  }

  /** 상태별 편집값 1건을 제거한다(FR-7). */
  removeEdit(el: Element, state: PseudoState, property: string): void {
    const byState = this.#edits.get(el);
    const byProp = byState?.get(state);
    if (!byProp) return;
    byProp.delete(property);
    if (byProp.size === 0) byState!.delete(state);
    if (byState!.size === 0) this.#edits.delete(el);

    if (this.#active && this.#active.element === el && this.#active.state === state) {
      this.#syncEditStyle();
    }
  }

  /** 누적된 모든 상태별 편집 오버라이드를 비운다(FR-7). */
  clearEdits(): void {
    this.#edits.clear();
    this.#editStyle?.remove();
    this.#editStyle = null;
  }

  /** 현재 활성 상태 스냅샷(없으면 `null`). */
  getActive(): ActivePseudoState | null {
    if (!this.#active) return null;
    return {
      element: this.#active.element,
      state: this.#active.state,
      inaccessibleSheets: this.#active.inaccessibleSheets,
      matchedRuleCount: this.#active.matchedRuleCount,
    };
  }

  /** 원본 보기 중 상태별 편집 오버라이드(`<style data-domirror-pseudo-edit>`)만 일시 해제·재적용한다(INT-025). */
  setEditsSuspended(suspended: boolean): void {
    if (this.#editsSuspended === suspended) return;
    this.#editsSuspended = suspended;
    this.#syncEditStyle();
  }

  /** 세션 종료 시 활성 상태 해제와 편집 이력 초기화를 함께 수행한다(FR-7). */
  dispose(): void {
    this.deactivate();
    this.#edits.clear();
    this.#editsSuspended = false;
  }

  #syncEditStyle(): void {
    if (!this.#active || this.#editsSuspended) {
      this.#editStyle?.remove();
      this.#editStyle = null;
      return;
    }
    const byProp = this.#edits.get(this.#active.element)?.get(this.#active.state);
    if (!byProp || byProp.size === 0) {
      this.#editStyle?.remove();
      this.#editStyle = null;
      return;
    }

    const decls: string[] = [];
    for (const [rawProp, rawVal] of byProp) {
      const prop = sanitizeProperty(rawProp);
      const val = sanitizeValue(rawVal);
      if (!prop || !val) continue;
      decls.push(`${prop}: ${val} !important;`);
    }
    if (decls.length === 0) {
      this.#editStyle?.remove();
      this.#editStyle = null;
      return;
    }

    const css = `[${PSEUDO_TARGET_ATTR}="${this.#active.token}"] { ${decls.join(' ')} }`;
    if (this.#editStyle) {
      this.#editStyle.textContent = css;
      return;
    }
    const container = containerFor(this.#active.element);
    if (!container) return;
    const doc = this.#active.element.ownerDocument ?? document;
    const style = doc.createElement('style');
    style.setAttribute(PSEUDO_EDIT_ATTR, '');
    style.textContent = css;
    container.appendChild(style);
    this.#editStyle = style;
  }
}
