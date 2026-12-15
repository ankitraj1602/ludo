// Who the player is. There is no login. The first time it is needed, the
// device makes up a random key and keeps it; that key is the player from then
// on. It is sent only to the game server, which knows the player by a hash of
// it (the id), and it is the id, never the key, that friends' phones are told.
// So nobody can pass for somebody else, and nobody had to sign up.

import { sha256Hex } from './fair';
import { store } from './storage';
import { cleanFace, type FaceId, isKey, PID_LENGTH, pidText } from './table/protocol';

let id = '';

export function playerKey(): string {
  const saved = store.get('key');
  if (isKey(saved)) return saved;
  const key = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
  store.set('key', key);
  return key;
}

/** Work out the player's id. Done once, before anything is shown. */
export async function identify(): Promise<void> {
  id = (await sha256Hex(pidText(playerKey()))).slice(0, PID_LENGTH);
}

export const playerId = (): string => id;

/** The name the player typed for themselves, or nothing. */
export const playerName = (): string => store.get('name');

/** The picture the player chose for themselves, or undefined: the first letter of their name stands in for it. */
export const playerFace = (): FaceId | undefined => cleanFace(store.get('face'));
export const chooseFace = (face: FaceId): void => store.set('face', face);
