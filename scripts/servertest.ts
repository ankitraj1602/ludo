// Plays real games against a running game server, with scripted phones.
//
//   npm run server          (in one terminal)
//   npm run server:test     (in another)        or: npm run server:test -- wss://your-server
//
// The table logic has its own fast tests (src/table/table.test.ts). This checks
// what those cannot: the real connections, matchmaking, the database and the
// group scoreboard working together, and a table picking a game up again after
// the server has put it to sleep.

import { createHash, randomBytes } from 'node:crypto';
import type { Action } from '../src/engine/game';
import { type AnyState, hasLeft, inTeams, isSnakes, seatOnTurn } from '../src/engine/play';
import { verifyGame } from '../src/fair';
import {
  type ClientMsg,
  type FaceId,
  type FriendRecord,
  PID_LENGTH,
  PING,
  PONG,
  PROTOCOL,
  packVoice,
  pidText,
  type ServerMsg,
  type Standing,
  type StartMsg,
  unpackVoice,
  VOICE_MOST,
  VOICE_TO,
} from '../src/table/protocol';
import { TIMING } from '../src/table/table';

/** A phone speaks a little after the time, as the app does (src/online/client.ts): a timer can fire before the server's clock is there. */
const TICK_MARGIN = 250;

const SERVER = (process.argv[2] ?? 'ws://localhost:8787').replace(/\/+$/, '');
/**
 * A real server cuts a connection that sends faster than any phone could (MESSAGE_LIMIT in
 * wrangler.jsonc). So against one, the scripted phones take this long over each move. The server
 * on this computer has no such limit, and the games are played as fast as they will go.
 */
