// What the Worker and its Durable Objects have in common.

import { type FormatId, pickShard, shardCount, shardOf } from '../../src/matchmaking/protocol';
import type { Setup } from '../../src/table/table';
import type { Guard } from './guesses';
import type { Matchmaker } from './matchmaker';
import type { TableRoom } from './room';

export interface Env {
  TABLE: DurableObjectNamespace<TableRoom>;
  MATCH: DurableObjectNamespace<Matchmaker>;
  /** Counts the wrong room numbers each address tries (see guesses.ts). */
  GUARD: DurableObjectNamespace<Guard>;
  DB: D1Database;
  /** Counts what each address asks of the server (see guard.ts). */
  LIMIT: RateLimit;
  /** Counts the error reports each address sends. */
  REPORTS: RateLimit;
  /** How many messages one connection may send in ten seconds before it is cut (see Meter in guard.ts). */
  MESSAGE_LIMIT: number;
  /** How many wrong room numbers one address may try in ten minutes (see Guesses in guard.ts). */
  GUESS_LIMIT: number;
  /** Who to write to about privacy, shown on the privacy page (see privacy.ts). An address, or empty until there is one. */
  CONTACT?: string;
  /** The person who answers complaints about the game, by name. The law in India wants one named on the rules page. */
  OFFICER?: string;
  /** How many copies of matchmaking each format is split over (see src/matchmaking/protocol.ts). One, unless one is not enough. */
  MATCH_SHARDS?: number;
}

/** What the Worker tells a table about a connection it passes on. */
export interface Pass {
  setup: Setup;
  /** A room is being made: the table must be unused. */
  create?: boolean;
  /** A table that must be there already: a room joined by its number, or a game being come back to. */
  find?: boolean;
  /** The place matchmaking counted for this player. */
  ticket?: string;
}

export const PASS_HEADER = 'x-ludo-pass';

// Matchmaking is one object per format and copy. A format's players never meet another format's, so they never wait
// on each other's object either; and a format that outgrows one object is given more by raising MATCH_SHARDS.
const copy = (env: Env, format: FormatId, shard: number): DurableObjectStub<Matchmaker> =>
  env.MATCH.get(env.MATCH.idFromName(`${format}/${shard}`));

/** Where a player who wants a game of this format is sent, and which copy that is. */
export function matchmakerFor(env: Env, format: FormatId): { match: DurableObjectStub<Matchmaker>; shard: number } {
  const shard = pickShard(shardCount(env.MATCH_SHARDS));
  return { match: copy(env, format, shard), shard };
}

/** The copy of matchmaking that opened a lobby. */
export const matchmakerOf = (env: Env, format: FormatId, lobby: string): DurableObjectStub<Matchmaker> =>
  copy(env, format, shardOf(lobby, shardCount(env.MATCH_SHARDS)));
