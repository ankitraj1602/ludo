import { beforeEach, describe, expect, it, vi } from 'vitest';
import { store } from './storage';
import { FIRST_THEME, onTheme, setTheme, TABLES, THEME_IDS, theme } from './theme';

beforeEach(() => {
  // The tests run outside a browser, so they bring their own storage.
  const data = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  };
});

describe('the look of the game', () => {
  it('is the first one until another is chosen', () => {
    expect(theme()).toBe(FIRST_THEME);
  });

  it('falls back to the first one when what was kept is no look at all', () => {
    store.set('theme', 'neon');
    expect(theme()).toBe(FIRST_THEME);
  });

  it('is kept on the phone, and whoever draws by code is told once', () => {
    const told = vi.fn();
    onTheme(told);
    setTheme('royal');
    expect(theme()).toBe('royal');
    expect(told).toHaveBeenCalledExactlyOnceWith('royal');
    setTheme('royal');
    expect(told).toHaveBeenCalledOnce();
  });

  it('has a table for every look', () => {
    expect(Object.keys(TABLES).sort()).toEqual([...THEME_IDS].sort());
    for (const id of THEME_IDS) expect(TABLES[id].window).toMatch(/^#[0-9a-f]{6}$/);
  });
});
