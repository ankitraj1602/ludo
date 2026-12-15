// Snakes & Ladders. Pure and deterministic like the Ludo engine beside it:
// (state, action) -> (state, events), with the dice drawn from a seed kept in
// the state, so the same game can be replayed and its dice checked.
//
// The rules are the plain ones, and they are the same on every board:
//   - Everyone starts off the board, on 0. A roll moves the pawn that many squares.
//   - Landing on the foot of a ladder takes the pawn up it; landing on the head of
//     a snake takes it down. Passing over either does nothing.
//   - One roll each, whatever it shows. A six earns nothing extra.
//   - The first pawn to reach the last square, or to roll past it, wins.
//   - Pawns share squares freely. Nobody is ever sent back by another player.

import type { GameEvent } from './game';
import { rollDie } from './rng';

export type TrackId = 'climb' | 'sprint';

export interface Track {
  cols: number;
  rows: number;
  /** Foot and top of every ladder. */
  ladders: readonly (readonly [from: number, to: number])[];
  /** Head and tail of every snake. */
  snakes: readonly (readonly [from: number, to: number])[];
}

/**
 * The boards. No ladder or snake ends where another begins, so a pawn never
 * travels twice on one roll and nobody has to wonder whether it should.
 */
export const TRACKS: Record<TrackId, Track> = {
  climb: {
    cols: 10,
    rows: 10,
    ladders: [
      [3, 17],
      [8, 29],
      [20, 38],
      [32, 48],
      [50, 69],
      [64, 82],
      [72, 89],
    ],
    snakes: [
      [26, 12],
      [43, 24],
      [59, 41],
      [76, 53],
      [88, 66],
      [97, 78],
    ],
  },
  sprint: {
    cols: 6,
    rows: 6,
    // On a board this small every ladder and snake runs straight up or down one row, so that none crosses another.
    ladders: [
      [3, 10],
      [9, 16],
      [13, 24],
      [20, 29],
    ],
    snakes: [
      [17, 8],
      [27, 22],
      [35, 26],
    ],
  },
};

export const TRACK_IDS = Object.keys(TRACKS) as TrackId[];

export const isTrack = (id: unknown): id is TrackId => typeof id === 'string' && Object.hasOwn(TRACKS, id);
/** The number of the last square, which is the one to reach. */
export const lastSquare = (track: Track): number => track.cols * track.rows;

/** Where a pawn that lands on a square ends up, for the squares that send it somewhere. */
const JUMPS = new Map<Track, Map<number, { to: number; kind: 'snake' | 'ladder' }>>();
function jumpsOf(track: Track): Map<number, { to: number; kind: 'snake' | 'ladder' }> {
  let jumps = JUMPS.get(track);
  if (!jumps) {
    jumps = new Map();
    for (const [from, to] of track.ladders) jumps.set(from, { to, kind: 'ladder' });
    for (const [from, to] of track.snakes) jumps.set(from, { to, kind: 'snake' });
    JUMPS.set(track, jumps);
  }
  return jumps;
}

export interface Climber {
  seat: number;
  /** The square the pawn stands on; 0 before its first roll. */
  at: number;
}

export interface SnakesState {
  /** Which board is played. This is also what tells a game of Snakes & Ladders from a game of Ludo. */
  mode: TrackId;
  players: Climber[];
  /** Index into players of whoever rolls next. */
  turn: number;
  phase: 'roll' | 'over';
  die: number;
  rng: number;
  winners: number[];
  /** Seats whose players have left the game. They take no more turns and their pawns are off the board. */
  out: number[];
}

/** 'leave' is not something a player on turn does: whoever runs the game applies it when a player is gone. */
export type SnakesAction = { type: 'roll' } | { type: 'leave'; seat: number };

export type SnakesEvent =
  | Extract<GameEvent, { type: 'roll' | 'turn' | 'leave' | 'win' }>
  /** The pawn walks the roll, square by square. `to` is the last square if the roll went past it. */
  | { type: 'walk'; seat: number; from: number; to: number }
  /** The square it landed on sends it up a ladder or down a snake. */
  | { type: 'jump'; seat: number; from: number; to: number; kind: 'snake' | 'ladder' };

