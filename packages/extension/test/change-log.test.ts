import { describe, expect, it } from 'vitest';
import {
  changeKey,
  diffLog,
  markStale,
  mergeLoaded,
  recordChange,
  removeChange,
  originalValue,
  restoreStale,
  sendable,
  settleSent,
  type LocalChange,
} from '../src/change-log.js';

const SOURCE = { file: 'src/App.tsx', line: 12, column: 5, inherited: false };

function change(overrides: Partial<LocalChange> = {}): LocalChange {
  return {
    id: 'id-1',
    source: SOURCE,
    selectorHint: 'h1.title',
    property: 'padding-top',
    before: { authored: '8px', computed: '8px' },
    after: '12px',
    pageUrl: 'http://127.0.0.1:5173/',
    createdAt: '2026-11-16T00:00:00.000Z',
    stale: false,
    ...overrides,
  };
}

describe('changeKey', () => {
  it('소스 위치·선택자 요약·속성이 같으면 같은 키', () => {
    expect(changeKey(change())).toBe(changeKey(change({ id: 'other', after: '20px' })));
    expect(changeKey(change())).not.toBe(changeKey(change({ property: 'padding-left' })));
    expect(changeKey(change())).not.toBe(changeKey(change({ source: { ...SOURCE, line: 13 } })));
    expect(changeKey(change({ source: null }))).not.toBe(changeKey(change()));
  });

  it('요소 자신의 위치면 선택자 요약(class)과 무관하게 위치·속성 1개 키 (E-2·R-1)', () => {
    expect(changeKey(change({ selectorHint: 'li.item' }))).toBe(changeKey(change({ selectorHint: 'li.item.active' })));
  });

  it('조상 위치·위치 없음이면 선택자 요약으로 서로 다른 요소를 구분한다', () => {
    const inherited = { ...SOURCE, inherited: true };
    expect(changeKey(change({ source: inherited, selectorHint: 'span' }))).not.toBe(
      changeKey(change({ source: inherited, selectorHint: 'em' })),
    );
    expect(changeKey(change({ source: null, selectorHint: 'span' }))).not.toBe(changeKey(change({ source: null, selectorHint: 'em' })));
    // 같은 위치라도 요소 자신의 위치(조상)와 그 위치를 물려받은 자손은 다른 요소다.
    expect(changeKey(change({ source: inherited }))).not.toBe(changeKey(change()));
  });
});

describe('R-1 회귀: 같은 소스 위치의 class 차이', () => {
  const VUE = { file: 'src/App.vue', line: 5, column: 7, inherited: false };

  it('li.item=10px, li.item.active=20px 편집은 같은 파일:라인·속성 1건으로 합친다', () => {
    let log = recordChange([], change({ source: VUE, selectorHint: 'li.item', before: { authored: null, computed: '0px' }, after: '10px' }), true);
    log = recordChange(
      log,
      change({ id: 'id-2', source: VUE, selectorHint: 'li.item.active', before: { authored: null, computed: '0px' }, after: '20px' }),
      true,
    );
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ id: 'id-1', before: { authored: null, computed: '0px' }, after: '20px' });
  });

  it('편집 20 → 앱이 class 추가 → 편집 30이면 [10→30] 1건, 되돌리면 내역 0건', () => {
    let log = recordChange([], change({ source: VUE, selectorHint: 'li.item', before: { authored: '10px', computed: '10px' }, after: '20px' }), true);
    log = recordChange(
      log,
      change({ id: 'id-2', source: VUE, selectorHint: 'li.item.active', before: { authored: '20px', computed: '20px' }, after: '30px' }),
      true,
    );
    expect(log.map((c) => `${c.before.authored}→${c.after}`)).toEqual(['10px→30px']);
    expect(removeChange(log, log[0].id)).toEqual([]);
  });
});

