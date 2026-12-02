import { describe, expect, it } from 'vitest';
import {
  formatInstanceCount,
  formatRuntimeRef,
  isComponentRuntimeInfo,
  isInstanceCount,
  isRuntimeSourceRef,
  normalizeRuntimeInfo,
  normalizeRuntimeResult,
  normalizeRuntimeSourceRef,
  ownerChainText,
  precisionSuffix,
  runtimeChangeSource,
  runtimeSourceLocation,
  runtimeSourceRefOf,
} from '../src/runtime-format.js';

describe('formatRuntimeRef — 정확도 표시 (FR-5·AC-4)', () => {
  it('라인·컬럼이 있으면 파일:라인:컬럼', () => {
    expect(formatRuntimeRef({ file: 'src/App.tsx', line: 12, column: 5, precision: 'exact' })).toBe('src/App.tsx:12:5');
  });

  it('라인 미검증이면 `라인 미확인`을 덧붙인다', () => {
    expect(formatRuntimeRef({ file: 'src/App.tsx', line: 12, column: 5, precision: 'line-unverified' })).toBe(
      'src/App.tsx:12:5 (라인 미확인)',
    );
  });

  it('라인이 없으면 파일만 적고 컬럼만 있으면 쓰지 않는다', () => {
    expect(formatRuntimeRef({ file: 'src/App.tsx', precision: 'line-unverified' })).toBe('src/App.tsx (라인 미확인)');
    expect(formatRuntimeRef({ file: 'src/App.tsx', column: 5, precision: 'exact' })).toBe('src/App.tsx');
    expect(formatRuntimeRef({ file: 'src/App.tsx', line: 3, precision: 'exact' })).toBe('src/App.tsx:3');
  });
});

describe('runtimeSourceLocation — source 채움 규칙 (Q2(a))', () => {
  it('라인이 없으면 1로 채우고 원본 정확도는 유지한다', () => {
    const ref = { file: 'src/App.tsx', precision: 'line-unverified' as const };
    expect(runtimeSourceLocation(ref)).toEqual({ file: 'src/App.tsx', line: 1, column: 1 });
    expect(ref.precision).toBe('line-unverified');
  });
});

describe('runtimeSourceRefOf', () => {
  const definition = { file: 'src/components/Card.tsx', line: 12, column: 5, precision: 'line-unverified' as const };
  const hostSource = { file: 'src/components/Card.tsx', line: 17, column: 3, precision: 'line-unverified' as const };

  it('정보가 없으면 null', () => {
    expect(runtimeSourceRefOf(null)).toBeNull();
    expect(runtimeSourceRefOf({ info: null, hostSource })).toBeNull();
  });

  it('요소(호스트) 위치를 먼저 쓰고 없으면 정의 위치를 쓴다', () => {
    expect(runtimeSourceRefOf({ info: { name: 'Card', definition, via: 'fiber' }, hostSource })).toBe(hostSource);
    expect(runtimeSourceRefOf({ info: { name: 'Card', definition, via: 'fiber' } })).toBe(definition);
    expect(runtimeSourceRefOf({ info: { name: 'Card', via: 'fiber' } })).toBeNull();
  });
});

describe('ownerChainText', () => {
  it('가까운 순 데이터를 바깥 → 안쪽으로 뒤집어 표시한다', () => {
    expect(ownerChainText(['Card', 'Layout', 'App'])).toBe('App › Layout › Card');
    expect(ownerChainText([])).toBeNull();
    expect(ownerChainText(undefined)).toBeNull();
  });
});

