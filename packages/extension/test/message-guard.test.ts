import type { ContentToWorkerCommentsMessage, ContentToWorkerMessage, ScreenCommentInput } from '@domirror/shared';
import { describe, expect, it } from 'vitest';
import { isSendCommentsMessage, isSendMessage, isStatusMessage } from '../src/message-guard.js';

const comment: ScreenCommentInput = {
  id: 'cmt-1',
  source: { file: 'src/App.tsx', line: 12, column: 5, inherited: false },
  selectorHint: 'div.card',
  pageUrl: 'http://localhost:5173/',
  body: '패딩이 너무 넓어 보입니다',
  createdAt: '2026-11-16T00:00:00.000Z',
};

const commentsMessage: ContentToWorkerCommentsMessage = {
  type: 'domirror:send-comments',
  port: 47321,
  comments: [comment],
};

describe('isSendCommentsMessage', () => {
  it('정상 코멘트 전송 메시지를 통과시킨다', () => {
    expect(isSendCommentsMessage(commentsMessage)).toBe(true);
  });

  it('port가 숫자가 아니면 거부한다', () => {
    expect(isSendCommentsMessage({ ...commentsMessage, port: '47321' })).toBe(false);
  });

  it('comments가 배열이 아니면 거부한다', () => {
    expect(isSendCommentsMessage({ ...commentsMessage, comments: { 0: comment } })).toBe(false);
  });

  it('null·문자열은 거부한다', () => {
    expect(isSendCommentsMessage(null)).toBe(false);
    expect(isSendCommentsMessage('domirror:send-comments')).toBe(false);
  });

  it('domirror:send 메시지는 거부한다(상호배타)', () => {
    const sendMessage: ContentToWorkerMessage = { type: 'domirror:send', port: 47321, changes: [] };
    expect(isSendCommentsMessage(sendMessage)).toBe(false);
  });
});

describe('isSendMessage', () => {
  it('domirror:send-comments 메시지는 거부한다(상호배타)', () => {
    expect(isSendMessage(commentsMessage)).toBe(false);
  });

  it('contentChanges가 생략되거나 배열이면 통과시킨다 (INT-019 AC-7·E-12)', () => {
    expect(isSendMessage({ type: 'domirror:send', port: 47321, changes: [] })).toBe(true);
    expect(isSendMessage({ type: 'domirror:send', port: 47321, changes: [], contentChanges: [] })).toBe(true);
  });

  it('contentChanges가 배열이 아니면 거부한다 (INT-019 E-12)', () => {
    expect(isSendMessage({ type: 'domirror:send', port: 47321, changes: [], contentChanges: null })).toBe(false);
    expect(isSendMessage({ type: 'domirror:send', port: 47321, changes: [], contentChanges: {} })).toBe(false);
    expect(isSendMessage({ type: 'domirror:send', port: 47321, changes: [], contentChanges: 'bad' })).toBe(false);
  });

  it('captureTargets가 유효한 배열이면 통과하고 형식이 잘못되면 거부한다 (INT-023 AC-3)', () => {
    const validTarget = {
      targetType: 'change',
      targetId: 'chg-1',
      rect: { x: 10, y: 20, width: 100, height: 40, viewportWidth: 1280, viewportHeight: 720 },
      url: 'http://localhost:5173/',
    };
    expect(isSendMessage({ type: 'domirror:send', port: 47321, changes: [], captureTargets: [validTarget] })).toBe(true);
    expect(
      isSendCommentsMessage({ ...commentsMessage, captureTargets: [{ ...validTarget, targetType: 'comment', targetId: 'cmt-1' }] }),
    ).toBe(true);

    expect(isSendMessage({ type: 'domirror:send', port: 47321, changes: [], captureTargets: 'bad' })).toBe(false);
    expect(
      isSendMessage({
        type: 'domirror:send',
        port: 47321,
        changes: [],
        captureTargets: [{ ...validTarget, targetType: 'unknown' }],
      }),
    ).toBe(false);
    expect(
      isSendCommentsMessage({
        ...commentsMessage,
        captureTargets: [{ ...validTarget, rect: { x: 0, y: 0 } }],
      }),
    ).toBe(false);
  });
});

describe('isStatusMessage (INT-026 AC-8)', () => {
  it('정상 상태 조회 메시지를 통과시키고 잘못된 형식·타 메시지는 거부한다', () => {
    expect(isStatusMessage({ type: 'domirror:status', port: 47321 })).toBe(true);
    expect(isStatusMessage({ type: 'domirror:status', port: '47321' })).toBe(false);
    expect(isStatusMessage(null)).toBe(false);
    expect(isStatusMessage(commentsMessage)).toBe(false);
    expect(isStatusMessage({ type: 'domirror:send', port: 47321, changes: [] })).toBe(false);
  });
});
