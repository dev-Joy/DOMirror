import {
  buildDomPath,
  buildLayerTree,
  CAMERA_PRESETS,
  clampCamera,
  DEFAULT_CAMERA,
  DRAG_THRESHOLD_PX,
  getRelatedLayerIds,
  resolveDomPath,
  sameDomPath,
  type CameraPresetId,
  type CameraState,
  type LayerNode,
  type LayerSnapshot,
  type LayerTreeNode,
} from './layer-model.js';
import { frameBlockedReason } from './picker.js';

const CAMERA_TRANSITION_MS = 340;

const REACT_DEPTH_HUES = [196, 210, 224, 240, 258, 274, 182, 248] as const;
const DOM_DEPTH_HUES = [36, 26, 16, 6, 352, 44, 20, 10] as const;

export const EXPLODED_VIEW_CSS = `
.ev-backdrop {
  --ev-canvas-bg: #090d16;
  --ev-surface-glass: rgb(15 23 42 / 0.72);
  --ev-surface-glass-strong: rgb(15 23 42 / 0.88);
  --ev-surface-hover: rgb(30 41 59 / 0.85);
  --ev-border-subtle: rgb(148 163 184 / 0.18);
  --ev-border-strong: rgb(148 163 184 / 0.34);
  --ev-text-primary: #f1f5f9;
  --ev-text-secondary: #cbd5e1;
  --ev-text-muted: #94a3b8;
  --ev-accent-react: #38bdf8;
  --ev-accent-dom: #f59e0b;
  --ev-accent-selected: #34d399;
  --ev-danger: #f87171;
  --ev-radius-sm: 6px;
  --ev-radius-md: 10px;
  --ev-radius-lg: 14px;
  --ev-shadow-glass: 0 12px 32px rgb(2 6 23 / 0.55), inset 0 1px 0 rgb(255 255 255 / 0.08);
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  display: flex;
  flex-direction: column;
  background-color: var(--ev-canvas-bg);
  background-image:
    radial-gradient(circle at 50% 42%, rgb(56 189 248 / 0.11), transparent 58%),
    radial-gradient(circle at 50% 50%, transparent 45%, rgb(2 6 23 / 0.76) 100%),
    radial-gradient(circle, rgb(148 163 184 / 0.12) 1px, transparent 1px);
  background-size: 100% 100%, 100% 100%, 24px 24px;
  color: var(--ev-text-primary);
  font: 12px/1.45 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  user-select: none;
  overflow: hidden;
}

.ev-backdrop .ev-viewport {
  flex: 1;
  position: relative;
  overflow: hidden;
  perspective: 1400px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: grab;
}

.ev-backdrop .ev-viewport.is-dragging {
  cursor: grabbing;
}

/* 3D 스테이지와 레이어에는 preserve-3d 평탄화 속성(backdrop-filter/filter/overflow:hidden/isolation)을 적용하지 않는다. */
.ev-backdrop .ev-stage {
  position: relative;
  transform-style: preserve-3d;
  transform-origin: center center;
}

.ev-backdrop .ev-stage.is-transitioning {
  transition: transform 320ms cubic-bezier(0.22, 1, 0.36, 1);
}

.ev-backdrop .ev-layer {
  position: absolute;
  box-sizing: border-box;
  border: 1px solid var(--ev-border, rgb(56 189 248 / 0.58));
  background: var(--ev-surface, linear-gradient(155deg, rgb(56 189 248 / 0.18), rgb(15 23 42 / 0.08)));
  border-radius: 6px;
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.22),
    0 8px 20px rgb(2 6 23 / 0.28),
    0 1px 3px rgb(2 6 23 / 0.35);
  cursor: pointer;
  opacity: 0.94;
  transition:
    opacity 140ms ease,
    border-color 140ms ease,
    box-shadow 140ms ease,
    background 140ms ease;
}

.ev-backdrop .ev-layer:hover,
.ev-backdrop .ev-layer.is-active {
  opacity: 1;
  border-color: var(--ev-border-strong-layer, rgb(224 242 254 / 0.95));
  background: var(--ev-surface-hover-layer, linear-gradient(155deg, rgb(56 189 248 / 0.34), rgb(56 189 248 / 0.14)));
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.45),
    0 0 0 1px var(--ev-accent-layer, #38bdf8),
    0 0 24px var(--ev-glow-layer, rgb(56 189 248 / 0.42)),
    0 14px 28px rgb(2 6 23 / 0.45);
}

.ev-backdrop .ev-layer.is-ancestor {
  opacity: 0.9;
  border-color: var(--ev-border-strong-layer, rgb(125 211 252 / 0.85));
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.3),
    0 0 0 1px rgb(148 163 184 / 0.32),
    0 10px 22px rgb(2 6 23 / 0.34);
}

.ev-backdrop .ev-layer.is-descendant {
  opacity: 0.92;
  border-color: var(--ev-border-strong-layer, rgb(125 211 252 / 0.85));
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.32),
    0 0 14px var(--ev-glow-layer, rgb(56 189 248 / 0.25)),
    0 10px 22px rgb(2 6 23 / 0.34);
}

.ev-backdrop .ev-layer.is-dimmed {
  opacity: 0.14;
  box-shadow: none;
}

.ev-backdrop .ev-layer.is-selected {
  opacity: 1;
  border: 2px solid var(--ev-accent-selected);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.42),
    0 0 0 2px rgb(52 211 153 / 0.4),
    0 0 22px rgb(52 211 153 / 0.32);
}

.ev-backdrop .ev-layer-label {
  position: absolute;
  top: 4px;
  left: 4px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: calc(100% - 8px);
  overflow: hidden;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid rgb(255 255 255 / 0.12);
  background: var(--ev-label-bg, rgb(15 23 42 / 0.78));
  color: var(--ev-text-primary);
  font: 500 10px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace;
  pointer-events: none;
  opacity: 0.72;
  transition: opacity 140ms ease, border-color 140ms ease, background-color 140ms ease;
}

.ev-backdrop .ev-layer-label-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ev-backdrop .ev-layer-label-depth {
  flex-shrink: 0;
  padding: 0 4px;
  border-radius: 999px;
  background: rgb(255 255 255 / 0.1);
  color: var(--ev-text-secondary);
  font-size: 9px;
}

.ev-backdrop .ev-layer:hover .ev-layer-label,
.ev-backdrop .ev-layer.is-active .ev-layer-label,
.ev-backdrop .ev-layer.is-selected .ev-layer-label {
  opacity: 1;
  border-color: rgb(255 255 255 / 0.35);
}

.ev-backdrop .ev-layer.is-ancestor .ev-layer-label,
.ev-backdrop .ev-layer.is-descendant .ev-layer-label {
  opacity: 0.92;
}

.ev-backdrop .ev-layer.is-dimmed .ev-layer-label {
  opacity: 0.22;
}

.ev-backdrop .ev-empty {
  position: absolute;
  padding: 14px 18px;
  border: 1px solid var(--ev-border-subtle);
  border-radius: var(--ev-radius-md);
  background: var(--ev-surface-glass-strong);
  color: var(--ev-text-secondary);
  font-size: 13px;
  box-shadow: var(--ev-shadow-glass);
}

/* 2D 글래스 오버레이 — .ev-viewport 형제로 물리 분리 */
.ev-backdrop .ev-topbar {
  position: absolute;
  top: 14px;
  left: 16px;
  right: 16px;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: var(--ev-radius-lg);
  border: 1px solid var(--ev-border-subtle);
  background: var(--ev-surface-glass);
  backdrop-filter: blur(16px) saturate(140%);
  -webkit-backdrop-filter: blur(16px) saturate(140%);
  box-shadow: var(--ev-shadow-glass);
  pointer-events: auto;
}

.ev-backdrop .ev-topbar-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex-wrap: wrap;
}

.ev-backdrop .ev-topbar-right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.ev-backdrop .ev-title {
  margin: 0;
  font-size: 13px;
  font-weight: 650;
  letter-spacing: -0.01em;
  color: var(--ev-text-primary);
}

.ev-backdrop .ev-badge {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  background: rgb(56 189 248 / 0.18);
  border: 1px solid rgb(56 189 248 / 0.45);
  color: #7dd3fc;
}

.ev-backdrop .ev-badge[data-mode='dom-fallback'] {
  background: rgb(245 158 11 / 0.18);
  border-color: rgb(245 158 11 / 0.45);
  color: #fcd34d;
}

.ev-backdrop .ev-meta {
  color: var(--ev-text-secondary);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.ev-backdrop .ev-warn {
  padding: 2px 8px;
  border-radius: 999px;
  background: rgb(245 158 11 / 0.16);
  border: 1px solid rgb(245 158 11 / 0.45);
  color: #fcd34d;
  font-size: 11px;
}

.ev-backdrop .ev-warn[hidden] {
  display: none;
}

.ev-backdrop .ev-note {
  color: var(--ev-text-muted);
  font-size: 11px;
}

.ev-backdrop .ev-sidebar {
  position: absolute;
  top: 66px;
  bottom: 78px;
  left: 16px;
  width: 280px;
  z-index: 20;
  display: flex;
  flex-direction: column;
  border-radius: var(--ev-radius-lg);
  border: 1px solid var(--ev-border-subtle);
  background: var(--ev-surface-glass);
  backdrop-filter: blur(18px) saturate(140%);
  -webkit-backdrop-filter: blur(18px) saturate(140%);
  box-shadow: var(--ev-shadow-glass);
  overflow: hidden;
  transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease;
}

.ev-backdrop .ev-sidebar.is-collapsed {
  transform: translateX(calc(-100% - 24px));
  opacity: 0;
  pointer-events: none;
}

.ev-backdrop .ev-sidebar-header {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 10px 8px;
  border-bottom: 1px solid var(--ev-border-subtle);
}

.ev-backdrop .ev-sidebar-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.ev-backdrop .ev-sidebar-title {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--ev-text-muted);
}

.ev-backdrop .ev-sidebar-count {
  font-size: 11px;
  color: var(--ev-text-muted);
  font-variant-numeric: tabular-nums;
}

.ev-backdrop .ev-search-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.ev-backdrop .ev-search-input {
  width: 100%;
  box-sizing: border-box;
  padding: 6px 26px 6px 9px;
  border-radius: var(--ev-radius-sm);
  border: 1px solid var(--ev-border-subtle);
  background: rgb(2 6 23 / 0.55);
  color: var(--ev-text-primary);
  font: inherit;
  outline: none;
  transition: border-color 140ms ease, box-shadow 140ms ease;
}

.ev-backdrop .ev-search-input::placeholder {
  color: var(--ev-text-muted);
}

.ev-backdrop .ev-search-input:focus {
  border-color: var(--ev-accent-react);
  box-shadow: 0 0 0 2px rgb(56 189 248 / 0.22);
}

.ev-backdrop .ev-search-clear {
  position: absolute;
  right: 5px;
  width: 18px;
  height: 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 999px;
  background: rgb(148 163 184 / 0.18);
  color: var(--ev-text-secondary);
  font-size: 11px;
  line-height: 1;
  cursor: pointer;
}

.ev-backdrop .ev-search-clear[hidden] {
  display: none;
}

.ev-backdrop .ev-search-clear:hover {
  background: rgb(148 163 184 / 0.34);
  color: var(--ev-text-primary);
}

.ev-backdrop .ev-tree {
  flex: 1;
  overflow-y: auto;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ev-backdrop .ev-tree-empty {
  padding: 18px 12px;
  text-align: center;
  color: var(--ev-text-muted);
  font-size: 12px;
}

.ev-backdrop .ev-tree-row {
  display: flex;
  align-items: center;
  gap: 5px;
  min-height: 26px;
  padding: 3px 6px;
  border-radius: var(--ev-radius-sm);
  border: 1px solid transparent;
  color: var(--ev-text-secondary);
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease, opacity 120ms ease;
}

.ev-backdrop .ev-tree-row:hover,
.ev-backdrop .ev-tree-row.is-active {
  background: rgb(56 189 248 / 0.16);
  border-color: rgb(56 189 248 / 0.38);
  color: var(--ev-text-primary);
}

.ev-backdrop .ev-tree-row.is-ancestor,
.ev-backdrop .ev-tree-row.is-descendant {
  background: rgb(148 163 184 / 0.1);
  color: var(--ev-text-primary);
}

.ev-backdrop .ev-tree-row.is-dimmed {
  opacity: 0.42;
}

.ev-backdrop .ev-tree-row.is-selected {
  background: rgb(52 211 153 / 0.16);
  border-color: rgb(52 211 153 / 0.55);
  color: var(--ev-text-primary);
}

.ev-backdrop .ev-tree-row.is-match .ev-tree-name {
  color: #7dd3fc;
  font-weight: 600;
}

.ev-backdrop .ev-tree-toggle {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--ev-text-muted);
  font-size: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.ev-backdrop .ev-tree-toggle:hover {
  background: rgb(148 163 184 / 0.2);
  color: var(--ev-text-primary);
}

.ev-backdrop .ev-tree-spacer {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
}

.ev-backdrop .ev-tree-dot {
  flex-shrink: 0;
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: var(--ev-dot-color, var(--ev-accent-react));
  box-shadow: 0 0 6px var(--ev-dot-color, var(--ev-accent-react));
}

.ev-backdrop .ev-tree-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: 11px/1.35 ui-monospace, SFMono-Regular, Menlo, monospace;
}

.ev-backdrop .ev-tree-kind {
  flex-shrink: 0;
  padding: 1px 4px;
  border-radius: 4px;
  font-size: 9px;
  font-weight: 600;
  background: rgb(56 189 248 / 0.14);
  color: #7dd3fc;
}

.ev-backdrop .ev-tree-kind[data-kind='dom'] {
  background: rgb(245 158 11 / 0.14);
  color: #fcd34d;
}

.ev-backdrop .ev-tree-pick {
  flex-shrink: 0;
  padding: 1px 5px;
  border: 1px solid var(--ev-border-subtle);
  border-radius: 4px;
  background: rgb(15 23 42 / 0.6);
  color: var(--ev-text-secondary);
  font: 10px/1.3 inherit;
  cursor: pointer;
  opacity: 0;
  transition: opacity 120ms ease, border-color 120ms ease, color 120ms ease;
}

.ev-backdrop .ev-tree-row:hover .ev-tree-pick,
.ev-backdrop .ev-tree-row.is-selected .ev-tree-pick,
.ev-backdrop .ev-tree-row.is-active .ev-tree-pick,
.ev-backdrop .ev-tree-pick:focus-visible {
  opacity: 1;
}

.ev-backdrop .ev-tree-pick:hover {
  border-color: var(--ev-accent-react);
  color: var(--ev-text-primary);
}

.ev-backdrop .ev-dock {
  position: absolute;
  bottom: 16px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 20;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
  max-width: calc(100vw - 32px);
  padding: 7px 12px;
  border-radius: var(--ev-radius-lg);
  border: 1px solid var(--ev-border-subtle);
  background: var(--ev-surface-glass);
  backdrop-filter: blur(18px) saturate(140%);
  -webkit-backdrop-filter: blur(18px) saturate(140%);
  box-shadow: var(--ev-shadow-glass);
  pointer-events: auto;
}

.ev-backdrop .ev-dock-group {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.ev-backdrop .ev-dock-divider {
  width: 1px;
  height: 18px;
  background: var(--ev-border-subtle);
}

.ev-backdrop .ev-presets {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: var(--ev-radius-sm);
  background: rgb(2 6 23 / 0.45);
  border: 1px solid var(--ev-border-subtle);
  gap: 2px;
}

.ev-backdrop .ev-preset-btn {
  padding: 3px 8px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--ev-text-secondary);
  font: 500 11px/1.3 inherit;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease;
}

.ev-backdrop .ev-preset-btn:hover {
  color: var(--ev-text-primary);
  background: rgb(148 163 184 / 0.14);
}

.ev-backdrop .ev-preset-btn.is-active {
  background: rgb(56 189 248 / 0.22);
  border-color: rgb(56 189 248 / 0.48);
  color: #e0f2fe;
}

.ev-backdrop .ev-slider {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ev-text-secondary);
  font-size: 11px;
}

.ev-backdrop .ev-slider input[type='range'] {
  width: 88px;
  accent-color: var(--ev-accent-react);
  cursor: pointer;
}

.ev-backdrop .ev-slider-val {
  min-width: 30px;
  font-variant-numeric: tabular-nums;
  color: var(--ev-text-primary);
}

.ev-backdrop .ev-btn {
  padding: 4px 9px;
  border: 1px solid var(--ev-border-subtle);
  border-radius: var(--ev-radius-sm);
  background: rgb(30 41 59 / 0.65);
  color: var(--ev-text-primary);
  font: 500 11px/1.3 inherit;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
}

.ev-backdrop .ev-btn:hover {
  background: var(--ev-surface-hover);
  border-color: var(--ev-border-strong);
}

.ev-backdrop .ev-btn.is-active {
  background: rgb(56 189 248 / 0.22);
  border-color: rgb(56 189 248 / 0.5);
  color: #e0f2fe;
}

.ev-backdrop .ev-btn-close {
  border-color: rgb(248 113 113 / 0.45);
  color: #fca5a5;
}

.ev-backdrop .ev-btn-close:hover {
  background: rgb(248 113 113 / 0.18);
  border-color: var(--ev-danger);
  color: #fecaca;
}

.ev-backdrop .ev-zoom-val {
  min-width: 38px;
  text-align: center;
  font-variant-numeric: tabular-nums;
  font-size: 11px;
  color: var(--ev-text-primary);
}

.ev-backdrop .ev-tooltip {
  position: fixed;
  z-index: 40;
  pointer-events: none;
  padding: 8px 10px;
  border-radius: var(--ev-radius-md);
  background: var(--ev-surface-glass-strong);
  backdrop-filter: blur(14px) saturate(140%);
  -webkit-backdrop-filter: blur(14px) saturate(140%);
  border: 1px solid var(--ev-border-strong);
  color: var(--ev-text-primary);
  font: 11px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace;
  box-shadow: var(--ev-shadow-glass);
  max-width: 340px;
  white-space: pre-line;
  word-break: break-all;
}

.ev-backdrop .ev-tooltip[hidden] {
  display: none;
}

@media (max-width: 900px) {
  .ev-backdrop .ev-note {
    display: none;
  }
  .ev-backdrop .ev-sidebar {
    width: min(300px, calc(100vw - 32px));
    z-index: 30;
  }
  .ev-backdrop .ev-dock {
    padding: 6px 9px;
    gap: 6px;
  }
}
`;

