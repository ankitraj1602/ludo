// Learns the win-probability model from self-play.
//
//   npm run train                      train every mode, then write src/ai/weights.ts
//   npm run train -- --scale 0.1       quick smoke run
//   npm run train -- --only rush,rush:six   train some models into scripts/.models/ (run several in parallel)
//   npm run train -- --merge           build src/ai/weights.ts from scripts/.models/
//
// There is one model per mode, board size (four or six arms) and team setting.
// For each it plays thousands of games between a mixed pool of bots, records
// positions together with who eventually won, and fits the model to predict the
// winner. The shipped bots, steered by the improved model, then join the pool
// and the cycle repeats, so later generations learn from the play people meet.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { characterOf, pickMove, searchMove } from '../src/ai/bots';
import { BOT_IDS } from '../src/ai/cast';
import { encode, SHAPE, type Shape, sidesOf, winChances } from '../src/ai/features';
import { type Arms, LAYOUT } from '../src/engine/board';
import { act, createGame, type GameState, MODES, type ModeId, seatsFor } from '../src/engine/game';
import { seeded } from './arena';
import { sparMove, yardstickMove } from './sparring';

type Policy = (s: GameState, rand: () => number) => number;

const SAMPLE_RATE = 0.04;
const EXPLORE = 0.06;
const GENERATIONS = 3;
const SMOOTH = Number(process.env.SMOOTH ?? 0.3);
const OUT_DIR = fileURLToPath(new URL('./.models/', import.meta.url));
const WEIGHTS_FILE = fileURLToPath(new URL('../src/ai/weights.ts', import.meta.url));

/** Positions stored compactly: a flat run of (weight index, amount) pairs per side. */
class Dataset {
  index = new Int16Array(1 << 20);
  amount = new Float32Array(1 << 20);
  pairs = 0;
  /** Offset of each side's first pair; one extra entry marks the end. */
  sideStart: number[] = [0];
  /** Index into sideStart of each sample's first side; one extra entry marks the end. */
  sampleStart: number[] = [0];
  winner: number[] = [];

  get size(): number {
    return this.winner.length;
  }

  /** Record a position. Returns its sample number so the winner can be filled in later. */
  add(s: GameState): number {
    const buf: number[] = [];
    for (const members of sidesOf(s)) {
      buf.length = 0;
      for (const m of members) encode(s, s.players[m], buf);
      if (this.pairs + buf.length / 2 > this.index.length) this.grow();
      for (let k = 0; k < buf.length; k += 2) {
        this.index[this.pairs] = buf[k];
        this.amount[this.pairs++] = buf[k + 1] / members.length;
      }
      this.sideStart.push(this.pairs);
    }
    this.sampleStart.push(this.sideStart.length - 1);
    this.winner.push(-1);
    return this.winner.length - 1;
  }

  private grow(): void {
    const index = new Int16Array(this.index.length * 2);
    const amount = new Float32Array(this.amount.length * 2);
    index.set(this.index);
    amount.set(this.amount);
    this.index = index;
    this.amount = amount;
  }

  /** Win probability of each side of one sample. */
  predict(sample: number, w: Float64Array, out: number[]): number {
    const first = this.sampleStart[sample];
    const sides = this.sampleStart[sample + 1] - first;
    let top = -Infinity;
    for (let j = 0; j < sides; j++) {
      let sum = 0;
      for (let k = this.sideStart[first + j]; k < this.sideStart[first + j + 1]; k++) sum += w[this.index[k]] * this.amount[k];
      out[j] = sum;
      if (sum > top) top = sum;
    }
    let total = 0;
    for (let j = 0; j < sides; j++) total += out[j] = Math.exp(out[j] - top);
    for (let j = 0; j < sides; j++) out[j] /= total;
    return sides;
  }
}

