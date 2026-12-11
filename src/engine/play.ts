// The two games side by side. Whatever runs a game without caring which one it
// is (the table on the server, the session on the phone, the dice check) uses
// these instead of either engine directly.

import { type Action, act, createGame, type GameEvent, type GameState, MODES, type ModeId, type Result, standings } from './game';
import {
  actSnakes,
  createSnakes,
  isTrack,
  type SnakesEvent,
  type SnakesResult,
  type SnakesState,
  snakesStandings,
  TRACK_IDS,
  type TrackId,
} from './snakes';

/** What can be played: one of Ludo's games, or one of the Snakes & Ladders boards. */
export type PlayId = ModeId | TrackId;
export type AnyState = GameState | SnakesState;
export type AnyEvent = GameEvent | SnakesEvent;

export type AnyResult = Result | SnakesResult;

export const PLAY_IDS: readonly PlayId[] = [...(Object.keys(MODES) as ModeId[]), ...TRACK_IDS];
export const isPlay = (id: unknown): id is PlayId => PLAY_IDS.includes(id as PlayId);

/** Snakes & Ladders, as opposed to Ludo. */
export const isSnakes = (s: AnyState): s is SnakesState => isTrack(s.mode);
/** What a move in a game of Ludo led to, as opposed to one in Snakes & Ladders. */
export const ofLudo = (r: AnyResult): r is Result => !isSnakes(r.state);

export interface PlayOptions {
  mode: PlayId;
  seats: number[];
  /** Ludo only: alternate seats are partners. */
  teams?: boolean;
  seed: number;
}

export function createPlay(o: PlayOptions): AnyState {
  return isTrack(o.mode) ? createSnakes({ mode: o.mode, seats: o.seats, seed: o.seed }) : createGame({ ...o, mode: o.mode });
}

/** Apply an action to a game of either kind. An action that is not allowed returns the state unchanged with no events. */
export function play(state: AnyState, action: Action): AnyResult {
  return isSnakes(state) ? actSnakes(state, action) : act(state, action);
}

export const seatOnTurn = (s: AnyState): number => s.players[s.turn].seat;
export const hasLeft = (s: AnyState, seat: number): boolean => s.out.includes(seat);
/** Seats ordered best to worst. */
export const ranking = (s: AnyState): number[] => (isSnakes(s) ? snakesStandings(s) : standings(s));
/** Alternate seats are partners in this game. */
export const inTeams = (s: AnyState): boolean => !isSnakes(s) && s.rules.teams;
