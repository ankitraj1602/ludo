// Being at a table on the game server: getting there, staying there, and
// finding the way back when the connection drops.
//
// Every online game is played at a table on the server: one connection, kept
// from the waiting room to the end of the game. The server decides everything
// about the game; what is decided here is only what this phone does about its
// connection, and what an answer from the server means given how the player
// came to be there:
//
//   with anyone   No seat at the table matchmaking pointed to only means
//                 another table, a few times over.
//   a room        Made, or joined by its number.
//   a group       The room of a saved group of friends.
//
// Nothing here draws anything. What there is to show is handed to a `Host`
// (the app's screens), which is what lets all of this be tested without a
// screen or a server (client.test.ts).

import { LEVEL_IDS, type Level } from '../ai/bots';
import { BOT_IDS, type BotId } from '../ai/cast';
import type { AnyState } from '../engine/play';
import type { Base, FairSecret } from '../fair';
import { type Group, keepGroup, parseGroup } from '../groups';
import { m } from '../i18n';
import { type FormatId, isFormat, isId } from '../matchmaking/protocol';
import type { Ended, Who, Wire } from '../net/link';
import { cleanAbout, noteCounted, noteGameOn } from '../record';
import type { SeatInfo } from '../session';
import { load, save } from '../storage';
import {
  type About,
  type ClientMsg,
  cleanFace,
  cleanName,
  type LobbyInfo,
  ROOM_BOTS,
  type ServerMsg,
  type StartMsg,
  unpackVoice,
} from '../table/protocol';

/** How the player came to be online, which decides what an answer from the server means. */
export type Mode = { kind: 'anyone'; format: FormatId; tries: number } | { kind: 'room' } | { kind: 'group'; id: string };

/** What can go wrong in a way the player has to be told about. */
export type Problem = 'reach' | 'noGame' | 'groupBusy' | 'roomFull' | 'noGroup' | 'noRoom' | 'old' | 'moved' | 'busy';

/** What the phone is waiting for while it connects: to join a room, make one, open a group's, connect again, or get back to a game after the app was closed. */
export type Waiting = 'joining' | 'making' | 'opening' | 'again' | 'back';

/** The game on show, as far as the connection to its table is concerned. */
export interface GameOnShow {
  /** It has been played to its end; its result is on show. */
  readonly over: boolean;
  fromServer(msg: ServerMsg): void;
  /** The connection is gone: nothing can be played until it is back. */
  hold(): void;
}

/** A game the server has started, or let this phone back into. */
export interface Started {
  /** Where the game sends what the player does. */
  link: Wire;
  state: AnyState;
  /** The seat of this phone. */
  you: number;
  seats: SeatInfo[];
  /** The game was already under way: this phone has come back to it. */
  resumed: boolean;
  /** A game among friends: the saved group it counts for, as this phone keeps it. */
  group: Group | null;
  /** A game with strangers: its format, for finding another like it afterwards. */
  board: FormatId | null;
  /** A game among friends: the seat of whoever runs the room. */
  host: number | null;
}

/** Whoever shows the player what is going on. */
export interface Host {
  /** Put away whatever game is on show. */
  clear(): void;
  waiting(what: Waiting, code?: string): void;
  /** The waiting room of a game with anyone. `lobby` is null until the server has described it. */
  seeking(format: FormatId, lobby: LobbyInfo | null): void;
  /** A room of friends before the game. */
  room(lobby: LobbyInfo): void;
  started(start: Started): GameOnShow;
  /** The connection dropped during the game on show, and is being restored. */
  stalled(): void;
  /** The game this phone was showing ended while it was away; it is back in the waiting room. */
  ended(): void;
  /** A group's scoreboard as the server now has it. */
  scores(group: Group): void;
  /** The game is over and the server has shown the seed its dice came from (see `dice`). */
  revealed(): void;
  /** The server has counted the game: the player's record is up to date (see record.ts). */
  counted(): void;
  /** A voice note arrived from this seat, in the game on show. */
  heard(seat: number, codec: number, sound: Uint8Array): void;
  /** The server says the player's own voice notes are switched off until then (milliseconds since 1970). */
  voiceOff(until: number): void;
  /** Nobody else came to a game with anyone: it is played against computer players, on this phone. */
  alone(format: FormatId): void;
  failed(problem: Problem): void;
  /** The game is lost to this phone: it could not be reached again, or it went on without the player for too long. */
  cut(reason: 'lost' | 'late'): void;
  /**
   * Back to the first screen. `over` says the game the app was reopened for is
   * over, which is not worth more than a word there.
   */
  menu(over: boolean): void;
}

