import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LocalChange } from '../src/change-log.js';
import type { LocalContentChange } from '../src/content-log.js';
import {
  buildExportFilename,
  escapeCssComment,
  serializeChangesCss,
  serializeChangesJson,
  triggerBlobDownload,
  type ExportPayload,
} from '../src/export.js';
import { renderChanges } from '../src/panel.js';

const SOURCE = { file: 'src/App.tsx', line: 12, column: 5, inherited: false };

function styleChange(overrides: Partial<LocalChange> = {}): LocalChange {
  return {
    id: 's1',
    source: SOURCE,
    selectorHint: 'button.cta',
    property: 'color',
    before: { authored: '#111', computed: 'rgb(17, 17, 17)' },
    after: '#0969da',
    pageUrl: 'http://127.0.0.1:5173/',
    createdAt: '2026-12-01T10:00:00.000Z',
    stale: false,
    ...overrides,
  };
}

describe('serializeChangesJson', () => {
  it('schemaVersion·메타·요약·원본 레코드를 2-space JSON으로 직렬화하고 props·component·fallbackFrom을 비노출한다 (AC-3·NFR-3)', () => {
    const withSensitive = {
      ...styleChange({
        id: 's1',
        token: { name: '--brand', value: '#0969da' },
        viewport: { width: 1280, breakpoint: 'desktop' },
        pseudoState: ':hover',
        component: { name: 'Button', owners: ['App', 'Button'], via: 'fiber' },
        fallbackFrom: '@acme/ui',
      }),
      props: '{ apiToken: "secret" }',
    } as LocalChange;

    const contents: LocalContentChange[] = [
      {
        id: 'c1',
        kind: 'text',
        source: SOURCE,
        selectorHint: 'h1.title',
        before: '이전 제목',
        after: '새 제목',
        diff: [
          { op: 'delete', text: '이전' },
          { op: 'insert', text: '새' },
          { op: 'equal', text: ' 제목' },
        ],
        pageUrl: 'http://127.0.0.1:5173/',
        createdAt: '2026-12-01T10:01:00.000Z',
        stale: false,
        component: { name: 'Hero', owners: ['Hero'], via: 'fiber' },
        fallbackFrom: 'lib',
      },
      {
        id: 'c2',
        kind: 'remove',
        source: null,
        selectorHint: 'p.banner',
        tag: 'p',
        textPreview: '배너 문구',
        pageUrl: 'http://127.0.0.1:5173/',
        createdAt: '2026-12-01T10:02:00.000Z',
        stale: false,
      },
    ];

    const raw = serializeChangesJson([withSensitive], contents, {
      pageUrl: 'http://127.0.0.1:5173/',
      exportedAt: '2026-12-01T12:34:56.000Z',
    });
    expect(raw).toContain('\n  "schemaVersion": 1,');

    const parsed = JSON.parse(raw) as ExportPayload;
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.exportedAt).toBe('2026-12-01T12:34:56.000Z');
    expect(parsed.pageUrl).toBe('http://127.0.0.1:5173/');
    expect(parsed.summary).toEqual({ styleCount: 1, contentCount: 2 });
    expect(parsed.styles).toHaveLength(1);
    expect(parsed.styles[0]).not.toHaveProperty('props');
    expect(parsed.styles[0]).not.toHaveProperty('component');
    expect(parsed.styles[0]).not.toHaveProperty('fallbackFrom');
    expect(parsed.styles[0].pseudoState).toBe(':hover');
    expect(parsed.styles[0].token).toEqual({ name: '--brand', value: '#0969da' });
    expect(parsed.contents).toHaveLength(2);
    expect(parsed.contents[0]).not.toHaveProperty('component');
    expect(parsed.contents[0]).not.toHaveProperty('fallbackFrom');
    expect(raw).not.toContain('apiToken');
  });
});

