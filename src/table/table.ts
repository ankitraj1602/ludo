// One table on the game server: the people in a room, and the game they play.
//
// This file is the whole of what the server decides: who gets a seat, whose
// turn it is, what the computer players do, and what happens to the seat of
// somebody who goes. It knows nothing about Cloudflare, sockets or storage. It
// is given what happened ("this connection said that", "that connection
// closed") with the time, and answers with what to send and what to remember,
// so it runs the same in a test as on the server (see server/src).
//
// What keeps the server cheap shapes it in three ways:
//
//   It never waits. Nothing here sets a timer. When a turn can run out, the
//   phones are told in how long, and whichever of them notices first says so
//   (`tick`); the time is then checked against the server's own clock. Between
//   messages the server is asleep and costs nothing.
//
//   Computer players move at once. When a person's move leaves a computer
//   player on turn, its move is made in the same breath, and so on until a
//   person is on turn again. The phones are told how long each one should seem
//   to think, and play the moves out at their own pace.
//
//   Everything it knows is one small object (`Snapshot`), which the server
//   carries along with the open connections instead of writing each move to a
//   database.

import { Bot, type BotMemory, type Choice, characterOf, decide, type Level } from '../ai/bots';
import { BOT_IDS, type BotId, CAST } from '../ai/cast';
import { type Action, canTeam, sameTeam, seatsFor } from '../engine/game';
import { type AnyState, createPlay, hasLeft, inTeams, isSnakes, ofLudo, play, seatOnTurn } from '../engine/play';
import { drawsSince } from '../engine/rng';
import { commitText } from '../fair';
import { FORMATS, type FormatId } from '../matchmaking/protocol';
import {
  type About,
  CLOSE,
  cleanFace,
  cleanName,
  cleanSettings,
  type FaceId,
  type Family,
  familyOf,
  type GroupWire,
  isKey,
  type Kind,
  type LobbyInfo,
  type Member,
  PID_LENGTH,
  PROTOCOL,
  type PublicSeat,
  pidText,
  ROOM_BOTS,
  type ServerMsg,
  type Settings,
  type StartMsg,
  TAG_LENGTH,
  type TableKey,
  tableKey,
  tagText,
  VOICE_MOST,
  VOICE_REST_MS,
  VOICE_TO,
} from './protocol';

/** A game is named by the start of the lock on its dice. */
export const GAME_ID_LENGTH = 24;

export interface Timing {
  /** How long a player has for a turn among friends, and among strangers. */
  turnMs: number;
  strangerTurnMs: number;
  /** Among strangers, this many turns missed in a row put a player out. */
  strikes: number;
  /** Among strangers, how long a player whose connection dropped has to come back before their seat is out. */
  graceMs: number;
  /** How long a computer player seems to take to roll, to play a move it did not have to think about, and the most it adds for a close call. */
  botRollMs: number;
  botMoveMs: number;
  botPonderMs: number;
  /** What a phone is allowed for showing one roll or move before the next player's clock starts. */
  showMs: number;
  /** Among friends, a game nobody is connected to is given up after this long. */
  abandonMs: number;
  /** The game is written to storage this often while it is played, so that a restart of the server loses no more than this. */
  checkpointMs: number;
  /** A phone's clock may run this far ahead of the server's without its `tick` being turned away. */
  slackMs: number;
}

export const TIMING: Timing = {
  turnMs: 30000,
  strangerTurnMs: 20000,
  strikes: 2,
  graceMs: 15000,
  botRollMs: 520,
  botMoveMs: 320,
  botPonderMs: 900,
  showMs: 1500,
  abandonMs: 5 * 60000,
  checkpointMs: 60000,
  slackMs: 150,
};

/** How the computer player plays that covers for a person who is away or has run out of time. */
const STAND_IN = characterOf('prof', 'pro');
/** Computer players in a row before the server stops and waits to be asked again. Far more than a game ever needs. */
const MAX_STEPS = 400;

/** What the table needs from outside: a hash, random numbers, and a secret for the dice. */
export interface Deps {
  /** SHA-256 of the text, in hex. */
  hash(text: string): string;
  random(): number;
  /** A fresh dice seed and the salt it is locked with. */
  secret(): { seed: number; salt: string };
}

/** Somebody connected to the room. */
interface Person {
  conn: string;
  pid: string;
  name: string;
  face?: FaceId;
  /** A table of strangers: the place matchmaking counted for this player, to hand back if they give up waiting. */
  ticket?: string;
  /**
   * Until when the player's voice notes are switched off; 0 if they are not. Unset until it has been asked:
   * most people never send a voice note, and the question costs a look in the database.
   */
  quiet?: number;
}

interface Seat {
  seat: number;
  name: string;
  kind: 'human' | 'bot';
  face?: FaceId;
  bot?: BotId;
  level?: Level;
  pid?: string;
  /** The person's connection. Unset while they are not connected. */
  conn?: string;
  link?: 'lost' | 'cover';
  /** With 'lost': when the player's time to come back runs out. */
  until?: number;
  /** A computer player's memory of the game so far. */
  mind?: BotMemory;
  /** When the person last sent a voice note. */
  spoke?: number;
  /** The seats this person has reported in this game. */
  reported?: number[];
  /** What others may know of this person, once somebody has asked: the database is asked once a game, however many look. */
  about?: About;
}

