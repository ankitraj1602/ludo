import { describe, expect, it } from 'vitest';
import { type Arms, absIndex, armsFor, LAYOUT, spot } from './board';
import {
  act,
  applyRoll,
  canTeam,
  createGame,
  currentPlayer,
  DASH_STEPS,
  drawsSince,
  type GameState,
  homeCount,
  isBlocked,
  isOut,
  MODES,
  type ModeId,
  playerAt,
  type Rules,
  reseed,
  seatsFor,
  standings,
} from './game';

const HOME = LAYOUT[4].home;

const fresh = (seats = [0, 2], mode: ModeId = 'classic', teams = false, rules?: Partial<Rules>) =>
  createGame({ mode, seats, teams, seed: 12345, rules });

/** Roll a chosen value, then move the given token. */
function play(s: GameState, value: number, token: number) {
  const rolled = applyRoll(s, value);
  expect(rolled.state.phase).toBe('move');
  return act(rolled.state, { type: 'move', token });
}

describe('board geometry', () => {
  const boards: Arms[] = [4, 6];
  const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

  it('lays the four-arm board out on the familiar 15 x 15 grid', () => {
    const L = LAYOUT[4];
    const cell = (p: { x: number; z: number }) => [Math.floor(p.x + 7.5 + 1e-6), Math.floor(p.z + 7.5 + 1e-6)];
    expect(L.trackLen).toBe(52);
    expect(L.home).toBe(56);
    expect([...L.safe].sort((a, b) => a - b)).toEqual([0, 8, 13, 21, 26, 34, 39, 47]);
    expect(L.track.slice(0, 13).map(cell)).toEqual([
      [1, 6],
      [2, 6],
      [3, 6],
      [4, 6],
      [5, 6],
      [6, 5],
      [6, 4],
      [6, 3],
      [6, 2],
      [6, 1],
      [6, 0],
      [7, 0],
      [8, 0],
    ]);
    expect(L.column.map((c) => cell(c[4]))).toEqual([
      [5, 7],
      [7, 5],
      [9, 7],
      [7, 9],
    ]);
    expect(L.yard.map((p) => [Math.round(p.x * 10), Math.round(p.z * 10)])).toEqual([
      [-45, -45],
      [45, -45],
      [45, 45],
      [-45, 45],
    ]);
  });

  it('has a closed loop of distinct track squares on every board', () => {
    for (const arms of boards) {
      const L = LAYOUT[arms];
      expect(L.track).toHaveLength(13 * arms);
      expect(new Set(L.track.map((p) => `${p.x.toFixed(3)},${p.z.toFixed(3)}`)).size).toBe(L.trackLen);
      L.track.forEach((p, i) => {
        // Neighbours touch: side by side, corner to corner, or across the gap between two arms.
        const d = gap(p, L.track[(i + 1) % L.trackLen]);
        expect(d).toBeGreaterThan(0.9);
        expect(d).toBeLessThan(1.5);
      });
    }
  });

  it('keeps squares, yards and columns from overlapping', () => {
    for (const arms of boards) {
      const L = LAYOUT[arms];
      const squares = [...L.track, ...L.column.flat()];
      for (let i = 0; i < squares.length; i++) {
        for (let j = i + 1; j < squares.length; j++) expect(gap(squares[i], squares[j])).toBeGreaterThan(0.99);
      }
      for (let seat = 0; seat < arms; seat++) {
        for (const pad of L.pads[seat]) for (const sq of squares) expect(gap(pad, sq)).toBeGreaterThan(1.2);
        // The four-arm board is a square, the six-arm board a circle.
        const reach = (p: { x: number; z: number }) => (arms === 4 ? Math.max(Math.abs(p.x), Math.abs(p.z)) : Math.hypot(p.x, p.z));
        for (const p of [...squares, ...L.pads[seat]]) expect(reach(p)).toBeLessThan(L.extent - 0.9);
      }
    }
  });

  it('gives each seat a home column that leads from its last track square to the centre', () => {
    for (const arms of boards) {
      const L = LAYOUT[arms];
      for (let seat = 0; seat < arms; seat++) {
        expect(gap(L.track[absIndex(L, seat, L.lastTrack)], L.column[seat][0])).toBeCloseTo(1);
        for (let i = 1; i < 5; i++) expect(gap(L.column[seat][i - 1], L.column[seat][i])).toBeCloseTo(1);
        const d = (p: { x: number; z: number }) => Math.hypot(p.x, p.z);
        expect(d(L.column[seat][4])).toBeLessThan(d(L.column[seat][0]));
        expect(spot(L, seat, L.home, 0)).toBe(L.finish[seat][0]);
      }
    }
  });

  it('marks every start square safe and seats five or six players at the six-arm board', () => {
    for (const arms of boards) {
      const L = LAYOUT[arms];
      for (let seat = 0; seat < arms; seat++) expect(L.safe.has(absIndex(L, seat, 0))).toBe(true);
      expect(L.safe.size).toBe(2 * arms);
    }
    expect([2, 3, 4, 5, 6].map(armsFor)).toEqual([4, 4, 4, 6, 6]);
    expect(seatsFor(2)).toEqual([0, 2]);
    expect(seatsFor(5)).toEqual([0, 1, 2, 3, 4]);
    expect(seatsFor(6)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(createGame({ mode: 'classic', seats: seatsFor(6), seed: 1 }).arms).toBe(6);
    expect([2, 3, 4, 5, 6].map(canTeam)).toEqual([false, false, true, false, true]);
  });
});

describe('rules', () => {
  it('needs a six to leave the yard', () => {
    const s = fresh([0, 2], 'classic', false, { yardRolls: 1 });
    const r = applyRoll(s, 3);
    expect(r.events.map((e) => e.type)).toEqual(['roll', 'pass', 'turn']);
    expect(currentPlayer(r.state).seat).toBe(2);

    const six = applyRoll(s, 6);
    expect(six.state.legal).toEqual([0, 1, 2, 3]);
    const moved = act(six.state, { type: 'move', token: 1 });
    expect(playerAt(moved.state, 0).tokens[1]).toBe(0);
    // A six earns another roll.
    expect(moved.state.phase).toBe('roll');
    expect(currentPlayer(moved.state).seat).toBe(0);
  });

  it('allows three tries at a six while nothing is on the board', () => {
    const s = fresh();
    const first = applyRoll(s, 3);
    expect(first.events.map((e) => e.type)).toEqual(['roll', 'pass', 'turn']);
    expect(first.events[1]).toMatchObject({ reason: 'retry' });
    expect(currentPlayer(first.state).seat).toBe(0);
    const second = applyRoll(first.state, 2);
    expect(currentPlayer(second.state).seat).toBe(0);
    const third = applyRoll(second.state, 5);
    expect(third.events[1]).toMatchObject({ reason: 'noMove' });
    expect(currentPlayer(third.state).seat).toBe(2);
    expect(third.state.tries).toBe(0);

    // With a token on the board there is only the one roll, even if it cannot move.
    const busy = fresh();
    playerAt(busy, 0).tokens = [54, -1, -1, -1];
    expect(currentPlayer(applyRoll(busy, 5).state).seat).toBe(2);
    // Tokens already home do not count as being on the board.
    const waiting = fresh();
    playerAt(waiting, 0).tokens = [HOME, -1, -1, -1];
    expect(currentPlayer(applyRoll(waiting, 5).state).seat).toBe(0);
  });

  it('forfeits the turn on a third consecutive six', () => {
    let s = fresh();
    s = play(s, 6, 0).state;
    s = play(s, 6, 0).state;
    const third = applyRoll(s, 6);
    expect(third.events.some((e) => e.type === 'pass' && e.reason === 'threeSixes')).toBe(true);
    expect(currentPlayer(third.state).seat).toBe(2);
    expect(playerAt(third.state, 0).tokens[0]).toBe(6);
  });

  it('captures on an open square and grants a bonus roll', () => {
    const s = fresh();
    playerAt(s, 0).tokens[0] = 28; // abs 28
    playerAt(s, 2).tokens[0] = 4; // abs 30
    const r = play(s, 2, 0);
    expect(playerAt(r.state, 2).tokens[0]).toBe(-1);
    expect(r.events.some((e) => e.type === 'capture' && e.seat === 2)).toBe(true);
    expect(currentPlayer(r.state).seat).toBe(0);
    expect(r.state.phase).toBe('roll');
  });

  it('lets tokens share a square, and a pair forms a block that cannot be captured', () => {
    const s = fresh();
    playerAt(s, 0).tokens = [28, 10, -1, -1];
    playerAt(s, 2).tokens = [4, 4, -1, -1]; // both on abs 30
    expect(isBlocked(s, playerAt(s, 2), 0)).toBe(true);
    const r = play(s, 2, 0);
    expect(playerAt(r.state, 0).tokens[0]).toBe(30);
    expect(playerAt(r.state, 2).tokens).toEqual([4, 4, -1, -1]);
    expect(r.events.some((e) => e.type === 'capture')).toBe(false);
    expect(currentPlayer(r.state).seat).toBe(2);
  });

  it('captures every token on the square when blocks are switched off', () => {
    const s = fresh([0, 2], 'classic', false, { blocks: false });
    playerAt(s, 0).tokens = [28, 10, -1, -1];
    playerAt(s, 2).tokens = [4, 4, -1, -1];
    const r = play(s, 2, 0);
    expect(playerAt(r.state, 2).tokens).toEqual([-1, -1, -1, -1]);
    expect(r.events.filter((e) => e.type === 'capture')).toHaveLength(2);
  });

  it('counts partners on one square as a block in team games', () => {
    const s = fresh(seatsFor(4), 'classic', true);
    playerAt(s, 1).tokens[0] = 15; // abs 28
    playerAt(s, 0).tokens[0] = 30; // abs 30
    playerAt(s, 2).tokens[0] = 4; // abs 30, partner of seat 0
    s.turn = 1;
    const r = play(s, 2, 0);
    expect(r.events.some((e) => e.type === 'capture')).toBe(false);
  });

  it('does not capture on a safe square', () => {
    const s = fresh();
    playerAt(s, 0).tokens[0] = 5; // abs 5 -> star at abs 8
    playerAt(s, 2).tokens[0] = 34; // abs (26 + 34) % 52 = 8
    const r = play(s, 3, 0);
    expect(playerAt(r.state, 2).tokens[0]).toBe(34);
    expect(currentPlayer(r.state).seat).toBe(2);
  });

  it('does not capture a team-mate', () => {
    const s = fresh(seatsFor(4), 'classic', true);
    playerAt(s, 0).tokens[0] = 28;
    playerAt(s, 2).tokens[0] = 4;
    const r = play(s, 2, 0);
    expect(playerAt(r.state, 2).tokens[0]).toBe(4);
  });

  it('requires an exact roll to get home', () => {
    const s = fresh();
    playerAt(s, 0).tokens[0] = 53;
    expect(applyRoll(s, 4).state.legal).toEqual([]);
    const r = play(s, 3, 0);
    expect(playerAt(r.state, 0).tokens[0]).toBe(HOME);
    expect(r.events.some((e) => e.type === 'home')).toBe(true);
    expect(currentPlayer(r.state).seat).toBe(0);
  });

  it('ends the game when the required tokens are home', () => {
    const s = fresh([0, 2], 'rush');
    playerAt(s, 0).tokens = [HOME, 55, -1, -1];
    const r = play(s, 1, 1);
    expect(r.state.phase).toBe('over');
    expect(r.state.winners).toEqual([0]);
    expect(act(r.state, { type: 'roll' }).events).toEqual([]);
  });

  it('needs both partners finished to win a team game', () => {
    const s = fresh(seatsFor(4), 'rush', true);
    playerAt(s, 0).tokens = [HOME, 55, -1, -1];
    const first = play(s, 1, 1);
    expect(first.state.phase).not.toBe('over');
    playerAt(first.state, 2).tokens = [HOME, 55, -1, -1];
    first.state.turn = 2;
    first.state.phase = 'roll';
    const second = play(first.state, 1, 1);
    expect(second.state.winners).toEqual([0, 2]);
  });

  it('rejects illegal actions without changing state', () => {
    const s = fresh();
    expect(act(s, { type: 'move', token: 0 })).toEqual({ state: s, events: [] });
    const rolled = applyRoll(s, 6).state;
    expect(act(rolled, { type: 'roll' }).events).toEqual([]);
    expect(act(rolled, { type: 'move', token: 7 }).events).toEqual([]);
  });
});

describe('six-arm board', () => {
  it('runs each seat 77 squares round the track, then up its own column', () => {
    const L = LAYOUT[6];
    expect([L.trackLen, L.lastTrack, L.home]).toEqual([78, 76, 82]);
    const s = fresh(seatsFor(6));
    expect(s.arms).toBe(6);
    playerAt(s, 5).tokens[0] = 75;
    const r = play(s.turn === 5 ? s : { ...s, turn: 5 }, 4, 0);
    expect(playerAt(r.state, 5).tokens[0]).toBe(79);
    expect(absIndex(L, 5, 76)).toBe((5 * 13 + 76) % 78);
    expect(absIndex(L, 5, 77)).toBe(-1);
  });

  it('captures across seats and needs an exact roll home', () => {
    const s = fresh(seatsFor(5));
    playerAt(s, 0).tokens[0] = 50; // abs 50
    playerAt(s, 4).tokens[0] = 0; // abs 52, a start square: safe
    playerAt(s, 3).tokens[0] = 14; // abs 53
    const r = play(s, 3, 0);
    expect(playerAt(r.state, 3).tokens[0]).toBe(-1);
    expect(playerAt(r.state, 4).tokens[0]).toBe(0);

    const end = fresh(seatsFor(6));
    playerAt(end, 0).tokens[0] = 80;
    expect(applyRoll(end, 3).state.legal).toEqual([]);
    expect(playerAt(play(end, 2, 0).state, 0).tokens[0]).toBe(82);
  });

  it('asks for fewer tokens home than the four-arm board', () => {
    expect(fresh(seatsFor(4)).rules.tokensToWin).toBe(4);
    expect(fresh(seatsFor(6)).rules).toMatchObject({ tokensToWin: 2, startOnBoard: 1 });
    expect(fresh(seatsFor(5), 'rush').rules.tokensToWin).toBe(1);
    expect(fresh(seatsFor(6), 'classic', false, { tokensToWin: 4 }).rules.tokensToWin).toBe(4);
  });

  it('plays three against three', () => {
    const s = fresh(seatsFor(6), 'rush', true);
    expect(s.rules.teams).toBe(true);
    playerAt(s, 0).tokens[0] = 28;
    playerAt(s, 4).tokens[0] = 56; // abs (52 + 56) % 78 = 30, partner of seat 0
    expect(play(s, 2, 0).events.some((e) => e.type === 'capture')).toBe(false);
  });
});

describe('power tiles', () => {
  it('shield blocks a capture', () => {
    const s = fresh([0, 2], 'surge');
    playerAt(s, 0).tokens[0] = 2;
    s.tiles = [{ abs: 4, kind: 'shield' }];
    const shielded = play(s, 2, 0).state;
    expect(playerAt(shielded, 0).shields[0]).toBeGreaterThan(shielded.round);
    playerAt(shielded, 2).tokens[0] = 28; // abs 2
    shielded.turn = 1;
    shielded.phase = 'roll';
    const hit = play(shielded, 2, 0);
    expect(playerAt(hit.state, 0).tokens[0]).toBe(4);
    expect(hit.events.some((e) => e.type === 'capture')).toBe(false);
  });

  it('dash carries the token further and resolves the new square', () => {
    const s = fresh([0, 2], 'surge');
    playerAt(s, 0).tokens[0] = 2;
    playerAt(s, 2).tokens[0] = 33; // abs 7 = 4 + DASH_STEPS
    s.tiles = [{ abs: 4, kind: 'dash' }];
    const r = play(s, 2, 0);
    expect(playerAt(r.state, 0).tokens[0]).toBe(4 + DASH_STEPS);
    expect(playerAt(r.state, 2).tokens[0]).toBe(-1);
    expect(r.state.tiles).toEqual([]);
  });

  it('reroll grants another turn', () => {
    const s = fresh([0, 2], 'surge');
    playerAt(s, 0).tokens[0] = 2;
    s.tiles = [{ abs: 4, kind: 'reroll' }];
    const r = play(s, 2, 0);
    expect(currentPlayer(r.state).seat).toBe(0);
  });
});

describe('leaving', () => {
  const leave = (s: GameState, seat: number) => act(s, { type: 'leave', seat });
  /** Whose turn it is over the next few turns, each of them rolling a five with nothing on the board. */
  const order = (s: GameState, turns: number): number[] => {
    const seen: number[] = [];
    for (let i = 0; i < turns; i++) {
      seen.push(currentPlayer(s).seat);
      s = applyRoll({ ...s, tries: s.rules.yardRolls }, 5).state;
    }
    return seen;
  };

  it('takes the tokens off the board and keeps the ones already home', () => {
    const s = fresh(seatsFor(4));
    s.turn = 0;
    playerAt(s, 1).tokens = [HOME, 20, 3, -1];
    const r = leave(s, 1);
    expect(playerAt(r.state, 1).tokens).toEqual([HOME, -1, -1, -1]);
    expect(isOut(r.state, 1)).toBe(true);
    expect(r.events).toEqual([{ type: 'leave', seat: 1 }]);
    // The state passed in is left as it was.
    expect(playerAt(s, 1).tokens).toEqual([HOME, 20, 3, -1]);
    expect(s.out).toEqual([]);
  });

  it('no longer blocks or shields anything', () => {
    const s = fresh([0, 1, 2], 'surge');
    s.turn = 0;
    playerAt(s, 1).tokens = [15, 15, -1, -1]; // a block
    playerAt(s, 1).shields[0] = s.round + 9;
    const r = leave(s, 1).state;
    expect(playerAt(r, 1).shields.every((until) => until === 0)).toBe(true);
    playerAt(r, 0).tokens[0] = 26; // abs 26; seat 1's block stood on abs 13 + 15 = 28
    const moved = play(r, 2, 0);
    expect(playerAt(moved.state, 0).tokens[0]).toBe(28);
    expect(moved.events.some((e) => e.type === 'capture')).toBe(false);
  });

  it('skips the seat from then on', () => {
    const s = fresh(seatsFor(4));
    s.turn = 0;
    for (const p of s.players) p.tokens = [-1, -1, -1, -1];
    expect(order(leave(s, 2).state, 6)).toEqual([0, 1, 3, 0, 1, 3]);
  });

  it('passes the turn on when the player whose turn it is leaves', () => {
    const s = fresh(seatsFor(4));
    s.turn = 1;
    const rolled = applyRoll(s, 6).state;
    expect(rolled.phase).toBe('move');
    const r = leave(rolled, 1);
    expect(currentPlayer(r.state).seat).toBe(2);
    expect(r.state.phase).toBe('roll');
    expect(r.state.legal).toEqual([]);
    expect(r.events).toEqual([
      { type: 'leave', seat: 1 },
      { type: 'turn', seat: 2, extra: false },
    ]);
  });

  it('leaves the turn alone when somebody else leaves', () => {
    const s = fresh(seatsFor(4));
    s.turn = 1;
    const rolled = applyRoll(s, 6).state;
    const r = leave(rolled, 3).state;
    expect(currentPlayer(r).seat).toBe(1);
    expect(r.phase).toBe('move');
    expect(r.legal).toEqual(rolled.legal);
  });

  it('gives the game to the last player still in it', () => {
    const two = leave(fresh([0, 2]), 0);
    expect(two.state.phase).toBe('over');
    expect(two.state.winners).toEqual([2]);
    expect(two.events).toEqual([
      { type: 'leave', seat: 0 },
      { type: 'win', seats: [2] },
    ]);

    let s = fresh(seatsFor(4));
    s = leave(s, 0).state;
    s = leave(s, 3).state;
    expect(s.phase).not.toBe('over');
    s = leave(s, 1).state;
    expect(s.phase).toBe('over');
    expect(s.winners).toEqual([2]);
    expect(standings(s)[0]).toBe(2);
  });

  it('ranks a player who left below everyone who stayed', () => {
    const s = fresh(seatsFor(4));
    playerAt(s, 1).tokens = [HOME, HOME, HOME, 50];
    const r = leave(s, 1).state;
    expect(standings(r).at(-1)).toBe(1);
  });

  it('lets a partner play on alone, and win alone', () => {
    const s = fresh(seatsFor(4), 'classic', true);
    const r = leave(s, 0).state;
    expect(r.phase).not.toBe('over');
    playerAt(r, 2).tokens = [HOME, HOME, HOME, 55];
    r.turn = 2;
    r.phase = 'roll';
    const won = play(r, 1, 3).state;
    expect(won.phase).toBe('over');
    expect(won.winners).toEqual([2]);
  });

  it('ends a team game when a whole side has left', () => {
    let s = fresh(seatsFor(4), 'classic', true);
    s = leave(s, 1).state;
    expect(s.phase).not.toBe('over');
    s = leave(s, 3).state;
    expect(s.phase).toBe('over');
    expect(s.winners).toEqual([0, 2]);
  });

  it('counts a finished partner as the winner when the other one leaves', () => {
    const s = fresh(seatsFor(4), 'classic', true);
    s.turn = 1;
    playerAt(s, 0).tokens = [HOME, HOME, HOME, HOME];
    const r = leave(s, 2);
    expect(r.state.phase).toBe('over');
    expect(r.state.winners).toEqual([0]);
  });

  it('rejects a leave that makes no sense', () => {
    const s = fresh(seatsFor(4));
    expect(leave(s, 5)).toEqual({ state: s, events: [] });
    const gone = leave(s, 1).state;
    expect(leave(gone, 1)).toEqual({ state: gone, events: [] });
    const over = leave(fresh([0, 2]), 0).state;
    expect(leave(over, 2)).toEqual({ state: over, events: [] });
  });
});

describe('full games', () => {
  const modes = Object.keys(MODES) as ModeId[];

  /** Plays to the end choosing moves from the state's own dice stream. */
  function playout(s: GameState, limit = 60000): { state: GameState; steps: number } {
    let steps = 0;
    while (s.phase !== 'over' && steps < limit) {
      const token = s.legal[(s.round + steps) % Math.max(1, s.legal.length)];
      s = act(s, s.phase === 'roll' ? { type: 'roll' } : { type: 'move', token }).state;
      const home = LAYOUT[s.arms].home;
      for (const p of s.players) for (const t of p.tokens) if (t < -1 || t > home) throw new Error(`token off the route: ${t}`);
      steps++;
    }
    return { state: s, steps };
  }

  it('always finishes with a valid winner in every mode and player count', () => {
    for (const mode of modes) {
      for (const count of [2, 3, 4, 5, 6]) {
        for (const teams of canTeam(count) ? [false, true] : [false]) {
          for (let seed = 1; seed <= 4; seed++) {
            const { state } = playout(createGame({ mode, seats: seatsFor(count), teams, seed }));
            expect(state.phase).toBe('over');
            expect(state.winners).toHaveLength(teams ? count / 2 : 1);
            for (const seat of state.winners) {
              expect(homeCount(state, playerAt(state, seat))).toBeGreaterThanOrEqual(state.rules.tokensToWin);
            }
          }
        }
      }
    }
  });

  it('still finishes properly when players leave along the way', () => {
    for (const mode of modes) {
      for (const count of [3, 4, 6]) {
        for (const teams of canTeam(count) ? [false, true] : [false]) {
          let s = createGame({ mode, seats: seatsFor(count), teams, seed: 31 + count });
          // One player goes early, another a little later; with teams, never a whole side.
          const leavers = teams ? [1] : [1, 2].slice(0, count - 2);
          for (const seat of leavers) {
            s = playout(s, 40 * seat).state;
            s = act(s, { type: 'leave', seat }).state;
          }
          const { state } = playout(s);
          expect(state.phase).toBe('over');
          expect(state.winners.length).toBeGreaterThan(0);
          for (const seat of state.winners) {
            expect(isOut(state, seat)).toBe(false);
            expect(homeCount(state, playerAt(state, seat))).toBeGreaterThanOrEqual(state.rules.tokensToWin);
          }
          for (const seat of state.out) {
            const home = LAYOUT[state.arms].home;
            expect(playerAt(state, seat).tokens.every((t) => t === -1 || t === home)).toBe(true);
          }
        }
      }
    }
  });

  it('is deterministic for a given seed', () => {
    const a = playout(createGame({ mode: 'surge', seats: seatsFor(4), seed: 99 }));
    const b = playout(createGame({ mode: 'surge', seats: seatsFor(4), seed: 99 }));
    expect(a.state).toEqual(b.state);
    expect(a.steps).toBe(b.steps);
  });

  it('knows how far the dice generator has run, and can be set to any point of its run', () => {
    for (const seed of [0, 1, 77, 0xfffffff0, 0xffffffff]) {
      const start = createGame({ mode: 'classic', seats: [0, 2], seed });
      let s = start;
      for (let drawn = 0; drawn <= 40; drawn++) {
        expect(drawsSince(seed, s.rng)).toBe(drawn);
        expect(reseed(start, seed, drawn).rng).toBe(s.rng);
        s = act({ ...s, phase: 'roll', sixes: 0 }, { type: 'roll' }).state;
      }
    }
  });

  it('carries a game on from another seed without changing the position', () => {
    const { state } = playout(createGame({ mode: 'surge', seats: seatsFor(4), seed: 5 }), 120);
    const moved = reseed(state, 4242);
    expect({ ...moved, rng: 0 }).toEqual({ ...state, rng: 0 });
    const a = playout(moved);
    const b = playout(reseed(state, 4242));
    expect(a.state.phase).toBe('over');
    expect(a.state).toEqual(b.state);
  });

  it('rolls a fair die', () => {
    const counts = [0, 0, 0, 0, 0, 0];
    let s = createGame({ mode: 'classic', seats: [0, 2], seed: 7 });
    for (let i = 0; i < 12000; i++) {
      const r = act({ ...s, phase: 'roll', sixes: 0 }, { type: 'roll' });
      counts[r.state.die - 1]++;
      s = r.state;
    }
    for (const c of counts) expect(Math.abs(c - 2000)).toBeLessThan(200);
  });
});
