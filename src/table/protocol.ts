// What the app and the game server say to each other.
//
// A phone opens one connection to a table and keeps it for as long as it is
// there: in the waiting room, through the game, and for the next game if the
// same people play again. Everything is JSON, one message per frame, with two
// exceptions. The heartbeat: the phone sends the text "ping" and gets "pong"
// straight back. And a voice note, which is the only binary frame there is
// (see VOICE below).

import { LEVEL_IDS, type Level } from '../ai/bots';
import type { BotId } from '../ai/cast';
import type { Action } from '../engine/game';
import { canTeam, MAX_PLAYERS } from '../engine/game';
import { type AnyEvent, type AnyState, isPlay, type PlayId } from '../engine/play';
import { isTrack } from '../engine/snakes';
import type { FormatId } from '../matchmaking/protocol';

/** Raised whenever a message changes shape, so an old app is told to update instead of misbehaving. */
export const PROTOCOL = 3;

export const PING = 'ping';
export const PONG = 'pong';

/**
 * Room codes are digits only: anyone can read one out and type it, whatever
 * language or script they read, and the phone can show its number pad.
 */
export const CODE_LENGTH = 6;
export const cleanCode = (raw: string): string => raw.replace(/\D/g, '').slice(0, CODE_LENGTH);

export const NAME_LENGTH = 14;
export const cleanName = (raw: unknown): string =>
  String(raw ?? '')
    .replace(/\p{Cc}/gu, '')
    .trim()
    .slice(0, NAME_LENGTH) || 'Player';

/**
 * The pictures a player can choose for themselves (drawn in src/ui/art/people.ts). What travels is the name of
 * one of these and never a picture, so there is nothing to look out for in what players show each other.
 */
export const FACE_IDS = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10', 'p11', 'p12', 'p13', 'p14', 'p15', 'p16'] as const;
export type FaceId = (typeof FACE_IDS)[number];
/** The picture a player chose, or undefined: for none, and for one that a newer app has and this one does not. */
export const cleanFace = (raw: unknown): FaceId | undefined => FACE_IDS.find((id) => id === raw);

/** A player's key is made on their phone and never shown. Who they are to everyone else is a hash of it. */
const KEY = /^[a-f0-9]{48,64}$/;
export const isKey = (value: unknown): value is string => typeof value === 'string' && KEY.test(value);
export const PID_LENGTH = 32;
/** What the key is hashed with to give the player's id. The app and the server must agree on it. */
export const pidText = (key: string): string => `ludo-nova:player:${key}`;

/**
 * Moving to another phone: the old phone is shown a number, the new one is given it (see server/src/player.ts).
 * Digits only, like a room's number, and longer: this number opens a player's records, not a game.
 */
export const MOVE_LENGTH = 8;
export const cleanMoveCode = (raw: string): string => raw.replace(/\D/g, '').slice(0, MOVE_LENGTH);
/** How long the number is good for. */
export const MOVE_MS = 10 * 60_000;
/** What is moved is the player's key, name and records: a few kilobytes. More than this is not that. */
export const MOVE_MOST = 24 * 1024;

// ------------------------------------------------------------ voice notes
//
// A voice note is a few seconds of speech from one player to the table. It
// travels as one binary frame: three bytes, then the sound exactly as the
// phone recorded it. The server reads the three bytes, passes the frame on
// to the phones that are to hear it, and keeps nothing.
//
//   from a phone:  [VOICE, to,   codec, sound...]   to: one of VOICE_TO
//   to a phone:    [VOICE, seat, codec, sound...]   seat: who is speaking

/** The first byte of a voice note's frame. */
export const VOICE = 1;
export const VOICE_HEAD = 3;
/** Who a voice note is for: everyone at the table, or in a game in teams the sender's own side. */
export const VOICE_TO = { all: 0, team: 1 } as const;
/** What the sound is recorded as, by the number that stands for it in the frame. Phones differ in what they can record. */
export const VOICE_CODECS = ['audio/webm;codecs=opus', 'audio/mp4'] as const;
/** The longest a voice note may be. */
export const VOICE_MS = 5000;
/** Five seconds of speech as the app records it is some ten kilobytes. Anything much larger is not that. */
export const VOICE_MOST = 48 * 1024;
/** After a voice note its sender waits this long before the next. */
export const VOICE_REST_MS = 15_000;

/** The frame a phone sends: the sound, who it is for and what it was recorded as. */
export function packVoice(sound: Uint8Array, to: number, codec: number): Uint8Array<ArrayBuffer> {
  const frame = new Uint8Array(VOICE_HEAD + sound.byteLength);
  frame.set([VOICE, to, codec]);
  frame.set(sound, VOICE_HEAD);
  return frame;
}