describe('recordChange', () => {
  it('연속 편집은 최초 before·id·createdAt과 최종 after 1건으로 합친다 (FR-7·AC-6)', () => {
    let log = recordChange([], change(), true);
    log = recordChange(
      log,
      change({ id: 'id-2', before: { authored: '12px', computed: '12px' }, after: '16px', createdAt: '2026-11-16T00:00:05.000Z' }),
      true,
    );
    expect(log).toEqual([change({ after: '16px' })]);
  });

  it('active=false(그 key에 원래 값과 다른 요소가 없음)이면 그 key 항목을 제거한다', () => {
    let log = recordChange([], change(), true);
    log = recordChange(log, change({ id: 'id-2', before: { authored: '12px', computed: '12px' }, after: ' 8px ' }), false);
    expect(log).toEqual([]);
  });

  it('after가 최초 before와 같아도 active=true면 항목을 유지한다 (D-2)', () => {
    let log = recordChange([], change({ before: { authored: null, computed: '16px' }, after: '20px' }), true);
    log = recordChange(log, change({ id: 'id-2', before: { authored: null, computed: '8px' }, after: '16px' }), true);
    expect(log).toEqual([change({ before: { authored: null, computed: '16px' }, after: '16px' })]);
  });

  it('다른 속성·요소는 별도 항목으로 쌓인다', () => {
    let log = recordChange([], change(), true);
    log = recordChange(log, change({ id: 'id-2', property: 'color', before: { authored: null, computed: 'rgb(0, 0, 0)' }, after: 'red' }), true);
    expect(log.map((c) => c.id)).toEqual(['id-1', 'id-2']);
  });

  it('복원된(stale) 항목을 다시 편집하면 원래 before를 유지하고 stale을 해제한다 (E-6)', () => {
    const log = recordChange([change({ stale: true })], change({ id: 'id-2', before: { authored: null, computed: '8px' }, after: '20px' }), true);
    expect(log).toEqual([change({ after: '20px', stale: false })]);
  });

  it('입력 배열을 바꾸지 않는다', () => {
    const log = Object.freeze([change()]) as readonly LocalChange[];
    expect(() => recordChange(log, change({ id: 'id-2', after: '30px' }), true)).not.toThrow();
    expect(log[0].after).toBe('12px');
  });

  it('병합 시 최신 styleProps를 갱신한다 (INT-016)', () => {
    let log = recordChange([], change({ styleProps: { variant: 'primary' } }), true);
    log = recordChange(log, change({ id: 'id-2', after: '20px', styleProps: { variant: 'danger', size: 'lg' } }), true);
    expect(log).toHaveLength(1);
    expect(log[0].styleProps).toEqual({ variant: 'danger', size: 'lg' });
  });

  it('토큰 → 리터럴 재편집 시 token을 제거하고 최초 before를 유지한다 (INT-018 AC-4)', () => {
    let log = recordChange(
      [],
      change({
        property: 'color',
        before: { authored: 'var(--text-base)', computed: 'rgb(0, 0, 0)' },
        after: 'var(--color-primary)',
        token: { name: '--color-primary', value: '#3b82f6' },
      }),
      true,
    );
    log = recordChange(
      log,
      change({
        id: 'id-2',
        property: 'color',
        before: { authored: 'var(--color-primary)', computed: 'rgb(59, 130, 246)' },
        after: '#111111',
      }),
      true,
    );
    expect(log).toHaveLength(1);
    expect(log[0].after).toBe('#111111');
    expect(log[0].before).toEqual({ authored: 'var(--text-base)', computed: 'rgb(0, 0, 0)' });
    expect(log[0]).not.toHaveProperty('token');
  });

  it('리터럴 → 토큰, 토큰 A → 토큰 B 재편집 시 token을 새 값으로 교체한다 (INT-018 AC-4)', () => {
    let log = recordChange([], change({ property: 'color', after: '#111111' }), true);
    log = recordChange(
      log,
      change({ id: 'id-2', property: 'color', after: 'var(--color-primary)', token: { name: '--color-primary', value: '#3b82f6' } }),
      true,
    );
    expect(log).toHaveLength(1);
    expect(log[0].token).toEqual({ name: '--color-primary', value: '#3b82f6' });

    log = recordChange(
      log,
      change({ id: 'id-3', property: 'color', after: 'var(--color-danger)', token: { name: '--color-danger', value: '#ef4444' } }),
      true,
    );
    expect(log).toHaveLength(1);
    expect(log[0].after).toBe('var(--color-danger)');
    expect(log[0].token).toEqual({ name: '--color-danger', value: '#ef4444' });
  });
});

describe('originalValue', () => {
  it('작성 원문이 없으면 계산값을 원래 값으로 본다(trim)', () => {
    expect(originalValue({ before: { authored: null, computed: '0px' } })).toBe('0px');
    expect(originalValue({ before: { authored: ' 8px ', computed: '9px' } })).toBe('8px');
  });
});

