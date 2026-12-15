import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlay } from '../engine/play';
import { type Group, groups } from '../groups';
import type { FormatId } from '../matchmaking/protocol';
import type { Ended, Who, Wire } from '../net/link';
import { identify, playerId } from '../player';
import { emptyStanding, myRecord, wanted } from '../record';
import { load, save } from '../storage';
import { type ClientMsg, type GroupWire, type LobbyInfo, packVoice, type ServerMsg, type StartMsg, VOICE_TO } from '../table/protocol';
import {
  ABOUT_MS,
  type GameOnShow,
  type Host,
  LIVE_MS,
  MATCH_TRIES,
  Online,
  type Problem,
  REACH_MS,
  RECOVER_PAUSES_MS,
  type Started,
  seatsOf,
  TICK_MARGIN_MS,
  TICK_STAGGER_MS,
  type Waiting,
} from './client';

/** One connection, as the server's end of it would see it. */
class FakeWire implements Wire {
  onMessage: (msg: ServerMsg) => void = () => {};
  onVoice: (frame: ArrayBuffer) => void = () => {};
  onClose: (why: Ended) => void = () => {};
  sent: ClientMsg[] = [];
  /** The voice notes sent, as their frames. */
  spoken: Uint8Array[] = [];
  /** Unset while open; then whether it was closed with a goodbye. */
  closed: boolean | null = null;

  constructor(
    readonly path: string,
    readonly who: Who,
    readonly timeoutMs: number | undefined,
  ) {}

  send(msg: ClientMsg): void {
    this.sent.push(msg);
  }

  sendVoice(frame: Uint8Array<ArrayBuffer>): void {
    this.spoken.push(frame);
  }

  close(bye = true): void {
    this.closed = bye;
  }

  /** The server says something. */
  say(msg: ServerMsg): void {
    this.onMessage(msg);
  }

  /** The connection ends without the phone having asked for it. */
  drop(why: Ended = 'lost'): void {
    this.onClose(why);
  }
}

/** A game server that can be switched off, and that remembers who connected. */
class FakeServer {
  up = true;
  /** Connections take this long to open, so that a test can do something in the meantime. */
  delayMs = 0;
  wires: FakeWire[] = [];
  tries: string[] = [];

  open = (path: string, who: Who, timeoutMs?: number): Promise<Wire> => {
    this.tries.push(path);
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        if (!this.up) return reject(new Error('unreachable'));
        const wire = new FakeWire(path, who, timeoutMs);
        this.wires.push(wire);
        resolve(wire);
      }, this.delayMs);
    });
  };

  get last(): FakeWire {
    return this.wires[this.wires.length - 1];
  }
}

class FakeGame implements GameOnShow {
  over = false;
  held = 0;
  got: ServerMsg[] = [];
  fromServer(msg: ServerMsg): void {
    this.got.push(msg);
  }
  hold(): void {
    this.held++;
  }
}

/** The screens, as a list of what they were asked to show. */
class FakeHost implements Host {
  shown: string[] = [];
  games: FakeGame[] = [];
  starts: Started[] = [];
  lobbies: (LobbyInfo | null)[] = [];
  scored: Group[] = [];

