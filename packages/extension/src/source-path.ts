// React 런타임 소스 절대경로를 프로젝트 상대경로로 정규화한다(INT-017 FR-1~FR-4).
// DOM·chrome.storage·node:path에 의존하지 않는 동기 순수 함수다.

const DRIVE_PREFIX = /^[A-Za-z]:\//;
const HOME_PREFIX = /^(?:\/Users\/[^/]+\/|\/home\/[^/]+\/|\/root\/|[A-Za-z]:\/Users\/[^/]+\/)/;

function lowercaseDrive(path: string): string {
  return DRIVE_PREFIX.test(path) ? `${path[0].toLowerCase()}${path.slice(1)}` : path;
}

/** 사용자 설정 프로젝트 루트를 정규화한다. 공백·빈 문자열·루트 슬래시만 있으면 null. */
export function normalizeRoot(input: string | null | undefined): string | null {
  if (input == null) return null;
  const cleaned = input.trim().replace(/\\/g, '/').replace(/\/+$/, '');
  return cleaned === '' ? null : cleaned;
}

/**
 * 절대경로를 프로젝트 상대경로로 변환한다.
 * 우선순위: ① 상대경로 통과 → ② 사용자 설정 루트 접두 제거 → ③ 마지막 `/src/` 표지 → ④ 홈 경로 `~/` 마스킹 → ⑤ 원본 유지.
 */
export function toProjectPath(file: string, root?: string | null): string {
  const normalized = file.replace(/\\/g, '/');
  if (!normalized.startsWith('/') && !DRIVE_PREFIX.test(normalized)) return normalized;

  const cleanRoot = normalizeRoot(root);
  if (cleanRoot !== null) {
    const prefix = `${cleanRoot}/`;
    const fileForMatch = lowercaseDrive(normalized);
    const prefixForMatch = lowercaseDrive(prefix);
    if (fileForMatch.startsWith(prefixForMatch) && normalized.length > prefix.length) {
      return normalized.slice(prefix.length);
    }
  }

  const srcIndex = normalized.lastIndexOf('/src/');
  if (srcIndex >= 0 && srcIndex + 5 < normalized.length) {
    return normalized.slice(srcIndex + 1);
  }

  if (HOME_PREFIX.test(normalized)) {
    return normalized.replace(HOME_PREFIX, '~/');
  }

  return normalized;
}
