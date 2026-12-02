import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  CHANGES_PATH,
  COMMENTS_PATH,
  CONTENT_CHANGES_PATH,
  HEALTH_PATH,
  MCP_PATH,
  SCREENSHOTS_PATH,
  STATUS_PATH,
  type ContentChangeInput,
  type ElementScreenshotInput,
  type ScreenCommentInput,
  type StyleChangeInput,
} from '@domirror/shared';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CommentStore } from '../src/comment-store.js';
import { HandoffHub } from '../src/handoff.js';
import { createHttpServer, MAX_BODY_BYTES } from '../src/http.js';
import { ChangeStore } from '../src/store.js';

interface RawResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

let server: Server;
let port: number;
let commentStore: CommentStore;
let handoff: HandoffHub;

function raw(opts: { method: string; path: string; headers?: Record<string, string>; body?: string }): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method: opts.method, path: opts.path, headers: opts.headers }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => (body += chunk));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    // 413 응답 후 서버가 연결을 닫으면 쓰기 쪽 오류가 날 수 있으나 응답은 이미 받았다.
    req.on('error', reject);
    req.end(opts.body);
  });
}

function postChanges(body: string, headers: Record<string, string> = {}): Promise<RawResponse> {
  return raw({ method: 'POST', path: CHANGES_PATH, headers: { 'Content-Type': 'application/json', ...headers }, body });
}

function postComments(body: string, headers: Record<string, string> = {}): Promise<RawResponse> {
  return raw({ method: 'POST', path: COMMENTS_PATH, headers: { 'Content-Type': 'application/json', ...headers }, body });
}

function postContentChanges(body: string, headers: Record<string, string> = {}): Promise<RawResponse> {
  return raw({ method: 'POST', path: CONTENT_CHANGES_PATH, headers: { 'Content-Type': 'application/json', ...headers }, body });
}

function postScreenshots(body: string, headers: Record<string, string> = {}): Promise<RawResponse> {
  return raw({ method: 'POST', path: SCREENSHOTS_PATH, headers: { 'Content-Type': 'application/json', ...headers }, body });
}

/** 확장 프로그램 Origin(`origin.ts` 규칙상 허용되는 값). */
const EXTENSION_ORIGIN = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';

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
  body: '패딩이 너무 좁아 보여요',
  createdAt: '2026-11-16T00:00:00.000Z',
};

