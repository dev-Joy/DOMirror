import type { StyleWhitelistProps } from '@domirror/shared';
import { domNodeText, functionName, isSensitiveKey, PROPS_MASK, reactElementText } from './props-summary.js';

/** 중첩 Props 트리 최대 깊이(루트=0, 4단계까지 펼침, 5단계부터 truncated). */
export const TREE_DEPTH_MAX = 4;
/** 배열 노드당 최대 표시 항목 수. */
export const TREE_ARRAY_MAX = 20;
/** 객체 노드당 최대 표시 키 수. */
export const TREE_OBJECT_KEYS_MAX = 50;
/** 트리 전체 최대 노드 수. */
export const TREE_NODES_MAX = 200;
/** 단일 문자열 값 최대 표시 길이(초과 시 절단 + `…`). */
export const TREE_STRING_MAX = 120;
/** 스타일 화이트리스트 props 값 최대 길이(초과 시 199자 + `…`). */
export const STYLE_PROP_VALUE_MAX = 200;
/** MCP StyleChange.styleProps 전송 허용 화이트리스트 키. */
export const STYLE_WHITELIST_KEYS = ['variant', 'size', 'className'] as const;

export type PropsNodeKind =
  | 'string'
  | 'number'
  | 'boolean'
  | 'null'
  | 'undefined'
  | 'bigint'
  | 'symbol'
  | 'function'
  | 'element'
  | 'dom'
  | 'object'
  | 'array'
  | 'circular'
  | 'masked'
  | 'error'
  | 'truncated';

export interface PropsTreeEntry {
  key: string;
  node: PropsTreeNode;
}

export interface PropsTreeNode {
  kind: PropsNodeKind;
  preview: string;
  entries?: PropsTreeEntry[];
  truncatedCount?: number;
}

const VALID_NODE_KINDS = new Set<string>([
  'string',
  'number',
  'boolean',
  'null',
  'undefined',
  'bigint',
  'symbol',
  'function',
  'element',
  'dom',
  'object',
  'array',
  'circular',
  'masked',
  'error',
  'truncated',
]);

const LINE_BREAK = /[\r\n\u2028\u2029]/g;
const PREVIEW_MAX = 512;
const KEY_MAX = 256;

interface NodeBudget {
  count: number;
}

/**
 * React 컴포넌트 `memoizedProps`를 구조화 복제 가능한 중첩 트리로 직렬화한다(INT-016).
 * 모든 깊이에서 민감 키는 값/getter 접근 전에 마스킹하고, 순환 참조·예외·크기 상한을 안전하게 격리한다.
 */
export function buildPropsTree(props: unknown): PropsTreeNode | undefined {
  if (typeof props !== 'object' || props === null) return undefined;
  const budget: NodeBudget = { count: 0 };
  return serializeNode(props, 0, new Set<object>(), budget);
}

