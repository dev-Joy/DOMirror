import {
  CHANGES_PATH,
  COMMENTS_PATH,
  CONTENT_CHANGES_PATH,
  type ContentChangeInput,
  type ScreenCommentInput,
  type StyleChangeInput,
} from '@domirror/shared';
import { describe, expect, it, vi } from 'vitest';
import { isValidPort, postChanges, postComments, postContentChanges, sendAllChanges } from '../src/relay.js';

const change: StyleChangeInput = {
  id: 'chg-1',
  source: { file: 'src/App.tsx', line: 12, column: 5, inherited: false },
  selectorHint: 'div.card',
  property: 'padding',
  before: { authored: '8px', computed: '8px' },
  after: '16px',
  pageUrl: 'http://localhost:5173/',
  createdAt: '2026-11-16T00:00:00.000Z',
};

const comment: ScreenCommentInput = {
  id: 'cmt-1',
  source: { file: 'src/App.tsx', line: 12, column: 5, inherited: false },
  selectorHint: 'div.card',
  pageUrl: 'http://localhost:5173/',
  body: '패딩이 너무 넓어 보입니다',
  createdAt: '2026-11-16T00:00:00.000Z',
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('postChanges', () => {
  it('성공 시 accepted 수를 돌려주고 127.0.0.1:<port>/changes로 JSON POST한다', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, { accepted: 1, ids: ['chg-1'] }));

    await expect(postChanges(47321, [change], fetchImpl)).resolves.toEqual({ ok: true, accepted: 1 });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(`http://127.0.0.1:47321${CHANGES_PATH}`);
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(init?.body as string)).toEqual({ changes: [change] });
  });

  it('비 2xx는 상태 코드와 서버 오류 문구를 담아 실패로 돌려준다', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(403, { error: 'Origin not allowed' }));

    const result = await postChanges(47321, [change], fetchImpl);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('403');
      expect(result.error).toContain('Origin not allowed');
    }
  });

  it('비 2xx 본문이 JSON이 아니어도 상태 코드로 실패를 돌려준다', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response('oops', { status: 500 }));

    const result = await postChanges(47321, [change], fetchImpl);

    expect(result).toEqual({ ok: false, error: '서버 오류 HTTP 500' });
  });

  it('네트워크 오류(서버 꺼짐)는 예외 대신 실패로 돌려준다', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'));

    const result = await postChanges(47321, [change], fetchImpl);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('127.0.0.1:47321');
      expect(result.error).toContain('Failed to fetch');
    }
  });

  it('2xx라도 응답 형식이 맞지 않으면 실패로 돌려준다', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, { ids: [] }));

    await expect(postChanges(47321, [change], fetchImpl)).resolves.toEqual({
      ok: false,
      error: '서버 응답 형식이 올바르지 않습니다',
    });
  });

  it('잘못된 포트는 요청하지 않고 실패로 돌려준다', async () => {
    const fetchImpl = vi.fn<typeof fetch>();

    for (const port of [0, -1, 65536, 1.5, Number.NaN]) {
      const result = await postChanges(port, [change], fetchImpl);
      expect(result.ok).toBe(false);
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('postComments', () => {
  it('성공 시 accepted 수를 돌려주고 127.0.0.1:<port>/comments로 JSON POST한다', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, { accepted: 1, ids: ['cmt-1'] }));

    await expect(postComments(47321, [comment], fetchImpl)).resolves.toEqual({ ok: true, accepted: 1 });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(`http://127.0.0.1:47321${COMMENTS_PATH}`);
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(init?.body as string)).toEqual({ comments: [comment] });
  });

  it('비 2xx는 상태 코드와 서버 오류 문구를 담아 실패로 돌려준다', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(403, { error: 'Origin not allowed' }));

    const result = await postComments(47321, [comment], fetchImpl);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('403');
      expect(result.error).toContain('Origin not allowed');
    }
  });

  it('비 2xx 본문이 JSON이 아니어도 상태 코드로 실패를 돌려준다', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response('oops', { status: 500 }));

    const result = await postComments(47321, [comment], fetchImpl);

    expect(result).toEqual({ ok: false, error: '서버 오류 HTTP 500' });
  });

  it('네트워크 오류(서버 꺼짐)는 예외 대신 실패로 돌려준다', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'));

    const result = await postComments(47321, [comment], fetchImpl);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('127.0.0.1:47321');
      expect(result.error).toContain('Failed to fetch');
    }
  });

  it('2xx라도 응답 형식이 맞지 않으면 실패로 돌려준다', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, { ids: [] }));

    await expect(postComments(47321, [comment], fetchImpl)).resolves.toEqual({
      ok: false,
      error: '서버 응답 형식이 올바르지 않습니다',
    });
  });

  it('잘못된 포트는 요청하지 않고 실패로 돌려준다', async () => {
    const fetchImpl = vi.fn<typeof fetch>();

    for (const port of [0, -1, 65536, 1.5, Number.NaN]) {
      const result = await postComments(port, [comment], fetchImpl);
      expect(result.ok).toBe(false);
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('isValidPort', () => {
  it('1~65535 정수만 허용한다', () => {
    expect([1, 47321, 65535].every(isValidPort)).toBe(true);
    expect([0, 65536, 1.5, '47321', null, undefined].some(isValidPort)).toBe(false);
  });
});

const contentChange: ContentChangeInput = {
  id: 'cnt-1',
  kind: 'text',
  source: { file: 'src/App.tsx', line: 12, column: 5, inherited: false },
  selectorHint: 'h1.title',
  before: '기존 제목',
  after: '새 제목',
  diff: [
    { op: 'delete', text: '기존' },
    { op: 'insert', text: '새' },
    { op: 'equal', text: ' 제목' },
  ],
  pageUrl: 'http://localhost:5173/',
  createdAt: '2026-11-30T00:00:00.000Z',
};

describe('postContentChanges (INT-019 AC-7)', () => {
  it('성공 시 accepted 수를 돌려주고 127.0.0.1:<port>/content-changes로 JSON POST한다', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, { accepted: 1, ids: ['cnt-1'] }));

    await expect(postContentChanges(47321, [contentChange], fetchImpl)).resolves.toEqual({ ok: true, accepted: 1 });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(`http://127.0.0.1:47321${CONTENT_CHANGES_PATH}`);
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(init?.body as string)).toEqual({ changes: [contentChange] });
  });
});

