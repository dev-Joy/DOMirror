import type {
  CaptureTarget,
  ContentToWorkerCommentsMessage,
  ContentToWorkerMessage,
  ElementScreenshotInput,
} from '@domirror/shared';
import { describe, expect, it, vi } from 'vitest';
import { handleSendCommentsMessage, handleSendMessage, handleStatusMessage } from '../src/worker-handler.js';

const sampleTarget: CaptureTarget = {
  targetType: 'change',
  targetId: 'chg-1',
  rect: { x: 10, y: 20, width: 100, height: 40, viewportWidth: 1280, viewportHeight: 720 },
  url: 'http://localhost:5173/',
};

const sampleShot: ElementScreenshotInput = {
  targetType: 'change',
  targetId: 'chg-1',
  mimeType: 'image/webp',
  dataBase64: 'AAAA',
  width: 100,
  height: 40,
  byteLength: 3,
  url: 'http://localhost:5173/',
  capturedAt: '2026-12-01T09:00:00.000Z',
};

const sendMsg: ContentToWorkerMessage = {
  type: 'domirror:send',
  port: 47321,
  changes: [],
  captureTargets: [sampleTarget],
};

const commentsMsg: ContentToWorkerCommentsMessage = {
  type: 'domirror:send-comments',
  port: 47321,
  comments: [],
  captureTargets: [{ ...sampleTarget, targetType: 'comment', targetId: 'cmt-1' }],
};

describe('worker-handler (INT-023 AC-3)', () => {
  it('domirror:send: 캡처 예외 발생 시에도 기존 전송 성공 결과를 그대로 반환한다', async () => {
    const captureElementScreenshots = vi.fn().mockRejectedValue(new Error('rate limit'));
    const postScreenshots = vi.fn();

    const result = await handleSendMessage(sendMsg, 1, {
      sendAllChanges: vi.fn().mockResolvedValue({ ok: true, accepted: 2 }),
      captureElementScreenshots,
      postScreenshots,
    });

    expect(result).toEqual({ ok: true, accepted: 2 });
    expect(captureElementScreenshots).toHaveBeenCalledTimes(1);
    expect(postScreenshots).not.toHaveBeenCalled();
  });

  it('domirror:send: POST /screenshots 실패(네트워크·413·500) 시에도 기존 전송 성공 결과를 반환한다', async () => {
    const postScreenshots = vi.fn().mockResolvedValue({ ok: false, error: '서버 오류 HTTP 413' });

    const result = await handleSendMessage(sendMsg, 1, {
      sendAllChanges: vi.fn().mockResolvedValue({ ok: true, accepted: 1 }),
      captureElementScreenshots: vi.fn().mockResolvedValue([sampleShot]),
      postScreenshots,
    });

    expect(result).toEqual({ ok: true, accepted: 1 });
    expect(postScreenshots).toHaveBeenCalledWith(47321, [sampleShot]);
  });

  it('domirror:send-comments: 캡처·업로드 예외가 발생해도 코멘트 전송 성공 결과를 반환한다', async () => {
    const result = await handleSendCommentsMessage(commentsMsg, 1, {
      postComments: vi.fn().mockResolvedValue({ ok: true, accepted: 1 }),
      captureElementScreenshots: vi.fn().mockResolvedValue([sampleShot]),
      postScreenshots: vi.fn().mockRejectedValue(new Error('network down')),
    });

    expect(result).toEqual({ ok: true, accepted: 1 });
  });

  it('windowId가 없거나 captureTargets가 비어 있으면 캡처를 건너뛴다', async () => {
    const captureElementScreenshots = vi.fn();

    await handleSendMessage(sendMsg, undefined, {
      sendAllChanges: vi.fn().mockResolvedValue({ ok: true, accepted: 1 }),
      captureElementScreenshots,
    });
    await handleSendCommentsMessage({ type: 'domirror:send-comments', port: 47321, comments: [] }, 1, {
      postComments: vi.fn().mockResolvedValue({ ok: true, accepted: 1 }),
      captureElementScreenshots,
    });

    expect(captureElementScreenshots).not.toHaveBeenCalled();
  });

  it('domirror:status: getStatus 결과를 그대로 반환한다 (INT-026)', async () => {
    const statusResult = {
      ok: true as const,
      status: { changes: [{ id: 'chg-1', status: 'in_progress' as const }], contentChanges: [], comments: [] },
    };
    const getStatus = vi.fn().mockResolvedValue(statusResult);

    const result = await handleStatusMessage({ type: 'domirror:status', port: 47321 }, { getStatus });
    expect(result).toEqual(statusResult);
    expect(getStatus).toHaveBeenCalledWith(47321);
  });
});
