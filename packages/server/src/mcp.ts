import { createRequire } from 'node:module';
import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import type { CommentStore } from './comment-store.js';
import { ContentChangeStore } from './content-store.js';
import { withProtectionWarning } from './protection.js';
import { PendingChangeSchema, PendingContentChangeSchema, ScreenCommentSchema } from './schema.js';
import type { ChangeStore } from './store.js';

export const SERVER_NAME = 'domirror';
// src/·dist/ 어느 쪽에서 실행해도 패키지 루트의 package.json을 가리킨다.
export const SERVER_VERSION = (createRequire(import.meta.url)('../package.json') as { version: string }).version;

function jsonResult<T extends Record<string, unknown>>(value: T) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(value) }],
    structuredContent: value,
  };
}

/** `createMcpHandler`가 요청마다 호출하는 factory. 저장소는 바깥에서 공유한다. */
export function createMcpFactory(
  store: ChangeStore,
  commentStore: CommentStore,
  contentStore: ContentChangeStore = new ContentChangeStore(),
): () => McpServer {
  return () => {
    const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });

    server.registerTool(
      'list_pending_changes',
      {
        title: 'List pending style changes',
        description:
          'Returns style changes edited in the browser that are not yet applied to source. ' +
          'Each change has the source location (file:line:column), CSS property, before value and new value. ' +
          'Changes whose source is in a protected area (shared component or design system source) carry a warning field; confirm with the user before editing the original.' +
          ' An optional instanceCount ({count, capped}) is how many instances of the same component were rendered on the page when the change was recorded — editing the shared component changes all of them; capped=true means the scan limit was reached (read as N+).' +
          ' An optional styleProps ({variant, size, className}) provides whitelisted style-conditional props context from the selected component so you can decide whether to edit only a specific prop branch.' +
          ' An optional token ({name, value}) indicates that after references a CSS custom property token (var(--name)) along with its resolved value at edit time — apply the token reference rather than hardcoding the literal resolved value.' +
          ' An optional viewport ({width, breakpoint}) records the window.innerWidth (px) and default breakpoint bucket (mobile <768, tablet <1024, desktop >=1024) at edit time — use it to decide whether to place the change inside a matching media query (prefer the project\'s own breakpoints over the default thresholds).' +
          ' An optional source.precision tells how the location was obtained: absent = build plugin location (exact); "exact" = React runtime location with a confirmed line; "line-unverified" = React runtime estimate whose line may be off by tens of lines — confirm by file, component name and selectorHint before editing.' +
          ' For text edits and element removal changes, use list_pending_content_changes.',
        outputSchema: z.object({ changes: z.array(PendingChangeSchema) }),
        annotations: { readOnlyHint: true },
      },
      () => jsonResult({ changes: store.listPending().map(withProtectionWarning) }),
    );

    server.registerTool(
      'mark_changes_applied',
      {
        title: 'Mark style changes as applied',
        description: 'Marks the given change ids as applied so they no longer appear in list_pending_changes.',
        inputSchema: z.object({ ids: z.array(z.string()).min(1) }),
        outputSchema: z.object({ applied: z.array(z.string()), notFound: z.array(z.string()) }),
        annotations: { idempotentHint: true },
      },
      ({ ids }) => jsonResult(store.markApplied(ids)),
    );

    server.registerTool(
      'list_comments',
      {
        title: 'List open screen comments',
        description:
          'Returns comments written on the page in the browser that are still open. ' +
          'Each comment has the source location (file:line:column, inherited), selector hint, page URL, body, status and id. ' +
          'Comments made on React apps without the build plugin also carry an optional component field (name, definition and call-site positions, owner chain, and location precision; line-unverified means the line is approximate). ' +
          'To apply a comment, open the source at the reported location (or the component definition when the element location is approximate), make the change the body asks for, then call mark_comments_resolved with its id.',
        outputSchema: z.object({ comments: z.array(ScreenCommentSchema) }),
        annotations: { readOnlyHint: true },
      },
      () => jsonResult({ comments: commentStore.listOpen() }),
    );

    server.registerTool(
      'mark_comments_resolved',
      {
        title: 'Mark screen comments as resolved',
        description:
          'Marks the given comment ids as resolved so they no longer appear in list_comments. ' +
          'Call it only after the requested change has been applied to the source file.',
        inputSchema: z.object({ ids: z.array(z.string()).min(1) }),
        outputSchema: z.object({ resolved: z.array(z.string()), notFound: z.array(z.string()) }),
        annotations: { idempotentHint: true },
      },
      ({ ids }) => jsonResult(commentStore.markResolved(ids)),
    );

    server.registerTool(
      'list_pending_content_changes',
      {
        title: 'List pending text and element removal changes',
        description:
          'Returns text edits (kind: "text") and element removal requests (kind: "remove") made in the browser that are not yet applied to source. ' +
          'Text entries include before, after, and word-level diff; removal entries include tag and textPreview. ' +
          'Text may come from JSX literals, props, constants, or i18n keys — inspect the source to decide where to apply the change. ' +
          'Changes whose source is in a protected area carry a warning field; confirm with the user before editing the original.' +
          ' An optional viewport ({width, breakpoint}) records the window.innerWidth (px) and default breakpoint bucket (mobile <768, tablet <1024, desktop >=1024) at edit time.',
        outputSchema: z.object({ changes: z.array(PendingContentChangeSchema) }),
        annotations: { readOnlyHint: true },
      },
      () => jsonResult({ changes: contentStore.listPending().map(withProtectionWarning) }),
    );

    server.registerTool(
      'mark_content_changes_applied',
      {
        title: 'Mark content changes as applied',
        description:
          'Marks the given content change ids as applied so they no longer appear in list_pending_content_changes.',
        inputSchema: z.object({ ids: z.array(z.string()).min(1) }),
        outputSchema: z.object({ applied: z.array(z.string()), notFound: z.array(z.string()) }),
        annotations: { idempotentHint: true },
      },
      ({ ids }) => jsonResult(contentStore.markApplied(ids)),
    );

    return server;
  };
}