describe('serializeChangesCss', () => {
  it('셀렉터별 그룹화·삽입 순서·pseudoState·빈 셀렉터 fallback·콘텐츠 주석과 */ 이스케이프를 처리한다 (AC-4·E-5)', () => {
    const styles: LocalChange[] = [
      styleChange({ id: 's1', selectorHint: 'button.cta', property: 'color', after: '#fff' }),
      styleChange({ id: 's2', selectorHint: 'button.cta', property: 'background-color', after: '#0969da' }),
      styleChange({ id: 's3', selectorHint: 'button.cta', property: 'opacity', after: '0.9', pseudoState: ':hover' }),
      styleChange({ id: 's4', selectorHint: '   ', property: 'padding-top', after: '12px' }),
    ];
    const contents: LocalContentChange[] = [
      {
        id: 't1',
        kind: 'text',
        source: SOURCE,
        selectorHint: 'h1.title',
        before: 'a */ b',
        after: 'c */ d',
        diff: [],
        pageUrl: 'http://127.0.0.1:5173/',
        createdAt: '2026-12-01T10:00:00.000Z',
        stale: false,
      },
      {
        id: 'r1',
        kind: 'remove',
        source: SOURCE,
        selectorHint: 'div.ad',
        tag: 'div',
        textPreview: '광고 */ 배너',
        pageUrl: 'http://127.0.0.1:5173/',
        createdAt: '2026-12-01T10:01:00.000Z',
        stale: false,
      },
    ];

    const css = serializeChangesCss(styles, contents, {
      pageUrl: 'http://127.0.0.1:5173/test?q=a*/b',
      exportedAt: '2026-12-01T12:00:00.000Z',
    });

    expect(escapeCssComment('a*/b*/c')).toBe('a*\\/b*\\/c');
    expect(css).toContain('Exported at: 2026-12-01T12:00:00.000Z');
    expect(css).toContain('Page URL: http://127.0.0.1:5173/test?q=a*\\/b');
    expect(css).toContain('button.cta {\n  color: #fff;\n  background-color: #0969da;\n}');
    expect(css).toContain('button.cta:hover {\n  opacity: 0.9;\n}');
    expect(css).toContain('/* unknown selector\n  padding-top: 12px;\n*/');
    expect(css).toContain('/* [text] h1.title: "a *\\/ b" -> "c *\\/ d" */');
    expect(css).toContain('/* [remove] div.ad: <div> "광고 *\\/ 배너" */');
  });

  it('① 기존 @layer + layered 변경: @layer 순서 선언과 @layer domirror-override 블록을 생성한다 (AC-4)', () => {
    const muiLayered = styleChange({
      id: 'ext-1',
      source: {
        file: 'src/App.tsx',
        line: 10,
        column: 3,
        inherited: true,
        origin: 'node_modules',
        externalPackage: '@mui/material',
      },
      selectorHint: '.MuiButton-root',
      property: 'background-color',
      after: '#2563eb',
      cssContext: {
        documentLayers: ['theme', 'base', 'mui'],
        winningLayer: 'mui',
        winningUnlayered: false,
      },
    });

    const css = serializeChangesCss([muiLayered], [], {
      pageUrl: 'http://127.0.0.1:5173/',
      exportedAt: '2026-12-02T00:00:00.000Z',
    });

    expect(css).toContain('@layer theme, base, mui, domirror-override;');
    expect(css).toContain('@layer domirror-override {');
    expect(css).toContain('/* source: @mui/material (node_modules) — internal override */');
    expect(css).toContain('.MuiButton-root {\n    background-color: #2563eb;\n  }');
  });

  it('② @layer 미존재 또는 winningUnlayered: true 대상은 unlayered 블록과 Emotion 명시도 보강으로 출력한다 (AC-4)', () => {
    const emotionChange = styleChange({
      id: 'ext-unlayered',
      source: {
        file: 'src/App.tsx',
        line: 15,
        column: 5,
        inherited: true,
        origin: 'node_modules',
        externalPackage: '@mui/material',
      },
      selectorHint: '.MuiButton-root',
      property: 'background-color',
      after: '#2563eb',
      cssContext: {
        documentLayers: [],
        winningLayer: null,
        winningUnlayered: true,
      },
    });

    const css = serializeChangesCss([emotionChange], [], {
      pageUrl: 'http://127.0.0.1:5173/',
      exportedAt: '2026-12-02T00:00:00.000Z',
    });

    expect(css).not.toContain('@layer domirror-override');
    expect(css).toContain('/* DOMirror overrides — unlayered (import last in entry; target won by unlayered rule) */');
    expect(css).toContain('/* specificity boosted from: .MuiButton-root */');
    expect(css).toContain('.MuiButton-root.MuiButton-root {\n  background-color: #2563eb;\n}');
  });

  it('③ layered와 unlayered 혼합 변경을 각각 분리 출력한다 (AC-4)', () => {
    const layered = styleChange({
      id: 'mix-1',
      source: { ...SOURCE, origin: 'node_modules', externalPackage: '@mui/material' },
      selectorHint: '.MuiCard-root',
      property: 'padding',
      after: '24px',
      cssContext: { documentLayers: ['base', 'mui'], winningLayer: 'mui', winningUnlayered: false },
    });
    const unlayered = styleChange({
      id: 'mix-2',
      source: { ...SOURCE, origin: 'node_modules', externalPackage: '@mui/material' },
      selectorHint: '.MuiButton-root',
      property: 'color',
      after: '#fff',
      cssContext: { documentLayers: ['base', 'mui'], winningLayer: null, winningUnlayered: true },
    });

    const css = serializeChangesCss([layered, unlayered], [], {
      pageUrl: 'http://127.0.0.1:5173/',
      exportedAt: '2026-12-02T00:00:00.000Z',
    });

    expect(css).toContain('@layer base, mui, domirror-override;');
    expect(css).toContain('@layer domirror-override {');
    expect(css).toContain('.MuiCard-root {\n    padding: 24px;\n  }');
    expect(css).toContain('/* DOMirror overrides — unlayered');
    expect(css).toContain('.MuiButton-root.MuiButton-root {\n  color: #fff;\n}');
  });

  it('④ serializeChangesJson이 source.origin·externalPackage·before 레이어 메타·cssContext를 보존한다 (AC-4)', () => {
    const ext = styleChange({
      id: 'json-ext',
      source: { ...SOURCE, inherited: true, origin: 'node_modules', externalPackage: '@mui/material' },
      before: { authored: '#1976d2', computed: 'rgb(25, 118, 210)', layer: 'mui', unlayered: false, important: true },
      cssContext: {
        documentLayers: ['base', 'mui'],
        winningLayer: 'mui',
        winningUnlayered: false,
        winningImportant: true,
      },
    });
    const parsed = JSON.parse(
      serializeChangesJson([ext], [], { pageUrl: 'http://127.0.0.1:5173/', exportedAt: '2026-12-02T00:00:00.000Z' }),
    ) as ExportPayload;

    expect(parsed.styles[0].source?.origin).toBe('node_modules');
    expect(parsed.styles[0].source?.externalPackage).toBe('@mui/material');
    expect(parsed.styles[0].before).toEqual(ext.before);
    expect(parsed.styles[0].cssContext).toEqual(ext.cssContext);
  });

  it('⑤ @layer 문서에서 작성 규칙이 없는(before.authored: null, winningUnlayered: false) 신규 속성도 @layer domirror-override 블록으로 출력한다 (AC-3·AC-4)', () => {
    const newProp = styleChange({
      id: 'ext-new-prop',
      source: {
        file: 'src/App.tsx',
        line: 20,
        column: 5,
        inherited: true,
        origin: 'node_modules',
        externalPackage: '@mui/material',
      },
      selectorHint: '.MuiButton-root',
      property: 'margin-top',
      before: { authored: null, computed: '0px' },
      after: '16px',
      cssContext: {
        documentLayers: ['mui'],
        winningLayer: null,
        winningUnlayered: false,
      },
    });

    const css = serializeChangesCss([newProp], [], {
      pageUrl: 'http://127.0.0.1:5173/',
      exportedAt: '2026-12-02T00:00:00.000Z',
    });

    expect(css).toContain('@layer mui, domirror-override;');
    expect(css).toContain('@layer domirror-override {');
    expect(css).toContain('.MuiButton-root {\n    margin-top: 16px;\n  }');
    expect(css).not.toContain('/* DOMirror overrides — unlayered');
  });
});