describe('removeChange', () => {
  it('지정한 항목만 제거한다 (FR-8)', () => {
    const log = [change(), change({ id: 'id-2', property: 'color' })];
    expect(removeChange(log, 'id-1').map((c) => c.id)).toEqual(['id-2']);
    expect(removeChange(log, 'none')).toHaveLength(2);
  });
});

describe('sendable', () => {
  it('source가 null인 항목은 전송에서 제외하고 stale 필드를 뺀다 (E-1)', () => {
    const log = [change(), change({ id: 'id-2', source: null, selectorHint: 'body' }), change({ id: 'id-3', property: 'color', stale: true })];
    const out = sendable(log);
    expect(out.map((c) => c.id)).toEqual(['id-1', 'id-3']);
    for (const c of out) expect(c).not.toHaveProperty('stale');
    expect(out[0]).toEqual({
      id: 'id-1',
      source: SOURCE,
      selectorHint: 'h1.title',
      property: 'padding-top',
      before: { authored: '8px', computed: '8px' },
      after: '12px',
      pageUrl: 'http://127.0.0.1:5173/',
      createdAt: '2026-11-16T00:00:00.000Z',
    });
  });

  it('프롬프트용 component(로컬 전용)는 전송 계약에 넣지 않는다 (FR-10·NFR-2)', () => {
    const log = [
      change({
        component: {
          name: 'Card',
          definition: { file: 'src/components/Card.tsx', line: 12, column: 5, precision: 'line-unverified' },
          via: 'fiber',
        },
      }),
    ];
    const out = sendable(log);
    expect(out).toHaveLength(1);
    expect(out[0]).not.toHaveProperty('component');
  });

  it('source.precision은 전송에 남기고 fallbackFrom(로컬 전용)은 뺀다 (INT-013 AC-3)', () => {
    const runtimeSource = { file: 'src/Card.tsx', line: 10, column: 25, inherited: true, precision: 'line-unverified' as const };
    const log = [
      change({ source: runtimeSource, fallbackFrom: 'MuiTypographyRoot' }),
      change({ id: 'id-2', source: null, fallbackFrom: 'MuiTypographyRoot' }),
    ];
    const out = sendable(log);
    expect(out.map((c) => c.id)).toEqual(['id-1']);
    expect(out[0].source).toEqual(runtimeSource);
    expect(out[0]).not.toHaveProperty('fallbackFrom');
  });

  it('instanceCount는 전송 계약에 남기고 props 관련 필드는 없다 (INT-012 FR-8·AC-7)', () => {
    const log = [change({ instanceCount: { count: 4, capped: false } }), change({ id: 'id-2', property: 'color' })];
    const out = sendable(log);
    expect(out[0].instanceCount).toEqual({ count: 4, capped: false });
    expect(out[1]).not.toHaveProperty('instanceCount');
    for (const c of out) expect(c).not.toHaveProperty('props');
    expect(JSON.stringify(out)).not.toContain('props');
  });

  it('styleProps는 설정된 항목만 전송 계약에 보존하고 미설정 항목은 생략한다 (INT-016)', () => {
    const log = [
      change({ styleProps: { variant: 'primary', className: 'btn' } }),
      change({ id: 'id-2', property: 'color' }),
    ];
    const out = sendable(log);
    expect(out[0].styleProps).toEqual({ variant: 'primary', className: 'btn' });
    expect(out[1]).not.toHaveProperty('styleProps');
  });

  it('token은 전송 계약에 그대로 유지하고 미설정 항목은 생략한다 (INT-018 AC-5)', () => {
    const log = [
      change({ property: 'color', after: 'var(--color-primary)', token: { name: '--color-primary', value: '#3b82f6' } }),
      change({ id: 'id-2', property: 'padding-top' }),
    ];
    const out = sendable(log);
    expect(out[0].token).toEqual({ name: '--color-primary', value: '#3b82f6' });
    expect(out[1]).not.toHaveProperty('token');
  });
});

