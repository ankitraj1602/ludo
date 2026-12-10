// Results that could not be written down when their game ended.
//
// A finished game is written into the players' records, or onto a group's
// scoreboard, by another part of the server. If that part cannot be reached at
// that moment, the result must not be lost: it is kept here, in the table's own
// storage, and tried again later, at longer and longer intervals.
//
// Trying again is only safe because every result carries the name of its game,
// and whoever writes it down ignores a game it has already counted. Without
// that, a write that did happen but was not heard to happen would count twice.

import type { FormatId } from '../../src/matchmaking/protocol';
import type { GroupWire } from '../../src/table/protocol';

export type Debt =
  /** A game with strangers, for the players' records. `at` is when it ended. */
  | { type: 'result'; game: string; board: FormatId; at: number; players: { pid: string; won: boolean }[] }
  /** A game among friends, for their group's scoreboard. */
  | { type: 'groupResult'; game: string; group: GroupWire; played: string[]; winners: string[] };

interface Owed {
  debt: Debt;
  /** How often it has been tried since it was put here, and when it is tried next. */
  tries: number;
  next: number;
}

/** The part of a Durable Object's storage this needs. */
export interface Ledger {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
}

/** How long after each failed try the next one comes. After the last, the result is given up, and that is logged as an error. */
export const RETRY_MS = [30_000, 120_000, 600_000, 1_800_000, 7_200_000, 21_600_000];
/** A table cannot owe more than this; a table that does has something wrong with it that trying again will not mend. */
export const MOST_OWED = 16;
const KEY = 'owed';

export class Debts {
  private list: Owed[] | null = null;

  /**
   * @param pay   Writes a result down. Throws if it could not.
   * @param lost  Called for a result that is given up after every try failed.
   */
  constructor(
    private storage: Ledger,
    private pay: (debt: Debt) => Promise<void>,
    private lost: (debt: Debt, err: unknown) => void,
  ) {}

  private async load(): Promise<Owed[]> {
    if (!this.list) this.list = (await this.storage.get<Owed[]>(KEY)) ?? [];
    return this.list;
  }

  private async store(list: Owed[]): Promise<void> {
    this.list = list;
    if (list.length) await this.storage.put(KEY, list);
    else await this.storage.delete(KEY);
  }

  /** Keep a result that could not be written. Returns when it will be tried next. */
  async owe(debt: Debt, now: number): Promise<number> {
    const list = [...(await this.load())];
    while (list.length >= MOST_OWED) this.lost(list.shift()!.debt, new Error('too many results waiting'));
    const next = now + RETRY_MS[0];
    list.push({ debt, tries: 0, next });
    await this.store(list);
    return next;
  }

  /** When the next try is due, or null if nothing is owed. */
  async next(): Promise<number | null> {
    const list = await this.load();
    return list.length ? Math.min(...list.map((o) => o.next)) : null;
  }

  /** Try everything that is due. */
  async settle(now: number): Promise<void> {
    const list = await this.load();
    if (!list.some((o) => o.next <= now)) return;
    const left: Owed[] = [];
    for (const owed of list) {
      if (owed.next > now) {
        left.push(owed);
        continue;
      }
      try {
        await this.pay(owed.debt);
      } catch (err) {
        const tries = owed.tries + 1;
        if (tries < RETRY_MS.length) left.push({ debt: owed.debt, tries, next: now + RETRY_MS[tries] });
        else this.lost(owed.debt, err);
      }
    }
    await this.store(left);
  }
}
