import { describe, expect, it } from 'vitest';
import { type Action, act, createGame, drawsSince, type GameState, type ModeId } from './engine/game';
import { type AnyState, createPlay, play } from './engine/play';
import { commitment, type FairSecret, maskState, newFairSecret, type Setup, verifyGame } from './fair';

/**
 * Plays a game to the end, with seat 1 walking out part of the way through. Returns what the host would reveal,
 * and the positions along the way.
 */
function record(setup: Setup & { mode: ModeId }, seed: number, leaveAt: number): { log: Action[]; final: GameState; states: GameState[] } {
  let s = createGame({ ...setup, seed });
  const log: Action[] = [];
  const states: GameState[] = [s];
  for (let step = 0; s.phase !== 'over'; step++) {
    const action: Action =
      step === leaveAt
        ? { type: 'leave', seat: 1 }
        : s.phase === 'roll'
          ? { type: 'roll' }
          : { type: 'move', token: s.legal[step % s.legal.length] };
    log.push(action);
    s = act(s, action).state;
    states.push(s);
  }
  return { log, final: s, states };
}

/**
 * The dice of a game, locked as a host would lock them. The seeds are fixed ones: a test that rolled its own
 * would pass or fail by the luck of the dice, and say nothing about the code when it failed.
 */
const SEEDS = [1, 20261212, 2942470338, 3629394226, 0xffffffff];
async function secretOf(seed: number): Promise<FairSecret> {
  const salt = '5a17'.repeat(8);
  return { seed, salt, commit: await commitment(seed, salt) };
}

describe('verifiable dice', () => {
  const setup: Setup & { mode: ModeId } = { mode: 'rush', seats: [0, 1, 2, 3], teams: false };

  it('locks the dice with a seed nobody has seen and a commitment to it', async () => {
    const one = await newFairSecret();
    const two = await newFairSecret();
    expect(Number.isInteger(one.seed) && one.seed >= 0 && one.seed <= 0xffffffff).toBe(true);
    expect(one.salt).toMatch(/^[0-9a-f]{32}$/);
    expect(one.commit).toBe(await commitment(one.seed, one.salt));
    expect(two.salt).not.toBe(one.salt);
  });

  it('replays a game in which a player left', async () => {
    const { seed, salt, commit } = await secretOf(SEEDS[0]);
    const { log, final } = record(setup, seed, 25);
    expect(final.out).toEqual([1]);
    expect(await verifyGame(setup, commit, seed, salt, log, final)).toBe(true);
  });

  it('rejects a log from which the leave was removed', async () => {
    const { seed, salt, commit } = await secretOf(SEEDS[1]);
    const { log, final } = record(setup, seed, 25);
    const without = log.filter((a) => a.type !== 'leave');
    expect(await verifyGame(setup, commit, seed, salt, without, final)).toBe(false);
  });

  it('replays from the middle for a phone that joined part of the way through', async () => {
    const { seed, salt, commit } = await secretOf(SEEDS[1]);
    const { log, final, states } = record(setup, seed, 25);
    for (const at of [1, 40, log.length - 1]) {
      // What a phone that reconnects is given: the position with the generator hidden, and how far it has run.
      const base = { state: maskState(states[at]), drawn: drawsSince(seed, states[at].rng) };
      expect(await verifyGame(setup, commit, seed, salt, log.slice(at), final, base)).toBe(true);
      // From the wrong point of the generator's run the dice come out differently. (The very last action may not roll.)
      if (at < log.length - 1) {
        expect(await verifyGame(setup, commit, seed, salt, log.slice(at), final, { ...base, drawn: base.drawn + 1 })).toBe(false);
      }
    }
  });

  it('replays a game of Snakes & Ladders, from the start and from the middle', async () => {
    const snakes: Setup = { mode: 'climb', seats: [0, 1, 2], teams: false };
    // With the third and fourth of these seeds, the dice taken one further along the generator's run end the
    // game sooner on the very squares it really ended on. Only the actions left over give that replay away.
    for (const fixed of SEEDS) {
      const { seed, salt, commit } = await secretOf(fixed);
      let s = createPlay({ ...snakes, seed });
      const log: Action[] = [];
      const states: AnyState[] = [s];
      for (let step = 0; s.phase !== 'over'; step++) {
        const action: Action = step === 9 ? { type: 'leave', seat: 1 } : { type: 'roll' };
        log.push(action);
        s = play(s, action).state;
        states.push(s);
      }
      expect(s.out, `seed ${seed}`).toEqual([1]);
      expect(await verifyGame(snakes, commit, seed, salt, log, s), `seed ${seed}`).toBe(true);
      const base = { state: maskState(states[20]), drawn: drawsSince(seed, states[20].rng) };
      expect(await verifyGame(snakes, commit, seed, salt, log.slice(20), s, base), `seed ${seed}`).toBe(true);
      expect(await verifyGame(snakes, commit, seed, salt, log.slice(20), s, { ...base, drawn: base.drawn + 1 }), `seed ${seed}`).toBe(
        false,
      );
      // One roll fewer does not go the same way.
      expect(await verifyGame(snakes, commit, seed, salt, log.slice(1), s), `seed ${seed}`).toBe(false);
      // Nor does the same game with an action too many.
      expect(await verifyGame(snakes, commit, seed, salt, [...log, { type: 'roll' }], s), `seed ${seed}`).toBe(false);
    }
  });

  it('rejects a seed that does not match the commitment', async () => {
    const { seed, salt, commit } = await secretOf(SEEDS[0]);
    const { log, final } = record(setup, seed, 25);
    expect(await verifyGame(setup, commit, seed + 1, salt, log, final)).toBe(false);
  });
});