describe('settleSent', () => {
  it('보낸 항목을 빼고 위치 없는 항목은 남긴다 (E-1·E-4)', () => {
    const log = [change(), change({ id: 'id-2', source: null }), change({ id: 'id-3', property: 'color' })];
    expect(settleSent(log, sendable(log)).map((c) => c.id)).toEqual(['id-2']);
  });

  it('전송 실패 시(호출하지 않으면) 목록은 그대로다', () => {
    const log = [change()];
    expect(settleSent(log, [])).toEqual(log);
  });

  it('복원(stale) 항목도 보낸 그대로면 빠진다 (E-6)', () => {
    const log = [change({ stale: true })];
    expect(settleSent(log, sendable(log))).toEqual([]);
  });

  it('로그에 없는 보낸 항목은 무시한다(보정 항목을 만들지 않는다)', () => {
    expect(settleSent([], sendable([change()]))).toEqual([]);
  });

  it('불러오기 병합으로 id가 바뀐 같은 key 항목은 after가 같으면 뺀다 (mergeLoaded)', () => {
    const cur = change({ id: 'cur' });
    const sent = sendable([cur]);
    const { log } = mergeLoaded([change({ id: 'old', stale: true, after: '9px' })], [cur]);
    expect(log.map((c) => c.id)).toEqual(['old']);
    expect(settleSent(log, sent)).toEqual([]);
  });

  it('after가 보낸 값과 다른 항목은 id·before 그대로 남긴다 (E-4)', () => {
    const log = [change()];
    const sent = sendable(log);
    const edited = [{ ...log[0], after: '30px' }];
    expect(settleSent(edited, sent)).toEqual(edited);
  });
});

describe('markStale (E-6·R-4)', () => {
  it('분리된 요소의 key 항목만 stale로 바꾸고, 바뀐 것이 없으면 같은 배열을 돌려준다', () => {
    const log = [change(), change({ id: 'id-2', property: 'color' })];
    const next = markStale(log, new Set([changeKey(log[0])]));
    expect(next.map((c) => c.stale)).toEqual([true, false]);
    expect(next[1]).toBe(log[1]);
    expect(markStale(log, new Set())).toBe(log);
    expect(markStale(next, new Set([changeKey(log[0])]))).toBe(next);
  });
});

describe('mergeLoaded', () => {
  it('복원 항목 앞, 불러오기 전 편집 뒤. 같은 key는 복원 항목의 id·before에 현재 after를 얹는다', () => {
    const restored = [change({ id: 'old', stale: true, before: { authored: '8px', computed: '8px' }, after: '12px' }), change({ id: 'other', property: 'color', stale: true })];
    const current = [change({ id: 'cur', before: { authored: null, computed: '8px' }, after: '20px' }), change({ id: 'new', property: 'width' })];
    const { log, dirty, removed } = mergeLoaded(restored, current);
    expect(log.map((c) => [c.id, c.after, c.stale])).toEqual([
      ['old', '20px', false],
      ['other', '12px', true],
      ['new', '12px', false],
    ]);
    expect(log[0].before).toEqual({ authored: '8px', computed: '8px' });
    expect([...dirty].sort()).toEqual(['new', 'old']);
    expect([...removed]).toEqual(['cur']);
  });

  it('같은 id는 현재 항목이 우선하고 지우지 않는다', () => {
    const { log, removed } = mergeLoaded([change({ stale: true })], [change({ after: '30px' })]);
    expect(log).toEqual([change({ after: '30px' })]);
    expect(removed.size).toBe(0);
  });
});

describe('diffLog', () => {
  it('새로 생기거나 바뀐 id와 사라진 id를 구한다', () => {
    const a = change();
    const b = change({ id: 'id-2' });
    const { dirty, removed } = diffLog([a, b], [a, { ...b, after: '1px' }, change({ id: 'id-3' })]);
    expect([...dirty]).toEqual(['id-2', 'id-3']);
    expect([...removed]).toEqual([]);
    expect([...diffLog([a, b], [b]).removed]).toEqual(['id-1']);
  });
});