interface Game {
  seats: Seat[];
  state: AnyState;
  seed: number;
  salt: string;
  commit: string;
  /** Among strangers a player who goes is out; among friends a computer player covers for them. */
  drop: boolean;
  /** When the person on turn runs out of time. */
  deadline: number;
  /** Turns each seat has missed in a row. */
  missed: Record<number, number>;
  /** When the game was last written to storage. */
  saved: number;
  /** Nobody is connected: when the game is to be given up, or its lost players put out (see `alarm`). */
  wake?: number;
}

/** Everything a table knows. Plain data, a few kilobytes at most. */
export interface Snapshot {
  /** Goes up with every change, so the newest of several copies can be told. */
  n: number;
  kind?: Kind;
  /** A table of strangers: its format, the lobby matchmaking opened for it, and when it stops waiting. */
  format?: FormatId;
  lobby?: string;
  closes?: number;
  /** A room with a number. */
  code?: string;
  /** The room of a saved group: the group. A room with a number: the group its people make, once a game has started. */
  group?: GroupWire;
  settings: Settings;
  /** The people connected, in the order they came. In a room, the first one runs it. */
  people: Person[];
  game?: Game;
}

/** How a table is told what it is, by whatever opened it. */
export type Setup =
  | { kind: 'open'; format: FormatId; lobby: string; closes: number }
  | { kind: 'room'; code: string }
  | { kind: 'group'; group: GroupWire | null };

/** Something for the server to do besides sending messages. */
export type Effect =
  /**
   * A game between people is over: write it into their records, and tell those
   * still connected (`tell`: their connection, by player) how theirs now stands.
   */
  | { type: 'result'; played: Played; tell: Record<string, string> }
  /** A room's people start a game: make sure their group exists, and fetch its scores. */
  | { type: 'groupOpen'; group: GroupWire }
  /** A room's game is over: write it on the group's scoreboard. */
  | { type: 'groupResult'; game: string; group: GroupWire; played: string[]; winners: string[] }
  /** The saved group's own room changed its record: store it. */
  | { type: 'groupSave'; group: GroupWire }
  /** A player gave up waiting at a table of strangers: their place is free again. */
  | { type: 'left'; format: FormatId; lobby: string; ticket: string }
  /** A table of strangers turned a player away: matchmaking should stop sending people to it. */
  | { type: 'closed'; format: FormatId; lobby: string }
  /** One stranger reported another's voice notes: `by` reported `pid`. */
  | { type: 'report'; pid: string; by: string }
  /** Somebody wants to know about a player: read it, and say so with `aboutKnown`. */
  | { type: 'about'; pid: string; to: string }
  /** Write the table to storage now. */
  | { type: 'save' }
  /** Nobody is connected: come back at this time (see `alarm`). */
  | { type: 'wake'; at: number }
  /** Nothing is left that is worth keeping. */
  | { type: 'clear' };

/** A finished game between people, as their records need it. */
export interface Played {
  /** A name for the game, so that writing it down twice counts it once. */
  game: string;
  family: Family;
  /** Strangers, or friends in a room. */
  who: 'anyone' | 'friends';
  table: TableKey;
  players: {
    pid: string;
    name: string;
    won: boolean;
    /** They walked out of a game with strangers. Counted, and shown to nobody. */
    quit: boolean;
  }[];
}

export interface Output {
  sends: { to: string; msg: ServerMsg }[];
  /** Connections to close once everything has been sent. */
  closes: { conn: string; code: number }[];
  effects: Effect[];
  /** A voice note is to be passed on: who is speaking, and the connections that are to hear it. */
  voice?: { seat: number; to: string[] };
}

/** A phone's clock and the server's are not the same clock: a voice note this much early is let through. */
const VOICE_SLACK_MS = 1500;

const DEFAULT: Settings = { mode: 'classic', count: 4, teams: false, level: 'pro' };
const mask = (s: AnyState): AnyState => ({ ...s, rng: 0 });
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** The id of the group these players make. The same people always make the same group, whoever counts them. */
export const groupId = (hash: Deps['hash'], pids: string[]): string => hash(`ludo-nova:group:${[...pids].sort().join(',')}`).slice(0, 24);

/** A group as it should be kept: who is in it and how they play from `next`, the scores from what was known. */
export function upsertGroup(known: GroupWire | null, next: GroupWire): GroupWire {
  const score: GroupWire['score'] = {};
  for (const m of next.members) if (known?.score[m.pid]) score[m.pid] = known.score[m.pid];
  return { id: next.id, members: next.members.map(({ pid, name }) => ({ pid, name })), table: next.table, score };
}

/**
 * A group without one of its members: somebody who has had their data deleted.
 * Null if that leaves nobody to be a group.
 */
export function dropMember(group: GroupWire, pid: string): GroupWire | null {
  if (!group.members.some((m) => m.pid === pid)) return group;
  const members = group.members.filter((m) => m.pid !== pid);
  if (members.length < 2) return null;
  const score = Object.fromEntries(Object.entries(group.score).filter(([whose]) => whose !== pid));
  return { ...group, members, score };
}

/** Write a finished game on a group's scoreboard. */
export function recordGame(group: GroupWire, played: string[], winners: string[]): GroupWire {
  const score = { ...group.score };
  for (const pid of played) {
    if (!group.members.some((m) => m.pid === pid)) continue;
    const [games, wins] = score[pid] ?? [0, 0];
    score[pid] = [games + 1, wins + (winners.includes(pid) ? 1 : 0)];
  }
  return { ...group, score };
}

export class Table {
  private s: Snapshot;
  private out: Output = { sends: [], closes: [], effects: [] };
  private now = 0;
  /** The computer players, by seat. Built from what is stored of them when they are first needed. */
  private bots = new Map<number, Bot>();
  /** The connection whose `tick` came before anything was due. */
  private early: string | null = null;
  /** When each connection last sent a reaction. Not kept: it only stops a flood. */
  private emoted = new Map<string, number>();

