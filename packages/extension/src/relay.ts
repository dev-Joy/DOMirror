import {
  CHANGES_PATH,
  COMMENTS_PATH,
  CONTENT_CHANGES_PATH,
  SCREENSHOTS_PATH,
  STATUS_PATH,
  type ChangeStatus,
  type CommentStatus,
  type ContentChangeInput,
  type ElementScreenshotInput,
  type PostChangesRequest,
  type PostCommentsRequest,
  type PostContentChangesRequest,
  type PostScreenshotsRequest,
  type ScreenCommentInput,
  type SendChangesResult,
  type SendResult,
  type StatusResponse,
  type StatusResult,
  type StyleChangeInput,
} from '@domirror/shared';

/** 서버가 응답하지 않을 때 패널이 무한 대기하지 않도록 끊는 시간. */
export const RELAY_TIMEOUT_MS = 10_000;
/** 1회 POST /screenshots 청크의 base64 문자열 합계 상한(768 KiB, FR-3). */
export const SCREENSHOT_CHUNK_BASE64_LIMIT = 768 * 1024;
/** 1회 POST /screenshots 청크당 최대 스크린샷 건수(§6.2). */
export const MAX_SCREENSHOTS_PER_CHUNK = 50;

export function isValidPort(port: unknown): port is number {
  return typeof port === 'number' && Number.isInteger(port) && port >= 1 && port <= 65535;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** 서버 오류 본문 `{ error }`가 있으면 그 문구를, 없으면 빈 문자열을 돌려준다. */
async function readServerError(res: Response): Promise<string> {
  try {
    const body: unknown = await res.json();
    if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') return body.error;
  } catch {
    // JSON이 아니면 상태 코드만 보고한다.
  }
  return '';
}

/**
 * `POST http://127.0.0.1:<port><path>`. 예외를 던지지 않고 네트워크 오류·비 2xx·잘못된 응답을
 * 모두 `{ ok: false, error }`로 돌려준다(E-4: 호출 측은 실패 시 내역을 유지한다).
 */
async function postJson(
  port: number,
  path: string,
  payload: unknown,
  fetchImpl: typeof fetch,
): Promise<SendResult> {
  if (!isValidPort(port)) return { ok: false, error: `잘못된 포트: ${String(port)}` };

  const endpoint = `http://127.0.0.1:${port}${path}`;
  let res: Response;
  try {
    res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(RELAY_TIMEOUT_MS),
    });
  } catch (error) {
    return { ok: false, error: `서버에 연결할 수 없습니다(${endpoint}): ${errorMessage(error)}` };
  }

  if (!res.ok) {
    const detail = await readServerError(res);
    return { ok: false, error: `서버 오류 HTTP ${res.status}${detail ? `: ${detail}` : ''}` };
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { ok: false, error: '서버 응답을 해석할 수 없습니다' };
  }
  if (!body || typeof body !== 'object' || !('accepted' in body) || typeof body.accepted !== 'number') {
    return { ok: false, error: '서버 응답 형식이 올바르지 않습니다' };
  }
  return { ok: true, accepted: body.accepted };
}

/** `POST http://127.0.0.1:<port>/changes`. */
export async function postChanges(
  port: number,
  changes: StyleChangeInput[],
  fetchImpl: typeof fetch = fetch,
): Promise<SendResult> {
  return postJson(port, CHANGES_PATH, { changes } satisfies PostChangesRequest, fetchImpl);
}

/** `POST http://127.0.0.1:<port>/comments`. */
export async function postComments(
  port: number,
  comments: ScreenCommentInput[],
  fetchImpl: typeof fetch = fetch,
): Promise<SendResult> {
  return postJson(port, COMMENTS_PATH, { comments } satisfies PostCommentsRequest, fetchImpl);
}

/** `POST http://127.0.0.1:<port>/content-changes`. */
export async function postContentChanges(
  port: number,
  changes: ContentChangeInput[],
  fetchImpl: typeof fetch = fetch,
): Promise<SendResult> {
  return postJson(port, CONTENT_CHANGES_PATH, { changes } satisfies PostContentChangesRequest, fetchImpl);
}

/**
 * CSS 변경과 텍스트·요소 삭제 변경을 함께 전송한다(E-6).
 * - `contentChanges`가 비어 있으면 `/content-changes`를 호출하지 않고 `postChanges` 결과를 그대로 반환한다.
 * - `changes`가 비어 있고 `contentChanges`만 있으면 `/changes`를 호출하지 않고 `{ ok: true, accepted: 0, content }`를 반환한다.
 * - 둘 다 있으면 병렬 전송해 한쪽이 실패해도 다른 쪽 결과를 함께 돌려준다.
 */
export async function sendAllChanges(
  port: number,
  changes: StyleChangeInput[],
  contentChanges?: ContentChangeInput[],
  fetchImpl: typeof fetch = fetch,
): Promise<SendChangesResult> {
  if (!contentChanges || contentChanges.length === 0) {
    return postChanges(port, changes, fetchImpl);
  }
  if (changes.length === 0) {
    const content = await postContentChanges(port, contentChanges, fetchImpl);
    return { ok: true, accepted: 0, content };
  }
  const [styleRes, content] = await Promise.all([
    postChanges(port, changes, fetchImpl),
    postContentChanges(port, contentChanges, fetchImpl),
  ]);
  return { ...styleRes, content };
}

export type PostScreenshotsResult = { ok: true; received: number } | { ok: false; error: string };

