// Rules engine. Pure and deterministic: (state, action) -> (state, events).
// No DOM, no timers, no Math.random - the dice come from a seed stored in the
// state, so a game can be replayed, verified, or run by a host for remote players.

import { LAYOUT, TOKENS, absIndex, armsFor, type Arms, type Layout } from './board';

export type ModeId = 'classic' | 'rush' | 'surge';
export type PowerKind = 'shield' | 'dash' | 'reroll';

export interface Rules {
  /** Tokens a player must bring home to win. */
  tokensToWin: number;
  /** Tokens that begin on the start square instead of in the yard. */
  startOnBoard: number;
  powerTiles: boolean;
  /**
   * Two or more tokens of one side on the same square form a block that cannot
   * be captured. With this off, one landing captures them all.
   */
  blocks: boolean;
  /** Rolls allowed in one turn while the player has no token on the board. */
  yardRolls: number;
  /** Alternate seats are partners: 2v2 at four players, 3v3 at six. */
  teams: boolean;
}

type ModeRules = Omit<Rules, 'teams'>;

export const MODES: Record<ModeId, { name: string; rules: ModeRules; six: Partial<ModeRules> }> = {
  classic: {
    name: 'Full game',
    rules: { tokensToWin: 4, startOnBoard: 0, powerTiles: false, blocks: true, yardRolls: 3 },
    six: { tokensToWin: 2, startOnBoard: 1 },
  },
  rush: {
    name: 'Quick game',
    rules: { tokensToWin: 2, startOnBoard: 1, powerTiles: false, blocks: true, yardRolls: 3 },
    six: { tokensToWin: 1 },
  },
  surge: {
    name: 'Power game',
    rules: { tokensToWin: 3, startOnBoard: 1, powerTiles: true, blocks: true, yardRolls: 3 },
    six: { tokensToWin: 2 },
  },
};

/**
 * The rules of a mode for a given table. The six-arm board has a longer track
 * and more opponents, so it asks for fewer tokens home to keep games a
 * sensible length.
 */
export function rulesFor(mode: ModeId, players: number, teams = false, house?: Partial<ModeRules>): Rules {
  const big = armsFor(players) === 6 ? MODES[mode].six : {};
  return { ...MODES[mode].rules, ...big, ...house, teams: teams && canTeam(players) };
}

/** One line that tells a player what a set of rules asks of them. */
export function describeRules(r: Rules): string {
  // Short sentences, plain words and digits: they have to be easy to read and to translate.
  return [
    r.startOnBoard ? 'One token starts on the board.' : 'Roll a 6 to bring a token out.',
    r.tokensToWin === 1 ? 'Bring 1 token home to win.' : `Bring ${r.tokensToWin} tokens home to win.`,
    r.powerTiles ? 'Lucky squares give powers.' : '',
  ].filter(Boolean).join(' ');
}

export const DASH_STEPS = 3;
export const MAX_PLAYERS = 6;
const SPAWN_EVERY = 2;

export interface PlayerState {
  seat: number;
  /** Seat-relative position of each of the four tokens (see board.ts). */
  tokens: number[];
  /** Round number at which each token's shield expires (0 = none). */
  shields: number[];
}

export interface PowerTile {
  abs: number;
  kind: PowerKind;
}

export interface GameState {
  mode: ModeId;
  /** Arms of the board in play: four for up to four players, six beyond that. */
  arms: Arms;
  rules: Rules;
  players: PlayerState[];
  /** Index into players of whoever acts next. */
  turn: number;
  phase: 'roll' | 'move' | 'over';
  die: number;
  /** Consecutive sixes rolled in the current turn. */
  sixes: number;
  /** Rolls already spent this turn trying to leave the yard. */
  tries: number;
  /** Token indices the current player may move (phase 'move' only). */
  legal: number[];
  rng: number;
  /** Counts turn changes. */
  round: number;
  tiles: PowerTile[];
  winners: number[];
  /** Seats whose players have left the game. They take no more turns and their tokens are off the board. */
  out: number[];
}

/**
 * 'leave' takes a player out of the game for good. It is not something a
 * player on turn does: whoever runs the game applies it when a player is gone.
 */
export type Action = { type: 'roll' } | { type: 'move'; token: number } | { type: 'leave'; seat: number };

export type GameEvent =
  | { type: 'roll'; seat: number; value: number }
  | { type: 'move'; seat: number; token: number; from: number; to: number; dash?: boolean }
  | { type: 'capture'; seat: number; token: number; from: number; by: number }
  | { type: 'home'; seat: number; token: number }
  | { type: 'power'; seat: number; token: number; kind: PowerKind; abs: number }
  | { type: 'spawn'; abs: number; kind: PowerKind }
  | { type: 'pass'; seat: number; reason: 'noMove' | 'threeSixes' | 'retry' }
  | { type: 'turn'; seat: number; extra: boolean }
  | { type: 'leave'; seat: number }
  | { type: 'win'; seats: number[] };

