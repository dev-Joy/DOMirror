import type {
  ContentToWorkerCommentsMessage,
  ContentToWorkerMessage,
  ContentToWorkerStatusMessage,
} from '@domirror/shared';

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isCaptureRect(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    isFiniteNumber(r.x) &&
    isFiniteNumber(r.y) &&
    isFiniteNumber(r.width) &&
    isFiniteNumber(r.height) &&
    isFiniteNumber(r.viewportWidth) &&
    isFiniteNumber(r.viewportHeight)
  );
}

function isCaptureTarget(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const t = value as Record<string, unknown>;
  return (
    (t.targetType === 'change' || t.targetType === 'comment' || t.targetType === 'content_change') &&
    typeof t.targetId === 'string' &&
    t.targetId.length > 0 &&
    typeof t.url === 'string' &&
    isCaptureRect(t.rect)
  );
}

function isOptionalCaptureTargets(value: unknown): boolean {
  return value === undefined || (Array.isArray(value) && value.every(isCaptureTarget));
}

/** content → service worker 스타일·텍스트·삭제 변경 전송 메시지 판별(E-12). */
export function isSendMessage(message: unknown): message is ContentToWorkerMessage {
  if (typeof message !== 'object' || message === null) return false;
  const m = message as {
    type?: unknown;
    port?: unknown;
    changes?: unknown;
    contentChanges?: unknown;
    captureTargets?: unknown;
  };
  return (
    m.type === 'domirror:send' &&
    typeof m.port === 'number' &&
    Array.isArray(m.changes) &&
    (m.contentChanges === undefined || Array.isArray(m.contentChanges)) &&
    isOptionalCaptureTargets(m.captureTargets)
  );
}

/** content → service worker 화면 코멘트 전송 메시지 판별. */
export function isSendCommentsMessage(message: unknown): message is ContentToWorkerCommentsMessage {
  if (typeof message !== 'object' || message === null) return false;
  const m = message as { type?: unknown; port?: unknown; comments?: unknown; captureTargets?: unknown };
  return (
    m.type === 'domirror:send-comments' &&
    typeof m.port === 'number' &&
    Array.isArray(m.comments) &&
    isOptionalCaptureTargets(m.captureTargets)
  );
}

/** content → service worker 서버 상태 조회 메시지 판별(FR-9). */
export function isStatusMessage(message: unknown): message is ContentToWorkerStatusMessage {
  if (typeof message !== 'object' || message === null) return false;
  const m = message as { type?: unknown; port?: unknown };
  return m.type === 'domirror:status' && typeof m.port === 'number';
}
