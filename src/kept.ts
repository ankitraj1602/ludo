// What this phone remembers of the games played on it: the game that is under
// way, so that it can be gone on with, and the kind of game played last, so
// that it can be played again in one tap.
//
// A game against the computer, or between people sharing the phone, is run by
// the phone alone. If the app closes in the middle of one (a call comes, the
// battery runs out, the player puts the phone away), nothing else knows the
// game. So the phone writes it down after every move: who is at the table, the
// seed of the dice, and every action so far.
//
// To go on, the game is played again from its seed, action by action. That
// gives the same board and the same dice to come, and the rolls for the dice
// report. It is also the check on what was written: an action the rules
// refuse, or a board that does not match the mark kept with it, means the
// copy is damaged, or was written by a version of the app with other rules.
// Such a copy is thrown away. A game that cannot be continued exactly is not
// continued.

import { type BotMemory, LEVEL_IDS, type Level, SCHEMES } from './ai/bots';
import { BOT_IDS, type BotId } from './ai/cast';
import { TOKENS } from './engine/board';
import { type Action, canTeam, MAX_PLAYERS, seatsFor } from './engine/game';
import { type AnyState, createPlay, isPlay, type PlayId, play } from './engine/play';
import { isTrack } from './engine/snakes';
import { FORMATS, type FormatId } from './matchmaking/protocol';
import type { SeatInfo } from './session';
import { load, save, store } from './storage';
import { cleanName, type Family, familyOf } from './table/protocol';

/** A game on this phone, as it has to be written down to be gone on with. */
export interface KeptGame {
  mode: PlayId;
  teams: boolean;
  /** What the dice are rolled from. */
  seed: number;
  /** The table as the game began: what a rematch starts from. */
  lineup: SeatInfo[];
  /** The table as it is now: somebody who had to go may have a computer player in their seat. */
  seats: SeatInfo[];
  viewSeat: number;
  /** Every action so far, in order. */
  log: Action[];
  /** What each computer player remembers of the game, by seat. */
  memories: Record<number, BotMemory>;
  /** A game with strangers that nobody came to, played against computer players instead: what was looked for. */
  format?: FormatId;
}

/** A kept game, played again up to where it was left. */
export interface Restored extends KeptGame {
  /** How many people were playing on this phone when the game began. */
  people: number;
  state: AnyState;
  /** The dice each seat has rolled so far. */
  rolls: Record<number, number[]>;
}

/** How a game on this phone is played, as the home screen names it. */
export type Way = 'computer' | 'phone' | 'online';

/** The kind of game played last: a table on this phone, or a format with strangers. */
export type LastGame =
  | { way: 'computer' | 'phone'; mode: PlayId; teams: boolean; lineup: SeatInfo[] }
  | { way: 'online'; format: FormatId };

const GAME = 'game';
const LAST = 'last';
/** Changes when what is written changes shape. A copy written in another shape is not read. */
const VERSION = 1;
/** No game is this long: 2,000 actions is several full games of six. More than that is not a game we wrote. */
const MOST_ACTIONS = 4000;

// ------------------------------------------------------------- the actions
//
// One character for an action, two for a player leaving: a full game is a
// kilobyte or two, written again after every move.

const ROLL = 'r';
const LEAVE = 'L';

export function packLog(log: readonly Action[]): string {
  return log.map((a) => (a.type === 'roll' ? ROLL : a.type === 'move' ? String(a.token) : LEAVE + a.seat)).join('');
}

/** The actions `packLog` wrote, or null if the text is anything else. */
export function unpackLog(text: unknown): Action[] | null {
  if (typeof text !== 'string' || text.length > MOST_ACTIONS * 2) return null;
  const log: Action[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === ROLL) log.push({ type: 'roll' });
    else if (c === LEAVE) {
      const seat = digit(text[++i]);
      if (seat < 0 || seat >= MAX_PLAYERS) return null;
      log.push({ type: 'leave', seat });
    } else {
      const token = digit(c);
      if (token < 0 || token >= TOKENS) return null;
      log.push({ type: 'move', token });
    }
  }
  return log.length > MOST_ACTIONS ? null : log;
}