export interface Result {
  state: GameState;
  events: GameEvent[];
}

/** Seats used for a given player count; two players sit opposite each other. */
export function seatsFor(count: number): number[] {
  if (count === 2) return [0, 2];
  return Array.from({ length: Math.min(Math.max(count, 2), MAX_PLAYERS) }, (_, i) => i);
}

/** Team play needs an even table of four or six. */
export function canTeam(players: number): boolean {
  return players === 4 || players === 6;
}

export interface GameOptions {
  mode: ModeId;
  seats: number[];
  teams?: boolean;
  seed: number;
  /** House rules that replace the mode's defaults. */
  rules?: Partial<Omit<Rules, 'teams'>>;
}

export function createGame(opts: GameOptions): GameState {
  const rules = rulesFor(opts.mode, opts.seats.length, !!opts.teams, opts.rules);
  return {
    mode: opts.mode,
    arms: armsFor(opts.seats.length),
    rules,
    players: opts.seats.map((seat) => ({
      seat,
      tokens: Array.from({ length: TOKENS }, (_, i) => (i < rules.startOnBoard ? 0 : -1)),
      shields: new Array<number>(TOKENS).fill(0),
    })),
    turn: 0,
    phase: 'roll',
    die: 0,
    sixes: 0,
    tries: 0,
    legal: [],
    rng: opts.seed >>> 0,
    round: 0,
    tiles: [],
    winners: [],
    out: [],
  };
}

export const layoutOf = (s: GameState): Layout => LAYOUT[s.arms];
export const currentPlayer = (s: GameState): PlayerState => s.players[s.turn];
export const playerAt = (s: GameState, seat: number): PlayerState => s.players.find((p) => p.seat === seat)!;
export const sameTeam = (s: GameState, a: number, b: number): boolean =>
  a === b || (s.rules.teams && a % 2 === b % 2);
export const homeCount = (s: GameState, p: PlayerState): number => {
  const home = LAYOUT[s.arms].home;
  let n = 0;
  for (const t of p.tokens) if (t === home) n++;
  return n;
};
export const isDone = (s: GameState, p: PlayerState): boolean => homeCount(s, p) >= s.rules.tokensToWin;
export const isOut = (s: GameState, seat: number): boolean => s.out.includes(seat);
export const isShielded = (s: GameState, p: PlayerState, token: number): boolean => p.shields[token] > s.round;
export const progress = (p: PlayerState): number => p.tokens.reduce((sum, t) => sum + t + 1, 0);

/** Tokens of `seat`'s side standing on a track square. */
export function sideCount(s: GameState, seat: number, abs: number): number {
  const L = LAYOUT[s.arms];
  let n = 0;
  for (const p of s.players) {
    if (!sameTeam(s, p.seat, seat)) continue;
    for (const pos of p.tokens) if (absIndex(L, p.seat, pos) === abs) n++;
  }
  return n;
}

/** True if the token stands in a block: a square its side holds with two or more tokens. */
export function isBlocked(s: GameState, p: PlayerState, token: number): boolean {
  if (!s.rules.blocks) return false;
  const abs = absIndex(LAYOUT[s.arms], p.seat, p.tokens[token]);
  return abs >= 0 && sideCount(s, p.seat, abs) >= 2;
}

/** Seats ordered best to worst: winners first, then by tokens home, then by distance covered. */
export function standings(s: GameState): number[] {
  const score = (p: PlayerState) =>
    (s.winners.includes(p.seat) ? 1e6 : 0) - (isOut(s, p.seat) ? 1e6 : 0) + homeCount(s, p) * 1000 + progress(p);
  return [...s.players].sort((a, b) => score(b) - score(a)).map((p) => p.seat);
}

function clone(s: GameState): GameState {
  return {
    ...s,
    players: s.players.map((p) => ({ seat: p.seat, tokens: p.tokens.slice(), shields: p.shields.slice() })),
    legal: s.legal.slice(),
    tiles: s.tiles.map((t) => ({ ...t })),
    winners: s.winners.slice(),
    out: s.out.slice(),
  };
}

/** The dice generator (mulberry32) moves its state on by this much for every number it draws. */
const RNG_STEP = 0x6d2b79f5;
/** The number that undoes a multiplication by RNG_STEP, modulo 2^32 (found by Newton's iteration). */
const RNG_STEP_INVERSE = (() => {
  let inverse = RNG_STEP;
  for (let i = 0; i < 5; i++) inverse = Math.imul(inverse, 2 - Math.imul(RNG_STEP, inverse));
  return inverse;
})();

