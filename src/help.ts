// Help for somebody's first turns: a drawing and a few words beside the thing
// to do, at the moment it is to be done, and gone once it has been. Each is
// shown once or twice ever. There is no lesson to sit through first, because
// nobody who wants to play reads one.

import type { AnyState } from './engine/play';
import { isSnakes } from './engine/play';
import { load, save } from './storage';

/**
 * roll: the button rolls the die. six: only a six brings a token out.
 * pick: tap the token to move. climb: up the ladders, down the snakes.
 */
export const TIPS = ['roll', 'six', 'pick', 'climb'] as const;
export type Tip = (typeof TIPS)[number];

const KEY = 'helped';
/** How often each is shown. Choosing a token is worth saying twice. */
const TIMES: Record<Tip, number> = { roll: 1, six: 1, pick: 2, climb: 1 };

const shown = (): Partial<Record<Tip, number>> => {
  const raw = load(KEY);
  return typeof raw === 'object' && raw !== null ? raw : {};
};

/** The help for what this player is now to do, if they have not had it. Asking for it counts as showing it. */
export function tipFor(state: AnyState, seat: number, what: 'roll' | 'pick'): Tip | null {
  const before = shown();
  const left = (tip: Tip): boolean => (Number(before[tip]) || 0) < TIMES[tip];
  const fits: Tip[] = [];
  if (what === 'pick') fits.push('pick');
  else {
    fits.push('roll');
    if (isSnakes(state)) fits.push('climb');
    else if (state.players.find((p) => p.seat === seat)?.tokens.every((at) => at < 0)) fits.push('six');
  }
  const tip = fits.find(left) ?? null;
  if (tip) save(KEY, { ...before, [tip]: (Number(before[tip]) || 0) + 1 });
  return tip;
}
