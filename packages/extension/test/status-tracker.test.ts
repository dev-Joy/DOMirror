import { describe, expect, it } from 'vitest';
import {
  formatSentStatusSummary,
  reconcileSentChangeStatus,
  shouldContinueStatusPoll,
} from '../src/status-tracker.js';

describe('status-tracker (INT-026 FR-10·FR-11)', () => {
  it('reconcileSentChangeStatus는 스타일·콘텐츠 변경 상태를 집계하고 서버에 없는 id를 제거한다 (E-11)', () => {
    const tracked = new Set(['chg-1', 'chg-2', 'cnt-1', 'gone-1']);
    const result = reconcileSentChangeStatus(tracked, {
      changes: [
        { id: 'chg-1', status: 'pending' },
        { id: 'chg-2', status: 'in_progress' },
        { id: 'other', status: 'applied' },
      ],
      contentChanges: [{ id: 'cnt-1', status: 'applied' }],
    });

    expect([...result.nextIds]).toEqual(['chg-1', 'chg-2', 'cnt-1']);
    expect(result.summary).toEqual({ pending: 1, inProgress: 1, applied: 1 });
  });

  it('formatSentStatusSummary는 0건 항목을 생략하고 전체 0건·null이면 null을 반환한다', () => {
    expect(formatSentStatusSummary(null)).toBeNull();
    expect(formatSentStatusSummary({ pending: 0, inProgress: 0, applied: 0 })).toBeNull();
    expect(formatSentStatusSummary({ pending: 2, inProgress: 0, applied: 0 })).toBe('처리 대기 2');
    expect(formatSentStatusSummary({ pending: 1, inProgress: 2, applied: 0 })).toBe('처리 대기 1 · 처리 중 2');
    expect(formatSentStatusSummary({ pending: 1, inProgress: 2, applied: 3 })).toBe('처리 대기 1 · 처리 중 2 · 완료 3');
    expect(formatSentStatusSummary({ pending: 0, inProgress: 0, applied: 4 })).toBe('완료 4');
  });

  it('shouldContinueStatusPoll은 미완료 항목이 있으면 true, 모두 완료·없음이면 false를 반환한다', () => {
    expect(shouldContinueStatusPoll(null, [])).toBe(false);
    expect(shouldContinueStatusPoll(null, [], 1)).toBe(true);
    expect(shouldContinueStatusPoll({ pending: 1, inProgress: 0, applied: 0 }, [])).toBe(true);
    expect(shouldContinueStatusPoll({ pending: 0, inProgress: 1, applied: 0 }, [])).toBe(true);
    expect(shouldContinueStatusPoll({ pending: 0, inProgress: 0, applied: 2 }, [])).toBe(false);
    expect(shouldContinueStatusPoll({ pending: 0, inProgress: 0, applied: 2 }, [{ send: 'sent', serverStatus: 'open' }])).toBe(true);
    expect(shouldContinueStatusPoll({ pending: 0, inProgress: 0, applied: 2 }, [{ send: 'sent', serverStatus: 'in_progress' }])).toBe(true);
    expect(shouldContinueStatusPoll({ pending: 0, inProgress: 0, applied: 2 }, [{ send: 'sent', serverStatus: 'resolved' }])).toBe(false);
    expect(shouldContinueStatusPoll(null, [{ send: 'failed' }])).toBe(false);
  });
});
