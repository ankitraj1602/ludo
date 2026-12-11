import { describe, expect, it } from 'vitest';
import { createPlay, isSnakes, PLAY_IDS, play, ranking, seatOnTurn } from './play';
import {
  actSnakes,
  createSnakes,
  lastSquare,
  rollWith,
  type SnakesEvent,
  type SnakesState,
  snakesChances,
  snakesStandings,
  TRACK_IDS,
  TRACKS,
  type TrackId,
} from './snakes';

const fresh = (mode: TrackId = 'sprint', seats = [0, 2]): SnakesState => createSnakes({ mode, seats, seed: 7 });
/** The position after these rolls, one per turn. */
const rolled = (s: SnakesState, ...rolls: number[]): SnakesState => rolls.reduce((state, value) => rollWith(state, value).state, s);
const types = (events: SnakesEvent[]): string[] => events.map((e) => e.type);

describe('the boards', () => {
  for (const id of TRACK_IDS) {
    const track = TRACKS[id];
    const last = lastSquare(track);
    const starts = [...track.ladders, ...track.snakes].map(([from]) => from);
    const ends = [...track.ladders, ...track.snakes].map(([, to]) => to);

    it(`${id}: ladders go up and snakes go down, inside the board`, () => {
      for (const [from, to] of track.ladders) expect(to).toBeGreaterThan(from);
      for (const [from, to] of track.snakes) expect(to).toBeLessThan(from);
      for (const square of [...starts, ...ends]) {
        expect(square).toBeGreaterThanOrEqual(1);
        expect(square).toBeLessThan(last);
      }
    });

    it(`${id}: no square starts two things, and nothing ends where something starts`, () => {
      expect(new Set(starts).size).toBe(starts.length);
      for (const end of ends) expect(starts).not.toContain(end);
    });

    it(`${id}: a ladder climbs to a higher row and a snake drops to a lower one`, () => {
      const row = (square: number) => Math.floor((square - 1) / track.cols);
      for (const [from, to] of track.ladders) expect(row(to)).toBeGreaterThan(row(from));
      for (const [from, to] of track.snakes) expect(row(to)).toBeLessThan(row(from));
    });

    it(`${id}: no run of six squares in a row is all snakes, so no roll is ever hopeless`, () => {
      const heads = new Set(track.snakes.map(([from]) => from));
      for (let square = 1; square + 5 < last; square++) {
        expect([0, 1, 2, 3, 4, 5].every((k) => heads.has(square + k))).toBe(false);
      }
    });
  }
});

describe('a roll', () => {
  it('walks the pawn that many squares and passes the turn', () => {
    const { state, events } = rollWith(fresh(), 4);
    expect(state.players[0].at).toBe(4);
    expect(state.die).toBe(4);
    expect(seatOnTurn(state)).toBe(2);
    expect(events).toEqual([
      { type: 'roll', seat: 0, value: 4 },
      { type: 'walk', seat: 0, from: 0, to: 4 },
      { type: 'turn', seat: 2, extra: false },
    ]);
  });

  it('takes the pawn up a ladder it lands on', () => {
    const { state, events } = rollWith(fresh(), 3);
    expect(state.players[0].at).toBe(10);
    expect(events).toContainEqual({ type: 'jump', seat: 0, from: 3, to: 10, kind: 'ladder' });
  });

  it('takes the pawn down a snake it lands on', () => {
    // 0 -> 6, other player, 6 -> 12, other player, 12 -> 17, which is the head of the snake to 8.
    const state = rolled(fresh(), 6, 1, 6, 1);
    const { state: next, events } = rollWith(state, 5);
    expect(next.players[0].at).toBe(8);
    expect(events).toContainEqual({ type: 'jump', seat: 0, from: 17, to: 8, kind: 'snake' });
  });

  it('does nothing to a pawn that only passes over a ladder or a snake', () => {
    const { state, events } = rollWith(fresh(), 5);
    expect(state.players[0].at).toBe(5);
    expect(types(events)).not.toContain('jump');
  });

  it('gives no second roll for a six', () => {
    const { state, events } = rollWith(fresh(), 6);
    expect(seatOnTurn(state)).toBe(2);
    expect(events.at(-1)).toEqual({ type: 'turn', seat: 2, extra: false });
  });

  it('lets pawns share a square', () => {
    const state = rolled(fresh(), 5, 5);
    expect(state.players.map((p) => p.at)).toEqual([5, 5]);
  });

  it('goes round the table in order', () => {
    let state = fresh('sprint', [0, 1, 2, 3]);
    const order: number[] = [];
    for (let i = 0; i < 8; i++) {
      order.push(seatOnTurn(state));
      state = rollWith(state, 1).state;
    }
    expect(order).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
  });
});

