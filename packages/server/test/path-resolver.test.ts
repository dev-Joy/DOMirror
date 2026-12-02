import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  CHANGES_PATH,
  COMMENTS_PATH,
  CONTENT_CHANGES_PATH,
  MCP_PATH,
  type ContentChangeInput,
  type ScreenCommentInput,
  type StyleChange,
  type StyleChangeInput,
} from '@domirror/shared';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { afterEach, describe, expect, it } from 'vitest';
import { CommentStore } from '../src/comment-store.js';
import { ContentChangeStore } from '../src/content-store.js';
import { createHttpServer } from '../src/http.js';
import { resolveSourceFile, withResolvedPath } from '../src/path-resolver.js';
import { ChangeStore } from '../src/store.js';

const tempRoots: string[] = [];

function createTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'domirror-path-resolver-'));
  tempRoots.push(dir);
  return dir;
}

function touchFile(filePath: string): string {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, 'export {};\n', 'utf8');
  return filePath;
}

afterEach(() => {
  while (tempRoots.length > 0) {
    const dir = tempRoots.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('resolveSourceFile & withResolvedPath', () => {
  it('cwd 직접 일치가 하위·형제 디렉터리보다 우선한다', () => {
    const workspace = createTempDir();
    const cwd = join(workspace, 'app');
    const direct = touchFile(join(cwd, 'src/View.tsx'));
    touchFile(join(cwd, 'nested/src/View.tsx'));
    touchFile(join(workspace, 'sibling/src/View.tsx'));

    expect(resolveSourceFile('src/View.tsx', cwd)).toEqual({ status: 'resolved', resolvedFile: direct });
  });

  it('cwd의 1-depth 직계 하위 디렉터리(한글명 포함)에서 단일 일치 파일을 찾는다', () => {
    const workspace = createTempDir();
    const target = touchFile(join(workspace, '빅스_프론트/src/dataworks/home/view/ApexchartsPieView.tsx'));

    expect(resolveSourceFile('src/dataworks/home/view/ApexchartsPieView.tsx', workspace)).toEqual({
      status: 'resolved',
      resolvedFile: target,
    });
  });

  it('dirname(cwd)의 1-depth 형제 디렉터리에서 단일 일치 파일을 찾는다', () => {
    const workspace = createTempDir();
    const domirrorDir = join(workspace, 'DOMirror');
    mkdirSync(domirrorDir, { recursive: true });
    const target = touchFile(join(workspace, '빅스_프론트/src/dataworks/home/view/ApexchartsPieView.tsx'));

    expect(resolveSourceFile('src/dataworks/home/view/ApexchartsPieView.tsx', domirrorDir)).toEqual({
      status: 'resolved',
      resolvedFile: target,
    });
  });

  it('다중 일치 시 resolvedFile 대신 정렬된 resolvedFileCandidates를 반환한다', () => {
    const workspace = createTempDir();
    const fileB = touchFile(join(workspace, 'b-app/src/App.tsx'));
    const fileA = touchFile(join(workspace, 'a-app/src/App.tsx'));

    const item = { source: { file: 'src/App.tsx' } };
    const out = withResolvedPath(item, workspace);

    expect('resolvedFile' in out).toBe(false);
    expect(out.resolvedFileCandidates).toEqual([fileA, fileB].sort());
  });

  it('미발견 시 필드를 추가하지 않고 원본 객체 참조를 그대로 돌려준다', () => {
    const workspace = createTempDir();
    const original: StyleChange = {
      id: 'chg-missing',
      source: { file: 'src/DoesNotExist.tsx', line: 1, column: 1, inherited: false },
      selectorHint: 'div',
      property: 'color',
      before: { authored: null, computed: 'rgb(0, 0, 0)' },
      after: 'red',
      pageUrl: 'http://localhost:3000/',
      createdAt: '2026-12-02T00:00:00.000Z',
      status: 'pending',
    };

    const out = withResolvedPath(original, workspace);
    expect(out).toBe(original);
    expect('resolvedFile' in out).toBe(false);
    expect('resolvedFileCandidates' in out).toBe(false);
  });

  it('무시 디렉터리(node_modules, dist, .git)는 탐색에서 제외한다', () => {
    const workspace = createTempDir();
    touchFile(join(workspace, 'node_modules/src/App.tsx'));
    touchFile(join(workspace, 'dist/src/App.tsx'));
    touchFile(join(workspace, '.git/src/App.tsx'));

    expect(resolveSourceFile('src/App.tsx', workspace)).toEqual({ status: 'not_found' });
  });

  it('path traversal, 빈 문자열, 널 바이트, 디렉터리 경로를 거부한다', () => {
    const workspace = createTempDir();
    const cwd = join(workspace, 'DOMirror');
    mkdirSync(join(cwd, 'src/dir-only'), { recursive: true });
    touchFile(join(workspace, 'secret.txt'));

    expect(resolveSourceFile('../secret.txt', cwd)).toEqual({ status: 'not_found' });
    expect(resolveSourceFile('../../etc/passwd', cwd)).toEqual({ status: 'not_found' });
    expect(resolveSourceFile('', cwd)).toEqual({ status: 'not_found' });
    expect(resolveSourceFile('   ', cwd)).toEqual({ status: 'not_found' });
    expect(resolveSourceFile('src/App.tsx\0.js', cwd)).toEqual({ status: 'not_found' });
    expect(resolveSourceFile('src/dir-only', cwd)).toEqual({ status: 'not_found' });
  });

  it('절대 경로는 존재 시 resolved, 미존재 시 not_found를 반환한다', () => {
    const workspace = createTempDir();
    const existing = touchFile(join(workspace, 'abs/App.tsx'));
    const missing = join(workspace, 'abs/Missing.tsx');

    expect(resolveSourceFile(existing, workspace)).toEqual({ status: 'resolved', resolvedFile: existing });
    expect(resolveSourceFile(missing, workspace)).toEqual({ status: 'not_found' });
  });
});

describe('MCP list_* 경로 해석 통합', () => {
  async function postJson(port: number, path: string, body: unknown): Promise<number> {
    return new Promise((resolvePromise, reject) => {
      const req = request(
        { host: '127.0.0.1', port, method: 'POST', path, headers: { 'Content-Type': 'application/json' } },
        (res) => {
          res.resume();
          res.on('end', () => resolvePromise(res.statusCode ?? 0));
        },
      );
      req.on('error', reject);
      req.end(JSON.stringify(body));
    });
  }

  async function callTool(port: number, name: string): Promise<{ structuredContent: unknown; text: unknown }> {
    const client = new Client({ name: 'domirror-path-test', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}${MCP_PATH}`)));
    try {
      const res = await client.callTool({ name, arguments: {} });
      expect(res.isError).not.toBe(true);
      const textPart = res.content.find((c) => c.type === 'text');
      return { structuredContent: res.structuredContent, text: textPart && JSON.parse(textPart.text) };
    } finally {
      await client.close();
    }
  }

  it('list_pending_changes, list_comments, list_pending_content_changes 모두 형제 디렉터리의 resolvedFile을 반환한다', async () => {
    const workspace = createTempDir();
    const domirrorDir = join(workspace, 'DOMirror');
    mkdirSync(domirrorDir, { recursive: true });
    const targetFile = touchFile(join(workspace, '빅스_프론트/src/dataworks/home/view/ApexchartsPieView.tsx'));

    const server: Server = createHttpServer({
      store: new ChangeStore(),
      commentStore: new CommentStore(),
      contentStore: new ContentChangeStore(),
      cwd: domirrorDir,
    });
    await new Promise<void>((resolvePromise) => server.listen(0, '127.0.0.1', resolvePromise));
    const port = (server.address() as AddressInfo).port;

    try {
      const styleInput: StyleChangeInput = {
        id: 'chg-1',
        source: { file: 'src/dataworks/home/view/ApexchartsPieView.tsx', line: 153, column: 37, inherited: true },
        selectorHint: 'p.MuiTypography-root',
        property: 'border-width',
        before: { authored: null, computed: '0px' },
        after: '1px',
        pageUrl: 'http://localhost:3000/home',
        createdAt: '2026-12-02T01:56:56.560Z',
      };
      const commentInput: ScreenCommentInput = {
        id: 'cmt-1',
        source: { file: 'src/dataworks/home/view/ApexchartsPieView.tsx', line: 153, column: 37, inherited: false },
        selectorHint: 'p.MuiTypography-root',
        pageUrl: 'http://localhost:3000/home',
        body: '테두리 확인',
        createdAt: '2026-12-02T01:56:56.560Z',
      };
      const contentInput: ContentChangeInput = {
        id: 'cnt-1',
        kind: 'text',
        source: { file: 'src/dataworks/home/view/ApexchartsPieView.tsx', line: 153, column: 37, inherited: false },
        selectorHint: 'p.MuiTypography-root',
        before: '운영',
        after: '운영중',
        diff: [
          { op: 'delete', text: '운영' },
          { op: 'insert', text: '운영중' },
        ],
        pageUrl: 'http://localhost:3000/home',
        createdAt: '2026-12-02T01:56:56.560Z',
      };

      expect(await postJson(port, CHANGES_PATH, { changes: [styleInput] })).toBe(200);
      expect(await postJson(port, COMMENTS_PATH, { comments: [commentInput] })).toBe(200);
      expect(await postJson(port, CONTENT_CHANGES_PATH, { changes: [contentInput] })).toBe(200);

      const pending = await callTool(port, 'list_pending_changes');
      expect(pending.text).toEqual(pending.structuredContent);
      expect((pending.structuredContent as { changes: { resolvedFile?: string }[] }).changes[0]?.resolvedFile).toBe(
        targetFile,
      );

      const comments = await callTool(port, 'list_comments');
      expect(comments.text).toEqual(comments.structuredContent);
      expect((comments.structuredContent as { comments: { resolvedFile?: string }[] }).comments[0]?.resolvedFile).toBe(
        targetFile,
      );

      const content = await callTool(port, 'list_pending_content_changes');
      expect(content.text).toEqual(content.structuredContent);
      expect((content.structuredContent as { changes: { resolvedFile?: string }[] }).changes[0]?.resolvedFile).toBe(
        targetFile,
      );
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolvePromise) => server.close(() => resolvePromise()));
    }
  });
});