describe('브리지·저장소 형식 검증 (E-10)', () => {
  it('RuntimeSourceRef는 파일·정확도·양의 정수 라인을 요구한다', () => {
    expect(isRuntimeSourceRef({ file: 'src/App.tsx', precision: 'exact' })).toBe(true);
    expect(isRuntimeSourceRef({ file: '', precision: 'exact' })).toBe(false);
    expect(isRuntimeSourceRef({ file: 'src/App.tsx', precision: 'none' })).toBe(false);
    expect(isRuntimeSourceRef({ file: 'src/App.tsx', line: 0, precision: 'exact' })).toBe(false);
  });

  it('ComponentRuntimeInfo는 이름·via·선택 필드 형식을 검사한다', () => {
    const valid = {
      name: 'Card',
      definition: { file: 'src/components/Card.tsx', line: 12, column: 5, precision: 'line-unverified' },
      owners: ['Card', 'App'],
      via: 'fiber',
    };
    expect(isComponentRuntimeInfo(valid)).toBe(true);
    expect(isComponentRuntimeInfo({ ...valid, name: '' })).toBe(false);
    expect(isComponentRuntimeInfo({ ...valid, via: 'unknown' })).toBe(false);
    expect(isComponentRuntimeInfo({ ...valid, definition: { file: '', precision: 'exact' } })).toBe(false);
    expect(isComponentRuntimeInfo({ ...valid, owners: ['Card', 2] })).toBe(false);
    expect(isComponentRuntimeInfo(null)).toBe(false);
  });
});

describe('인스턴스 수 표시·검증 (INT-012 FR-6)', () => {
  it('formatInstanceCount — 상한 도달 시 N+개', () => {
    expect(formatInstanceCount({ count: 4, capped: false })).toBe('4개');
    expect(formatInstanceCount({ count: 20000, capped: true })).toBe('20000+개');
  });

  it('isInstanceCount — count는 양의 정수, capped는 불리언', () => {
    expect(isInstanceCount({ count: 1, capped: false })).toBe(true);
    expect(isInstanceCount({ count: 20000, capped: true })).toBe(true);
    expect(isInstanceCount({ count: 0, capped: false })).toBe(false);
    expect(isInstanceCount({ count: 1.5, capped: false })).toBe(false);
    expect(isInstanceCount({ count: '3', capped: false })).toBe(false);
    expect(isInstanceCount({ count: 3 })).toBe(false);
    expect(isInstanceCount({ count: 3, capped: 'yes' })).toBe(false);
    expect(isInstanceCount(null)).toBe(false);
    expect(isInstanceCount(3)).toBe(false);
  });
});

describe('runtimeChangeSource — CSS 변경 source 채움 (INT-013 AC-3)', () => {
  const info = { name: 'Card', via: 'fiber' as const };

  it('폴백이 아닌 exact 위치는 inherited:false·precision:exact', () => {
    const source = runtimeChangeSource({ info, hostSource: { file: 'src/Card.tsx', line: 12, column: 5, precision: 'exact' } });
    expect(source).toEqual({ file: 'src/Card.tsx', line: 12, column: 5, inherited: false, precision: 'exact' });
    expect(source).not.toHaveProperty('protected');
  });

  it('fallbackFrom이 있으면 조상 위치(inherited:true)다', () => {
    expect(
      runtimeChangeSource({
        info,
        hostSource: { file: 'src/MainMenuView.jsx', line: 42, column: 7, precision: 'exact' },
        fallbackFrom: 'MuiTypographyRoot',
      }),
    ).toEqual({ file: 'src/MainMenuView.jsx', line: 42, column: 7, inherited: true, precision: 'exact' });
  });

  it('라인이 없으면 1:1로 채우고 line-unverified를 남긴다', () => {
    expect(runtimeChangeSource({ info, hostSource: { file: 'src/Card.tsx', precision: 'line-unverified' } })).toEqual({
      file: 'src/Card.tsx',
      line: 1,
      column: 1,
      inherited: false,
      precision: 'line-unverified',
    });
  });

  it('info가 없거나 런타임 결과가 없으면 null', () => {
    expect(runtimeChangeSource({ info: null, hostSource: { file: 'src/Card.tsx', precision: 'exact' } })).toBeNull();
    expect(runtimeChangeSource(null)).toBeNull();
    expect(runtimeChangeSource(undefined)).toBeNull();
  });

  it('origin과 externalPackage가 있으면 함께 매핑하고 없으면 생략한다 (AC-1)', () => {
    const ext = runtimeChangeSource({
      info,
      hostSource: { file: 'src/Page.tsx', line: 10, column: 3, precision: 'line-unverified' },
      fallbackFrom: 'MuiButton',
      origin: 'node_modules',
      externalPackage: '@mui/material',
    });
    expect(ext).toEqual({
      file: 'src/Page.tsx',
      line: 10,
      column: 3,
      inherited: true,
      precision: 'line-unverified',
      origin: 'node_modules',
      externalPackage: '@mui/material',
    });

    const plain = runtimeChangeSource({
      info,
      hostSource: { file: 'src/Card.tsx', line: 5, column: 1, precision: 'exact' },
    });
    expect(plain).not.toHaveProperty('origin');
    expect(plain).not.toHaveProperty('externalPackage');
  });
});

