// Verifiable dice.
//
// Before the first roll the host publishes a commitment: SHA-256 of the dice
// seed plus a random salt. The seed itself stays hidden (guests never receive
// the generator state). When the game ends the host reveals seed and salt, and
// every player's device re-plays the whole game from that seed. If any roll had
// been altered, the replay would not go the way the game went: an action that
// was played would not be there to play, or the board at the end would be
// another one.

import type { Action } from './engine/game';
import { type AnyState, createPlay, type PlayId, play } from './engine/play';
import { reseed } from './engine/rng';

export interface FairSecret {
  seed: number;
  salt: string;
  commit: string;
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** What is hashed to lock the dice. */
export const commitText = (seed: number, salt: string): string => `ludo-nova:${seed}:${salt}`;

export const commitment = (seed: number, salt: string): Promise<string> => sha256Hex(commitText(seed, salt));

export async function newFairSecret(): Promise<FairSecret> {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0];
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  return { seed, salt, commit: await commitment(seed, salt) };
}

/** Hide the dice generator before a state leaves the host. */
export const maskState = <S extends AnyState>(s: S): S => ({ ...s, rng: 0 });

export interface Setup {
  mode: PlayId;
  seats: number[];
  teams: boolean;
}

/** Where a phone that did not see the game from its first roll starts its replay. */
export interface Base {
  /** The position it was given, with the dice generator hidden. */
  state: AnyState;
  /** How many numbers the generator had drawn by then. */
  drawn: number;
}

/**
 * Re-play a finished game from its seed and check it ends on the same board.
 * A phone that joined part of the way through, because it reconnected or the
 * game moved to another phone, replays from the position it was given then.
 */
export async function verifyGame(
  setup: Setup,
  commit: string,
  seed: number,
  salt: string,
  log: Action[],
  final: AnyState,
  base?: Base | null,
): Promise<boolean> {
  if ((await commitment(seed, salt)) !== commit) return false;
  let s = base ? reseed(base.state, seed, base.drawn) : createPlay({ ...setup, seed });
  for (const action of log) {
    const result = play(s, action);
    // Every action in the log was played. If the rules refuse one here, because with these dice the move is not
    // there to make or the game is already over, the dice it was played with were not these. The board at the
    // end is not check enough by itself: in Snakes & Ladders two different games can end on the same squares.
    if (!result.events.length) return false;
    s = result.state;
  }
  return (
    s.phase === 'over' &&
    JSON.stringify(s.players) === JSON.stringify(final.players) &&
    JSON.stringify(s.winners) === JSON.stringify(final.winners)
  );
}
