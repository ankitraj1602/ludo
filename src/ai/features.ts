// The win-probability model.
//
// Every player gets a "strength": the sum of a learned value for each of their
// tokens (one value per square of the route), a learned penalty for tokens that
// are under threat, and a few whole-position terms. A softmax across the sides
// turns strengths into the chance that each side wins.
//
// All the numbers are learned from self-play by scripts/train.ts and stored in
// weights.ts. Nothing here reads the dice seed: the model sees only the board.

import { type Arms, absIndex, LAYOUT, TOKENS } from '../engine/board';
import { type GameState, isBlocked, isOut, isShielded, layoutOf, type PlayerState, sameTeam } from '../engine/game';
import { MODEL } from './weights';

/** Where each group of weights starts, for one board size. */
export interface Shape {
  /** Squares of a token's route: yard, every position, home. */
  squares: number;
  /** Value by square, for tokens that count towards the win. */
  counted: number;
  /** Value by square, for tokens beyond the number needed. */
  spare: number;
  /** Penalty per unit of capture risk, by stretch of track. */
  threat: number;
  /** Captures this player threatens. */
  attack: number;
  /** How soon this player moves. */
  toMove: number;
  /** Bonus by number of tokens already home (0..4). */
  homeCount: number;
  shields: number;
  /** Tokens standing on a safe square. */
  safe: number;
  /** Tokens standing in a block. */
  blocked: number;
  size: number;
}

function shapeFor(arms: Arms): Shape {
  const L = LAYOUT[arms];
  const squares = L.home + 2;
  const threat = 2 * squares;
  const attack = threat + (L.lastTrack >> 2) + 1;
  return {
    squares,
    counted: 0,
    spare: squares,
    threat,
    attack,
    toMove: attack + 1,
    homeCount: attack + 2,
    shields: attack + 3 + TOKENS,
    safe: attack + 4 + TOKENS,
    blocked: attack + 5 + TOKENS,
    size: attack + 6 + TOKENS,
  };
}

export const SHAPE: Record<Arms, Shape> = { 4: shapeFor(4), 6: shapeFor(6) };

/** Chance (0..1) that the token is captured before its owner moves again. */
export function threat(s: GameState, seat: number, token: number): number {
  const L = layoutOf(s);
  const me = s.players.find((p) => p.seat === seat)!;
  const abs = absIndex(L, seat, me.tokens[token]);
  if (abs < 0 || L.safe.has(abs) || isShielded(s, me, token) || isBlocked(s, me, token)) return 0;
  let survive = 1;
  for (const o of s.players) {
    if (sameTeam(s, o.seat, seat)) continue;
    for (const op of o.tokens) {
      const oAbs = absIndex(L, o.seat, op);
      if (oAbs < 0) continue;
      const d = (abs - oAbs + L.trackLen) % L.trackLen;
      if (d === 0 || op + d > L.lastTrack) continue;
      if (d <= 6) survive *= 5 / 6;
      else if (d <= 12) survive *= 35 / 36;
    }
  }
  return 1 - survive;
}

/** Expected value of the captures this player threatens with a single roll. */
function attack(s: GameState, p: PlayerState): number {
  const L = layoutOf(s);
  let total = 0;
  for (const pos of p.tokens) {
    const abs = absIndex(L, p.seat, pos);
    if (abs < 0) continue;
    for (const o of s.players) {
      if (sameTeam(s, o.seat, p.seat)) continue;
      for (let i = 0; i < TOKENS; i++) {
        const op = o.tokens[i];
        const oAbs = absIndex(L, o.seat, op);
        if (oAbs < 0 || L.safe.has(oAbs) || isShielded(s, o, i) || isBlocked(s, o, i)) continue;
        const d = (oAbs - abs + L.trackLen) % L.trackLen;
        if (d >= 1 && d <= 6 && pos + d <= L.lastTrack) total += (op + 1) / (6 * (L.home + 1));
      }
    }
  }
  return total;
}

const ORDER = Array.from({ length: TOKENS }, (_, i) => i);