/**
 * 1회 POST 본문이 서버 `MAX_BODY_BYTES`(1 MiB)를 넘지 않도록 스크린샷 배열을 청크로 분할한다(FR-3).
 * 단일 항목이 `maxBase64Bytes` 이상이면 단독 1건 청크로 분리한다.
 */
export function chunkScreenshots(
  screenshots: readonly ElementScreenshotInput[],
  maxBase64Bytes = SCREENSHOT_CHUNK_BASE64_LIMIT,
  maxPerChunk = MAX_SCREENSHOTS_PER_CHUNK,
): ElementScreenshotInput[][] {
  const chunks: ElementScreenshotInput[][] = [];
  let current: ElementScreenshotInput[] = [];
  let currentBytes = 0;

  for (const item of screenshots) {
    const itemLen = item.dataBase64.length;
    if (
      current.length > 0 &&
      (current.length >= maxPerChunk || currentBytes + itemLen > maxBase64Bytes)
    ) {
      chunks.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(item);
    currentBytes += itemLen;
    if (currentBytes >= maxBase64Bytes || current.length >= maxPerChunk) {
      chunks.push(current);
      current = [];
      currentBytes = 0;
    }
  }

  if (current.length > 0) chunks.push(current);
  return chunks;
}

/**
 * `POST http://127.0.0.1:<port>/screenshots` 청크 순차 전송(FR-3).
 * 실패 시 예외를 던지지 않고 `{ ok: false, error }`를 반환한다.
 */
export async function postScreenshots(
  port: number,
  screenshots: readonly ElementScreenshotInput[],
  fetchImpl: typeof fetch = fetch,
): Promise<PostScreenshotsResult> {
  if (screenshots.length === 0) return { ok: true, received: 0 };
  if (!isValidPort(port)) return { ok: false, error: `잘못된 포트: ${String(port)}` };

  const endpoint = `http://127.0.0.1:${port}${SCREENSHOTS_PATH}`;
  const chunks = chunkScreenshots(screenshots);
  let totalReceived = 0;

  for (const chunk of chunks) {
    let res: Response;
    try {
      res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ screenshots: chunk } satisfies PostScreenshotsRequest),
        signal: AbortSignal.timeout(RELAY_TIMEOUT_MS),
      });
    } catch (error) {
      return { ok: false, error: `서버에 연결할 수 없습니다(${endpoint}): ${errorMessage(error)}` };
    }

    if (!res.ok) {
      const detail = await readServerError(res);
      return { ok: false, error: `서버 오류 HTTP ${res.status}${detail ? `: ${detail}` : ''}` };
    }

    let body: unknown;
    try {
      body = await res.json();
    } catch {
      return { ok: false, error: '서버 응답을 해석할 수 없습니다' };
    }
    if (!body || typeof body !== 'object' || !('received' in body) || typeof body.received !== 'number') {
      return { ok: false, error: '서버 응답 형식이 올바르지 않습니다' };
    }
    totalReceived += body.received;
  }

  return { ok: true, received: totalReceived };
}

function isChangeStatus(value: unknown): value is ChangeStatus {
  return value === 'pending' || value === 'in_progress' || value === 'applied';
}

function isCommentStatus(value: unknown): value is CommentStatus {
  return value === 'open' || value === 'in_progress' || value === 'resolved';
}

function isStatusEntry<S extends string>(
  value: unknown,
  check: (status: unknown) => status is S,
): value is { id: string; status: S } {
  if (!value || typeof value !== 'object') return false;
  const item = value as { id?: unknown; status?: unknown };
  return typeof item.id === 'string' && check(item.status);
}

function isStatusResponse(value: unknown): value is StatusResponse {
  if (!value || typeof value !== 'object') return false;
  const body = value as { changes?: unknown; contentChanges?: unknown; comments?: unknown };
  return (
    Array.isArray(body.changes) &&
    body.changes.every((item) => isStatusEntry(item, isChangeStatus)) &&
    Array.isArray(body.contentChanges) &&
    body.contentChanges.every((item) => isStatusEntry(item, isChangeStatus)) &&
    Array.isArray(body.comments) &&
    body.comments.every((item) => isStatusEntry(item, isCommentStatus))
  );
}

/** `GET http://127.0.0.1:<port>/status`. 예외를 던지지 않고 실패를 `{ ok: false, error }`로 반환한다(FR-9). */
export async function getStatus(port: number, fetchImpl: typeof fetch = fetch): Promise<StatusResult> {
  if (!isValidPort(port)) return { ok: false, error: `잘못된 포트: ${String(port)}` };

  const endpoint = `http://127.0.0.1:${port}${STATUS_PATH}`;
  let res: Response;
  try {
    res = await fetchImpl(endpoint, {
      method: 'GET',
      signal: AbortSignal.timeout(RELAY_TIMEOUT_MS),
    });
  } catch (error) {
    return { ok: false, error: `서버에 연결할 수 없습니다(${endpoint}): ${errorMessage(error)}` };
  }

  if (!res.ok) {
    const detail = await readServerError(res);
    return { ok: false, error: `서버 오류 HTTP ${res.status}${detail ? `: ${detail}` : ''}` };
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { ok: false, error: '서버 응답을 해석할 수 없습니다' };
  }
  if (!isStatusResponse(body)) {
    return { ok: false, error: '서버 응답 형식이 올바르지 않습니다' };
  }
  return { ok: true, status: body };
}