  clear(): void {
    this.shown.push('clear');
  }
  waiting(what: Waiting, code?: string): void {
    this.shown.push(code ? `waiting:${what}:${code}` : `waiting:${what}`);
  }
  seeking(format: FormatId, lobby: LobbyInfo | null): void {
    this.shown.push(`seeking:${format}:${lobby ? lobby.names.length : '-'}`);
    this.lobbies.push(lobby);
  }
  room(lobby: LobbyInfo): void {
    this.shown.push(`room:${lobby.at}`);
    this.lobbies.push(lobby);
  }
  started(start: Started): GameOnShow {
    this.shown.push(start.resumed ? 'resumed' : 'started');
    this.starts.push(start);
    const game = new FakeGame();
    this.games.push(game);
    return game;
  }
  counted(): void {
    this.shown.push('counted');
  }
  heard(seat: number, codec: number, sound: Uint8Array): void {
    this.shown.push(`heard:${seat}:${codec}:${[...sound].join('.')}`);
  }
  voiceOff(until: number): void {
    this.shown.push(`voiceOff:${until}`);
  }
  stalled(): void {
    this.shown.push('stalled');
  }
  ended(): void {
    this.shown.push('ended');
  }
  scores(group: Group): void {
    this.shown.push('scores');
    this.scored.push(group);
  }
  revealed(): void {
    this.shown.push('revealed');
  }
  alone(format: FormatId): void {
    this.shown.push(`alone:${format}`);
  }
  failed(problem: Problem): void {
    this.shown.push(`failed:${problem}`);
  }
  cut(reason: 'lost' | 'late'): void {
    this.shown.push(`cut:${reason}`);
  }
  menu(over: boolean): void {
    this.shown.push(over ? 'menu:over' : 'menu');
  }

  get game(): FakeGame {
    return this.games[this.games.length - 1];
  }
  /** What has been shown since this was last asked. */
  take(): string[] {
    return this.shown.splice(0);
  }
}

const WHO: Who = { key: 'k'.repeat(64), name: 'Asha' };
const FRIEND = 'f'.repeat(32);
const SETTINGS = { mode: 'rush', count: 2, teams: false, level: 'pro' } as const;

let host: FakeHost;
let server: FakeServer;
let net: Online;

/** Let everything that is due now happen: connections opening, and what follows from them. */
const settle = (ms = 0): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

const room = (more: Partial<LobbyInfo> = {}): LobbyInfo => ({
  kind: 'room',
  at: 'room/123456',
  settings: SETTINGS,
  names: ['Asha'],
  you: 0,
  owner: true,
  code: '123456',
  ...more,
});

const open = (more: Partial<LobbyInfo> = {}): LobbyInfo => ({
  kind: 'open',
  at: 'table/lobby0000001',
  settings: SETTINGS,
  names: ['Asha'],
  you: 0,
  owner: false,
  waitMs: 8000,
  ...more,
});

const group = (): GroupWire => ({
  id: 'group0000000001',
  members: [
    { pid: playerId(), name: 'Asha' },
    { pid: FRIEND, name: 'Ravi' },
  ],
  table: SETTINGS,
  score: { [FRIEND]: [2, 1] },
});

const start = (more: Partial<StartMsg> = {}): StartMsg => ({
  t: 'start',
  seats: [
    { seat: 0, name: 'Asha', kind: 'human' },
    { seat: 2, name: 'Ravi', kind: 'human' },
  ],
  state: createPlay({ mode: 'rush', seats: [0, 2], teams: false, seed: 7 }),
  you: 0,
  commit: 'c0ffee',
  drop: false,
  ...more,
});

/** In a room with a number, with the game started. */
async function playing(more: Partial<StartMsg> = {}): Promise<FakeWire> {
  void net.joinRoom('123456');
  await settle();
  const wire = server.last;
  wire.say({ t: 'lobby', lobby: room() });
  wire.say(start(more));
  host.take();
  return wire;
}