describe('the finish', () => {
  /** Seat 0 standing on `at` and about to roll. */
  const near = (at: number): SnakesState => ({
    ...fresh(),
    players: [
      { seat: 0, at },
      { seat: 2, at: 1 },
    ],
  });

  it('is won by landing on the last square', () => {
    const { state, events } = rollWith(near(33), 3);
    expect(state.phase).toBe('over');
    expect(state.winners).toEqual([0]);
    expect(state.players[0].at).toBe(36);
    expect(types(events)).toEqual(['roll', 'walk', 'win']);
  });

  it('is won by rolling past the last square too', () => {
    const { state, events } = rollWith(near(34), 6);
    expect(state.winners).toEqual([0]);
    expect(state.players[0].at).toBe(36);
    expect(events).toContainEqual({ type: 'walk', seat: 0, from: 34, to: 36 });
  });

  it('ends the game: nothing more can be done', () => {
    const over = rollWith(near(35), 1).state;
    expect(actSnakes(over, { type: 'roll' })).toEqual({ state: over, events: [] });
    expect(actSnakes(over, { type: 'leave', seat: 2 })).toEqual({ state: over, events: [] });
    expect(rollWith(over, 3)).toEqual({ state: over, events: [] });
  });

  it('ranks the winner first and the rest by how far they got', () => {
    const state: SnakesState = {
      ...fresh('sprint', [0, 1, 2, 3]),
      players: [
        { seat: 0, at: 12 },
        { seat: 1, at: 35 },
        { seat: 2, at: 20 },
        { seat: 3, at: 30 },
      ],
      turn: 2,
    };
    const over = rolled(actSnakes(state, { type: 'leave', seat: 1 }).state, 6, 6);
    expect(over.winners).toEqual([3]);
    expect(snakesStandings(over)).toEqual([3, 2, 0, 1]);
  });
});

describe('a player who leaves', () => {
  it('is skipped from then on', () => {
    let state = actSnakes(fresh('sprint', [0, 1, 2]), { type: 'leave', seat: 1 }).state;
    expect(state.out).toEqual([1]);
    const order: number[] = [];
    for (let i = 0; i < 4; i++) {
      order.push(seatOnTurn(state));
      state = rollWith(state, 1).state;
    }
    expect(order).toEqual([0, 2, 0, 2]);
  });

  it('passes the turn on when it was theirs', () => {
    const { state, events } = actSnakes(fresh('sprint', [0, 1, 2]), { type: 'leave', seat: 0 });
    expect(seatOnTurn(state)).toBe(1);
    expect(types(events)).toEqual(['leave', 'turn']);
  });

  it('hands the game to the last player left', () => {
    const { state, events } = actSnakes(fresh(), { type: 'leave', seat: 2 });
    expect(state.phase).toBe('over');
    expect(state.winners).toEqual([0]);
    expect(types(events)).toEqual(['leave', 'win']);
  });

  it('cannot leave twice, and nobody can leave who is not playing', () => {
    const state = actSnakes(fresh('sprint', [0, 1, 2]), { type: 'leave', seat: 1 }).state;
    expect(actSnakes(state, { type: 'leave', seat: 1 }).events).toEqual([]);
    expect(actSnakes(state, { type: 'leave', seat: 5 }).events).toEqual([]);
  });
});

