import { describe, expect, it } from 'vitest';
import {
  applyCameraPreset,
  computeHighlightState,
  depthPalette,
  EXPLODED_VIEW_CSS,
  filterLayerTree,
  formatTooltip,
  getLayerVisualRole,
  resolveEscapeAction,
} from '../src/exploded-view.js';
import { CAMERA_PRESETS, DEFAULT_CAMERA, type LayerNode } from '../src/layer-model.js';

function makeLayer(
  id: string,
  name: string,
  depth: number,
  options: { isReact?: boolean; parentId?: string | null; file?: string; width?: number; height?: number } = {},
): LayerNode {
  return {
    id,
    name,
    depth,
    rect: { x: 10, y: 20, width: options.width ?? 200, height: options.height ?? 100 },
    domPath: [1, depth],
    isReact: options.isReact ?? true,
    parentId: options.parentId ?? null,
    ...(options.file !== undefined ? { file: options.file } : {}),
  };
}

describe('depthPalette', () => {
  it('React(쿨 톤)와 DOM(웜 톤)에 서로 다른 글래스 팔레트와 linear-gradient를 생성한다', () => {
    const react0 = depthPalette(0, true);
    const dom0 = depthPalette(0, false);

    expect(react0.accent).not.toBe(dom0.accent);
    expect(react0.surface).toContain('linear-gradient(');
    expect(react0.surfaceHover).toContain('linear-gradient(');
    expect(dom0.surface).toContain('linear-gradient(');
  });

  it('음수나 비유한 깊이 입력에도 예외 없이 유효한 팔레트를 반환한다', () => {
    const fallback = depthPalette(0, true);
    expect(depthPalette(-3, true)).toEqual(fallback);
    expect(depthPalette(Number.NaN, true)).toEqual(fallback);
    expect(depthPalette(Number.POSITIVE_INFINITY, true)).toEqual(fallback);
  });
});

describe('formatTooltip', () => {
  it('React/DOM 구분, 깊이, 크기, 선택적 파일 경로를 포맷한다', () => {
    const reactLayer = makeLayer('L-0', 'Card', 2, {
      isReact: true,
      width: 319.6,
      height: 180.2,
      file: 'src/components/Card.tsx',
    });
    expect(formatTooltip(reactLayer)).toBe('Card\nReact · depth 2 · 320×180px\nsrc/components/Card.tsx');

    const domLayer = makeLayer('L-1', 'section#hero', 1, { isReact: false, width: 800, height: 400 });
    expect(formatTooltip(domLayer)).toBe('section#hero\nDOM · depth 1 · 800×400px');
  });
});

describe('computeHighlightState / getLayerVisualRole', () => {
  const layers: LayerNode[] = [
    makeLayer('L-0', 'App', 0, { parentId: null }),
    makeLayer('L-1', 'Layout', 1, { parentId: 'L-0' }),
    makeLayer('L-2', 'Card', 2, { parentId: 'L-1' }),
    makeLayer('L-3', 'Button', 3, { parentId: 'L-2' }),
    makeLayer('L-4', 'Footer', 1, { parentId: 'L-0' }),
  ];

  it('호버/선택이 모두 없으면 모든 레이어가 default 역할이다', () => {
    const state = computeHighlightState(layers, null, null);
    expect(state.activeId).toBeNull();
    for (const layer of layers) {
      expect(getLayerVisualRole(layer.id, state)).toBe('default');
    }
  });

  it('호버가 선택보다 우선하며 대상·조상·자손·디밍 역할을 정확히 구분한다', () => {
    const state = computeHighlightState(layers, 'L-2', 'L-4');
    expect(state.activeId).toBe('L-2');
    expect(state.selectedId).toBe('L-4');
    expect(getLayerVisualRole('L-2', state)).toBe('active');
    expect(getLayerVisualRole('L-1', state)).toBe('ancestor');
    expect(getLayerVisualRole('L-0', state)).toBe('ancestor');
    expect(getLayerVisualRole('L-3', state)).toBe('descendant');
    expect(getLayerVisualRole('L-4', state)).toBe('dimmed');
  });

  it('호버 해제 시 선택된 레이어 기준으로 포커스를 유지하고, 미존재 ID는 무시한다', () => {
    const selectedOnly = computeHighlightState(layers, null, 'L-4');
    expect(selectedOnly.activeId).toBe('L-4');
    expect(getLayerVisualRole('L-4', selectedOnly)).toBe('active');
    expect(getLayerVisualRole('L-0', selectedOnly)).toBe('ancestor');
    expect(getLayerVisualRole('L-2', selectedOnly)).toBe('dimmed');

    const invalid = computeHighlightState(layers, 'L-999', null);
    expect(invalid.activeId).toBeNull();
    expect(getLayerVisualRole('L-0', invalid)).toBe('default');
  });
});