const PACE_MS = /\/\/(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(`${SERVER}/`) ? 0 : 150;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Ask the server something over plain HTTP, as the app does for a player's own data. */
async function ask(path: string, body?: object): Promise<{ status: number; reply: Record<string, unknown>; text: string }> {
  const response = await fetch(`${SERVER.replace(/^ws/, 'http')}/${path}`, body ? { method: 'POST', body: JSON.stringify(body) } : {});
  const text = await response.text();
  let reply: Record<string, unknown> = {};
  try {
    reply = JSON.parse(text) as Record<string, unknown>;
  } catch {
    /* not JSON: a page */
  }
  return { status: response.status, reply, text };
}

class Phone {
  readonly key: string;
  readonly pid: string;
  inbox: ServerMsg[] = [];
  closed: number | null = null;
  pongs = 0;
  start: StartMsg | null = null;
  state: AnyState | null = null;
  log: Action[] = [];
  /** The voice notes this phone was sent: who spoke, and how much sound came. */
  voices: { seat: number; size: number }[] = [];
  /** The picture its player chose. */
  face?: FaceId;
  private ws!: WebSocket;

  /** `key`: that of another phone, for the same player coming back. */
  constructor(
    readonly name: string,
    key = randomBytes(32).toString('hex'),
  ) {
    this.key = key;
    this.pid = createHash('sha256').update(pidText(key)).digest('hex').slice(0, PID_LENGTH);
  }

  connect(path: string): Promise<this> {
    this.closed = null;
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`${SERVER}/${path}`);
      ws.binaryType = 'arraybuffer';
      this.ws = ws;
      ws.onerror = () => reject(new Error(`${this.name} could not connect to ${path}`));
      // Over a real network an old connection can finish closing after the phone has connected again.
      // What it says then is not about the connection the phone has now.
      ws.onclose = (e) => {
        if (this.ws === ws) this.closed = e.code;
      };
      ws.onmessage = (e) => {
        if (this.ws !== ws) return;
        if (typeof e.data === 'string') return this.take(e.data);
        // The only thing that is not text is a voice note.
        const note = unpackVoice(e.data as ArrayBuffer);
        if (note) this.voices.push({ seat: note.who, size: note.sound.byteLength });
      };
      ws.onopen = () => {
        this.say({ t: 'hello', v: PROTOCOL, key: this.key, name: this.name, face: this.face });
        resolve(this);
      };
    });
  }

  private take(data: string): void {
    if (data === PONG) return void this.pongs++;
    const msg = JSON.parse(data) as ServerMsg;
    this.inbox.push(msg);
    if (msg.t === 'start') {
      this.start = msg;
      this.state = msg.state;
      this.log = [];
    } else if (msg.t === 'update') {
      this.state = msg.state;
      for (const e of msg.events) {
        if (e.type === 'roll') this.log.push({ type: 'roll' });
        else if (e.type === 'move' && !e.dash) this.log.push({ type: 'move', token: e.token });
        else if (e.type === 'leave') this.log.push({ type: 'leave', seat: e.seat });
      }
    }
  }

  say(msg: ClientMsg): void {
    this.ws.send(JSON.stringify(msg));
  }

  ping(): void {
    this.ws.send(PING);
  }

  /** Send a voice note: so many bytes that stand for the sound. */
  speak(size = 9000, to: number = VOICE_TO.all): void {
    this.ws.send(packVoice(new Uint8Array(size).fill(7), to, 0));
  }

  /** Cut the connection without a goodbye, as a phone that lost its signal does. */
  drop(): void {
    this.ws.close();
  }

  last<T extends ServerMsg['t']>(t: T): Extract<ServerMsg, { t: T }> | undefined {
    return this.inbox.filter((m): m is Extract<ServerMsg, { t: T }> => m.t === t).at(-1);
  }

  /** Wait for a message of one of these kinds that has not arrived yet. */
  async next<T extends ServerMsg['t']>(kinds: T[], ms = 8000): Promise<Extract<ServerMsg, { t: T }>> {
    const from = this.inbox.length;
    const until = Date.now() + ms;
    for (;;) {
      const found = this.inbox.slice(from).find((m) => (kinds as string[]).includes(m.t));
      if (found) return found as Extract<ServerMsg, { t: T }>;
      if (Date.now() > until)
        throw new Error(
          `${this.name} waited ${ms} ms for ${kinds.join(' or ')} and got ${
            this.inbox
              .slice(from)
              .map((m) => m.t)
              .join(', ') || 'nothing'
          }`,
        );
      await sleep(5);
    }
  }

  /** Wait until a message of this kind has arrived, counting those already here. */
  async have<T extends ServerMsg['t']>(t: T, ms = 8000): Promise<Extract<ServerMsg, { t: T }>> {
    return this.last(t) ?? this.next([t], ms);
  }

  get onTurn(): boolean {
    const s = this.state;
    return (
      !!s && !!this.start && this.closed === null && s.phase !== 'over' && seatOnTurn(s) === this.start.you && !hasLeft(s, this.start.you)
    );
  }

  /** Replay the game from the seed the server showed at the end, and check it gives the same board. */
  async diceHold(): Promise<boolean> {
    const reveal = this.last('reveal');
    const { start, state } = this;
    if (!reveal || !start || !state) return false;
    const setup = { mode: state.mode, seats: state.players.map((p) => p.seat), teams: inTeams(state) };
    const base = start.resumed ? { state: start.state, drawn: start.drawn ?? 0 } : null;
    return verifyGame(setup, start.commit, reveal.seed, reveal.salt, this.log, state, base);
  }
}

/** Have these phones play, each taking the first move it may, until the game is over or `stop` says so. */
async function play(phones: Phone[], stop: () => boolean = () => false): Promise<number> {
  let moves = 0;
  for (; moves < 5000 && !stop(); moves++) {
    const mover = phones.find((p) => p.onTurn);
    if (!mover) break;
    const s = mover.state!;
    // The server ends everything it sends for one move by saying what is due next, or that the game is over.
    const settled = phones.filter((p) => p.closed === null).map((p) => p.next(['due', 'reveal']));
    if (PACE_MS) await sleep(PACE_MS);
    mover.say({ t: 'act', action: s.phase === 'roll' || isSnakes(s) ? { type: 'roll' } : { type: 'move', token: s.legal[0] } });
    await Promise.all(settled);
  }
  return moves;
}