describe('the dice', () => {
  const playOut = (seed: number, mode: TrackId = 'climb'): { state: SnakesState; rolls: number[] } => {
    let state = createSnakes({ mode, seats: [0, 1, 2, 3], seed });
    const rolls: number[] = [];
    while (state.phase !== 'over') {
      state = actSnakes(state, { type: 'roll' }).state;
      rolls.push(state.die);
    }
    return { state, rolls };
  };

  it('come out the same from the same seed, and differently from another', () => {
    expect(playOut(42)).toEqual(playOut(42));
    expect(playOut(42).rolls).not.toEqual(playOut(43).rolls);
  });

  it('are fair: every face comes up about a sixth of the time', () => {
    const counts = [0, 0, 0, 0, 0, 0];
    let total = 0;
    for (let seed = 1; seed <= 300; seed++) {
      for (const value of playOut(seed).rolls) {
        counts[value - 1]++;
        total++;
      }
    }
    for (const count of counts) expect(count / total).toBeCloseTo(1 / 6, 1);
  });

  it('never change a state they were given', () => {
    const state = fresh();
    const copy = structuredClone(state);
    actSnakes(state, { type: 'roll' });
    actSnakes(state, { type: 'leave', seat: 2 });
    expect(state).toEqual(copy);
  });

  it('ignore an action that belongs to another game', () => {
    const state = fresh();
    expect(actSnakes(state, { type: 'move' }).events).toEqual([]);
  });
});

describe('chances of winning', () => {
  it('add up to 1 and favour whoever rolls first from an even start', () => {
    const chances = snakesChances(fresh('climb', [0, 1, 2, 3]));
    expect(chances.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    for (let i = 1; i < chances.length; i++) expect(chances[i]).toBeLessThan(chances[i - 1]);
    expect(chances[0]).toBeLessThan(0.3);
  });

  it('are certain for a player who cannot miss', () => {
    const state: SnakesState = {
      ...fresh(),
      players: [
        { seat: 0, at: 35 },
        { seat: 2, at: 1 },
      ],
    };
    expect(snakesChances(state)[0]).toBeCloseTo(1, 9);
  });

  it('give nothing to a player who has left, and everything to the winner', () => {
    const state = actSnakes(fresh('sprint', [0, 1, 2]), { type: 'leave', seat: 1 }).state;
    const chances = snakesChances(state);
    expect(chances[1]).toBe(0);
    expect(chances[0] + chances[2]).toBeCloseTo(1, 9);
    const over = actSnakes(state, { type: 'leave', seat: 0 }).state;
    expect(snakesChances(over)).toEqual([0, 0, 1]);
  });

  it('agree with what happens when the games are played', () => {
    // Seat 0 is ahead and on turn. Play it out many times and compare.
    const start: SnakesState = {
      ...fresh('sprint', [0, 1, 2]),
      players: [
        { seat: 0, at: 20 },
        { seat: 1, at: 11 },
        { seat: 2, at: 26 },
      ],
    };
    const wins = [0, 0, 0];
    const games = 4000;
    for (let seed = 1; seed <= games; seed++) {
      let state: SnakesState = { ...start, rng: seed * 2654435761 };
      while (state.phase !== 'over') state = actSnakes(state, { type: 'roll' }).state;
      wins[state.players.findIndex((p) => p.seat === state.winners[0])]++;
    }
    const chances = snakesChances(start);
    for (let i = 0; i < 3; i++) expect(wins[i] / games).toBeCloseTo(chances[i], 1);
  });
});

describe('either game through the same door', () => {
  it('makes the game its name asks for', () => {
    expect(PLAY_IDS).toEqual(['classic', 'rush', 'surge', 'climb', 'sprint']);
    const snakes = createPlay({ mode: 'sprint', seats: [0, 2], seed: 1 });
    const ludo = createPlay({ mode: 'rush', seats: [0, 2], seed: 1 });
    expect(isSnakes(snakes)).toBe(true);
    expect(isSnakes(ludo)).toBe(false);
  });

  it('plays Snakes & Ladders to the end with rolls alone', () => {
    let state = createPlay({ mode: 'sprint', seats: [0, 1, 2], seed: 99 });
    // A move belongs to Ludo. Here it is not allowed, and changes nothing.
    expect(play(state, { type: 'move', token: 0 }).events).toEqual([]);
    for (let i = 0; i < 2000 && state.phase !== 'over'; i++) state = play(state, { type: 'roll' }).state;
    expect(state.phase).toBe('over');
    expect(ranking(state)[0]).toBe(state.winners[0]);
  });
});
