import { DEFAULT_PORT } from '@domirror/shared';
import { isValidPort } from './relay.js';
import { normalizeRoot } from './source-path.js';

const PORT_KEY = 'domirror:port';

function changesKey(origin: string): string {
  return `domirror:changes:${origin}`;
}

export function contentChangesKey(origin: string): string {
  return `domirror:content-changes:${origin}`;
}

function commentsKey(origin: string): string {
  return `domirror:comments:${origin}`;
}

function rootKey(origin: string): string {
  return `domirror:root:${origin}`;
}

/** 저장값이 배열이 아니면 빈 목록으로 본다. */
async function loadList<T>(key: string): Promise<T[]> {
  const stored = await chrome.storage.local.get(key);
  const value: unknown = stored[key];
  return Array.isArray(value) ? (value as T[]) : [];
}

/** 빈 목록이면 키를 지워 저장소에 잔여물을 남기지 않는다. */
async function saveList<T>(key: string, entries: readonly T[]): Promise<void> {
  if (entries.length === 0) {
    await chrome.storage.local.remove(key);
    return;
  }
  await chrome.storage.local.set({ [key]: entries });
}

/**
 * origin별 로컬 변경 목록. 항목 타입(`LocalChange`)은 change-log.ts(배치 F)가 정의하므로
 * 여기서는 호출 측이 지정한다. 저장값이 배열이 아니면 빈 목록으로 본다.
 */
export async function loadEntries<T>(origin: string): Promise<T[]> {
  return loadList<T>(changesKey(origin));
}

/** 빈 목록이면 키를 지워 저장소에 잔여물을 남기지 않는다. */
export async function saveEntries<T>(origin: string, entries: readonly T[]): Promise<void> {
  return saveList(changesKey(origin), entries);
}

/** origin별 로컬 텍스트·삭제 변경 목록(INT-019 FR-9). 저장값이 배열이 아니면 빈 목록으로 본다. */
export async function loadContentEntries<T>(origin: string): Promise<T[]> {
  return loadList<T>(contentChangesKey(origin));
}

/** 빈 목록이면 키를 지워 저장소에 잔여물을 남기지 않는다(INT-019 FR-9). */
export async function saveContentEntries<T>(origin: string, entries: readonly T[]): Promise<void> {
  return saveList(contentChangesKey(origin), entries);
}

/** origin별 화면 코멘트 목록(Q1=A). 여러 탭 병합 없이 목록 전체를 덮어쓴다. */
export async function loadComments<T>(origin: string): Promise<T[]> {
  return loadList<T>(commentsKey(origin));
}

/** 빈 목록이면 키를 지운다. */
export async function saveComments<T>(origin: string, comments: readonly T[]): Promise<void> {
  return saveList(commentsKey(origin), comments);
}

export async function loadPort(): Promise<number> {
  const stored = await chrome.storage.local.get(PORT_KEY);
  const value: unknown = stored[PORT_KEY];
  return isValidPort(value) ? value : DEFAULT_PORT;
}

export async function savePort(port: number): Promise<void> {
  if (!isValidPort(port)) throw new RangeError(`잘못된 포트: ${port}`);
  await chrome.storage.local.set({ [PORT_KEY]: port });
}

/** origin별 프로젝트 루트 설정을 불러온다(INT-017 FR-6). 없거나 문자열이 아니면 null. */
export async function loadRoot(origin: string): Promise<string | null> {
  const key = rootKey(origin);
  const stored = await chrome.storage.local.get(key);
  const value: unknown = stored[key];
  return typeof value === 'string' ? normalizeRoot(value) : null;
}

/** origin별 프로젝트 루트 설정을 저장한다. 빈 값이면 키를 지운다(INT-017 FR-6). */
export async function saveRoot(origin: string, root: string | null | undefined): Promise<void> {
  const key = rootKey(origin);
  const normalized = normalizeRoot(root);
  if (normalized === null) {
    await chrome.storage.local.remove(key);
    return;
  }
  await chrome.storage.local.set({ [key]: normalized });
}