function clipText(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function serializeNode(value: unknown, depth: number, ancestors: Set<object>, budget: NodeBudget): PropsTreeNode {
  budget.count += 1;
  try {
    const node = serializeUnsafe(value, depth, ancestors, budget);
    if (node.preview.length > PREVIEW_MAX) {
      node.preview = clipText(node.preview, PREVIEW_MAX);
    }
    return node;
  } catch {
    return { kind: 'error', preview: '[Error]' };
  }
}

function serializeUnsafe(value: unknown, depth: number, ancestors: Set<object>, budget: NodeBudget): PropsTreeNode {
  switch (typeof value) {
    case 'string': {
      const clipped = value.length > TREE_STRING_MAX ? `${value.slice(0, TREE_STRING_MAX)}…` : value;
      return { kind: 'string', preview: JSON.stringify(clipped) };
    }
    case 'number':
      return { kind: 'number', preview: String(value) };
    case 'boolean':
      return { kind: 'boolean', preview: String(value) };
    case 'undefined':
      return { kind: 'undefined', preview: 'undefined' };
    case 'bigint':
      return { kind: 'bigint', preview: `${value}n` };
    case 'symbol':
      return { kind: 'symbol', preview: value.toString() };
    case 'function':
      return { kind: 'function', preview: `ƒ ${functionName(value) || 'anonymous'}` };
    default:
      break;
  }

  if (value === null) return { kind: 'null', preview: 'null' };
  const target = value as object;

  const element = reactElementText(target);
  if (element !== null) return { kind: 'element', preview: element };

  const node = domNodeText(target);
  if (node !== null) return { kind: 'dom', preview: node };

  if (ancestors.has(target)) return { kind: 'circular', preview: '[Circular]' };

  const isArray = Array.isArray(target);
  if (depth > TREE_DEPTH_MAX) {
    return { kind: 'truncated', preview: isArray ? '[…]' : '{…}' };
  }

  ancestors.add(target);
  try {
    return isArray
      ? serializeArray(target as unknown[], depth, ancestors, budget)
      : serializeObject(target, depth, ancestors, budget);
  } finally {
    ancestors.delete(target);
  }
}

function serializeArray(value: unknown[], depth: number, ancestors: Set<object>, budget: NodeBudget): PropsTreeNode {
  const length = value.length;
  const shown = Math.min(length, TREE_ARRAY_MAX);
  const entries: PropsTreeEntry[] = [];
  let processed = 0;

  for (let i = 0; i < shown; i += 1) {
    if (budget.count >= TREE_NODES_MAX) break;
    processed += 1;
    let item: unknown;
    try {
      item = value[i];
    } catch {
      budget.count += 1;
      entries.push({ key: String(i), node: { kind: 'error', preview: '[Error]' } });
      continue;
    }
    entries.push({ key: String(i), node: serializeNode(item, depth + 1, ancestors, budget) });
  }

  const truncatedCount = length - processed;
  const result: PropsTreeNode = {
    kind: 'array',
    preview: length === 0 ? '[]' : `Array(${length})`,
    entries,
  };
  if (truncatedCount > 0) result.truncatedCount = truncatedCount;
  return result;
}

function serializeObject(value: object, depth: number, ancestors: Set<object>, budget: NodeBudget): PropsTreeNode {
  let keys: string[];
  try {
    keys = Object.keys(value);
  } catch {
    return { kind: 'error', preview: '[Error]' };
  }

  const shown = Math.min(keys.length, TREE_OBJECT_KEYS_MAX);
  const entries: PropsTreeEntry[] = [];
  let processed = 0;

  for (let i = 0; i < shown; i += 1) {
    if (budget.count >= TREE_NODES_MAX) break;
    processed += 1;
    const key = keys[i];
    const displayKey = clipText(key, KEY_MAX);
    // 민감 키는 값/getter 접근 전에 즉시 마스킹한다(getter 미호출 보장).
    if (isSensitiveKey(key)) {
      budget.count += 1;
      entries.push({ key: displayKey, node: { kind: 'masked', preview: PROPS_MASK } });
      continue;
    }
    let item: unknown;
    try {
      item = (value as Record<string, unknown>)[key];
    } catch {
      budget.count += 1;
      entries.push({ key: displayKey, node: { kind: 'error', preview: '[Error]' } });
      continue;
    }
    entries.push({ key: displayKey, node: serializeNode(item, depth + 1, ancestors, budget) });
  }

  const truncatedCount = keys.length - processed;
  const result: PropsTreeNode = {
    kind: 'object',
    preview: keys.length === 0 ? '{}' : `{${keys.length}}`,
    entries,
  };
  if (truncatedCount > 0) result.truncatedCount = truncatedCount;
  return result;
}

/**
 * 컴포넌트 최상위 props에서 스타일 조건부 화이트리스트 3키(`variant`·`size`·`className`)만 추출한다.
 * `string | number | boolean` 원시값만 문자열 정규화하며, 유효 키가 0건이면 `undefined`를 반환한다.
 */
export function extractStyleWhitelistProps(props: unknown): StyleWhitelistProps | undefined {
  if (typeof props !== 'object' || props === null) return undefined;
  const record = props as Record<string, unknown>;
  const result: StyleWhitelistProps = {};
  let count = 0;

  for (const key of STYLE_WHITELIST_KEYS) {
    let raw: unknown;
    try {
      raw = record[key];
    } catch {
      continue;
    }
    if (typeof raw !== 'string' && typeof raw !== 'number' && typeof raw !== 'boolean') continue;
    const normalized = String(raw).replace(LINE_BREAK, ' ').trim();
    if (normalized === '') continue;
    result[key] =
      normalized.length > STYLE_PROP_VALUE_MAX ? `${normalized.slice(0, STYLE_PROP_VALUE_MAX - 1)}…` : normalized;
    count += 1;
  }

  return count > 0 ? result : undefined;
}

/** 브리지 응답의 `propsTree` 화이트리스트 구조 검증. */
export function isPropsTreeNode(value: unknown): value is PropsTreeNode {
  const budget: NodeBudget = { count: 0 };
  return validatePropsTreeNode(value, 0, budget);
}

function validatePropsTreeNode(value: unknown, depth: number, budget: NodeBudget): value is PropsTreeNode {
  if (depth > TREE_DEPTH_MAX + 2) return false;
  budget.count += 1;
  if (budget.count > TREE_NODES_MAX + 10) return false;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;

  const node = value as { kind?: unknown; preview?: unknown; entries?: unknown; truncatedCount?: unknown };
  if (typeof node.kind !== 'string' || !VALID_NODE_KINDS.has(node.kind)) return false;
  if (typeof node.preview !== 'string' || node.preview.length > PREVIEW_MAX) return false;

  if (node.truncatedCount !== undefined) {
    if (typeof node.truncatedCount !== 'number' || !Number.isInteger(node.truncatedCount) || node.truncatedCount <= 0) {
      return false;
    }
  }

  if (node.entries !== undefined) {
    if (!Array.isArray(node.entries) || node.entries.length > TREE_OBJECT_KEYS_MAX) return false;
    for (const entry of node.entries) {
      if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return false;
      const e = entry as { key?: unknown; node?: unknown };
      if (typeof e.key !== 'string' || e.key.length > KEY_MAX) return false;
      if (!validatePropsTreeNode(e.node, depth + 1, budget)) return false;
    }
  }

  return true;
}

/** 브리지 응답의 `styleProps` 화이트리스트 검증 및 정제. 허용 3키만 새 객체로 반환한다. */
export function sanitizeStyleWhitelistProps(value: unknown): StyleWhitelistProps | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const out: StyleWhitelistProps = {};
  let count = 0;

  for (const key of STYLE_WHITELIST_KEYS) {
    const raw = record[key];
    if (raw === undefined) continue;
    if (typeof raw !== 'string' || raw.length === 0 || raw.length > STYLE_PROP_VALUE_MAX) return undefined;
    out[key] = raw;
    count += 1;
  }

  return count > 0 ? out : undefined;
}