let failed = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (!ok) failed++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `  (${detail})` : ''}`);
}

async function scenario(title: string, run: () => Promise<void>): Promise<void> {
  console.log(`\n${title}`);
  try {
    await run();
  } catch (err) {
    failed++;
    console.log(`  FAIL ${(err as Error).message}`);
  }
}

async function main(): Promise<void> {
  console.log(`Server: ${SERVER}`);

  await scenario('A room with a number, two friends and two computer players', async () => {
    const asha = await new Phone('Asha').connect('room');
    const code = (await asha.have('lobby')).lobby.code!;
    check('the room has a six-digit number', /^\d{6}$/.test(code), code);
    const ravi = await new Phone('Ravi').connect(`room/${code}`);
    await ravi.have('lobby');
    asha.say({ t: 'set', settings: { mode: 'rush', count: 4, teams: false, level: 'easy' } });
    asha.say({ t: 'start' });
    const start = await ravi.have('start');
    // Over a real network the two phones do not hear of the start at the same moment.
    await asha.have('start');
    check('both are seated with two computer players', start.seats.map((s) => s.kind).join() === 'human,human,bot,bot');
    asha.ping();
    const moves = await play([asha, ravi]);
    check('the game was played to the end', asha.state?.phase === 'over', `${moves} moves by the two friends`);
    check('the dice check out on both phones', (await asha.diceHold()) && (await ravi.diceHold()));
    const score = (await ravi.have('score')).group;
    await sleep(300);
    const final = ravi.last('score')!.group.score;
    check(
      'the game is on the group scoreboard',
      final[asha.pid]?.[0] === 1 && final[ravi.pid]?.[0] === 1,
      JSON.stringify(Object.values(final)),
    );
    check('the heartbeat was answered', asha.pongs === 1);
    const [sa, sr] = [await asha.have('stats'), await ravi.have('stats')];
    check(
      'the game is in the record of each, as a game with friends at a table of four',
      sa.family === 'ludo' &&
        sa.standing.played === 1 &&
        sa.standing.friends[0] === 1 &&
        sa.standing.table['4'][0] === 1 &&
        sr.standing.played === 1,
      JSON.stringify(sa.standing),
    );
    const versus = sa.friends.find((f) => f.pid === ravi.pid);
    check(
      'and each is told how they stand against the other',
      versus?.name === 'Ravi' &&
        versus.ludo[0] === 1 &&
        versus.ludo[1] === (sr.friends[0]?.ludo[2] ?? -1) &&
        versus.ludo[1] + versus.ludo[2] <= 1,
      JSON.stringify(versus),
    );
    check('both are back in the room', asha.inbox.at(-1)?.t !== undefined && asha.closed === null && ravi.closed === null);

    // The same two, in the room of their group: no number needed, and the score carries on.
    asha.say({ t: 'bye' });
    ravi.say({ t: 'bye' });
    asha.drop();
    ravi.drop();
    await sleep(200);
    await asha.connect(`group/${score.id}`);
    const lobby = (await asha.next(['lobby'])).lobby;
    check(
      'the group has a room of its own that knows the score',
      lobby.kind === 'group' && lobby.group?.score[asha.pid]?.[0] === 1 && lobby.missing?.join() === 'Ravi',
    );
    const stranger = await new Phone('Nosy').connect(`group/${score.id}`);
    await stranger.next(['full']);
    check('somebody who is not in the group is turned away', true);
    await ravi.connect(`group/${score.id}`);
    await ravi.next(['lobby']);
    asha.say({ t: 'set', settings: { mode: 'rush', count: 2, teams: false, level: 'easy' } });
    const started = Promise.all([asha.next(['start']), ravi.next(['start'])]);
    asha.say({ t: 'start' });
    await started;
    await play([asha, ravi]);
    await sleep(300);
    const after = asha.last('score')!.group.score;
    // A computer player may have won the first game; one of these two won the second.
    const wins = (score: typeof after): number => (score[asha.pid]?.[1] ?? 0) + (score[ravi.pid]?.[1] ?? 0);
    check(
      'the second game is added to the same scoreboard',
      after[asha.pid][0] === 2 && wins(after) === wins(final) + 1,
      JSON.stringify(Object.values(after)),
    );

    // The same room, the other game: the one who runs the room picks Snakes & Ladders and they play on.
    asha.say({ t: 'set', settings: { mode: 'sprint', count: 3, teams: false, level: 'easy' } });
    const climbing = Promise.all([asha.next(['start']), ravi.next(['start'])]);
    asha.say({ t: 'start' });
    const [climb] = await climbing;
    check(
      'the room switches to Snakes & Ladders, with a computer player in the third seat',
      isSnakes(climb.state) && climb.seats.map((s) => s.kind).join() === 'human,human,bot',
    );
    const rolls = await play([asha, ravi]);
    check('it was played to the end', asha.state?.phase === 'over' && ravi.state?.phase === 'over', `${rolls} rolls by the two friends`);
    check('its dice check out on both phones', (await asha.diceHold()) && (await ravi.diceHold()));
    await sleep(300);
    check('and it is on the same scoreboard', asha.last('score')?.group.score[asha.pid]?.[0] === 3);
    await sleep(300);
    const mine = (await ask('record', { v: PROTOCOL, key: asha.key })).reply as {
      ok?: boolean;
      ludo?: Standing | null;
      snakes?: Standing | null;
      friends?: FriendRecord[];
    };
    check(
      'her record, asked for, has two games of Ludo and one of Snakes & Ladders, and Ravi as a friend',
      mine.ok === true &&
        mine.ludo?.played === 2 &&
        mine.ludo.table['4'][0] === 1 &&
        mine.ludo.table['2'][0] === 1 &&
        mine.snakes?.played === 1 &&
        mine.friends?.length === 1 &&
        mine.friends[0].pid === ravi.pid &&
        mine.friends[0].ludo[0] === 2 &&
        mine.friends[0].snakes[0] === 1,
      JSON.stringify(mine),
    );
    check('a record is not given without a key', (await ask('record', { v: PROTOCOL, key: 'me' })).status === 400);
    asha.drop();
    ravi.drop();

    const nobody = await new Phone('Lost').connect('room/000000');
    await nobody.have('gone');
    check('a number with no room behind it says so', true);
  });

  await scenario('A game with anyone: two strangers', async () => {
    const a = await new Phone('Asha').connect('play/duel');
    const first = (await a.have('lobby')).lobby;
    check('the first player waits, and is told for how long', first.kind === 'open' && (first.waitMs ?? 0) > 3000, `${first.waitMs} ms`);
    const b = await new Phone('Ravi').connect('play/duel');
    const start = await b.have('start');
    await a.have('start');
    check('the game starts as soon as the second player is there', start.drop && start.board === 'duel');
    check('strangers are not told who each other is', start.seats.every((s) => !s.pid) && !start.group);

    // One of them loses the connection and comes back to the same table.
    await play([a, b], () => a.log.length > 12);
    b.drop();
    await a.next(['link']);
    check('the other is told the connection is lost', a.last('link')?.link === 'lost');
    const told = a.next(['link']);
    await b.connect(first.at);
    const back = await b.next(['start']);
    check('coming back gives the seat and the position', back.resumed === true && back.you === start.you);
    check('the other is told they are back', (await told).link === 'ok');

    await play([a, b]);
    check('the game was played to the end', a.state?.phase === 'over');
    check('the dice check out, also on the phone that came back', (await a.diceHold()) && (await b.diceHold()));
    const [ra, rb] = [await a.have('stats'), await b.have('stats')];
    check(
      'both records were written, as a game with anyone at a table of two',
      ra.standing.played === 1 && rb.standing.played === 1 && ra.standing.won + rb.standing.won === 1 && ra.standing.anyone[0] === 1,
      `wins ${ra.standing.won} and ${rb.standing.won}`,
    );
    check('strangers are not kept track of against each other', ra.friends.length === 0 && rb.friends.length === 0);
    await sleep(300);
    check('the table closes when the game is over', a.closed === 4000 && b.closed === 4000, `${a.closed} ${b.closed}`);
    await a.connect(first.at);
    await a.next(['gone', 'full']);
    check('and there is nothing to come back to', true);

    // A second game: the record grows, and a win after a win is a run of wins.
    const winner = ra.standing.won ? a : b;
    const loser = winner === a ? b : a;
    await winner.connect('play/duel');
    await loser.connect('play/duel');
    await loser.next(['start']);
    loser.say({ t: 'bye' });
    const again = (await winner.next(['stats'])).standing;
    check(
      'leaving hands the other the game, and the record counts it',
      again.played === 2 && again.won === 2 && again.best === 2 && again.table['2'][1] === 2,
      JSON.stringify(again),
    );
    await sleep(300);
    const lost = (await ask('record', { v: PROTOCOL, key: loser.key })).reply.ludo as Standing | null;
    check('and it is a game lost for the one who left', lost?.played === 2 && lost.won === 0, JSON.stringify(lost));
  });

  await scenario('A room of friends: one goes away and is taken out of the game', async () => {
    const asha = await new Phone('Asha').connect('room');
    const code = (await asha.have('lobby')).lobby.code!;
    const ravi = await new Phone('Ravi').connect(`room/${code}`);
    const mina = await new Phone('Mina').connect(`room/${code}`);
    await mina.have('lobby');
    asha.say({ t: 'set', settings: { mode: 'rush', count: 3, teams: false, level: 'easy' } });
    const starting = Promise.all([asha, ravi, mina].map((p) => p.next(['start'])));
    asha.say({ t: 'start' });
    const [start] = await starting;
    const seatOf = (name: string): number => start.seats.find((s) => s.name === name)!.seat;
    check('everybody is told who runs the room', start.host === seatOf('Asha'));

    const told = Promise.all([asha, ravi].map((p) => p.next(['link'])));
    mina.say({ t: 'bye' });
    const [link] = await told;
    check('a friend who goes has a computer player hold the seat', link.link === 'cover' && link.seat === seatOf('Mina'));
    ravi.say({ t: 'remove', seat: seatOf('Mina') });
    await sleep(400);
    check('somebody who does not run the room cannot take them out', (asha.state?.out.length ?? 1) === 0);
    // Both phones have to hear of it before either moves again: over a real network that takes a moment.
    const heard = Promise.all([asha, ravi].map((p) => p.next(['update'])));
    asha.say({ t: 'remove', seat: seatOf('Mina') });
    await heard;
    await sleep(400);
    check(
      'the one who runs it can, and the seat is empty from then on',
      asha.state?.out.join() === String(seatOf('Mina')) && ravi.state?.out.join() === String(seatOf('Mina')),
    );
    await mina.connect(`room/${code}`);
    const answer = await mina.next(['start', 'lobby', 'gone', 'full']);
    check('they cannot come back into this game', answer.t !== 'start', answer.t);
    await play([asha, ravi]);
    check('the others play on to the end', asha.state?.phase === 'over');
    check('and the dice check out', (await asha.diceHold()) && (await ravi.diceHold()));
    await sleep(400);
    const record = (await ask('record', { v: PROTOCOL, key: mina.key })).reply.ludo as Standing | null;
    check('for the one taken out it is a game played and not won', record?.played === 1 && record.won === 0, JSON.stringify(record));
    for (const p of [asha, ravi, mina]) p.drop();
  });

  await scenario('A game with anyone: nobody else comes', async () => {
    const a = await new Phone('Alone').connect('play/table');
    const lobby = (await a.have('lobby')).lobby;
    console.log(`  waiting ${Math.round((lobby.waitMs ?? 0) / 1000)} s for the table to give up…`);
    await sleep((lobby.waitMs ?? 0) + TICK_MARGIN);
    a.say({ t: 'tick' });
    await a.next(['alone'], 3000);
    check('the player is sent to play against computer players on their own phone', true);
  });

  await scenario('Snakes & Ladders with anyone: two strangers at a table of four', async () => {
    const a = await new Phone('Asha').connect('play/snakes');
    const lobby = (await a.have('lobby')).lobby;
    check(
      'the table has four seats and says how long it waits',
      lobby.kind === 'open' && lobby.settings.count === 4 && (lobby.waitMs ?? 0) > 3000,
    );
    const b = await new Phone('Ravi').connect('play/snakes');
    await b.have('lobby');
    console.log(`  waiting ${Math.round((lobby.waitMs ?? 0) / 1000)} s for the table to start with the two who came…`);
    await sleep((lobby.waitMs ?? 0) + TICK_MARGIN);
    const starting = Promise.all([a, b].map((p) => p.next(['start'], 5000)));
    a.say({ t: 'tick' });
    const [start] = await starting;
    check(
      'it starts as Snakes & Ladders on the short board, with computer players in the two empty seats',
      isSnakes(start.state) &&
        start.state.mode === 'sprint' &&
        start.board === 'snakes' &&
        start.seats.map((s) => s.kind).join() === 'human,human,bot,bot',
      start.seats.map((s) => s.kind).join(),
    );
    check('strangers are not told who each other is', start.drop && start.seats.every((s) => !s.pid));
    const rolls = await play([a, b]);
    check('it was played to the end', a.state?.phase === 'over' && b.state?.phase === 'over', `${rolls} rolls by the two people`);
    check('the dice check out on both phones', (await a.diceHold()) && (await b.diceHold()));
    const [ra, rb] = [await a.have('stats'), await b.have('stats')];
    check(
      'it is in the Snakes & Ladders record of each, as a game with anyone',
      ra.family === 'snakes' &&
        rb.family === 'snakes' &&
        ra.standing.anyone[0] === 1 &&
        ra.standing.table['4'][0] === 1 &&
        rb.standing.played === 1,
      JSON.stringify(ra.standing),
    );
    await sleep(300);
    check('the table closes when the game is over', a.closed === 4000 && b.closed === 4000, `${a.closed} ${b.closed}`);
  });

  await scenario('What players see of each other', async () => {
    const asha = new Phone('Asha');
    asha.face = 'p5';
    const omar = new Phone('Omar');
    await asha.connect('play/duel');
    await omar.connect('play/duel');
    const start = await omar.have('start');
    const hers = start.seats.find((s) => s.name === 'Asha');
    check('the picture a player chose is on their seat', hers?.face === 'p5', String(hers?.face));
    check('and a player who chose none has none', start.seats.find((s) => s.name === 'Omar')?.face === undefined);
    const told = omar.next(['about']);
    omar.say({ t: 'about', seat: hers?.seat ?? -1 });
    const { seat, about } = await told;
    check('and whoever asks is told how many games they have played and won', seat === hers?.seat && !!about, JSON.stringify(about));
    for (const p of [asha, omar]) {
      p.say({ t: 'bye' });
      p.drop();
    }
  });

  await scenario('Voice notes among four strangers', async () => {
    const phones = [];
    for (const name of ['Asha', 'Ravi', 'Mina', 'Dev']) phones.push(await new Phone(name).connect('play/table'));
    const [a, b, c, d] = phones;
    const starts = await Promise.all(phones.map((p) => p.have('start')));
    const seat = starts[0].you;
    const heard = async (count: number) => {
      for (let i = 0; i < 300 && [b, c, d].some((p) => p.voices.length < count); i++) await sleep(10);
      return [b, c, d].map((p) => p.voices.length);
    };

    a.speak(9000);
    check('a voice note reaches everybody else at the table', (await heard(1)).join() === '1,1,1', (await heard(1)).join());
    check("with the speaker's seat on it, and all of the sound", b.voices[0]?.seat === seat && b.voices[0]?.size === 9000);
    check('and does not come back to the speaker', a.voices.length === 0);
    // Straight away again: the server holds the speaker to the wait.
    a.speak(9000);
    await sleep(400);
    check('a second one straight after is not passed on', (await heard(1)).join() === '1,1,1' && a.closed === null);

    // Three different people report the speaker.
    const told = a.next(['voice']);
    for (const p of [b, c, d]) p.say({ t: 'report', seat });
    const off = await told;
    const days = (off.off - Date.now()) / 86_400_000;
    check(
      "reported by three people, the speaker's voice notes are switched off for some days",
      days > 2 && days < 4,
      `${days.toFixed(2)} days`,
    );
    const again = a.next(['voice']);
    a.speak(9000);
    check('and a voice note they send then is answered with that', (await again).off === off.off);
    check('and passed on to nobody', (await heard(1)).join() === '1,1,1');
    // Somebody else's voice is as it was.
    b.speak(4000);
    for (let i = 0; i < 300 && a.voices.length < 1; i++) await sleep(10);
    check('while the others are heard as before', a.voices.length === 1 && a.voices[0].size === 4000);

    // The next game with strangers: they do not see the name that was reported either, and everybody else's they do.
    const back = await new Phone('Asha', a.key).connect('play/duel');
    const other = await new Phone('Omar').connect('play/duel');
    const start = await other.have('start');
    const names = start.seats.map((s) => s.name);
    check('in their next game strangers do not see the name they typed', !names.includes('Asha') && names.includes('Omar'), names.join());
    for (const p of [back, other]) {
      p.say({ t: 'bye' });
      p.drop();
    }

    // Something that is not a voice note, sent as one.
    d.speak(VOICE_MOST + 1);
    for (let i = 0; i < 300 && d.closed === null; i++) await sleep(10);
    check('a frame too large to be a voice note ends the connection that sent it', d.closed === 4002, String(d.closed));
    for (const p of [a, b, c]) p.say({ t: 'bye' });
    for (const p of [a, b, c]) p.drop();
  });

  await scenario('A table that has been asleep', async () => {
    const a = await new Phone('Asha').connect('play/duel');
    const b = await new Phone('Ravi').connect('play/duel');
    await b.have('start');
    await a.have('start');
    await play([a, b], () => a.log.length > 8);
    const mover = [a, b].find((p) => p.onTurn)!;
    const other = mover === a ? b : a;
    const wait = TIMING.strangerTurnMs + TIMING.showMs + 500;
    console.log(`  nobody moves for ${Math.round(wait / 1000)} s, long enough for the server to put the table to sleep…`);
    const before = other.log.length;
    await sleep(wait);
    // Both phones have to hear what happened before either moves again: they do not hear it at the same moment.
    const heard = Promise.all([a, b].map((p) => p.next(['due', 'reveal'])));
    other.say({ t: 'tick' });
    await heard;
    check(
      'it remembers the game, and plays the turn of the player who took too long',
      other.log.length > before && (other.state?.out.length ?? 1) === 0,
    );
    await play([a, b]);
    check('the game goes on to the end', a.state?.phase === 'over');
    check('the dice check out across the sleep', (await a.diceHold()) && (await b.diceHold()));
  });

  await scenario("A player's own data: deleting it, and taking it to another phone", async () => {
    // Three friends play in a room, which makes them a group with a scoreboard.
    const asha = await new Phone('Asha').connect('room');
    const code = (await asha.have('lobby')).lobby.code!;
    const ravi = await new Phone('Ravi').connect(`room/${code}`);
    const mina = await new Phone('Mina').connect(`room/${code}`);
    await mina.have('lobby');
    asha.say({ t: 'set', settings: { mode: 'sprint', count: 3, teams: false, level: 'easy' } });
    const starting = Promise.all([asha, ravi, mina].map((p) => p.next(['start'])));
    asha.say({ t: 'start' });
    await starting;
    await play([asha, ravi, mina]);
    await sleep(400);
    const group = asha.last('score')!.group;
    check('three friends have a group with a scoreboard', group.members.length === 3 && group.score[asha.pid]?.[0] === 1);
    for (const p of [asha, ravi, mina]) p.say({ t: 'bye' });

    // Asha also has a record in games with anyone.
    await asha.connect('play/duel');
    await ravi.connect('play/duel');
    await ravi.next(['start']);
    ravi.say({ t: 'bye' });
    check('and a record that counts games with anyone too', (await asha.next(['stats'])).standing.anyone[0] === 1);
    await sleep(300);
    const before = (await ask('record', { v: PROTOCOL, key: ravi.key })).reply.friends as FriendRecord[];
    check(
      'Ravi has her as a friend',
      before.some((f) => f.pid === asha.pid),
    );

    check('a request that is not from this version of the app is refused', (await ask('forget', { v: 0, key: asha.key })).status === 400);
    check('and so is one without a key', (await ask('forget', { v: PROTOCOL, key: 'me' })).status === 400);
    const gone = await ask('forget', { v: PROTOCOL, key: asha.key });
    check('Asha has her data deleted', gone.status === 200 && gone.reply.ok === true && gone.reply.more === false, gone.text);
    check('asking again changes nothing and is no error', (await ask('forget', { v: PROTOCOL, key: asha.key })).reply.ok === true);
    const emptied = (await ask('record', { v: PROTOCOL, key: asha.key })).reply;
    check(
      'her record is gone',
      emptied.ok === true && emptied.ludo === null && emptied.snakes === null && (emptied.friends as unknown[]).length === 0,
      JSON.stringify(emptied),
    );
    const after = (await ask('record', { v: PROTOCOL, key: ravi.key })).reply as { ludo: Standing | null; friends: FriendRecord[] };
    check(
      'and she is no longer among the friends of the others, whose own records are as they were',
      !after.friends.some((f) => f.pid === asha.pid) && after.friends.some((f) => f.pid === mina.pid) && (after.ludo?.played ?? 0) > 0,
      JSON.stringify(after.friends),
    );

    await ravi.connect(`group/${group.id}`);
    const left = (await ravi.next(['lobby'])).lobby.group!;
    check(
      'the group goes on without her name and her score',
      left.members.map((m) => m.name).join() === 'Ravi,Mina' && !left.score[asha.pid] && left.score[ravi.pid]?.[0] === 1,
      JSON.stringify(left.members),
    );
    await asha.connect(`group/${group.id}`);
    await asha.next(['full']);
    check('and its room no longer knows her', true);
    ravi.say({ t: 'bye' });

    // A game that was still on when she asked would name her when it ends. It is not written back.
    await asha.connect('play/duel');
    await ravi.connect('play/duel');
    await ravi.next(['start']);
    ravi.say({ t: 'bye' });
    await asha.next(['reveal']);
    await sleep(1000);
    check(
      'a game ending just after is not written into the records that were deleted',
      !asha.inbox.slice(-4).some((m) => m.t === 'stats') && (await ask('record', { v: PROTOCOL, key: asha.key })).reply.ludo === null,
    );

    // Two friends are a group only as long as there are two.
    const dev = await new Phone('Dev').connect('room');
    const number = (await dev.have('lobby')).lobby.code!;
    const esha = await new Phone('Esha').connect(`room/${number}`);
    await esha.have('lobby');
    dev.say({ t: 'set', settings: { mode: 'sprint', count: 2, teams: false, level: 'easy' } });
    const going = Promise.all([dev, esha].map((p) => p.next(['start'])));
    dev.say({ t: 'start' });
    await going;
    await play([dev, esha]);
    await sleep(400);
    const pair = dev.last('score')!.group;
    for (const p of [dev, esha]) p.say({ t: 'bye' });
    await ask('forget', { v: PROTOCOL, key: dev.key });
    await esha.connect(`group/${pair.id}`);
    await esha.next(['gone']);
    check('a group of two is gone when one of the two is', true);

    // Moving to another phone.
    const packed = JSON.stringify({ key: mina.key, name: 'Mina', stats: { computer: { games: 7 } } });
    check('only a player can be handed over', (await ask('move', { v: PROTOCOL, data: JSON.stringify({ name: 'x' }) })).status === 400);
    const out = await ask('move', { v: PROTOCOL, data: packed });
    const number8 = String(out.reply.code ?? '');
    check('the old phone hands the player over and is given a number', out.status === 200 && /^\d{8}$/.test(number8), out.text);
    const wrong = number8.replace(/.$/, (d) => String((Number(d) + 1) % 10));
    check('a wrong number opens nothing', (await ask(`move/${wrong}`, { v: PROTOCOL })).status === 404);
    const taken = await ask(`move/${number8}`, { v: PROTOCOL });
    check('the new phone gives the number and gets exactly what was handed over', taken.reply.data === packed);
    check('the number works once', (await ask(`move/${number8}`, { v: PROTOCOL })).status === 404);

    const policy = await ask('privacy');
    check('the privacy policy is there to read', policy.status === 200 && policy.text.includes('Delete my data'));
    const rules = await ask('rules');
    check('the rules for playing with others are there to read', rules.status === 200 && rules.text.includes('What a report does'));
  });

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
}

void main();