export interface Deps {
  /** Connect to a table. `path` is its place on the server. */
  open(path: string, who: Who, timeoutMs?: number): Promise<Wire>;
  who(): Who;
  /** This player's id, by which a group knows its members. */
  me(): string;
}

/** How often to ask for another table when the one matchmaking pointed to had no seat after all. */
export const MATCH_TRIES = 3;
/**
 * Finding the game again after the connection is lost: how long each try may
 * take, and the pause before each one. Among strangers a seat is kept for a
 * quarter of a minute; among friends it is kept for as long as the game lasts.
 */
export const REACH_MS = 5000;
export const RECOVER_PAUSES_MS = [0, 1000, 2000, 3000, 4000, 5000, 5000, 5000, 5000, 5000];
/** The game this phone was in when the app was closed is gone back to if that was less than this long ago. */
export const LIVE_MS = 3 * 60 * 60 * 1000;
const LIVE = 'live';
/** In a waiting room for a game with anyone: how long after the wait is over this phone says so, and how much later each further one does. */
export const TICK_MARGIN_MS = 250;
export const TICK_STAGGER_MS = 350;

/** How long the player is kept waiting to see somebody's record before being told it did not come. */
export const ABOUT_MS = 6000;

/** The game this phone was in, kept so that it can be gone back to after the app was closed. */
interface Live {
  at: string;
  mode: Mode;
  time: number;
}

function liveGame(now: number): Live | null {
  const raw = load(LIVE) as Partial<Live> | null;
  if (!raw || typeof raw.at !== 'string' || !/^(table|room|group)\/[a-z0-9]{6,40}$/.test(raw.at)) return null;
  if (typeof raw.time !== 'number' || now - raw.time > LIVE_MS) return null;
  const mode = raw.mode as { kind?: unknown; format?: unknown; id?: unknown } | undefined;
  const known: Mode | null =
    mode?.kind === 'anyone' && isFormat(mode.format)
      ? // It is a game to get back into, not one to look for: if it is gone, no other table is asked for.
        { kind: 'anyone', format: mode.format, tries: MATCH_TRIES }
      : mode?.kind === 'group' && isId(mode.id)
        ? { kind: 'group', id: mode.id }
        : mode?.kind === 'room'
          ? { kind: 'room' }
          : null;
  return known && { at: raw.at, mode: known, time: raw.time };
}

const asBot = (id: unknown): BotId => (BOT_IDS.includes(id as BotId) ? (id as BotId) : ROOM_BOTS[0]);
const asLevel = (level: unknown): Level => (LEVEL_IDS.includes(level as Level) ? (level as Level) : 'pro');

