import { beforeEach, describe, expect, it } from 'vitest';
import { pack, unpack } from './carry';
import type { Action } from './engine/game';
import { type AnyState, createPlay, isSnakes, type PlayId, play } from './engine/play';
import { forget, type KeptGame, keep, kept, kindOf, lastGame, markOf, noteLast, packLog, unpackLog } from './kept';
import { identify } from './player';
import type { SeatInfo } from './session';
import { load, save, store } from './storage';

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

const person = (seat: number, name: string): SeatInfo => ({ seat, name, kind: 'human', owner: 'local' });
const computer = (seat: number, name: string, bot: SeatInfo['bot'] = 'dadi', level: SeatInfo['level'] = 'pro'): SeatInfo => ({
  seat,
  name,
  kind: 'bot',
  bot,
  level,
  owner: 'bot',
});

/** A game of four against the computer, with nothing played yet. */
const fresh = (
  mode: PlayId = 'rush',
  lineup = [person(0, 'Asha'), computer(1, 'Dadi'), computer(2, 'Rocky', 'rocky', 'easy'), computer(3, 'Mei', 'mei')],
) => {
  const game: KeptGame = {
    mode,
    teams: false,
    seed: 20261212,
    lineup,
    seats: lineup.map((s) => ({ ...s })),
    viewSeat: 0,
    log: [],
    memories: {},
  };
  const state = createPlay({ mode, seats: lineup.map((s) => s.seat), teams: false, seed: game.seed });
  return { game, state };
};

/** Play on, always the first thing the rules allow, for so many actions or until the game ends. */
function advance(game: KeptGame, from: AnyState, actions: number): AnyState {
  let state = from;
  for (let n = 0; n < actions && state.phase !== 'over'; n++) {
    const action: Action = state.phase === 'roll' || isSnakes(state) ? { type: 'roll' } : { type: 'move', token: state.legal[0] };
    state = step(game, state, action);
  }
  return state;
}

function step(game: KeptGame, state: AnyState, action: Action): AnyState {
  const result = play(state, action);
  expect(result.events.length).toBeGreaterThan(0);
  game.log.push(action);
  return result.state;
}

/** What is in storage for the kept game, to be damaged. */
const stored = () => load('game') as Record<string, unknown>;

describe('the actions of a game, written down', () => {
  it('come back as they were', () => {
    const log: Action[] = [
      { type: 'roll' },
      { type: 'move', token: 3 },
      { type: 'roll' },
      { type: 'leave', seat: 5 },
      { type: 'move', token: 0 },
    ];
    expect(packLog(log)).toBe('r3rL50');
    expect(unpackLog(packLog(log))).toEqual(log);
    expect(unpackLog('')).toEqual([]);
  });

  it('are refused if they are anything else', () => {
    for (const text of ['x', 'r4', 'rL', 'rL6', 'L', 'r r', 'R', 42, null, undefined, ['r']]) expect(unpackLog(text)).toBeNull();
    expect(unpackLog('r'.repeat(4001))).toBeNull();
  });
});