describe('restoreStale', () => {
  it('저장소 항목을 stale로 표시하고 형태가 깨진 값은 버리며 styleProps를 제거한다 (E-6·INT-016)', () => {
    const restored = restoreStale([
      change({ styleProps: { variant: 'primary' } }),
      { id: 1 },
      null,
      'x',
      change({ id: 'id-2', source: null }),
    ]);
    expect(restored).toEqual([change({ stale: true }), change({ id: 'id-2', source: null, stale: true })]);
    expect(restored[0]).not.toHaveProperty('styleProps');
  });

  it('저장소 절대경로 항목을 복원 시 정규화해 메모리 상대경로 항목과 중복 키 없이 1건으로 병합한다 (INT-017 AC-7)', () => {
    const storedAbs = change({
      id: 'stored-abs',
      source: { file: '/Users/dev/project/src/App.tsx', line: 12, column: 5, inherited: false },
      before: { authored: '8px', computed: '8px' },
      after: '10px',
      component: {
        name: 'App',
        definition: { file: '/Users/dev/project/src/App.tsx', line: 10, column: 1, precision: 'exact' },
        callSite: { file: '/Users/dev/project/src/main.tsx', line: 5, column: 3, precision: 'exact' },
        via: 'fiber',
      },
    });
    const restored = restoreStale([storedAbs]);
    expect(restored[0].source?.file).toBe('src/App.tsx');
    expect(restored[0].component?.definition?.file).toBe('src/App.tsx');
    expect(restored[0].component?.callSite?.file).toBe('src/main.tsx');

    const currentRel = change({
      id: 'mem-rel',
      source: { file: 'src/App.tsx', line: 12, column: 5, inherited: false },
      after: '20px',
    });
    const { log, dirty, removed } = mergeLoaded(restored, [currentRel]);
    expect(log).toHaveLength(1);
    expect(log[0].id).toBe('stored-abs');
    expect(log[0].after).toBe('20px');
    expect(log[0].stale).toBe(false);
    expect([...dirty]).toEqual(['stored-abs']);
    expect([...removed]).toEqual(['mem-rel']);
  });

  it('root가 주어지면 /src/가 없는 저장소 절대경로도 root 기준으로 정규화한다 (INT-017 AC-7)', () => {
    const storedAbs = change({
      id: 'stored-pages',
      source: { file: '/Users/dev/project/pages/Home.tsx', line: 7, column: 2, inherited: false },
      component: {
        name: 'Home',
        definition: { file: '/Users/dev/project/pages/Home.tsx', line: 1, column: 1, precision: 'exact' },
        via: 'fiber',
      },
    });
    const restored = restoreStale([storedAbs], '/Users/dev/project');
    expect(restored[0].source?.file).toBe('pages/Home.tsx');
    expect(restored[0].component?.definition?.file).toBe('pages/Home.tsx');
  });

  it('손상된 component가 있어도 예외 없이 복원하고 무효 component 필드를 제거하며 source.file은 정규화한다', () => {
    const withBrokenDef = {
      ...change({
        id: 'broken-def',
        source: { file: '/Users/dev/project/src/App.tsx', line: 12, column: 5, inherited: false },
      }),
      component: { name: 'App', definition: { file: 123 } },
    };
    const withNonObject = {
      ...change({
        id: 'broken-str',
        source: { file: '/Users/dev/project/pages/Home.tsx', line: 7, column: 2, inherited: false },
      }),
      component: 'broken',
    };

    const restored = restoreStale([withBrokenDef, withNonObject], '/Users/dev/project');
    expect(restored).toHaveLength(2);
    expect(restored[0].id).toBe('broken-def');
    expect(restored[0].source?.file).toBe('src/App.tsx');
    expect(restored[0].stale).toBe(true);
    expect(restored[0]).not.toHaveProperty('component');
    expect(restored[1].id).toBe('broken-str');
    expect(restored[1].source?.file).toBe('pages/Home.tsx');
    expect(restored[1].stale).toBe(true);
    expect(restored[1]).not.toHaveProperty('component');
  });

  it('token 복원: 정상·빈 해석값은 유지하고 잘못된 형태는 제거하며 구버전 항목은 그대로 복원한다 (INT-018 AC-5)', () => {
    const valid = change({
      id: 'tok-valid',
      after: 'var(--color-primary)',
      token: { name: '--color-primary', value: '#3b82f6' },
    });
    const emptyVal = change({
      id: 'tok-empty',
      after: 'var(--missing, #fff)',
      token: { name: '--missing', value: '' },
    });
    const brokenName = { ...change({ id: 'tok-broken-name' }), token: { name: 'x', value: '#fff' } };
    const brokenVal = { ...change({ id: 'tok-broken-val' }), token: { name: '--x', value: 123 } };
    const legacy = change({ id: 'tok-legacy' });

    const restored = restoreStale([valid, emptyVal, brokenName, brokenVal, legacy]);
    expect(restored.map((c) => c.id)).toEqual(['tok-valid', 'tok-empty', 'tok-broken-name', 'tok-broken-val', 'tok-legacy']);
    expect(restored[0].token).toEqual({ name: '--color-primary', value: '#3b82f6' });
    expect(restored[1].token).toEqual({ name: '--missing', value: '' });
    expect(restored[2]).not.toHaveProperty('token');
    expect(restored[3]).not.toHaveProperty('token');
    expect(restored[4]).not.toHaveProperty('token');
  });

  it('viewport 복원: 정상은 유지, 손상된 값은 제거, 구버전(미포함)은 그대로 복원한다 (INT-022)', () => {
    const valid = change({ id: 'vp-valid', viewport: { width: 375, breakpoint: 'mobile' } });
    const brokenWidth = { ...change({ id: 'vp-bad-w' }), viewport: { width: -5, breakpoint: 'mobile' } };
    const brokenBp = { ...change({ id: 'vp-bad-bp' }), viewport: { width: 1200, breakpoint: 'wide' } };
    const legacy = change({ id: 'vp-legacy' });

    const restored = restoreStale([valid, brokenWidth, brokenBp, legacy]);
    expect(restored.map((c) => c.id)).toEqual(['vp-valid', 'vp-bad-w', 'vp-bad-bp', 'vp-legacy']);
    expect(restored[0].viewport).toEqual({ width: 375, breakpoint: 'mobile' });
    expect(restored[1]).not.toHaveProperty('viewport');
    expect(restored[2]).not.toHaveProperty('viewport');
    expect(restored[3]).not.toHaveProperty('viewport');
  });
});

