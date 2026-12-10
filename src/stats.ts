// The player's own record: one tally for games against the computer and one
// for each kind of game with strangers. Games in a room with friends are not
// counted here; they have a scoreboard of their own that the whole group
// shares (see groups.ts).
//
// Games against the computer are counted on this device and nowhere else.
// Games with strangers are counted by the game server, which saw them: the
// phone keeps count as well, so the record is right the moment a game ends,
// and takes the server's count whenever it is sent one.

import type { FormatId } from './matchmaking/protocol';
import { load, save } from './storage';
import type { Tally as Counted } from './table/protocol';

export interface Tally extends Counted {
  /** A game was started and has not ended yet. */
  open: boolean;
}

/** 'computer', or the format of a game with strangers. */
export type Board = 'computer' | FormatId;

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
/** The server's count for a game with strangers, sent when one ends. It takes the place of this phone's own. */
export const setTally = (board: Board, t: Counted): void =>
  write(board, { games: count(t.games), wins: count(t.wins), streak: count(t.streak), best: count(t.best), open: false });