export interface ExplodedViewOptions {
  readonly overlayRoot: ShadowRoot;
  readonly collectLayers: () => Promise<LayerSnapshot>;
  readonly getSelectedElement: () => Element | null;
  readonly onPickElement: (el: Element) => void;
  readonly onOpenChange: (open: boolean) => void;
  readonly onBlockedOrMissing?: (message: string) => void;
}

export interface ExplodedView {
  open(): Promise<void>;
  close(): void;
  isOpen(): boolean;
  dispose(): void;
}

export interface DepthPalette {
  readonly accent: string;
  readonly border: string;
  readonly borderStrong: string;
  readonly surface: string;
  readonly surfaceHover: string;
  readonly labelBg: string;
  readonly glow: string;
}

export interface LayerHighlightState {
  readonly activeId: string | null;
  readonly selectedId: string | null;
  readonly ancestorIds: ReadonlySet<string>;
  readonly descendantIds: ReadonlySet<string>;
}

export type LayerVisualRole = 'default' | 'active' | 'ancestor' | 'descendant' | 'dimmed';

export interface FilteredTreeResult {
  readonly query: string;
  readonly matchedIds: ReadonlySet<string>;
  readonly visibleIds: ReadonlySet<string>;
  readonly forcedExpandedIds: ReadonlySet<string>;
}