beforeEach(async () => {
  vi.useFakeTimers();
  // The tests run outside a browser, so they bring their own storage.
  const data = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
  await identify();
  host = new FakeHost();
  server = new FakeServer();
  net = new Online(host, { open: server.open, who: () => WHO, me: playerId });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('going to a table', () => {
  it('makes a room, shows it as the server describes it, and passes on what its owner chooses', async () => {
    void net.makeRoom();
    expect(host.take()).toEqual(['clear', 'waiting:making']);
    await settle();
    expect(server.last).toMatchObject({ path: 'room', who: WHO });
    server.last.say({ t: 'lobby', lobby: room() });
    expect(host.take()).toEqual(['room:room/123456']);
    expect(net.lobby?.code).toBe('123456');
    expect(net.active).toBe(true);
    expect(net.strangers).toBe(false);
    net.send({ t: 'start' });
    expect(server.last.sent).toEqual([{ t: 'start' }]);
  });

  it('joins a room by its number, and says while it waits which number', async () => {
    void net.joinRoom('654321');
    expect(host.take()).toEqual(['clear', 'waiting:joining:654321']);
    await settle();
    expect(server.last.path).toBe('room/654321');
  });

  it('says so when the server cannot be reached, and is then at no table', async () => {
    server.up = false;
    void net.makeRoom();
    await settle();
    expect(host.take()).toEqual(['clear', 'waiting:making', 'failed:reach']);
    expect(net.active).toBe(false);
  });

  it.each<[string, () => void, ServerMsg['t'], Problem]>([
    ['a room number nobody has', () => void net.joinRoom('000000'), 'gone', 'noRoom'],
    ['a room that is full', () => void net.joinRoom('123456'), 'full', 'roomFull'],
    ['a group the server does not know', () => void net.openGroup('group0000000001'), 'gone', 'noGroup'],
    ['a group in the middle of a game', () => void net.openGroup('group0000000001'), 'full', 'groupBusy'],
    ['an app too old for the server', () => void net.makeRoom(), 'old', 'old'],
    ['the same player arriving from another screen', () => void net.makeRoom(), 'moved', 'moved'],
    ['an address that has asked too much', () => void net.makeRoom(), 'busy', 'busy'],
  ])('explains %s', async (_what, go, answer, problem) => {
    go();
    await settle();
    host.take();
    server.last.say({ t: answer } as ServerMsg);
    expect(host.take()).toEqual([`failed:${problem}`]);
    // It has said goodbye and is at no table.
    expect(server.last.closed).toBe(true);
    expect(net.active).toBe(false);
  });

  it('drops a connection that arrives after the player has gone somewhere else', async () => {
    server.delayMs = 500;
    void net.joinRoom('111111');
    await settle(100);
    void net.joinRoom('222222');
    await settle(1000);
    const [first, second] = server.wires;
    expect(first.path).toBe('room/111111');
    expect(first.closed).not.toBeNull();
    expect(second.closed).toBeNull();
    // Whatever the first table still says is not for this phone any more.
    host.take();
    first.say({ t: 'lobby', lobby: room({ at: 'room/111111' }) });
    expect(host.take()).toEqual([]);
    second.say({ t: 'lobby', lobby: room({ at: 'room/222222' }) });
    expect(host.take()).toEqual(['room:room/222222']);
  });

  it('says goodbye when the player leaves, and forgets the table', async () => {
    void net.makeRoom();
    await settle();
    server.last.say({ t: 'lobby', lobby: room() });
    net.leave();
    expect(server.last.closed).toBe(true);
    expect(net.lobby).toBeNull();
    expect(net.active).toBe(false);
    host.take();
    server.last.drop();
    await settle(60_000);
    expect(host.take()).toEqual([]);
    expect(server.wires).toHaveLength(1);
  });
});

describe('a game with anyone', () => {
  it('shows the wait before the server has said anything, then who has come', async () => {
    void net.anyone('duel');
    expect(host.take()).toEqual(['clear', 'seeking:duel:-']);
    expect(net.strangers).toBe(true);
    await settle();
    expect(server.last.path).toBe('play/duel');
    server.last.say({ t: 'lobby', lobby: open({ names: ['Asha', 'Ravi'] }) });
    expect(host.take()).toEqual(['seeking:duel:2']);
  });

  it('tells the table when the wait is over, each phone a little later than the one before', async () => {
    void net.anyone('table');
    await settle();
    const wire = server.last;
    wire.say({ t: 'lobby', lobby: open({ you: 2, waitMs: 4000 }) });
    const due = 4000 + TICK_MARGIN_MS + 2 * TICK_STAGGER_MS;
    await settle(due - 1);
    expect(wire.sent).toEqual([]);
    await settle(1);
    expect(wire.sent).toEqual([{ t: 'tick' }]);
    // Told that it spoke too soon, it waits out what is left and speaks again.
    wire.say({ t: 'due', due: 1000 });
    await settle(1000 + TICK_MARGIN_MS + 2 * TICK_STAGGER_MS);
    expect(wire.sent).toHaveLength(2);
  });

  it('asks for another table when the one it was sent to had no seat, a few times and no more', async () => {
    void net.anyone('duel');
    for (let tries = 0; tries <= MATCH_TRIES; tries++) {
      await settle();
      expect(server.wires).toHaveLength(tries + 1);
      expect(host.shown).not.toContain('failed:noGame');
      server.last.say({ t: 'full' });
    }
    await settle();
    expect(server.wires).toHaveLength(MATCH_TRIES + 1);
    expect(host.shown.at(-1)).toBe('failed:noGame');
  });

  it('hands over to a game on this phone when nobody else comes', async () => {
    void net.anyone('duel');
    await settle();
    host.take();
    server.last.say({ t: 'alone' });
    expect(host.take()).toEqual(['alone:duel']);
    expect(net.active).toBe(false);
  });

  it("hands on the voice notes of the game on show, and sends the player's own", async () => {
    void net.anyone('duel');
    await settle();
    const wire = server.last;
    const note = (seat: number) => packVoice(new Uint8Array([4, 5, 6]), seat, 1).buffer;
    wire.say({ t: 'lobby', lobby: open() });
    // In the waiting room there is no game for a voice note to belong to, and none to send one in.
    wire.onVoice(note(2));
    net.speak(packVoice(new Uint8Array([1]), VOICE_TO.all, 0));
    expect(wire.spoken).toEqual([]);
    wire.say(start({ drop: true, board: 'duel' }));
    host.take();
    wire.onVoice(note(2));
    // Something that is not a voice note is not handed on as one.
    wire.onVoice(new Uint8Array([9, 9, 9, 9]).buffer);
    expect(host.take()).toEqual(['heard:2:1:4.5.6']);
    net.speak(packVoice(new Uint8Array([1, 2]), VOICE_TO.team, 0));
    expect(wire.spoken.map((frame) => [...frame])).toEqual([[1, 1, 0, 1, 2]]);
    // The server's word that the player's voice notes are switched off goes to the screens.
    wire.say({ t: 'voice', off: 1_900_000_000_000 });
    expect(host.take()).toEqual(['voiceOff:1900000000000']);
    // When the game is over, so are the voice notes.
    host.games[0].over = true;
    wire.onVoice(note(2));
    expect(host.take()).toEqual([]);
  });

  it('knows its copy of the record is behind once a game against people is on, and takes the count the server sends', async () => {
    void net.anyone('duel');
    await settle();
    const wire = server.last;
    wire.say({ t: 'lobby', lobby: open() });
    wire.say(start({ drop: true, board: 'duel' }));
    expect(host.starts[0]).toMatchObject({ board: 'duel', group: null, resumed: false, you: 0, host: null });
    expect(myRecord()).toMatchObject({ stale: true, ludo: { played: 0 } });
    host.take();
    const standing = { ...emptyStanding(), played: 5, won: 3, streak: 2, best: 2, anyone: [5, 3] as [number, number] };
    wire.say({ t: 'stats', family: 'ludo', standing, friends: [] });
    expect(host.take()).toEqual(['counted']);
    expect(myRecord()).toMatchObject({
      stale: false,
      ludo: { played: 5, won: 3, streak: 2, best: 2, anyone: [5, 3] },
      snakes: { played: 0 },
    });
  });

  it('is told who runs a room of friends', async () => {
    const wire = await playing({ host: 2 });
    expect(host.starts[0]).toMatchObject({ host: 2 });
    expect(wire).toBeDefined();
  });
});

describe('a game', () => {
  it('starts when the server says so, and from then on hears what the table says', async () => {
    const wire = await playing();
    expect(host.starts[0]).toMatchObject({ link: wire, resumed: false, board: null, group: null });
    const update: ServerMsg = { t: 'update', events: [], state: start().state };
    wire.say(update);
    wire.say({ t: 'due', due: 3000 });
    wire.say({ t: 'emote', seat: 2, emoji: '👍' });
    expect(host.game.got.map((msg) => msg.t)).toEqual(['update', 'due', 'emote']);
    // The game's clock is the game's own business: the waiting room's is not running.
    await settle(10_000);
    expect(wire.sent).toEqual([]);
  });

  it('asks about a person once a game, and gives up when no answer comes', async () => {
    const wire = await playing();
    const first = net.about(2);
    const second = net.about(2);
    expect(wire.sent).toEqual([{ t: 'about', seat: 2 }]);
    wire.say({ t: 'about', seat: 2, about: { ludo: [4, 1], snakes: ['x', -1] } } as unknown as ServerMsg);
    const about = { ludo: [4, 1], snakes: [0, 0] };
    expect(await first).toEqual(about);
    expect(await second).toEqual(about);
    expect(await net.about(2)).toEqual(about);
    expect(wire.sent.length).toBe(1);

    // No answer: the player is told so, and may ask again.
    const silent = net.about(1);
    await settle(ABOUT_MS);
    expect(await silent).toBeNull();
    void net.about(1);
    expect(wire.sent.length).toBe(3);

    // Another game, other people.
    wire.say(start());
    void net.about(2);
    expect(wire.sent.length).toBe(4);
  });

  it('names the seats safely: computer players in this phone’s language, and nothing it was not sent', () => {
    const seats = seatsOf(
      start({
        seats: [
          { seat: 0, name: '  Asha\u0007  ', kind: 'human', pid: FRIEND },
          { seat: 1, name: 'whatever', kind: 'bot', bot: 'rocky', level: 'legend' },
          { seat: 2, name: 'x', kind: 'bot', bot: 'nobody', level: 'godlike' },
          { seat: 3, name: '', kind: 'human', link: 'cover', pid: 'not an id' },
        ],
        you: 0,
      }),
    );
    expect(seats[0]).toEqual({ seat: 0, name: 'Asha', kind: 'human', owner: 'local', pid: FRIEND });
    expect(seats[1]).toEqual({ seat: 1, name: 'Rocky', kind: 'bot', bot: 'rocky', level: 'legend', owner: 'bot' });
    expect(seats[2]).toMatchObject({ kind: 'bot', bot: 'prof', level: 'pro', name: 'Prof' });
    expect(seats[3]).toEqual({ seat: 3, name: 'Player', kind: 'human', owner: 'remote', link: 'cover' });
  });

  it('keeps the lock on the dice, and the seed once the game is over', async () => {
    const wire = await playing();
    expect(net.dice).toEqual({ fair: { commit: 'c0ffee' }, base: null });
    wire.say({ t: 'reveal', seed: 42, salt: 'pepper' });
    expect(host.take()).toEqual(['revealed']);
    expect(net.dice.fair).toEqual({ commit: 'c0ffee', seed: 42, salt: 'pepper' });
  });

  it('keeps the group a game among friends counts for, and its scores when they come', async () => {
    const wire = await playing({ group: group() });
    expect(host.starts[0].group?.id).toBe('group0000000001');
    expect(groups()).toHaveLength(1);
    const after = { ...group(), score: { [FRIEND]: [3, 1], [playerId()]: [3, 2] } as GroupWire['score'] };
    wire.say({ t: 'score', group: after });
    expect(host.take()).toEqual(['scores']);
    expect(host.scored[0].score[playerId()]).toEqual([3, 2]);
    expect(groups()[0].score[FRIEND]).toEqual([3, 1]);
  });

  it('takes no notice of a group this player is not in', async () => {
    const strangers = { ...group(), members: [FRIEND, 'e'.repeat(32)].map((pid) => ({ pid, name: 'X' })) };
    const wire = await playing({ group: strangers });
    expect(host.starts[0].group).toBeNull();
    wire.say({ t: 'score', group: strangers });
    expect(host.take()).toEqual([]);
    expect(groups()).toHaveLength(0);
  });

  it('remembers the table while the game is on, so that the app can find it again', async () => {
    await playing();
    expect(load('live')).toMatchObject({ at: 'room/123456', mode: { kind: 'room' } });
    net.finished();
    expect(load('live')).toBeNull();
  });

  it('leaves the result on show when the table goes back to its waiting room, one tap from the room', async () => {
    const wire = await playing();
    host.game.over = true;
    wire.say({ t: 'lobby', lobby: room({ names: ['Asha', 'Ravi'] }) });
    expect(host.take()).toEqual([]);
    net.backToRoom();
    expect(host.take()).toEqual(['clear', 'room:room/123456']);
    // The next game at the same table starts like the first.
    wire.say(start());
    expect(host.take()).toEqual(['started']);
  });

  it('goes back into the room over a new connection if the old one went after the game', async () => {
    const wire = await playing();
    host.game.over = true;
    wire.drop();
    await settle(60_000);
    // After a game the table has nothing more to say: nothing is restored unasked.
    expect(server.wires).toHaveLength(1);
    net.backToRoom();
    expect(host.take()).toEqual(['clear', 'waiting:opening']);
    await settle();
    expect(server.last.path).toBe('room/123456');
  });

  it('puts the game away when the table is back in its waiting room while the game is still on show', async () => {
    const wire = await playing();
    wire.say({ t: 'lobby', lobby: room() });
    expect(host.take()).toEqual(['clear', 'ended', 'room:room/123456']);
    expect(load('live')).toBeNull();
  });
});

describe('a connection that drops', () => {
  it('is restored at the same table, and the game picks up where the server says it is', async () => {
    const wire = await playing({ board: 'duel', drop: true });
    wire.drop();
    expect(host.game.held).toBe(1);
    expect(host.take()).toEqual(['stalled']);
    await settle();
    const back = server.last;
    expect(back).not.toBe(wire);
    expect(back).toMatchObject({ path: 'room/123456', timeoutMs: REACH_MS });
    const position = start().state;
    back.say(start({ resumed: true, drawn: 17, state: position, board: 'duel', drop: true }));
    expect(host.take()).toEqual(['resumed']);
    expect(host.starts[1]).toMatchObject({ link: back, resumed: true });
    // The dice are checked from where this phone came back in.
    expect(net.dice.base).toEqual({ state: position, drawn: 17 });
    // The record is still to be heard about.
    expect(wanted()).toBe(true);
  });

  it('is tried again and again with longer pauses, and then given up', async () => {
    const wire = await playing();
    server.up = false;
    wire.drop();
    const whole = RECOVER_PAUSES_MS.reduce((a, b) => a + b, 0);
    // Up to the last pause it is still trying. (The pretend clock adds a moment to every try, so not to the millisecond.)
    await settle(whole - 1000);
    expect(host.shown).not.toContain('cut:lost');
    await settle(2000);
    expect(server.tries.filter((path) => path === 'room/123456')).toHaveLength(1 + RECOVER_PAUSES_MS.length);
    expect(host.take()).toEqual(['stalled', 'cut:lost']);
    expect(net.active).toBe(false);
    expect(load('live')).toBeNull();
  });

  it('comes back on a later try if the server is there again by then', async () => {
    const wire = await playing();
    server.up = false;
    wire.drop();
    await settle(RECOVER_PAUSES_MS[1] + RECOVER_PAUSES_MS[2]);
    server.up = true;
    await settle(RECOVER_PAUSES_MS[3]);
    expect(server.wires).toHaveLength(2);
    server.last.say(start({ resumed: true }));
    expect(host.take()).toEqual(['stalled', 'resumed']);
    // And there it stays: no further tries are on their way.
    await settle(60_000);
    expect(server.wires).toHaveLength(2);
  });

  it('is not restored for a player who left in the meantime', async () => {
    const wire = await playing();
    server.delayMs = 2000;
    wire.drop();
    await settle(500);
    net.leave();
    await settle(60_000);
    // The connection that was on its way is closed quietly: to the table the player is simply still gone.
    expect(server.last.closed).toBe(false);
    expect(host.take()).toEqual(['stalled']);
    expect(server.wires).toHaveLength(2);
  });

  it('is restored in a waiting room too, with a word on the screen meanwhile', async () => {
    void net.makeRoom();
    await settle();
    server.last.say({ t: 'lobby', lobby: room() });
    host.take();
    server.last.drop();
    expect(host.take()).toEqual(['waiting:again']);
    await settle();
    server.last.say({ t: 'lobby', lobby: room() });
    expect(host.take()).toEqual(['room:room/123456']);
  });

  it('is not restored when the server closed it because the player is now somewhere else', async () => {
    const wire = await playing();
    wire.drop('moved');
    await settle(60_000);
    expect(server.wires).toHaveLength(1);
    expect(host.take()).toEqual([]);
  });

  it.each<[ServerMsg['t'], string]>([
    ['gone', 'cut:late'],
    ['full', 'cut:late'],
    ['busy', 'cut:lost'],
  ])('ends in a word to the player when the table answers "%s" to coming back', async (answer, shown) => {
    const wire = await playing();
    wire.drop();
    await settle();
    server.last.say({ t: answer } as ServerMsg);
    expect(host.take()).toEqual(['stalled', shown]);
    expect(net.active).toBe(false);
  });

  it('with nowhere to go back to is simply lost', async () => {
    void net.makeRoom();
    await settle();
    host.take();
    // The connection opened, and went before the server had said where the room is.
    server.last.drop();
    expect(host.take()).toEqual(['cut:lost']);
  });
});

describe('opening the app again', () => {
  const closedDuring = async (): Promise<void> => {
    await playing();
    // The app is closed: what it knew is gone, what it stored is not.
    host = new FakeHost();
    server.wires = [];
    net = new Online(host, { open: server.open, who: () => WHO, me: playerId });
  };

  it('goes back to the game that was on', async () => {
    await closedDuring();
    expect(net.resume()).toBe(true);
    expect(host.take()).toEqual(['waiting:back']);
    await settle();
    expect(server.last.path).toBe('room/123456');
    server.last.say(start({ resumed: true }));
    expect(host.take()).toEqual(['resumed']);
  });

  it('says in a word that the game is over, if it is', async () => {
    await closedDuring();
    net.resume();
    await settle();
    host.take();
    server.last.say({ t: 'gone' });
    expect(host.take()).toEqual(['menu:over']);
    expect(load('live')).toBeNull();
    expect(net.active).toBe(false);
  });

  it('lands in the room if the friends are between games', async () => {
    await closedDuring();
    net.resume();
    await settle();
    host.take();
    server.last.say({ t: 'lobby', lobby: room() });
    expect(host.take()).toEqual(['room:room/123456']);
  });

  it('does not look for a game that was on too long ago, or for one it cannot make sense of', async () => {
    await closedDuring();
    expect(net.resume(Date.now() + LIVE_MS + 1)).toBe(false);
    for (const stored of [
      null,
      'room/123456',
      { at: 'https://elsewhere.example/x', mode: { kind: 'room' }, time: Date.now() },
      { at: 'room/123456', mode: { kind: 'nonsense' }, time: Date.now() },
      { at: 'room/123456', mode: { kind: 'room' } },
    ]) {
      save('live', stored);
      expect(net.resume(), JSON.stringify(stored)).toBe(false);
    }
    expect(host.take()).toEqual([]);
    expect(server.wires).toHaveLength(0);
  });

  it('goes back to a game with anyone without ever asking for another table', async () => {
    void net.anyone('duel');
    await settle();
    server.last.say({ t: 'lobby', lobby: open() });
    server.last.say(start({ board: 'duel', drop: true }));
    host = new FakeHost();
    net = new Online(host, { open: server.open, who: () => WHO, me: playerId });
    const before = server.wires.length;
    expect(net.resume()).toBe(true);
    await settle();
    expect(server.last.path).toBe('table/lobby0000001');
    server.last.say({ t: 'full' });
    await settle();
    expect(host.take()).toEqual(['waiting:back', 'menu:over']);
    expect(server.wires).toHaveLength(before + 1);
  });
});