  constructor(
    private deps: Deps,
    snapshot: Snapshot | null = null,
    private timing: Timing = TIMING,
  ) {
    this.s = snapshot ?? { n: 0, settings: { ...DEFAULT }, people: [] };
  }

  // ------------------------------------------------------------------ outside

  /** Whether anything is here: people, or a game that could be come back to. */
  get exists(): boolean {
    return this.s.people.length > 0 || this.live;
  }

  get kind(): Kind | undefined {
    return this.s.kind;
  }

  get group(): GroupWire | undefined {
    return this.s.group;
  }

  /** What to keep so that the table can be built again exactly as it is, or null if nothing is worth keeping. */
  snapshot(): Snapshot | null {
    if (!this.exists) return null;
    const game = this.s.game;
    if (game) for (const [seat, bot] of this.bots) game.seats.find((x) => x.seat === seat)!.mind = bot.memory();
    return this.s;
  }

  /** Say what kind of table this is. Only the first time counts, except that a group's room takes its record when it has none. */
  setup(setup: Setup): void {
    const s = this.s;
    if (setup.kind === 'group' && setup.group && !s.group) s.group = setup.group;
    if (s.kind) return;
    s.kind = setup.kind;
    if (setup.kind === 'open') {
      const { mode, seats } = FORMATS[setup.format];
      s.format = setup.format;
      s.lobby = setup.lobby;
      s.closes = setup.closes;
      s.settings = { mode, count: seats, teams: false, level: 'easy' };
    } else if (setup.kind === 'room') {
      s.code = setup.code;
    } else if (s.group) {
      s.settings = cleanSettings(s.group.table, s.group.members.length);
    }
  }

  /** A connection sent something. `ticket` is what matchmaking gave it, if it came that way. */
  message(conn: string, raw: unknown, now: number, ticket?: string): Output {
    return this.run(now, () => {
      if (!isObject(raw)) return;
      if (raw.t === 'hello') this.hello(conn, raw, ticket);
      else if (raw.t === 'set') this.set(conn, raw.settings);
      else if (raw.t === 'start') this.start(conn);
      else if (raw.t === 'act') this.act(conn, raw.action);
      else if (raw.t === 'emote') this.emote(conn, raw.emoji);
      else if (raw.t === 'tick') this.tick(conn);
      else if (raw.t === 'remove') this.remove(conn, raw.seat);
      else if (raw.t === 'report') this.report(conn, raw.seat);
      else if (raw.t === 'about') this.about(conn, raw.seat);
      else if (raw.t === 'bye') this.gone(conn, true);
    });
  }

  /** This is a table of strangers, where a name that was reported is not shown. */
  get strangers(): boolean {
    return this.s.kind === 'open';
  }

  /** The player number that goes with the key in a phone's first message, if that is what this is. */
  pidIn(raw: unknown): string | null {
    return isObject(raw) && raw.t === 'hello' && isKey(raw.key) ? this.deps.hash(pidText(raw.key)).slice(0, PID_LENGTH) : null;
  }

  /**
   * Whose voice a connection's is, if the table has not been told yet whether
   * that player's voice notes are switched off. Null if it knows, or if the
   * connection is nobody's.
   */
  voiceUnknown(conn: string): string | null {
    const p = this.person(conn);
    return p && p.quiet === undefined ? p.pid : null;
  }

  /**
   * Until when a player's voice notes are off, as the database has it; 0 if
   * they are not. If it has just happened, the player is told.
   */
  voiceKnown(pid: string, until: number, now: number): Output {
    return this.run(now, () => {
      for (const p of this.s.people) {
        if (p.pid !== pid) continue;
        const news = until > now && p.quiet !== undefined && p.quiet !== until;
        p.quiet = until;
        if (news) this.send(p.conn, { t: 'voice', off: until });
      }
    });
  }

  /** What the database has about a player that the connection `to` asked about. It is kept for whoever asks next. */
  aboutKnown(pid: string, about: About, to: string, now: number): Output {
    return this.run(now, () => {
      const seats = this.s.game?.seats;
      const whom = seats?.find((x) => x.pid === pid);
      if (!whom) return;
      whom.about = about;
      if (seats?.some((x) => x.conn === to)) this.send(to, { t: 'about', seat: whom.seat, about });
    });
  }

  /**
   * A voice note came from a connection: `to` says who it is for, `size` how
   * large the sound is. The output's `voice` says who is to hear it; without
   * one it is not passed on. The sound itself never comes here.
   */
  voice(conn: string, to: number, size: number, now: number): Output {
    return this.run(now, () => {
      const game = this.s.game;
      const p = this.person(conn);
      const seat = game?.seats.find((x) => x.conn === conn);
      // Voice notes are for the game: for somebody who is in it, while it is being played.
      if (!game || !this.live || !p || !seat || hasLeft(game.state, seat.seat)) return;
      if (!Number.isInteger(size) || size <= 0 || size > VOICE_MOST) return;
      if ((p.quiet ?? 0) > now) return void this.send(conn, { t: 'voice', off: p.quiet! });
      if (now - (seat.spoke ?? 0) < VOICE_REST_MS - VOICE_SLACK_MS) return;
      const state = game.state;
      const team = to === VOICE_TO.team && !isSnakes(state) && state.rules.teams;
      const hear = game.seats.filter(
        (x) => x !== seat && x.kind === 'human' && !!x.conn && (!team || (!isSnakes(state) && sameTeam(state, x.seat, seat.seat))),
      );
      // Nobody to hear it: nothing is passed on, and the sender has not used their turn to speak.
      if (!hear.length) return;
      seat.spoke = now;
      this.out.voice = { seat: seat.seat, to: hear.map((x) => x.conn!) };
    });
  }

