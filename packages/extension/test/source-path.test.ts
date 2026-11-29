import { describe, expect, it } from 'vitest';
import { normalizeFile } from '../src/react-runtime.js';
import { normalizeRoot, toProjectPath } from '../src/source-path.js';

describe('normalizeRoot (INT-017 FR-6)', () => {
  it('null·undefined·빈 문자열·공백·슬래시만 있으면 null을 반환한다', () => {
    expect(normalizeRoot(null)).toBeNull();
    expect(normalizeRoot(undefined)).toBeNull();
    expect(normalizeRoot('')).toBeNull();
    expect(normalizeRoot('   ')).toBeNull();
    expect(normalizeRoot('/')).toBeNull();
    expect(normalizeRoot('///')).toBeNull();
    expect(normalizeRoot('\\\\')).toBeNull();
  });

  it('앞뒤 공백 제거, 백슬래시를 슬래시로 통일, 끝 슬래시를 제거한다', () => {
    expect(normalizeRoot('  /Users/dev/my-app/  ')).toBe('/Users/dev/my-app');
    expect(normalizeRoot('/Users/dev/my-app///')).toBe('/Users/dev/my-app');
    expect(normalizeRoot('C:\\work\\my-app\\')).toBe('C:/work/my-app');
  });
});

describe('toProjectPath — /src/ 표지 휴리스틱 (AC-1)', () => {
  it('macOS·Linux 절대경로에서 마지막 /src/ 기준 상대경로를 반환한다', () => {
    expect(toProjectPath('/Users/alice/projects/app/src/components/Button.tsx')).toBe('src/components/Button.tsx');
    expect(toProjectPath('/home/alice/work/src/App.tsx')).toBe('src/App.tsx');
  });

  it('중첩 /src/ 경로에서는 마지막 /src/를 기준으로 잡는다 (E-2)', () => {
    expect(toProjectPath('/Users/alice/src/monorepo/packages/web/src/Card.tsx')).toBe('src/Card.tsx');
  });

  it('/src/ 뒤에 파일명이 없으면 /src/ 휴리스틱을 적용하지 않고 다음 규칙으로 넘긴다', () => {
    expect(toProjectPath('/Users/alice/app/src/')).toBe('~/app/src/');
  });

  it('file://·/@fs/ 스킴은 normalizeFile 이후 toProjectPath로 상대경로를 반환한다', () => {
    expect(toProjectPath(normalizeFile('file:///Users/dev/project/src/App.tsx')!)).toBe('src/App.tsx');
    expect(toProjectPath(normalizeFile('/@fs/Users/dev/project/src/App.tsx?t=1')!)).toBe('src/App.tsx');
  });
});

describe('toProjectPath — 사용자 설정 루트 우선 적용 (AC-2)', () => {
  it('설정한 루트가 일치하면 /src/가 없는 경로도 정확히 상대화한다', () => {
    expect(toProjectPath('/Users/alice/work/my-app/pages/index.tsx', '/Users/alice/work/my-app')).toBe('pages/index.tsx');
    expect(toProjectPath('/Users/alice/work/my-app/packages/ui/src/Btn.tsx', '/Users/alice/work/my-app/')).toBe(
      'packages/ui/src/Btn.tsx',
    );
  });

  it('루트 접두가 부분 디렉터리 이름과 겹치면(경계 슬래시 없음) 일치하지 않는다 (E-6)', () => {
    expect(toProjectPath('/Users/alice/work/app2/pages/index.tsx', '/Users/alice/work/app')).toBe('~/work/app2/pages/index.tsx');
  });

  it('경로가 루트와 완전히 같거나 일치하지 않으면 /src/ → 홈 마스킹 순으로 폴백한다', () => {
    expect(toProjectPath('/Users/alice/work/app', '/Users/alice/work/app')).toBe('~/work/app');
    expect(toProjectPath('/Users/alice/other/src/App.tsx', '/Users/alice/work/app')).toBe('src/App.tsx');
    expect(toProjectPath('/Users/alice/other/pages/Home.tsx', '/Users/alice/work/app')).toBe('~/other/pages/Home.tsx');
  });
});