describe('buildExportFilename', () => {
  it('로컬 시각 기준 2자리 패딩 파일명을 생성한다', () => {
    const fixed = new Date(2026, 0, 5, 9, 4, 7); // 2026-01-05 09:04:07 local
    expect(buildExportFilename('json', fixed)).toBe('domirror-changes-20260105-090407.json');
    expect(buildExportFilename('css', fixed)).toBe('domirror-changes-20260105-090407.css');
  });
});

describe('triggerBlobDownload', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('Blob 생성 → createObjectURL → 임시 <a> 클릭·제거 → revokeObjectURL을 수행한다 (AC-5·E-8)', () => {
    vi.useFakeTimers();
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:domirror-test');
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    let clicked = false;
    let removed = false;
    const appended: unknown[] = [];
    const fakeAnchor = {
      href: '',
      download: '',
      style: { display: '' },
      click() {
        clicked = true;
      },
      remove() {
        removed = true;
      },
    };
    const fakeDoc = {
      createElement(tag: string) {
        expect(tag).toBe('a');
        return fakeAnchor;
      },
      body: {
        append(node: unknown) {
          appended.push(node);
        },
      },
    } as unknown as Document;

    triggerBlobDownload('{"ok":true}', 'application/json;charset=utf-8', 'changes.json', fakeDoc);

    expect(createUrl).toHaveBeenCalledTimes(1);
    expect(createUrl.mock.calls[0][0]).toBeInstanceOf(Blob);
    expect(appended).toEqual([fakeAnchor]);
    expect(fakeAnchor.href).toBe('blob:domirror-test');
    expect(fakeAnchor.download).toBe('changes.json');
    expect(fakeAnchor.style.display).toBe('none');
    expect(clicked).toBe(true);
    expect(removed).toBe(true);

    vi.runAllTimers();
    expect(revokeUrl).toHaveBeenCalledWith('blob:domirror-test');
  });
});