function selfPlay(
  mode: ModeId,
  teams: boolean,
  players: number,
  seed: number,
  weights: number[] | null,
  data: Dataset,
  sampleRate: number,
): void {
  const rand = seeded(seed);
  const pool: Policy[] = [
    (s, r) => sparMove(s, 'hunter', r),
    (s, r) => sparMove(s, 'guard', r),
    (s, r) => sparMove(s, 'racer', r),
    (s) => yardstickMove(s),
    (s) => yardstickMove(s),
  ];
  if (weights) {
    const estimate = (s: GameState) => winChances(s, weights);
    pool.push((s) => searchMove(s, 0, estimate));
    for (const id of BOT_IDS) pool.push((s, r) => pickMove(s, characterOf(id, 'pro'), r, {}, estimate));
  }
  const seats = seatsFor(players);
  const table = seats.map(() => pool[Math.floor(rand() * pool.length)]);

  let s = createGame({ mode, seats, teams, seed });
  const mine: number[] = [];
  for (let i = 0; i < 200000 && s.phase !== 'over'; i++) {
    if (s.phase === 'roll') {
      if (rand() < sampleRate) mine.push(data.add(s));
      s = act(s, { type: 'roll' }).state;
    } else {
      const token = rand() < EXPLORE ? s.legal[Math.floor(rand() * s.legal.length)] : table[s.turn](s, rand);
      s = act(s, { type: 'move', token }).state;
    }
  }
  const winner = sidesOf(s).findIndex((members) => s.winners.includes(s.players[members[0]].seat));
  for (const sample of mine) data.winner[sample] = winner;
}

/** Mini-batch Adam on the softmax cross-entropy, over samples [from, to). */
function fit(data: Dataset, from: number, to: number, start: Float64Array, rand: () => number, arms: Arms): Float64Array {
  const shape: Shape = SHAPE[arms];
  const L = LAYOUT[arms];
  const PARAMS = shape.size;
  const w = start.slice();
  const m = new Float64Array(PARAMS);
  const v = new Float64Array(PARAMS);
  const grad = new Float64Array(PARAMS);
  const p: number[] = [];
  const batch = 2048;
  const steps = Math.ceil(((to - from) * 10) / batch);
  for (let step = 1; step <= steps; step++) {
    grad.fill(0);
    for (let b = 0; b < batch; b++) {
      const sample = from + Math.floor(rand() * (to - from));
      const win = data.winner[sample];
      if (win < 0) continue;
      const first = data.sampleStart[sample];
      const sides = data.predict(sample, w, p);
      for (let j = 0; j < sides; j++) {
        const g = p[j] - (j === win ? 1 : 0);
        for (let k = data.sideStart[first + j]; k < data.sideStart[first + j + 1]; k++) grad[data.index[k]] += g * data.amount[k];
      }
    }
    // Neighbouring squares should be worth similar amounts. Without this, noise in
    // the per-square values makes the bot think a step forward is a step back.
    for (const table of [shape.counted, shape.spare]) {
      // Two stretches: the shared track, then the home column.
      for (const [lo, hi] of [
        [1, L.lastTrack + 1],
        [L.lastTrack + 2, L.home],
      ]) {
        for (let i = table + lo + 1; i < table + hi; i++) {
          const bend = 2 * w[i] - w[i - 1] - w[i + 1];
          grad[i] += SMOOTH * 4 * bend * batch;
          grad[i - 1] -= SMOOTH * 2 * bend * batch;
          grad[i + 1] -= SMOOTH * 2 * bend * batch;
        }
      }
    }
    const rate = 0.03 * (1 - (0.95 * step) / steps);
    for (let f = 0; f < PARAMS; f++) {
      const g = grad[f] / batch + 2e-5 * w[f];
      m[f] = 0.9 * m[f] + 0.1 * g;
      v[f] = 0.999 * v[f] + 0.001 * g * g;
      w[f] -= (rate * (m[f] / (1 - 0.9 ** step))) / (Math.sqrt(v[f] / (1 - 0.999 ** step)) + 1e-8);
    }
  }
  return w;
}

function measure(data: Dataset, from: number, to: number, w: Float64Array) {
  const p: number[] = [];
  let loss = 0,
    chance = 0,
    hit = 0,
    n = 0;
  for (let sample = from; sample < to; sample++) {
    const win = data.winner[sample];
    if (win < 0) continue;
    const sides = data.predict(sample, w, p);
    loss -= Math.log(Math.max(p[win], 1e-9));
    chance += Math.log(sides);
    let best = 0;
    for (let j = 1; j < sides; j++) if (p[j] > p[best]) best = j;
    if (best === win) hit++;
    n++;
  }
  return { loss: loss / n, chance: chance / n, accuracy: hit / n };
}