/**
 * Describe one player as a sparse list of (weight index, amount) pairs,
 * appended to `out` as [index, amount, index, amount, ...].
 */
export function encode(s: GameState, p: PlayerState, out: number[]): void {
  const L = layoutOf(s);
  const shape = SHAPE[s.arms];
  const order = ORDER.slice().sort((a, b) => p.tokens[b] - p.tokens[a]);
  let home = 0;
  let shields = 0;
  let blocked = 0;
  order.forEach((i, rank) => {
    const pos = p.tokens[i];
    out.push((rank < s.rules.tokensToWin ? shape.counted : shape.spare) + pos + 1, 1);
    if (pos === L.home) home++;
    else if (pos >= 0 && pos <= L.lastTrack) {
      if (isShielded(s, p, i)) shields++;
      if (L.safe.has(absIndex(L, p.seat, pos))) out.push(shape.safe, 1);
      else if (isBlocked(s, p, i)) blocked++;
      const risk = threat(s, p.seat, i);
      if (risk > 0) out.push(shape.threat + (pos >> 2), risk);
    }
  });
  const strike = attack(s, p);
  if (strike > 0) out.push(shape.attack, strike);
  const n = s.players.length;
  out.push(shape.toMove, 1 - ((s.players.indexOf(p) - s.turn + n) % n) / n);
  out.push(shape.homeCount + home, 1);
  if (shields) out.push(shape.shields, shields);
  if (blocked) out.push(shape.blocked, blocked);
}

/** Indices into state.players grouped by side: each player alone, or the two partnerships. */
export function sidesOf(s: GameState): number[][] {
  if (!s.rules.teams) return s.players.map((_, i) => [i]);
  return [0, 1].map((parity) => s.players.flatMap((p, i) => (p.seat % 2 === parity ? [i] : [])));
}

/** Which trained model fits this game: one per mode, board size and team setting. */
export const modelKey = (s: GameState): string => s.mode + (s.arms === 6 ? ':six' : '') + (s.rules.teams ? ':teams' : '');

const scratch: number[] = [];

function strength(s: GameState, p: PlayerState, weights: number[]): number {
  scratch.length = 0;
  encode(s, p, scratch);
  let sum = 0;
  for (let k = 0; k < scratch.length; k += 2) sum += weights[scratch[k]] * scratch[k + 1];
  return sum;
}

/** A plain estimate from distance covered, for rule sets that have no trained model. */
function roughStrength(s: GameState, p: PlayerState): number {
  const home = layoutOf(s).home;
  const done = p.tokens.map((pos) => (pos + 1) / (home + 1)).sort((x, y) => y - x);
  let sum = 0;
  for (let k = 0; k < s.rules.tokensToWin; k++) sum += done[k];
  return (6 * sum) / s.rules.tokensToWin;
}

/** True if there is a trained model for this kind of game. */
export const hasModel = (s: GameState): boolean => MODEL[modelKey(s)]?.length === SHAPE[s.arms].size;

/** Chance that each player (in state.players order) ends up on the winning side. */
export function winChances(s: GameState, weights: number[] | undefined = MODEL[modelKey(s)]): number[] {
  if (s.phase === 'over') return s.players.map((p) => (s.winners.includes(p.seat) ? 1 : 0));
  const trained = weights?.length === SHAPE[s.arms].size ? weights : null;
  const each = s.players.map((p) => (trained ? strength(s, p, trained) : roughStrength(s, p)));
  const sides = sidesOf(s);
  // A partnership is as strong as the average of its players still in the game. A side with nobody left cannot win.
  const strengths = sides.map((members) => {
    const playing = members.filter((m) => !isOut(s, s.players[m].seat));
    return playing.length ? playing.reduce((sum, m) => sum + each[m], 0) / playing.length : -Infinity;
  });
  const top = Math.max(...strengths);
  const exp = strengths.map((v) => Math.exp(v - top));
  const total = exp.reduce((a, b) => a + b, 0);
  const out = new Array<number>(s.players.length);
  for (const [side, members] of sides.entries()) for (const m of members) out[m] = exp[side] / total;
  return out;
}