  /** A connection closed without saying goodbye. */
  close(conn: string, now: number): Output {
    return this.run(now, () => this.gone(conn, false));
  }

  /**
   * The table was built from a stored copy. Connections it remembers and that
   * are no longer there closed while nobody was looking.
   */
  reconcile(conns: string[], now: number): Output {
    return this.run(now, () => {
      for (const p of [...this.s.people]) if (!conns.includes(p.conn)) this.gone(p.conn, false);
    });
  }

  /** When the table wants `alarm` called, or null if it does not: a game is on and nobody is connected to it. */
  get wakeAt(): number | null {
    const game = this.s.game;
    return game && this.live && !this.s.people.length ? (game.wake ?? null) : null;
  }

  /** The time asked for with `wake` has come. Called too early, or for no reason, it does nothing. */
  alarm(now: number): Output {
    return this.run(now, () => {
      const game = this.s.game;
      // Somebody came back in the meantime, or the game ended.
      if (!game || !this.live || this.watched()) return;
      if (game.wake !== undefined && now < game.wake - this.timing.slackMs) return;
      if (!game.drop) {
        // Friends who have all gone do not get a result for a game they did not finish.
        this.s.game = undefined;
        this.bots.clear();
        this.out.effects.push({ type: 'clear' });
        return;
      }
      for (const seat of game.seats) if (seat.link === 'lost' && !hasLeft(game.state, seat.seat)) this.leave(seat);
      this.finish();
    });
  }

  /** The group's record as its own room keeps it: with the scores a room with a number could not know. */
  groupKnown(group: GroupWire, now: number): Output {
    return this.run(now, () => {
      if (this.s.group?.id !== group.id) return;
      this.s.group = group;
      this.all({ t: 'score', group });
    });
  }

  /**
   * A player has had their data deleted (see server/src/player.ts): the group
   * this table knows loses them. If that leaves nobody to be a group, the
   * group's own room has nothing left to be for and closes: at once, or when
   * the game that is on has been played to its end.
   */
  forget(pid: string, now: number): Output {
    return this.run(now, () => {
      const s = this.s;
      if (!s.group?.members.some((m) => m.pid === pid)) return;
      const left = dropMember(s.group, pid);
      s.group = left ?? undefined;
      // A room with a number has only a copy; the group's own room is told for itself.
      if (s.kind !== 'group') return;
      if (!left) {
        if (!this.live) this.shut();
        return;
      }
      this.all({ t: 'score', group: left });
      if (!this.live) this.lobby();
    });
  }

  // ------------------------------------------------------------------- inside

  /** The room is no more. Everybody in it is told and let go. */
  private shut(): void {
    for (const p of this.s.people) this.refuse(p.conn, 'gone');
    this.s.people = [];
  }

  private run(now: number, change: () => void): Output {
    this.now = now;
    const out: Output = { sends: [], closes: [], effects: [] };
    this.out = out;
    this.early = null;
    change();
    this.s.n++;
    const due = this.due();
    if (due === null) return out;
    // A phone that asked too soon is told how long is left, and so sets its clock by ours. Otherwise whoever
    // was told something is told what is due next, since that is what changed with it.
    if (this.early) this.send(this.early, { t: 'due', due });
    else if (out.sends.length) this.all({ t: 'due', due });
    return out;
  }

  private get live(): boolean {
    const game = this.s.game;
    return !!game && game.state.phase !== 'over';
  }

  private send(to: string, msg: ServerMsg): void {
    this.out.sends.push({ to, msg });
  }

  private all(msg: ServerMsg): void {
    for (const p of this.s.people) this.send(p.conn, msg);
  }

  private refuse(conn: string, t: 'full' | 'gone' | 'old'): void {
    this.send(conn, { t });
    this.out.closes.push({ conn, code: CLOSE.done });
  }

  private person(conn: string): Person | undefined {
    return this.s.people.find((p) => p.conn === conn);
  }

  /** Is a person connected who still has a seat in the game? Computer players only move while one is. */
  private watched(): boolean {
    const game = this.s.game;
    return !!game && game.seats.some((x) => x.kind === 'human' && !!x.conn && !hasLeft(game.state, x.seat));
  }

  /** In how many milliseconds something is due that a phone has to ask for, or null if nothing is. */
  private due(): number | null {
    const s = this.s;
    const game = s.game;
    if (!game || game.state.phase === 'over') {
      return s.kind === 'open' && s.people.length ? Math.max(0, (s.closes ?? 0) - this.now) : null;
    }
    let at = Infinity;
    const turn = game.seats.find((x) => x.seat === seatOnTurn(game.state))!;
    if (turn.kind === 'human' && turn.link !== 'cover') at = game.deadline;
    for (const x of game.seats) if (x.link === 'lost' && x.until !== undefined) at = Math.min(at, x.until);
    return at === Infinity ? null : Math.max(0, at - this.now);
  }

  private turnLimit(): number {
    return this.s.game?.drop ? this.timing.strangerTurnMs : this.timing.turnMs;
  }

  // ----------------------------------------------------------------- the room

