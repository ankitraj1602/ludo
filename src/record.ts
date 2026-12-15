// The player's record against people on other phones, as this phone last
// heard it from the game server.
//
// The server counts those games, since it saw them, and keeps the record (see
// server/src/records.ts). This is a copy for showing: it is replaced whenever
// the server sends the record, which it does at the end of every game it
// counts, and asked for again when it may be out of date (see `wanted`).
// Nothing here is ever counted by the phone itself.
//
// Games against the computer are another thing: those are counted on the
// phone and nowhere else (see stats.ts).

import { load, save } from './storage';
import {
  type About,
  type Cell,
  cleanName,
  type Family,
  type FriendRecord,
  MOST_FRIENDS,
  PID_LENGTH,
  type Standing,
  TABLE_KEYS,
  type TableKey,
  type Versus,
} from './table/protocol';

export interface MyRecord {
  ludo: Standing;
  snakes: Standing;
  /** The people played with in rooms, the latest first. */
  friends: FriendRecord[];
  /** When the server was last asked for the whole of it. Nought: never. */
  at: number;
  /** A game has been played since that the server has not been heard from about. */
  stale: boolean;
}

/** What the server sends when asked for the whole record, or what a phone makes of an answer that is not one. */
export interface Fetched {
  ludo: Standing | null;
  snakes: Standing | null;
  friends: FriendRecord[];
}

const KEY = 'record';
/** A copy older than this is asked for again when the player looks at it, in case they played on another phone. */
const FRESH_MS = 6 * 60 * 60 * 1000;

const count = (x: unknown): number => (Number.isSafeInteger(x) && (x as number) > 0 ? (x as number) : 0);
const cell = (x: unknown): Cell => (Array.isArray(x) ? [count(x[0]), count(x[1])] : [0, 0]);
const versus = (x: unknown): Versus => (Array.isArray(x) ? [count(x[0]), count(x[1]), count(x[2])] : [0, 0, 0]);
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;

export const emptyStanding = (): Standing => ({
  played: 0,
  won: 0,
  streak: 0,
  best: 0,
  anyone: [0, 0],
  friends: [0, 0],
  table: Object.fromEntries(TABLE_KEYS.map((key) => [key, [0, 0]])) as Record<TableKey, Cell>,
});

/** A standing that came over the network or out of storage, made safe to show. */
export function cleanStanding(raw: unknown): Standing {
  if (!isObject(raw)) return emptyStanding();
  const table = isObject(raw.table) ? raw.table : {};
  return {
    played: count(raw.played),
    won: count(raw.won),
    streak: count(raw.streak),
    best: count(raw.best),
    anyone: cell(raw.anyone),
    friends: cell(raw.friends),
    table: Object.fromEntries(TABLE_KEYS.map((key) => [key, cell(table[key])])) as Record<TableKey, Cell>,
  };
}

/** What may be known of somebody else at the table, as it came over the network, made safe to show. */
export function cleanAbout(raw: unknown): About {
  const r = isObject(raw) ? raw : {};
  return { ludo: cell(r.ludo), snakes: cell(r.snakes) };
}

/** The friends in a list that came over the network or out of storage: those that are friends, the latest first. */
export function cleanFriends(raw: unknown): FriendRecord[] {
  if (!Array.isArray(raw)) return [];
  const friends: FriendRecord[] = [];
  for (const x of raw) {
    if (!isObject(x) || typeof x.pid !== 'string' || !new RegExp(`^[0-9a-f]{${PID_LENGTH}}$`).test(x.pid)) continue;
    if (friends.some((friend) => friend.pid === x.pid)) continue;
    friends.push({ pid: x.pid, name: cleanName(x.name), ludo: versus(x.ludo), snakes: versus(x.snakes), at: count(x.at) });
  }
  return friends.sort((a, b) => b.at - a.at).slice(0, MOST_FRIENDS);
}

/** The record as this phone has it. */
export function myRecord(): MyRecord {
  const raw = load(KEY);
  const r = isObject(raw) ? raw : {};
  return {
    ludo: cleanStanding(r.ludo),
    snakes: cleanStanding(r.snakes),
    friends: cleanFriends(r.friends),
    at: count(r.at),
    stale: r.stale === true,
  };
}

/** A game against people has begun: until the server says how it was counted, the copy here is behind. */
export function noteGameOn(): void {
  save(KEY, { ...myRecord(), stale: true });
}

/** The server counted a game: the record in that game as it now stands, and the friends who were in it. */
export function noteCounted(family: Family, standing: unknown, friends: unknown): void {
  const record = myRecord();
  const met = cleanFriends(friends);
  const others = record.friends.filter((friend) => !met.some((x) => x.pid === friend.pid));
  save(KEY, { ...record, [family]: cleanStanding(standing), friends: cleanFriends([...met, ...others]), stale: false });
}

/** The whole record, fresh from the server. */
export function setRecord(fetched: Fetched, now = Date.now()): void {
  save(KEY, {
    ludo: cleanStanding(fetched.ludo),
    snakes: cleanStanding(fetched.snakes),
    friends: cleanFriends(fetched.friends),
    at: now,
    stale: false,
  } satisfies MyRecord);
}

/** Whether the server should be asked: a game ended without word from it, or the copy is old, or there is none. */
export function wanted(now = Date.now()): boolean {
  const { at, stale } = myRecord();
  return stale || now - at > FRESH_MS;
}

/** Won out of played, as a whole percentage. Nought for nothing played. */
export const share = ([played, won]: Cell): number => (played > 0 ? Math.round((won / played) * 100) : 0);
