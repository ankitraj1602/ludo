// The dice generator (mulberry32). Its whole state is one number kept in the
// game's state, so a game can be replayed from its seed by any phone.

/** The generator moves its state on by this much for every number it draws. */
const RNG_STEP = 0x6d2b79f5;
/** The number that undoes a multiplication by RNG_STEP, modulo 2^32 (found by Newton's iteration). */
const RNG_STEP_INVERSE = (() => {
  let inverse = RNG_STEP;
  for (let i = 0; i < 5; i++) inverse = Math.imul(inverse, 2 - Math.imul(RNG_STEP, inverse));
  return inverse;
})();

/** Draw the next number, from 0 up to but not including 1, moving the holder's generator on. */
export function nextRand(s: { rng: number }): number {
  s.rng = (s.rng + RNG_STEP) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** One roll of the die. */
export const rollDie = (s: { rng: number }): number => 1 + Math.floor(nextRand(s) * 6);

/** How many numbers a game that started from `seed` has drawn by the time its generator stands at `rng`. */
export const drawsSince = (seed: number, rng: number): number => Math.imul(rng - seed, RNG_STEP_INVERSE) >>> 0;

/**
 * The same position with the dice generator set to where a game started from
 * `seed` stands after `drawn` draws. A phone that joins part of the way through
 * uses this to replay what it saw once the seed is revealed.
 */
export const reseed = <S extends { rng: number }>(state: S, seed: number, drawn = 0): S => ({
  ...state,
  rng: ((seed >>> 0) + Math.imul(drawn, RNG_STEP)) >>> 0,
});
