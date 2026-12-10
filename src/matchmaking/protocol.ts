// What is asked of the matchmaking service, and what it answers.
//
// Matchmaking only decides which table a player goes to. The table itself is
// another part of the server (see table/table.ts), so the service never sees a
// move and has nothing to run while a game is on.

import type { ModeId } from '../engine/game';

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
} as const satisfies Record<string, { mode: ModeId; seats: number }>;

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
  | { ok: true; lobby: string; seats: number; waitMs: number; first: boolean }
  | { ok: false; error: 'version' | 'request' };

/** Sent when a player gives up waiting. Best effort: a lobby whose players just vanish runs out by itself. */
export interface LeaveRequest {
  v: number;
  format: FormatId;
  lobby: string;
  peer: string;
}