describe('a game on this phone that was not finished', () => {
  it('is not there on a phone that has none', () => {
    expect(kept()).toBeNull();
  });

  it('comes back exactly: the board, the dice to come, the rolls and the table', () => {
    const { game, state: start } = fresh();
    const state = advance(game, start, 120);
    expect(state.phase).not.toBe('over');
    keep(game, state);

    const back = kept()!;
    expect(back.state).toEqual(state);
    expect(back.log).toEqual(game.log);
    expect(back.seats).toEqual(game.seats);
    expect(back.lineup).toEqual(game.lineup);
    expect(back).toMatchObject({ mode: 'rush', teams: false, seed: game.seed, viewSeat: 0, people: 1 });
    // Every die that was rolled is in the report, under the seat that rolled it.
    expect(Object.values(back.rolls).flat().length).toBe(game.log.filter((a) => a.type === 'roll').length);
    // And the game goes on from there as it would have: the same next roll.
    expect(play(back.state, { type: 'roll' })).toEqual(play(state, { type: 'roll' }));
  });

  it('comes back before its first roll, and in Snakes & Ladders', () => {
    const first = fresh();
    keep(first.game, first.state);
    expect(kept()!.state).toEqual(first.state);

    const { game, state: start } = fresh('sprint', [person(0, 'Asha'), person(1, 'Ravi'), computer(2, 'Dadi')]);
    const state = advance(game, start, 9);
    expect(state.phase).not.toBe('over');
    keep(game, state);
    const back = kept()!;
    expect(back.state).toEqual(state);
    expect(back.people).toBe(2);
    expect(kindOf(back)).toEqual({ family: 'snakes', way: 'phone' });
  });

  it('keeps a player who was taken out, and a seat that a computer player took over', () => {
    const { game, state: start } = fresh('rush', [person(0, 'Asha'), person(1, 'Ravi'), person(2, 'Mina'), computer(3, 'Dadi')]);
    let state = advance(game, start, 20);
    state = step(game, state, { type: 'leave', seat: 1 });
    game.seats[2] = computer(2, 'Mina', 'viktor', 'pro');
    game.memories = { 2: { grudges: [[0, 0.75]], plan: 'hunt', planMoves: 2 } };
    state = advance(game, state, 20);
    keep(game, state);

    const back = kept()!;
    expect(back.state.out).toEqual([1]);
    expect(back.seats[2]).toEqual(computer(2, 'Mina', 'viktor', 'pro'));
    // A rematch starts from the table as it was at the beginning, and it was three people then.
    expect(back.lineup[2]).toEqual(person(2, 'Mina'));
    expect(back.people).toBe(3);
    expect(back.memories).toEqual({ 2: { grudges: [[0, 0.75]], plan: 'hunt', planMoves: 2 } });
  });

  it('is gone once the game is over, and when it is forgotten', () => {
    const { game, state: start } = fresh('sprint');
    const end = advance(game, start, 4000);
    expect(end.phase).toBe('over');
    // Written down by mistake after its last move, it is still not a game to go on with.
    keep(game, end);
    expect(kept()).toBeNull();
    expect(load('game')).toBeNull();

    const again = fresh();
    keep(again.game, again.state);
    forget();
    expect(kept()).toBeNull();
  });

  it('is thrown away if what was written is damaged', () => {
    const { game, state: start } = fresh();
    const state = advance(game, start, 60);
    type Raw = Record<string, unknown>;
    /** The table with one seat written differently. */
    const seat = (raw: Raw, list: 'seats' | 'lineup', i: number, change: Raw): Raw => ({
      ...raw,
      [list]: (raw[list] as Raw[]).map((item, k) => (k === i ? { ...item, ...change } : item)),
    });
    const damage: ((raw: Raw) => Raw)[] = [
      (raw) => ({ ...raw, v: 2 }),
      (raw) => ({ ...raw, log: `${raw.log}9` }),
      // A move the rules would not have allowed at that point.
      (raw) => ({ ...raw, log: `0${raw.log}` }),
      // The actions of some other game: every one allowed, but not the board that was left.
      (raw) => ({ ...raw, log: (raw.log as string).slice(0, -1) }),
      (raw) => ({ ...raw, seed: (raw.seed as number) + 1 }),
      (raw) => ({ ...raw, seed: -1 }),
      (raw) => ({ ...raw, mark: 0 }),
      (raw) => ({ ...raw, mode: 'chess' }),
      (raw) => ({ ...raw, teams: 'yes' }),
      (raw) => ({ ...raw, view: 7 }),
      (raw) => ({ ...raw, seats: (raw.seats as unknown[]).slice(1) }),
      (raw) => seat(raw, 'seats', 1, { seat: 5 }),
      (raw) => seat(raw, 'lineup', 1, { bot: 'nobody' }),
      (raw) => seat(raw, 'lineup', 1, { level: 'god' }),
      // A computer player's seat cannot have become a person's.
      (raw) => seat(raw, 'seats', 1, { bot: undefined, level: undefined }),
      // A game with nobody playing it.
      (raw) => seat(raw, 'lineup', 0, { bot: 'dadi', level: 'pro' }),
    ];
    for (const [i, spoil] of damage.entries()) {
      keep(game, state);
      save('game', spoil(stored()));
      expect(kept(), `damage ${i}`).toBeNull();
      // And it is not offered again.
      expect(load('game'), `damage ${i}`).toBeNull();
    }
    for (const junk of ['{', '[]', '"game"', '7', '{"v":1}']) {
      store.set('game', junk);
      expect(kept()).toBeNull();
    }
    // The same game, untouched, is fine.
    keep(game, state);
    expect(kept()?.state).toEqual(state);
  });

  it('is not continued when every person at the table has gone', () => {
    const { game, state: start } = fresh('rush', [person(0, 'Asha'), computer(1, 'Dadi'), computer(2, 'Rocky', 'rocky')]);
    const state = step(game, advance(game, start, 10), { type: 'leave', seat: 0 });
    expect(state.phase).not.toBe('over');
    keep(game, state);
    expect(kept()).toBeNull();
  });

  it('drops what a computer player could not have remembered', () => {
    const { game, state } = fresh();
    keep(game, state);
    const raw = stored();
    raw.memories = {
      0: { grudges: [], plan: 'hunt', planMoves: 1 },
      1: { grudges: [[0, 0.5], [9, 1], [2, 7], 'x'], plan: 'guard', planMoves: 99 },
      2: { grudges: [], plan: 'world domination', planMoves: 1 },
      3: 'nothing',
    };
    save('game', raw);
    // Seat 0 is a person; seats 2 and 3 are unreadable. Seat 1 keeps the grudge against somebody at the table.
    expect(kept()!.memories).toEqual({ 1: { grudges: [[0, 0.5]], plan: 'guard', planMoves: 16 } });
  });

  it('has a mark that tells one position from another', () => {
    const { game, state } = fresh();
    const next = advance(game, state, 1);
    expect(markOf(state)).toBe(markOf(structuredClone(state)));
    expect(markOf(next)).not.toBe(markOf(state));
  });

  it('stays behind when another player moves in to the phone', async () => {
    await identify();
    const moving = pack()!;
    const { game, state } = fresh();
    keep(game, state);
    noteLast({ way: 'online', format: 'duel' });
    expect(unpack(moving)).toBe(true);
    expect(kept()).toBeNull();
    expect(lastGame()).toBeNull();
  });
});

