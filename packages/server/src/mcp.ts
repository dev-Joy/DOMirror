import { createRequire } from 'node:module';
import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import type { CommentStore } from './comment-store.js';
import { ContentChangeStore } from './content-store.js';
import { DEFAULT_WAIT_SECONDS, HandoffHub, MAX_WAIT_SECONDS } from './handoff.js';
import { type PathResolutionResult, withResolvedPath } from './path-resolver.js';
import { withProtectionWarning } from './protection.js';
import {
  ChangeStatusSchema,
  CommentStatusSchema,
  ListedScreenCommentSchema,
  PendingChangeSchema,
  PendingContentChangeSchema,
} from './schema.js';
import { ScreenshotStore } from './screenshot-store.js';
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
  screenshotStore: ScreenshotStore = new ScreenshotStore(),
  handoff: HandoffHub = new HandoffHub(),
  cwd: string = process.cwd(),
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
          'Changes whose source is in a protected area carry a warning field: when warning.reason === "node_modules" (external library component, also signaled by source.origin === "node_modules" and optional source.externalPackage), do not edit files under node_modules — apply a project-internal CSS override instead; when warning.reason === "pattern" (internal design system / shared component), confirm with the user before editing the original.' +
          ' An optional cssContext ({documentLayers, winningLayer, winningUnlayered, winningImportant}) describes the document @layer declaration order and winning rule context for the property — place layered overrides in the last @layer (e.g. domirror-override) and unlayered overrides in an unlayered stylesheet imported last.' +
          ' An optional instanceCount ({count, capped}) is how many instances of the same component were rendered on the page when the change was recorded — editing the shared component changes all of them; capped=true means the scan limit was reached (read as N+).' +
          ' An optional styleProps ({variant, size, className}) provides whitelisted style-conditional props context from the selected component so you can decide whether to edit only a specific prop branch.' +
          ' An optional token ({name, value}) indicates that after references a CSS custom property token (var(--name)) along with its resolved value at edit time — apply the token reference rather than hardcoding the literal resolved value.' +
          ' An optional viewport ({width, breakpoint}) records the window.innerWidth (px) and default breakpoint bucket (mobile <768, tablet <1024, desktop >=1024) at edit time — use it to decide whether to place the change inside a matching media query (prefer the project\'s own breakpoints over the default thresholds).' +
          ' An optional pseudoState (":hover" | ":focus" | ":focus-visible" | ":active") indicates the change targets that pseudo-class state rather than the base style — apply it to the corresponding pseudo-class rule (e.g. :hover, :focus, :focus-visible, :active) instead of the default rule.' +
          ' An optional source.precision tells how the location was obtained: absent = build plugin location (exact); "exact" = React runtime location with a confirmed line; "line-unverified" = React runtime estimate whose line may be off by tens of lines — confirm by file, component name and selectorHint before editing.' +
          ' When hasScreenshot is true, call get_screenshot with the change id to inspect the cropped element image.' +
          ' When resolvedFile is present and source.file does not exist in the current working directory, prefer opening resolvedFile (absolute path). When resolvedFileCandidates is present, multiple matching projects were found — confirm the target project before editing.' +
          ' For text edits and element removal changes, use list_pending_content_changes.',
        outputSchema: z.object({ changes: z.array(PendingChangeSchema) }),
        annotations: { readOnlyHint: true },
      },
      () => {
        const pathCache = new Map<string, PathResolutionResult>();
        return jsonResult({
          changes: store.listPending().map((item) => {
            const withWarning = withProtectionWarning(item);
            const withPath = withResolvedPath(withWarning, cwd, pathCache);
            return screenshotStore.has(item.id, 'change') ? { ...withPath, hasScreenshot: true } : withPath;
          }),
        });
      },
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
      ({ ids }) => {
        const result = store.markApplied(ids);
        if (result.applied.length > 0) screenshotStore.deleteMany(result.applied);
        return jsonResult(result);
      },
    );

    server.registerTool(
      'list_comments',
      {
        title: 'List open screen comments',
        description:
          'Returns comments written on the page in the browser that are still open. ' +
          'Each comment has the source location (file:line:column, inherited), selector hint, page URL, body, status and id. ' +
          'Comments made on React apps without the build plugin also carry an optional component field (name, definition and call-site positions, owner chain, and location precision; line-unverified means the line is approximate). ' +
          'When hasScreenshot is true, call get_screenshot with the comment id to inspect the cropped element image. ' +
          'When resolvedFile is present and source.file does not exist in the current working directory, prefer opening resolvedFile (absolute path). When resolvedFileCandidates is present, multiple matching projects were found — confirm the target project before editing. ' +
          'To apply a comment, open the source at the reported location (or the component definition when the element location is approximate), make the change the body asks for, then call mark_comments_resolved with its id.',
        outputSchema: z.object({ comments: z.array(ListedScreenCommentSchema) }),
        annotations: { readOnlyHint: true },
      },
      () => {
        const pathCache = new Map<string, PathResolutionResult>();
        return jsonResult({
          comments: commentStore.listOpen().map((item) => {
            const withPath = withResolvedPath(item, cwd, pathCache);
            return screenshotStore.has(item.id, 'comment') ? { ...withPath, hasScreenshot: true } : withPath;
          }),
        });
      },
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
      ({ ids }) => {
        const result = commentStore.markResolved(ids);
        if (result.resolved.length > 0) screenshotStore.deleteMany(result.resolved);
        return jsonResult(result);
      },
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
          ' An optional viewport ({width, breakpoint}) records the window.innerWidth (px) and default breakpoint bucket (mobile <768, tablet <1024, desktop >=1024) at edit time.' +
          ' When hasScreenshot is true, call get_screenshot with the content change id to inspect the cropped element image.' +
          ' When resolvedFile is present and source.file does not exist in the current working directory, prefer opening resolvedFile (absolute path). When resolvedFileCandidates is present, multiple matching projects were found — confirm the target project before editing.',
        outputSchema: z.object({ changes: z.array(PendingContentChangeSchema) }),
        annotations: { readOnlyHint: true },
      },
      () => {
        const pathCache = new Map<string, PathResolutionResult>();
        return jsonResult({
          changes: contentStore.listPending().map((item) => {
            const withWarning = withProtectionWarning(item);
            const withPath = withResolvedPath(withWarning, cwd, pathCache);
            return screenshotStore.has(item.id, 'content_change') ? { ...withPath, hasScreenshot: true } : withPath;
          }),
        });
      },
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
      ({ ids }) => {
        const result = contentStore.markApplied(ids);
        if (result.applied.length > 0) screenshotStore.deleteMany(result.applied);
        return jsonResult(result);
      },
    );

    server.registerTool(
      'get_screenshot',
      {
        title: 'Get element screenshot',
        description:
          'Retrieve a cropped element screenshot captured for a specific style change, comment, or content change ID.',
        inputSchema: z.object({
          targetId: z.string().min(1).describe('ID of the style change, comment, or content change'),
          targetType: z
            .enum(['change', 'comment', 'content_change'])
            .optional()
            .describe('Optional target type filter to disambiguate or verify'),
        }),
        annotations: { readOnlyHint: true },
      },
      ({ targetId, targetType }) => {
        const shot = screenshotStore.get(targetId, targetType);
        if (!shot) {
          return {
            content: [
              {
                type: 'text' as const,
                text: JSON.stringify({
                  found: false,
                  targetId,
                  message: 'No screenshot found for the given targetId.',
                }),
              },
            ],
            isError: false,
          };
        }

        return {
          content: [
            {
              type: 'image' as const,
              data: shot.dataBase64,
              mimeType: shot.mimeType,
            },
            {
              type: 'text' as const,
              text: JSON.stringify({
                found: true,
                targetId: shot.targetId,
                targetType: shot.targetType,
                mimeType: shot.mimeType,
                width: shot.width,
                height: shot.height,
                byteLength: shot.byteLength,
                url: shot.url,
                capturedAt: shot.capturedAt,
              }),
            },
          ],
        };
      },
    );

    server.registerTool(
      'set_status',
      {
        title: 'Set status of style changes, content changes, or comments',
        description:
          'Updates the processing status of style changes, content changes, or screen comments. ' +
          'Mark items as "in_progress" when starting work to prevent duplicate processing by other agents, ' +
          '"applied" (style/content) or "resolved" (comment) when finished, ' +
          'and revert to "pending" or "open" if abandoning the work.',
        inputSchema: z.discriminatedUnion('kind', [
          z.object({ kind: z.literal('style'), ids: z.array(z.string()).min(1), status: ChangeStatusSchema }),
          z.object({ kind: z.literal('content'), ids: z.array(z.string()).min(1), status: ChangeStatusSchema }),
          z.object({ kind: z.literal('comment'), ids: z.array(z.string()).min(1), status: CommentStatusSchema }),
        ]),
        outputSchema: z.object({ updated: z.array(z.string()), notFound: z.array(z.string()) }),
        annotations: { idempotentHint: true },
      },
      (input) => {
        const result =
          input.kind === 'style'
            ? store.setStatus(input.ids, input.status)
            : input.kind === 'content'
              ? contentStore.setStatus(input.ids, input.status)
              : commentStore.setStatus(input.ids, input.status);
        if ((input.status === 'applied' || input.status === 'resolved') && result.updated.length > 0) {
          screenshotStore.deleteMany(result.updated);
        }
        return jsonResult(result);
      },
    );

    server.registerTool(
      'wait_for_handoff',
      {
        title: 'Wait for browser handoff or new pending items',
        description:
          'Waits until the user clicks "Send to Agent" (style/content changes), new open comments arrive, or timeoutSeconds elapses. ' +
          'Pass the previous cursor as "after" to catch events published between calls without missing a handoff.',
        inputSchema: z.object({
          timeoutSeconds: z.number().int().min(1).max(MAX_WAIT_SECONDS).optional(),
          after: z.number().int().min(0).optional(),
        }),
        outputSchema: z.object({
          reason: z.enum(['handoff', 'new_items', 'timeout']),
          cursor: z.number().int(),
          batch: z.object({
            changes: z.number().int(),
            contentChanges: z.number().int(),
            comments: z.number().int(),
          }),
          pending: z.object({
            changes: z.number().int(),
            contentChanges: z.number().int(),
            comments: z.number().int(),
          }),
          truncated: z.boolean(),
        }),
        annotations: { readOnlyHint: true },
      },
      async ({ timeoutSeconds, after }, ctx) => {
        const waited = await handoff.wait({
          timeoutMs: (timeoutSeconds ?? DEFAULT_WAIT_SECONDS) * 1000,
          after,
          signal: ctx.mcpReq.signal,
        });
        return jsonResult({
          reason: waited.reason,
          cursor: waited.cursor,
          batch: waited.batch,
          pending: {
            changes: store.pendingCount(),
            contentChanges: contentStore.pendingCount(),
            comments: commentStore.listOpen().length,
          },
          truncated: waited.truncated,
        });
      },
    );

    return server;
  };
}