const digit = (c: string | undefined): number => (c !== undefined && c >= '0' && c <= '9' ? c.charCodeAt(0) - 48 : -1);

/**
 * A mark of a position: the same position always has the same mark, and a
 * different one all but never does. It is not a secret and guards against
 * nothing but accident, so a quick sum (FNV-1a) will do.
 */
export function markOf(state: AnyState): number {
  const text = JSON.stringify(state);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

// --------------------------------------------------------------- the table

type Raw = Record<string, unknown>;
const isRaw = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);

/** A seat, as little of it as says who sits there. */
const packSeat = (s: SeatInfo) =>
  s.kind === 'bot' ? { seat: s.seat, name: s.name, bot: s.bot, level: s.level } : { seat: s.seat, name: s.name };

/** The seats `packSeat` wrote, for a table of the right size and in the right order; or null. */
function cleanSeats(raw: unknown): SeatInfo[] | null {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > MAX_PLAYERS) return null;
  const places = seatsFor(raw.length);
  const seats: SeatInfo[] = [];
  for (const [i, item] of raw.entries()) {
    if (!isRaw(item) || item.seat !== places[i]) return null;
    const name = cleanName(item.name);
    if (item.bot === undefined) seats.push({ seat: places[i], name, kind: 'human', owner: 'local' });
    else if (BOT_IDS.includes(item.bot as BotId) && LEVEL_IDS.includes(item.level as Level))
      seats.push({ seat: places[i], name, kind: 'bot', bot: item.bot as BotId, level: item.level as Level, owner: 'bot' });
    else return null;
  }
  return seats;
}

/** How many of the seats are people's. */
export const peopleAt = (seats: readonly SeatInfo[]): number => seats.filter((s) => s.kind === 'human').length;

/** A table that a game can be started at: its seats, and rules that go with their number. */
function cleanTable(raw: Raw): { mode: PlayId; teams: boolean; lineup: SeatInfo[] } | null {
  const lineup = cleanSeats(raw.lineup);
  if (!lineup || !isPlay(raw.mode) || typeof raw.teams !== 'boolean') return null;
  if (raw.teams && (isTrack(raw.mode) || !canTeam(lineup.length))) return null;
  // Somebody has to be playing, or the game would be nobody's.
  return peopleAt(lineup) > 0 ? { mode: raw.mode, teams: raw.teams, lineup } : null;
}

function cleanMemories(raw: unknown, seats: readonly SeatInfo[]): Record<number, BotMemory> {
  const memories: Record<number, BotMemory> = {};
  if (!isRaw(raw)) return memories;
  for (const info of seats) {
    const item = raw[info.seat];
    if (info.kind !== 'bot' || !isRaw(item)) continue;
    const plan =
      item.plan === 'steady' || SCHEMES.includes(item.plan as (typeof SCHEMES)[number]) ? (item.plan as BotMemory['plan']) : null;
    const moves = item.planMoves;
    if (!plan || !Number.isInteger(moves) || !Array.isArray(item.grudges)) continue;
    const grudges = item.grudges.filter(
      (g): g is [number, number] =>
        Array.isArray(g) && seats.some((s) => s.seat === g[0]) && typeof g[1] === 'number' && g[1] > 0 && g[1] <= 1,
    );
    memories[info.seat] = {
      grudges: grudges.map(([seat, heat]) => [seat, heat]),
      plan,
      planMoves: Math.max(-1, Math.min(moves as number, 16)),
    };
  }
  return memories;
}

const isFormat = (x: unknown): x is FormatId => typeof x === 'string' && Object.hasOwn(FORMATS, x);

// ---------------------------------------------------------- the game kept