describe('viewport 키 분리·병합·전송 (INT-022)', () => {
  it('changeKey: viewport가 없으면 기존과 동일하고 있으면 |@<breakpoint>를 덧붙인다', () => {
    expect(changeKey(change())).toBe('src/App.tsx:12:5|padding-top');
    expect(changeKey(change({ viewport: { width: 375, breakpoint: 'mobile' } }))).toBe(
      'src/App.tsx:12:5|padding-top|@mobile',
    );
    expect(changeKey(change({ viewport: { width: 1440, breakpoint: 'desktop' } }))).toBe(
      'src/App.tsx:12:5|padding-top|@desktop',
    );
  });

  it('recordChange: 다른 breakpoint는 별개 항목으로 유지하고 같은 breakpoint 내 폭 변화는 병합하며 최초 width를 유지한다', () => {
    let log = recordChange([], change({ id: 'id-m1', after: '12px', viewport: { width: 375, breakpoint: 'mobile' } }), true);
    log = recordChange(log, change({ id: 'id-d1', after: '32px', viewport: { width: 1440, breakpoint: 'desktop' } }), true);
    expect(log).toHaveLength(2);

    log = recordChange(log, change({ id: 'id-m2', after: '16px', viewport: { width: 414, breakpoint: 'mobile' } }), true);
    expect(log).toHaveLength(2);
    expect(log[0]).toMatchObject({ id: 'id-m1', after: '16px', viewport: { width: 375, breakpoint: 'mobile' } });
    expect(log[1]).toMatchObject({ id: 'id-d1', after: '32px', viewport: { width: 1440, breakpoint: 'desktop' } });
  });

  it('sendable: viewport가 설정된 항목은 보존하고 미설정 항목은 생략한다', () => {
    const log = [
      change({ id: 'id-1', viewport: { width: 820, breakpoint: 'tablet' } }),
      change({ id: 'id-2', property: 'color' }),
    ];
    const out = sendable(log);
    expect(out[0].viewport).toEqual({ width: 820, breakpoint: 'tablet' });
    expect(out[1]).not.toHaveProperty('viewport');
  });
});

