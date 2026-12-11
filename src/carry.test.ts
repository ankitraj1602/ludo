import { beforeEach, describe, expect, it } from 'vitest';
import { CARRIED, pack, unpack, unpacked } from './carry';
import { identify, playerId, playerKey } from './player';
import { store, wipe } from './storage';
import { MOVE_MOST } from './table/protocol';

/** A phone's storage. The tests run outside a browser, so they bring their own. */
function phone(): Map<string, string> {
  const data = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  };
  return data;
}

beforeEach(() => {
  phone();
});

describe('taking the player to another phone', () => {
  it('has nothing to pack on a phone nobody has played online on', () => {
    store.set('name', 'Asha');
    expect(pack()).toBeNull();
  });

  it('packs who the player is and what they have done, and leaves the phone’s settings behind', async () => {
    const key = playerKey();
    store.set('name', 'Asha');
    store.set('stats', '{"computer":{"games":7}}');
    store.set('table', '{"mode":"rush"}');
    store.set('live', '{"at":"room/123456"}');
    const packed = pack()!;
    expect(unpacked(packed)).toEqual({ key, name: 'Asha', stats: '{"computer":{"games":7}}' });
    expect(packed.length).toBeLessThan(MOVE_MOST);

    // The new phone has been played on a little already.
    await identify();
    const old = playerId();
    phone();
    playerKey();
    store.set('name', 'Someone else');
    store.set('rivals', '{"dadi":{}}');
    store.set('table', '{"mode":"surge"}');
    store.set('live', '{"at":"room/999999"}');
    expect(unpack(packed)).toBe(true);
    expect(store.get('key')).toBe(key);
    expect(store.get('name')).toBe('Asha');
    expect(store.get('stats')).toBe('{"computer":{"games":7}}');
    // What the old phone did not have, the new one has no longer: half of one player and half of another is nobody.
    expect(store.get('rivals')).toBe('');
    // A game the phone's last player was in is not this player's to go back to; the phone's own settings stay.
    expect(store.get('live')).toBe('');
    expect(store.get('table')).toBe('{"mode":"surge"}');
    // The server knows the player by the same id as before.
    await identify();
    expect(playerId()).toBe(old);
  });

  it('changes nothing when what arrives is not a packed player', () => {
    const key = playerKey();
    store.set('name', 'Asha');
    const good = pack()!;
    const bad: unknown[] = [
      null,
      42,
      '',
      'not json',
      '[]',
      '{"v":1}',
      JSON.stringify({ v: 2, key, items: { key } }),
      JSON.stringify({ v: 1, items: { key: 'short' } }),
      JSON.stringify({ v: 1, items: { key: 42 } }),
      JSON.stringify({ v: 1, items: { name: 'no key' } }),
      good + ' '.repeat(MOVE_MOST),
    ];
    for (const data of bad) {
      expect(unpack(data), String(data).slice(0, 40)).toBe(false);
      expect(store.get('name')).toBe('Asha');
      expect(store.get('key')).toBe(key);
    }
  });

  it('carries only what it knows, whatever else is put in the pack', () => {
    const key = playerKey();
    const data = JSON.stringify({ v: 1, items: { key, name: 'Asha', muted: '1', evil: 'x', stats: 7 } });
    expect(unpacked(data)).toEqual({ key, name: 'Asha' });
    expect(Object.keys(unpacked(data)!).every((name) => (CARRIED as readonly string[]).includes(name))).toBe(true);
  });
});

describe('deleting everything on the phone', () => {
  it('removes all the game kept and nothing else', () => {
    const data = phone();
    playerKey();
    store.set('name', 'Asha');
    store.set('groups', '[]');
    data.set('other-app.setting', 'kept');
    wipe();
    expect([...data.keys()]).toEqual(['other-app.setting']);
    // Whoever plays next is somebody new.
    expect(store.get('key')).toBe('');
  });
});
