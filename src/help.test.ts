import { beforeEach, describe, expect, it } from 'vitest';
import { hasAgreed, noteAgreed, REMIND_MS } from './agreed';
import { type AnyState, createPlay, type PlayId } from './engine/play';
import { tipFor } from './help';
import { store } from './storage';

beforeEach(() => {
  // The tests run outside a browser, so they bring their own storage.
  const data = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
});

const game = (mode: PlayId): AnyState => createPlay({ mode, seats: [0, 2], teams: false, seed: 1 });

describe('help for the first turns', () => {
  it('says how to roll, then that a six is needed, then nothing', () => {
    const state = game('classic');
    expect([1, 2, 3].map(() => tipFor(state, 0, 'roll'))).toEqual(['roll', 'six', null]);
  });

  it('does not speak of a six to somebody whose token is out', () => {
    const state = game('classic');
    if ('players' in state) (state.players[0] as { tokens: number[] }).tokens[0] = 3;
    expect([1, 2].map(() => tipFor(state, 0, 'roll'))).toEqual(['roll', null]);
  });

  it('speaks of ladders and snakes in that game', () => {
    const state = game('climb');
    expect([1, 2, 3].map(() => tipFor(state, 0, 'roll'))).toEqual(['roll', 'climb', null]);
  });

  it('says twice to choose a token', () => {
    const state = game('classic');
    expect([1, 2, 3].map(() => tipFor(state, 0, 'pick'))).toEqual(['pick', 'pick', null]);
  });

  it('works with what is stored being damaged', () => {
    store.set('helped', '[[');
    expect(tipFor(game('classic'), 0, 'roll')).toBe('roll');
  });
});

describe('saying yes to the rules', () => {
  const now = Date.UTC(2026, 11, 15);

  it('is asked for once, and again after three months', () => {
    expect(hasAgreed(now)).toBe(false);
    noteAgreed(now);
    expect(hasAgreed(now + 1)).toBe(true);
    expect(hasAgreed(now + REMIND_MS - 1)).toBe(true);
    expect(hasAgreed(now + REMIND_MS)).toBe(false);
  });

  it('is not asked for again because a clock was set back', () => {
    noteAgreed(now);
    expect(hasAgreed(now - REMIND_MS)).toBe(true);
  });
});