describe('renderChanges — 토글·내보내기 버튼 상태 (AC-1·AC-6)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  interface StubEl {
    tagName: string;
    className: string;
    textContent: string;
    type: string;
    disabled: boolean;
    dataset: Record<string, string>;
    attrs: Record<string, string>;
    children: (StubEl | string)[];
    setAttribute(name: string, value: string): void;
    append(...nodes: (StubEl | string)[]): void;
    replaceChildren(...nodes: (StubEl | string)[]): void;
    addEventListener(event: string, listener: () => void): void;
  }

  function makeStub(tag: string): StubEl {
    return {
      tagName: tag.toUpperCase(),
      className: '',
      textContent: '',
      type: '',
      disabled: false,
      dataset: {},
      attrs: {},
      children: [],
      setAttribute(name, value) {
        this.attrs[name] = value;
      },
      append(...nodes) {
        this.children.push(...nodes);
      },
      replaceChildren(...nodes) {
        this.children = [...nodes];
      },
      addEventListener() {},
    };
  }

  function findButtons(root: StubEl): StubEl[] {
    const out: StubEl[] = [];
    const walk = (n: StubEl | string): void => {
      if (typeof n === 'string') return;
      if (n.tagName === 'BUTTON') out.push(n);
      for (const c of n.children) walk(c);
    };
    walk(root);
    return out;
  }

  it('변경 0건일 때 토글·JSON·CSS·전체 되돌리기 버튼이 모두 disabled로 렌더된다 (AC-6)', () => {
    vi.stubGlobal('document', { createElement: (t: string) => makeStub(t) });
    const container = makeStub('section');
    renderChanges(
      container as unknown as HTMLElement,
      [],
      {
        onRevert: () => {},
        onRevertAll: () => {},
        onTogglePreview: () => {},
        onExport: () => {},
      },
      false,
      [],
      false,
    );

    const buttons = findButtons(container);
    const toggle = buttons.find((b) => b.dataset.role === 'toggle-preview');
    const json = buttons.find((b) => b.dataset.role === 'export-json');
    const css = buttons.find((b) => b.dataset.role === 'export-css');
    expect(toggle?.textContent).toBe('원본 보기');
    expect(toggle?.disabled).toBe(true);
    expect(toggle?.attrs['aria-pressed']).toBe('false');
    expect(json?.disabled).toBe(true);
    expect(css?.disabled).toBe(true);
  });

  it('previewSuspended=true이면 라벨이 "변경 보기", aria-pressed="true"로 전환된다 (AC-1·FR-2)', () => {
    vi.stubGlobal('document', { createElement: (t: string) => makeStub(t) });
    const container = makeStub('section');
    renderChanges(
      container as unknown as HTMLElement,
      [styleChange()],
      {
        onRevert: () => {},
        onRevertAll: () => {},
        onTogglePreview: () => {},
        onExport: () => {},
      },
      false,
      [],
      true,
    );

    const buttons = findButtons(container);
    const toggle = buttons.find((b) => b.dataset.role === 'toggle-preview');
    const json = buttons.find((b) => b.dataset.role === 'export-json');
    const css = buttons.find((b) => b.dataset.role === 'export-css');
    expect(toggle?.textContent).toBe('변경 보기');
    expect(toggle?.disabled).toBe(false);
    expect(toggle?.attrs['aria-pressed']).toBe('true');
    expect(json?.disabled).toBe(false);
    expect(css?.disabled).toBe(false);
  });
});
