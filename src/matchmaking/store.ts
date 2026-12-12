// What the matchmaking service keeps, and the one thing it asks of a database.

/** A table that is filling. */
export interface Lobby {
  id: string;
  /** The places given out at this table so far. */
  members: string[];
  seats: number;
  /** When it stops waiting, in milliseconds since 1970. */
  closes: number;
}

/** Everything remembered about one format. A few hundred bytes, however many people play. */
export interface Queue {
  /** The lobby new players are sent to, if one is open. */
  lobby: Lobby | null;
  /** The usual time between two players arriving, smoothed, in milliseconds. */
  gapMs: number;
  /** When the last player arrived. */
  last: number;
}

/**
 * Whether two copies of a lobby say the same thing: the same table, with the
 * same places given out. A store that keeps a copy in memory has to write the
 * record again whenever they do not. Writing it only when a new table opens
 * is not enough: the copy in memory can be lost at any time, and a table that
 * was full would then be remembered with only its first player, and be
 * handed to the next ones who come.
 */
export const sameLobby = (a: Lobby | null | undefined, b: Lobby | null | undefined): boolean =>
  (a?.id ?? '') === (b?.id ?? '') && (a?.members.join() ?? '') === (b?.members.join() ?? '');

/**
 * The database, as the service sees it: one record per key, changed in one
 * atomic step. Two requests for the same key must never both read the old
 * record, or two players would each be told they are first.
 *
 * Every database has a way to do this: a transaction that locks the row
 * (SQL: SELECT ... FOR UPDATE), a write that only succeeds if the record has
 * not changed since it was read, retried if it has (DynamoDB, Firestore,
 * Redis WATCH), or a single-threaded owner of the record (a Durable Object).
 */
export interface Store {
  update<T>(key: string, change: (queue: Queue | null) => { next: Queue | undefined; result: T }): Promise<T>;
}

/** A store in memory, for tests and simulations. It counts what a real database would be asked to do. */
export class MemoryStore implements Store {
  private queues = new Map<string, Queue>();
  updates = 0;

  update<T>(key: string, change: (queue: Queue | null) => { next: Queue | undefined; result: T }): Promise<T> {
    this.updates++;
    const { next, result } = change(this.queues.get(key) ?? null);
    if (next) this.queues.set(key, next);
    return Promise.resolve(result);
  }

  peek(key: string): Queue | null {
    return this.queues.get(key) ?? null;
  }
}