/**
 * 직전 Props 트리 스냅샷 대비 `kind`·`preview`·`truncatedCount`가 달라지거나 새로 추가된 경로 집합을 반환한다.
 * 경로 구분자는 `.`이며 루트 직속 키는 키 이름 그대로다.
 */
export function diffPropsTreePaths(
  prev: PropsTreeNode | undefined,
  next: PropsTreeNode | undefined,
): Set<string> {
  const changed = new Set<string>();
  if (!prev || !next) return changed;
  collectDiffs(prev, next, '', changed);
  return changed;
}

function collectDiffs(prev: PropsTreeNode, next: PropsTreeNode, prefix: string, out: Set<string>): void {
  const nextEntries = next.entries;
  if (!nextEntries || nextEntries.length === 0) return;

  const prevMap = new Map<string, PropsTreeNode>();
  if (prev.entries) {
    for (const entry of prev.entries) prevMap.set(entry.key, entry.node);
  }

  for (const entry of nextEntries) {
    const path = prefix ? `${prefix}.${entry.key}` : entry.key;
    const prevNode = prevMap.get(entry.key);
    if (!prevNode) {
      out.add(path);
      continue;
    }
    if (
      prevNode.kind !== entry.node.kind ||
      prevNode.preview !== entry.node.preview ||
      prevNode.truncatedCount !== entry.node.truncatedCount
    ) {
      out.add(path);
    }
    if (entry.node.entries && entry.node.entries.length > 0) {
      collectDiffs(prevNode, entry.node, path, out);
    }
  }
}
