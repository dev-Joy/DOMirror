import type { ContentToWorkerCommentsMessage, ContentToWorkerMessage } from '@domirror/shared';

/** content → service worker 스타일·텍스트·삭제 변경 전송 메시지 판별(E-12). */
export function isSendMessage(message: unknown): message is ContentToWorkerMessage {
  if (typeof message !== 'object' || message === null) return false;
  const m = message as { type?: unknown; port?: unknown; changes?: unknown; contentChanges?: unknown };
  return (
    m.type === 'domirror:send' &&
    typeof m.port === 'number' &&
    Array.isArray(m.changes) &&
    (m.contentChanges === undefined || Array.isArray(m.contentChanges))
  );
}

/** content → service worker 화면 코멘트 전송 메시지 판별. */
export function isSendCommentsMessage(message: unknown): message is ContentToWorkerCommentsMessage {
  return (
    typeof message === 'object' &&
    message !== null &&
    (message as { type?: unknown }).type === 'domirror:send-comments' &&
    typeof (message as { port?: unknown }).port === 'number' &&
    Array.isArray((message as { comments?: unknown }).comments)
  );
}