/** A voice note's frame taken apart, or null if it is not one. `who` is the frame's second byte: who it is for, or who is speaking. */
export function unpackVoice(frame: ArrayBuffer): { who: number; codec: number; sound: Uint8Array } | null {
  const size = frame.byteLength - VOICE_HEAD;
  if (size <= 0 || size > VOICE_MOST) return null;
  const [kind, who, codec] = new Uint8Array(frame, 0, VOICE_HEAD);
  if (kind !== VOICE || codec >= VOICE_CODECS.length) return null;
  return { who, codec, sound: new Uint8Array(frame, VOICE_HEAD) };
}

const LEVELS: readonly string[] = LEVEL_IDS;

/** The computer players that fill a room's empty seats, in order. */
export const ROOM_BOTS: readonly BotId[] = ['prof', 'rocky', 'dadi', 'mei', 'captain'];

/** Whether a person's phone is connected: fine, lost and expected back, or away with a computer player covering. */
export type Link = 'ok' | 'lost' | 'cover';

/** Where a table comes from: matchmaking among strangers, a room with a number, or the room of a saved group. */
export type Kind = 'open' | 'room' | 'group';

/** How a table is set up. Whoever made the room chooses; in a game with strangers the format decides. */
export interface Settings {
  /** The game: one of Ludo's, or one of the Snakes & Ladders boards. */
  mode: PlayId;
  /** Seats at the table. Computer players take those the people leave over. */
  count: number;
  /** Ludo only. */
  teams: boolean;
  /** How well the computer players in the empty seats play. In Snakes & Ladders there is nothing to play well. */
  level: Level;
}

/** Settings that came from a phone, made safe to use. */
export function cleanSettings(raw: unknown, least = 2): Settings {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const count = Number.isInteger(r.count) ? Math.min(MAX_PLAYERS, Math.max(2, least, r.count as number)) : Math.max(4, least);
  const mode = isPlay(r.mode) ? r.mode : 'classic';
  return {
    mode,
    count,
    teams: r.teams === true && canTeam(count) && !isTrack(mode),
    level: LEVELS.includes(r.level as string) ? (r.level as Level) : 'pro',
  };
}

export interface Member {
  pid: string;
  name: string;
}

/** Games played and games won. */
export type Cell = [games: number, wins: number];

/** A saved group of friends and its scoreboard, as the server keeps it and sends it. */
export interface GroupWire {
  id: string;
  members: Member[];
  table: Settings;
  /** By player id. */
  score: Record<string, Cell>;
}

/** A count kept on the phone for games against the computer. */
export interface Tally {
  games: number;
  wins: number;
  streak: number;
  best: number;
}

/**
 * The two games are counted apart: Ludo is won, Snakes & Ladders is drawn by
 * lot, and a record that mixed them would say nothing about either.
 */
export type Family = 'ludo' | 'snakes';
export const FAMILIES: readonly Family[] = ['ludo', 'snakes'];
export const familyOf = (mode: PlayId): Family => (isTrack(mode) ? 'snakes' : 'ludo');

/** The tables a record is broken down by: how many seats, or a game in teams whatever its size. */
export const TABLE_KEYS = ['2', '3', '4', '5', '6', 'teams'] as const;
export type TableKey = (typeof TABLE_KEYS)[number];
export const tableKey = (seats: number, teams: boolean): TableKey =>
  teams ? 'teams' : (String(Math.min(MAX_PLAYERS, Math.max(2, seats))) as TableKey);

/**
 * A player's record in one of the two games, against people on other phones:
 * strangers and friends. Games against the computer and games on one shared
 * phone are not in it. Kept by the server, one row for each player and game.
 */
export interface Standing {
  played: number;
  won: number;
  /** Wins in a row up to now, and the longest such run. */
  streak: number;
  best: number;
  /** The same games, by who they were with... */
  anyone: Cell;
  friends: Cell;
  /** ...and by the table they were played at. Each adds up to `played` and `won`. */
  table: Record<TableKey, Cell>;
}

/**
 * What anybody at a table may know about a person at it: games played against
 * people and games won, in each of the two games. No more of a record than
 * this is shown to others.
 */
export type About = Record<Family, Cell>;

/** Games two people played in the same room: how many, and how many each won when the other did not. */
export type Versus = [together: number, mine: number, theirs: number];

/** One friend, as the player they are a friend of sees them. */
export interface FriendRecord {
  pid: string;
  name: string;
  ludo: Versus;
  snakes: Versus;
  /** When they last played together. */
  at: number;
}

/** A phone keeps this many friends, the ones played with most recently. */
export const MOST_FRIENDS = 30;

export interface PublicSeat {
  seat: number;
  name: string;
  kind: 'human' | 'bot';
  /** For a person: the picture they chose for themselves, if they did. */
  face?: FaceId;
  /** For a computer player: which member of the cast it is and its level. */
  bot?: string;
  level?: string;
  link?: Link;
  /** In a game among friends: who the person is, for the group's scoreboard. */
  pid?: string;
  /**
   * In a game with strangers: a mark for this person that is given to the phone this is sent to, and to no
   * other. It is the same whenever the two meet, so a phone can keep somebody muted from one game to the next,
   * and it says nothing to anybody else: every phone is given a different mark for the same person.
   */
  tag?: string;
}

