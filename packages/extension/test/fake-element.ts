import type { InlineStyle, StyledElement } from '../src/applier.js';
import type { ContentElement, TextNodeLike } from '../src/content-preview.js';

/** 인라인 style 선언과 style 속성 유무만 흉내 내는 가짜 요소. */
export class FakeElement implements StyledElement {
  readonly decls = new Map<string, { value: string; priority: string }>();
  readonly style: InlineStyle;
  hasStyle: boolean;
  isConnected = true;

  constructor(initial: Record<string, string> = {}) {
    for (const [k, v] of Object.entries(initial)) this.decls.set(k, { value: v, priority: '' });
    this.hasStyle = this.decls.size > 0;
    const decls = this.decls;
    const setHasStyle = (): void => {
      this.hasStyle = true;
    };
    this.style = {
      get length() {
        return decls.size;
      },
      getPropertyValue: (p) => decls.get(p)?.value ?? '',
      getPropertyPriority: (p) => decls.get(p)?.priority ?? '',
      setProperty: (p, value, priority = '') => {
        decls.set(p, { value, priority });
        setHasStyle();
      },
      removeProperty: (p) => {
        const old = decls.get(p)?.value ?? '';
        decls.delete(p);
        return old;
      },
    };
  }

  hasAttribute(name: string): boolean {
    return name === 'style' && this.hasStyle;
  }

  removeAttribute(name: string): void {
    if (name === 'style') this.hasStyle = false;
  }
}

export class FakeTextNode implements TextNodeLike {
  readonly nodeType = 3;
  constructor(public nodeValue: string | null) {}
}

export class FakeContentElement extends FakeElement implements ContentElement {
  readonly tagName: string;
  readonly namespaceURI: string | null;
  readonly childNodes: TextNodeLike[];

  constructor(opts: {
    tagName?: string;
    namespaceURI?: string | null;
    childNodes?: TextNodeLike[];
    initialStyle?: Record<string, string>;
  } = {}) {
    super(opts.initialStyle);
    this.tagName = (opts.tagName ?? 'div').toUpperCase();
    this.namespaceURI = opts.namespaceURI ?? 'http://www.w3.org/1999/xhtml';
    this.childNodes = opts.childNodes ?? [];
  }

  get textContent(): string {
    return this.childNodes.map((n) => (n.nodeType === 3 ? (n.nodeValue ?? '') : '')).join('');
  }
}
