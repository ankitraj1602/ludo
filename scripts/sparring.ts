// Fixed sparring partners for the arena and for training.
//
// These never change, so a result measured against them today can be compared
// with one measured next year. They are not shipped in the game.

import { absIndex } from '../src/engine/board';
import { act, applyRoll, currentPlayer, layoutOf, playerAt, sameTeam, type GameState } from '../src/engine/game';
import { balancedValues, threat } from '../src/ai/bots';

interface Weights {
  capture: number;
  home: number;
  exit: number;
  safe: number;
  danger: number;
  escape: number;
  progress: number;
  chase: number;
  power: number;
}

export type SparStyle = 'hunter' | 'guard' | 'racer' | 'plain';

const WEIGHTS: Record<SparStyle, Weights> = {
  hunter: { capture: 3, home: 1, exit: 1.2, safe: 0.4, danger: 0.5, escape: 0.4, progress: 0.8, chase: 1.8, power: 1 },
  guard: { capture: 1.2, home: 1.2, exit: 0.8, safe: 1.8, danger: 2.2, escape: 1.8, progress: 0.7, chase: 0.2, power: 1 },
  racer: { capture: 1, home: 1.6, exit: 0.5, safe: 0.5, danger: 0.7, escape: 0.6, progress: 2, chase: 0.1, power: 0.8 },
  plain: { capture: 1.6, home: 1.2, exit: 1, safe: 1, danger: 1.2, escape: 1, progress: 1, chase: 0.6, power: 1 },
};

const stake = (pos: number) => 15 + Math.max(pos, 0) * 0.7;

function scoreMove(s: GameState, token: number, w: Weights): number {
  const L = layoutOf(s);
  const seat = currentPlayer(s).seat;
  const from = currentPlayer(s).tokens[token];
  const { state: next, events } = act(s, { type: 'move', token });
  const to = playerAt(next, seat).tokens[token];

  let score = 0;
  for (const e of events) {
    if (e.type === 'capture') score += w.capture * (40 + e.from * 0.6);
    else if (e.type === 'home') score += w.home * 30;
    else if (e.type === 'power') score += w.power * 10;
    else if (e.type === 'win') score += 1e6;
  }
  if (from < 0) score += w.exit * 18;
  score += w.progress * (to - Math.max(from, 0));
  if (from >= 0) score += w.escape * threat(s, seat, token) * stake(from);
  score -= w.danger * threat(next, seat, token) * stake(to);

  const abs = absIndex(L, seat, to);
  if (abs >= 0 ? L.safe.has(abs) : to < L.home && from <= L.lastTrack) score += w.safe * 8;

  if (abs >= 0) {
    for (const o of next.players) {
      if (sameTeam(next, o.seat, seat)) continue;
      for (const op of o.tokens) {
        const oAbs = absIndex(L, o.seat, op);
        if (oAbs < 0 || L.safe.has(oAbs)) continue;
        const d = (oAbs - abs + L.trackLen) % L.trackLen;
        if (d >= 1 && d <= 6) score += w.chase * 4;
      }
    }
  }
  return score;
}

function bestBy<T>(items: T[], score: (item: T) => number): T {
  let best = items[0];
  let bestScore = -Infinity;
  for (const item of items) {
    const sc = score(item);
    if (sc > bestScore) {
      bestScore = sc;
      best = item;
    }
  }
  return best;
}

/** A simple player that scores each move on its own, without looking ahead. */
export function sparMove(s: GameState, style: SparStyle, rand: () => number): number {
  return bestBy(s.legal, (t) => scoreMove(s, t, WEIGHTS[style]) + rand() * 2);
}

/** A uniformly random legal move: the weakest possible player. */
export const randomMove = (s: GameState, rand: () => number): number => s.legal[Math.floor(rand() * s.legal.length)];

/**
 * The yardstick: always plays the best-rated move of a balanced evaluation
 * after looking one roll ahead. Any bot change is judged against this.
 */
export function yardstickMove(s: GameState): number {
  return bestBy(s.legal, (token) => {
    const index = s.turn;
    const { state: mine } = act(s, { type: 'move', token });
    const tieBreak = 0.15 * scoreMove(s, token, WEIGHTS.plain);
    if (mine.phase === 'over') return balancedValues(mine)[index] + tieBreak;
    if (mine.turn === index) return balancedValues(mine)[index] + 14 + tieBreak;
    const rival = mine.turn;
    let sum = 0;
    for (let die = 1; die <= 6; die++) {
      const rolled = applyRoll(mine, die).state;
      if (rolled.phase !== 'move') {
        sum += balancedValues(rolled)[index];
        continue;
      }
      const replies = rolled.legal.map((t) => act(rolled, { type: 'move', token: t }).state);
      sum += balancedValues(bestBy(replies, (r) => balancedValues(r)[rival]))[index];
    }
    return sum / 6 + tieBreak;
  });
}
