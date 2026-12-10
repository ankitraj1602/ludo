import { describe, expect, it } from 'vitest';
import { LAYOUT } from '../engine/board';
import { act, applyRoll, canTeam, createGame, currentPlayer, type GameState, MODES, type ModeId, playerAt, seatsFor } from '../engine/game';
import {
  Bot,
  type Character,
  characterOf,
  chooseMove,
  choosePlan,
  decide,
  LEVEL_IDS,
  type Level,
  pickMove,
  planned,
  SCHEMES,
  TELLS,
  threat,
} from './bots';
import { BOT_IDS, type BotId, CAST } from './cast';
import { hasModel, modelKey, SHAPE, winChances } from './features';
import { MODEL } from './weights';

function seeded(seed: number): () => number {
  // Scramble the seed so that neighbouring seeds give unrelated first numbers.
  let s = Math.imul(seed ^ 0x9e3779b9, 2654435761) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** A member of the cast at a level, or a player who moves at random. */
type Chooser = [BotId, Level] | 'random';

/** Plays one game between the given players (by seat order); returns the winning seats. */
function match(table: Chooser[], seed: number, mode: ModeId = 'classic'): number[] {
  const seats = seatsFor(table.length);
  const rand = seeded(seed * 7919);
  let s: GameState = createGame({ mode, seats, seed });
  for (let i = 0; i < 100000 && s.phase !== 'over'; i++) {
    if (s.phase === 'roll') {
      s = act(s, { type: 'roll' }).state;
      continue;
    }
    const who = table[s.turn];
    const token = who === 'random' ? s.legal[Math.floor(rand() * s.legal.length)] : chooseMove(s, who[0], who[1], rand);
    s = act(s, { type: 'move', token }).state;
  }
  expect(s.phase).toBe('over');
  return s.winners;
}

function winRate(hero: Chooser, rival: Chooser, players: number, games: number, mode: ModeId = 'classic'): number {
  let wins = 0;
  for (let g = 0; g < games; g++) {
    // Rotate the hero through every seat so turn order cannot explain the result.
    const heroIndex = g % players;
    const table = Array.from({ length: players }, (_, i) => (i === heroIndex ? hero : rival));
    if (match(table, 1000 + g, mode).includes(seatsFor(players)[heroIndex])) wins++;
  }
  return wins / games;
}

const modes = Object.keys(MODES) as ModeId[];
const everyone = BOT_IDS.flatMap((id) => LEVEL_IDS.map((level): [BotId, Level] => [id, level]));
const thinkers = everyone.filter(([, level]) => level !== 'easy');

describe('the cast', () => {
  it('has a complete profile and a character at every level for each member', () => {
    for (const id of BOT_IDS) {
      const p = CAST[id];
      for (const text of [p.name, p.fullName, p.title, p.avatar, p.from, p.story, p.style, p.quote, p.win, p.lose]) {
        expect(text.length, id).toBeGreaterThan(0);
      }
      expect(p.name.length, id).toBeLessThanOrEqual(8);
      for (const score of Object.values(p.traits)) expect(score >= 1 && score <= 5, id).toBe(true);
      for (const level of LEVEL_IDS) expect(characterOf(id, level).depth, `${id} ${level}`).toBeGreaterThanOrEqual(0);
    }
    expect(new Set(BOT_IDS.map((id) => CAST[id].name)).size).toBe(BOT_IDS.length);
  });

  it('plays more exactly and with smaller mistakes at each level up', () => {
    for (const id of BOT_IDS) {
      const [easy, pro, legend] = LEVEL_IDS.map((level) => characterOf(id, level));
      expect(easy.depth, id).toBeLessThan(pro.depth);
      expect(pro.depth, id).toBeLessThanOrEqual(legend.depth);
      expect(legend.insight, id).toBeGreaterThan(pro.insight);
      expect(easy.focus, id).toBeLessThan(pro.focus);
      expect(pro.focus, id).toBeLessThan(legend.focus);
      expect(easy.slip, id).toBeGreaterThan(pro.slip);
      expect(pro.slip, id).toBeGreaterThan(legend.slip);
    }
  });
});

describe('bots', () => {
  it('always return a legal move, on every board', () => {
    const rand = seeded(1);
    for (const [id, level] of everyone) {
      for (const players of [4, 6]) {
        let s = createGame({ mode: 'surge', seats: seatsFor(players), seed: 5 });
        for (let i = 0; i < 300 && s.phase !== 'over'; i++) {
          if (s.phase === 'roll') {
            s = act(s, { type: 'roll' }).state;
            continue;
          }
          const token = chooseMove(s, id, level, rand);
          expect(s.legal).toContain(token);
          s = act(s, { type: 'move', token }).state;
        }
      }
    }
  }, 60_000);

  it('take a capture that costs them nothing, from Pro up', () => {
    for (const [id, level] of thinkers) {
      let taken = 0;
      for (let trial = 0; trial < 20; trial++) {
        const s = createGame({ mode: 'classic', seats: [0, 2], seed: 3 });
        playerAt(s, 0).tokens = [28, 10, -1, -1];
        playerAt(s, 2).tokens = [4, -1, -1, -1]; // abs 30, two ahead of token 0
        if (chooseMove(applyRoll(s, 2).state, id, level, seeded(trial)) === 0) taken++;
      }
      expect(taken, `${id} ${level}`).toBeGreaterThanOrEqual(19);
    }
  });

  it('never pass up a winning move, at any level', () => {
    const home = LAYOUT[4].home;
    for (const [id, level] of everyone) {
      for (let trial = 0; trial < 30; trial++) {
        const s = createGame({ mode: 'rush', seats: [0, 2], seed: 3 });
        playerAt(s, 0).tokens = [home, home - 2, 20, 31];
        expect(chooseMove(applyRoll(s, 2).state, id, level, seeded(trial)), `${id} ${level}`).toBe(1);
      }
    }
  });

  it('are not perfectly predictable', () => {
    // Two moves of nearly equal worth: either token can step forward unchallenged.
    const s = createGame({ mode: 'classic', seats: [0, 2], seed: 3 });
    playerAt(s, 0).tokens = [10, 12, -1, -1];
    const rolled = applyRoll(s, 3).state;
    for (const id of BOT_IDS) {
      for (const level of ['easy', 'pro'] as Level[]) {
        const picks = new Set(Array.from({ length: 200 }, (_, k) => chooseMove(rolled, id, level, seeded(k))));
        expect(picks.size, `${id} ${level}`).toBe(2);
      }
    }
  });

  it('report no threat on safe squares or in a block, and some threat when chased', () => {
    const s = createGame({ mode: 'classic', seats: [0, 2], seed: 3 });
    playerAt(s, 0).tokens = [8, 30, -1, -1]; // star square, open square (abs 30)
    playerAt(s, 2).tokens = [1, -1, -1, -1]; // abs 27, three behind
    expect(threat(s, 0, 0)).toBe(0);
    expect(threat(s, 0, 1)).toBeCloseTo(1 / 6);
    playerAt(s, 0).tokens[2] = 30;
    expect(threat(s, 0, 1)).toBe(0);
    expect(currentPlayer(s).seat).toBe(0);
  });

  it('lean on the leader', () => {
    // Seat 0 can capture a token of the runaway leader or of the player in last place.
    const lean: Character = { ...characterOf('prof', 'pro'), focus: 50, pressure: 1.5 };
    const even = { ...lean, pressure: 0 };
    const s = createGame({ mode: 'classic', seats: seatsFor(4), seed: 3 });
    const home = LAYOUT[4].home;
    playerAt(s, 0).tokens = [28, 2, -1, -1];
    playerAt(s, 1).tokens = [home, home, home, 17]; // leader: abs 30
    playerAt(s, 2).tokens = [30, -1, -1, -1]; // trailing: abs 4
    playerAt(s, 3).tokens = [-1, -1, -1, -1];
    const rolled = applyRoll(s, 2).state;
    expect(pickMove(rolled, lean, seeded(1))).toBe(0);
    expect([0, 1]).toContain(pickMove(rolled, even, seeded(1)));
  });

  it('hold a grudge against whoever captured them', () => {
    // No plans here, so that the grudge is the only thing that differs.
    const rocky: Character = { ...characterOf('rocky', 'pro'), plans: { hunt: 0, guard: 0, sprint: 0 } };
    const captured = [{ type: 'capture', seat: 0, token: 2, from: 12, by: 2 }] as const;
    expect([undefined, '😭', '😮']).toContain(new Bot(rocky, 0, seeded(4)).observe([...captured]));

    // Token 0 can capture seat 1's token, token 1 the less valuable token of seat 2.
    const s = createGame({ mode: 'classic', seats: seatsFor(4), seed: 3 });
    playerAt(s, 0).tokens = [23, 29, -1, -1];
    playerAt(s, 1).tokens = [12, -1, -1, -1]; // abs 25
    playerAt(s, 2).tokens = [5, -1, -1, -1]; // abs 31
    const rolled = applyRoll(s, 2).state;
    let calm = 0;
    let revenge = 0;
    for (let k = 0; k < 60; k++) {
      if (new Bot(rocky, 0, seeded(k)).move(rolled) === 1) calm++;
      const angry = new Bot(rocky, 0, seeded(k));
      angry.observe([...captured]);
      if (angry.move(rolled) === 1) revenge++;
    }
    expect(revenge).toBeGreaterThan(calm + 10);
  });

  it('the Strategist beats a random mover well above chance at every table size', () => {
    expect(winRate(['prof', 'pro'], 'random', 2, 60)).toBeGreaterThan(0.7);
    expect(winRate(['prof', 'pro'], 'random', 4, 60)).toBeGreaterThan(0.45);
    expect(winRate(['prof', 'pro'], 'random', 6, 36, 'rush')).toBeGreaterThan(0.3);
  }, 60_000);

  it('every member of the cast beats a random mover head to head, even at Easy', () => {
    for (const id of BOT_IDS) {
      expect(winRate([id, 'easy'], 'random', 2, 60), `${id} easy`).toBeGreaterThan(0.5);
      expect(winRate([id, 'pro'], 'random', 2, 60), `${id} pro`).toBeGreaterThan(0.6);
    }
  }, 120_000);

  it('a higher level beats a lower one', () => {
    expect(winRate(['prof', 'pro'], ['prof', 'easy'], 2, 80, 'rush')).toBeGreaterThan(0.55);
    expect(winRate(['prof', 'legend'], ['prof', 'easy'], 2, 80, 'rush')).toBeGreaterThan(0.6);
  }, 120_000);
});

describe('hesitation', () => {
  it('is none when the move is forced, and stays between 0 and 1 otherwise', () => {
    const s = createGame({ mode: 'classic', seats: seatsFor(2), seed: 3 });
    playerAt(s, 0).tokens = [10, -1, -1, -1];
    const forced = applyRoll(s, 3).state;
    expect(forced.legal).toEqual([0]);
    expect(decide(forced, characterOf('prof', 'legend'))).toEqual({ token: 0, doubt: 0 });
    let seen = 0;
    for (let seed = 1; seed <= 40; seed++) {
      let s = createGame({ mode: 'rush', seats: [0, 2], seed });
      for (let i = 0; i < 60 && s.phase !== 'over'; i++) {
        if (s.phase === 'roll') s = act(s, { type: 'roll' }).state;
        else {
          const choice = decide(s, characterOf('prof', 'pro'), seeded(seed + i));
          expect(choice.doubt).toBeGreaterThanOrEqual(0);
          expect(choice.doubt).toBeLessThanOrEqual(1);
          if (new Set(s.legal.map((t) => s.players[s.turn].tokens[t])).size < 2) expect(choice.doubt).toBe(0);
          else seen++;
          s = act(s, { type: 'move', token: choice.token }).state;
        }
      }
    }
    expect(seen).toBeGreaterThan(20);
  });
});

describe('game plans', () => {
  const plain = characterOf('prof', 'pro');

  it('leave the evaluation alone when a bot plays it straight', () => {
    expect(planned(plain.eval, 'steady', 1)).toBe(plain.eval);
    expect(planned(plain.eval, 'hunt', 0)).toBe(plain.eval);
  });

  it('bend the evaluation the way the plan says', () => {
    const P = plain.eval;
    expect(planned(P, 'hunt', 1).rival).toBeGreaterThan(P.rival);
    expect(planned(P, 'hunt', 1).riskBase).toBeLessThan(P.riskBase);
    expect(planned(P, 'guard', 1).riskBase).toBeGreaterThan(P.riskBase);
    expect(planned(P, 'guard', 1).safe).toBeGreaterThan(P.safe);
    expect(planned(P, 'sprint', 1).step).toBeGreaterThan(P.step);
    for (const scheme of SCHEMES) {
      for (const value of Object.values(planned(P, scheme, 3))) expect(value).toBeGreaterThanOrEqual(0);
    }
  });

  it('change which move a bot prefers', () => {
    // Token 0 can capture a token of little value; token 1, with two chasers behind it, can step onto a star.
    const s = createGame({ mode: 'classic', seats: seatsFor(4), seed: 3 });
    playerAt(s, 0).tokens = [20, 31, -1, -1];
    playerAt(s, 1).tokens = [10, 15, -1, -1]; // abs 23 (three ahead of token 0) and abs 28 (three behind token 1)
    playerAt(s, 2).tokens = [1, -1, -1, -1]; // abs 27, four behind token 1
    const rolled = applyRoll(s, 3).state;
    const sure: Character = { ...plain, focus: 50, pressure: 0, nerve: 0, commit: 1.5 };
    const pick = (plan: 'hunt' | 'guard') => pickMove(rolled, sure, seeded(1), { plan });
    expect(pick('hunt')).toBe(0);
    expect(pick('guard')).toBe(1);
  });

  it('are chosen to suit the character and the position', () => {
    const s = createGame({ mode: 'classic', seats: [0, 2], seed: 3 });
    playerAt(s, 0).tokens = [20, -1, -1, -1];
    playerAt(s, 2).tokens = [2, -1, -1, -1]; // abs 28, eight ahead on an open square: something to hunt
    const rolled = applyRoll(s, 3).state;
    const never: Character = { ...plain, plans: { hunt: 0, guard: 0, sprint: 0 } };
    const hunter: Character = { ...plain, plans: { hunt: 5, guard: 0, sprint: 0 } };
    const draws = (c: Character) => Array.from({ length: 200 }, (_, k) => choosePlan(rolled, c, seeded(k)));
    expect(new Set(draws(never))).toEqual(new Set(['steady']));
    const hunts = draws(hunter).filter((plan) => plan === 'hunt').length;
    expect(hunts).toBeGreaterThan(140);
    // With nothing in reach the same character hunts far less often.
    playerAt(rolled, 2).tokens = [-1, -1, -1, -1];
    expect(draws(hunter).filter((plan) => plan === 'hunt').length).toBeLessThan(hunts - 20);
  });

  it('show as a tell that is honest unless the bot bluffs', () => {
    const s = createGame({ mode: 'classic', seats: [0, 2], seed: 3 });
    playerAt(s, 0).tokens = [20, 3, -1, -1];
    playerAt(s, 2).tokens = [0, -1, -1, -1];
    const rolled = applyRoll(s, 3).state;
    const hunter: Character = { ...plain, plans: { hunt: 1e6, guard: 0, sprint: 0 }, tell: 1, bluff: 0 };
    const honest = new Bot(hunter, 0, seeded(2));
    honest.move(rolled);
    expect(honest.tell()).toBe(TELLS.hunt);
    expect(honest.tell()).toBeUndefined();
    const liar = new Bot({ ...hunter, bluff: 1 }, 0, seeded(2));
    liar.move(rolled);
    expect([TELLS.guard, TELLS.sprint]).toContain(liar.tell());
    const quiet = new Bot({ ...hunter, tell: 0 }, 0, seeded(2));
    quiet.move(rolled);
    expect(quiet.tell()).toBeUndefined();
  });
});

describe('win-chance model', () => {
  const tables = modes.flatMap((mode) =>
    [2, 3, 4, 5, 6].flatMap((players) => (canTeam(players) ? [false, true] : [false]).map((teams) => ({ mode, players, teams }))),
  );

  it('has a trained model of the right size for every kind of game', () => {
    for (const { mode, players, teams } of tables) {
      const s = createGame({ mode, seats: seatsFor(players), teams, seed: 4 });
      expect(MODEL[modelKey(s)], modelKey(s)).toHaveLength(SHAPE[s.arms].size);
      expect(hasModel(s)).toBe(true);
    }
  });

  it('gives every player a chance, and the chances of the sides add up to one', () => {
    for (const { mode, players, teams } of tables) {
      const s = createGame({ mode, seats: seatsFor(players), teams, seed: 4 });
      const chances = winChances(s);
      expect(chances).toHaveLength(players);
      for (const c of chances) expect(c).toBeGreaterThan(0.25 / players);
      const total = teams ? chances[0] + chances[1] : chances.reduce((a, b) => a + b, 0);
      expect(total).toBeCloseTo(1);
    }
  });

  it('favours whoever is far ahead and reports the result once the game is over', () => {
    for (const mode of modes) {
      for (const seats of [[0, 2], seatsFor(6)]) {
        const s = createGame({ mode, seats, seed: 4 });
        const home = LAYOUT[s.arms].home;
        playerAt(s, 0).tokens = [home, home, home - 2, 40].map((t, i) => (i < s.rules.tokensToWin - 1 ? home : t === home ? home - 2 : t));
        expect(winChances(s)[0]).toBeGreaterThan(Math.max(...winChances(s).slice(1)));
        s.phase = 'over';
        s.winners = [seats[1]];
        expect(winChances(s).slice(0, 2)).toEqual([0, 1]);
      }
    }
  });

  it('is well calibrated: when it says 70%, that side wins about 70% of the time', () => {
    const rand = seeded(99);
    const buckets = Array.from({ length: 5 }, () => ({ said: 0, won: 0, n: 0 }));
    for (let g = 0; g < 300; g++) {
      let s = createGame({ mode: 'classic', seats: [0, 2], seed: 5000 + g });
      const seen: number[] = [];
      for (let i = 0; i < 20000 && s.phase !== 'over'; i++) {
        if (s.phase === 'roll') {
          if (rand() < 0.05) seen.push(winChances(s)[0]);
          s = act(s, { type: 'roll' }).state;
        } else s = act(s, { type: 'move', token: chooseMove(s, 'prof', 'pro', rand) }).state;
      }
      for (const p of seen) {
        const b = buckets[Math.min(4, Math.floor(p * 5))];
        b.said += p;
        b.won += s.winners[0] === 0 ? 1 : 0;
        b.n++;
      }
    }
    for (const b of buckets) if (b.n > 150) expect(Math.abs(b.said / b.n - b.won / b.n)).toBeLessThan(0.12);
  }, 60_000);
});
