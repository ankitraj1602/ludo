// The player, packed up to be taken to another phone.
//
// There is no account to sign in to on the new phone. What makes a player the
// same player is their key; what makes the game feel like theirs is what the
// old phone kept beside it. Both are packed here into one piece of text, which
// the old phone hands to the game server under a number and the new phone
// fetches with that number (see net/data.ts, and server/src/player.ts).

import { store } from './storage';
import { isKey, MOVE_MOST } from './table/protocol';

/**
 * What is packed, by the name it is stored under: who the player is, what they
 * are called, their records against the computer and against each computer
 * player, and their groups of friends. Settings stay behind; they belong to
 * the phone.
 */
export const CARRIED = ['key', 'name', 'stats', 'rivals', 'groups'] as const;
const VERSION = 1;

/** Everything on this phone that is the player, or null if there is no player here yet. */
export function pack(): string | null {
  const key = store.get('key');
  if (!isKey(key)) return null;
  const items: Record<string, string> = {};
  for (const name of CARRIED) {
    const value = store.get(name);
    if (value) items[name] = value;
  }
  return JSON.stringify({ v: VERSION, key, items });
}

/** What `pack` made, checked. Null if it is anything else: it came over a network. */
export function unpacked(data: unknown): Record<string, string> | null {
  if (typeof data !== 'string' || data.length > MOVE_MOST) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(data);
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) return null;
  const { v, items } = raw as { v?: unknown; items?: unknown };
  if (v !== VERSION || typeof items !== 'object' || items === null) return null;
  const found: Record<string, string> = {};
  for (const name of CARRIED) {
    const value = (items as Record<string, unknown>)[name];
    if (typeof value === 'string' && value) found[name] = value;
  }
  return isKey(found.key) ? found : null;
}

/**
 * Make this phone the player that was packed. What the phone had of its own
 * under the same names is replaced, and what the pack does not have is
 * removed: half of one player and half of another is nobody. Returns false,
 * and changes nothing, if `data` is not a pack.
 */
export function unpack(data: unknown): boolean {
  const items = unpacked(data);
  if (!items) return false;
  for (const name of CARRIED) {
    if (items[name]) store.set(name, items[name]);
    else store.remove(name);
  }
  // A game the old player of this phone was in is not this player's to go back to, and the copy of the
  // server's record that was here is not this player's record: theirs is asked for.
  store.remove('live');
  store.remove('record');
  // Nor is a game they had not finished on this phone, or the kind of game they played last.
  store.remove('game');
  store.remove('last');
  // Who they had muted is theirs too: the marks a phone knows strangers by are given to one player and mean nothing to another.
  store.remove('voice');
  return true;
}
