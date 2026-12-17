import { afterEach, describe, expect, it, vi } from 'vitest';
import { readSetting, writeSetting } from './storage';

const stubStorage = (items: Record<string, string>) => {
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items[key] ?? null,
    setItem: (key: string, value: string) => {
      items[key] = value;
    },
  });
  return items;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('readSetting', () => {
  it('returns a saved value that is allowed', () => {
    stubStorage({ sound: 'off' });
    expect(readSetting('sound', ['on', 'off'], 'on')).toBe('off');
  });

  it.each([
    ['missing', {}],
    ['not one of the options', { sound: '<script>' }],
  ])('falls back when the saved value is %s', (_case, items) => {
    stubStorage(items);
    expect(readSetting('sound', ['on', 'off'], 'on')).toBe('on');
  });

  it('falls back when storage is blocked', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('SecurityError');
      },
    });
    expect(readSetting('sound', ['on', 'off'], 'on')).toBe('on');
  });
});

describe('writeSetting', () => {
  it('saves the value', () => {
    const items = stubStorage({});
    writeSetting('sound', 'off');
    expect(items).toEqual({ sound: 'off' });
  });

  it('does nothing when storage is blocked', () => {
    vi.stubGlobal('localStorage', {
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    });
    expect(() => writeSetting('sound', 'off')).not.toThrow();
  });
});