describe('toProjectPath — 홈 마스킹 및 홈 외 절대경로 (AC-3)', () => {
  it('/src/가 없고 홈 경로 아래면 ~/로 마스킹한다', () => {
    expect(toProjectPath('/Users/alice/work/pages/Home.tsx')).toBe('~/work/pages/Home.tsx');
    expect(toProjectPath('/home/ubuntu/app/lib/util.ts')).toBe('~/app/lib/util.ts');
    expect(toProjectPath('/root/app/index.tsx')).toBe('~/app/index.tsx');
  });

  it('홈 밖 절대경로는 그대로 유지한다', () => {
    expect(toProjectPath('/opt/shared/ui/Card.tsx')).toBe('/opt/shared/ui/Card.tsx');
    expect(toProjectPath('/var/www/app/index.tsx')).toBe('/var/www/app/index.tsx');
  });
});

describe('toProjectPath — Windows 경로 처리 (AC-4)', () => {
  it('백슬래시를 슬래시로 바꾸고 /src/·루트(드라이브 대소문자 무시)·홈 마스킹을 적용한다', () => {
    expect(toProjectPath('C:\\Users\\alice\\app\\src\\App.tsx')).toBe('src/App.tsx');
    expect(toProjectPath('c:\\work\\app\\pages\\Home.tsx', 'C:\\work\\app\\')).toBe('pages/Home.tsx');
    expect(toProjectPath('C:\\Users\\alice\\app\\pages\\Home.tsx')).toBe('~/app/pages/Home.tsx');
    expect(toProjectPath('D:\\shared\\ui\\Card.tsx')).toBe('D:/shared/ui/Card.tsx');
  });
});

describe('toProjectPath — 상대경로 무변형 통과 (AC-5)', () => {
  it('이미 상대경로면 루트 유무와 무관하게 그대로 돌려준다(백슬래시만 /로 정규화)', () => {
    expect(toProjectPath('src/App.tsx')).toBe('src/App.tsx');
    expect(toProjectPath('src/Card.vue')).toBe('src/Card.vue');
    expect(toProjectPath('src/App.tsx', '/Users/alice/app')).toBe('src/App.tsx');
    expect(toProjectPath('packages/web/pages/index.tsx')).toBe('packages/web/pages/index.tsx');
    expect(toProjectPath('src\\components\\Card.tsx')).toBe('src/components/Card.tsx');
  });

  it('AC-1~AC-4의 모든 입력 케이스에 대해 멱등하다', () => {
    const cases: ReadonlyArray<readonly [string, string?]> = [
      ['/Users/alice/projects/app/src/components/Button.tsx'],
      ['/home/alice/work/src/App.tsx'],
      ['/Users/alice/src/monorepo/packages/web/src/Card.tsx'],
      ['/Users/alice/app/src/'],
      [normalizeFile('file:///Users/dev/project/src/App.tsx')!],
      [normalizeFile('/@fs/Users/dev/project/src/App.tsx?t=1')!],
      ['/Users/alice/work/my-app/pages/index.tsx', '/Users/alice/work/my-app'],
      ['/Users/alice/work/my-app/packages/ui/src/Btn.tsx', '/Users/alice/work/my-app/'],
      ['/Users/alice/work/app2/pages/index.tsx', '/Users/alice/work/app'],
      ['/Users/alice/work/app', '/Users/alice/work/app'],
      ['/Users/alice/other/src/App.tsx', '/Users/alice/work/app'],
      ['/Users/alice/other/pages/Home.tsx', '/Users/alice/work/app'],
      ['/Users/alice/work/pages/Home.tsx'],
      ['/home/ubuntu/app/lib/util.ts'],
      ['/root/app/index.tsx'],
      ['/opt/shared/ui/Card.tsx'],
      ['/var/www/app/index.tsx'],
      ['C:\\Users\\alice\\app\\src\\App.tsx'],
      ['c:\\work\\app\\pages\\Home.tsx', 'C:\\work\\app\\'],
      ['C:\\Users\\alice\\app\\pages\\Home.tsx'],
      ['D:\\shared\\ui\\Card.tsx'],
    ];

    for (const [file, root] of cases) {
      const once = toProjectPath(file, root);
      expect(toProjectPath(once, root)).toBe(once);
    }
  });
});
