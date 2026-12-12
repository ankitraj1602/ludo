// The player's record against the computer, counted on this device and
// nowhere else: a game against the computer needs no server, so no server
// sees it.
//
// Games against people on other phones are counted by the game server (see
// record.ts for this phone's copy). Games on one shared phone are counted for
// nobody: the phone cannot know who is who.

import { load, save } from './storage';
import type { Tally as Counted } from './table/protocol';

export interface Tally extends Counted {
  /** A game was started and has not ended yet. */
  open: boolean;
}

/** What is counted here. One thing today; a name for it keeps what is stored open to more. */
export type Board = 'computer';

export const EMPTY: Tally = { games: 0, wins: 0, streak: 0, best: 0, open: false };

/**
 * A game begins. It counts from this moment, so walking out of a game that is
 * going badly is a game played and not won. A game still open from before was
 * never finished, which ends a winning run.
 */
export function started(t: Tally): Tally {
  return { ...t, games: t.games + 1, streak: t.open ? 0 : t.streak, open: true };
}

/** The game that was started has ended. */
export function finished(t: Tally, won: boolean): Tally {
  if (!t.open) return t;
  const streak = won ? t.streak + 1 : 0;
  return { ...t, wins: t.wins + (won ? 1 : 0), streak, best: Math.max(t.best, streak), open: false };
}

const KEY = 'stats';
const count = (x: unknown): number => (Number.isSafeInteger(x) && (x as number) > 0 ? (x as number) : 0);

function read(): Partial<Record<Board, Tally>> {
  const book = load(KEY);
  return book && typeof book === 'object' ? (book as Partial<Record<Board, Tally>>) : {};
}

export function tallyOf(board: Board): Tally {
  const t = read()[board] as Partial<Tally> | undefined;
  return { games: count(t?.games), wins: count(t?.wins), streak: count(t?.streak), best: count(t?.best), open: t?.open === true };
}

const write = (board: Board, tally: Tally): void => save(KEY, { ...read(), [board]: tally });

export const noteStart = (board: Board): void => write(board, started(tallyOf(board)));
export const noteFinish = (board: Board, won: boolean): void => write(board, finished(tallyOf(board), won));