/** How many numbers a game that started from `seed` has drawn by the time its generator stands at `rng`. */
export const drawsSince = (seed: number, rng: number): number => Math.imul(rng - seed, RNG_STEP_INVERSE) >>> 0;

/**
 * The same position with the dice generator set to where a game started from
 * `seed` stands after `drawn` draws. A game that moves to another phone goes on
 * from a seed of that phone's choosing; a phone that joins part of the way
 * through uses this to replay what it saw once the seed is revealed.
 */
export const reseed = (state: GameState, seed: number, drawn = 0): GameState =>
  ({ ...state, rng: ((seed >>> 0) + Math.imul(drawn, RNG_STEP)) >>> 0 });

function nextRand(s: GameState): number {
  s.rng = (s.rng + RNG_STEP) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function computeLegal(s: GameState): number[] {
  const home = LAYOUT[s.arms].home;
  const out: number[] = [];
  currentPlayer(s).tokens.forEach((pos, i) => {
    if (pos === home) return;
    if (pos < 0 ? s.die === 6 : pos + s.die <= home) out.push(i);
  });
  return out;
}

/** True while every token of the player is either in the yard or already home. */
function offBoard(s: GameState, p: PlayerState): boolean {
  const home = LAYOUT[s.arms].home;
  return p.tokens.every((pos) => pos < 0 || pos === home);
}

function advance(s: GameState, ev: GameEvent[]): void {
  s.sixes = 0;
  s.tries = 0;
  s.legal = [];
  s.phase = 'roll';
  const n = s.players.length;
  for (let i = 0; i < n; i++) {
    s.turn = (s.turn + 1) % n;
    if (!isDone(s, s.players[s.turn]) && !isOut(s, s.players[s.turn].seat)) break;
  }
  s.round++;
  if (s.rules.powerTiles && s.tiles.length < s.arms - 1 && s.round % SPAWN_EVERY === 0) spawnTile(s, ev);
  ev.push({ type: 'turn', seat: currentPlayer(s).seat, extra: false });
}

function spawnTile(s: GameState, ev: GameEvent[]): void {
  const L = LAYOUT[s.arms];
  const taken = new Set<number>(s.tiles.map((t) => t.abs));
  for (const p of s.players) for (const pos of p.tokens) taken.add(absIndex(L, p.seat, pos));
  const free: number[] = [];
  for (let a = 0; a < L.trackLen; a++) if (!L.safe.has(a) && !taken.has(a)) free.push(a);
  if (!free.length) return;
  const abs = free[Math.floor(nextRand(s) * free.length)];
  const r = nextRand(s);
  const kind: PowerKind = r < 0.36 ? 'shield' : r < 0.72 ? 'dash' : 'reroll';
  s.tiles.push({ abs, kind });
  ev.push({ type: 'spawn', abs, kind });
}

/** Resolve whatever the token landed on. Returns true if it earns a bonus roll. */
function land(s: GameState, ev: GameEvent[], p: PlayerState, token: number): boolean {
  const L = LAYOUT[s.arms];
  const pos = p.tokens[token];
  if (pos === L.home) {
    p.shields[token] = 0;
    ev.push({ type: 'home', seat: p.seat, token });
    return true;
  }
  if (pos > L.lastTrack) return false;

  const abs = absIndex(L, p.seat, pos);
  let bonus = false;

  if (!L.safe.has(abs)) {
    // Decide who is protected before anything is removed, so partners sharing a
    // square protect each other whichever of them is looked at first.
    const open = s.players.filter(
      (o) => !sameTeam(s, o.seat, p.seat) && !(s.rules.blocks && sideCount(s, o.seat, abs) >= 2),
    );
    for (const o of open) {
      o.tokens.forEach((op, i) => {
        if (absIndex(L, o.seat, op) !== abs || isShielded(s, o, i)) return;
        o.tokens[i] = -1;
        ev.push({ type: 'capture', seat: o.seat, token: i, from: op, by: p.seat });
        bonus = true;
      });
    }
  }

  const ti = s.tiles.findIndex((t) => t.abs === abs);
  if (ti >= 0) {
    const [tile] = s.tiles.splice(ti, 1);
    ev.push({ type: 'power', seat: p.seat, token, kind: tile.kind, abs });
    if (tile.kind === 'shield') {
      p.shields[token] = s.round + 2 * s.players.length;
    } else if (tile.kind === 'reroll') {
      bonus = true;
    } else {
      p.tokens[token] = pos + DASH_STEPS;
      ev.push({ type: 'move', seat: p.seat, token, from: pos, to: pos + DASH_STEPS, dash: true });
      bonus = land(s, ev, p, token) || bonus;
    }
  }
  return bonus;
}

/** The side of `seat` wins once every one of its players still in the game has finished. */
function checkWin(s: GameState, ev: GameEvent[], seat = currentPlayer(s).seat): boolean {
  const side = s.players.filter((p) => sameTeam(s, p.seat, seat) && !isOut(s, p.seat));
  if (!side.length || !side.every((p) => isDone(s, p))) return false;
  s.winners = side.map((p) => p.seat);
  s.phase = 'over';
  s.legal = [];
  ev.push({ type: 'win', seats: s.winners });
  return true;
}

function doRoll(s: GameState, ev: GameEvent[], value: number): void {
  const seat = currentPlayer(s).seat;
  s.die = value;
  ev.push({ type: 'roll', seat, value });
  if (value === 6 && ++s.sixes >= 3) {
    ev.push({ type: 'pass', seat, reason: 'threeSixes' });
    advance(s, ev);
    return;
  }
  s.legal = computeLegal(s);
  if (s.legal.length) {
    s.phase = 'move';
    return;
  }
  if (value !== 6 && offBoard(s, currentPlayer(s)) && ++s.tries < s.rules.yardRolls) {
    // Nothing on the board yet: another try at the six that gets a token out.
    ev.push({ type: 'pass', seat, reason: 'retry' });
    ev.push({ type: 'turn', seat, extra: true });
    return;
  }
  ev.push({ type: 'pass', seat, reason: 'noMove' });
  if (value === 6) ev.push({ type: 'turn', seat, extra: true });
  else advance(s, ev);
}

function doMove(s: GameState, ev: GameEvent[], token: number): void {
  const p = currentPlayer(s);
  const from = p.tokens[token];
  const to = from < 0 ? 0 : from + s.die;
  p.tokens[token] = to;
  ev.push({ type: 'move', seat: p.seat, token, from, to });
  const bonus = land(s, ev, p, token);
  s.legal = [];
  s.tries = 0;
  if (checkWin(s, ev)) return;
  if (bonus || s.die === 6) {
    if (s.die !== 6) s.sixes = 0;
    s.phase = 'roll';
    ev.push({ type: 'turn', seat: p.seat, extra: true });
  } else {
    advance(s, ev);
  }
}

function doLeave(s: GameState, ev: GameEvent[], seat: number): void {
  const p = playerAt(s, seat);
  const home = LAYOUT[s.arms].home;
  const onTurn = currentPlayer(s).seat === seat;
  // Tokens already home stay there; the rest come off the board, so they neither block nor can be captured.
  p.tokens = p.tokens.map((pos) => (pos === home ? pos : -1));
  p.shields.fill(0);
  s.out.push(seat);
  ev.push({ type: 'leave', seat });

  const left = s.players.filter((q) => !isOut(s, q.seat));
  if (left.every((q) => sameTeam(s, q.seat, left[0].seat))) {
    // Nobody is left to play against: the last side standing wins.
    s.winners = left.map((q) => q.seat);
    s.phase = 'over';
    s.legal = [];
    ev.push({ type: 'win', seats: s.winners });
    return;
  }
  // A partner who had already finished was only waiting for the one who left.
  if (checkWin(s, ev, seat)) return;
  if (onTurn) advance(s, ev);
}

/** Apply an action. An illegal action returns the state unchanged with no events. */
export function act(state: GameState, action: Action): Result {
  if (action.type === 'leave') {
    if (state.phase === 'over' || isOut(state, action.seat) || !state.players.some((p) => p.seat === action.seat)) {
      return { state, events: [] };
    }
    const s = clone(state);
    const ev: GameEvent[] = [];
    doLeave(s, ev, action.seat);
    return { state: s, events: ev };
  }
  if (action.type === 'roll') {
    if (state.phase !== 'roll') return { state, events: [] };
    const s = clone(state);
    const ev: GameEvent[] = [];
    doRoll(s, ev, 1 + Math.floor(nextRand(s) * 6));
    return { state: s, events: ev };
  }
  if (state.phase !== 'move' || !state.legal.includes(action.token)) return { state, events: [] };
  const s = clone(state);
  const ev: GameEvent[] = [];
  doMove(s, ev, action.token);
  return { state: s, events: ev };
}

/** Roll with a chosen value. For tests and bot look-ahead only - never reachable from player input. */
export function applyRoll(state: GameState, value: number): Result {
  if (state.phase !== 'roll') return { state, events: [] };
  const s = clone(state);
  const ev: GameEvent[] = [];
  doRoll(s, ev, value);
  return { state: s, events: ev };
}
