// Shapes the bots' behaviour by measurement, and writes src/ai/tuned.ts.
//
//   npm run tune                        report on every level as it stands
//   npm run tune -- --level legend --depth 1,2 --focus 1.5,2.5
//                                       try settings for one level, every combination
//   npm run tune -- --write             write src/ai/tuned.ts from DESIGN and SKILL below
//
// DESIGN says what each member of the cast is like at Pro. SKILL says how a
// level changes a character. To change how the bots play, edit one of the two,
// measure, then write.
//
// For every setting the report shows:
//   drama     how games between the bots unfolded
//   surprise  how often a bot's move was not the textbook one
//   visitors  how often a newcomer, a casual player and an expert win against
//             the bots, as a multiple of an even share (1.00 = their fair share)
//   floor     how often the Strategist beats a random mover, head to head
//
// Options: --mode classic|rush|surge   --games 300   --seed 1   --players 2,4,6

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BALANCED, balancedValues, type Character, type EvalParams, LEVEL_IDS, type Level, searchMove } from '../src/ai/bots';
import { BOT_IDS, type BotId } from '../src/ai/cast';
import type { GameState, ModeId } from '../src/engine/game';
import { Drama, duel, guest, MAKERS, type Maker, parseRules, playGame, type Setup, withCharacter } from './arena';

const TUNED_FILE = fileURLToPath(new URL('../src/ai/tuned.ts', import.meta.url));

const character = (evaluation: Partial<EvalParams>, rest: Omit<Character, 'eval' | 'depth' | 'insight'>): Character => ({
  eval: { ...BALANCED, ...evaluation },
  depth: 1,
  insight: 0,
  ...rest,
});

/** What each member of the cast is like, at Pro. */
const DESIGN: Record<BotId, Character> = {
  // Guardian: hates risk, loves safe squares and the home column.
  dadi: character(
    { column: 14, safe: 6, riskBase: 16, riskStep: 1.3, rival: 0.45 },
    {
      focus: 1,
      slip: 12,
      pressure: 0.6,
      nerve: 9,
      grudge: 0.3,
      plans: { hunt: 0.3, guard: 1.2, sprint: 0.4 },
      commit: 0.8,
      tell: 0.3,
      bluff: 0,
    },
  ),
  // Hunter: opponents' tokens matter as much as his own, danger hardly at all.
  rocky: character(
    { safe: 2, riskBase: 6, riskStep: 0.5, rival: 1 },
    {
      focus: 1,
      slip: 14,
      pressure: 1.8,
      nerve: 10.8,
      grudge: 1,
      plans: { hunt: 1.5, guard: 0.2, sprint: 0.5 },
      commit: 1,
      tell: 0.8,
      bluff: 0,
    },
  ),
  // Racer: every square forward counts for more, opponents for less.
  mei: character(
    { base: 8, step: 1.3, home: 25, safe: 2, riskBase: 7, riskStep: 0.6, rival: 0.3 },
    {
      focus: 1,
      slip: 10,
      pressure: 0.4,
      nerve: 14.4,
      grudge: 0.2,
      plans: { hunt: 0.4, guard: 0.3, sprint: 1.5 },
      commit: 0.8,
      tell: 0.6,
      bluff: 0,
    },
  ),
  // Strategist: the balanced evaluation, played precisely and mostly straight.
  prof: character(
    {},
    {
      focus: 2.4,
      slip: 8,
      pressure: 1.2,
      nerve: 7.2,
      grudge: 0.2,
      plans: { hunt: 0.4, guard: 0.4, sprint: 0.4 },
      commit: 0.6,
      tell: 0.15,
      bluff: 0,
    },
  ),
  // Trickster: an ordinary evaluation, but he changes plan constantly and lies about it.
  jinx: character(
    { rival: 0.7 },
    {
      focus: 1.2,
      slip: 12,
      pressure: 1,
      nerve: 10,
      grudge: 0.5,
      plans: { hunt: 1.4, guard: 1.4, sprint: 1.4 },
      commit: 1.3,
      tell: 0.9,
      bluff: 0.4,
    },
  ),
  // Avenger: careful and quiet, with a very long memory.
  viktor: character(
    { safe: 4, riskBase: 12, riskStep: 1 },
    {
      focus: 1.6,
      slip: 10,
      pressure: 0.4,
      nerve: 8,
      grudge: 2.5,
      plans: { hunt: 0.6, guard: 0.8, sprint: 0.3 },
      commit: 0.8,
      tell: 0.2,
      bluff: 0,
    },
  ),
  // Leveller: turns on whoever is in front harder than anyone.
  captain: character(
    { rival: 0.75 },
    {
      focus: 1.4,
      slip: 10,
      pressure: 3,
      nerve: 9,
      grudge: 0.3,
      plans: { hunt: 1, guard: 0.6, sprint: 0.5 },
      commit: 0.8,
      tell: 0.5,
      bluff: 0.1,
    },
  ),
  // Gambler: wants every token out and moving, and shrugs at danger.
  bruno: character(
    { base: 15, safe: 2, riskBase: 7, riskStep: 0.55, rival: 0.7 },
    {
      focus: 1,
      slip: 14,
      pressure: 1,
      nerve: 12,
      grudge: 0.6,
      plans: { hunt: 1, guard: 0.2, sprint: 1 },
      commit: 1,
      tell: 0.9,
      bluff: 0,
    },
  ),
};

