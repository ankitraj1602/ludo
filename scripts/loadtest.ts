// Many scripted phones playing at once against a running game server, to see
// what it does under load and what a game costs.
//
//   npm run server                 (in one terminal)
//   npm run loadtest               (in another)
//   npm run loadtest -- --duels 300 --rooms 100 --rate 40
//   npm run loadtest -- wss://your-server --duels 10 --rooms 4 --rate 1
//   npm run loadtest -- --voice 1  (every phone also sends a voice note as its game starts)
//
// A duel is two phones sent to the same table by matchmaking, playing a quick
// game of Ludo to its end. A room is two friends: one makes it, the other
// joins by its number, and they play the short Snakes & Ladders board.
//
// It measures what a phone can measure: how long connecting takes, how long
// until the game starts, how long a move takes to come back from the server,
// and how many messages a game is. From those counts and Cloudflare's price
// list it works out what a game costs (see `cost` below for what is measured
// and what is assumed).
//
// Against the server on this computer the abuse limits are off and it is the
// code that is measured. A real server counts what one address asks of it
// (server/src/guard.ts), and all of this comes from one address: keep --rate
// at 1 or below there, or it will, rightly, be refused.

import { randomBytes } from 'node:crypto';
import type { Action } from '../src/engine/game';
import { type AnyState, hasLeft, inTeams, isSnakes, seatOnTurn } from '../src/engine/play';
import { verifyGame } from '../src/fair';
import {
  type ClientMsg,
  PONG,
  PROTOCOL,
  packVoice,
  type ServerMsg,
  type Settings,
  type StartMsg,
  unpackVoice,
  VOICE_TO,
} from '../src/table/protocol';