/** Write the game down as it stands. Called after every action, so it has to be cheap: a few kilobytes at most. */
export function keep(game: KeptGame, state: AnyState): void {
  save(GAME, {
    v: VERSION,
    mode: game.mode,
    teams: game.teams,
    seed: game.seed,
    lineup: game.lineup.map(packSeat),
    seats: game.seats.map(packSeat),
    view: game.viewSeat,
    log: packLog(game.log),
    memories: game.memories,
    format: game.format,
    mark: markOf(state),
  });
}

/** The game is over, or given up for another: there is nothing to go on with. */
export const forget = (): void => store.remove(GAME);

/**
 * The game that was under way on this phone, played again to where it was
 * left; or null if there is none. A copy that cannot be read, that the rules
 * do not accept, or that does not come out as it was written, is removed.
 */
export function kept(): Restored | null {
  const raw = load(GAME);
  if (raw === null) return null;
  const game = restore(raw);
  if (!game) forget();
  return game;
}

function restore(raw: unknown): Restored | null {
  if (!isRaw(raw) || raw.v !== VERSION) return null;
  const table = cleanTable(raw);
  const seats = cleanSeats(raw.seats);
  const log = unpackLog(raw.log);
  const { seed, view } = raw;
  if (!table || !seats || !log || seats.length !== table.lineup.length) return null;
  if (!Number.isInteger(seed) || (seed as number) < 0 || (seed as number) > 0xffffffff) return null;
  if (!seats.some((s) => s.seat === view)) return null;
  // A seat can pass from a person to a computer player, when somebody has to go. Never the other way.
  if (seats.some((s, i) => s.kind === 'human' && table.lineup[i].kind !== 'human')) return null;

  let state: AnyState;
  const rolls: Record<number, number[]> = {};
  try {
    state = createPlay({ mode: table.mode, seats: seats.map((s) => s.seat), teams: table.teams, seed: seed as number });
    for (const action of log) {
      const result = play(state, action);
      // An action that changes nothing was never played: the rules would not have let it into the log.
      if (!result.events.length) return null;
      for (const e of result.events) if (e.type === 'roll') rolls[e.seat] = [...(rolls[e.seat] ?? []), e.value];
      state = result.state;
    }
  } catch {
    return null;
  }
  // A finished game has nothing left to continue. A board that is not the one that was left is not this game.
  if (state.phase === 'over' || markOf(state) !== raw.mark) return null;
  // Nobody here to play it: every person at the table has gone.
  if (!seats.some((s) => s.kind === 'human' && !state.out.includes(s.seat))) return null;

  return {
    ...table,
    seed: seed as number,
    seats,
    viewSeat: view as number,
    people: peopleAt(table.lineup),
    log,
    memories: cleanMemories(raw.memories, seats),
    format: isFormat(raw.format) ? raw.format : undefined,
    state,
    rolls,
  };
}

// --------------------------------------------------------- the last game

/** Remember the kind of game that has just been started. */
export function noteLast(last: LastGame): void {
  save(
    LAST,
    last.way === 'online' ? { v: VERSION, way: last.way, format: last.format } : { v: VERSION, ...last, lineup: last.lineup.map(packSeat) },
  );
}

/** The kind of game played last on this phone, if any has been. */
export function lastGame(): LastGame | null {
  const raw = load(LAST);
  if (!isRaw(raw) || raw.v !== VERSION) return null;
  if (raw.way === 'online') return isFormat(raw.format) ? { way: 'online', format: raw.format } : null;
  const table = cleanTable(raw);
  if (!table) return null;
  // What it is called follows from who is at the table, whatever was written.
  return { way: peopleAt(table.lineup) > 1 ? 'phone' : 'computer', ...table };
}

/** Which of the two games a kept or a last game is, and the way it is played: what the home screen says about it. */
export function kindOf(game: Restored | LastGame): { family: Family; way: Way } {
  if ('way' in game) return { family: familyOf(game.way === 'online' ? FORMATS[game.format].mode : game.mode), way: game.way };
  return { family: familyOf(game.mode), way: game.people > 1 ? 'phone' : 'computer' };
}