  private hello(conn: string, m: Record<string, unknown>, ticket?: string): void {
    const s = this.s;
    if (this.person(conn)) return;
    if (m.v !== PROTOCOL) return this.refuse(conn, 'old');
    if (!isKey(m.key) || !s.kind) return this.refuse(conn, 'gone');
    const pid = this.deps.hash(pidText(m.key)).slice(0, PID_LENGTH);
    const name = cleanName(m.name);
    const face = cleanFace(m.face);

    // The same player from somewhere else: the newer connection is the player from now on.
    const before = s.people.find((p) => p.pid === pid);
    if (before) {
      this.send(before.conn, { t: 'moved' });
      this.out.closes.push({ conn: before.conn, code: CLOSE.moved });
    }
    if (this.live) {
      if (before) s.people.splice(s.people.indexOf(before), 1);
      return this.rejoin(conn, pid, name, face);
    }
    if (before) {
      // In the waiting room they keep their place, which may be the one that runs the room.
      Object.assign(before, { conn, name, face, ticket });
      return this.lobby();
    }

    if (s.kind === 'group') {
      if (!s.group) return this.refuse(conn, 'gone');
      const member = s.group.members.find((x) => x.pid === pid);
      if (!member) return this.refuse(conn, 'full');
      member.name = name;
    } else if (s.people.length >= s.settings.count || (s.kind === 'open' && this.now >= (s.closes ?? 0))) {
      if (s.kind === 'open') this.out.effects.push({ type: 'closed', format: s.format!, lobby: s.lobby! });
      return this.refuse(conn, 'full');
    }
    s.people.push({ conn, pid, name, face, ...(ticket ? { ticket } : {}) });
    this.lobby();
    if (s.kind === 'open' && s.people.length >= s.settings.count) this.begin();
  }

  /** A player comes back to a game that is under way. */
  private rejoin(conn: string, pid: string, name: string, face?: FaceId): void {
    const s = this.s;
    const game = s.game!;
    const seat = game.seats.find((x) => x.kind === 'human' && x.pid === pid);
    if (!seat) {
      if (s.kind === 'open') this.out.effects.push({ type: 'closed', format: s.format!, lobby: s.lobby! });
      return this.refuse(conn, 'full');
    }
    if (hasLeft(game.state, seat.seat)) return this.refuse(conn, 'gone');
    const away = seat.link;
    seat.conn = conn;
    delete seat.link;
    delete seat.until;
    delete game.missed[seat.seat];
    s.people.push({ conn, pid, name, face });
    this.send(conn, this.startFor(seat, true));
    if (away)
      for (const p of s.people) if (p.conn !== conn) this.send(p.conn, { t: 'link', seat: seat.seat, link: 'ok', ...this.hosted() });
    // Back on their own turn, they get a turn's worth of time to take it.
    const onTurn = seatOnTurn(game.state) === seat.seat;
    this.advance(onTurn);
  }

  private missing(): Member[] {
    const s = this.s;
    return s.kind === 'group' && s.group ? s.group.members.filter((m) => !s.people.some((p) => p.pid === m.pid)) : [];
  }

  /** Tell everyone in the room who is in it and how the game is set. */
  private lobby(): void {
    const s = this.s;
    const names = s.people.map((p) => p.name);
    const faces = s.people.map((p) => p.face ?? null);
    s.people.forEach((p, you) => {
      const at = s.kind === 'open' ? `table/${s.lobby}` : s.kind === 'room' ? `room/${s.code}` : `group/${s.group?.id}`;
      const lobby: LobbyInfo = { kind: s.kind!, at, settings: s.settings, names, faces, you, owner: you === 0 && s.kind !== 'open' };
      if (s.kind === 'room') lobby.code = s.code;
      if (s.kind === 'group' && s.group) {
        lobby.group = s.group;
        lobby.missing = this.missing().map((m) => m.name);
      }
      if (s.kind === 'open') lobby.waitMs = Math.max(0, (s.closes ?? 0) - this.now);
      this.send(p.conn, { t: 'lobby', lobby });
    });
  }

  private runs(conn: string): boolean {
    const s = this.s;
    return !this.live && s.kind !== 'open' && s.people[0]?.conn === conn;
  }

  private set(conn: string, raw: unknown): void {
    const s = this.s;
    if (!this.runs(conn)) return;
    s.settings = cleanSettings(raw, s.kind === 'group' ? s.group?.members.length : s.people.length);
    this.lobby();
  }

  private start(conn: string): void {
    const s = this.s;
    if (!this.runs(conn)) return;
    // The room of a group is for playing with the group.
    if (s.kind === 'group' && s.people.length < 2) return;
    this.begin();
  }

  // ----------------------------------------------------------------- the game

