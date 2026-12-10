// Bot players.
//
// Every bot is built from the same parts:
//
//   1. A board evaluation and, from Pro up, a look-ahead through every outcome
//      of the next roll. Its level sets how well it judges: Easy looks only at
//      the board its own move leaves and overlooks danger, Pro thinks through
//      the next roll, and Legend also consults the win-chance model trained by
//      self-play, makes almost no mistakes and does not relax when ahead.
//   2. A character: what it values (captures, safety, speed), how exact it is,
//      and how long it holds a grudge.
//   3. Table sense, the same for every seat whether a person or a bot sits
//      there: bots lean on whoever is winning, play their sharpest when behind,
//      and loosen up when comfortably ahead.
//   4. A game plan. For a few moves at a time a bot commits to hunting, to
//      digging in or to making a run, chosen to suit the position. Its moves
//      are sound either way, but which sound move it prefers changes with the
//      plan, so an opponent has to read what it is up to.
//
// Moves are drawn at random in proportion to how good they are, so a bot is
// never fully predictable, yet it almost never picks a clearly bad move.
//
// Bots only ever see what a human player sees: the board and the die that was
// rolled. They never read the dice seed, and they never change the dice.

import { absIndex, TOKENS } from '../engine/board';
import { act, applyRoll, type GameEvent, type GameState, layoutOf, sameTeam } from '../engine/game';
import type { BotId } from './cast';
import { threat, winChances } from './features';
import { CHARACTER } from './tuned';

export { threat };

export type Level = 'easy' | 'pro' | 'legend';

export const LEVELS: Record<Level, { name: string; blurb: string }> = {
  easy: { name: 'Easy', blurb: 'Plays by instinct and misses things.' },
  pro: { name: 'Pro', blurb: 'Thinks through your next roll. A fair fight.' },
  legend: { name: 'Legend', blurb: 'Has studied thousands of games and forgives nothing.' },
};

export const LEVEL_IDS = Object.keys(LEVELS) as Level[];

// ------------------------------------------------------- board evaluation

/** The numbers a board evaluation is built from. One unit is one square of progress. */
export interface EvalParams {
  /** Worth of a token for simply being on the board. */
  base: number;
  /** Worth of each square of progress. */
  step: number;
  /** Extra worth once a token is in the home column, where it cannot be captured. */
  column: number;
  /** Extra worth of a token that has reached home, on top of the squares it covered. */
  home: number;
  /** Extra worth of standing on a safe square. */
  safe: number;
  /** Cost of capture risk: (riskBase + riskStep x square) x chance of capture. */
  riskBase: number;
  riskStep: number;
  /** How much an opponent's position counts against ours. */
  rival: number;
  /** Weight of tokens beyond the number needed to win (Rush needs 2, Surge 3). */
  spare: number;
}

/** A plan a bot can commit to for a few moves. */
export const SCHEMES = ['hunt', 'guard', 'sprint'] as const;
export type Scheme = (typeof SCHEMES)[number];
/** What a bot is up to: one of the schemes, or 'steady' for playing it straight. */
export type Plan = Scheme | 'steady';

/** A bot's character at one level of play. */
export interface Character {
  eval: EvalParams;
  /** Dice rolls it thinks ahead. At 0 it judges only the board its own move leaves. */
  depth: number;
  /**
   * How much it trusts the trained win-chance model on top of its own
   * evaluation: squares of value for a certain win. At 0 it goes by its own
   * evaluation alone.
   */
  insight: number;
  /** How exact it is: the higher, the more often it plays its best-rated move. */
  focus: number;
  /** The biggest mistake it will ever make, in squares of value given up against its best move. */
  slip: number;
  /** How strongly it turns on whoever is winning. */
  pressure: number;
  /** How much it loosens up when ahead and tightens when behind. */
  nerve: number;
  /** How hard it goes after a player who has just captured one of its tokens. */
  grudge: number;
  /** How readily it takes up each scheme, against 1 for playing it straight. */
  plans: Record<Scheme, number>;
  /** How far a scheme bends its judgement; 0 means not at all. */
  commit: number;
  /** Chance that it lets a new plan show. */
  tell: number;
  /** Chance that what it shows is a different plan from the one it follows. */
  bluff: number;
}