/** How a level changes a character. `depth` and `insight` are set outright; the rest multiply the Pro value. */
interface Skill {
  /** Dice rolls it thinks ahead. */
  depth: number;
  /** How much it trusts the trained win-chance model: squares of value for a certain win. */
  insight: number;
  /** How exact its move choice is. */
  focus: number;
  /** How big a mistake it may make. */
  slip: number;
  /** How much notice it takes of danger to its own tokens. */
  caution: number;
  /** How much notice it takes of opponents' tokens: what a capture is worth to it. */
  rival: number;
  /** How strongly it leans on whoever is winning. */
  pressure: number;
  /** How much it loosens up when ahead. */
  nerve: number;
  /** How far its game plans bend its judgement. */
  commit: number;
}

const SKILL: Record<Level, Skill> = {
  easy: { depth: 0, insight: 0, focus: 0.5, slip: 3, caution: 0.8, rival: 0.5, pressure: 0.5, nerve: 1, commit: 1 },
  pro: { depth: 1, insight: 15, focus: 1, slip: 1, caution: 1, rival: 1, pressure: 1, nerve: 1, commit: 1 },
  legend: { depth: 1, insight: 100, focus: 2, slip: 0.5, caution: 1, rival: 1, pressure: 1.25, nerve: 0.4, commit: 1 },
};

const round = (x: number) => Math.round(x * 1000) / 1000;

function atLevel(c: Character, k: Skill): Character {
  return {
    ...c,
    eval: {
      ...c.eval,
      riskBase: round(c.eval.riskBase * k.caution),
      riskStep: round(c.eval.riskStep * k.caution),
      rival: round(c.eval.rival * k.rival),
    },
    depth: k.depth,
    insight: k.insight,
    focus: round(c.focus * k.focus),
    slip: round(c.slip * k.slip),
    pressure: round(c.pressure * k.pressure),
    nerve: round(c.nerve * k.nerve),
    commit: round(c.commit * k.commit),
  };
}

const castAt = (k: Skill): Record<BotId, Character> =>
  Object.fromEntries(BOT_IDS.map((id) => [id, atLevel(DESIGN[id], k)])) as Record<BotId, Character>;

const label = (k: Skill): string =>
  Object.entries(k)
    .map(([key, value]) => `${key}=${value}`)
    .join(' ');

// ----------------------------------------------------------------- report

const VISITORS: [string, string][] = [
  ['newcomer', 'random'],
  ['casual', 'racer'],
  ['expert', 'sharp'],
];

