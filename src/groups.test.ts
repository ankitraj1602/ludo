import { beforeEach, describe, expect, it } from 'vitest';
import { findGroup, type GroupWire, gamesOf, groups, keepGroup, MAX_GROUPS, parseGroup, removeGroup, standings } from './groups';
import { identify, playerId, playerKey } from './player';
import { EMPTY, finished, noteFinish, noteStart, setTally, started, tallyOf } from './stats';

const B = 'bbbbbbbbbbbbbbbb';
const C = 'cccccccccccccccc';
const D = 'dddddddddddddddd';
let ME = '';

const group = (id = 'group0000000001', pids = [ME, B, C]): GroupWire => ({
  id,
  members: pids.map((pid) => ({ pid, name: pid === ME ? 'Me' : pid[0].toUpperCase() })),
  table: { mode: 'rush', count: pids.length, teams: false, level: 'pro' },
  score: {},
});

/** The tests run outside a browser, so they bring their own storage. */
beforeEach(async () => {
  const data = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
  await identify();
  ME = playerId();
});

describe('the player', () => {
  it('has a key that stays the same and an id made from it', async () => {
    const key = playerKey();
    expect(key).toMatch(/^[a-f0-9]{64}$/);
    expect(playerKey()).toBe(key);
    expect(ME).toMatch(/^[a-f0-9]{32}$/);
    expect(key).not.toContain(ME);
    await identify();
    expect(playerId()).toBe(ME);
  });
});

describe('group scoreboard', () => {
  it('puts the player with the most wins first, and of those level on wins the one with fewer games', () => {
    const g = { ...group(), score: { [ME]: [3, 1], [B]: [2, 1], [C]: [3, 2] } as GroupWire['score'] };
    expect(standings(g).map((s) => [s.pid, s.games, s.wins])).toEqual([
      [C, 3, 2],
      [B, 2, 1],
      [ME, 3, 1],
    ]);
    expect(gamesOf(g)).toBe(3);
  });

  it('shows a member who has not played yet with nothing', () => {
    expect(standings(group()).map((s) => s.games + s.wins)).toEqual([0, 0, 0]);
    expect(gamesOf(group())).toBe(0);
  });
});

describe('a group from the server', () => {
  it('is taken as it is when sound', () => {
    const g = { ...group(), score: { [ME]: [2, 1], [B]: [2, 1] } };
    expect(parseGroup(JSON.parse(JSON.stringify(g)))).toEqual(g);
  });

  it('is refused when its shape is wrong', () => {
    const g = group();
    for (const bad of [
      null,
      'group',
      {},
      { ...g, id: '../x' },
      { ...g, members: [] },
      { ...g, members: [g.members[0]] },
      { ...g, members: [g.members[0], g.members[0]] },
      { ...g, members: [...g.members, { pid: 7, name: 'x' }] },
      { ...g, members: Array.from({ length: 7 }, (_, i) => ({ pid: `player${i}0000000000`, name: 'x' })) },
    ]) {
      expect(parseGroup(bad)).toBeNull();
    }
  });

  it('has its names, settings and scores cleaned', () => {
    const parsed = parseGroup({
      id: 'group0000000001',
      members: [
        { pid: ME, name: '  A very long name indeed  ' },
        { pid: B, name: '' },
      ],
      table: { mode: 'chess', count: 1, teams: true, level: 'god' },
      score: { [ME]: [3, 9], [B]: [-1, 2], [D]: [5, 5], extra: 'x' },
    })!;
    expect(parsed.members.map((m) => m.name)).toEqual(['A very long na', 'Player']);
    expect(parsed.table).toEqual({ mode: 'classic', count: 2, teams: false, level: 'pro' });
    // Wins cannot exceed games, a score needs a game, and only members have one.
    expect(parsed.score).toEqual({ [ME]: [3, 3] });
  });
});

describe('groups on the phone', () => {
  it('keeps, finds and removes them', () => {
    keepGroup(group('group0000000001'), true, 1);
    keepGroup(group('group0000000002', [ME, B]), true, 2);
    expect(groups().map((g) => g.id)).toEqual(['group0000000002', 'group0000000001']);
    expect(findGroup('group0000000001')?.members).toHaveLength(3);
    expect(findGroup('nope')).toBeNull();
    removeGroup('group0000000002');
    expect(groups().map((g) => g.id)).toEqual(['group0000000001']);
  });

  it("takes the scores the group's own room sends, and keeps its own until then", () => {
    keepGroup({ ...group(), score: { [ME]: [4, 2] } });
    // A game starting in a room with a number does not know the scores yet.
    const kept = keepGroup({ ...group(), members: group().members.map((m) => ({ ...m, name: `${m.name}!` })) }, false);
    expect(kept.score).toEqual({ [ME]: [4, 2] });
    expect(kept.members[1].name).toBe('B!');
    expect(keepGroup({ ...group(), score: { [ME]: [5, 2] } }).score).toEqual({ [ME]: [5, 2] });
    expect(groups()).toHaveLength(1);
  });

  it('keeps only the most recent ones', () => {
    for (let i = 0; i < MAX_GROUPS + 3; i++) keepGroup(group(`group${String(i).padStart(10, '0')}`), true, i);
    const kept = groups();
    expect(kept).toHaveLength(MAX_GROUPS);
    expect(kept[0].id).toBe(`group${String(MAX_GROUPS + 2).padStart(10, '0')}`);
  });

  it('shows only groups its player is in, and nothing from storage that is not sound', () => {
    localStorage.setItem('ludo.groups', JSON.stringify([group('group0000000001', [B, C]), { id: 7 }, group('group0000000002')]));
    expect(groups().map((g) => g.id)).toEqual(['group0000000002']);
    localStorage.setItem('ludo.groups', '{not json');
    expect(groups()).toEqual([]);
  });
});

describe("the player's own record", () => {
  it('counts a game from its start and a win at its end', () => {
    let t = started(EMPTY);
    expect(t).toMatchObject({ games: 1, wins: 0, open: true });
    t = finished(t, true);
    expect(t).toMatchObject({ games: 1, wins: 1, streak: 1, best: 1, open: false });
  });

  it('tracks the longest run of wins', () => {
    let t = EMPTY;
    for (const won of [true, true, false, true]) t = finished(started(t), won);
    expect(t).toMatchObject({ games: 4, wins: 3, streak: 1, best: 2 });
  });

  it('treats a game that was never finished as not won', () => {
    let t = finished(started(EMPTY), true);
    t = started(t); // walked out of this one
    t = started(t);
    expect(t).toMatchObject({ games: 3, wins: 1, streak: 0, best: 1 });
  });

  it('does not count an ending twice', () => {
    const t = finished(finished(started(EMPTY), true), true);
    expect(t.wins).toBe(1);
  });

  it('keeps each kind of game apart on the phone', () => {
    noteStart('duel');
    noteFinish('duel', true);
    noteStart('computer');
    noteFinish('computer', false);
    expect(tallyOf('duel')).toMatchObject({ games: 1, wins: 1 });
    expect(tallyOf('computer')).toMatchObject({ games: 1, wins: 0 });
    expect(tallyOf('table')).toEqual(EMPTY);
  });

  it("takes the server's count for a game with strangers when it arrives", () => {
    noteStart('duel');
    setTally('duel', { games: 9, wins: 4, streak: 2, best: 3 });
    expect(tallyOf('duel')).toEqual({ games: 9, wins: 4, streak: 2, best: 3, open: false });
    // The game it was sent for is over, so the ending is not counted again.
    noteFinish('duel', true);
    expect(tallyOf('duel').wins).toBe(4);
  });
});
