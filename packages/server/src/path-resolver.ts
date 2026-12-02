import { readdirSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';

export type PathResolutionResult =
  | { status: 'resolved'; resolvedFile: string }
  | { status: 'ambiguous'; candidates: string[] }
  | { status: 'not_found' };

export const MAX_RESOLVED_CANDIDATES = 10;

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.turbo',
  '.cache',
  'coverage',
  '.venv',
  '__pycache__',
]);

function isRegularFile(filePath: string): boolean {
  try {
    return statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function isDirectory(dirPath: string): boolean {
  try {
    return statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}

function isInsideRoot(baseDir: string, candidate: string): boolean {
  const rel = relative(baseDir, candidate);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

function scanSubdirectories(parentDir: string, file: string, excludeName?: string): string[] {
  let entries;
  try {
    entries = readdirSync(parentDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const matches: string[] = [];
  for (const entry of entries) {
    const name = entry.name;
    if (name.startsWith('.') || IGNORED_DIRS.has(name) || (excludeName !== undefined && name === excludeName)) {
      continue;
    }
    const subDir = join(parentDir, name);
    if (!entry.isDirectory() && !(entry.isSymbolicLink() && isDirectory(subDir))) {
      continue;
    }
    const candidate = resolve(subDir, file);
    if (isInsideRoot(subDir, candidate) && isRegularFile(candidate)) {
      matches.push(candidate);
    }
  }
  return matches;
}

function finalizeMatches(matches: string[]): PathResolutionResult | null {
  if (matches.length === 1) {
    return { status: 'resolved', resolvedFile: matches[0]! };
  }
  if (matches.length > 1) {
    matches.sort();
    return { status: 'ambiguous', candidates: matches.slice(0, MAX_RESOLVED_CANDIDATES) };
  }
  return null;
}

/**
 * `source.file`을 `cwd` → `cwd` 직계 하위(1-depth) → `dirname(cwd)` 형제(1-depth) 순으로 탐색한다.
 * 저장하지 않고 응답 시점에 계산한다.
 */
export function resolveSourceFile(
  file: string,
  cwd: string = process.cwd(),
  cache?: Map<string, PathResolutionResult>,
): PathResolutionResult {
  const cached = cache?.get(file);
  if (cached !== undefined) return cached;

  const compute = (): PathResolutionResult => {
    if (!file.trim() || file.includes('\0')) {
      return { status: 'not_found' };
    }

    if (isAbsolute(file)) {
      const normalized = resolve(file);
      return isRegularFile(normalized) ? { status: 'resolved', resolvedFile: normalized } : { status: 'not_found' };
    }

    const baseCwd = resolve(cwd);

    // 1단계: cwd 직접 확인
    const direct = resolve(baseCwd, file);
    if (isInsideRoot(baseCwd, direct) && isRegularFile(direct)) {
      return { status: 'resolved', resolvedFile: direct };
    }

    // 2단계: cwd의 1-depth 직계 하위 디렉터리
    const childResult = finalizeMatches(scanSubdirectories(baseCwd, file));
    if (childResult !== null) return childResult;

    // 3단계: dirname(cwd)의 1-depth 형제 디렉터리
    const parentDir = dirname(baseCwd);
    if (parentDir !== baseCwd) {
      const siblingResult = finalizeMatches(scanSubdirectories(parentDir, file, basename(baseCwd)));
      if (siblingResult !== null) return siblingResult;
    }

    return { status: 'not_found' };
  };

  const result = compute();
  cache?.set(file, result);
  return result;
}

/** 경로 해석 결과가 있을 때만 선택 필드를 붙이고, 미발견 시 원본 객체 참조를 그대로 돌려준다. */
export function withResolvedPath<T extends { source: { file: string } }>(
  item: T,
  cwd: string = process.cwd(),
  cache?: Map<string, PathResolutionResult>,
): T & { resolvedFile?: string; resolvedFileCandidates?: string[] } {
  const resolution = resolveSourceFile(item.source.file, cwd, cache);
  if (resolution.status === 'resolved') {
    return { ...item, resolvedFile: resolution.resolvedFile };
  }
  if (resolution.status === 'ambiguous') {
    return { ...item, resolvedFileCandidates: resolution.candidates };
  }
  return item;
}