/** What a stranger's mark is a hash of: who it is given to, and who it stands for. */
export const tagText = (viewer: string, pid: string): string => `ludo-nova:tag:${viewer}:${pid}`;
export const TAG_LENGTH = 24;

export interface LobbyInfo {
  kind: Kind;
  /** Where on the server this table is, for coming back to it after losing the connection: `room/123456`, say. */
  at: string;
  settings: Settings;
  /** The people in the room, in the order they will be seated. */
  names: string[];
  /** The pictures they chose, in the same order. */
  faces?: (FaceId | null)[];
  /** Which of them the phone this is sent to is. */
  you: number;
  /** This phone made the room, or took it over: it chooses the game and starts it. */
  owner: boolean;
  /** A room with a number: the number. */
  code?: string;
  /** The room of a saved group: the group, and the members who have not come in yet. */
  group?: GroupWire;
  missing?: string[];
  /** A table of strangers: how long until it starts with whoever is there. */
  waitMs?: number;
}

export interface StartMsg {
  t: 'start';
  seats: PublicSeat[];
  /** The position, with the dice generator hidden. */
  state: AnyState;
  /** The seat of the phone this is sent to. */
  you: number;
  /** The lock on the dice: a hash of the seed, which is shown when the game ends. */
  commit: string;
  /** Among strangers a player who goes is out of the game; among friends a computer player covers for them. */
  drop: boolean;
  /** The game was already under way: this phone has come back to it. */
  resumed?: boolean;
  /** With `resumed`: how many numbers the dice generator had drawn by then, for checking the dice afterwards. */
  drawn?: number;
  /** A game with strangers: which of the player's records it counts for. */
  board?: FormatId;
  /** The saved group this game counts for. Its scores follow in a `score` message. */
  group?: GroupWire;
  /** A game among friends: the seat of whoever runs the room, who may take a player who is away out of the game. */
  host?: number;
}

export type ServerMsg =
  | { t: 'lobby'; lobby: LobbyInfo }
  | StartMsg
  /** `pause`: a computer player made this move, and should seem to think for so many milliseconds first. */
  | { t: 'update'; events: AnyEvent[]; state: AnyState; pause?: number }
  /** `host`: the seat of whoever runs the room from now on, in a game among friends. */
  | { t: 'link'; seat: number; link: Link; host?: number }
  /**
   * In so many milliseconds something is due that only happens when a phone
   * asks for it: a turn runs out, or a player who lost their connection has
   * been away too long. Any phone may send `tick` then. The server runs no
   * clock of its own, which is what lets it sleep, unpaid, between moves.
   */
  | { t: 'due'; due: number }
  | { t: 'emote'; seat: number; emoji: string }
  /**
   * The player's voice notes are switched off until `off` (milliseconds since 1970), because several people
   * reported them. Said when they try to send one, and at the moment it happens if they are at a table.
   */
  | { t: 'voice'; off: number }
  /** The game is over: the dice seed, to check every roll against the lock. */
  | { t: 'reveal'; seed: number; salt: string }
  | { t: 'score'; group: GroupWire }
  /** A game against people has been counted: the player's record in that game as it now stands, and the friends who were in it. */
  | { t: 'stats'; family: Family; standing: Standing; friends: FriendRecord[] }
  /** The answer to `about`: what may be known of the person in this seat. */
  | { t: 'about'; seat: number; about: About }
  /** Nobody else came. The phone plays its game against computer players by itself. */
  | { t: 'alone' }
  /** The table has no seat for this player: it is full, or its game has started. */
  | { t: 'full' }
  /** There is no such room, or this player's seat is no longer in the game. */
  | { t: 'gone' }
  /** The app is too old to talk to this server. */
  | { t: 'old' }
  /** The same player has connected from somewhere else, which takes over. */
  | { t: 'moved' }
  /** Too many connections from this address in a short time. Try again in a minute. */
  | { t: 'busy' };

export type ClientMsg =
  | { t: 'hello'; v: number; key: string; name: string; face?: FaceId }
  | { t: 'set'; settings: Settings }
  | { t: 'start' }
  | { t: 'act'; action: Action }
  | { t: 'emote'; emoji: string }
  | { t: 'tick' }
  /**
   * From whoever runs a room: take a friend who is away out of the game, so that the others play on without
   * the computer player that was holding the seat. They cannot come back into this game.
   */
  | { t: 'remove'; seat: number }
  /** In a game with strangers: the player in this seat sent a voice note that should not have been sent. */
  | { t: 'report'; seat: number }
  /** During a game: how many games the person in this seat has played and won. */
  | { t: 'about'; seat: number }
  /** Leaving on purpose. A connection that simply closes is a player who may come back. */
  | { t: 'bye' };

/** Close codes the server uses. Anything else is the network. */
export const CLOSE = { done: 4000, moved: 4001, bad: 4002 } as const;
