import { describe, expect, it } from 'vitest';
import { LINES, summary } from './about';
import { en } from './i18n/en';
import { hi } from './i18n/hi';

const line = (ludo: [number, number], snakes: [number, number] = [0, 0]) => summary({ ludo, snakes }).line;

describe('the card about a player', () => {
  it('counts both games together', () => {
    expect(summary({ ludo: [12, 5], snakes: [8, 2] })).toMatchObject({ played: 20, won: 7 });
  });

  it('has a line for everybody', () => {
    expect(line([0, 0])).toBe('first');
    expect(line([4, 4])).toBe('starter');
    expect(line([10, 5])).toBe('strong');
    expect(line([9, 8])).toBe('ludo');
    expect(line([60, 10], [60, 10])).toBe('veteran');
    expect(line([2, 0], [9, 1])).toBe('snakes');
    expect(line([8, 1], [6, 1])).toBe('steady');
  });

  it('is never thrown by numbers that make no sense', () => {
    expect(summary({ ludo: [-3, 9], snakes: [Number.NaN, 2] })).toEqual({ played: 0, won: 0, line: 'first' });
    expect(summary({ ludo: [2, 9], snakes: [0, 0] }).won).toBe(2);
  });

  it('has its lines in every language', () => {
    for (const words of [en, hi]) for (const id of LINES) expect(words.person.lines[id].length, id).toBeGreaterThan(0);
  });
});