  private begin(): void {
    const s = this.s;
    const open = s.kind === 'open';
    const people = s.people.slice(0, s.settings.count);
    if (open && people.length < 2) {
      // Nobody else came. A game against computer players needs no server.
      this.all({ t: 'alone' });
      for (const p of s.people) this.out.closes.push({ conn: p.conn, code: CLOSE.done });
      s.people = [];
      return;
    }
    // Members of a group who have not come are left out of the game; the seats beyond the group's go to computer players.
    const count = Math.max(2, people.length, s.settings.count - this.missing().length);
    const nums = seatsFor(count);
    const lineup = open ? this.shuffled(BOT_IDS) : ROOM_BOTS;
    const seats: Seat[] = people.map((p, i) => ({ seat: nums[i], name: p.name, kind: 'human', face: p.face, pid: p.pid, conn: p.conn }));
    while (seats.length < count) {
      const bot = lineup[(seats.length - 1) % lineup.length];
      seats.push({ seat: nums[seats.length], name: CAST[bot].name, kind: 'bot', bot, level: s.settings.level });
    }

    if (s.kind === 'room') {
      // The people who play in a room together are a group from then on.
      const members = people.map(({ pid, name }) => ({ pid, name }));
      const id = groupId(
        this.deps.hash,
        members.map((m) => m.pid),
      );
      // The scores are the group's own room's to know. Those from the last game here will do until it answers.
      s.group =
        members.length < 2 ? undefined : upsertGroup(s.group?.id === id ? s.group : null, { id, members, table: s.settings, score: {} });
      if (s.group) this.out.effects.push({ type: 'groupOpen', group: s.group });
    } else if (s.kind === 'group' && s.group) {
      s.group = { ...s.group, table: s.settings };
      this.out.effects.push({ type: 'groupSave', group: s.group });
    }

    const { seed, salt } = this.deps.secret();
    const state = createPlay({ mode: s.settings.mode, seats: nums, teams: s.settings.teams && canTeam(count), seed });
    s.game = {
      seats,
      state,
      seed,
      salt,
      commit: this.deps.hash(commitText(seed, salt)),
      drop: open,
      deadline: this.now + (open ? this.timing.strangerTurnMs : this.timing.turnMs),
      missed: {},
      saved: this.now,
    };
    this.bots.clear();
    for (const seat of seats) if (seat.conn) this.send(seat.conn, this.startFor(seat, false));
    this.out.effects.push({ type: 'save' });
    this.advance(false);
  }

  private shuffled<T>(items: readonly T[]): T[] {
    const list = [...items];
    for (let i = list.length - 1; i > 0; i--) {
      const k = Math.floor(this.deps.random() * (i + 1));
      [list[i], list[k]] = [list[k], list[i]];
    }
    return list;
  }

  /** Everything a phone needs to show the game as it stands. */
  private startFor(seat: Seat, resumed: boolean): StartMsg {
    const s = this.s;
    const game = s.game!;
    const open = s.kind === 'open';
    const seats = game.seats.map(
      (x): PublicSeat => ({
        seat: x.seat,
        name: x.name,
        kind: x.kind,
        ...(x.face ? { face: x.face } : {}),
        ...(x.kind === 'bot' ? { bot: x.bot, level: x.level } : {}),
        ...(x.link ? { link: x.link } : {}),
        // Strangers are told a name and nothing else about each other, but for a mark that means something
        // to the phone it is sent to and to nobody else.
        ...(!open && x.pid ? { pid: x.pid } : {}),
        ...(open && x.pid && seat.pid && x !== seat ? { tag: this.deps.hash(tagText(seat.pid, x.pid)).slice(0, TAG_LENGTH) } : {}),
      }),
    );
    return {
      t: 'start',
      seats,
      state: mask(game.state),
      you: seat.seat,
      commit: game.commit,
      drop: game.drop,
      ...(resumed ? { resumed, drawn: drawsSince(game.seed, game.state.rng) } : {}),
      ...(open ? { board: s.format } : {}),
      ...(!open && s.group ? { group: s.group } : {}),
      ...this.hosted(),
    };
  }

  /**
   * In a game among friends: the seat of whoever runs the room, which is the
   * person who has been connected longest. Sent whenever that may have changed.
   */
  private hosted(): { host?: number } {
    const s = this.s;
    const first = s.people[0];
    const seat = s.kind !== 'open' && first ? s.game?.seats.find((x) => x.conn === first.conn) : undefined;
    return seat ? { host: seat.seat } : {};
  }

  /**
   * Whoever runs the room takes a friend who is away out of the game. A
   * computer player was holding the seat for them; from now on the seat is
   * empty, as if they had left a game with strangers, and they cannot come
   * back into this game. Somebody who is here cannot be put out.
   */
  private remove(conn: string, raw: unknown): void {
    const s = this.s;
    const game = s.game;
    if (!game || !this.live || game.drop || s.people[0]?.conn !== conn) return;
    const seat = game.seats.find((x) => x.seat === raw);
    if (seat?.kind !== 'human' || seat.link !== 'cover' || hasLeft(game.state, seat.seat)) return;
    this.advance(this.leave(seat), this.timing.showMs);
  }

  /**
   * Somebody at a table of strangers has a name they should not have, or sent
   * a voice note they should not have sent, says another player. Only people
   * who are in the same game can report each other, and only once each.
   * Friends are not reported: whoever does not want to hear a friend blocks
   * them.
   */
  private report(conn: string, raw: unknown): void {
    const s = this.s;
    const game = s.game;
    if (!game || s.kind !== 'open') return;
    const by = game.seats.find((x) => x.conn === conn);
    const whom = game.seats.find((x) => x.seat === raw);
    if (!by?.pid || !whom?.pid || whom === by) return;
    if (by.reported?.includes(whom.seat)) return;
    by.reported = [...(by.reported ?? []), whom.seat];
    this.out.effects.push({ type: 'report', pid: whom.pid, by: by.pid });
  }

  /** A player looks at somebody else at the table. Only people who are in the same game may, and only at each other. */
  private about(conn: string, raw: unknown): void {
    const seats = this.s.game?.seats;
    const by = seats?.find((x) => x.conn === conn);
    const whom = seats?.find((x) => x.seat === raw);
    if (!by || !whom?.pid || whom === by) return;
    if (whom.about) this.send(conn, { t: 'about', seat: whom.seat, about: whom.about });
    else this.out.effects.push({ type: 'about', pid: whom.pid, to: conn });
  }

