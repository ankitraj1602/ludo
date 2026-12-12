// What is asked of the matchmaking service, and what it answers.
//
// Matchmaking only decides which table a player goes to. The table itself is
// another part of the server (see table/table.ts), so the service never sees a
// move and has nothing to run while a game is on.

import type { PlayId } from '../engine/play';

/** Raised whenever a request or reply changes shape, so an old app is told to update instead of misbehaving. */
export const PROTOCOL = 1;

/**
 * The kinds of public game. Few on purpose: every player waiting in one format
 * is a player who cannot be matched in another, so each format added makes all
 * of them slower to fill.
 */
export const FORMATS = {
  duel: { mode: 'rush', seats: 2 },
  table: { mode: 'rush', seats: 4 },
  /** Snakes & Ladders on the short board: a few minutes a game, and as many at the table as play it at home. */
  snakes: { mode: 'sprint', seats: 4 },
} as const satisfies Record<string, { mode: PlayId; seats: number }>;

export type FormatId = keyof typeof FORMATS;
export const isFormat = (value: unknown): value is FormatId => typeof value === 'string' && Object.hasOwn(FORMATS, value);

/** Ids are random. The service only stores and compares them. */
const ID = /^[a-z0-9]{12,40}$/;
export const isId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);

/** A fresh random id: 20 characters, about 100 bits. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(bytes, (b) => (b % 36).toString(36)).join('');
}

/**
 * Matchmaking for a format can be split over several copies of the service
 * ("shards"), each with a share of the players looking for a game. One copy
 * is plenty for a very busy game (see the README), and the only reason to
 * have more is that one is no longer enough: every split makes each share
 * slower to fill a table.
 *
 * A lobby belongs to the copy that opened it, and its id says which: the
 * first two characters are that copy's number. So a table can tell the right
 * copy that it has closed, whatever the number of copies has become since.
 */
export const MOST_SHARDS = 36 * 36;

/** How many copies to use, from a setting that may be missing or nonsense. */
export function shardCount(setting: unknown): number {
  const n = Math.floor(Number(setting));
  return n >= 1 ? Math.min(n, MOST_SHARDS) : 1;
}

/** The copy a new player is sent to: any of them, evenly. */
export const pickShard = (shards: number, random: () => number = Math.random): number =>
  Math.min(shards - 1, Math.floor(random() * shards));

/** A fresh id for a lobby opened by the copy with this number. */
export const lobbyId = (shard: number): string => shard.toString(36).padStart(2, '0') + newId().slice(2);

/**
 * The copy that opened a lobby. If there are fewer copies now than when it was opened, the answer is another
 * copy, which has never heard of the lobby and ignores what it is told about it: the lobby runs out by itself.
 */
export function shardOf(lobby: string, shards: number): number {
  const n = Number.parseInt(lobby.slice(0, 2), 36);
  return Number.isInteger(n) ? n % shards : 0;
}

export interface JoinRequest {
  v: number;
  format: FormatId;
  /**
   * The place being asked for: a fresh id for every player looking for a game.
   * Sending the same id again repeats the answer, so a request that was
   * retried is not counted twice.
   */
  peer: string;
  /** A lobby this player was sent to and that had no seat for them after all. */
  dead?: string;
}

export type JoinReply =
  /**
   * The table to go to: the id of its lobby, how many seats it has and how
   * long it still waits before starting with whoever is there. `first` says
   * the player is the one it was opened for.
   */
  { ok: true; lobby: string; seats: number; waitMs: number; first: boolean } | { ok: false; error: 'version' | 'request' };

/** Sent when a player gives up waiting. Best effort: a lobby whose players just vanish runs out by itself. */
export interface LeaveRequest {
  v: number;
  format: FormatId;
  lobby: string;
  peer: string;
}