export type EscapeAction = 'clear-search' | 'close';

interface CardEntry {
  readonly node: LayerNode;
  readonly el: HTMLDivElement;
  readonly initiallySelected: boolean;
}

interface TreeRowEntry {
  readonly node: LayerNode;
  readonly el: HTMLDivElement;
}

/** 깊이 및 React/DOM 구분에 따른 미니멀 글래스 팔레트를 계산한다. */
export function depthPalette(depth: number, isReact: boolean): DepthPalette {
  const safeDepth = Number.isFinite(depth) && depth >= 0 ? Math.floor(depth) : 0;
  const paletteHues = isReact ? REACT_DEPTH_HUES : DOM_DEPTH_HUES;
  const hue = paletteHues[safeDepth % paletteHues.length];
  const hueEnd = (hue + (isReact ? 18 : -12) + 360) % 360;
  const saturation = isReact ? 84 : 88;
  const lightness = Math.min(72, 58 + (safeDepth % 4) * 3);

  return {
    accent: `hsl(${hue} ${saturation}% ${lightness}%)`,
    border: `hsl(${hue} ${saturation}% ${lightness}% / 0.62)`,
    borderStrong: `hsl(${hue} 92% 76% / 0.94)`,
    surface: `linear-gradient(155deg, hsl(${hue} ${saturation}% ${lightness}% / 0.2), hsl(${hueEnd} 70% 34% / 0.08))`,
    surfaceHover: `linear-gradient(155deg, hsl(${hue} 90% ${lightness}% / 0.36), hsl(${hueEnd} 76% 42% / 0.16))`,
    labelBg: `hsl(${hue} 44% 14% / 0.86)`,
    glow: `hsl(${hue} 92% 62% / 0.42)`,
  };
}

