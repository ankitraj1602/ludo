// The player's record against each bot at each level, kept on this device.

import { LEVEL_IDS, type Level } from '../ai/bots';
import type { BotId } from '../ai/cast';
import { store } from './dom';

export interface Tally {
  /** Games in which this bot was an opponent. */
  played: number;
  /** Of those, the games the player won. */
  won: number;
  /** Of those, the games this bot won. */
  lost: number;
}

type Book = Partial<Record<BotId, Partial<Record<Level, Tally>>>>;

const KEY = 'rivals';
const count = (x: unknown): number => (Number.isInteger(x) && (x as number) > 0 ? (x as number) : 0);

function read(): Book {
  try {
    const book: unknown = JSON.parse(store.get(KEY, '{}'));
    return book && typeof book === 'object' ? (book as Book) : {};
  } catch {
    return {};
  }
}

export function recordOf(id: BotId, level: Level, book: Book = read()): Tally {
  const tally = book[id]?.[level];
  return { played: count(tally?.played), won: count(tally?.won), lost: count(tally?.lost) };
}

/** Record a finished game against the given opponents. `won` says whether that bot was among the winners. */
export function noteGame(rivals: { id: BotId; level: Level; won: boolean }[], playerWon: boolean): void {
  const book = read();
  for (const rival of rivals) {
    const tally = recordOf(rival.id, rival.level, book);
    tally.played++;
    if (playerWon) tally.won++;
    if (rival.won) tally.lost++;
    book[rival.id] = { ...book[rival.id], [rival.level]: tally };
  }
  store.set(KEY, JSON.stringify(book));
}

/** The levels at which the player has beaten this bot at least once. */
export function beatenAt(id: BotId): Level[] {
  const book = read();
  return LEVEL_IDS.filter((level) => recordOf(id, level, book).won > 0);
}
