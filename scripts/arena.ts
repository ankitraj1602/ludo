// Bot arena: plays bots against each other and reports who wins and how
// exciting the games were.
//
//   npm run arena                                   ladder: every bot against a random mover and the yardstick
//   npm run arena -- duel prof:legend yardstick     one pairing at 2, 4 and 6 players and in teams
//   npm run arena -- table prof,rocky,dadi,mei      win share of each bot at one table, plus drama
//   npm run arena -- guest racer --level easy --players 2,4,6
//                                                   how a visitor of a given skill fares against the bots
//
// A member of the cast is named by its id, at Pro unless a level follows it: prof, prof:easy, prof:legend.
//
// Options: --mode classic|rush|surge   --games 600   --seed 1   --teams
//          --level easy|pro|legend                  the level of the ladder and of the hosts
//          --hosts prof,rocky                       the bots a guest plays against (default: the whole cast)
//          --rules blocks=false,yardRolls=1         try house rules
//
// Seats are rotated game by game, so turn order cannot explain a result.

import {
  BALANCED,
  Bot,
  balancedValues,
  boardValues,
  type Character,
  characterOf,
  LEVEL_IDS,
  LEVELS,
  type Level,
  searchMove,
} from '../src/ai/bots';
import { BOT_IDS } from '../src/ai/cast';
import { winChances } from '../src/ai/features';
import { act, createGame, type GameEvent, type GameOptions, type GameState, MODES, type ModeId, seatsFor } from '../src/engine/game';
import { randomMove, type SparStyle, sparMove, yardstickMove } from './sparring';

/** One player at an arena table. */
export interface Player {
  move(s: GameState): number;
  observe?(events: GameEvent[]): void;
}

/** Seats a fresh player for one game. */
export type Maker = (seat: number, rand: () => number) => Player;

const simple =
  (choose: (s: GameState, rand: () => number) => number): Maker =>
  (_seat, rand) => ({ move: (s) => choose(s, rand) });

/** A bot with the given character, playing as it does in the game: with its grudges and its plans. */
export const withCharacter =
  (c: Character): Maker =>
  (seat, rand) =>
    new Bot(c, seat, rand);

/** The arena name of a member of the cast at a level. */
const castName = (id: string, level: Level): string => (level === 'pro' ? id : `${id}:${level}`);

export const MAKERS: Record<string, Maker> = {
  // The bots that ship in the game, at every level.
  ...Object.fromEntries(
    BOT_IDS.flatMap((id) =>
      LEVEL_IDS.map((level): [string, Maker] => [castName(id, level), (seat, rand) => new Bot(characterOf(id, level), seat, rand)]),
    ),
  ),
  // Fixed sparring partners.
  random: simple(randomMove),
  ...Object.fromEntries(
    (['hunter', 'guard', 'racer', 'plain'] as SparStyle[]).map((style): [string, Maker] => [
      style,
      simple((s, rand) => sparMove(s, style, rand)),
    ]),
  ),
  yardstick: simple((s) => yardstickMove(s)),
  // Always the best-rated move of the balanced evaluation, one roll ahead and two.
  sharp: simple((s) => searchMove(s, 1, balancedValues)),
  deep: simple((s) => searchMove(s, 2, balancedValues)),
  // Chooses moves with the win-chance model alone.
  model: simple((s) => searchMove(s, 0, (state) => winChances(state))),
  // Each Pro character with its table sense and its plans switched off, to measure what they add.
  ...Object.fromEntries(
    BOT_IDS.map((id): [string, Maker] => [
      `${id}-flat`,
      (seat, rand) => new Bot({ ...characterOf(id, 'pro'), pressure: 0, nerve: 0, grudge: 0, commit: 0 }, seat, rand),
    ]),
  ),
  greedy: simple((s) => searchMove(s, 0, boardValues(BALANCED))),
};

