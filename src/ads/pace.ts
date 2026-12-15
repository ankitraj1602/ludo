// When an advertisement may be shown. The rules are the ones the game was
// designed with (docs/design-brief.md, section 6) and are here by themselves,
// without Google's part of it, so that they can be tested.
//
//   - The first two games a player ever finishes have no advertising at all.
//   - A full-screen advertisement comes between games and nowhere else, and
//     never sooner than a few minutes after the one before it.
//   - Friends in a room are never kept waiting by one.

import { load, save } from '../storage';

const KEY = 'ads';
/** Games a player finishes before the first advertisement. */
export const FREE_GAMES = 2;
/** The least time from one full-screen advertisement to the next. */
export const REST_MS = 4 * 60_000;

interface Seen {
  /** Games finished, counted no further than is needed. */
  games: number;
  /** When the last full-screen advertisement was shown. */
  at: number;
}

function seen(): Seen {
  const raw = load(KEY) as Partial<Seen> | null;
  const number = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);
  return { games: number(raw?.games), at: number(raw?.at) };
}

/** A game was played to its end. */
export function noteGameOver(): void {
  const was = seen();
  if (was.games <= FREE_GAMES) save(KEY, { ...was, games: was.games + 1 });
}

/** A full-screen advertisement was shown. */
export const noteShown = (now = Date.now()): void => save(KEY, { ...seen(), at: now });

/** Whether this player has had their games without advertising. `ahead`: as it will be after so many games more. */
export const started = (ahead = 0): boolean => seen().games + ahead > FREE_GAMES;

/** Whether a full-screen advertisement may come now. A clock that was set back does not put it off for ever. */
export function restOver(now = Date.now()): boolean {
  const { at } = seen();
  return now < at || now - at >= REST_MS;
}