describe('precisionSuffix (INT-013 FR-9)', () => {
  it('미기재는 빈 문자열, line-unverified는 라인 미확인, exact는 React 런타임 위치', () => {
    expect(precisionSuffix(undefined)).toBe('');
    expect(precisionSuffix('line-unverified')).toBe(' (라인 미확인)');
    expect(precisionSuffix('exact')).toBe(' (React 런타임 위치)');
  });
});

describe('런타임 경로 정규화 헬퍼 (INT-017 FR-3·FR-5)', () => {
  it('normalizeRuntimeSourceRef — 절대경로를 상대화하고 변화 없으면 원본 참조를 유지한다', () => {
    const abs = { file: '/Users/dev/project/src/Card.tsx', line: 12, column: 5, precision: 'exact' as const };
    expect(normalizeRuntimeSourceRef(abs)).toEqual({ file: 'src/Card.tsx', line: 12, column: 5, precision: 'exact' });
    expect(normalizeRuntimeSourceRef(abs, '/Users/dev/project')).toEqual({
      file: 'src/Card.tsx',
      line: 12,
      column: 5,
      precision: 'exact',
    });

    const rel = { file: 'src/Card.tsx', line: 12, column: 5, precision: 'exact' as const };
    expect(normalizeRuntimeSourceRef(rel)).toBe(rel);
  });

  it('normalizeRuntimeInfo — definition과 callSite를 정규화하고 변화 없으면 원본 참조를 유지한다', () => {
    const absInfo = {
      name: 'Card',
      definition: { file: '/Users/dev/project/src/components/Card.tsx', line: 12, column: 5, precision: 'exact' as const },
      callSite: { file: '/Users/dev/project/pages/Home.tsx', line: 20, column: 7, precision: 'exact' as const },
      owners: ['Card', 'Home'],
      via: 'fiber' as const,
    };
    expect(normalizeRuntimeInfo(absInfo, '/Users/dev/project')).toEqual({
      ...absInfo,
      definition: { file: 'src/components/Card.tsx', line: 12, column: 5, precision: 'exact' },
      callSite: { file: 'pages/Home.tsx', line: 20, column: 7, precision: 'exact' },
    });

    const relInfo = {
      name: 'Card',
      definition: { file: 'src/components/Card.tsx', line: 12, column: 5, precision: 'exact' as const },
      via: 'fiber' as const,
    };
    expect(normalizeRuntimeInfo(relInfo)).toBe(relInfo);
  });

  it('normalizeRuntimeResult — info와 hostSource를 정규화하고 변화 없으면 원본 참조를 유지한다', () => {
    const raw = {
      info: {
        name: 'Card',
        definition: { file: '/Users/dev/project/src/Card.tsx', line: 12, column: 5, precision: 'exact' as const },
        via: 'fiber' as const,
      },
      hostSource: { file: '/Users/dev/project/src/Card.tsx', line: 18, column: 3, precision: 'exact' as const },
      props: '{ title: "hi" }',
    };
    const normalized = normalizeRuntimeResult(raw);
    expect(normalized.info?.definition?.file).toBe('src/Card.tsx');
    expect(normalized.hostSource?.file).toBe('src/Card.tsx');
    expect(normalized.props).toBe('{ title: "hi" }');

    const alreadyRel = {
      info: { name: 'Card', definition: { file: 'src/Card.tsx', precision: 'exact' as const }, via: 'fiber' as const },
      hostSource: { file: 'src/Card.tsx', precision: 'exact' as const },
    };
    expect(normalizeRuntimeResult(alreadyRel)).toBe(alreadyRel);

    const nullInfo = { info: null };
    expect(normalizeRuntimeResult(nullInfo)).toBe(nullInfo);
  });
});
