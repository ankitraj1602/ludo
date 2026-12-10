// What the Worker and its Durable Objects have in common.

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

/** The one matchmaker. It does a few microseconds of work per player, so one copes with a very busy game. */
export const matchmaker = (env: Env): DurableObjectStub<Matchmaker> => env.MATCH.get(env.MATCH.idFromName('all'));