/** 활성 레이어 툴팁용 메타데이터 문자열을 포맷한다. */
export function formatTooltip(layer: LayerNode): string {
  const w = Math.round(layer.rect.width);
  const h = Math.round(layer.rect.height);
  const kind = layer.isReact ? 'React' : 'DOM';
  const lines = [layer.name, `${kind} · depth ${layer.depth} · ${w}×${h}px`];
  if (layer.file) lines.push(layer.file);
  return lines.join('\n');
}

/** 호버/선택 상태에 따른 활성·조상·자손 하이라이트 집합을 계산한다. */
export function computeHighlightState(
  layers: readonly LayerNode[],
  hoveredId: string | null,
  selectedId: string | null,
): LayerHighlightState {
  const existingIds = new Set(layers.map((layer) => layer.id));
  const validHovered = hoveredId && existingIds.has(hoveredId) ? hoveredId : null;
  const validSelected = selectedId && existingIds.has(selectedId) ? selectedId : null;
  const activeId = validHovered ?? validSelected;

  if (!activeId) {
    return {
      activeId: null,
      selectedId: validSelected,
      ancestorIds: new Set<string>(),
      descendantIds: new Set<string>(),
    };
  }

  const related = getRelatedLayerIds(layers, activeId);
  return {
    activeId,
    selectedId: validSelected,
    ancestorIds: related.ancestorIds,
    descendantIds: related.descendantIds,
  };
}

/** 주어진 레이어 ID의 시각 역할(`default` | `active` | `ancestor` | `descendant` | `dimmed`)을 판정한다. */
export function getLayerVisualRole(layerId: string, state: LayerHighlightState): LayerVisualRole {
  if (!state.activeId) return 'default';
  if (layerId === state.activeId) return 'active';
  if (state.ancestorIds.has(layerId)) return 'ancestor';
  if (state.descendantIds.has(layerId)) return 'descendant';
  return 'dimmed';
}

/** 대소문자 무시 `name`/`file` 부분 일치 검색으로 노출 대상 및 강제 펼침 조상 ID 집합을 계산한다. */
export function filterLayerTree(layers: readonly LayerNode[], query: string): FilteredTreeResult {
  const normalized = query.trim().toLowerCase();
  const matchedIds = new Set<string>();
  const visibleIds = new Set<string>();
  const forcedExpandedIds = new Set<string>();

  if (normalized === '') {
    for (const layer of layers) visibleIds.add(layer.id);
    return { query: '', matchedIds, visibleIds, forcedExpandedIds };
  }

  const byId = new Map<string, LayerNode>();
  for (const layer of layers) {
    if (!byId.has(layer.id)) byId.set(layer.id, layer);
  }

  for (const layer of layers) {
    const inName = layer.name.toLowerCase().includes(normalized);
    const inFile = layer.file !== undefined && layer.file.toLowerCase().includes(normalized);
    if (!inName && !inFile) continue;

    matchedIds.add(layer.id);
    visibleIds.add(layer.id);

    const visited = new Set<string>([layer.id]);
    let cursor = layer.parentId;
    while (cursor && byId.has(cursor) && !visited.has(cursor)) {
      visited.add(cursor);
      visibleIds.add(cursor);
      forcedExpandedIds.add(cursor);
      cursor = byId.get(cursor)?.parentId;
    }
  }

  return { query: normalized, matchedIds, visibleIds, forcedExpandedIds };
}

/** 현재 `spacing`을 보존하면서 지정한 카메라 프리셋을 적용하고 범위를 클램핑한다. */
export function applyCameraPreset(current: CameraState, presetId: CameraPresetId): CameraState {
  const preset = CAMERA_PRESETS.find((item) => item.id === presetId);
  if (!preset) return clampCamera(current, DEFAULT_CAMERA);
  return clampCamera(
    {
      rotateX: preset.camera.rotateX,
      rotateY: preset.camera.rotateY,
      scale: preset.camera.scale,
      spacing: current.spacing,
    },
    current,
  );
}

/** 검색 입력창 포커스 여부에 따라 `Escape` 키의 1차 동작을 결정한다. */
export function resolveEscapeAction(isSearchFocused: boolean): EscapeAction {
  return isSearchFocused ? 'clear-search' : 'close';
}

