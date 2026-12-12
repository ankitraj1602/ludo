import { beforeEach, describe, expect, it } from 'vitest';
import { pack, unpack } from './carry';
import { identify, playerKey } from './player';
import { cleanFriends, cleanStanding, emptyStanding, myRecord, noteCounted, noteGameOn, setRecord, share, wanted } from './record';
import { type FriendRecord, MOST_FRIENDS, type Standing } from './table/protocol';

beforeEach(() => {
  // The tests run outside a browser, so they bring their own storage.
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
});

const pid = (n: number): string => String(n).padStart(32, '0');
const standing = (played: number, won: number): Standing => ({ ...emptyStanding(), played, won, friends: [played, won] });
const friend = (n: number, at: number, name = `F${n}`): FriendRecord => ({ pid: pid(n), name, ludo: [3, 2, 1], snakes: [0, 0, 0], at });

describe("this phone's copy of the player's record", () => {
  it('is empty, and wanted from the server, on a phone that has never asked', () => {
    expect(myRecord()).toEqual({ ludo: emptyStanding(), snakes: emptyStanding(), friends: [], at: 0, stale: false });
    expect(wanted(1_000_000_000)).toBe(true);
  });

  it('is what the server last sent, and is not asked for again for a while', () => {
    setRecord({ ludo: standing(9, 4), snakes: null, friends: [friend(1, 50)] }, 1000);
    expect(myRecord()).toMatchObject({ ludo: { played: 9, won: 4 }, snakes: { played: 0 }, at: 1000, stale: false });
    expect(myRecord().friends).toEqual([friend(1, 50)]);
    expect(wanted(1000 + 60_000)).toBe(false);
    expect(wanted(1000 + 24 * 60 * 60 * 1000)).toBe(true);
  });

  it('is behind from the start of a game against people until the server says how the game was counted', () => {
    setRecord({ ludo: standing(9, 4), snakes: null, friends: [friend(1, 50), friend(2, 40)] }, 1000);
    noteGameOn();
    expect(wanted(1001)).toBe(true);
    noteCounted('ludo', standing(10, 5), [{ ...friend(2, 90), ludo: [4, 3, 1] }]);
    expect(wanted(1001)).toBe(false);
    const record = myRecord();
    expect(record.ludo).toMatchObject({ played: 10, won: 5 });
    expect(record.snakes.played).toBe(0);
    // The friend who was in the game is brought up to date and moves to the front; the other is kept.
    expect(record.friends.map((f) => [f.pid, f.ludo[0]])).toEqual([
      [pid(2), 4],
      [pid(1), 3],
    ]);
  });

  it('counts the two games apart', () => {
    noteCounted('snakes', standing(2, 1), []);
    expect(myRecord()).toMatchObject({ ludo: { played: 0 }, snakes: { played: 2, won: 1 } });
  });

  it('keeps only so many friends, the ones played with most recently', () => {
    const many = Array.from({ length: MOST_FRIENDS + 5 }, (_, i) => friend(i, i));
    setRecord({ ludo: null, snakes: null, friends: many });
    const kept = myRecord().friends;
    expect(kept).toHaveLength(MOST_FRIENDS);
    expect(kept[0].at).toBe(MOST_FRIENDS + 4);
  });

  it('makes whatever arrives safe to show', () => {
    expect(cleanStanding(null)).toEqual(emptyStanding());
    expect(cleanStanding({ played: '7', won: -2, streak: 1.5, best: 3, anyone: [2], table: { '2': [4, 1], teams: 'x' } })).toEqual({
      ...emptyStanding(),
      best: 3,
      anyone: [2, 0],
      table: { ...emptyStanding().table, '2': [4, 1] },
    });
    expect(cleanFriends('no')).toEqual([]);
    expect(
      cleanFriends([
        friend(1, 5, '  Ravi\u0000  '),
        friend(1, 9, 'Twice'),
        { pid: 'not an id', name: 'X', ludo: [1, 1, 0], snakes: [0, 0, 0], at: 1 },
        { ...friend(2, 7), ludo: 'x', snakes: [1, -1, 2.5] },
        null,
      ]),
    ).toEqual([
      { pid: pid(2), name: 'F2', ludo: [0, 0, 0], snakes: [1, 0, 0], at: 7 },
      { pid: pid(1), name: 'Ravi', ludo: [3, 2, 1], snakes: [0, 0, 0], at: 5 },
    ]);
  });

  it('says how much was won as a whole percentage', () => {
    expect(share([0, 0])).toBe(0);
    expect(share([3, 2])).toBe(67);
    expect(share([4, 4])).toBe(100);
  });

  it('is not taken to another phone, and is not kept by a phone another player moves onto', async () => {
    playerKey();
    await identify();
    setRecord({ ludo: standing(9, 4), snakes: null, friends: [] }, 1000);
    const packed = pack()!;
    expect(packed).not.toContain('"record"');
    expect(unpack(packed)).toBe(true);
    // The server is asked for the record of whoever is on the phone now.
    expect(myRecord()).toMatchObject({ ludo: { played: 0 }, at: 0 });
    expect(wanted()).toBe(true);
  });
});