describe('pseudoState 키 분리·복원 검증·전송 (INT-024 FR-6·E-8)', () => {
  it('changeKey: pseudoState 없으면 기존 키와 동일하고, 있으면 |<pseudoState>를 덧붙인다', () => {
    expect(changeKey(change())).toBe('src/App.tsx:12:5|padding-top');
    expect(changeKey(change({ pseudoState: ':hover' }))).toBe('src/App.tsx:12:5|padding-top|:hover');
    expect(changeKey(change({ viewport: { width: 375, breakpoint: 'mobile' }, pseudoState: ':focus-visible' }))).toBe(
      'src/App.tsx:12:5|padding-top|@mobile|:focus-visible',
    );
  });

  it('recordChange: 같은 요소·속성의 기본 상태와 :hover 편집은 독립 항목으로 유지된다', () => {
    let log = recordChange([], change({ id: 'base-1', after: '12px' }), true);
    log = recordChange(log, change({ id: 'hover-1', after: '20px', pseudoState: ':hover' }), true);
    expect(log).toHaveLength(2);
    expect(log[0]).toMatchObject({ id: 'base-1', after: '12px' });
    expect(log[1]).toMatchObject({ id: 'hover-1', after: '20px', pseudoState: ':hover' });

    log = recordChange(log, change({ id: 'hover-2', after: '24px', pseudoState: ':hover' }), true);
    expect(log).toHaveLength(2);
    expect(log[1]).toMatchObject({ id: 'hover-1', after: '24px', pseudoState: ':hover' });
  });

  it('restoreStale: 유효 pseudoState와 미포함 구버전 항목은 통과하고 비허용 pseudoState는 거부한다 (E-8)', () => {
    const valid = change({ id: 'ps-ok', pseudoState: ':active' });
    const legacy = change({ id: 'ps-legacy' });
    const invalid = { ...change({ id: 'ps-bad' }), pseudoState: ':visited' };

    const restored = restoreStale([valid, legacy, invalid]);
    expect(restored.map((c) => c.id)).toEqual(['ps-ok', 'ps-legacy']);
    expect(restored[0].pseudoState).toBe(':active');
    expect(restored[1]).not.toHaveProperty('pseudoState');
  });

  it('sendable: pseudoState를 보존하고 미설정 항목은 생략한다', () => {
    const out = sendable([change({ id: 'id-1', pseudoState: ':hover' }), change({ id: 'id-2', property: 'color' })]);
    expect(out[0].pseudoState).toBe(':hover');
    expect(out[1]).not.toHaveProperty('pseudoState');
  });
});

describe('외부 라이브러리 출처 및 cssContext 보존·복원 (AC-1·FR-1)', () => {
  it('sendable: source.origin·externalPackage·cssContext·before 레이어 메타를 보존하고 fallbackFrom은 제거한다', () => {
    const entry = change({
      id: 'ext-send-1',
      source: {
        file: 'src/Page.tsx',
        line: 20,
        column: 3,
        inherited: true,
        origin: 'node_modules',
        externalPackage: '@mui/material',
      },
      fallbackFrom: 'MuiButton',
      before: { authored: '#1976d2', computed: 'rgb(25, 118, 210)', layer: 'mui', unlayered: false },
      cssContext: {
        documentLayers: ['theme', 'base', 'mui'],
        winningLayer: 'mui',
        winningUnlayered: false,
      },
    });
    const [out] = sendable([entry]);
    expect(out.source.origin).toBe('node_modules');
    expect(out.source.externalPackage).toBe('@mui/material');
    expect(out.before).toEqual(entry.before);
    expect(out.cssContext).toEqual(entry.cssContext);
    expect(out).not.toHaveProperty('fallbackFrom');
  });

  it('restoreStale: 유효한 origin·externalPackage·cssContext는 보존하고 비정상 값은 정제한다', () => {
    const valid = change({
      id: 'ext-restore-ok',
      source: {
        file: 'src/Page.tsx',
        line: 10,
        column: 2,
        inherited: true,
        origin: 'node_modules',
        externalPackage: '@mui/material',
      },
      cssContext: {
        documentLayers: ['base', 'mui'],
        winningLayer: 'mui',
        winningUnlayered: false,
        winningImportant: true,
      },
    });
    const malformed = {
      ...change({
        id: 'ext-restore-bad',
        source: {
          file: 'src/Page.tsx',
          line: 11,
          column: 2,
          inherited: true,
          origin: 'invalid' as 'node_modules',
          externalPackage: '   ',
        },
      }),
      cssContext: { documentLayers: [''], winningLayer: null, winningUnlayered: 'yes' },
    };

    const restored = restoreStale([valid, malformed]);
    expect(restored).toHaveLength(2);
    expect(restored[0].source?.origin).toBe('node_modules');
    expect(restored[0].source?.externalPackage).toBe('@mui/material');
    expect(restored[0].cssContext).toEqual(valid.cssContext);

    expect(restored[1].source).not.toHaveProperty('origin');
    expect(restored[1].source).not.toHaveProperty('externalPackage');
    expect(restored[1]).not.toHaveProperty('cssContext');
  });
});