/** Counts how often a player's move is not the textbook one: the best-rated move, one roll ahead. */
function watched(make: Maker, tally: { moves: number; surprises: number }): Maker {
  return (seat, rand) => {
    const player = make(seat, rand);
    return {
      observe: (events) => player.observe?.(events),
      move: (s: GameState) => {
        const token = player.move(s);
        const squares = s.players[s.turn].tokens;
        if (new Set(s.legal.map((t) => squares[t])).size > 1) {
          tally.moves++;
          if (squares[token] !== squares[searchMove(s, 1, balancedValues)]) tally.surprises++;
        }
        return token;
      },
    };
  };
}

function report(level: Level, k: Skill, games: number, setup: Setup, sizes: number[]): void {
  const cast = castAt(k);
  const hosts = BOT_IDS.map((id) => withCharacter(cast[id]));
  console.log('');
  console.log(`${level}: ${label(k)}`);
  for (const players of sizes) {
    const drama = new Drama();
    const tally = { moves: 0, surprises: 0 };
    const seen = hosts.map((host) => watched(host, tally));
    for (let g = 0; g < games; g++) {
      const table: Maker[] = Array.from({ length: players }, (_, i) => seen[(i + g) % seen.length]);
      drama.add(playGame(table, { ...setup, seed: setup.seed + g }).story);
    }
    const shares = VISITORS.map(([who, name]) => {
      const share = guest(MAKERS[name], hosts, players, games, { ...setup, seed: setup.seed + 50_000 });
      return `${who} ${(share.rate * players).toFixed(2)}`;
    });
    console.log(`  ${players} players  drama: ${drama}`);
    console.log(
      `             surprise: ${((100 * tally.surprises) / Math.max(1, tally.moves)).toFixed(0)}% of moves were not the textbook move`,
    );
    console.log(`             visitors: ${shares.join(', ')}`);
  }
  const floor = duel(withCharacter(cast.prof), MAKERS.random, 2, games, { ...setup, seed: setup.seed + 90_000 });
  console.log(`  floor: the Strategist beats a random mover ${(floor.rate * 100).toFixed(0)}% of the time`);
}

// ------------------------------------------------------------------ write

function write(): void {
  const text = (c: Character) =>
    JSON.stringify(c).replace(/"/g, '').replace(/:/g, ': ').replace(/,/g, ', ').replace(/\{/g, '{ ').replace(/\}/g, ' }');
  const block = (id: BotId) => [
    `  ${id}: {`,
    ...LEVEL_IDS.map((level) => `    ${level}: ${text(atLevel(DESIGN[id], SKILL[level]))},`),
    '  },',
  ];
  writeFileSync(
    TUNED_FILE,
    [
      '// How each member of the cast plays at each level: what it values and how it behaves at the table.',
      '// Written by scripts/tune.ts (npm run tune -- --write). Do not edit by hand.',
      '',
      "import type { Character, Level } from './bots';",
      "import type { BotId } from './cast';",
      '',
      'export const CHARACTER: Record<BotId, Record<Level, Character>> = {',
      ...BOT_IDS.flatMap(block),
      '};',
      '',
    ].join('\n'),
  );
  console.log('wrote src/ai/tuned.ts');
}

// -------------------------------------------------------------------- CLI

function main(): void {
  const args = process.argv.slice(2);
  if (args.includes('--write')) return write();
  const value = (name: string, fallback?: string) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);

  const setup: Setup = { mode: value('mode', 'rush') as ModeId, seed: Number(value('seed', '1')), rules: parseRules(value('rules')) };
  const games = Number(value('games', '300'));
  const sizes = value('players', '2,4,6')!.split(',').map(Number);
  const levels = (value('level')?.split(',') ?? LEVEL_IDS) as Level[];
  console.log(`mode=${setup.mode}  games=${games}`);

  for (const level of levels) {
    if (!SKILL[level]) throw new Error(`unknown level "${level}"; choose from ${LEVEL_IDS.join(', ')}`);
    // Every combination of the values given on the command line, over the level's own setting.
    let settings: Skill[] = [SKILL[level]];
    for (const key of Object.keys(SKILL[level]) as (keyof Skill)[]) {
      const tries = value(key)?.split(',').map(Number);
      if (tries) settings = settings.flatMap((k) => tries.map((amount) => ({ ...k, [key]: amount })));
    }
    for (const k of settings) report(level, k, games, setup, sizes);
  }
}

main();