export function createExplodedView(options: ExplodedViewOptions): ExplodedView {
  let camera: CameraState = { ...DEFAULT_CAMERA };
  let opened = false;
  let disposed = false;
  let loadSeq = 0;

  let backdrop: HTMLDivElement | null = null;
  let viewportEl: HTMLDivElement | null = null;
  let stageEl: HTMLDivElement | null = null;
  let modeBadgeEl: HTMLSpanElement | null = null;
  let countMetaEl: HTMLSpanElement | null = null;
  let warnBadgeEl: HTMLSpanElement | null = null;
  let sidebarToggleBtnEl: HTMLButtonElement | null = null;
  let sidebarEl: HTMLElement | null = null;
  let sidebarCountEl: HTMLSpanElement | null = null;
  let searchInputEl: HTMLInputElement | null = null;
  let searchClearBtnEl: HTMLButtonElement | null = null;
  let treeContainerEl: HTMLDivElement | null = null;
  let spacingInputEl: HTMLInputElement | null = null;
  let spacingValEl: HTMLSpanElement | null = null;
  let zoomValEl: HTMLSpanElement | null = null;
  let tooltipEl: HTMLDivElement | null = null;
  const presetButtons = new Map<CameraPresetId, HTMLButtonElement>();

  let currentLayers: readonly LayerNode[] = [];
  let cards: CardEntry[] = [];
  const treeRowById = new Map<string, TreeRowEntry>();
  const collapsedIds = new Set<string>();

  let hoveredLayerId: string | null = null;
  let selectedLayerId: string | null = null;
  let activePresetId: CameraPresetId | null = 'isometric';
  let sidebarOpen = typeof window !== 'undefined' ? window.innerWidth >= 900 : true;
  let searchQuery = '';
  let transitionTimer: ReturnType<typeof setTimeout> | null = null;

  let dragging = false;
  let dragMoved = false;
  let suppressClick = false;
  let startX = 0;
  let startY = 0;
  let startRotateX = DEFAULT_CAMERA.rotateX;
  let startRotateY = DEFAULT_CAMERA.rotateY;

  const clearCameraTransition = (): void => {
    if (transitionTimer !== null) {
      clearTimeout(transitionTimer);
      transitionTimer = null;
    }
    stageEl?.classList.remove('is-transitioning');
  };

  const startCameraTransition = (): void => {
    clearCameraTransition();
    if (!stageEl) return;
    stageEl.classList.add('is-transitioning');
    transitionTimer = setTimeout(() => {
      transitionTimer = null;
      stageEl?.classList.remove('is-transitioning');
    }, CAMERA_TRANSITION_MS);
  };

  const syncPresetButtons = (): void => {
    for (const [presetId, btn] of presetButtons) {
      const isActive = presetId === activePresetId;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    }
  };

  const syncSidebarVisibility = (): void => {
    sidebarEl?.classList.toggle('is-collapsed', !sidebarOpen);
    if (sidebarToggleBtnEl) {
      sidebarToggleBtnEl.classList.toggle('is-active', sidebarOpen);
      sidebarToggleBtnEl.setAttribute('aria-expanded', String(sidebarOpen));
    }
  };

  const applyCameraTransform = (): void => {
    if (!stageEl) return;
    stageEl.style.transform = `scale(${camera.scale}) rotateX(${camera.rotateX}deg) rotateY(${camera.rotateY}deg)`;
    if (zoomValEl) zoomValEl.textContent = `${Math.round(camera.scale * 100)}%`;
  };

  const applyLayerSpacing = (): void => {
    if (spacingInputEl) spacingInputEl.value = String(camera.spacing);
    if (spacingValEl) spacingValEl.textContent = `${Math.round(camera.spacing)}px`;
    for (const entry of cards) {
      entry.el.style.transform = `translateZ(${entry.node.depth * camera.spacing}px)`;
    }
  };

  const hideTooltip = (): void => {
    if (tooltipEl) tooltipEl.hidden = true;
  };

  const showTooltip = (layer: LayerNode, clientX: number, clientY: number): void => {
    if (!tooltipEl) return;
    tooltipEl.textContent = formatTooltip(layer);
    tooltipEl.hidden = false;
    const x = Math.min(window.innerWidth - 240, Math.max(8, clientX + 14));
    const y = Math.min(window.innerHeight - 90, Math.max(8, clientY + 14));
    tooltipEl.style.left = `${x}px`;
    tooltipEl.style.top = `${y}px`;
  };

  const syncHighlight = (): void => {
    const state = computeHighlightState(currentLayers, hoveredLayerId, selectedLayerId);

    for (const entry of cards) {
      const role = getLayerVisualRole(entry.node.id, state);
      const isSelected =
        state.selectedId !== null ? entry.node.id === state.selectedId : entry.initiallySelected;
      entry.el.classList.toggle('is-active', role === 'active');
      entry.el.classList.toggle('is-ancestor', role === 'ancestor');
      entry.el.classList.toggle('is-descendant', role === 'descendant');
      entry.el.classList.toggle('is-dimmed', role === 'dimmed');
      entry.el.classList.toggle('is-selected', isSelected);
    }

    for (const [id, row] of treeRowById) {
      const role = getLayerVisualRole(id, state);
      const isSelected = state.selectedId !== null && id === state.selectedId;
      row.el.classList.toggle('is-active', role === 'active');
      row.el.classList.toggle('is-ancestor', role === 'ancestor');
      row.el.classList.toggle('is-descendant', role === 'descendant');
      row.el.classList.toggle('is-dimmed', role === 'dimmed');
      row.el.classList.toggle('is-selected', isSelected);
      row.el.setAttribute('aria-selected', String(isSelected));
    }
  };

  const pickLayerElement = (layer: LayerNode): void => {
    const target = resolveDomPath(document.documentElement, layer.domPath);
    if (!(target instanceof Element) || !target.isConnected) {
      options.onBlockedOrMissing?.('선택한 레이어의 DOM 요소를 찾을 수 없습니다. Refresh를 눌러 다시 스캔하세요.');
      return;
    }
    if (target.tagName.toUpperCase() === 'DOMIRROR-PANEL') {
      options.onBlockedOrMissing?.('DOMirror 패널 자체는 선택할 수 없습니다.');
      return;
    }
    if (
      target === document.documentElement ||
      target === document.body ||
      frameBlockedReason(target.tagName) !== null
    ) {
      options.onBlockedOrMissing?.('문서 루트(html/body) 또는 iframe 요소는 선택할 수 없습니다.');
      return;
    }
    options.onPickElement(target);
  };

  const handleCardPick = (layer: LayerNode): void => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    pickLayerElement(layer);
  };

  const renderTree = (): void => {
    if (!treeContainerEl) return;
    treeRowById.clear();

    const filtered = filterLayerTree(currentLayers, searchQuery);
    if (searchClearBtnEl) {
      searchClearBtnEl.hidden = searchQuery.length === 0;
    }

    if (sidebarCountEl) {
      sidebarCountEl.textContent =
        filtered.query !== ''
          ? `${filtered.matchedIds.size}/${currentLayers.length}`
          : `${currentLayers.length}`;
    }

    if (currentLayers.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'ev-tree-empty';
      empty.textContent = '표시할 컴포넌트 레이어가 없습니다.';
      treeContainerEl.replaceChildren(empty);
      return;
    }

    if (filtered.query !== '' && filtered.matchedIds.size === 0) {
      const empty = document.createElement('div');
      empty.className = 'ev-tree-empty';
      empty.textContent = '검색 조건과 일치하는 레이어가 없습니다.';
      treeContainerEl.replaceChildren(empty);
      return;
    }

    const roots = buildLayerTree(currentLayers);
    const fragment = document.createDocumentFragment();

    const appendNode = (treeNode: LayerTreeNode, level: number): void => {
      const { layer, children } = treeNode;
      if (!filtered.visibleIds.has(layer.id)) return;

      const visibleChildren = children.filter((child) => filtered.visibleIds.has(child.layer.id));
      const hasChildren = visibleChildren.length > 0;
      const isExpanded =
        hasChildren && (filtered.forcedExpandedIds.has(layer.id) || !collapsedIds.has(layer.id));

      const row = document.createElement('div');
      row.className = 'ev-tree-row';
      row.setAttribute('role', 'treeitem');
      row.setAttribute('aria-level', String(level + 1));
      row.setAttribute('aria-selected', String(selectedLayerId === layer.id));
      if (hasChildren) row.setAttribute('aria-expanded', String(isExpanded));
      row.dataset.layerId = layer.id;
      row.style.paddingLeft = `${6 + Math.min(level, 10) * 12}px`;
      if (filtered.matchedIds.has(layer.id)) {
        row.classList.add('is-match');
      }

      if (hasChildren) {
        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'ev-tree-toggle';
        toggleBtn.setAttribute('aria-label', isExpanded ? '하위 레이어 접기' : '하위 레이어 펼치기');
        toggleBtn.title = isExpanded ? '접기' : '펼치기';
        toggleBtn.textContent = isExpanded ? '▾' : '▸';
        toggleBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (collapsedIds.has(layer.id)) collapsedIds.delete(layer.id);
          else collapsedIds.add(layer.id);
          renderTree();
          syncHighlight();
        });
        row.append(toggleBtn);
      } else {
        const spacer = document.createElement('span');
        spacer.className = 'ev-tree-spacer';
        row.append(spacer);
      }

      const palette = depthPalette(layer.depth, layer.isReact);
      const dot = document.createElement('span');
      dot.className = 'ev-tree-dot';
      dot.style.setProperty('--ev-dot-color', palette.accent);

      const nameEl = document.createElement('span');
      nameEl.className = 'ev-tree-name';
      nameEl.textContent = layer.name;
      nameEl.title = formatTooltip(layer);

      const kindEl = document.createElement('span');
      kindEl.className = 'ev-tree-kind';
      kindEl.dataset.kind = layer.isReact ? 'react' : 'dom';
      kindEl.textContent = layer.isReact ? 'R' : 'D';

      const pickBtn = document.createElement('button');
      pickBtn.type = 'button';
      pickBtn.className = 'ev-tree-pick';
      pickBtn.setAttribute('aria-label', `${layer.name} 요소 선택`);
      pickBtn.title = '이 요소 Inspect';
      pickBtn.textContent = 'Pick';
      pickBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        pickLayerElement(layer);
      });

      row.append(dot, nameEl, kindEl, pickBtn);

      row.addEventListener('pointerenter', () => {
        hoveredLayerId = layer.id;
        syncHighlight();
      });
      row.addEventListener('pointerleave', () => {
        if (hoveredLayerId === layer.id) {
          hoveredLayerId = null;
          syncHighlight();
        }
      });
      row.addEventListener('click', () => {
        selectedLayerId = selectedLayerId === layer.id ? null : layer.id;
        syncHighlight();
      });
      row.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        pickLayerElement(layer);
      });

      treeRowById.set(layer.id, { node: layer, el: row });
      fragment.append(row);

      if (hasChildren && isExpanded) {
        for (const child of visibleChildren) {
          appendNode(child, level + 1);
        }
      }
    };

    for (const root of roots) {
      appendNode(root, 0);
    }

    treeContainerEl.replaceChildren(fragment);
  };

  const renderSnapshot = (snapshot: LayerSnapshot): void => {
    if (!stageEl) return;
    hideTooltip();

    currentLayers = snapshot.layers;
    hoveredLayerId = null;
    if (selectedLayerId && !snapshot.layers.some((layer) => layer.id === selectedLayerId)) {
      selectedLayerId = null;
    }

    if (modeBadgeEl) {
      modeBadgeEl.dataset.mode = snapshot.mode;
      modeBadgeEl.textContent = snapshot.mode === 'react-fiber' ? 'React Fiber' : 'DOM Fallback';
    }
    if (countMetaEl) {
      countMetaEl.textContent = `${snapshot.layers.length}개 레이어`;
    }
    if (warnBadgeEl) {
      warnBadgeEl.hidden = !snapshot.truncated;
    }

    const stageW = snapshot.viewport.width > 0 ? snapshot.viewport.width : window.innerWidth;
    const stageH = snapshot.viewport.height > 0 ? snapshot.viewport.height : window.innerHeight;
    stageEl.style.width = `${stageW}px`;
    stageEl.style.height = `${stageH}px`;

    const selectedEl = options.getSelectedElement();
    const selectedPath = selectedEl ? buildDomPath(selectedEl, document.documentElement) : null;

    const nextCards: CardEntry[] = [];
    const fragment = document.createDocumentFragment();

    if (snapshot.layers.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'ev-empty';
      empty.textContent = '표시할 가시 레이어가 없습니다. Refresh를 눌러 다시 스캔하세요.';
      fragment.append(empty);
    } else {
      for (const layer of snapshot.layers) {
        const card = document.createElement('div');
        card.className = 'ev-layer';
        card.dataset.layerId = layer.id;
        card.style.left = `${layer.rect.x}px`;
        card.style.top = `${layer.rect.y}px`;
        card.style.width = `${layer.rect.width}px`;
        card.style.height = `${layer.rect.height}px`;
        card.style.transform = `translateZ(${layer.depth * camera.spacing}px)`;

        const palette = depthPalette(layer.depth, layer.isReact);
        card.style.setProperty('--ev-accent-layer', palette.accent);
        card.style.setProperty('--ev-border', palette.border);
        card.style.setProperty('--ev-border-strong-layer', palette.borderStrong);
        card.style.setProperty('--ev-surface', palette.surface);
        card.style.setProperty('--ev-surface-hover-layer', palette.surfaceHover);
        card.style.setProperty('--ev-label-bg', palette.labelBg);
        card.style.setProperty('--ev-glow-layer', palette.glow);

        const initiallySelected = sameDomPath(layer.domPath, selectedPath);
        if (initiallySelected) {
          card.classList.add('is-selected');
        }

        const label = document.createElement('span');
        label.className = 'ev-layer-label';

        const labelName = document.createElement('span');
        labelName.className = 'ev-layer-label-name';
        labelName.textContent = layer.name;

        const labelDepth = document.createElement('span');
        labelDepth.className = 'ev-layer-label-depth';
        labelDepth.textContent = `d${layer.depth}`;

        label.append(labelName, labelDepth);
        card.append(label);

        card.addEventListener('pointerenter', (e) => {
          hoveredLayerId = layer.id;
          syncHighlight();
          if (!dragMoved) showTooltip(layer, e.clientX, e.clientY);
        });
        card.addEventListener('pointermove', (e) => {
          if (!dragMoved) showTooltip(layer, e.clientX, e.clientY);
        });
        card.addEventListener('pointerleave', () => {
          hideTooltip();
          if (hoveredLayerId === layer.id) {
            hoveredLayerId = null;
            syncHighlight();
          }
        });
        card.addEventListener('click', (e) => {
          e.stopPropagation();
          handleCardPick(layer);
        });

        nextCards.push({ node: layer, el: card, initiallySelected });
        fragment.append(card);
      }
    }

    cards = nextCards;
    stageEl.replaceChildren(fragment);
    applyCameraTransform();
    renderTree();
    syncHighlight();
  };

  const onWindowPointerMove = (e: PointerEvent): void => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (!dragMoved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
      dragMoved = true;
      clearCameraTransition();
      activePresetId = null;
      syncPresetButtons();
      viewportEl?.classList.add('is-dragging');
      hideTooltip();
    }
    if (!dragMoved) return;
    camera = clampCamera(
      {
        rotateY: startRotateY + dx * 0.35,
        rotateX: startRotateX - dy * 0.35,
      },
      camera,
    );
    applyCameraTransform();
  };

  const onWindowPointerUp = (): void => {
    if (!dragging) return;
    dragging = false;
    suppressClick = dragMoved;
    dragMoved = false;
    viewportEl?.classList.remove('is-dragging');
  };

  const onWindowKeyDown = (e: KeyboardEvent): void => {
    if (!opened) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      const isSearchFocused =
        searchInputEl !== null &&
        (options.overlayRoot.activeElement === searchInputEl || document.activeElement === searchInputEl);
      if (resolveEscapeAction(isSearchFocused) === 'clear-search' && searchInputEl) {
        searchQuery = '';
        searchInputEl.value = '';
        searchInputEl.blur();
        renderTree();
        syncHighlight();
        return;
      }
      close();
    }
  };

  const detachWindowListeners = (): void => {
    window.removeEventListener('pointermove', onWindowPointerMove);
    window.removeEventListener('pointerup', onWindowPointerUp);
    window.removeEventListener('pointercancel', onWindowPointerUp);
    window.removeEventListener('keydown', onWindowKeyDown, true);
  };

  const teardownDom = (): void => {
    clearCameraTransition();
    detachWindowListeners();
    dragging = false;
    dragMoved = false;
    suppressClick = false;
    hoveredLayerId = null;
    selectedLayerId = null;
    currentLayers = [];
    cards = [];
    treeRowById.clear();
    collapsedIds.clear();
    presetButtons.clear();
    backdrop?.remove();
    backdrop = null;
    viewportEl = null;
    stageEl = null;
    modeBadgeEl = null;
    countMetaEl = null;
    warnBadgeEl = null;
    sidebarToggleBtnEl = null;
    sidebarEl = null;
    sidebarCountEl = null;
    searchInputEl = null;
    searchClearBtnEl = null;
    treeContainerEl = null;
    spacingInputEl = null;
    spacingValEl = null;
    zoomValEl = null;
    tooltipEl = null;
  };

  const refresh = async (): Promise<void> => {
    if (!opened || disposed) return;
    const seq = ++loadSeq;
    const snapshot = await options.collectLayers();
    if (seq !== loadSeq || !opened || disposed) return;
    renderSnapshot(snapshot);
  };

  const mountDom = (): void => {
    const root = document.createElement('div');
    root.className = 'ev-backdrop';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', '3D 컴포넌트 레이어 분해도');

    // 1. 3D 뷰포트 + 스테이지 (2D 글래스 오버레이와 형제로 분리)
    const viewport = document.createElement('div');
    viewport.className = 'ev-viewport';

    const stage = document.createElement('div');
    stage.className = 'ev-stage';
    viewport.append(stage);

    viewport.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      clearCameraTransition();
      dragging = true;
      dragMoved = false;
      suppressClick = false;
      startX = e.clientX;
      startY = e.clientY;
      startRotateX = camera.rotateX;
      startRotateY = camera.rotateY;
    });

    viewport.addEventListener('click', () => {
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      if (selectedLayerId !== null) {
        selectedLayerId = null;
        syncHighlight();
      }
    });

    viewport.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        clearCameraTransition();
        activePresetId = null;
        syncPresetButtons();
        const delta = e.deltaY < 0 ? 0.1 : -0.1;
        camera = clampCamera({ scale: camera.scale + delta }, camera);
        applyCameraTransform();
      },
      { passive: false },
    );

    // 2. 상단 2D 글래스 플로팅 헤더
    const topbar = document.createElement('div');
    topbar.className = 'ev-topbar';

    const topbarLeft = document.createElement('div');
    topbarLeft.className = 'ev-topbar-left';

    const title = document.createElement('span');
    title.className = 'ev-title';
    title.textContent = '3D 레이어 뷰어';

    const modeBadge = document.createElement('span');
    modeBadge.className = 'ev-badge';
    modeBadge.textContent = '스캔 중…';

    const countMeta = document.createElement('span');
    countMeta.className = 'ev-meta';

    const warnBadge = document.createElement('span');
    warnBadge.className = 'ev-warn';
    warnBadge.hidden = true;
    warnBadge.textContent = '상위 150개 표시(일부 생략)';

    const scopeNote = document.createElement('span');
    scopeNote.className = 'ev-note';
    scopeNote.textContent = '드래그 회전 · 휠 줌 · 클릭 Inspect';

    topbarLeft.append(title, modeBadge, countMeta, warnBadge, scopeNote);

    const topbarRight = document.createElement('div');
    topbarRight.className = 'ev-topbar-right';

    const sidebarToggleBtn = document.createElement('button');
    sidebarToggleBtn.type = 'button';
    sidebarToggleBtn.className = 'ev-btn';
    sidebarToggleBtn.setAttribute('aria-label', '컴포넌트 트리 사이드바 토글');
    sidebarToggleBtn.title = '컴포넌트 트리 열기/닫기';
    sidebarToggleBtn.textContent = '트리';
    sidebarToggleBtn.addEventListener('click', () => {
      sidebarOpen = !sidebarOpen;
      syncSidebarVisibility();
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ev-btn ev-btn-close';
    closeBtn.setAttribute('aria-label', '3D 뷰어 닫기');
    closeBtn.title = '닫기 (Esc)';
    closeBtn.textContent = '닫기';
    closeBtn.addEventListener('click', () => close());

    topbarRight.append(sidebarToggleBtn, closeBtn);
    topbar.append(topbarLeft, topbarRight);

    // 3. 접이식 컴포넌트 트리 2D 글래스 사이드바
    const sidebar = document.createElement('aside');
    sidebar.className = 'ev-sidebar';
    sidebar.setAttribute('aria-label', '컴포넌트 계층 트리');

    const sidebarHeader = document.createElement('div');
    sidebarHeader.className = 'ev-sidebar-header';

    const sidebarTitleRow = document.createElement('div');
    sidebarTitleRow.className = 'ev-sidebar-title-row';

    const sidebarTitle = document.createElement('span');
    sidebarTitle.className = 'ev-sidebar-title';
    sidebarTitle.textContent = 'Component Tree';

    const sidebarCount = document.createElement('span');
    sidebarCount.className = 'ev-sidebar-count';
    sidebarCount.textContent = '0';

    sidebarTitleRow.append(sidebarTitle, sidebarCount);

    const searchWrap = document.createElement('div');
    searchWrap.className = 'ev-search-wrap';

    const searchInput = document.createElement('input');
    searchInput.type = 'text';
    searchInput.className = 'ev-search-input';
    searchInput.placeholder = '컴포넌트명 또는 파일 검색…';
    searchInput.setAttribute('aria-label', '레이어 검색');
    searchInput.value = searchQuery;

    const searchClearBtn = document.createElement('button');
    searchClearBtn.type = 'button';
    searchClearBtn.className = 'ev-search-clear';
    searchClearBtn.setAttribute('aria-label', '검색어 초기화');
    searchClearBtn.title = '검색어 지우기';
    searchClearBtn.textContent = '×';
    searchClearBtn.hidden = searchQuery.length === 0;

    searchInput.addEventListener('input', () => {
      searchQuery = searchInput.value;
      renderTree();
      syncHighlight();
    });
    searchClearBtn.addEventListener('click', () => {
      searchQuery = '';
      searchInput.value = '';
      renderTree();
      syncHighlight();
      searchInput.focus();
    });

    searchWrap.append(searchInput, searchClearBtn);
    sidebarHeader.append(sidebarTitleRow, searchWrap);

    const treeContainer = document.createElement('div');
    treeContainer.className = 'ev-tree';
    treeContainer.setAttribute('role', 'tree');
    treeContainer.setAttribute('aria-label', '3D 레이어 계층 목록');

    sidebar.append(sidebarHeader, treeContainer);

    // 4. 하단 2D 글래스 플로팅 컨트롤 도크
    const dock = document.createElement('div');
    dock.className = 'ev-dock';
    dock.setAttribute('role', 'toolbar');
    dock.setAttribute('aria-label', '3D 카메라 및 뷰어 컨트롤');

    const presetsWrap = document.createElement('div');
    presetsWrap.className = 'ev-presets';
    presetButtons.clear();
    for (const preset of CAMERA_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ev-preset-btn';
      btn.setAttribute('aria-label', `${preset.label} 카메라 시점`);
      btn.title = `${preset.label} 시점으로 전환`;
      btn.textContent = preset.label;
      btn.addEventListener('click', () => {
        activePresetId = preset.id;
        syncPresetButtons();
        camera = applyCameraPreset(camera, preset.id);
        startCameraTransition();
        applyCameraTransform();
      });
      presetButtons.set(preset.id, btn);
      presetsWrap.append(btn);
    }

    const divider1 = document.createElement('span');
    divider1.className = 'ev-dock-divider';

    const sliderLabel = document.createElement('label');
    sliderLabel.className = 'ev-slider';
    const sliderCaption = document.createElement('span');
    sliderCaption.textContent = 'Spacing';
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '80';
    slider.step = '1';
    slider.value = String(camera.spacing);
    slider.setAttribute('aria-label', '레이어 간격');
    const spacingVal = document.createElement('span');
    spacingVal.className = 'ev-slider-val';
    spacingVal.textContent = `${Math.round(camera.spacing)}px`;
    sliderLabel.append(sliderCaption, slider, spacingVal);
    slider.addEventListener('input', () => {
      camera = clampCamera({ spacing: Number(slider.value) }, camera);
      applyLayerSpacing();
    });

    const divider2 = document.createElement('span');
    divider2.className = 'ev-dock-divider';

    const zoomGroup = document.createElement('div');
    zoomGroup.className = 'ev-dock-group';

    const zoomOutBtn = document.createElement('button');
    zoomOutBtn.type = 'button';
    zoomOutBtn.className = 'ev-btn';
    zoomOutBtn.setAttribute('aria-label', '축소');
    zoomOutBtn.title = '축소';
    zoomOutBtn.textContent = '−';
    zoomOutBtn.addEventListener('click', () => {
      clearCameraTransition();
      activePresetId = null;
      syncPresetButtons();
      camera = clampCamera({ scale: camera.scale - 0.15 }, camera);
      applyCameraTransform();
    });

    const zoomVal = document.createElement('span');
    zoomVal.className = 'ev-zoom-val';
    zoomVal.textContent = `${Math.round(camera.scale * 100)}%`;

    const zoomInBtn = document.createElement('button');
    zoomInBtn.type = 'button';
    zoomInBtn.className = 'ev-btn';
    zoomInBtn.setAttribute('aria-label', '확대');
    zoomInBtn.title = '확대';
    zoomInBtn.textContent = '+';
    zoomInBtn.addEventListener('click', () => {
      clearCameraTransition();
      activePresetId = null;
      syncPresetButtons();
      camera = clampCamera({ scale: camera.scale + 0.15 }, camera);
      applyCameraTransform();
    });

    zoomGroup.append(zoomOutBtn, zoomVal, zoomInBtn);

    const divider3 = document.createElement('span');
    divider3.className = 'ev-dock-divider';

    const actionGroup = document.createElement('div');
    actionGroup.className = 'ev-dock-group';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'ev-btn';
    resetBtn.setAttribute('aria-label', '카메라 초기화');
    resetBtn.title = '기본 Isometric 시점 및 간격으로 초기화';
    resetBtn.textContent = 'Reset';
    resetBtn.addEventListener('click', () => {
      camera = { ...DEFAULT_CAMERA };
      activePresetId = 'isometric';
      syncPresetButtons();
      startCameraTransition();
      applyCameraTransform();
      applyLayerSpacing();
    });

    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = 'ev-btn';
    refreshBtn.setAttribute('aria-label', '레이어 다시 스캔');
    refreshBtn.title = '현재 DOM/React 레이어 다시 스캔';
    refreshBtn.textContent = 'Refresh';
    refreshBtn.addEventListener('click', () => {
      void refresh();
    });

    actionGroup.append(resetBtn, refreshBtn);
    dock.append(presetsWrap, divider1, sliderLabel, divider2, zoomGroup, divider3, actionGroup);

    // 5. 2D 글래스 툴팁
    const tooltip = document.createElement('div');
    tooltip.className = 'ev-tooltip';
    tooltip.hidden = true;

    root.append(viewport, topbar, sidebar, dock, tooltip);
    options.overlayRoot.append(root);

    backdrop = root;
    viewportEl = viewport;
    stageEl = stage;
    modeBadgeEl = modeBadge;
    countMetaEl = countMeta;
    warnBadgeEl = warnBadge;
    sidebarToggleBtnEl = sidebarToggleBtn;
    sidebarEl = sidebar;
    sidebarCountEl = sidebarCount;
    searchInputEl = searchInput;
    searchClearBtnEl = searchClearBtn;
    treeContainerEl = treeContainer;
    spacingInputEl = slider;
    spacingValEl = spacingVal;
    zoomValEl = zoomVal;
    tooltipEl = tooltip;

    syncPresetButtons();
    syncSidebarVisibility();

    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerUp);
    window.addEventListener('keydown', onWindowKeyDown, true);
    applyCameraTransform();
  };

  function close(): void {
    if (!opened || disposed) return;
    opened = false;
    loadSeq += 1;
    teardownDom();
    options.onOpenChange(false);
  }

  return {
    async open(): Promise<void> {
      if (disposed) return;
      if (!opened) {
        opened = true;
        mountDom();
        options.onOpenChange(true);
      }
      await refresh();
    },
    close,
    isOpen(): boolean {
      return opened;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      opened = false;
      loadSeq += 1;
      teardownDom();
    },
  };
}