describe('the kind of game played last', () => {
  it('is nothing on a phone nobody has played on', () => {
    expect(lastGame()).toBeNull();
  });

  it('is a table on this phone, named by who is at it', () => {
    const { game } = fresh();
    noteLast({ way: 'computer', mode: 'rush', teams: false, lineup: game.lineup });
    const last = lastGame()!;
    expect(last).toEqual({ way: 'computer', mode: 'rush', teams: false, lineup: game.lineup });
    expect(kindOf(last)).toEqual({ family: 'ludo', way: 'computer' });

    const family = [person(0, 'Asha'), person(1, 'Ravi'), person(2, 'Mina'), person(3, 'Dev')];
    // Whatever was written, four people at one table are sharing the phone.
    noteLast({ way: 'computer', mode: 'classic', teams: true, lineup: family });
    expect(lastGame()).toEqual({ way: 'phone', mode: 'classic', teams: true, lineup: family });
  });

  it('is a format with strangers', () => {
    noteLast({ way: 'online', format: 'snakes' });
    expect(lastGame()).toEqual({ way: 'online', format: 'snakes' });
    expect(kindOf(lastGame()!)).toEqual({ family: 'snakes', way: 'online' });
  });

  it('is nothing if what was written cannot be played', () => {
    const { game } = fresh();
    const good = {
      v: 1,
      way: 'computer',
      mode: 'rush',
      teams: false,
      lineup: game.lineup.map(({ seat, name, bot, level }) => ({ seat, name, bot, level })),
    };
    save('last', good);
    expect(lastGame()).not.toBeNull();
    for (const bad of [
      { ...good, v: 0 },
      { ...good, mode: 'chess' },
      // Teams need four or six at the table, and Snakes & Ladders has none.
      { ...good, teams: true, lineup: good.lineup.slice(0, 3) },
      { ...good, teams: true, mode: 'climb' },
      { ...good, lineup: good.lineup.slice(0, 1) },
      { ...good, lineup: 'everyone' },
      { v: 1, way: 'online', format: 'chess' },
      { v: 1, way: 'online' },
      'last',
    ]) {
      save('last', bad);
      expect(lastGame()).toBeNull();
    }
  });
});