export function seeded(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

// ------------------------------------------------------------------ games

export type Setup = Omit<GameOptions, 'seats'>;

/** How a single game unfolded. */
export interface Story {
  /** Turns played. */
  turns: number;
  captures: number;
  /** Times the favourite changed. */
  leadChanges: number;
  /** Share of the game that had passed when the winner took the lead for good (1 = at the very end). */
  decidedAt: number;
  /** The winner's win chance three quarters of the way through. */
  winnerAt75: number;
  /** True if the winner was at some point less than half as likely to win as an even game would give. */
  comeback: boolean;
}

export interface Outcome {
  /** Indices into the table of the winning players. */
  winners: number[];
  story: Story;
}

/** Plays one game between the players made by `table`, in seat order. */
export function playGame(table: Maker[], setup: Setup): Outcome {
  const seats = seatsFor(table.length);
  const rand = seeded(setup.seed * 7919 + 13);
  const players = table.map((make, i) => make(seats[i], rand));
  let s = createGame({ ...setup, seats });
  const sides = s.rules.teams ? 2 : seats.length;
  const sideOf = (index: number) => (s.rules.teams ? seats[index] % 2 : index);

  // One entry per turn: who is favourite, and every side's chance.
  const favourite: number[] = [];
  const chances: number[][] = [];
  const note = () => {
    const c = winChances(s);
    let top = 0;
    for (let i = 1; i < c.length; i++) if (c[i] > c[top]) top = i;
    favourite.push(sideOf(top));
    chances.push(c);
  };
  note();
  let captures = 0;
  for (let i = 0; i < 100_000 && s.phase !== 'over'; i++) {
    const round = s.round;
    const result = act(s, s.phase === 'roll' ? { type: 'roll' } : { type: 'move', token: players[s.turn].move(s) });
    s = result.state;
    for (const e of result.events) if (e.type === 'capture') captures++;
    for (const p of players) p.observe?.(result.events);
    if (s.round !== round && s.phase !== 'over') note();
  }
  if (s.phase !== 'over') throw new Error(`game did not finish (seed ${setup.seed})`);

  const winners = s.winners.map((seat) => seats.indexOf(seat));
  const winSide = sideOf(winners[0]);
  const n = favourite.length;
  let leadChanges = 0;
  let lastTaken = 0;
  for (let t = 1; t < n; t++) {
    if (favourite[t] === favourite[t - 1]) continue;
    leadChanges++;
    if (favourite[t] === winSide) lastTaken = t;
  }
  if (favourite[n - 1] !== winSide) lastTaken = n;
  let low = 1;
  for (let t = Math.floor(n * 0.1); t < n; t++) low = Math.min(low, chances[t][winners[0]] * sides);
  return {
    winners,
    story: {
      turns: s.round,
      captures,
      leadChanges,
      decidedAt: lastTaken / n,
      winnerAt75: chances[Math.min(n - 1, Math.floor(n * 0.75))][winners[0]],
      comeback: low < 0.5,
    },
  };
}

// --------------------------------------------------------------- reports

export interface Score {
  wins: number;
  games: number;
  rate: number;
  /** Half-width of the 95% confidence interval. */
  margin: number;
}

const score = (wins: number, games: number): Score => {
  const rate = wins / games;
  return { wins, games, rate, margin: 1.96 * Math.sqrt((rate * (1 - rate)) / games) };
};

/** Running averages of how games unfolded. */
export class Drama {
  private sum = { turns: 0, captures: 0, leadChanges: 0, decidedAt: 0, winnerAt75: 0, comeback: 0 };
  games = 0;

  add(story: Story): void {
    this.games++;
    this.sum.turns += story.turns;
    this.sum.captures += story.captures;
    this.sum.leadChanges += story.leadChanges;
    this.sum.decidedAt += story.decidedAt;
    this.sum.winnerAt75 += story.winnerAt75;
    this.sum.comeback += story.comeback ? 1 : 0;
  }

  get mean() {
    const n = Math.max(1, this.games);
    return {
      turns: this.sum.turns / n,
      captures: this.sum.captures / n,
      leadChanges: this.sum.leadChanges / n,
      decidedAt: this.sum.decidedAt / n,
      winnerAt75: this.sum.winnerAt75 / n,
      comeback: this.sum.comeback / n,
    };
  }

  toString(): string {
    const m = this.mean;
    return (
      `${m.turns.toFixed(0)} turns, ${m.captures.toFixed(1)} captures, ${m.leadChanges.toFixed(1)} lead changes, ` +
      `decided ${(m.decidedAt * 100).toFixed(0)}% through, winner's chance at the three-quarter mark ${(m.winnerAt75 * 100).toFixed(0)}%, ` +
      `comebacks ${(m.comeback * 100).toFixed(0)}%`
    );
  }
}

/**
 * A against B with `players` at the table in alternating seats (A,B,A,B...),
 * or as partners when `teams` is set. Chance level is 50%.
 */
export function duel(a: Maker, b: Maker, players: number, games: number, setup: Setup, drama?: Drama): Score {
  let wins = 0;
  for (let g = 0; g < games; g++) {
    const aEven = g % 2 === 0;
    const table = Array.from({ length: players }, (_, i) => ((i % 2 === 0) === aEven ? a : b));
    const { winners, story } = playGame(table, { ...setup, seed: setup.seed + g });
    if ((winners[0] % 2 === 0) === aEven) wins++;
    drama?.add(story);
  }
  return score(wins, games);
}

/** Every bot of `names` at one table, seats rotated. Returns each bot's share of the wins. */
export function table(names: string[], games: number, setup: Setup, drama?: Drama): Score[] {
  const wins = names.map(() => 0);
  for (let g = 0; g < games; g++) {
    const order = names.map((_, i) => (i + g) % names.length);
    const { winners, story } = playGame(
      order.map((k) => MAKERS[names[k]]),
      { ...setup, seed: setup.seed + g },
    );
    for (const w of winners) wins[order[w]]++;
    drama?.add(story);
  }
  return wins.map((w) => score(w, games));
}

/** One visitor at a table of hosts drawn from `hosts`. Returns the visitor's share of the wins. */
export function guest(visitor: Maker, hosts: Maker[], players: number, games: number, setup: Setup, drama?: Drama): Score {
  let wins = 0;
  const rand = seeded(setup.seed + 77);
  for (let g = 0; g < games; g++) {
    const chair = g % players;
    const seating = Array.from({ length: players }, (_, i) => (i === chair ? visitor : hosts[Math.floor(rand() * hosts.length)]));
    const { winners, story } = playGame(seating, { ...setup, seed: setup.seed + g });
    if (winners.includes(chair)) wins++;
    drama?.add(story);
  }
  return score(wins, games);
}

// -------------------------------------------------------------------- CLI

const pct = (s: Score) => `${(s.rate * 100).toFixed(1).padStart(5)}% ±${(s.margin * 100).toFixed(1)}`;

export function parseRules(text: string | undefined): GameOptions['rules'] {
  if (!text) return undefined;
  return Object.fromEntries(
    text.split(',').map((part) => {
      const [key, value] = part.split('=');
      return [key, value === 'true' ? true : value === 'false' ? false : Number(value)];
    }),
  );
}

function maker(name: string): Maker {
  const found = MAKERS[name];
  if (!found) throw new Error(`unknown bot "${name}"; choose from ${Object.keys(MAKERS).join(', ')}`);
  return found;
}

function main(): void {
  const args = process.argv.slice(2);
  const flag = (name: string, fallback?: string) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args.splice(i, 2)[1] : fallback;
  };
  const has = (name: string) => {
    const i = args.indexOf(`--${name}`);
    if (i >= 0) args.splice(i, 1);
    return i >= 0;
  };
  const mode = flag('mode', 'classic') as ModeId;
  if (!MODES[mode]) throw new Error(`unknown mode "${mode}"`);
  const games = Number(flag('games', '600'));
  const setup: Setup = { mode, seed: Number(flag('seed', '1')), teams: has('teams'), rules: parseRules(flag('rules')) };
  const sizes = flag('players', '2,4,6')!.split(',').map(Number);
  const level = flag('level', 'pro') as Level;
  if (!LEVELS[level]) throw new Error(`unknown level "${level}"`);
  const hosts = flag('hosts')?.split(',') ?? BOT_IDS.map((id) => castName(id, level));
  const [command = 'ladder', ...names] = args;
  console.log(
    `mode=${mode}  games=${games}${setup.teams ? '  teams' : ''}${setup.rules ? `  rules=${JSON.stringify(setup.rules)}` : ''}\n`,
  );

  if (command === 'table') {
    const list = names[0].split(',');
    list.forEach(maker);
    const drama = new Drama();
    const shares = table(list, games, setup, drama);
    for (const [i, name] of list.entries()) console.log(`${name.padEnd(12)} wins ${pct(shares[i])}`);
    console.log(`\n${drama}`);
    return;
  }

  if (command === 'guest') {
    for (const players of sizes) {
      const drama = new Drama();
      const share = guest(maker(names[0]), hosts.map(maker), players, games, setup, drama);
      console.log(`${names[0]} among ${players}: wins ${pct(share)}  (an even share is ${(100 / players).toFixed(1)}%)\n   ${drama}`);
    }
    return;
  }

  const pairs: [string, string][] =
    command === 'duel'
      ? [[names[0], names[1]]]
      : ['random', 'yardstick'].flatMap((rival) => BOT_IDS.map((id): [string, string] => [castName(id, level), rival]));
  console.log('pairing'.padEnd(22), ...sizes.map((n) => `${n} players`.padEnd(15)), 'teams 2v2');
  for (const [an, bn] of pairs) {
    const cells = sizes.map((n) => pct(duel(maker(an), maker(bn), n, games, { ...setup, teams: false })).padEnd(15));
    const team = pct(duel(maker(an), maker(bn), 4, games, { ...setup, teams: true }));
    console.log(`${an} vs ${bn}`.padEnd(22), ...cells, team);
  }
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/arena.ts')) main();