/** The seats of a game as the server describes them, made safe to show. Computer players go by the names this phone's language has for them. */
export function seatsOf(msg: StartMsg): SeatInfo[] {
  return msg.seats.map((s): SeatInfo => {
    const bot = s.kind === 'bot' ? asBot(s.bot) : null;
    return {
      seat: s.seat,
      name: bot ? m.cast[bot].name : cleanName(s.name),
      kind: bot ? 'bot' : 'human',
      ...(!bot && cleanFace(s.face) ? { face: cleanFace(s.face) } : {}),
      ...(bot ? { bot, level: asLevel(s.level) } : {}),
      owner: s.seat === msg.you ? 'local' : bot ? 'bot' : 'remote',
      ...(s.link === 'lost' || s.link === 'cover' ? { link: s.link } : {}),
      ...(isId(s.pid) ? { pid: s.pid } : {}),
      ...(isId(s.tag) ? { tag: s.tag } : {}),
    };
  });
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class Online {
  /** The connection to the table this phone is at, in its waiting room or in its game. */
  private link: Wire | null = null;
  private mode: Mode | null = null;
  /** Where that table is on the server, for going back to it after losing the connection. */
  private at: string | null = null;
  /** The table's waiting room as the server last described it. */
  private lobbyInfo: LobbyInfo | null = null;
  private game: GameOnShow | null = null;
  /** The connection is being restored. */
  private recovering = false;
  /** The app was opened again while a game was on, and is finding its way back to it. */
  private resuming = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Goes up whenever the player moves on, so that something still on its way knows it is no longer wanted. */
  private flow = 0;
  /** The lock on the dice, and once the game is over the seed it was a lock on. */
  private fair: Partial<FairSecret> = {};
  /** Where the dice check starts, if this phone did not see the game from its first roll. */
  private base: Base | null = null;
  /** What the server has said about the people in this game, by seat, and who is waiting to hear. */
  private abouts = new Map<number, About>();
  private asking = new Map<number, ((about: About | null) => void)[]>();

  constructor(
    private host: Host,
    private deps: Deps,
  ) {}

  // ------------------------------------------------------------ asked of it

  /** Play with anyone. The server finds a table; the empty seats go to computer players. */
  anyone(format: FormatId, tries = 0): Promise<void> {
    return this.enter(`play/${format}`, { kind: 'anyone', format, tries }, 'joining');
  }

  makeRoom(): Promise<void> {
    return this.enter('room', { kind: 'room' }, 'making');
  }

  joinRoom(code: string): Promise<void> {
    return this.enter(`room/${code}`, { kind: 'room' }, 'joining', code);
  }

  /** Go to a saved group's own room. Whoever is there first chooses the game; the others find them there. */
  openGroup(id: string): Promise<void> {
    return this.enter(`group/${id}`, { kind: 'group', id }, 'opening');
  }

  /** The app has just been opened. If a game was on when it was closed, go back to it. Says whether one was. */
  resume(now = Date.now()): boolean {
    const live = liveGame(now);
    if (!live) return false;
    this.mode = live.mode;
    this.at = live.at;
    this.resuming = true;
    this.host.waiting('back');
    void this.recover();
    return true;
  }

  /** Leave whatever is going on: the game, and the table it is played at. Leaving is a goodbye, not a lost connection. */
  leave(): void {
    this.flow++;
    this.link?.close();
    this.link = this.mode = this.at = this.lobbyInfo = this.game = null;
    this.recovering = this.resuming = false;
    this.forgetAbouts();
    clearTimeout(this.timer);
    save(LIVE, null);
  }

  /** The game on show has been played to its end: there is nothing to come back to. */
  finished(): void {
    save(LIVE, null);
  }

  /** From the result of a game with friends, back to the room they are in. */
  backToRoom(): void {
    const { at, mode } = this;
    if (this.link && this.lobbyInfo) {
      this.game = null;
      this.host.clear();
      return this.showLobby();
    }
    // The connection went after the game ended.
    if (at && mode) return void this.enter(at, mode, 'opening');
    this.leave();
    this.host.menu(false);
  }

  /** Say something to the table: what the one who runs a room chooses, and the word to start. */
  send(msg: ClientMsg): void {
    this.link?.send(msg);
  }

  /**
   * How many games the person in this seat has played and won. Asked of the
   * server once a game. Null if no answer came.
   */
  about(seat: number): Promise<About | null> {
    const known = this.abouts.get(seat);
    if (known) return Promise.resolve(known);
    if (!this.link) return Promise.resolve(null);
    return new Promise((resolve) => {
      const waiting = this.asking.get(seat) ?? [];
      const answer = (about: About | null) => {
        clearTimeout(timer);
        resolve(about);
      };
      const timer = setTimeout(() => {
        this.asking.set(
          seat,
          (this.asking.get(seat) ?? []).filter((x) => x !== answer),
        );
        resolve(null);
      }, ABOUT_MS);
      this.asking.set(seat, [...waiting, answer]);
      if (!waiting.length) this.send({ t: 'about', seat });
    });
  }

  /** Nobody is told any more about the people in the last game. */
  private forgetAbouts(): void {
    const waiting = [...this.asking.values()].flat();
    this.abouts.clear();
    this.asking.clear();
    for (const answer of waiting) answer(null);
  }

  /** Send a voice note to the table. */
  speak(frame: Uint8Array<ArrayBuffer>): void {
    if (this.game) this.link?.sendVoice(frame);
  }

  /** The waiting room this phone is in, as the server last described it. */
  get lobby(): LobbyInfo | null {
    return this.lobbyInfo;
  }

  /** Whether the game under way is one with strangers, where leaving gives the seat up. */
  get strangers(): boolean {
    return this.mode?.kind === 'anyone';
  }

  /** Whether this phone is at a table at all. */
  get active(): boolean {
    return this.mode !== null;
  }

  /** What it takes to check the dice of the game on show: the lock, the seed once it has been shown, and where the check starts. */
  get dice(): { fair: Partial<FairSecret>; base: Base | null } {
    return { fair: this.fair, base: this.base };
  }

  // ------------------------------------------------------------- connecting

  /** Go to a table. What it says from then on is acted on in `fromServer`. */
  private async enter(path: string, mode: Mode, what: Waiting, code?: string): Promise<void> {
    this.leave();
    this.host.clear();
    this.mode = mode;
    if (mode.kind === 'anyone') this.host.seeking(mode.format, null);
    else this.host.waiting(what, code);
    const turn = this.flow;
    let link: Wire;
    try {
      link = await this.deps.open(path, this.deps.who());
    } catch {
      if (turn === this.flow) this.fail('reach');
      return;
    }
    if (turn !== this.flow) return link.close();
    this.attach(link);
  }

  private attach(link: Wire): void {
    this.link = link;
    link.onMessage = (msg) => this.fromServer(link, msg);
    link.onVoice = (frame) => {
      const note = this.link === link && this.game && !this.game.over ? unpackVoice(frame) : null;
      // A copy: what arrived belongs to the connection, and the note may be played again much later.
      if (note) this.host.heard(note.who, note.codec, note.sound.slice());
    };
    link.onClose = (why) => this.linkClosed(link, why);
  }

  private linkClosed(link: Wire, why: Ended): void {
    if (this.link !== link) return;
    this.link = null;
    // 'moved' has been said in so many words. After a game the table has nothing more to say.
    if (why === 'moved' || this.game?.over) return;
    void this.recover();
  }

  /**
   * The connection to the table is gone. Connect again: the server knows the
   * player, and gives them their seat back, or their place in the waiting room.
   */
  private async recover(): Promise<void> {
    const at = this.at;
    if (this.recovering) return;
    if (!at) return this.cut('lost');
    this.recovering = true;
    if (this.game) {
      this.game.hold();
      this.host.stalled();
    } else if (!this.resuming) this.host.waiting('again');
    const turn = this.flow;
    for (const pause of RECOVER_PAUSES_MS) {
      if (pause) await sleep(pause);
      if (turn !== this.flow) return;
      try {
        const link = await this.deps.open(at, this.deps.who(), REACH_MS);
        // The player may have left while this was going on.
        if (turn !== this.flow) return link.close(false);
        this.recovering = false;
        return this.attach(link);
      } catch {
        /* not yet; try again */
      }
    }
    if (turn !== this.flow) return;
    this.recovering = false;
    this.cut('lost');
  }

  // ------------------------------------------------- what the server says

  private fromServer(link: Wire, msg: ServerMsg): void {
    if (this.link !== link) return;
    const mode = this.mode;
    switch (msg.t) {
      case 'lobby':
        return this.inLobby(msg.lobby);
      case 'start':
        return this.started(link, msg);
      case 'reveal':
        this.fair = { ...this.fair, seed: Number(msg.seed), salt: String(msg.salt) };
        return this.host.revealed();
      case 'score': {
        const group = parseGroup(msg.group);
        if (group?.members.some((member) => member.pid === this.deps.me())) this.host.scores(keepGroup(group));
        return;
      }
      case 'stats':
        if (msg.family === 'ludo' || msg.family === 'snakes') noteCounted(msg.family, msg.standing, msg.friends);
        return this.host.counted();
      case 'alone': {
        if (mode?.kind !== 'anyone') return;
        this.leave();
        return this.host.alone(mode.format);
      }
      case 'full':
        // No seat at this table. For a game with anyone that only means: another table.
        if (this.game || this.resuming) return this.missed();
        if (mode?.kind === 'anyone') return mode.tries < MATCH_TRIES ? void this.anyone(mode.format, mode.tries + 1) : this.fail('noGame');
        return this.fail(mode?.kind === 'group' ? 'groupBusy' : 'roomFull');
      case 'gone':
        if (this.game || this.resuming) return this.missed();
        return this.fail(mode?.kind === 'group' ? 'noGroup' : 'noRoom');
      case 'old':
        return this.fail('old');
      case 'moved':
        return this.fail('moved');
      case 'busy':
        // Too much was asked of the server from this address. Trying again at once would only make it worse.
        if (this.game || this.resuming) return this.cut('lost');
        return this.fail('busy');
      case 'about': {
        const seat = Number(msg.seat);
        const about = cleanAbout(msg.about);
        this.abouts.set(seat, about);
        const waiting = this.asking.get(seat) ?? [];
        this.asking.delete(seat);
        for (const answer of waiting) answer(about);
        return;
      }
      case 'voice':
        return this.host.voiceOff(Number(msg.off) || 0);
      case 'due':
        // In a waiting room for a game with anyone, what is due is the start of the game.
        if (!this.game) return this.startDue(Number(msg.due) || 0);
        return this.game.fromServer(msg);
      default:
        this.game?.fromServer(msg);
    }
  }

  /** The server describes the table's waiting room: on arriving, and whenever somebody comes or goes or the game is changed. */
  private inLobby(lobby: LobbyInfo): void {
    this.lobbyInfo = lobby;
    this.at = String(lobby.at);
    this.resuming = false;
    if (lobby.kind === 'group') {
      const group = parseGroup(lobby.group);
      if (group?.members.some((member) => member.pid === this.deps.me())) keepGroup(group);
    }
    // After a game the result stays on show; the room is one tap away.
    if (this.game?.over) return;
    if (this.game) {
      // Back in the waiting room while this phone still shows a game: the game ended while it was away.
      this.game = null;
      save(LIVE, null);
      this.host.clear();
      this.host.ended();
    }
    this.showLobby();
  }

  private showLobby(): void {
    const lobby = this.lobbyInfo;
    if (!lobby) return;
    if (lobby.kind !== 'open') return this.host.room(lobby);
    if (this.mode?.kind !== 'anyone') return;
    if (lobby.waitMs != null) this.startDue(lobby.waitMs);
    this.host.seeking(this.mode.format, lobby);
  }

  /**
   * The table starts with whoever is there once the wait is over, and it is a
   * phone that tells it so: the server keeps no clock running. Each phone
   * waits a little longer than the one before, so one of them speaks.
   */
  private startDue(ms: number): void {
    clearTimeout(this.timer);
    const place = this.lobbyInfo?.you ?? 0;
    this.timer = setTimeout(() => this.link?.send({ t: 'tick' }), ms + TICK_MARGIN_MS + place * TICK_STAGGER_MS);
  }

  /** The game starts, or this phone is back in one that is under way. */
  private started(link: Wire, msg: StartMsg): void {
    clearTimeout(this.timer);
    const resumed = msg.resumed === true;
    this.forgetAbouts();
    this.base = resumed ? { state: msg.state, drawn: Number(msg.drawn) || 0 } : null;
    this.fair = { commit: String(msg.commit) };
    const parsed = parseGroup(msg.group);
    const group = parsed?.members.some((member) => member.pid === this.deps.me()) ? keepGroup(parsed, false) : null;
    const board = isFormat(msg.board) ? msg.board : null;
    const seats = seatsOf(msg);
    // The server will count this game if it is against people. Until it says how, this phone's copy of the record is behind.
    if (seats.some((seat) => seat.owner === 'remote')) noteGameOn();
    const host = Number.isInteger(msg.host) ? Number(msg.host) : null;
    this.game = this.host.started({ link, state: msg.state, you: msg.you, seats, resumed, group, board, host });
    this.recovering = this.resuming = false;
    if (this.at && this.mode) save(LIVE, { at: this.at, mode: this.mode, time: Date.now() } satisfies Live);
  }

  // ------------------------------------------------------------ giving up

  private fail(problem: Problem): void {
    this.leave();
    this.host.failed(problem);
  }

  /** The game this phone came back for is no longer there for it. */
  private missed(): void {
    if (!this.resuming) return this.cut('late');
    // Opening the app long after is not a surprise worth a screen of its own.
    this.leave();
    this.host.menu(true);
  }

  private cut(reason: 'lost' | 'late'): void {
    this.leave();
    this.host.cut(reason);
  }
}