/** The balanced evaluation that every character is a variation of. */
export const BALANCED: EvalParams = {
  base: 12,
  step: 1,
  column: 12,
  home: 15,
  safe: 3,
  riskBase: 10,
  riskStep: 0.8,
  rival: 0.6,
  spare: 1,
};

/** Worth of one player's tokens. */
function standing(s: GameState, index: number, P: EvalParams): number {
  const L = layoutOf(s);
  const p = s.players[index];
  const worth: number[] = [];
  for (let i = 0; i < TOKENS; i++) {
    const pos = p.tokens[i];
    if (pos < 0) worth.push(0);
    else if (pos > L.lastTrack) worth.push(P.base + P.column + P.step * pos + (pos === L.home ? P.home : 0));
    else {
      let v = P.base + P.step * pos - threat(s, p.seat, i) * (P.riskBase + P.riskStep * pos);
      if (L.safe.has(absIndex(L, p.seat, pos))) v += P.safe;
      worth.push(v);
    }
  }
  if (P.spare === 1) return worth[0] + worth[1] + worth[2] + worth[3];
  worth.sort((a, b) => b - a);
  let total = 0;
  for (let k = 0; k < TOKENS; k++) total += worth[k] * (k < s.rules.tokensToWin ? 1 : P.spare);
  return total;
}

/** Scores a position for every player (in state.players order); higher is better for that player. */
export type Valuer = (s: GameState) => number[];

const WON = 5000;

/** What a board evaluation takes into account besides the tokens. */
export interface ValueOptions {
  /** Makes one player (index `me`) weigh each opponent differently: how a bot leans on the leader or settles a grudge. */
  focusOn?: { me: number; weight: number[] };
  /** Worth of a certain win according to `estimate`, added to every player's score in proportion to their chance. */
  insight?: number;
  estimate?: (s: GameState) => number[];
}

/** Board evaluation: my side's tokens minus the opponents', plus what the win-chance model makes of the position. */
export function boardValues(P: EvalParams, { focusOn, insight = 0, estimate = winChances }: ValueOptions = {}): Valuer {
  return (s) => {
    if (s.phase === 'over') return s.players.map((p) => (s.winners.includes(p.seat) ? WON : -WON));
    const each = s.players.map((_, i) => standing(s, i, P));
    const chance = insight ? estimate(s) : null;
    return s.players.map((me, index) => {
      const weight = focusOn && focusOn.me === index ? focusOn.weight : null;
      let mine = 0;
      let theirs = 0;
      s.players.forEach((p, i) => {
        if (sameTeam(s, p.seat, me.seat)) mine += each[i];
        else theirs += each[i] * (weight ? weight[i] : 1);
      });
      return mine - P.rival * theirs + (chance ? insight * chance[index] : 0);
    });
  };
}

export const balancedValues = boardValues(BALANCED);

// ------------------------------------------------------------------ search

/**
 * Expected value of a position for player `index`, searching `depth` dice
 * rolls ahead. Whoever is on turn is assumed to pick the move that is best for
 * themselves.
 */
function lookahead(s: GameState, index: number, depth: number, values: Valuer): number {
  if (depth === 0 || s.phase === 'over') return values(s)[index];
  let sum = 0;
  for (let die = 1; die <= 6; die++) {
    const rolled = applyRoll(s, die).state;
    if (rolled.phase !== 'move') {
      sum += lookahead(rolled, index, depth - 1, values);
      continue;
    }
    const mover = rolled.turn;
    let best: GameState | null = null;
    let bestValue = -Infinity;
    for (const token of rolled.legal) {
      const next = act(rolled, { type: 'move', token }).state;
      const value = values(next)[mover];
      if (value > bestValue) {
        bestValue = value;
        best = next;
      }
    }
    sum += lookahead(best!, index, depth - 1, values);
  }
  return sum / 6;
}

export interface RatedMove {
  token: number;
  value: number;
}