  private act(conn: string, raw: unknown): void {
    const game = this.s.game;
    const p = this.person(conn);
    if (!game || !this.live || !p) return;
    const seat = game.seats.find((x) => x.conn === conn);
    if (!seat || seatOnTurn(game.state) !== seat.seat) return;
    // Rebuild the action from scratch so nothing unexpected rides along with it.
    const a = isObject(raw) ? raw : {};
    const action: Action | null =
      a.type === 'roll'
        ? { type: 'roll' }
        : a.type === 'move' && Number.isInteger(a.token)
          ? { type: 'move', token: a.token as number }
          : null;
    if (!action || !this.apply(action)) return;
    delete game.missed[seat.seat];
    this.advance(true, this.timing.showMs);
  }

  /** Apply an action to the game and tell everyone. Returns false if it was not allowed. */
  private apply(action: Action, pause = 0): boolean {
    const game = this.s.game!;
    const result = play(game.state, action);
    if (!result.events.length) return false;
    game.state = result.state;
    this.all({ t: 'update', events: result.events, state: mask(result.state), ...(pause ? { pause } : {}) });
    // In Snakes & Ladders there is nothing for a computer player to notice or to plan.
    if (!ofLudo(result)) return true;
    // Every computer player sees what happened; some of them have something to say about it.
    for (const info of game.seats) {
      if (info.kind !== 'bot' || hasLeft(result.state, info.seat)) continue;
      const emoji = this.botFor(info).observe(result.events);
      if (emoji) this.all({ t: 'emote', seat: info.seat, emoji });
    }
    return true;
  }

  private botFor(info: Seat): Bot {
    let bot = this.bots.get(info.seat);
    if (!bot) {
      bot = new Bot(characterOf(info.bot ?? ROOM_BOTS[0], info.level ?? 'pro'), info.seat, this.deps.random, info.mind);
      this.bots.set(info.seat, bot);
    }
    return bot;
  }

  /** Take a player out of the game for good. Returns true if that passed the turn on. */
  private leave(seat: Seat): boolean {
    const game = this.s.game!;
    const before = seatOnTurn(game.state);
    delete seat.link;
    delete seat.until;
    if (!this.apply({ type: 'leave', seat: seat.seat })) return false;
    return game.state.phase === 'over' || seatOnTurn(game.state) !== before;
  }

  /** One roll or move by a computer player: the seat's own, or a stand-in for a person. Returns how long it should seem to take. */
  private botAct(info: Seat): number {
    const game = this.s.game!;
    const t = this.timing;
    const state = game.state;
    // In Snakes & Ladders a turn is a roll and nothing else.
    if (state.phase === 'roll' || isSnakes(state)) {
      this.apply({ type: 'roll' }, t.botRollMs);
      return t.botRollMs;
    }
    let choice: Choice;
    if (info.kind === 'bot') {
      // A seated computer player keeps its memory, and its plan, for the whole game.
      const bot = this.botFor(info);
      choice = bot.choose(state);
      const tell = bot.tell();
      if (tell) this.all({ t: 'emote', seat: info.seat, emoji: tell });
    } else {
      // A stand-in plays one move cold, with no memory of the game and no plan.
      choice = decide(state, STAND_IN, this.deps.random);
    }
    const pause = Math.round(t.botMoveMs + choice.doubt * t.botPonderMs);
    this.apply({ type: 'move', token: choice.token }, pause);
    return pause;
  }

  /**
   * Let the computer players move until a person is on turn, and start that
   * person's clock. `moved` says the turn has already changed hands or the
   * player on it has just acted, so the clock starts afresh even if no
   * computer player moves; `allowance` is the time the phones need to show
   * what has happened so far.
   */
  private advance(moved: boolean, allowance = 0): void {
    const game = this.s.game;
    if (!game) return;
    // With no person left in it there is no game to play out.
    if (game.state.phase !== 'over' && !game.seats.some((x) => x.kind === 'human' && !hasLeft(game.state, x.seat))) return this.finish();
    for (let steps = 0; game.state.phase !== 'over' && this.watched() && steps < MAX_STEPS; steps++) {
      const info = game.seats.find((x) => x.seat === seatOnTurn(game.state))!;
      if (info.kind !== 'bot' && info.link !== 'cover') break;
      allowance += this.botAct(info) + this.timing.showMs;
      moved = true;
    }
    if (game.state.phase === 'over') return this.finish();
    if (moved) game.deadline = this.now + allowance + this.turnLimit();
    if (this.now - game.saved >= this.timing.checkpointMs) {
      game.saved = this.now;
      this.out.effects.push({ type: 'save' });
    }
  }

  /** A phone says something is due. Its clock is not taken on trust: the time is checked against ours. */
  private tick(conn: string): void {
    const s = this.s;
    const game = s.game;
    const t = this.timing;
    if (!this.person(conn)) return;
    if (!game || !this.live) {
      // A table of strangers that has waited long enough starts with whoever is there.
      if (s.kind !== 'open' || game) return;
      if (this.now + t.slackMs >= (s.closes ?? 0)) this.begin();
      else this.early = conn;
      return;
    }
    let moved = false;
    let any = false;
    for (const seat of game.seats) {
      if (seat.link !== 'lost' || (seat.until ?? 0) > this.now + t.slackMs || game.state.phase === 'over') continue;
      moved = this.leave(seat) || moved;
      any = true;
    }
    if (game.state.phase !== 'over' && this.now + t.slackMs >= game.deadline) {
      const info = game.seats.find((x) => x.seat === seatOnTurn(game.state))!;
      if (info.kind === 'human' && info.link !== 'cover') {
        this.timeUp(info);
        moved = any = true;
      }
    }
    if (any) this.advance(moved, t.showMs);
    else this.early = conn;
  }

