import type {
  CaptureTarget,
  ContentToWorkerCommentsMessage,
  ContentToWorkerMessage,
  ContentToWorkerStatusMessage,
  SendChangesResult,
  SendResult,
  StatusResult,
} from '@domirror/shared';
import { getStatus, postComments, postScreenshots, sendAllChanges } from './relay.js';
import { captureElementScreenshots } from './screenshot.js';

export interface WorkerHandlerDeps {
  sendAllChanges?: typeof sendAllChanges;
  postComments?: typeof postComments;
  captureElementScreenshots?: typeof captureElementScreenshots;
  postScreenshots?: typeof postScreenshots;
  getStatus?: typeof getStatus;
}

async function captureAndRelayScreenshots(
  port: number,
  windowId: number | undefined,
  captureTargets: readonly CaptureTarget[] | undefined,
  deps: WorkerHandlerDeps,
): Promise<void> {
  if (!captureTargets || captureTargets.length === 0 || windowId === undefined) return;
  try {
    const capture = deps.captureElementScreenshots ?? captureElementScreenshots;
    const upload = deps.postScreenshots ?? postScreenshots;
    const screenshots = await capture(windowId, captureTargets);
    if (screenshots.length === 0) return;
    await upload(port, screenshots);
  } catch {
    // 캡처·업로드 실패는 완전히 격리해 기존 변경/코멘트 전송 결과에 영향을 주지 않는다(FR-3·AC-3).
  }
}

/** `domirror:send` 처리: 기존 변경 전송과 스크린샷 캡처·업로드를 병렬 실행하고 기존 전송 결과만 반환한다. */
export async function handleSendMessage(
  message: ContentToWorkerMessage,
  windowId: number | undefined,
  deps: WorkerHandlerDeps = {},
): Promise<SendChangesResult> {
  const send = deps.sendAllChanges ?? sendAllChanges;
  const [result] = await Promise.all([
    send(message.port, message.changes, message.contentChanges),
    captureAndRelayScreenshots(message.port, windowId, message.captureTargets, deps),
  ]);
  return result;
}

/** `domirror:send-comments` 처리: 코멘트 전송과 스크린샷 캡처·업로드를 병렬 실행하고 코멘트 전송 결과만 반환한다. */
export async function handleSendCommentsMessage(
  message: ContentToWorkerCommentsMessage,
  windowId: number | undefined,
  deps: WorkerHandlerDeps = {},
): Promise<SendResult> {
  const send = deps.postComments ?? postComments;
  const [result] = await Promise.all([
    send(message.port, message.comments),
    captureAndRelayScreenshots(message.port, windowId, message.captureTargets, deps),
  ]);
  return result;
}

/** `domirror:status` 처리: 서버 `GET /status` 조회 결과를 반환한다(FR-9). */
export async function handleStatusMessage(
  message: ContentToWorkerStatusMessage,
  deps: WorkerHandlerDeps = {},
): Promise<StatusResult> {
  const fetchStatus = deps.getStatus ?? getStatus;
  return fetchStatus(message.port);
}