/** Value of each legal move after looking `depth` dice rolls ahead. */
export function rateMoves(s: GameState, depth: number, values: Valuer): RatedMove[] {
  return s.legal.map((token) => ({
    token,
    value: lookahead(act(s, { type: 'move', token }).state, s.turn, depth, values),
  }));
}

/** The best-rated move. */
export function searchMove(s: GameState, depth: number, values: Valuer): number {
  let best = s.legal[0];
  let bestValue = -Infinity;
  for (const move of rateMoves(s, depth, values)) {
    if (move.value > bestValue) {
      bestValue = move.value;
      best = move.token;
    }
  }
  return best;
}

// -------------------------------------------------------------- table sense

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Limit on how far the state of the game can loosen or tighten a bot's play (as a power of e). */
const MAX_SLACK = 2.5;

/**
 * How far each player is ahead of or behind an even game, on a scale that
 * means the same at every table size: +1 is a certain win, 0 is level and -1
 * is no chance at all.
 */
export function leads(s: GameState, chances: number[] = winChances(s)): number[] {
  const even = 1 / (s.rules.teams ? 2 : s.players.length);
  return chances.map((chance) => (chance >= even ? (chance - even) / (1 - even) : (chance - even) / even));
}

/** How much attention the player on turn gives each opponent; averages 1 across opponents. */
function rivalWeights(s: GameState, lead: number[], c: Character, grudges?: ReadonlyMap<number, number>): number[] {
  const mySeat = s.players[s.turn].seat;
  const weight = s.players.map((p, i) => {
    if (sameTeam(s, p.seat, mySeat)) return 0;
    const lean = clamp(1 + c.pressure * lead[i], 0.3, 3);
    return lean * (1 + c.grudge * (grudges?.get(p.seat) ?? 0));
  });
  const rivals = weight.filter((w) => w > 0);
  const mean = rivals.reduce((a, b) => a + b, 0) / rivals.length;
  return weight.map((w) => w / mean);
}

// --------------------------------------------------------------- game plans

/** The evaluation a bot uses while it follows a plan. */
export function planned(P: EvalParams, plan: Plan, commit: number): EvalParams {
  if (plan === 'steady' || commit === 0) return P;
  if (plan === 'hunt') {
    // Opponents' tokens loom larger and its own safety smaller.
    const calm = Math.max(0, 1 - 0.4 * commit);
    return { ...P, rival: P.rival * (1 + 0.8 * commit), riskBase: P.riskBase * calm, riskStep: P.riskStep * calm };
  }
  if (plan === 'guard') {
    // Danger and safe squares count for more, opponents for a little less.
    const wary = 1 + 0.8 * commit;
    return {
      ...P,
      riskBase: P.riskBase * wary,
      riskStep: P.riskStep * wary,
      safe: P.safe * (1 + commit),
      rival: P.rival * Math.max(0, 1 - 0.25 * commit),
    };
  }
  // Sprint: squares covered and tokens home count for more, tokens merely on the board for less.
  return { ...P, step: P.step * (1 + 0.3 * commit), home: P.home * (1 + 0.5 * commit), base: P.base * Math.max(0, 1 - 0.3 * commit) };
}

/** How many squares ahead a token looks for something to chase. */
const REACH = 12;

/** How well each scheme suits the position of the player on turn, from about 0.3 (pointless) to 2 (made for it). */
function fits(s: GameState): Record<Scheme, number> {
  const L = layoutOf(s);
  const me = s.players[s.turn];
  let prey = 0;
  let exposed = 0;
  let runners = 0;
  for (let i = 0; i < TOKENS; i++) {
    const pos = me.tokens[i];
    if (pos < 0 || pos === L.home) continue;
    if (pos > L.lastTrack * 0.6) runners++;
    if (pos > L.lastTrack) continue;
    exposed += threat(s, me.seat, i);
    const abs = absIndex(L, me.seat, pos);
    for (const o of s.players) {
      if (sameTeam(s, o.seat, me.seat)) continue;
      for (const theirs of o.tokens) {
        const at = absIndex(L, o.seat, theirs);
        if (at < 0 || L.safe.has(at)) continue;
        const ahead = (at - abs + L.trackLen) % L.trackLen;
        if (ahead >= 1 && ahead <= REACH) prey++;
      }
    }
  }
  return {
    hunt: clamp(0.3 + 0.5 * prey, 0.3, 2),
    guard: clamp(0.3 + 4 * exposed, 0.3, 2),
    sprint: clamp(0.3 + 0.8 * runners, 0.3, 2),
  };
}