const args = process.argv.slice(2);
const flag = (name: string, fallback: number): number => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? Number(args[at + 1]) : fallback;
};
const SERVER = (args.find((a) => /^wss?:\/\//.test(a)) ?? 'ws://localhost:8787').replace(/\/+$/, '');
const LOCAL = /\/\/(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(`${SERVER}/`);
const DUELS = flag('duels', 100);
const ROOMS = flag('rooms', 30);
/** New phones a second. */
const RATE = flag('rate', LOCAL ? 40 : 1);
/** A real server cuts a connection that sends faster than a person could; there each move waits this long. */
const PACE_MS = flag('pace', LOCAL ? 0 : 150);
/** A phone that has not finished its game after this long has failed. */
const GIVE_UP_MS = flag('timeout', 300) * 1000;
/** 1: every phone sends a voice note as its game starts. The games here are over before a phone may send a second. */
const VOICE = flag('voice', 0) > 0;
/** Five seconds of speech as the app records it. */
const VOICE_BYTES = 10_000;
/** One phone in this many replays its whole game from the seed, as the app does, to check the dice. */
const VERIFY_EVERY = 5;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const TICK_MARGIN_MS = 300;

type Outcome = 'played' | 'alone' | 'failed';

class Phone {
  readonly key = randomBytes(32).toString('hex');
  outcome: Outcome = 'failed';
  why = '';
  connectMs: number[] = [];
  /** From asking for a game to its first position. */
  startMs = 0;
  /** From sending a move to hearing what came of it. */
  moveMs: number[] = [];
  sent = 0;
  received = 0;
  bytes = 0;
  connections = 0;
  /** Voice notes sent, and the ones that arrived from the other phone whole. */
  spoke = 0;
  heard = 0;
  diceChecked: boolean | null = null;
  lobbyCode = '';

  private ws!: WebSocket;
  private start: StartMsg | null = null;
  private state: AnyState | null = null;
  private log: Action[] = [];
  private actedAt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private done: (() => void) | null = null;
  private asked = 0;
  private retries = 0;
  private reveal: { seed: number; salt: string } | null = null;
  /** Called with what the server says, for whoever is steering this phone through a room. */
  onMessage: (msg: ServerMsg) => void = () => {};

  constructor(
    readonly name: string,
    private verify: boolean,
  ) {}

  /** Connect to a table and stay until the game there is over, or it is clear there will be none. */
  play(path: string): Promise<void> {
    this.asked = performance.now();
    return new Promise<void>((resolve) => {
      const giveUp = setTimeout(() => this.finish('failed', `no result after ${GIVE_UP_MS / 1000} s`), GIVE_UP_MS);
      this.done = () => {
        clearTimeout(giveUp);
        clearTimeout(this.timer);
        resolve();
      };
      this.connect(path);
    });
  }

  private connect(path: string): void {
    const began = performance.now();
    this.connections++;
    const ws = new WebSocket(`${SERVER}/${path}`);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.onopen = () => {
      this.connectMs.push(performance.now() - began);
      this.say({ t: 'hello', v: PROTOCOL, key: this.key, name: this.name });
    };
    ws.onerror = () => {
      if (this.ws === ws) this.finish('failed', `could not connect to ${path}`);
    };
    ws.onclose = (e) => {
      if (this.ws === ws && this.done)
        this.finish(this.reveal ? 'played' : 'failed', this.reveal ? '' : `closed with ${e.code} before the end`);
    };
    ws.onmessage = (e) => {
      if (this.ws !== ws) return;
      if (typeof e.data !== 'string') {
        // The only thing that is not text is a voice note.
        const note = unpackVoice(e.data as ArrayBuffer);
        if (note?.sound.byteLength === VOICE_BYTES) this.heard++;
        return;
      }
      const data = e.data;
      if (data === PONG) return;
      this.received++;
      this.bytes += data.length;
      void this.take(JSON.parse(data) as ServerMsg, path);
    };
  }

  say(msg: ClientMsg): void {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    this.sent++;
    this.ws.send(JSON.stringify(msg));
  }

  /** Send a voice note to the table. To the server it is one more message. */
  private speak(): void {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    this.sent++;
    this.spoke++;
    this.ws.send(packVoice(new Uint8Array(VOICE_BYTES), VOICE_TO.all, 0));
  }

  private async take(msg: ServerMsg, path: string): Promise<void> {
    this.onMessage(msg);
    switch (msg.t) {
      case 'lobby':
        this.lobbyCode = msg.lobby.code ?? '';
        if (msg.lobby.waitMs != null) this.tickIn(msg.lobby.waitMs);
        return;
      case 'due':
        return this.tickIn(msg.due);
      case 'start':
        if (!this.startMs) this.startMs = performance.now() - this.asked;
        this.start = msg;
        this.state = msg.state;
        this.log = [];
        if (VOICE && !msg.resumed && !this.spoke) this.speak();
        return this.move();
      case 'update':
        if (this.actedAt) {
          this.moveMs.push(performance.now() - this.actedAt);
          this.actedAt = 0;
        }
        this.state = msg.state;
        for (const e of msg.events) {
          if (e.type === 'roll') this.log.push({ type: 'roll' });
          else if (e.type === 'move' && !e.dash) this.log.push({ type: 'move', token: e.token });
          else if (e.type === 'leave') this.log.push({ type: 'leave', seat: e.seat });
        }
        return this.move();
      case 'reveal': {
        this.reveal = { seed: msg.seed, salt: msg.salt };
        if (this.verify) this.diceChecked = await this.diceHold();
        // A game with strangers is followed by the player's record, and then the table closes by itself.
        if (!this.start?.board) this.finish('played');
        else this.timer = setTimeout(() => this.finish('played'), 4000);
        return;
      }
      case 'stats':
        return this.finish('played');
      case 'alone':
        return this.finish('alone');
      case 'full':
        // As the app does: another table, a few times.
        if (path.startsWith('play/') && this.retries++ < 3) return this.connect(path);
        return this.finish('failed', 'no seat');
      case 'gone':
      case 'old':
      case 'busy':
      case 'moved':
        return this.finish('failed', `the server said "${msg.t}"`);
    }
  }

  /** Say that something is due, a moment after it is, as the app does. */
  private tickIn(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.say({ t: 'tick' }), ms + TICK_MARGIN_MS + Math.random() * 300);
  }

  private async move(): Promise<void> {
    const { state, start } = this;
    if (!state || !start || state.phase === 'over' || seatOnTurn(state) !== start.you || hasLeft(state, start.you)) return;
    if (PACE_MS) await sleep(PACE_MS);
    if (this.state !== state) return;
    this.actedAt = performance.now();
    this.say({ t: 'act', action: state.phase === 'roll' || isSnakes(state) ? { type: 'roll' } : { type: 'move', token: state.legal[0] } });
  }

  private async diceHold(): Promise<boolean> {
    const { start, state, reveal } = this;
    if (!start || !state || !reveal) return false;
    const setup = { mode: state.mode, seats: state.players.map((p) => p.seat), teams: inTeams(state) };
    return verifyGame(setup, start.commit, reveal.seed, reveal.salt, this.log, state, null).catch(() => false);
  }

  private finish(outcome: Outcome, why = ''): void {
    const done = this.done;
    if (!done) return;
    this.done = null;
    this.outcome = outcome;
    this.why = why;
    try {
      if (this.ws.readyState === WebSocket.OPEN) this.say({ t: 'bye' });
      this.ws.close();
    } catch {
      /* already closed */
    }
    done();
  }
}

/** Two friends: one makes a room, the other joins by its number, and the first starts the short Snakes & Ladders board. */
async function room(n: number, phones: Phone[]): Promise<void> {
  const host = new Phone(`Host${n}`, n % VERIFY_EVERY === 0);
  const guest = new Phone(`Guest${n}`, false);
  phones.push(host, guest);
  const settings: Settings = { mode: 'sprint', count: 2, teams: false, level: 'easy' };
  let joined = false;
  let started = false;
  let guestGame: Promise<void> | null = null;
  host.onMessage = (msg) => {
    if (msg.t !== 'lobby') return;
    if (!joined) {
      joined = true;
      guestGame = guest.play(`room/${msg.lobby.code}`);
    } else if (!started && msg.lobby.names.length === 2) {
      started = true;
      host.say({ t: 'set', settings });
      host.say({ t: 'start' });
    }
  };
  await host.play('room');
  await guestGame;
}

const pct = (values: number[], p: number): number => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
};
const ms = (n: number): string => `${n < 10 ? n.toFixed(1) : Math.round(n)} ms`.padStart(9);
const line = (what: string, values: number[]): void =>
  console.log(
    `  ${what.padEnd(26)} half under ${ms(pct(values, 50))}   95 in 100 under ${ms(pct(values, 95))}   99 in 100 under ${ms(pct(values, 99))}   slowest ${ms(Math.max(0, ...values))}`,
  );

/** What the server does for one game beside answering messages, read off its code (server/src/room.ts, matchmaker.ts). */
interface Work {
  /** Calls from one object to another, each billed as a request. */
  calls: number;
  /** Rows written to the objects' own storage whatever the game's length (an alarm set counts as one). */
  rows: number;
  /** Rows written to the database. */
  databaseRows: number;
}
/**
 * A duel: matchmaking is asked once for each phone and told once that the table has closed, and notes the table
 * opening, the second place given out and the closing; the table is stored at the start and removed at the end; two records.
 */
const DUEL: Work = { calls: 3, rows: 5, databaseRows: 2 };
/**
 * A room: the group's own room is told of the start and of the result, and each time writes the group and the day it
 * would lapse; two records, and one row for the two friends between them (the first time they meet, one more for its index).
 */
const ROOM: Work = { calls: 2, rows: 9, databaseRows: 3 };
/** A game here is over in seconds. Real ones last about this long, and the table is stored once for every minute of it. */
const GAME_MINUTES = 8;
/** How long the server works on one message. Cloudflare's own example figure; its dashboard has the real one. */
const ACTIVE_MS = 10;
/** Dollars for a million, beyond what the paid plan's 5 dollars a month include. Cloudflare's price pages, read on 11 December 2026. */
const PRICE = { workerRequest: 0.3, objectRequest: 0.15, gbSecond: 12.5, rowWritten: 1.0 };
const INCLUDED = { workerRequests: 10e6, objectRequests: 1e6, gbSeconds: 400_000, rowsWritten: 50e6 };

/**
 * What a game costs on Cloudflare.
 *
 * Measured here: connections and messages for a game. Read off the code: the
 * calls and rows in `Work`. Assumed: ACTIVE_MS and GAME_MINUTES. A table is
 * billed for time only while it is handling a message: between messages it is
 * idle and can hibernate (it sets no timers and uses the hibernating kind of
 * connection), which Cloudflare does not charge for.
 */
function cost(kind: string, games: number, phones: Phone[], work: Work): void {
  if (!games) return;
  const per = (pick: (p: Phone) => number) => phones.reduce((sum, p) => sum + pick(p), 0) / games;
  const connections = per((p) => p.connections);
  const sent = per((p) => p.sent);
  // Each connection is one request to the Worker and one to the table. Messages in are billed as one request for every twenty.
  const objectRequests = connections + work.calls + sent / 20;
  const gbSeconds = (sent + connections + work.calls) * (ACTIVE_MS / 1000) * 0.128;
  const rows = work.rows + GAME_MINUTES;
  const perMillionGames =
    connections * PRICE.workerRequest +
    objectRequests * PRICE.objectRequest +
    gbSeconds * PRICE.gbSecond +
    (rows + work.databaseRows) * PRICE.rowWritten;
  // How many games a month the paid plan's 5 dollars cover, by whichever allowance runs out first.
  const covered = Math.min(
    INCLUDED.workerRequests / connections,
    INCLUDED.objectRequests / objectRequests,
    INCLUDED.gbSeconds / gbSeconds,
    INCLUDED.rowsWritten / rows,
  );
  console.log(
    `  ${kind.padEnd(6)} ${connections.toFixed(1)} connections and ${Math.round(sent)} messages in: ${objectRequests.toFixed(1)} billed requests, ${rows + work.databaseRows} rows written, ${gbSeconds.toFixed(2)} GB-s`,
  );
  console.log(
    `  ${''.padEnd(6)} $${perMillionGames.toFixed(2)} for a million games beyond the first ${(Math.floor(covered / 1000) * 1000).toLocaleString('en')} a month, which the plan's 5 dollars cover`,
  );
}

async function main(): Promise<void> {
  console.log(`Server: ${SERVER}`);
  console.log(
    `${DUELS} duels and ${ROOMS} rooms, ${2 * (DUELS + ROOMS)} phones, ${RATE} new phones a second${PACE_MS ? `, ${PACE_MS} ms a move` : ''}\n`,
  );
  const health = await fetch(`${SERVER.replace(/^ws/, 'http')}/health`)
    .then((r) => r.json() as Promise<{ protocol?: number }>)
    .catch(() => null);
  if (health?.protocol !== PROTOCOL) throw new Error(`No server of this version at ${SERVER}`);

  const duelPhones: Phone[] = [];
  const roomPhones: Phone[] = [];
  const running: Promise<void>[] = [];
  const began = performance.now();
  // Duels and rooms are started in turn, evenly, so that both kinds are under way together.
  const plan = [...Array.from({ length: DUELS * 2 }, () => 'duel' as const), ...Array.from({ length: ROOMS }, () => 'room' as const)];
  plan.sort((a, b) => (a === b ? 0 : Math.random() - 0.5));
  let rooms = 0;
  let live = 0;
  let most = 0;
  for (const [i, kind] of plan.entries()) {
    const track = (game: Promise<void>, phones: number) => {
      live += phones;
      most = Math.max(most, live);
      running.push(game.finally(() => (live -= phones)));
    };
    if (kind === 'duel') {
      const phone = new Phone(`P${i}`, i % VERIFY_EVERY === 0);
      duelPhones.push(phone);
      track(phone.play('play/duel'), 1);
    } else track(room(rooms++, roomPhones), 2);
    await sleep((kind === 'room' ? 2000 : 1000) / RATE);
  }
  await Promise.all(running);
  const seconds = (performance.now() - began) / 1000;

  const all = [...duelPhones, ...roomPhones];
  const count = (phones: Phone[], outcome: Outcome) => phones.filter((p) => p.outcome === outcome).length;
  const failed = all.filter((p) => p.outcome === 'failed');
  const checked = all.filter((p) => p.diceChecked !== null);
  const moves = all.flatMap((p) => p.moveMs);
  console.log(`Done in ${Math.round(seconds)} s. Most phones connected at once: ${most}.\n`);
  console.log(
    `  Duels   ${count(duelPhones, 'played') / 2} played to the end, ${count(duelPhones, 'alone')} phones found nobody, ${count(duelPhones, 'failed')} phones failed`,
  );
  console.log(`  Rooms   ${count(roomPhones, 'played') / 2} played to the end, ${count(roomPhones, 'failed')} phones failed`);
  console.log(`  Dice    ${checked.filter((p) => p.diceChecked).length} of ${checked.length} games replayed from their seed check out`);
  console.log(`  Moves   ${moves.length.toLocaleString('en')} in all, ${Math.round(moves.length / seconds)} a second on average`);
  // Every game here has two phones, so a voice note that was sent has one phone to arrive at.
  const spoken = all.reduce((sum, p) => sum + p.spoke, 0);
  const heard = all.reduce((sum, p) => sum + p.heard, 0);
  if (VOICE) console.log(`  Voice   ${spoken} voice notes of ${VOICE_BYTES / 1000} kB sent, ${heard} arrived at the other phone`);
  console.log('');
  line(
    'Connecting',
    all.flatMap((p) => p.connectMs),
  );
  line(
    'Until the game starts',
    all.filter((p) => p.startMs).map((p) => p.startMs),
  );
  line('A move, there and back', moves);

  console.log(
    `\nWhat a game costs, taking it to last ${GAME_MINUTES} minutes (see \`cost\` in this script for what is measured and what is assumed):`,
  );
  const duelsPlayed = duelPhones.filter((p) => p.outcome === 'played');
  const roomsPlayed = roomPhones.filter((p) => p.outcome === 'played');
  cost('Duel', duelsPlayed.length / 2, duelsPlayed, DUEL);
  cost('Room', roomsPlayed.length / 2, roomsPlayed, ROOM);

  const reasons = new Map<string, number>();
  for (const p of failed) reasons.set(p.why, (reasons.get(p.why) ?? 0) + 1);
  if (failed.length) {
    console.log(`\n${failed.length} phones failed:`);
    for (const [why, n] of reasons) console.log(`  ${n} × ${why}`);
  }
  const bad = failed.length > 0 || checked.some((p) => !p.diceChecked) || heard !== spoken;
  console.log(
    bad
      ? '\nNot clean: see above.'
      : `\nClean: every phone finished its game, and every game checked was fair${VOICE ? ', and every voice note arrived' : ''}.`,
  );
  process.exit(bad ? 1 : 0);
}

void main().catch((err) => {
  console.error((err as Error).message);
  process.exit(1);
});