  /** The person on turn let the clock run out. */
  private timeUp(info: Seat): void {
    const game = this.s.game!;
    if (game.drop) {
      const missed = (game.missed[info.seat] ?? 0) + 1;
      game.missed[info.seat] = missed;
      if (missed >= this.timing.strikes) return void this.leave(info);
    }
    // A stand-in plays the turn for them: the roll and, if there is one to make, the move.
    this.botAct(info);
    if (game.state.phase === 'move' && seatOnTurn(game.state) === info.seat) this.botAct(info);
  }

  private emote(conn: string, raw: unknown): void {
    const game = this.s.game;
    const seat = game?.seats.find((x) => x.conn === conn);
    if (!seat || typeof raw !== 'string' || !raw) return;
    if (this.now - (this.emoted.get(conn) ?? 0) < 600) return;
    this.emoted.set(conn, this.now);
    this.all({ t: 'emote', seat: seat.seat, emoji: Array.from(raw).slice(0, 4).join('') });
  }

  /** A person is no longer connected. `bye` says they left on purpose. */
  private gone(conn: string, bye: boolean): void {
    const s = this.s;
    const p = this.person(conn);
    if (!p) return;
    s.people.splice(s.people.indexOf(p), 1);
    this.emoted.delete(conn);
    const game = s.game;
    if (!game || !this.live) {
      if (s.kind === 'open' && p.ticket && !game)
        this.out.effects.push({ type: 'left', format: s.format!, lobby: s.lobby!, ticket: p.ticket });
      return this.lobby();
    }
    const seat = game.seats.find((x) => x.conn === conn);
    if (!seat) return;
    delete seat.conn;
    // Somebody already out of the game has nothing more to lose by going.
    if (hasLeft(game.state, seat.seat)) return this.rest();
    let moved = false;
    if (!game.drop) {
      // Among friends a computer player covers until they are back.
      seat.link = 'cover';
      this.all({ t: 'link', seat: seat.seat, link: 'cover', ...this.hosted() });
      moved = seatOnTurn(game.state) === seat.seat;
    } else if (bye) {
      moved = this.leave(seat);
    } else {
      seat.link = 'lost';
      seat.until = this.now + this.timing.graceMs;
      this.all({ t: 'link', seat: seat.seat, link: 'lost' });
    }
    this.advance(moved);
    this.rest();
  }

  /** If nobody is connected to a game that is still on, keep it safe and ask to be woken when it should be given up. */
  private rest(): void {
    const game = this.s.game;
    if (!game || !this.live || this.s.people.length) return;
    const waits = game.seats.filter((x) => x.link === 'lost').map((x) => x.until ?? 0);
    game.saved = this.now;
    game.wake = game.drop ? Math.max(this.now, ...waits) : this.now + this.timing.abandonMs;
    this.out.effects.push({ type: 'save' }, { type: 'wake', at: game.wake });
  }

  /** The game is over, or has nobody left to play it. */
  private finish(): void {
    const s = this.s;
    const game = s.game!;
    const winners = game.state.winners;
    this.all({ t: 'reveal', seed: game.seed, salt: game.salt });
    const people = game.seats.filter((x) => x.kind === 'human' && x.pid);
    // The lock on the dice is different for every game, which makes it a name for the game.
    const id = game.commit.slice(0, GAME_ID_LENGTH);
    const open = s.kind === 'open';
    // A record is of games against people. One person and computer players is a game against the computer.
    if (people.length > 1) {
      const played: Played = {
        game: id,
        family: familyOf(game.state.mode),
        who: open ? 'anyone' : 'friends',
        table: tableKey(game.seats.length, inTeams(game.state)),
        players: people.map((x) => ({
          pid: x.pid!,
          name: x.name,
          // Among strangers, winning because everybody else is gone counts only for a player who is there to see it.
          won: winners.includes(x.seat) && (!open || !!x.conn),
          quit: open && hasLeft(game.state, x.seat),
        })),
      };
      const tell = Object.fromEntries(people.filter((x) => x.conn).map((x) => [x.pid!, x.conn!]));
      this.out.effects.push({ type: 'result', played, tell });
    }
    s.game = undefined;
    this.bots.clear();
    this.out.effects.push({ type: 'clear' });
    if (open) {
      // The table has done its work. Another game means other players.
      for (const p of s.people) this.out.closes.push({ conn: p.conn, code: CLOSE.done });
      s.people = [];
      return;
    }
    if (s.group) {
      const played = people.map((x) => x.pid!);
      const won = people.filter((x) => winners.includes(x.seat)).map((x) => x.pid!);
      if (s.kind === 'group') {
        s.group = recordGame(s.group, played, won);
        this.out.effects.push({ type: 'groupSave', group: s.group });
        this.all({ t: 'score', group: s.group });
      } else {
        this.out.effects.push({ type: 'groupResult', game: id, group: s.group, played, winners: won });
      }
    }
    // A group's room whose group was deleted while they played (see `forget`).
    if (s.kind === 'group' && !s.group) return this.shut();
    // The people still here are back in the room, where the one who runs it can start another game.
    // They sit as they did in the game: a connection that dropped for a moment does not cost anyone their place.
    const place = (pid: string) => (people.findIndex((x) => x.pid === pid) + people.length + 1) % (people.length + 1);
    s.people.sort((a, b) => place(a.pid) - place(b.pid));
    this.lobby();
  }
}