/** Draw a plan for the player on turn: the better a scheme suits the position and the character, the likelier it is. */
export function choosePlan(s: GameState, c: Character, rand: () => number): Plan {
  const fit = fits(s);
  const odds = SCHEMES.map((scheme) => c.plans[scheme] * fit[scheme]);
  let pick = rand() * (1 + odds.reduce((a, b) => a + b, 0));
  for (let k = 0; k < SCHEMES.length; k++) {
    pick -= odds[k];
    if (pick < 0) return SCHEMES[k];
  }
  return 'steady';
}

// ------------------------------------------------------------- move choice

/** What a bot carries from earlier in the game into a move. */
export interface Mind {
  /** How fresh its grudge against each seat is, from 0 to 1. */
  grudges?: ReadonlyMap<number, number>;
  plan?: Plan;
}

/**
 * Draw a move at random, in proportion to exp(focus x value). Moves that give
 * up more than `slip` against the best one are never drawn, so a relaxed bot
 * is imprecise but does not blunder.
 */
function drawMove(moves: RatedMove[], focus: number, slip: number, rand: () => number): number {
  const top = Math.max(...moves.map((m) => m.value));
  const odds = moves.map((m) => (top - m.value > slip ? 0 : Math.exp(focus * (m.value - top))));
  let pick = rand() * odds.reduce((a, b) => a + b, 0);
  for (let k = 0; k < moves.length; k++) {
    pick -= odds[k];
    if (pick <= 0) return moves[k].token;
  }
  return moves[moves.length - 1].token;
}

/** A gap this wide between the two best moves, in squares of value, cuts the doubt to about a third. */
const DOUBT_SCALE = 3;

/**
 * How close the choice is, from 0 (no choice, or one move far ahead) to 1 (two
 * moves level). Tokens on the same square are the same move.
 */
function doubtOver(s: GameState, moves: RatedMove[]): number {
  const squares = s.players[s.turn].tokens;
  const best = new Map<number, number>();
  for (const m of moves) best.set(squares[m.token], Math.max(m.value, best.get(squares[m.token]) ?? -Infinity));
  if (best.size < 2) return 0;
  const [first, second] = [...best.values()].sort((a, b) => b - a);
  return Math.exp(-(first - second) / DOUBT_SCALE);
}

export interface Choice {
  token: number;
  /** How close the decision was, from 0 to 1: what a player would see as the bot hesitating. */
  doubt: number;
}

/** Choose a token for the player on turn, and say how close the choice was. The state must be in the 'move' phase. */
export function decide(
  s: GameState,
  c: Character,
  rand: () => number = Math.random,
  mind: Mind = {},
  estimate: (s: GameState) => number[] = winChances,
): Choice {
  if (s.legal.length <= 1) return { token: s.legal[0], doubt: 0 };
  const lead = leads(s, estimate(s));
  const values = boardValues(planned(c.eval, mind.plan ?? 'steady', c.commit), {
    focusOn: { me: s.turn, weight: rivalWeights(s, lead, c, mind.grudges) },
    insight: c.insight,
    estimate,
  });
  // Comfortably ahead, a bot relaxes and its choices spread out; behind, it bears down.
  const focus = c.focus * Math.exp(clamp(-c.nerve * lead[s.turn], -MAX_SLACK, MAX_SLACK));
  const moves = rateMoves(s, c.depth, values);
  return { token: drawMove(moves, focus, c.slip, rand), doubt: doubtOver(s, moves) };
}

/** Pick a token for the player on turn. The state must be in the 'move' phase. */
export function pickMove(
  s: GameState,
  c: Character,
  rand: () => number = Math.random,
  mind: Mind = {},
  estimate: (s: GameState) => number[] = winChances,
): number {
  return decide(s, c, rand, mind, estimate).token;
}

