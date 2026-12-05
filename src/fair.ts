// Verifiable dice.
//
// Before the first roll the host publishes a commitment: SHA-256 of the dice
// seed plus a random salt. The seed itself stays hidden (guests never receive
// the generator state). When the game ends the host reveals seed and salt, and
// every player's device re-plays the whole game from that seed. If any roll had
// been altered, the replay would not reproduce the final board.

import { act, createGame, type Action, type GameState, type ModeId } from './engine/game';

export interface FairSecret {
  seed: number;
  salt: string;
  commit: string;
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export const commitment = (seed: number, salt: string): Promise<string> => sha256Hex(`ludo-nova:${seed}:${salt}`);

export async function newFairSecret(): Promise<FairSecret> {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0];
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  return { seed, salt, commit: await commitment(seed, salt) };
}

/** Hide the dice generator before a state leaves the host. */
export const maskState = (s: GameState): GameState => ({ ...s, rng: 0 });

export interface Setup {
  mode: ModeId;
  seats: number[];
  teams: boolean;
}

/** Re-play a finished game from its seed and check it ends on the same board. */
export async function verifyGame(
  setup: Setup, commit: string, seed: number, salt: string, log: Action[], final: GameState,
): Promise<boolean> {
  if ((await commitment(seed, salt)) !== commit) return false;
  let s = createGame({ ...setup, seed });
  for (const action of log) s = act(s, action).state;
  return (
    s.phase === 'over' &&
    JSON.stringify(s.players) === JSON.stringify(final.players) &&
    JSON.stringify(s.winners) === JSON.stringify(final.winners)
  );
}
