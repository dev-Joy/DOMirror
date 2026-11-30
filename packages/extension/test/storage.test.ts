import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contentChangesKey, loadContentEntries, loadRoot, saveContentEntries, saveRoot } from '../src/storage.js';

function createMemoryStorage() {
  const map = new Map<string, unknown>();
  return {
    map,
    local: {
      get: vi.fn(async (key: string) => (map.has(key) ? { [key]: map.get(key) } : {})),
      set: vi.fn(async (items: Record<string, unknown>) => {
        for (const [k, v] of Object.entries(items)) map.set(k, v);
      }),
      remove: vi.fn(async (key: string) => {
        map.delete(key);
      }),
    },
  };
}

describe('storage — loadRoot / saveRoot (INT-017 AC-9)', () => {
  let mem: ReturnType<typeof createMemoryStorage>;

  beforeEach(() => {
    mem = createMemoryStorage();
    vi.stubGlobal('chrome', { storage: { local: mem.local } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('저장된 루트가 없거나 문자열이 아니면 null을 반환한다', async () => {
    expect(await loadRoot('http://localhost:3000')).toBeNull();
    mem.map.set('domirror:root:http://localhost:3000', 123);
    expect(await loadRoot('http://localhost:3000')).toBeNull();
  });

  it('저장 시 공백·끝 슬래시·백슬래시를 정제해 저장하고 origin별로 분리한다', async () => {
    await saveRoot('http://localhost:3000', '  /Users/dev/app-a/  ');
    await saveRoot('http://localhost:5173', 'C:\\work\\app-b\\');

    expect(mem.map.get('domirror:root:http://localhost:3000')).toBe('/Users/dev/app-a');
    expect(mem.map.get('domirror:root:http://localhost:5173')).toBe('C:/work/app-b');
    expect(await loadRoot('http://localhost:3000')).toBe('/Users/dev/app-a');
    expect(await loadRoot('http://localhost:5173')).toBe('C:/work/app-b');
  });

  it('빈 값·공백·null·undefined를 저장하면 해당 origin 키를 삭제한다', async () => {
    await saveRoot('http://localhost:3000', '/Users/dev/app-a');
    expect(mem.map.has('domirror:root:http://localhost:3000')).toBe(true);

    await saveRoot('http://localhost:3000', '   ');
    expect(mem.local.remove).toHaveBeenCalledWith('domirror:root:http://localhost:3000');
    expect(mem.map.has('domirror:root:http://localhost:3000')).toBe(false);
    expect(await loadRoot('http://localhost:3000')).toBeNull();

    await saveRoot('http://localhost:3000', '/Users/dev/app-a');
    await saveRoot('http://localhost:3000', null);
    expect(await loadRoot('http://localhost:3000')).toBeNull();
  });
});

describe('storage — loadContentEntries / saveContentEntries (INT-019 AC-6)', () => {
  let mem: ReturnType<typeof createMemoryStorage>;

  beforeEach(() => {
    mem = createMemoryStorage();
    vi.stubGlobal('chrome', { storage: { local: mem.local } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('domirror:content-changes:<origin> 키로 저장·로드하고 배열이 아니면 빈 배열을 반환한다', async () => {
    const origin = 'http://localhost:5173';
    expect(contentChangesKey(origin)).toBe('domirror:content-changes:http://localhost:5173');
    expect(await loadContentEntries(origin)).toEqual([]);

    mem.map.set(contentChangesKey(origin), 'not-an-array');
    expect(await loadContentEntries(origin)).toEqual([]);

    const entries = [{ id: 'txt-1', kind: 'text', before: 'A', after: 'B' }];
    await saveContentEntries(origin, entries);
    expect(mem.map.get(contentChangesKey(origin))).toEqual(entries);
    expect(await loadContentEntries(origin)).toEqual(entries);
  });

  it('빈 목록을 저장하면 해당 키를 삭제한다', async () => {
    const origin = 'http://localhost:5173';
    await saveContentEntries(origin, [{ id: 'rm-1', kind: 'remove' }]);
    expect(mem.map.has(contentChangesKey(origin))).toBe(true);

    await saveContentEntries(origin, []);
    expect(mem.local.remove).toHaveBeenCalledWith(contentChangesKey(origin));
    expect(mem.map.has(contentChangesKey(origin))).toBe(false);
    expect(await loadContentEntries(origin)).toEqual([]);
  });
});