beforeAll(async () => {
  commentStore = new CommentStore();
  handoff = new HandoffHub();
  server = createHttpServer({ store: new ChangeStore(), commentStore, handoff });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('domirror server (HTTP + MCP)', () => {
  it('127.0.0.1에만 바인딩한다 (AC-10)', () => {
    expect((server.address() as AddressInfo).address).toBe('127.0.0.1');
  });

  it('GET /health → 200', async () => {
    const res = await raw({ method: 'GET', path: HEALTH_PATH });
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toMatchObject({ name: 'domirror', pending: 0 });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  // 클라이언트 기본값은 2025 세대 initialize(legacy), 'auto'는 server/discover로 2026 세대(modern)를 협상한다.
  it.each(['legacy', 'auto'] as const)('POST /changes → MCP list_pending_changes → mark_changes_applied → 재조회 0건 (AC-7 서버 측, %s)', async (mode) => {
    const posted = await postChanges(JSON.stringify({ changes: [change] }), {
      Origin: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop',
    });
    expect(posted.status).toBe(200);
    expect(JSON.parse(posted.body)).toEqual({ accepted: 1, ids: ['chg-1'] });

    const client = new Client({ name: 'domirror-test', version: '0.0.0' }, { versionNegotiation: { mode } });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}${MCP_PATH}`)));
    try {
      const tools = await client.listTools();
      expect(tools.tools.map((t) => t.name).sort()).toEqual([
        'get_screenshot',
        'list_comments',
        'list_pending_changes',
        'list_pending_content_changes',
        'mark_changes_applied',
        'mark_comments_resolved',
        'mark_content_changes_applied',
        'set_status',
        'wait_for_handoff',
      ]);

      const listed = await client.callTool({ name: 'list_pending_changes', arguments: {} });
      expect(listed.isError).not.toBe(true);
      const pending = (listed.structuredContent as { changes: unknown[] }).changes;
      expect(pending).toEqual([{ ...change, status: 'pending' }]);
      expect(pending[0]).toMatchObject({
        source: { file: 'src/App.tsx', line: 12, column: 5 },
        property: 'padding',
        before: { authored: '8px', computed: '8px' },
        after: '16px',
      });
      const text = listed.content.find((c) => c.type === 'text');
      expect(text && JSON.parse(text.text)).toEqual(listed.structuredContent);

      const marked = await client.callTool({ name: 'mark_changes_applied', arguments: { ids: ['chg-1', 'nope'] } });
      expect(marked.structuredContent).toEqual({ applied: ['chg-1'], notFound: ['nope'] });

      const empty = await client.callTool({ name: 'mark_changes_applied', arguments: { ids: [] } });
      expect(empty.isError).toBe(true);

      const relisted = await client.callTool({ name: 'list_pending_changes', arguments: {} });
      expect(relisted.structuredContent).toEqual({ changes: [] });
    } finally {
      await client.close();
    }
  });

  it('허용되지 않은 Origin → 403 (AC-10)', async () => {
    const res = await postChanges(JSON.stringify({ changes: [change] }), { Origin: 'http://evil.example' });
    expect(res.status).toBe(403);
    expect((await raw({ method: 'GET', path: HEALTH_PATH, headers: { Origin: 'http://localhost:5173' } })).status).toBe(403);
    expect((await raw({ method: 'POST', path: MCP_PATH, headers: { Origin: 'http://evil.example' } })).status).toBe(403);
  });

  it('허용되지 않은 Host → 403 (DNS rebinding)', async () => {
    expect((await raw({ method: 'GET', path: HEALTH_PATH, headers: { Host: 'evil.example' } })).status).toBe(403);
    expect((await raw({ method: 'POST', path: MCP_PATH, headers: { Host: 'evil.example:80' } })).status).toBe(403);
  });

  it('잘못된 본문 → 400', async () => {
    expect((await postChanges('{not json')).status).toBe(400);
    expect((await postChanges(JSON.stringify({ changes: [{ ...change, source: null }] }))).status).toBe(400);
    expect((await postChanges(JSON.stringify({}))).status).toBe(400);
  });

  // 서버는 413을 먼저 응답하고 남은 본문을 버린다. 응답을 받으면 전송을 멈추고 요청을 끊는다.
  function postOversized(declareLength: boolean, path: string = CHANGES_PATH): Promise<number> {
    return new Promise((resolve, reject) => {
      let responded = false;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (declareLength) headers['Content-Length'] = String(MAX_BODY_BYTES + 1);
      const req = request({ host: '127.0.0.1', port, method: 'POST', path, headers }, (res) => {
        responded = true;
        res.resume();
        resolve(res.statusCode ?? 0);
        req.destroy();
      });
      req.on('error', (error) => {
        if (!responded) reject(error);
      });
      if (declareLength) {
        req.flushHeaders();
        return;
      }
      const chunk = 'x'.repeat(64 * 1024);
      const pump = (): void => {
        if (responded || req.destroyed) return;
        req.write(chunk, () => setImmediate(pump));
      };
      pump();
    });
  }

  it('1MB 초과 → 413 (Content-Length 선언)', async () => {
    expect(await postOversized(true)).toBe(413);
  });

  it('1MB 초과 → 413 (chunked 스트림)', async () => {
    expect(await postOversized(false)).toBe(413);
  });

  it('비 JSON Content-Type → 415', async () => {
    const res = await raw({ method: 'POST', path: CHANGES_PATH, headers: { 'Content-Type': 'text/plain' }, body: '{}' });
    expect(res.status).toBe(415);
  });

  it('기타 경로 → 404', async () => {
    expect((await raw({ method: 'GET', path: '/nope' })).status).toBe(404);
  });

  it('POST /comments → 200, 저장소에 필드·status 그대로 저장 (AC-1)', async () => {
    const res = await postComments(JSON.stringify({ comments: [comment] }), { Origin: EXTENSION_ORIGIN });
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ accepted: 1, ids: ['cmt-1'] });

    // 저장소 직접 조회로 저장 필드·status를 먼저 확인한다(MCP 경유 단언은 아래 AC-1 MCP 테스트에서 별도 확인).
    expect(commentStore.listOpen()).toEqual([{ ...comment, status: 'open' }]);

    // 빈 배열도 허용한다(accepted: 0).
    const empty = await postComments(JSON.stringify({ comments: [] }));
    expect(empty.status).toBe(200);
    expect(JSON.parse(empty.body)).toEqual({ accepted: 0, ids: [] });
  });

  it('POST /comments 검증: 403(Origin·Host)·400·415·413·GET 404 (AC-2)', async () => {
    const body = JSON.stringify({ comments: [comment] });
    expect((await postComments(body, { Origin: 'http://evil.example' })).status).toBe(403);
    expect(
      (await raw({ method: 'POST', path: COMMENTS_PATH, headers: { 'Content-Type': 'application/json', Host: 'evil.example:80' }, body }))
        .status,
    ).toBe(403);

    expect((await postComments('{not json')).status).toBe(400);
    expect((await postComments(JSON.stringify({}))).status).toBe(400);
    expect((await postComments(JSON.stringify({ comments: [{ ...comment, body: '' }] }))).status).toBe(400);
    expect((await postComments(JSON.stringify({ comments: [{ ...comment, body: 'x'.repeat(2001) }] }))).status).toBe(400);
    expect((await postComments(JSON.stringify({ comments: [{ ...comment, source: null }] }))).status).toBe(400);

    expect((await raw({ method: 'POST', path: COMMENTS_PATH, headers: { 'Content-Type': 'text/plain' }, body: '{}' })).status).toBe(415);

    expect(await postOversized(true, COMMENTS_PATH)).toBe(413);
    expect(await postOversized(false, COMMENTS_PATH)).toBe(413);

    // GET /comments는 열지 않는다.
    expect((await raw({ method: 'GET', path: COMMENTS_PATH })).status).toBe(404);
  });

  it('코멘트 POST 후에도 GET /health의 pending은 CSS 변경 수만 센다 (NFR-5)', async () => {
    expect((await postComments(JSON.stringify({ comments: [comment] }))).status).toBe(200);
    const health = await raw({ method: 'GET', path: HEALTH_PATH });
    expect(health.status).toBe(200);
    expect(JSON.parse(health.body)).toMatchObject({ pending: 0 });
  });

  it('POST /comments → MCP list_comments → mark_comments_resolved → 재조회 제외 (AC-1 · Q2=B)', async () => {
    const target: ScreenCommentInput = { ...comment, id: 'cmt-mcp' };
    expect((await postComments(JSON.stringify({ comments: [target] }), { Origin: EXTENSION_ORIGIN })).status).toBe(200);

    const client = new Client({ name: 'domirror-test', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}${MCP_PATH}`)));
    try {
      const listed = await client.callTool({ name: 'list_comments', arguments: {} });
      expect(listed.isError).not.toBe(true);
      const comments = (listed.structuredContent as { comments: unknown[] }).comments;
      // 같은 id의 코멘트가 status 'open'와 함께 필드 그대로 돌아온다.
      expect(comments).toContainEqual({ ...target, status: 'open' });
      const text = listed.content.find((c) => c.type === 'text');
      expect(text && JSON.parse(text.text)).toEqual(listed.structuredContent);

      const marked = await client.callTool({ name: 'mark_comments_resolved', arguments: { ids: ['cmt-mcp'] } });
      expect(marked.structuredContent).toEqual({ resolved: ['cmt-mcp'], notFound: [] });

      // 빈 배열은 스키마(min 1) 위반으로 도구 오류 응답.
      const empty = await client.callTool({ name: 'mark_comments_resolved', arguments: { ids: [] } });
      expect(empty.isError).toBe(true);

      const missing = await client.callTool({ name: 'mark_comments_resolved', arguments: { ids: ['nope'] } });
      expect(missing.structuredContent).toEqual({ resolved: [], notFound: ['nope'] });

      const relisted = await client.callTool({ name: 'list_comments', arguments: {} });
      const remaining = (relisted.structuredContent as { comments: { id: string }[] }).comments;
      expect(remaining.map((c) => c.id)).not.toContain('cmt-mcp');
    } finally {
      await client.close();
    }
  });

  it('component 선택 필드: 있는 코멘트는 그대로, 없는 기존 코멘트도 200 (INT-011 FR-9·NFR-2·AC-6)', async () => {
    const runtime = {
      name: 'Card',
      definition: { file: 'src/components/Card.tsx', line: 12, column: 5, precision: 'line-unverified' as const },
      callSite: { file: 'src/App.tsx', line: 20, column: 7, precision: 'line-unverified' as const },
      owners: ['Card', 'App'],
      via: 'fiber' as const,
    };
    const withComponent: ScreenCommentInput = { ...comment, id: 'cmt-runtime', component: runtime };
    const legacy: ScreenCommentInput = { ...comment, id: 'cmt-legacy' };

    const posted = await postComments(JSON.stringify({ comments: [withComponent, legacy] }), { Origin: EXTENSION_ORIGIN });
    expect(posted.status).toBe(200);

    const client = new Client({ name: 'domirror-test', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}${MCP_PATH}`)));
    try {
      const listed = await client.callTool({ name: 'list_comments', arguments: {} });
      const comments = (listed.structuredContent as { comments: { id: string; component?: unknown }[] }).comments;
      expect(comments.find((c) => c.id === 'cmt-runtime')?.component).toEqual(runtime);
      expect(comments.find((c) => c.id === 'cmt-legacy')).not.toHaveProperty('component');
    } finally {
      await client.close();
    }

    // 형식이 틀린 component는 스키마 위반으로 400이다.
    const broken = { ...comment, id: 'cmt-broken', component: { name: '', via: 'fiber' } };
    expect((await postComments(JSON.stringify({ comments: [broken] }), { Origin: EXTENSION_ORIGIN })).status).toBe(400);
  });

  it('instanceCount 선택 필드: 있는 변경은 list_pending_changes에 남고, 없는 기존 변경도 200 (INT-012 FR-8·NFR-2·AC-7)', async () => {
    const withCount: StyleChangeInput = { ...change, id: 'chg-ic', instanceCount: { count: 4, capped: false } };
    const legacy: StyleChangeInput = { ...change, id: 'chg-legacy', property: 'margin' };

    const posted = await postChanges(JSON.stringify({ changes: [withCount, legacy] }), { Origin: EXTENSION_ORIGIN });
    expect(posted.status).toBe(200);

    // 형식이 틀린 instanceCount는 스키마 위반으로 400이다.
    const broken = { ...change, id: 'chg-broken', instanceCount: { count: 0, capped: false } };
    expect((await postChanges(JSON.stringify({ changes: [broken] }), { Origin: EXTENSION_ORIGIN })).status).toBe(400);

    const client = new Client({ name: 'domirror-test', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}${MCP_PATH}`)));
    try {
      const listed = await client.callTool({ name: 'list_pending_changes', arguments: {} });
      expect(listed.isError).not.toBe(true);
      const pending = (listed.structuredContent as { changes: { id: string; instanceCount?: unknown }[] }).changes;
      expect(pending.find((c) => c.id === 'chg-ic')?.instanceCount).toEqual({ count: 4, capped: false });
      expect(pending.find((c) => c.id === 'chg-legacy')).not.toHaveProperty('instanceCount');
      expect(pending.some((c) => c.id === 'chg-broken')).toBe(false);

      const marked = await client.callTool({ name: 'mark_changes_applied', arguments: { ids: ['chg-ic', 'chg-legacy'] } });
      expect(marked.structuredContent).toEqual({ applied: ['chg-ic', 'chg-legacy'], notFound: [] });
    } finally {
      await client.close();
    }
  });

  it('source.precision 선택 필드: exact·line-unverified·미기재 모두 200, 그 외 값은 400 (INT-013 AC-4)', async () => {
    const exact: StyleChangeInput = {
      ...change,
      id: 'chg-exact',
      source: { file: 'src/MainMenuView.jsx', line: 42, column: 7, inherited: true, precision: 'exact' },
    };
    const unverified: StyleChangeInput = {
      ...change,
      id: 'chg-unverified',
      source: { file: 'src/Card.tsx', line: 10, column: 25, inherited: false, precision: 'line-unverified' },
    };
    const legacy: StyleChangeInput = { ...change, id: 'chg-precision-legacy', property: 'border' };

    const posted = await postChanges(JSON.stringify({ changes: [exact, unverified, legacy] }), { Origin: EXTENSION_ORIGIN });
    expect(posted.status).toBe(200);

    const broken = { ...change, id: 'chg-approx', source: { ...change.source, precision: 'approx' } };
    expect((await postChanges(JSON.stringify({ changes: [broken] }), { Origin: EXTENSION_ORIGIN })).status).toBe(400);

    const client = new Client({ name: 'domirror-test', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}${MCP_PATH}`)));
    try {
      const listed = await client.callTool({ name: 'list_pending_changes', arguments: {} });
      expect(listed.isError).not.toBe(true);
      const pending = (listed.structuredContent as { changes: { id: string; source: { precision?: unknown } }[] }).changes;
      expect(pending.find((c) => c.id === 'chg-exact')?.source.precision).toBe('exact');
      expect(pending.find((c) => c.id === 'chg-unverified')?.source.precision).toBe('line-unverified');
      expect(pending.find((c) => c.id === 'chg-precision-legacy')?.source).not.toHaveProperty('precision');
      expect(pending.some((c) => c.id === 'chg-approx')).toBe(false);

      await client.callTool({
        name: 'mark_changes_applied',
        arguments: { ids: ['chg-exact', 'chg-unverified', 'chg-precision-legacy'] },
      });
    } finally {
      await client.close();
    }
  });

  it('styleProps 선택 필드: 화이트리스트 3키 보존, 미포함 하위 호환, 비정상 400 및 비화이트리스트 키 strip (INT-016)', async () => {
    const withStyleProps: StyleChangeInput = {
      ...change,
      id: 'chg-sp-full',
      styleProps: { variant: 'primary', size: 'lg', className: 'btn-primary' },
    };
    const mixed = {
      ...change,
      id: 'chg-sp-mixed',
      property: 'color',
      styleProps: { variant: 'secondary', apiToken: 'secret-value', onClick: 'fn' },
    };
    const legacy: StyleChangeInput = { ...change, id: 'chg-sp-legacy', property: 'margin' };

    const posted = await postChanges(JSON.stringify({ changes: [withStyleProps, mixed, legacy] }), {
      Origin: EXTENSION_ORIGIN,
    });
    expect(posted.status).toBe(200);

    // 빈 객체, 비화이트리스트 키만 포함, 200자 초과 문자열은 400으로 거부한다.
    const invalidCases = [
      { ...change, id: 'chg-sp-empty', styleProps: {} },
      { ...change, id: 'chg-sp-nonwl', styleProps: { apiToken: 'secret', foo: 'bar' } },
      { ...change, id: 'chg-sp-toolong', styleProps: { className: 'x'.repeat(201) } },
    ];
    for (const invalid of invalidCases) {
      expect((await postChanges(JSON.stringify({ changes: [invalid] }), { Origin: EXTENSION_ORIGIN })).status).toBe(400);
    }

    const client = new Client({ name: 'domirror-test', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}${MCP_PATH}`)));
    try {
      const listed = await client.callTool({ name: 'list_pending_changes', arguments: {} });
      expect(listed.isError).not.toBe(true);
      const pending = (listed.structuredContent as { changes: { id: string; styleProps?: Record<string, unknown> }[] }).changes;
      expect(pending.find((c) => c.id === 'chg-sp-full')?.styleProps).toEqual({
        variant: 'primary',
        size: 'lg',
        className: 'btn-primary',
      });
      expect(pending.find((c) => c.id === 'chg-sp-mixed')?.styleProps).toEqual({ variant: 'secondary' });
      expect(pending.find((c) => c.id === 'chg-sp-legacy')).not.toHaveProperty('styleProps');

      await client.callTool({
        name: 'mark_changes_applied',
        arguments: { ids: ['chg-sp-full', 'chg-sp-mixed', 'chg-sp-legacy'] },
      });
    } finally {
      await client.close();
    }
  });

  it('token 선택 필드: 정상·빈 해석값·미포함 하위호환 200, 비정상 4종 400 (INT-018 AC-7)', async () => {
    const withToken: StyleChangeInput = {
      ...change,
      id: 'chg-tok-ok',
      property: 'background-color',
      after: 'var(--color-primary)',
      token: { name: '--color-primary', value: '#3b82f6' },
    };
    const withEmptyValue: StyleChangeInput = {
      ...change,
      id: 'chg-tok-empty',
      property: 'color',
      after: 'var(--missing, #fff)',
      token: { name: '--missing', value: '' },
    };
    const legacy: StyleChangeInput = {
      ...change,
      id: 'chg-tok-legacy',
      property: 'margin-top',
    };

    const posted = await postChanges(JSON.stringify({ changes: [withToken, withEmptyValue, legacy] }), {
      Origin: EXTENSION_ORIGIN,
    });
    expect(posted.status).toBe(200);

    // 접두 없음, 공백/특수문자 포함, name 201자, value 201자는 400으로 거부한다.
    const invalidCases = [
      { ...change, id: 'chg-tok-noprefix', token: { name: 'color', value: '#fff' } },
      { ...change, id: 'chg-tok-badchar', token: { name: '--bad name', value: '#fff' } },
      { ...change, id: 'chg-tok-longname', token: { name: `--${'a'.repeat(199)}`, value: '#fff' } },
      { ...change, id: 'chg-tok-longval', token: { name: '--ok', value: 'x'.repeat(201) } },
    ];
    for (const invalid of invalidCases) {
      expect((await postChanges(JSON.stringify({ changes: [invalid] }), { Origin: EXTENSION_ORIGIN })).status).toBe(400);
    }

    const client = new Client({ name: 'domirror-test', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}${MCP_PATH}`)));
    try {
      const listed = await client.callTool({ name: 'list_pending_changes', arguments: {} });
      expect(listed.isError).not.toBe(true);
      const pending = (listed.structuredContent as { changes: { id: string; token?: unknown }[] }).changes;
      expect(pending.find((c) => c.id === 'chg-tok-ok')?.token).toEqual({ name: '--color-primary', value: '#3b82f6' });
      expect(pending.find((c) => c.id === 'chg-tok-empty')?.token).toEqual({ name: '--missing', value: '' });
      expect(pending.find((c) => c.id === 'chg-tok-legacy')).not.toHaveProperty('token');

      await client.callTool({
        name: 'mark_changes_applied',
        arguments: { ids: ['chg-tok-ok', 'chg-tok-empty', 'chg-tok-legacy'] },
      });
    } finally {
      await client.close();
    }
  });

  it('POST /content-changes 검증: 유효 text·remove 200, kind 누락·미지 kind·2000자 초과 400 (INT-019 AC-8)', async () => {
    const textItem: ContentChangeInput = {
      id: 'cnt-txt-1',
      kind: 'text',
      source: { file: 'src/App.tsx', line: 12, column: 7, inherited: false },
      selectorHint: 'button.cta',
      before: '지금 시작하기',
      after: '무료로 시작하기',
      diff: [
        { op: 'delete', text: '지금' },
        { op: 'insert', text: '무료로' },
        { op: 'equal', text: ' 시작하기' },
      ],
      pageUrl: 'http://localhost:5173/',
      createdAt: '2026-11-29T00:00:00.000Z',
    };
    const removeItem: ContentChangeInput = {
      id: 'cnt-rm-1',
      kind: 'remove',
      source: { file: 'src/components/Banner.tsx', line: 5, column: 3, inherited: false, protected: true },
      selectorHint: 'p.notice',
      tag: 'p',
      textPreview: '점검 안내',
      pageUrl: 'http://localhost:5173/',
      createdAt: '2026-11-29T00:00:00.000Z',
    };

    const ok = await postContentChanges(JSON.stringify({ changes: [textItem, removeItem] }), { Origin: EXTENSION_ORIGIN });
    expect(ok.status).toBe(200);
    expect(JSON.parse(ok.body)).toEqual({ accepted: 2, ids: ['cnt-txt-1', 'cnt-rm-1'] });

    // kind 누락, 알 수 없는 kind, 2000자 초과, textPreview 80자 초과 → 400
    const { kind: _omitted, ...missingKind } = textItem;
    const invalidCases = [
      missingKind,
      { ...textItem, id: 'cnt-bad-kind', kind: 'move' },
      { ...textItem, id: 'cnt-long-after', after: 'x'.repeat(2001) },
      { ...textItem, id: 'cnt-long-before', before: 'x'.repeat(2001) },
      { ...removeItem, id: 'cnt-long-preview', textPreview: 'x'.repeat(81) },
    ];
    for (const invalid of invalidCases) {
      expect((await postContentChanges(JSON.stringify({ changes: [invalid] }), { Origin: EXTENSION_ORIGIN })).status).toBe(400);
    }

    // AC-9: list_pending_content_changes 보호 경고 + mark_content_changes_applied 멱등 + AC-10 list_pending_changes 격리
    const client = new Client({ name: 'domirror-test', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}${MCP_PATH}`)));
    try {
      // AC-10: list_pending_changes에는 콘텐츠 항목이 섞이지 않고, 신규 필드(kind 등)가 0건이다.
      const styleListed = await client.callTool({ name: 'list_pending_changes', arguments: {} });
      expect(styleListed.isError).not.toBe(true);
      const stylePending = (styleListed.structuredContent as { changes: Record<string, unknown>[] }).changes;
      expect(stylePending).toEqual([]);

      const listed = await client.callTool({ name: 'list_pending_content_changes', arguments: {} });
      expect(listed.isError).not.toBe(true);
      const pending = (listed.structuredContent as { changes: (ContentChangeInput & { status: string; warning?: unknown })[] }).changes;
      expect(pending).toHaveLength(2);
      expect(pending.find((c) => c.id === 'cnt-txt-1')).toMatchObject({ ...textItem, status: 'pending' });
      expect(pending.find((c) => c.id === 'cnt-txt-1')).not.toHaveProperty('warning');
      expect(pending.find((c) => c.id === 'cnt-rm-1')).toMatchObject({
        ...removeItem,
        status: 'pending',
        warning: { code: 'protected-area', reason: 'pattern' },
      });

      const marked = await client.callTool({
        name: 'mark_content_changes_applied',
        arguments: { ids: ['cnt-txt-1', 'cnt-rm-1', 'missing-id'] },
      });
      expect(marked.structuredContent).toEqual({ applied: ['cnt-txt-1', 'cnt-rm-1'], notFound: ['missing-id'] });

      // 멱등성: 이미 applied인 id를 다시 전달해도 applied로 보고한다.
      const markedAgain = await client.callTool({
        name: 'mark_content_changes_applied',
        arguments: { ids: ['cnt-txt-1'] },
      });
      expect(markedAgain.structuredContent).toEqual({ applied: ['cnt-txt-1'], notFound: [] });

      // 빈 배열은 스키마 위반(min 1)
      const empty = await client.callTool({ name: 'mark_content_changes_applied', arguments: { ids: [] } });
      expect(empty.isError).toBe(true);

      const relisted = await client.callTool({ name: 'list_pending_content_changes', arguments: {} });
      expect(relisted.structuredContent).toEqual({ changes: [] });
    } finally {
      await client.close();
    }
  });

  it('viewport 선택 필드(스타일 변경): 유효·미포함 하위호환 200, 비정상 3종 400 (INT-022)', async () => {
    const withViewport: StyleChangeInput = {
      ...change,
      id: 'chg-vp-mobile',
      property: 'padding',
      viewport: { width: 375, breakpoint: 'mobile' },
    };
    const legacy: StyleChangeInput = {
      ...change,
      id: 'chg-vp-legacy',
      property: 'margin',
    };

    const posted = await postChanges(JSON.stringify({ changes: [withViewport, legacy] }), { Origin: EXTENSION_ORIGIN });
    expect(posted.status).toBe(200);

    const invalidCases = [
      { ...change, id: 'chg-vp-neg', viewport: { width: -1, breakpoint: 'mobile' } },
      { ...change, id: 'chg-vp-float', viewport: { width: 375.5, breakpoint: 'mobile' } },
      { ...change, id: 'chg-vp-bad-bp', viewport: { width: 1200, breakpoint: 'wide' } },
    ];
    for (const invalid of invalidCases) {
      expect((await postChanges(JSON.stringify({ changes: [invalid] }), { Origin: EXTENSION_ORIGIN })).status).toBe(400);
    }

    const client = new Client({ name: 'domirror-test', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}${MCP_PATH}`)));
    try {
      const listed = await client.callTool({ name: 'list_pending_changes', arguments: {} });
      expect(listed.isError).not.toBe(true);
      const pending = (listed.structuredContent as { changes: { id: string; viewport?: unknown }[] }).changes;
      expect(pending.find((c) => c.id === 'chg-vp-mobile')?.viewport).toEqual({ width: 375, breakpoint: 'mobile' });
      expect(pending.find((c) => c.id === 'chg-vp-legacy')).not.toHaveProperty('viewport');
      expect(pending.some((c) => c.id === 'chg-vp-neg' || c.id === 'chg-vp-float' || c.id === 'chg-vp-bad-bp')).toBe(false);

      const marked = await client.callTool({
        name: 'mark_changes_applied',
        arguments: { ids: ['chg-vp-mobile', 'chg-vp-legacy'] },
      });
      expect(marked.structuredContent).toEqual({ applied: ['chg-vp-mobile', 'chg-vp-legacy'], notFound: [] });
    } finally {
      await client.close();
    }
  });

  it('viewport 선택 필드(콘텐츠 변경): 유효·미포함 하위호환 200, 비정상 3종 400 (INT-022)', async () => {
    const textWithViewport: ContentChangeInput = {
      id: 'cnt-vp-txt',
      kind: 'text',
      source: { file: 'src/App.tsx', line: 12, column: 7, inherited: false },
      selectorHint: 'button.cta',
      before: '기존',
      after: '변경',
      diff: [
        { op: 'delete', text: '기존' },
        { op: 'insert', text: '변경' },
      ],
      pageUrl: 'http://localhost:5173/',
      createdAt: '2026-12-01T00:00:00.000Z',
      viewport: { width: 820, breakpoint: 'tablet' },
    };
    const removeLegacy: ContentChangeInput = {
      id: 'cnt-vp-rm-legacy',
      kind: 'remove',
      source: { file: 'src/App.tsx', line: 20, column: 5, inherited: false },
      selectorHint: 'p.notice',
      tag: 'p',
      textPreview: '안내',
      pageUrl: 'http://localhost:5173/',
      createdAt: '2026-12-01T00:00:00.000Z',
    };

    const posted = await postContentChanges(JSON.stringify({ changes: [textWithViewport, removeLegacy] }), {
      Origin: EXTENSION_ORIGIN,
    });
    expect(posted.status).toBe(200);

    const invalidCases = [
      { ...textWithViewport, id: 'cnt-vp-neg', viewport: { width: -1, breakpoint: 'mobile' } },
      { ...textWithViewport, id: 'cnt-vp-float', viewport: { width: 375.5, breakpoint: 'mobile' } },
      { ...removeLegacy, id: 'cnt-vp-bad-bp', viewport: { width: 1200, breakpoint: 'wide' } },
    ];
    for (const invalid of invalidCases) {
      expect((await postContentChanges(JSON.stringify({ changes: [invalid] }), { Origin: EXTENSION_ORIGIN })).status).toBe(400);
    }

    const client = new Client({ name: 'domirror-test', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}${MCP_PATH}`)));
    try {
      const listed = await client.callTool({ name: 'list_pending_content_changes', arguments: {} });
      expect(listed.isError).not.toBe(true);
      const pending = (listed.structuredContent as { changes: { id: string; viewport?: unknown }[] }).changes;
      expect(pending.find((c) => c.id === 'cnt-vp-txt')?.viewport).toEqual({ width: 820, breakpoint: 'tablet' });
      expect(pending.find((c) => c.id === 'cnt-vp-rm-legacy')).not.toHaveProperty('viewport');

      const marked = await client.callTool({
        name: 'mark_content_changes_applied',
        arguments: { ids: ['cnt-vp-txt', 'cnt-vp-rm-legacy'] },
      });
      expect(marked.structuredContent).toEqual({ applied: ['cnt-vp-txt', 'cnt-vp-rm-legacy'], notFound: [] });
    } finally {
      await client.close();
    }
  });

  it('POST /screenshots HTTP 검증: 200 / 400 / 413 / 415 / 403 (INT-023 AC-6)', async () => {
    const validShot: ElementScreenshotInput = {
      targetType: 'change',
      targetId: 'shot-http-1',
      mimeType: 'image/webp',
      dataBase64: Buffer.from('fake-webp-bytes').toString('base64'),
      width: 320,
      height: 120,
      byteLength: 15,
      url: 'http://localhost:5173/',
      capturedAt: '2026-12-01T09:00:00.000Z',
    };

    const ok = await postScreenshots(JSON.stringify({ screenshots: [validShot] }), { Origin: EXTENSION_ORIGIN });
    expect(ok.status).toBe(200);
    expect(JSON.parse(ok.body)).toEqual({ received: 1 });

    // 스키마 오류: 빈 배열 / 잘못된 base64 / byteLength 초과 → 400
    expect((await postScreenshots(JSON.stringify({ screenshots: [] }), { Origin: EXTENSION_ORIGIN })).status).toBe(400);
    expect(
      (
        await postScreenshots(
          JSON.stringify({ screenshots: [{ ...validShot, dataBase64: 'data:image/webp;base64,AAAA' }] }),
          { Origin: EXTENSION_ORIGIN },
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await postScreenshots(JSON.stringify({ screenshots: [{ ...validShot, byteLength: 256 * 1024 + 1 }] }), {
          Origin: EXTENSION_ORIGIN,
        })
      ).status,
    ).toBe(400);

    // 비JSON → 415
    const wrongType = await raw({
      method: 'POST',
      path: SCREENSHOTS_PATH,
      headers: { 'Content-Type': 'text/plain', Origin: EXTENSION_ORIGIN },
      body: '{}',
    });
    expect(wrongType.status).toBe(415);

    // 비허용 Origin → 403
    const badOrigin = await postScreenshots(JSON.stringify({ screenshots: [validShot] }), {
      Origin: 'https://evil.example',
    });
    expect(badOrigin.status).toBe(403);

    // MAX_BODY_BYTES(1 MiB) 초과 → 413
    const hugeBody = JSON.stringify({ screenshots: [{ ...validShot, dataBase64: 'A'.repeat(MAX_BODY_BYTES + 100) }] });
    const tooLarge = await postScreenshots(hugeBody, { Origin: EXTENSION_ORIGIN });
    expect(tooLarge.status).toBe(413);
  });

  it('MCP get_screenshot · hasScreenshot 선택 필드 · mark_* 연동 정리 (INT-023 AC-7)', async () => {
    const chgWithShot: StyleChangeInput = { ...change, id: 'chg-shot-1' };
    const chgWithoutShot: StyleChangeInput = { ...change, id: 'chg-shot-2', property: 'margin' };
    const cmtWithShot: ScreenCommentInput = { ...comment, id: 'cmt-shot-1' };
    const cntWithShot: ContentChangeInput = {
      id: 'cnt-shot-1',
      kind: 'text',
      source: { file: 'src/App.tsx', line: 12, column: 7, inherited: false },
      selectorHint: 'button.cta',
      before: '이전',
      after: '이후',
      diff: [
        { op: 'delete', text: '이전' },
        { op: 'insert', text: '이후' },
      ],
      pageUrl: 'http://localhost:5173/',
      createdAt: '2026-12-01T09:00:00.000Z',
    };

    expect((await postChanges(JSON.stringify({ changes: [chgWithShot, chgWithoutShot] }), { Origin: EXTENSION_ORIGIN })).status).toBe(200);
    expect((await postComments(JSON.stringify({ comments: [cmtWithShot] }), { Origin: EXTENSION_ORIGIN })).status).toBe(200);
    expect((await postContentChanges(JSON.stringify({ changes: [cntWithShot] }), { Origin: EXTENSION_ORIGIN })).status).toBe(200);

    const sampleB64 = Buffer.from('sample-image-payload').toString('base64');
    const shots: ElementScreenshotInput[] = [
      {
        targetType: 'change',
        targetId: 'chg-shot-1',
        mimeType: 'image/webp',
        dataBase64: sampleB64,
        width: 240,
        height: 80,
        byteLength: 20,
        url: 'http://localhost:5173/',
        capturedAt: '2026-12-01T09:00:00.000Z',
      },
      {
        targetType: 'comment',
        targetId: 'cmt-shot-1',
        mimeType: 'image/jpeg',
        dataBase64: sampleB64,
        width: 300,
        height: 90,
        byteLength: 20,
        url: 'http://localhost:5173/',
        capturedAt: '2026-12-01T09:00:00.000Z',
      },
      {
        targetType: 'content_change',
        targetId: 'cnt-shot-1',
        mimeType: 'image/webp',
        dataBase64: sampleB64,
        width: 200,
        height: 60,
        byteLength: 20,
        url: 'http://localhost:5173/',
        capturedAt: '2026-12-01T09:00:00.000Z',
      },
    ];
    expect((await postScreenshots(JSON.stringify({ screenshots: shots }), { Origin: EXTENSION_ORIGIN })).status).toBe(200);

    const client = new Client({ name: 'domirror-test', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}${MCP_PATH}`)));
    try {
      // 1) get_screenshot 정상 조회: content[0]=image, content[1]=text 메타데이터
      const got = await client.callTool({ name: 'get_screenshot', arguments: { targetId: 'cmt-shot-1' } });
      expect(got.isError).not.toBe(true);
      const content = got.content as Array<{ type: string; data?: string; mimeType?: string; text?: string }>;
      expect(content).toHaveLength(2);
      expect(content[0]).toEqual({ type: 'image', data: sampleB64, mimeType: 'image/jpeg' });
      expect(content[1]?.type).toBe('text');
      expect(JSON.parse(content[1]!.text!)).toEqual({
        found: true,
        targetId: 'cmt-shot-1',
        targetType: 'comment',
        mimeType: 'image/jpeg',
        width: 300,
        height: 90,
        byteLength: 20,
        url: 'http://localhost:5173/',
        capturedAt: '2026-12-01T09:00:00.000Z',
      });

      // 2) 미존재 ID 및 targetType 불일치 → isError: false + found: false
      const missing = await client.callTool({ name: 'get_screenshot', arguments: { targetId: 'non-existent' } });
      expect(missing.isError).toBe(false);
      expect(JSON.parse((missing.content as Array<{ text: string }>)[0]!.text)).toMatchObject({
        found: false,
        targetId: 'non-existent',
      });

      const mismatched = await client.callTool({
        name: 'get_screenshot',
        arguments: { targetId: 'cmt-shot-1', targetType: 'change' },
      });
      expect(mismatched.isError).toBe(false);
      expect(JSON.parse((mismatched.content as Array<{ text: string }>)[0]!.text)).toMatchObject({
        found: false,
        targetId: 'cmt-shot-1',
      });

      // 3) 기존 목록 도구 3개에 hasScreenshot: true 부착 (미보유 항목은 생략)
      const listedChanges = await client.callTool({ name: 'list_pending_changes', arguments: {} });
      const pendingChanges = (listedChanges.structuredContent as { changes: { id: string; hasScreenshot?: boolean }[] }).changes;
      expect(pendingChanges.find((c) => c.id === 'chg-shot-1')?.hasScreenshot).toBe(true);
      expect(pendingChanges.find((c) => c.id === 'chg-shot-2')).not.toHaveProperty('hasScreenshot');

      const listedComments = await client.callTool({ name: 'list_comments', arguments: {} });
      const openComments = (listedComments.structuredContent as { comments: { id: string; hasScreenshot?: boolean }[] }).comments;
      expect(openComments.find((c) => c.id === 'cmt-shot-1')?.hasScreenshot).toBe(true);

      const listedContent = await client.callTool({ name: 'list_pending_content_changes', arguments: {} });
      const pendingContent = (listedContent.structuredContent as { changes: { id: string; hasScreenshot?: boolean }[] }).changes;
      expect(pendingContent.find((c) => c.id === 'cnt-shot-1')?.hasScreenshot).toBe(true);

      // 4) mark_* 호출 후 연결된 스크린샷 자동 정리 확인
      await client.callTool({ name: 'mark_changes_applied', arguments: { ids: ['chg-shot-1', 'chg-shot-2'] } });
      await client.callTool({ name: 'mark_comments_resolved', arguments: { ids: ['cmt-shot-1'] } });
      await client.callTool({ name: 'mark_content_changes_applied', arguments: { ids: ['cnt-shot-1'] } });

      for (const id of ['chg-shot-1', 'cmt-shot-1', 'cnt-shot-1']) {
        const after = await client.callTool({ name: 'get_screenshot', arguments: { targetId: id } });
        expect(after.isError).toBe(false);
        expect(JSON.parse((after.content as Array<{ text: string }>)[0]!.text)).toMatchObject({
          found: false,
          targetId: id,
        });
      }
    } finally {
      await client.close();
    }
  });

  it('pseudoState 선택 필드: :hover 전달·list_pending_changes 반환, 생략 하위 호환, 비허용값 400 (INT-024 AC-5)', async () => {
    const withPseudo: StyleChangeInput = {
      ...change,
      id: 'chg-ps-hover',
      property: 'background-color',
      after: '#2563eb',
      pseudoState: ':hover',
    };
    const legacy: StyleChangeInput = {
      ...change,
      id: 'chg-ps-legacy',
      property: 'color',
    };

    const posted = await postChanges(JSON.stringify({ changes: [withPseudo, legacy] }), { Origin: EXTENSION_ORIGIN });
    expect(posted.status).toBe(200);

    const invalidCases = [
      { ...change, id: 'chg-ps-visited', pseudoState: ':visited' },
      { ...change, id: 'chg-ps-nocolon', pseudoState: 'hover' },
    ];
    for (const invalid of invalidCases) {
      expect((await postChanges(JSON.stringify({ changes: [invalid] }), { Origin: EXTENSION_ORIGIN })).status).toBe(400);
    }

    const client = new Client({ name: 'domirror-test', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}${MCP_PATH}`)));
    try {
      const listed = await client.callTool({ name: 'list_pending_changes', arguments: {} });
      expect(listed.isError).not.toBe(true);
      const pending = (listed.structuredContent as { changes: { id: string; pseudoState?: unknown }[] }).changes;
      expect(pending.find((c) => c.id === 'chg-ps-hover')?.pseudoState).toBe(':hover');
      expect(pending.find((c) => c.id === 'chg-ps-legacy')).not.toHaveProperty('pseudoState');
      expect(pending.some((c) => c.id === 'chg-ps-visited' || c.id === 'chg-ps-nocolon')).toBe(false);

      const marked = await client.callTool({
        name: 'mark_changes_applied',
        arguments: { ids: ['chg-ps-hover', 'chg-ps-legacy'] },
      });
      expect(marked.structuredContent).toEqual({ applied: ['chg-ps-hover', 'chg-ps-legacy'], notFound: [] });
    } finally {
      await client.close();
    }
  });

  it('GET /status: 200 id·status만 반환, 비허용 Origin/Host 403, CORS 헤더 없음 (INT-026 AC-7)', async () => {
    const res = await raw({ method: 'GET', path: STATUS_PATH, headers: { Origin: EXTENSION_ORIGIN } });
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    const body = JSON.parse(res.body) as {
      changes: Record<string, unknown>[];
      contentChanges: Record<string, unknown>[];
      comments: Record<string, unknown>[];
    };
    expect(Array.isArray(body.changes)).toBe(true);
    expect(Array.isArray(body.contentChanges)).toBe(true);
    expect(Array.isArray(body.comments)).toBe(true);
    for (const item of [...body.changes, ...body.contentChanges, ...body.comments]) {
      expect(Object.keys(item).sort()).toEqual(['id', 'status']);
    }

    expect((await raw({ method: 'GET', path: STATUS_PATH, headers: { Origin: 'http://localhost:3000' } })).status).toBe(403);
    expect((await raw({ method: 'GET', path: STATUS_PATH, headers: { Host: 'evil.example' } })).status).toBe(403);
  });

  it('MCP set_status: style·content·comment 상태 전이, /health pending 감소, kind/status 불일치 거부 (INT-026 AC-4)', async () => {
    const styleItem: StyleChangeInput = { ...change, id: 'chg-st-1' };
    const contentItem: ContentChangeInput = {
      id: 'cnt-st-1',
      kind: 'remove',
      source: { file: 'src/App.tsx', line: 10, column: 3, inherited: false },
      selectorHint: 'div.old',
      tag: 'div',
      textPreview: 'old',
      pageUrl: 'http://localhost:5173/',
      createdAt: '2026-12-01T00:00:00.000Z',
    };
    const commentItem: ScreenCommentInput = { ...comment, id: 'cmt-st-1' };

    expect((await postChanges(JSON.stringify({ changes: [styleItem] }), { Origin: EXTENSION_ORIGIN })).status).toBe(200);
    expect((await postContentChanges(JSON.stringify({ changes: [contentItem] }), { Origin: EXTENSION_ORIGIN })).status).toBe(200);
    expect((await postComments(JSON.stringify({ comments: [commentItem] }), { Origin: EXTENSION_ORIGIN })).status).toBe(200);

    const client = new Client({ name: 'domirror-test', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}${MCP_PATH}`)));
    try {
      const healthBefore = JSON.parse((await raw({ method: 'GET', path: HEALTH_PATH })).body) as { pending: number };
      expect(healthBefore.pending).toBe(1);

      const styleInProg = await client.callTool({
        name: 'set_status',
        arguments: { kind: 'style', ids: ['chg-st-1', 'missing'], status: 'in_progress' },
      });
      expect(styleInProg.isError).not.toBe(true);
      expect(styleInProg.structuredContent).toEqual({ updated: ['chg-st-1'], notFound: ['missing'] });

      const listedAfter = await client.callTool({ name: 'list_pending_changes', arguments: {} });
      expect((listedAfter.structuredContent as { changes: { id: string }[] }).changes.map((c) => c.id)).not.toContain('chg-st-1');

      const healthAfter = JSON.parse((await raw({ method: 'GET', path: HEALTH_PATH })).body) as { pending: number };
      expect(healthAfter.pending).toBe(0);

      const contentInProg = await client.callTool({
        name: 'set_status',
        arguments: { kind: 'content', ids: ['cnt-st-1'], status: 'in_progress' },
      });
      expect(contentInProg.structuredContent).toEqual({ updated: ['cnt-st-1'], notFound: [] });

      const commentInProg = await client.callTool({
        name: 'set_status',
        arguments: { kind: 'comment', ids: ['cmt-st-1'], status: 'in_progress' },
      });
      expect(commentInProg.structuredContent).toEqual({ updated: ['cmt-st-1'], notFound: [] });

      // GET /status에 in_progress 상태가 반영된다.
      const statusBody = JSON.parse((await raw({ method: 'GET', path: STATUS_PATH })).body) as {
        changes: { id: string; status: string }[];
        contentChanges: { id: string; status: string }[];
        comments: { id: string; status: string }[];
      };
      expect(statusBody.changes.find((c) => c.id === 'chg-st-1')?.status).toBe('in_progress');
      expect(statusBody.contentChanges.find((c) => c.id === 'cnt-st-1')?.status).toBe('in_progress');
      expect(statusBody.comments.find((c) => c.id === 'cmt-st-1')?.status).toBe('in_progress');

      // kind/status 불일치 거부 (E-9)
      const mismatch = await client.callTool({
        name: 'set_status',
        arguments: { kind: 'comment', ids: ['cmt-st-1'], status: 'applied' },
      });
      expect(mismatch.isError).toBe(true);

      // 정리: 완료 처리
      await client.callTool({ name: 'set_status', arguments: { kind: 'style', ids: ['chg-st-1'], status: 'applied' } });
      await client.callTool({ name: 'set_status', arguments: { kind: 'content', ids: ['cnt-st-1'], status: 'applied' } });
      await client.callTool({ name: 'set_status', arguments: { kind: 'comment', ids: ['cmt-st-1'], status: 'resolved' } });
    } finally {
      await client.close();
    }
  });

  it('MCP wait_for_handoff: timeout·handoff·new_items·after 재생·300ms 병합·대기자 0 (INT-026 AC-5)', async () => {
    const client = new Client({ name: 'domirror-test', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}${MCP_PATH}`)));
    try {
      // 1) timeout
      const timedOut = await client.callTool({
        name: 'wait_for_handoff',
        arguments: { timeoutSeconds: 1 },
      });
      expect(timedOut.isError).not.toBe(true);
      const tOut = timedOut.structuredContent as {
        reason: string;
        cursor: number;
        batch: { changes: number; contentChanges: number; comments: number };
        truncated: boolean;
      };
      expect(tOut.reason).toBe('timeout');
      expect(tOut.batch).toEqual({ changes: 0, contentChanges: 0, comments: 0 });
      expect(tOut.truncated).toBe(false);
      expect(handoff.waiterCount).toBe(0);

      // 2) 대기 중 POST /changes + POST /content-changes 300ms 내 병합
      const waitPromise = client.callTool({
        name: 'wait_for_handoff',
        arguments: { timeoutSeconds: 5 },
      });
      await new Promise((r) => setTimeout(r, 50));
      await postChanges(JSON.stringify({ changes: [{ ...change, id: 'chg-wait-1' }] }), { Origin: EXTENSION_ORIGIN });
      await postContentChanges(
        JSON.stringify({
          changes: [
            {
              id: 'cnt-wait-1',
              kind: 'remove',
              source: { file: 'src/App.tsx', line: 5, column: 2, inherited: false },
              selectorHint: 'span.x',
              tag: 'span',
              textPreview: 'x',
              pageUrl: 'http://localhost:5173/',
              createdAt: '2026-12-01T00:00:00.000Z',
            },
          ],
        }),
        { Origin: EXTENSION_ORIGIN },
      );

      const merged = await waitPromise;
      expect(merged.isError).not.toBe(true);
      const mergedBody = merged.structuredContent as {
        reason: string;
        cursor: number;
        batch: { changes: number; contentChanges: number; comments: number };
        pending: { changes: number; contentChanges: number; comments: number };
        truncated: boolean;
      };
      expect(mergedBody.reason).toBe('handoff');
      expect(mergedBody.batch).toEqual({ changes: 1, contentChanges: 1, comments: 0 });
      expect(mergedBody.pending.changes).toBeGreaterThanOrEqual(1);
      expect(mergedBody.pending.contentChanges).toBeGreaterThanOrEqual(1);
      expect(mergedBody.truncated).toBe(false);
      expect(handoff.waiterCount).toBe(0);

      // 3) POST /comments(신규 open) 후 after 커서로 즉시 new_items 재생
      const cursorBeforeComment = mergedBody.cursor;
      await postComments(JSON.stringify({ comments: [{ ...comment, id: 'cmt-wait-1' }] }), { Origin: EXTENSION_ORIGIN });

      const replayed = await client.callTool({
        name: 'wait_for_handoff',
        arguments: { timeoutSeconds: 5, after: cursorBeforeComment },
      });
      expect(replayed.isError).not.toBe(true);
      const replayBody = replayed.structuredContent as {
        reason: string;
        cursor: number;
        batch: { changes: number; contentChanges: number; comments: number };
        truncated: boolean;
      };
      expect(replayBody.reason).toBe('new_items');
      expect(replayBody.batch).toEqual({ changes: 0, contentChanges: 0, comments: 1 });
      expect(replayBody.truncated).toBe(false);
      expect(handoff.waiterCount).toBe(0);

      // 4) 범위 밖 인자 거부 (E-2)
      const invalidTimeout = await client.callTool({
        name: 'wait_for_handoff',
        arguments: { timeoutSeconds: 61 },
      });
      expect(invalidTimeout.isError).toBe(true);

      // 정리
      await client.callTool({ name: 'set_status', arguments: { kind: 'style', ids: ['chg-wait-1'], status: 'applied' } });
      await client.callTool({ name: 'set_status', arguments: { kind: 'content', ids: ['cnt-wait-1'], status: 'applied' } });
      await client.callTool({ name: 'set_status', arguments: { kind: 'comment', ids: ['cmt-wait-1'], status: 'resolved' } });
    } finally {
      await client.close();
    }
  });

  it('source.origin·externalPackage·cssContext·before 레이어 메타 왕복 및 비정상 값 400 (AC-1·FR-4)', async () => {
    const extChange: StyleChangeInput = {
      ...change,
      id: 'chg-ext-layer-1',
      source: {
        file: 'src/App.tsx',
        line: 20,
        column: 3,
        inherited: true,
        origin: 'node_modules',
        externalPackage: '@mui/material',
      },
      before: {
        authored: '#1976d2',
        computed: 'rgb(25, 118, 210)',
        layer: 'mui',
        unlayered: false,
        important: true,
      },
      after: '#2563eb',
      cssContext: {
        documentLayers: ['theme', 'base', 'mui'],
        winningLayer: 'mui',
        winningUnlayered: false,
        winningImportant: true,
      },
    };

    expect(
      (await postChanges(JSON.stringify({ changes: [extChange] }), { Origin: EXTENSION_ORIGIN })).status,
    ).toBe(200);

    // 비정상 origin 및 비정상 cssContext → 400
    expect(
      (
        await postChanges(
          JSON.stringify({
            changes: [{ ...extChange, id: 'chg-bad-origin', source: { ...extChange.source, origin: 'vendor' } }],
          }),
          { Origin: EXTENSION_ORIGIN },
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await postChanges(
          JSON.stringify({
            changes: [
              {
                ...extChange,
                id: 'chg-bad-layer',
                cssContext: { documentLayers: [''], winningLayer: null, winningUnlayered: true },
              },
            ],
          }),
          { Origin: EXTENSION_ORIGIN },
        )
      ).status,
    ).toBe(400);

    const client = new Client({ name: 'domirror-test', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}${MCP_PATH}`)));
    try {
      const listed = await client.callTool({ name: 'list_pending_changes', arguments: {} });
      expect(listed.isError).not.toBe(true);
      const found = (
        listed.structuredContent as {
          changes: Array<StyleChangeInput & { warning?: { code: string; reason: string; message: string } }>;
        }
      ).changes.find((c) => c.id === 'chg-ext-layer-1');
      expect(found?.source.origin).toBe('node_modules');
      expect(found?.source.externalPackage).toBe('@mui/material');
      expect(found?.before).toEqual(extChange.before);
      expect(found?.cssContext).toEqual(extChange.cssContext);
      expect(found?.warning?.reason).toBe('node_modules');

      await client.callTool({ name: 'mark_changes_applied', arguments: { ids: ['chg-ext-layer-1'] } });
    } finally {
      await client.close();
    }
  });
});
