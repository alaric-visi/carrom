/**
 * Reads a saved setting, accepting only the listed values. Anything else
 * (missing, tampered with, from an older version, or storage blocked) gives
 * the fallback.
 */
export function readSetting<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return allowed.find((option) => option === value) ?? fallback;
  } catch {
    return fallback;
  }
}

/** Saves a setting, silently doing nothing where storage is blocked. */
export function writeSetting(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private browsing or strict settings: the setting just won't persist.
  }
}

/**
 * Reads saved JSON through `parse`, which must check every field and return a
 * safe value for anything it doesn't recognise. Bad JSON or blocked storage
 * gives `parse(null)`.
 */
export function readJson<T>(key: string, parse: (value: unknown) => T): T {
  try {
    const text = localStorage.getItem(key);
    return parse(text === null ? null : (JSON.parse(text) as unknown));
  } catch {
    return parse(null);
  }
}