export interface SnakesResult {
  state: SnakesState;
  events: SnakesEvent[];
}

export function createSnakes(opts: { mode: TrackId; seats: number[]; seed: number }): SnakesState {
  return {
    mode: opts.mode,
    players: opts.seats.map((seat) => ({ seat, at: 0 })),
    turn: 0,
    phase: 'roll',
    die: 0,
    rng: opts.seed >>> 0,
    winners: [],
    out: [],
  };
}

const clone = (s: SnakesState): SnakesState => ({
  ...s,
  players: s.players.map((p) => ({ ...p })),
  winners: s.winners.slice(),
  out: s.out.slice(),
});

function win(s: SnakesState, ev: SnakesEvent[], seat: number): void {
  s.winners = [seat];
  s.phase = 'over';
  ev.push({ type: 'win', seats: s.winners });
}

function advance(s: SnakesState, ev: SnakesEvent[]): void {
  const n = s.players.length;
  for (let i = 0; i < n; i++) {
    s.turn = (s.turn + 1) % n;
    if (!s.out.includes(s.players[s.turn].seat)) break;
  }
  ev.push({ type: 'turn', seat: s.players[s.turn].seat, extra: false });
}

function doRoll(s: SnakesState, ev: SnakesEvent[], value: number): void {
  const track = TRACKS[s.mode];
  const last = lastSquare(track);
  const p = s.players[s.turn];
  s.die = value;
  ev.push({ type: 'roll', seat: p.seat, value });
  const from = p.at;
  p.at = Math.min(last, from + value);
  ev.push({ type: 'walk', seat: p.seat, from, to: p.at });
  if (p.at === last) return win(s, ev, p.seat);
  const jump = jumpsOf(track).get(p.at);
  if (jump) {
    ev.push({ type: 'jump', seat: p.seat, from: p.at, to: jump.to, kind: jump.kind });
    p.at = jump.to;
  }
  advance(s, ev);
}

function doLeave(s: SnakesState, ev: SnakesEvent[], seat: number): void {
  const onTurn = s.players[s.turn].seat === seat;
  s.out.push(seat);
  ev.push({ type: 'leave', seat });
  const left = s.players.filter((p) => !s.out.includes(p.seat));
  // Nobody is left to play against: the last one standing wins.
  if (left.length === 1) return win(s, ev, left[0].seat);
  if (onTurn) advance(s, ev);
}

/** Apply an action. An action that is not allowed returns the state unchanged with no events. */
export function actSnakes(state: SnakesState, action: { type: string; seat?: number }): SnakesResult {
  const none: SnakesResult = { state, events: [] };
  if (state.phase === 'over') return none;
  if (action.type === 'leave') {
    const seat = action.seat;
    if (seat === undefined || state.out.includes(seat) || !state.players.some((p) => p.seat === seat)) return none;
    const s = clone(state);
    const ev: SnakesEvent[] = [];
    doLeave(s, ev, seat);
    return { state: s, events: ev };
  }
  if (action.type !== 'roll') return none;
  const s = clone(state);
  const ev: SnakesEvent[] = [];
  doRoll(s, ev, rollDie(s));
  return { state: s, events: ev };
}

/** Roll with a chosen value. For tests and simulation only: never reachable from what a player does. */
export function rollWith(state: SnakesState, value: number): SnakesResult {
  if (state.phase !== 'roll') return { state, events: [] };
  const s = clone(state);
  const ev: SnakesEvent[] = [];
  doRoll(s, ev, value);
  return { state: s, events: ev };
}

/** Seats ordered best to worst: the winner first, then by how far up the board, with those who left last. */
export function snakesStandings(s: SnakesState): number[] {
  const score = (p: Climber) => (s.winners.includes(p.seat) ? 1e6 : 0) - (s.out.includes(p.seat) ? 1e6 : 0) + p.at;
  return [...s.players].sort((a, b) => score(b) - score(a)).map((p) => p.seat);
}
