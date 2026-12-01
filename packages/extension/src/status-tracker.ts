import type { ChangeStatus, StatusResponse } from '@domirror/shared';
import type { LocalComment } from './comment-log.js';

/** 서버 상태 폴링 간격(5초, FR-10·NFR-5). */
export const STATUS_POLL_INTERVAL_MS = 5_000;

export interface SentStatusSummary {
  pending: number;
  inProgress: number;
  applied: number;
}

/**
 * 이 탭 세션에서 보낸 변경 id 집합과 서버 `/status` 응답을 대조해
 * 상태별 건수를 집계하고, 서버에 없는 id(재시작 등, E-11)는 추적 대상에서 제거한다.
 */
export function reconcileSentChangeStatus(
  trackedIds: ReadonlySet<string>,
  status: Pick<StatusResponse, 'changes' | 'contentChanges'>,
): { nextIds: Set<string>; summary: SentStatusSummary } {
  const byId = new Map<string, ChangeStatus>();
  for (const item of status.changes) byId.set(item.id, item.status);
  for (const item of status.contentChanges) byId.set(item.id, item.status);

  const nextIds = new Set<string>();
  const summary: SentStatusSummary = { pending: 0, inProgress: 0, applied: 0 };

  for (const id of trackedIds) {
    const current = byId.get(id);
    if (!current) continue;
    nextIds.add(id);
    if (current === 'pending') summary.pending += 1;
    else if (current === 'in_progress') summary.inProgress += 1;
    else summary.applied += 1;
  }

  return { nextIds, summary };
}

/**
 * 헤드 요약 배지 문구(`처리 대기 n · 처리 중 n · 완료 n`).
 * 0건 항목은 생략하고, 전체 0건이거나 null이면 `null`을 반환한다(FR-11·§10 Q1).
 */
export function formatSentStatusSummary(summary: SentStatusSummary | null): string | null {
  if (!summary) return null;
  const parts: string[] = [];
  if (summary.pending > 0) parts.push(`처리 대기 ${summary.pending}`);
  if (summary.inProgress > 0) parts.push(`처리 중 ${summary.inProgress}`);
  if (summary.applied > 0) parts.push(`완료 ${summary.applied}`);
  return parts.length > 0 ? parts.join(' · ') : null;
}

/**
 * 추적 대상(보낸 변경·전송 완료 코멘트) 중 최종 상태(`applied`/`resolved`)가 아닌 항목이
 * 1건 이상이면 폴링을 계속한다(FR-10).
 */
export function shouldContinueStatusPoll(
  sentSummary: SentStatusSummary | null,
  comments: readonly Pick<LocalComment, 'send' | 'serverStatus'>[],
  trackedChangeCount = 0,
): boolean {
  if (sentSummary !== null) {
    if (sentSummary.pending > 0 || sentSummary.inProgress > 0) return true;
  } else if (trackedChangeCount > 0) {
    return true;
  }
  return comments.some((c) => c.send === 'sent' && c.serverStatus !== 'resolved');
}