describe('sendAllChanges (INT-019 AC-7·E-6)', () => {
  it('contentChanges가 없거나 비어 있으면 /content-changes를 호출하지 않고 기존 postChanges 결과를 그대로 돌려준다', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => jsonResponse(200, { accepted: 1, ids: ['chg-1'] }));

    await expect(sendAllChanges(47321, [change], undefined, fetchImpl)).resolves.toEqual({ ok: true, accepted: 1 });
    await expect(sendAllChanges(47321, [change], [], fetchImpl)).resolves.toEqual({ ok: true, accepted: 1 });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    for (const [url] of fetchImpl.mock.calls) {
      expect(url).toBe(`http://127.0.0.1:47321${CHANGES_PATH}`);
    }
  });

  it('CSS 변경 없이 contentChanges만 있으면 /changes를 호출하지 않는다', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, { accepted: 1, ids: ['cnt-1'] }));

    const result = await sendAllChanges(47321, [], [contentChange], fetchImpl);

    expect(result).toEqual({ ok: true, accepted: 0, content: { ok: true, accepted: 1 } });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]![0]).toBe(`http://127.0.0.1:47321${CONTENT_CHANGES_PATH}`);
  });

  it('둘 다 있으면 두 엔드포인트로 전송해 결과를 함께 돌려준다', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith(CHANGES_PATH)) return jsonResponse(200, { accepted: 1, ids: ['chg-1'] });
      if (url.endsWith(CONTENT_CHANGES_PATH)) return jsonResponse(200, { accepted: 1, ids: ['cnt-1'] });
      return new Response('not found', { status: 404 });
    });

    const result = await sendAllChanges(47321, [change], [contentChange], fetchImpl);

    expect(result).toEqual({ ok: true, accepted: 1, content: { ok: true, accepted: 1 } });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('구버전 서버(404) 등 부분 실패 시 CSS 성공과 콘텐츠 실패를 함께 돌려준다', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith(CHANGES_PATH)) return jsonResponse(200, { accepted: 1, ids: ['chg-1'] });
      return new Response('Not Found', { status: 404 });
    });

    const result = await sendAllChanges(47321, [change], [contentChange], fetchImpl);

    expect(result).toEqual({
      ok: true,
      accepted: 1,
      content: { ok: false, error: '서버 오류 HTTP 404' },
    });
  });
});