/** The character of a member of the cast at a level. */
export const characterOf = (id: BotId, level: Level): Character => CHARACTER[id][level];

/** Pick a token with no memory of the game so far. */
export function chooseMove(s: GameState, id: BotId, level: Level, rand: () => number = Math.random): number {
  return pickMove(s, CHARACTER[id][level], rand);
}

// --------------------------------------------------------------------- bot

const GRUDGE_FADE = 0.75;
/** A plan lasts between this many moves and twice as many. */
const PLAN_MOVES = 3;
const REACTIONS = { captured: ['😭', '😮'], capture: ['🔥', '😂'], home: ['👍', '🔥'] };
/** What a bot shows when it lets a plan slip. */
export const TELLS: Record<Scheme, string> = { hunt: '🎯', guard: '🛡️', sprint: '💨' };

/** What a bot remembers of a game, in a form that can be stored and given to another Bot to carry on with. */
export interface BotMemory {
  grudges: [seat: number, heat: number][];
  plan: Plan;
  planMoves: number;
}

/** One bot at the table: its character plus what it remembers of this game. */
export class Bot {
  private grudges = new Map<number, number>();
  private plan: Plan = 'steady';
  private planMoves = 0;
  private shown: string | undefined;

  constructor(
    readonly character: Character,
    readonly seat: number,
    private rand: () => number = Math.random,
    memory?: BotMemory,
  ) {
    if (!memory) return;
    this.grudges = new Map(memory.grudges);
    this.plan = memory.plan;
    this.planMoves = memory.planMoves;
  }

  /** What the bot remembers, for a server that cannot keep the bot itself between moves. */
  memory(): BotMemory {
    // A grudge this faint no longer changes a move.
    const grudges = [...this.grudges]
      .filter(([, heat]) => heat > 0.01)
      .map(([seat, heat]): [number, number] => [seat, Math.round(heat * 1000) / 1000]);
    return { grudges, plan: this.plan, planMoves: this.planMoves };
  }

  /** Choose a token to move, and say how close the choice was. The state must be in the 'move' phase with this bot on turn. */
  choose(s: GameState): Choice {
    if (this.planMoves-- <= 0) this.rethink(s);
    const choice = decide(s, this.character, this.rand, { grudges: this.grudges, plan: this.plan });
    for (const [seat, heat] of this.grudges) this.grudges.set(seat, heat * GRUDGE_FADE);
    return choice;
  }

  /** Pick a token to move. */
  move(s: GameState): number {
    return this.choose(s).token;
  }

  /** Settle on a plan for the next few moves and, now and then, let it show. */
  private rethink(s: GameState): void {
    const c = this.character;
    const next = choosePlan(s, c, this.rand);
    this.planMoves = PLAN_MOVES - 1 + Math.floor(this.rand() * (PLAN_MOVES + 1));
    if (next !== 'steady' && next !== this.plan && this.rand() < c.tell) {
      const others = SCHEMES.filter((scheme) => scheme !== next);
      const show = this.rand() < c.bluff ? others[Math.floor(this.rand() * others.length)] : next;
      this.shown = TELLS[show];
    }
    this.plan = next;
  }

  /** What the bot let slip about its plan on its last move, if anything. Reading it clears it. */
  tell(): string | undefined {
    const shown = this.shown;
    this.shown = undefined;
    return shown;
  }

  /**
   * Show the bot what just happened. Returns a reaction to display, if the bot
   * feels like giving one.
   */
  observe(events: GameEvent[]): string | undefined {
    let mood: keyof typeof REACTIONS | undefined;
    for (const e of events) {
      if (e.type === 'capture' && e.seat === this.seat) {
        this.grudges.set(e.by, 1);
        mood = 'captured';
      } else if (e.type === 'capture' && e.by === this.seat) mood ??= 'capture';
      else if (e.type === 'home' && e.seat === this.seat) mood ??= 'home';
    }
    if (!mood || this.rand() > 0.4) return undefined;
    const options = REACTIONS[mood];
    return options[Math.floor(this.rand() * options.length)];
  }
}