describe('filterLayerTree', () => {
  const layers: LayerNode[] = [
    makeLayer('L-0', 'App', 0, { parentId: null, file: 'src/App.tsx' }),
    makeLayer('L-1', 'Dashboard', 1, { parentId: 'L-0', file: 'src/pages/Dashboard.tsx' }),
    makeLayer('L-2', 'PriceCard', 2, { parentId: 'L-1', file: 'src/widgets/Billing.tsx' }),
    makeLayer('L-3', 'Footer', 1, { parentId: 'L-0', file: 'src/Footer.tsx' }),
  ];

  it('빈 쿼리면 전체 레이어를 노출하고 강제 펼침이 없다', () => {
    const res = filterLayerTree(layers, '   ');
    expect(res.query).toBe('');
    expect(res.matchedIds.size).toBe(0);
    expect(res.forcedExpandedIds.size).toBe(0);
    expect(res.visibleIds.size).toBe(layers.length);
  });

  it('name/file 대소문자 무시 부분 일치 시 일치 노드와 조상 경로를 노출하고 조상을 강제 펼침한다', () => {
    const byName = filterLayerTree(layers, 'price');
    expect([...byName.matchedIds]).toEqual(['L-2']);
    expect([...byName.visibleIds].sort()).toEqual(['L-0', 'L-1', 'L-2']);
    expect([...byName.forcedExpandedIds].sort()).toEqual(['L-0', 'L-1']);

    const byFile = filterLayerTree(layers, 'BILLING.TSX');
    expect([...byFile.matchedIds]).toEqual(['L-2']);
    expect([...byFile.visibleIds].sort()).toEqual(['L-0', 'L-1', 'L-2']);
  });

  it('일치 항목이 없으면 빈 집합을 반환한다', () => {
    const res = filterLayerTree(layers, 'nonexistent');
    expect(res.matchedIds.size).toBe(0);
    expect(res.visibleIds.size).toBe(0);
    expect(res.forcedExpandedIds.size).toBe(0);
  });
});

describe('applyCameraPreset / resolveEscapeAction', () => {
  it('프리셋 적용 시 현재 spacing을 보존하고 clampCamera 범위를 적용한다', () => {
    const current = { ...DEFAULT_CAMERA, spacing: 52 };
    for (const preset of CAMERA_PRESETS) {
      const next = applyCameraPreset(current, preset.id);
      expect(next.rotateX).toBe(preset.camera.rotateX);
      expect(next.rotateY).toBe(preset.camera.rotateY);
      expect(next.scale).toBe(preset.camera.scale);
      expect(next.spacing).toBe(52);
    }

    const clampedSpacing = applyCameraPreset({ ...DEFAULT_CAMERA, spacing: 200 }, 'front');
    expect(clampedSpacing.spacing).toBe(80);
  });

  it('검색 입력 포커스 여부에 따라 Escape 동작을 결정한다', () => {
    expect(resolveEscapeAction(true)).toBe('clear-search');
    expect(resolveEscapeAction(false)).toBe('close');
  });
});

describe('EXPLODED_VIEW_CSS 정적 무결성 (NFR-2 / NFR-3)', () => {
  const stripComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');

  it('모든 규칙 선택자는 .ev-backdrop 스코프로 한정되고 :root/:host를 사용하지 않는다', () => {
    const clean = stripComments(EXPLODED_VIEW_CSS);
    expect(clean).not.toMatch(/:root\b|:host\b/);

    // @media 블록을 풀어 모든 CSS 규칙의 선택자 헤더를 추출한다.
    const unwrapped = clean.replace(/@media[^{]*\{([\s\S]*?)\n\}/g, '$1');
    const ruleRegex = /([^{}]+)\{[^{}]*\}/g;
    const selectors: string[] = [];
    for (const match of unwrapped.matchAll(ruleRegex)) {
      const header = match[1].trim();
      if (!header) continue;
      for (const part of header.split(',')) {
        const s = part.trim();
        if (s) selectors.push(s);
      }
    }

    expect(selectors.length).toBeGreaterThan(0);
    for (const selector of selectors) {
      expect(selector.startsWith('.ev-backdrop'), `스코프 이탈 선택자: ${selector}`).toBe(true);
    }
  });

  it('.ev-stage와 .ev-layer 규칙에는 preserve-3d 평탄화 금지 속성이 없다', () => {
    const clean = stripComments(EXPLODED_VIEW_CSS);
    const ruleRegex = /([^{}]+)\{([^{}]*)\}/g;
    const forbidden = /\b(?:backdrop-filter|-webkit-backdrop-filter|filter|isolation)\s*:|\boverflow\s*:\s*hidden\b/i;

    for (const match of clean.matchAll(ruleRegex)) {
      const selector = match[1].trim();
      const body = match[2];
      // .ev-stage 또는 .ev-layer 자체를 대상으로 하는 규칙만 검사 (.ev-layer-label 등 하위 자식 제외)
      const targetsStageOrLayer = selector.split(',').some((s) => {
        const trimmed = s.trim();
        return /(?:\.ev-stage|\.ev-layer)(?:[:.#\s[]|$)/.test(trimmed) && !/\.ev-layer-label/.test(trimmed);
      });
      if (targetsStageOrLayer) {
        expect(forbidden.test(body), `평탄화 금지 속성 감지 (${selector}): ${body}`).toBe(false);
      }
    }
  });
});