interface Kind {
  mode: ModeId;
  arms: Arms;
  teams: boolean;
}

/** Model keys look like "rush", "rush:teams", "rush:six" and "rush:six:teams" (see modelKey in features.ts). */
function kindOf(key: string): Kind {
  const [mode, ...tags] = key.split(':');
  return { mode: mode as ModeId, arms: tags.includes('six') ? 6 : 4, teams: tags.includes('teams') };
}

/** Player counts to train on and how many games of each. Six-arm games are far longer, so fewer are needed. */
function planFor({ arms, teams }: Kind): [number, number][] {
  if (arms === 4)
    return teams
      ? [[4, 6000]]
      : [
          [2, 6000],
          [3, 3000],
          [4, 6000],
        ];
  return teams
    ? [[6, 1500]]
    : [
        [5, 1200],
        [6, 1500],
      ];
}

function train(key: string, scale: number): number[] {
  const kind = kindOf(key);
  const { mode, arms, teams } = kind;
  const plan = planFor(kind);
  const sampleRate = SAMPLE_RATE;
  const tag = [...key].reduce((sum, ch) => sum * 31 + ch.charCodeAt(0), 7) % 100_000;
  const rand = seeded(tag);
  let weights: Float64Array = new Float64Array(SHAPE[arms].size);
  let pool: number[] | null = null;

  for (let gen = 1; gen <= GENERATIONS; gen++) {
    const t0 = performance.now();
    const data = new Dataset();
    let seed = gen * 1_000_003 + tag * 101;
    for (const [players, games] of plan) {
      for (let g = 0; g < Math.max(40, Math.round(games * scale)); g++) selfPlay(mode, teams, players, seed++, pool, data, sampleRate);
    }
    // The last tenth of the games is held back to test the model on play it has not seen.
    const cut = Math.floor(data.size * 0.9);
    // biome-ignore lint/suspicious/noFocusedTests: this `fit` fits a model to data; it is not a test
    weights = fit(data, 0, cut, weights, rand, arms);
    pool = Array.from(weights);
    const r = measure(data, cut, data.size, weights);
    console.log(
      `${key.padEnd(18)} gen ${gen}: ${data.size} positions, ` +
        `held-out loss ${r.loss.toFixed(3)} (guessing = ${r.chance.toFixed(3)}), picks winner ${(r.accuracy * 100).toFixed(1)}%` +
        `  [${((performance.now() - t0) / 1000).toFixed(0)}s]`,
    );
  }
  return Array.from(weights, (x) => Math.round(x * 1e4) / 1e4);
}

const allKeys = (): string[] =>
  (Object.keys(MODES) as ModeId[]).flatMap((mode) => [mode, `${mode}:teams`, `${mode}:six`, `${mode}:six:teams`]);
const modelFile = (key: string): string => `${OUT_DIR}${key.replace(/:/g, '-')}.json`;

function merge(): void {
  const lines = allKeys().map((key) => {
    if (!existsSync(modelFile(key))) throw new Error(`no trained model for ${key}; run: npm run train -- --only ${key}`);
    return `  '${key}': [${(JSON.parse(readFileSync(modelFile(key), 'utf8')) as number[]).join(', ')}],`;
  });
  const file = [
    '// Generated by scripts/train.ts (npm run train). Do not edit by hand.',
    '// One weight vector per mode, board size and team setting; the layout is defined in features.ts.',
    '',
    'export const MODEL: Record<string, number[]> = {',
    ...lines,
    '};',
    '',
  ].join('\n');
  writeFileSync(WEIGHTS_FILE, file);
  console.log('wrote src/ai/weights.ts');
}

function main(): void {
  const args = process.argv.slice(2);
  const value = (name: string) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
  if (args.includes('--merge')) return merge();
  const scale = Number(value('scale') ?? 1);
  const only = value('only');
  mkdirSync(OUT_DIR, { recursive: true });
  for (const key of only ? only.split(',') : allKeys()) writeFileSync(modelFile(key), JSON.stringify(train(key, scale)));
  if (!only) merge();
}

main();
