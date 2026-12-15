import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { Action } from '../engine/game';
import { type AnyState, hasLeft, inTeams, isSnakes, seatOnTurn } from '../engine/play';
import { verifyGame } from '../fair';
import type { FormatId } from '../matchmaking/protocol';
import {
  type About,
  type ClientMsg,
  PID_LENGTH,
  PROTOCOL,
  packVoice,
  pidText,
  type ServerMsg,
  type StartMsg,
  unpackVoice,
  VOICE,
  VOICE_MOST,
  VOICE_REST_MS,
  VOICE_TO,
} from './protocol';
import {
  type Deps,
  dropMember,
  type Effect,
  groupId,
  type Output,
  recordGame,
  type Setup,
  type Snapshot,
  Table,
  TIMING,
  upsertGroup,
} from './table';

const hash = (text: string): string => createHash('sha256').update(text).digest('hex');
const key = (n: number): string => hash(`key ${n}`);
const pid = (n: number): string => hash(pidText(key(n))).slice(0, PID_LENGTH);

function deps(seed = 1): Deps {
  let a = seed;
  const random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { hash, random, secret: () => ({ seed: Math.floor(random() * 2 ** 32), salt: `salt${Math.floor(random() * 1e9)}` }) };
}

/** What one phone has been shown of the game. */
interface View {
  start: StartMsg;
  state: AnyState;
  log: Action[];
}

/** A table with pretend phones around it. */
class Room {
  now = 1_000_000;
  table: Table;
  inbox = new Map<string, ServerMsg[]>();
  closed = new Map<string, number>();
  effects: Effect[] = [];
  views = new Map<string, View>();

  constructor(
    private setup: Setup,
    private d = deps(),
    private timing = TIMING,
  ) {
    this.table = new Table(d, null, timing);
    this.table.setup(setup);
  }

  take(out: Output): void {
    for (const { to, msg } of out.sends) {
      this.inbox.set(to, [...(this.inbox.get(to) ?? []), msg]);
      if (msg.t === 'start') this.views.set(to, { start: msg, state: msg.state, log: [] });
      const view = this.views.get(to);
      if (msg.t === 'update' && view) {
        view.state = msg.state;
        for (const e of msg.events) {
          if (e.type === 'roll') view.log.push({ type: 'roll' });
          else if (e.type === 'move' && !e.dash) view.log.push({ type: 'move', token: e.token });
          else if (e.type === 'leave') view.log.push({ type: 'leave', seat: e.seat });
        }
      }
    }
    for (const { conn, code } of out.closes) this.closed.set(conn, code);
    this.effects.push(...out.effects);
  }

  hello(conn: string, n: number, name = `P${n}`, ticket?: string): void {
    this.take(this.table.message(conn, { t: 'hello', v: PROTOCOL, key: key(n), name }, this.now, ticket));
  }

  say(conn: string, msg: ClientMsg): void {
    this.take(this.table.message(conn, msg, this.now));
  }

  drop(conn: string): void {
    this.take(this.table.close(conn, this.now));
  }

  got<T extends ServerMsg['t']>(conn: string, t: T): Extract<ServerMsg, { t: T }>[] {
    return (this.inbox.get(conn) ?? []).filter((m): m is Extract<ServerMsg, { t: T }> => m.t === t);
  }

  last<T extends ServerMsg['t']>(conn: string, t: T): Extract<ServerMsg, { t: T }> | undefined {
    return this.got(conn, t).at(-1);
  }

  effect<T extends Effect['type']>(type: T): Extract<Effect, { type: T }>[] {
    return this.effects.filter((e): e is Extract<Effect, { type: T }> => e.type === type);
  }

  /** The phone whose player is on turn, if that player is one of `conns`. */
  onTurn(conns: string[]): string | undefined {
    return conns.find((c) => {
      const v = this.views.get(c);
      return !!v && v.state.phase !== 'over' && seatOnTurn(v.state) === v.start.you && !hasLeft(v.state, v.start.you);
    });
  }

  /** One roll or move by whichever of these phones is on turn. Returns false if none is. */
  step(conns: string[]): boolean {
    const conn = this.onTurn(conns);
    if (!conn) return false;
    const { state } = this.views.get(conn)!;
    this.say(conn, {
      t: 'act',
      action: state.phase === 'roll' || isSnakes(state) ? { type: 'roll' } : { type: 'move', token: state.legal[0] },
    });
    return true;
  }

  /** Have these phones play, each taking the first move it may, until none of them is on turn. */
  play(conns: string[], most = 20000): void {
    for (let i = 0; i < most && this.step(conns); i++) this.now += 800;
  }

  /** The table built again from what it would have stored, as after the server has slept. */
  reborn(): void {
    const stored = JSON.parse(JSON.stringify(this.table.snapshot())) as Snapshot | null;
    this.table = new Table(this.d, stored, this.timing);
    this.table.setup(this.setup);
  }
}

const strangers = (format: FormatId = 'duel'): Room => new Room({ kind: 'open', format, lobby: 'lobby0000001', closes: 1_010_000 });

async function diceHold(room: Room, conn: string): Promise<boolean> {
  const view = room.views.get(conn)!;
  const reveal = room.last(conn, 'reveal')!;
  const setup = { mode: view.state.mode, seats: view.state.players.map((p) => p.seat), teams: inTeams(view.state) };
  const base = view.start.resumed ? { state: view.start.state, drawn: view.start.drawn ?? 0 } : null;
  return verifyGame(setup, view.start.commit, reveal.seed, reveal.salt, view.log, view.state, base);
}

describe('a room with a number', () => {
  it('seats friends, fills the other seats with computer players and plays to the end', async () => {
    const room = new Room({ kind: 'room', code: '123456' });
    room.hello('a', 1, 'Asha');
    room.hello('b', 2, 'Ravi');
    expect(room.last('a', 'lobby')!.lobby).toMatchObject({
      kind: 'room',
      at: 'room/123456',
      code: '123456',
      names: ['Asha', 'Ravi'],
      you: 0,
      owner: true,
    });
    expect(room.last('b', 'lobby')!.lobby).toMatchObject({ you: 1, owner: false });

    // Only the one who made the room chooses the game and starts it.
    room.say('b', { t: 'set', settings: { mode: 'rush', count: 2, teams: false, level: 'easy' } });
    room.say('b', { t: 'start' });
    expect(room.views.size).toBe(0);
    room.say('a', { t: 'set', settings: { mode: 'rush', count: 4, teams: false, level: 'easy' } });
    room.say('a', { t: 'start' });

    const a = room.views.get('a')!.start;
    expect(a.seats.map((s) => s.kind)).toEqual(['human', 'human', 'bot', 'bot']);
    expect(a.you).toBe(0);
    expect(room.views.get('b')!.start.you).toBe(1);
    expect(a.drop).toBe(false);
    expect(a.state.rng).toBe(0);
    // Friends are told who each other is, and that they are a group now.
    expect(a.seats[1].pid).toBe(pid(2));
    expect(a.group?.id).toBe(groupId(hash, [pid(1), pid(2)]));
    expect(room.effect('groupOpen')).toHaveLength(1);

    room.play(['a', 'b']);
    expect(room.views.get('a')!.state.phase).toBe('over');
    expect(await diceHold(room, 'a')).toBe(true);
    expect(await diceHold(room, 'b')).toBe(true);

    // The game goes on the group's scoreboard, and the people are back in the room.
    const [result] = room.effect('groupResult');
    expect(result.played.sort()).toEqual([pid(1), pid(2)].sort());
    expect(room.inbox.get('a')!.at(-1)!.t).toBe('lobby');
    expect(room.closed.size).toBe(0);

    // The same people can go again without anyone joining anew.
    room.say('a', { t: 'start' });
    expect(room.got('b', 'start')).toHaveLength(2);
  });

  it('makes computer players move at once, and says how long each should seem to think', () => {
    const room = new Room({ kind: 'room', code: '123456' });
    room.hello('a', 1);
    room.say('a', { t: 'set', settings: { mode: 'rush', count: 3, teams: false, level: 'pro' } });
    room.say('a', { t: 'start' });
    // Play until a move of ours hands the turn to a computer player.
    for (let i = 0; i < 50; i++) {
      const before = room.got('a', 'update').length;
      room.step(['a']);
      const mine = room.views.get('a')!;
      const fresh = room.got('a', 'update').slice(before);
      if (fresh.length > 1) {
        expect(fresh.slice(1).every((u) => (u.pause ?? 0) > 0)).toBe(true);
        // After all of it, a person is on turn again and is told how long they have.
        expect(seatOnTurn(mine.state)).toBe(mine.start.you);
        expect(room.last('a', 'due')!.due).toBeGreaterThan(TIMING.turnMs);
        return;
      }
    }
    throw new Error('no computer player ever moved');
  });

  it('lets the next person run the room when the one who made it goes', () => {
    const room = new Room({ kind: 'room', code: '123456' });
    room.hello('a', 1);
    room.hello('b', 2);
    room.drop('a');
    expect(room.last('b', 'lobby')!.lobby).toMatchObject({ names: ['P2'], owner: true });
    room.say('b', { t: 'start' });
    expect(room.views.has('b')).toBe(true);
    // One person and computer players are not a group.
    expect(room.effect('groupOpen')).toHaveLength(0);
  });

  it('turns away a player when the room is full', () => {
    const room = new Room({ kind: 'room', code: '123456' });
    room.hello('a', 1);
    room.say('a', { t: 'set', settings: { mode: 'classic', count: 2, teams: false, level: 'pro' } });
    room.hello('b', 2);
    room.hello('c', 3);
    expect(room.last('c', 'full')).toBeTruthy();
    expect(room.closed.has('c')).toBe(true);
    // The number of seats cannot be set below the people already in.
    room.say('a', { t: 'set', settings: { mode: 'classic', count: 1, teams: true, level: 'pro' } });
    expect(room.last('a', 'lobby')!.lobby.settings).toMatchObject({ count: 2, teams: false });
  });

  it('has a computer player cover for a friend who drops out, until they are back', () => {
    const room = new Room({ kind: 'room', code: '123456' });
    room.hello('a', 1);
    room.hello('b', 2);
    room.say('a', { t: 'set', settings: { mode: 'rush', count: 2, teams: false, level: 'pro' } });
    room.say('a', { t: 'start' });
    room.drop('b');
    expect(room.last('a', 'link')).toMatchObject({ seat: 2, link: 'cover' });
    // The game goes on: whenever it is the absent friend's turn, it is played at once.
    for (let i = 0; i < 30; i++) room.step(['a']);
    const view = room.views.get('a')!;
    expect(view.state.phase === 'over' || seatOnTurn(view.state) === 0).toBe(true);
    expect(view.state.out).toEqual([]);

    room.hello('b2', 2);
    const back = room.views.get('b2')!.start;
    expect(back).toMatchObject({ resumed: true, you: 2 });
    expect(back.drawn).toBeGreaterThan(0);
    expect(room.last('a', 'link')).toMatchObject({ seat: 2, link: 'ok' });
  });

  it('lets whoever runs the room take a friend who is away out of the game, and nobody else', () => {
    const room = new Room({ kind: 'room', code: '123456' });
    room.hello('a', 1, 'Asha');
    room.hello('b', 2, 'Ravi');
    room.hello('c', 3, 'Mina');
    room.say('a', { t: 'set', settings: { mode: 'rush', count: 3, teams: false, level: 'pro' } });
    room.say('a', { t: 'start' });
    const seats = room.views.get('a')!.start.seats;
    const [asha, ravi, mina] = ['Asha', 'Ravi', 'Mina'].map((name) => seats.find((s) => s.name === name)!.seat);
    // Everybody is told who runs the room.
    expect(['a', 'b', 'c'].map((c) => room.views.get(c)!.start.host)).toEqual([asha, asha, asha]);

    // Somebody who is here cannot be put out.
    room.say('a', { t: 'remove', seat: ravi });
    expect(room.views.get('a')!.state.out).toEqual([]);
    room.drop('c');
    expect(room.last('a', 'link')).toMatchObject({ seat: mina, link: 'cover', host: asha });
    // Only the one who runs the room may, and only somebody at this table.
    room.say('b', { t: 'remove', seat: mina });
    room.say('a', { t: 'remove', seat: 99 });
    room.say('a', { t: 'remove', seat: asha });
    expect(room.views.get('a')!.state.out).toEqual([]);

    room.say('a', { t: 'remove', seat: mina });
    expect(room.views.get('a')!.state.out).toEqual([mina]);
    expect(room.views.get('b')!.state.out).toEqual([mina]);
    // Asked twice, it is done once.
    room.say('a', { t: 'remove', seat: mina });
    expect(room.views.get('a')!.log.filter((a) => a.type === 'leave')).toHaveLength(1);
    // They cannot come back into this game.
    room.hello('c2', 3, 'Mina');
    expect(room.got('c2', 'start')).toHaveLength(0);

    // The two who are left play on to the end, and the one taken out has a game they did not win.
    room.play(['a', 'b']);
    expect(room.views.get('a')!.state.phase).toBe('over');
    const [{ played }] = room.effect('result');
    expect(played).toMatchObject({ family: 'ludo', who: 'friends', table: '3' });
    expect(played.players.find((p) => p.pid === pid(3))).toEqual({ pid: pid(3), name: 'Mina', won: false, quit: false });
    expect(played.players.filter((p) => p.won)).toHaveLength(1);
  });

  it('hands the right to take a player out to the next person when the one who ran the room goes', () => {
    const room = new Room({ kind: 'room', code: '123456' });
    room.hello('a', 1, 'Asha');
    room.hello('b', 2, 'Ravi');
    room.hello('c', 3, 'Mina');
    room.say('a', { t: 'set', settings: { mode: 'rush', count: 3, teams: false, level: 'pro' } });
    room.say('a', { t: 'start' });
    const seats = room.views.get('b')!.start.seats;
    const [asha, ravi] = ['Asha', 'Ravi'].map((name) => seats.find((s) => s.name === name)!.seat);
    room.drop('a');
    expect(room.last('b', 'link')).toMatchObject({ seat: asha, link: 'cover', host: ravi });
    room.say('b', { t: 'remove', seat: asha });
    expect(room.views.get('b')!.state.out).toEqual([asha]);
  });

  it('counts a game for the records of the friends in it, and not a game one person played with computer players', () => {
    const alone = new Room({ kind: 'room', code: '123456' });
    alone.hello('a', 1);
    alone.say('a', { t: 'set', settings: { mode: 'rush', count: 2, teams: false, level: 'easy' } });
    alone.say('a', { t: 'start' });
    alone.play(['a']);
    expect(alone.views.get('a')!.state.phase).toBe('over');
    expect(alone.effect('result')).toHaveLength(0);

    const teams = new Room({ kind: 'room', code: '123456' });
    teams.hello('a', 1, 'Asha');
    teams.hello('b', 2, 'Ravi');
    teams.say('a', { t: 'set', settings: { mode: 'rush', count: 4, teams: true, level: 'easy' } });
    teams.say('a', { t: 'start' });
    teams.play(['a', 'b']);
    expect(teams.views.get('a')!.state.phase).toBe('over');
    const [{ played, tell }] = teams.effect('result');
    // Four seats, two of them computer players: a game in teams, whatever its size.
    expect(played).toMatchObject({ family: 'ludo', who: 'friends', table: 'teams' });
    expect(played.players.map((p) => p.pid)).toEqual([pid(1), pid(2)]);
    expect(tell).toEqual({ [pid(1)]: 'a', [pid(2)]: 'b' });
  });

  it('leaves the room to the one who ran it, even if their connection dropped during the game', () => {
    const room = new Room({ kind: 'room', code: '123456' });
    room.hello('a', 1, 'Asha');
    room.hello('b', 2, 'Ravi');
    room.say('a', { t: 'set', settings: { mode: 'rush', count: 2, teams: false, level: 'pro' } });
    room.say('a', { t: 'start' });
    room.drop('a');
    room.hello('a2', 1, 'Asha');
    room.play(['a2', 'b']);
    expect(room.views.get('b')!.state.phase).toBe('over');
    expect(room.last('a2', 'lobby')!.lobby).toMatchObject({ names: ['Asha', 'Ravi'], you: 0, owner: true });
    expect(room.last('b', 'lobby')!.lobby).toMatchObject({ you: 1, owner: false });
  });

  it('plays the turn of a friend who takes too long, and never puts them out', () => {
    const room = new Room({ kind: 'room', code: '123456' });
    room.hello('a', 1);
    room.hello('b', 2);
    room.say('a', { t: 'set', settings: { mode: 'rush', count: 2, teams: false, level: 'pro' } });
    room.say('a', { t: 'start' });
    for (let i = 0; i < 6; i++) {
      const before = room.got('b', 'update').length;
      room.now += 1000;
      room.say('b', { t: 'tick' });
      // Too early: nothing happens, and the phone is told how long is left.
      expect(room.got('b', 'update')).toHaveLength(before);
      room.now += TIMING.turnMs + 5000;
      room.say('b', { t: 'tick' });
      expect(room.got('b', 'update').length).toBeGreaterThan(before);
    }
    expect(room.views.get('a')!.state.out).toEqual([]);
  });

  it('gives a game up, without a result, when every friend has gone for good', () => {
    const room = new Room({ kind: 'room', code: '123456' });
    room.hello('a', 1);
    room.hello('b', 2);
    room.say('a', { t: 'start' });
    room.drop('a');
    expect(room.effect('wake')).toHaveLength(0);
    room.drop('b');
    const [wake] = room.effect('wake');
    expect(wake.at).toBe(room.now + TIMING.abandonMs);
    expect(room.table.exists).toBe(true);
    expect(room.table.wakeAt).toBe(wake.at);
    // Woken too early, for something else, it leaves the game alone.
    room.take(room.table.alarm(room.now + 1000));
    expect(room.table.exists).toBe(true);
    expect(room.table.wakeAt).toBe(wake.at);
    room.now = wake.at;
    room.take(room.table.alarm(room.now));
    expect(room.table.exists).toBe(false);
    expect(room.table.wakeAt).toBeNull();
    expect(room.table.snapshot()).toBeNull();
    expect(room.effect('groupResult')).toHaveLength(0);
  });

  it('gives the seat to the newer connection when the same player connects twice', () => {
    const room = new Room({ kind: 'room', code: '123456' });
    room.hello('a', 1);
    room.hello('b', 2);
    room.say('a', { t: 'start' });
    room.hello('a2', 1);
    expect(room.last('a', 'moved')).toBeTruthy();
    expect(room.closed.has('a')).toBe(true);
    expect(room.views.get('a2')!.start).toMatchObject({ resumed: true, you: 0 });
    // The old connection closing afterwards changes nothing.
    room.drop('a');
    expect(room.last('b', 'link')).toBeUndefined();
    room.play(['a2', 'b']);
    expect(room.views.get('b')!.state.phase).toBe('over');
  });

  it('refuses an app that is too old, and a key that is not one', () => {
    const room = new Room({ kind: 'room', code: '123456' });
    room.take(room.table.message('a', { t: 'hello', v: PROTOCOL - 1, key: key(1), name: 'A' }, room.now));
    expect(room.last('a', 'old')).toBeTruthy();
    room.take(room.table.message('b', { t: 'hello', v: PROTOCOL, key: 'not a key', name: 'B' }, room.now));
    expect(room.last('b', 'gone')).toBeTruthy();
    expect(room.table.exists).toBe(false);
  });
});

describe('a table of strangers', () => {
  it('starts as soon as it is full, tells nobody who the others are, and records the result', async () => {
    const room = strangers();
    room.hello('a', 1, 'Asha', 'ticket-a');
    expect(room.last('a', 'lobby')!.lobby).toMatchObject({ kind: 'open', at: 'table/lobby0000001', owner: false, waitMs: 10_000 });
    expect(room.views.size).toBe(0);
    room.hello('b', 2, 'Ravi', 'ticket-b');
    const start = room.views.get('b')!.start;
    expect(start).toMatchObject({ drop: true, board: 'duel', you: 2 });
    expect(start.seats.some((s) => s.pid)).toBe(false);
    expect(start.group).toBeUndefined();

    room.play(['a', 'b']);
    const state = room.views.get('a')!.state;
    expect(state.phase).toBe('over');
    expect(await diceHold(room, 'a')).toBe(true);
    const [{ played, tell }] = room.effect('result');
    expect(played).toMatchObject({ family: 'ludo', who: 'anyone', table: '2' });
    expect(played.game).toBe(room.views.get('a')!.start.commit.slice(0, 24));
    expect(played.players.find((p) => p.won)?.pid).toBe(state.winners[0] === 0 ? pid(1) : pid(2));
    expect(played.players.map((p) => [p.name, p.quit])).toEqual([
      ['Asha', false],
      ['Ravi', false],
    ]);
    expect(tell).toEqual({ [pid(1)]: 'a', [pid(2)]: 'b' });
    // Strangers are told nothing about who runs anything: nobody does.
    expect(start.host).toBeUndefined();
    // The table has done its work.
    expect([...room.closed.keys()].sort()).toEqual(['a', 'b']);
    expect(room.table.snapshot()).toBeNull();
  });

  it('starts with whoever is there when the wait is over, with easy computer players in the empty seats', () => {
    const room = strangers('table');
    room.hello('a', 1);
    room.hello('b', 2);
    room.now += 5000;
    room.say('a', { t: 'tick' });
    expect(room.views.size).toBe(0);
    expect(room.last('a', 'due')!.due).toBe(5000);
    room.now += 5000;
    room.say('b', { t: 'tick' });
    const start = room.views.get('a')!.start;
    expect(start.seats.map((s) => s.kind)).toEqual(['human', 'human', 'bot', 'bot']);
    expect(start.seats.filter((s) => s.kind === 'bot').every((s) => s.level === 'easy')).toBe(true);
    // Somebody who arrives now is too late, and matchmaking is told to stop sending people.
    room.hello('c', 3);
    expect(room.last('c', 'full')).toBeTruthy();
    expect(room.effect('closed')).toHaveLength(1);
  });

  it('sends a player who waited alone to play by themselves', () => {
    const room = strangers();
    room.hello('a', 1);
    room.now += 10_000;
    room.say('a', { t: 'tick' });
    expect(room.last('a', 'alone')).toBeTruthy();
    expect(room.closed.has('a')).toBe(true);
    expect(room.effect('result')).toHaveLength(0);
    expect(room.table.exists).toBe(false);
  });

  it('hands back the place of a player who gives up waiting', () => {
    const room = strangers('table');
    room.hello('a', 1, 'A', 'ticket-a');
    room.hello('b', 2, 'B', 'ticket-b');
    room.say('b', { t: 'bye' });
    expect(room.effect('left')).toEqual([{ type: 'left', format: 'table', lobby: 'lobby0000001', ticket: 'ticket-b' }]);
    expect(room.last('a', 'lobby')!.lobby.names).toEqual(['A']);
  });

  it('takes a player who leaves out of the game at once, and the last one standing wins', () => {
    const room = strangers();
    room.hello('a', 1);
    room.hello('b', 2);
    room.say('b', { t: 'bye' });
    const state = room.views.get('a')!.state;
    expect(state.out).toEqual([2]);
    expect(state.winners).toEqual([0]);
    const [{ played, tell }] = room.effect('result');
    // The one who walked out has it counted against them, where nobody sees it.
    expect(played.players).toEqual([
      { pid: pid(1), name: 'P1', won: true, quit: false },
      { pid: pid(2), name: 'P2', won: false, quit: true },
    ]);
    expect(tell).toEqual({ [pid(1)]: 'a' });
  });

  it('waits for a player whose connection dropped, and lets them back in', () => {
    const room = strangers();
    room.hello('a', 1);
    room.hello('b', 2);
    room.drop('b');
    expect(room.last('a', 'link')).toMatchObject({ seat: 2, link: 'lost' });
    expect(room.last('a', 'due')!.due).toBeLessThanOrEqual(TIMING.graceMs);
    room.now += TIMING.graceMs - 1000;
    room.say('a', { t: 'tick' });
    expect(room.views.get('a')!.state.out).toEqual([]);

    room.hello('b2', 2);
    expect(room.views.get('b2')!.start).toMatchObject({ resumed: true, you: 2 });
    expect(room.last('a', 'link')).toMatchObject({ seat: 2, link: 'ok' });
    // Being back in time, they are not put out afterwards.
    room.now += 5000;
    room.say('a', { t: 'tick' });
    expect(room.views.get('a')!.state.out).toEqual([]);
  });

  it('puts out a player who does not come back in time', () => {
    const room = strangers();
    room.hello('a', 1);
    room.hello('b', 2);
    room.drop('b');
    room.now += TIMING.graceMs;
    room.say('a', { t: 'tick' });
    expect(room.views.get('a')!.state.out).toEqual([2]);
    expect(room.effect('result')[0].played.players.find((p) => p.won)?.pid).toBe(pid(1));
    // Coming back after that finds nothing.
    room.reborn();
    room.hello('b2', 2);
    expect(room.last('b2', 'full')).toBeTruthy();
  });

  it('plays one missed turn for a player and puts them out at the second in a row', () => {
    const room = strangers('table');
    for (const [conn, n] of [
      ['a', 1],
      ['b', 2],
      ['c', 3],
    ] as const)
      room.hello(conn, n);
    room.now += 10_000;
    room.say('a', { t: 'tick' });
    // Seat 0 lets the clock run out twice.
    room.now += TIMING.strangerTurnMs;
    room.say('b', { t: 'tick' });
    expect(room.views.get('b')!.state.out).toEqual([]);
    expect(room.got('b', 'update').length).toBeGreaterThan(0);
    // The others play until seat 0 is on turn again.
    for (let i = 0; i < 200 && seatOnTurn(room.views.get('b')!.state) !== 0; i++) room.step(['b', 'c']);
    room.now += TIMING.strangerTurnMs + 60_000;
    room.say('c', { t: 'tick' });
    expect(room.views.get('b')!.state.out).toEqual([0]);
    // Still connected, they are told, and the game goes on for the others.
    expect(room.views.get('a')!.state.out).toEqual([0]);
    expect(room.views.get('b')!.state.phase).not.toBe('over');
  });

  it('forgives a missed turn once the player takes one', () => {
    const room = strangers();
    room.hello('a', 1);
    room.hello('b', 2);
    for (let round = 0; round < 4; round++) {
      // Seat 0 misses a turn, then takes one, over and over: never two in a row.
      for (let i = 0; i < 200 && room.onTurn(['a']) === undefined && room.step(['b']); i++);
      if (room.views.get('a')!.state.phase === 'over') return;
      room.now += TIMING.strangerTurnMs + 60_000;
      room.say('b', { t: 'tick' });
      for (let i = 0; i < 200 && room.onTurn(['a']) === undefined && room.step(['b']); i++);
      if (room.views.get('a')!.state.phase === 'over') return;
      room.step(['a']);
    }
    expect(room.views.get('a')!.state.out).toEqual([]);
  });

  it('ends a game everybody has dropped out of, with no winner', () => {
    const room = strangers();
    room.hello('a', 1);
    room.hello('b', 2);
    room.drop('a');
    room.now += 3000;
    room.drop('b');
    const [wake] = room.effect('wake');
    expect(wake.at).toBe(room.now + TIMING.graceMs);
    expect(room.effect('save').length).toBeGreaterThan(1);
    room.reborn();
    room.now = wake.at;
    room.take(room.table.alarm(room.now));
    const [result] = room.effect('result');
    expect(result.played.players.map((p) => p.won)).toEqual([false, false]);
    expect(room.table.snapshot()).toBeNull();
  });

  it('carries on exactly where it was after the server has slept, computer players included', async () => {
    const room = strangers('table');
    room.hello('a', 1);
    room.hello('b', 2);
    room.now += 10_000;
    room.say('a', { t: 'tick' });
    for (let i = 0; i < 2000 && room.step(['a', 'b']); i++) {
      room.now += 700;
      if (i % 7 === 0) room.reborn();
    }
    expect(room.views.get('a')!.state.phase).toBe('over');
    expect(await diceHold(room, 'a')).toBe(true);
    expect(await diceHold(room, 'b')).toBe(true);
    // A game of a quarter of an hour is written to storage a handful of times, not at every move.
    expect(room.effect('save').length).toBeLessThan(40);
  });

  it('treats the people it remembers but cannot find as having dropped out', () => {
    const room = strangers();
    room.hello('a', 1);
    room.hello('b', 2);
    room.reborn();
    room.take(room.table.reconcile(['a'], room.now));
    expect(room.last('a', 'link')).toMatchObject({ seat: 2, link: 'lost' });
  });
});

describe('the room of a saved group', () => {
  const members = [
    { pid: pid(1), name: 'Asha' },
    { pid: pid(2), name: 'Ravi' },
    { pid: pid(3), name: 'Mina' },
  ];
  const saved = () => ({
    id: groupId(
      hash,
      members.map((m) => m.pid),
    ),
    members: members.map((m) => ({ ...m })),
    table: { mode: 'rush' as const, count: 4, teams: false, level: 'easy' as const },
    score: { [pid(1)]: [3, 2] as [number, number] },
  });

  it('lets in its members and nobody else', () => {
    const room = new Room({ kind: 'group', group: saved() });
    room.hello('x', 9);
    expect(room.last('x', 'full')).toBeTruthy();
    room.hello('a', 1, 'Asha');
    const lobby = room.last('a', 'lobby')!.lobby;
    expect(lobby).toMatchObject({ kind: 'group', owner: true, missing: ['Ravi', 'Mina'] });
    expect(lobby.settings).toMatchObject({ mode: 'rush', count: 4 });
    expect(lobby.group?.score[pid(1)]).toEqual([3, 2]);
    // A group's room is for playing with the group.
    room.say('a', { t: 'start' });
    expect(room.views.size).toBe(0);
  });

  it('plays without the members who have not come, and keeps the score itself', () => {
    const room = new Room({ kind: 'group', group: saved() });
    room.hello('a', 1, 'Asha');
    room.hello('b', 2, 'Ravindra');
    room.say('a', { t: 'start' });
    // Four seats, less the member who is missing.
    expect(room.views.get('a')!.start.seats.map((s) => s.kind)).toEqual(['human', 'human', 'bot']);
    room.play(['a', 'b']);
    const score = room.last('b', 'score')!.group.score;
    expect(score[pid(1)][0]).toBe(4);
    expect(score[pid(2)][0]).toBe(1);
    expect(score[pid(3)]).toBeUndefined();
    expect(score[pid(1)][1] - 2 + score[pid(2)][1]).toBeLessThanOrEqual(1);
    const kept = room.effect('groupSave').at(-1)!.group;
    expect(kept.score).toEqual(score);
    // The group's own score is one thing; each player's record is another, and gets the game too.
    expect(room.effect('result')[0].played).toMatchObject({ who: 'friends', table: '3' });
    // A member is known by the name they last came in with.
    expect(kept.members[1].name).toBe('Ravindra');
    expect(room.effect('groupResult')).toHaveLength(0);
  });

  it('has nothing to offer when the group is not known', () => {
    const room = new Room({ kind: 'group', group: null });
    room.hello('a', 1);
    expect(room.last('a', 'gone')).toBeTruthy();
  });

  it('goes on without a member whose data was deleted', () => {
    const room = new Room({ kind: 'group', group: saved() });
    room.hello('b', 2, 'Ravi');
    room.take(room.table.forget(pid(1), room.now));
    const group = room.last('b', 'score')!.group;
    expect(group.members.map((m) => m.name)).toEqual(['Ravi', 'Mina']);
    expect(group.score[pid(1)]).toBeUndefined();
    expect(room.last('b', 'lobby')!.lobby.missing).toEqual(['Mina']);
    // Whoever it was has no way in any more.
    room.hello('a', 1, 'Asha');
    expect(room.last('a', 'full')).toBeTruthy();
    // Somebody the group never had changes nothing.
    const before = room.got('b', 'score').length;
    room.take(room.table.forget(pid(9), room.now));
    expect(room.got('b', 'score')).toHaveLength(before);
  });

  it('closes when a deletion leaves nobody to be a group', () => {
    const two = { ...saved(), members: saved().members.slice(0, 2) };
    const room = new Room({ kind: 'group', group: two });
    room.hello('b', 2, 'Ravi');
    room.take(room.table.forget(pid(1), room.now));
    expect(room.last('b', 'gone')).toBeTruthy();
    expect(room.closed.has('b')).toBe(true);
    expect(room.table.exists).toBe(false);
    expect(room.table.group).toBeUndefined();
  });

  it('lets a game that is on finish, writes nothing for it, and closes then', () => {
    const two = { ...saved(), members: saved().members.slice(0, 2) };
    const room = new Room({ kind: 'group', group: two });
    room.hello('a', 1, 'Asha');
    room.hello('b', 2, 'Ravi');
    room.say('a', { t: 'start' });
    const saves = room.effect('groupSave').length;
    room.take(room.table.forget(pid(1), room.now));
    expect(room.last('b', 'gone')).toBeUndefined();
    room.play(['a', 'b']);
    expect(room.last('b', 'reveal')).toBeTruthy();
    expect(room.effect('groupSave')).toHaveLength(saves);
    expect(room.last('b', 'gone')).toBeTruthy();
    expect(room.table.exists).toBe(false);
  });

  it('forgets its copy of a member in a room with a number too', () => {
    const room = new Room({ kind: 'room', code: '123456' });
    room.hello('a', 1, 'Asha');
    room.hello('b', 2, 'Ravi');
    room.hello('c', 3, 'Mina');
    room.say('a', { t: 'set', settings: { mode: 'rush', count: 3, teams: false, level: 'easy' } });
    room.say('a', { t: 'start' });
    expect(room.table.group?.members).toHaveLength(3);
    room.take(room.table.forget(pid(3), room.now));
    expect(room.table.group?.members.map((m) => m.name)).toEqual(['Asha', 'Ravi']);
  });
});

describe('a group record', () => {
  const group = {
    id: 'g',
    members: [
      { pid: 'a', name: 'A' },
      { pid: 'b', name: 'B' },
    ],
    table: { mode: 'classic' as const, count: 2, teams: false, level: 'pro' as const },
    score: {},
  };

  it('counts a game for everyone who played and a win for those who won', () => {
    const once = recordGame(group, ['a', 'b'], ['b']);
    const twice = recordGame(once, ['a', 'b', 'stranger'], ['a']);
    expect(twice.score).toEqual({ a: [2, 1], b: [2, 1] });
    expect(group.score).toEqual({});
  });

  it('keeps its scores when its people come back under other names', () => {
    const known = recordGame(group, ['a', 'b'], ['a']);
    const next = upsertGroup(known, {
      ...group,
      members: [
        { pid: 'a', name: 'Asha' },
        { pid: 'b', name: 'B' },
      ],
      score: {},
    });
    expect(next.members[0].name).toBe('Asha');
    expect(next.score).toEqual(known.score);
  });

  it('loses a member and their score, and is no group with one member left', () => {
    const three = { ...group, members: [...group.members, { pid: 'c', name: 'C' }] };
    const known = recordGame(three, ['a', 'b', 'c'], ['c']);
    const left = dropMember(known, 'c')!;
    expect(left.members.map((m) => m.pid)).toEqual(['a', 'b']);
    expect(left.score).toEqual({ a: [1, 0], b: [1, 0] });
    expect(left.id).toBe(known.id);
    expect(dropMember(known, 'nobody')).toBe(known);
    expect(dropMember(left, 'a')).toBeNull();
  });

  it('has the same id whatever order its people are counted in', () => {
    expect(groupId(hash, ['x', 'y', 'z'])).toBe(groupId(hash, ['z', 'x', 'y']));
    expect(groupId(hash, ['x', 'y'])).not.toBe(groupId(hash, ['x', 'z']));
  });
});

describe('Snakes & Ladders at a table', () => {
  const climbing = (count = 3): Room => {
    const room = new Room({ kind: 'room', code: '123456' });
    room.hello('a', 1, 'Asha');
    room.hello('b', 2, 'Ravi');
    room.say('a', { t: 'set', settings: { mode: 'sprint', count, teams: false, level: 'pro' } });
    room.say('a', { t: 'start' });
    return room;
  };
  const squares = (room: Room, conn = 'a'): number[] => {
    const { state } = room.views.get(conn)!;
    return isSnakes(state) ? state.players.map((p) => p.at) : [];
  };

  it('is played in the same room as Ludo, to the end, with dice that check out', async () => {
    const room = climbing();
    const a = room.views.get('a')!.start;
    expect(isSnakes(a.state)).toBe(true);
    expect(a.seats.map((s) => s.kind)).toEqual(['human', 'human', 'bot']);
    expect(a.state.rng).toBe(0);

    room.play(['a', 'b']);
    const final = room.views.get('a')!.state;
    expect(final.phase).toBe('over');
    expect(final.winners).toHaveLength(1);
    expect(await diceHold(room, 'a')).toBe(true);
    expect(await diceHold(room, 'b')).toBe(true);
    // It counts on the friends' scoreboard like any other game of theirs.
    expect(room.effect('groupResult')).toHaveLength(1);
    expect(room.inbox.get('a')!.at(-1)!.t).toBe('lobby');

    // Then the one who runs the room picks Ludo, and the same people play that.
    room.say('a', { t: 'set', settings: { mode: 'rush', count: 2, teams: false, level: 'easy' } });
    room.say('a', { t: 'start' });
    expect(room.got('b', 'start')).toHaveLength(2);
    expect(isSnakes(room.views.get('b')!.state)).toBe(false);
  });

  it('has the computer player roll in the same breath, with nothing to say about it', () => {
    const room = climbing();
    room.step(['a', 'b']);
    room.step(['a', 'b']);
    // Both friends have rolled, and so has the computer player after them: all three pawns are off the start.
    expect(squares(room).every((at) => at > 0)).toBe(true);
    const updates = room.got('a', 'update');
    expect(updates).toHaveLength(3);
    expect(updates[2].pause).toBe(TIMING.botRollMs);
    expect(room.got('a', 'emote')).toHaveLength(0);
    // A move is not something this game has. It is turned away, and the turn stays where it is.
    const before = room.got('a', 'update').length;
    room.say('a', { t: 'act', action: { type: 'move', token: 0 } });
    expect(room.got('a', 'update')).toHaveLength(before);
  });

  it('rolls for a friend who is away or too slow, and gives them their pawn back where it stands', () => {
    const room = climbing(2);
    room.step(['a', 'b']);
    room.drop('b');
    expect(room.last('a', 'link')).toMatchObject({ seat: 2, link: 'cover' });
    // The stand-in rolled for Ravi at once, so it is Asha's turn again.
    expect(room.onTurn(['a'])).toBe('a');
    const away = squares(room)[1];
    expect(away).toBeGreaterThan(0);

    room.hello('b2', 2, 'Ravi');
    const back = room.views.get('b2')!.start;
    expect(back.resumed).toBe(true);
    expect(isSnakes(back.state) && back.state.players[1].at).toBe(away);

    // Asha lets her time run out: the roll is made for her, and she is not put out.
    room.now += TIMING.turnMs + TIMING.showMs + 1000;
    room.say('b2', { t: 'tick' });
    expect(room.onTurn(['b2'])).toBe('b2');
    expect(room.views.get('b2')!.state.out).toEqual([]);
  });

  it('carries on from what was stored when the server has slept', async () => {
    const room = climbing();
    for (let i = 0; i < 6; i++) room.step(['a', 'b']);
    const before = squares(room);
    room.reborn();
    room.play(['a', 'b']);
    expect(room.views.get('a')!.state.phase).toBe('over');
    expect(before.some((at) => at > 0)).toBe(true);
    expect(await diceHold(room, 'a')).toBe(true);
  });

  it('has no teams, whatever a phone asks for', () => {
    const room = new Room({ kind: 'room', code: '123456' });
    room.hello('a', 1, 'Asha');
    room.say('a', { t: 'set', settings: { mode: 'climb', count: 4, teams: true, level: 'pro' } });
    expect(room.last('a', 'lobby')!.lobby.settings).toEqual({ mode: 'climb', count: 4, teams: false, level: 'pro' });
    // A game nobody has heard of is the usual one.
    room.say('a', { t: 'set', settings: { mode: 'chess', count: 4, teams: true, level: 'pro' } as never });
    expect(room.last('a', 'lobby')!.lobby.settings).toMatchObject({ mode: 'classic', teams: true });
  });

  it('is played with strangers at a table of four, which starts when it is full, and goes into their records', async () => {
    const room = strangers('snakes');
    for (const [conn, n] of [
      ['a', 1],
      ['b', 2],
      ['c', 3],
    ] as const)
      room.hello(conn, n);
    expect(room.views.size).toBe(0);
    room.hello('d', 4);
    const { start, state } = room.views.get('a')!;
    expect(start).toMatchObject({ drop: true, board: 'snakes' });
    expect(start.seats.map((s) => s.kind)).toEqual(['human', 'human', 'human', 'human']);
    expect(start.seats.some((s) => s.pid)).toBe(false);
    expect(isSnakes(state) && state.mode).toBe('sprint');

    room.play(['a', 'b', 'c', 'd']);
    expect(room.views.get('a')!.state.phase).toBe('over');
    expect(await diceHold(room, 'd')).toBe(true);
    const [{ played, tell }] = room.effect('result');
    expect(played).toMatchObject({ family: 'snakes', who: 'anyone', table: '4' });
    expect(played.players.filter((p) => p.won)).toHaveLength(1);
    expect(Object.keys(tell)).toHaveLength(4);
    // The table has done its work.
    expect([...room.closed.keys()].sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('starts with whoever has come when the wait is over, with computer players on the squares that are left', () => {
    const room = strangers('snakes');
    room.hello('a', 1);
    room.hello('b', 2);
    room.now += 10_000;
    room.say('a', { t: 'tick' });
    expect(room.views.get('a')!.start.seats.map((s) => s.kind)).toEqual(['human', 'human', 'bot', 'bot']);
    room.play(['a', 'b']);
    expect(room.views.get('b')!.state.phase).toBe('over');
    // A game of two people and two computer players is a game at a table of four, for the two people.
    const [{ played }] = room.effect('result');
    expect(played).toMatchObject({ family: 'snakes', table: '4' });
    expect(played.players.map((p) => p.pid)).toEqual([pid(1), pid(2)]);
  });

  it('rolls once for a stranger who lets the clock run out, puts them out the second time, and takes out one who leaves', () => {
    const room = strangers('snakes');
    for (const [conn, n] of [
      ['a', 1],
      ['b', 2],
      ['c', 3],
      ['d', 4],
    ] as const)
      room.hello(conn, n);
    const seatOf = (conn: string): number => room.views.get(conn)!.start.you;
    const first = ['a', 'b', 'c', 'd'].find((c) => seatOnTurn(room.views.get(c)!.state) === seatOf(c))!;
    const others = ['a', 'b', 'c', 'd'].filter((c) => c !== first);
    const before = squares(room, others[0]);

    room.now += TIMING.strangerTurnMs;
    room.say(others[0], { t: 'tick' });
    // The server rolled for them: the turn has passed and nobody is out.
    const view = (): AnyState => room.views.get(others[0])!.state;
    expect(view().out).toEqual([]);
    expect(seatOnTurn(view())).not.toBe(seatOf(first));
    expect(room.views.get(others[0])!.log.at(-1)).toEqual({ type: 'roll' });
    expect(squares(room, others[0])).not.toEqual(before);

    // The others play until that player is on turn again, and again nothing comes.
    for (let i = 0; i < 50 && view().phase !== 'over' && seatOnTurn(view()) !== seatOf(first); i++) room.step(others);
    expect(view().phase).not.toBe('over');
    room.now += TIMING.strangerTurnMs + 60_000;
    room.say(others[0], { t: 'tick' });
    expect(view().out).toEqual([seatOf(first)]);

    // One of the others walks out: gone at once, and the two who are left play on.
    room.say(others[1], { t: 'bye' });
    expect(view().out).toEqual([seatOf(first), seatOf(others[1])]);
    expect(view().phase).not.toBe('over');
    room.play([others[0], others[2]]);
    expect(view().phase).toBe('over');
    const [{ played }] = room.effect('result');
    expect(
      played.players
        .filter((p) => p.quit)
        .map((p) => p.pid)
        .sort(),
    ).toEqual([first, others[1]].map((c) => pid('abcd'.indexOf(c) + 1)).sort());
    expect(played.players.filter((p) => p.won).length).toBeLessThanOrEqual(1);
  });
});

describe('looking at a person at the table', () => {
  const about = { ludo: [12, 5], snakes: [3, 0] } satisfies About;

  it('asks the database once, and tells whoever looks', () => {
    const room = strangers('table');
    for (const [i, conn] of ['a', 'b', 'c', 'd'].entries()) room.hello(conn, i + 1);
    const seat = room.views.get('a')!.start.you;
    room.say('b', { t: 'about', seat });
    expect(room.effect('about')).toEqual([{ type: 'about', pid: pid(1), to: 'b' }]);
    room.take(room.table.aboutKnown(pid(1), about, 'b', room.now));
    expect(room.last('b', 'about')).toEqual({ t: 'about', seat, about });
    // The next to look is told at once, even after the server has slept.
    room.reborn();
    room.say('c', { t: 'about', seat });
    expect(room.last('c', 'about')).toEqual({ t: 'about', seat, about });
    expect(room.effect('about').length).toBe(1);
    expect(room.got('a', 'about')).toEqual([]);
  });

  it('is for people in the game, and shows only people who are in it', () => {
    const room = strangers('table');
    room.hello('a', 1);
    room.hello('b', 2);
    // Before the game there are no seats to look at.
    room.say('a', { t: 'about', seat: 0 });
    room.now = 1_010_000;
    room.say('a', { t: 'tick' });
    const { you, seats } = room.views.get('a')!.start;
    const bot = seats.find((s) => s.kind === 'bot')!.seat;
    for (const seat of [you, bot, 9, 'x']) room.take(room.table.message('a', { t: 'about', seat }, room.now));
    room.take(room.table.message('nobody', { t: 'about', seat: you }, room.now));
    expect(room.effect('about')).toEqual([]);
    expect(room.got('a', 'about')).toEqual([]);
  });
});

describe('voice notes', () => {
  /** A voice note of ordinary size from a phone: who the table says is to hear it, as (speaker, listeners), or null. */
  const speak = (room: Room, conn: string, to: number = VOICE_TO.all, size = 9000) => {
    const out = room.table.voice(conn, to, size, room.now);
    room.take(out);
    return out.voice ? { seat: out.voice.seat, to: [...out.voice.to].sort() } : null;
  };

  /** Four friends in a room, playing in teams: a and c against b and d. */
  function teams(): Room {
    const room = new Room({ kind: 'room', code: '123456' });
    for (const [i, conn] of ['a', 'b', 'c', 'd'].entries()) room.hello(conn, i + 1);
    room.say('a', { t: 'set', settings: { mode: 'rush', count: 4, teams: true, level: 'easy' } });
    room.say('a', { t: 'start' });
    return room;
  }

  it('travel as a frame of three bytes and the sound, and nothing else is one', () => {
    const sound = new Uint8Array([9, 8, 7, 6]);
    const frame = packVoice(sound, VOICE_TO.team, 1);
    expect([...frame]).toEqual([VOICE, 1, 1, 9, 8, 7, 6]);
    const back = unpackVoice(frame.buffer as ArrayBuffer)!;
    expect(back).toMatchObject({ who: 1, codec: 1 });
    expect([...back.sound]).toEqual([9, 8, 7, 6]);
    const bytes = (...list: number[]) => new Uint8Array(list).buffer as ArrayBuffer;
    // No sound, another kind of frame, a codec nobody knows, and more than five seconds could ever be.
    expect(unpackVoice(bytes(VOICE, 0, 0))).toBeNull();
    expect(unpackVoice(bytes(2, 0, 0, 1))).toBeNull();
    expect(unpackVoice(bytes(VOICE, 0, 9, 1))).toBeNull();
    expect(unpackVoice(packVoice(new Uint8Array(VOICE_MOST + 1), 0, 0).buffer as ArrayBuffer)).toBeNull();
    expect(unpackVoice(packVoice(new Uint8Array(VOICE_MOST), 0, 0).buffer as ArrayBuffer)).not.toBeNull();
  });

  it("go to everybody else at the table, and in a game in teams to the speaker's own side if asked", () => {
    const room = teams();
    expect(speak(room, 'a')).toEqual({ seat: 0, to: ['b', 'c', 'd'] });
    room.now += VOICE_REST_MS;
    expect(speak(room, 'a', VOICE_TO.team)).toEqual({ seat: 0, to: ['c'] });
    expect(speak(room, 'b', VOICE_TO.team)).toEqual({ seat: 1, to: ['d'] });

    // Without teams there is no side to speak to: it goes to everyone.
    const duel = strangers();
    duel.hello('a', 1);
    duel.hello('b', 2);
    expect(speak(duel, 'b', VOICE_TO.team)).toEqual({ seat: 2, to: ['a'] });
  });

  it('are spaced out: after one, the speaker waits before the next', () => {
    const room = teams();
    expect(speak(room, 'a')).not.toBeNull();
    room.now += VOICE_REST_MS - 5000;
    expect(speak(room, 'a')).toBeNull();
    // Somebody else has not spoken yet, and may.
    expect(speak(room, 'b')).not.toBeNull();
    // A phone's clock may run a little ahead of the server's.
    room.now += 4000;
    expect(speak(room, 'a')).not.toBeNull();
    // The wait outlasts the server going to sleep in between.
    room.reborn();
    room.now += 3000;
    expect(speak(room, 'a')).toBeNull();
  });

  it('are only passed on in a game, from somebody in it, to somebody who can hear', () => {
    const room = new Room({ kind: 'room', code: '123456' });
    room.hello('a', 1);
    room.hello('b', 2);
    // In the waiting room, from a connection nobody knows, with no sound or too much of it.
    expect(speak(room, 'a')).toBeNull();
    room.say('a', { t: 'set', settings: { mode: 'rush', count: 2, teams: false, level: 'easy' } });
    room.say('a', { t: 'start' });
    expect(speak(room, 'zz')).toBeNull();
    expect(speak(room, 'a', VOICE_TO.all, 0)).toBeNull();
    expect(speak(room, 'a', VOICE_TO.all, VOICE_MOST + 1)).toBeNull();
    expect(speak(room, 'a', VOICE_TO.all, 1.5)).toBeNull();
    // None of those used up the speaker's turn to speak.
    expect(speak(room, 'a')).toEqual({ seat: 0, to: ['b'] });
    // Nobody there to hear: it is not passed on, and does not count either.
    room.drop('a');
    expect(speak(room, 'b')).toBeNull();
    room.hello('a2', 1);
    expect(speak(room, 'b')).toEqual({ seat: 2, to: ['a2'] });
    // When the game is over, so are the voice notes.
    room.play(['a2', 'b']);
    room.now += VOICE_REST_MS;
    expect(speak(room, 'b')).toBeNull();
  });

  it('are not passed on from a player who has left the game', () => {
    const room = strangers('table');
    for (const [i, conn] of ['a', 'b', 'c', 'd'].entries()) room.hello(conn, i + 1);
    room.say('d', { t: 'bye' });
    expect(speak(room, 'd')).toBeNull();
    expect(speak(room, 'a')).toEqual({ seat: 0, to: ['b', 'c'] });
  });

  it("ask the database once whether a player's voice is switched off, and say so if it is", () => {
    const room = strangers();
    room.hello('a', 1);
    room.hello('b', 2);
    expect(room.table.voiceUnknown('a')).toBe(pid(1));
    expect(room.table.voiceUnknown('zz')).toBeNull();
    const until = room.now + 86_400_000;
    room.take(room.table.voiceKnown(pid(1), until, room.now));
    expect(room.table.voiceUnknown('a')).toBeNull();
    // Told as an answer to trying, not before.
    expect(room.got('a', 'voice')).toEqual([]);
    expect(speak(room, 'a')).toBeNull();
    expect(room.last('a', 'voice')).toEqual({ t: 'voice', off: until });
    // The other player's voice is fine, and the answer is kept while the server sleeps.
    room.take(room.table.voiceKnown(pid(2), 0, room.now));
    room.reborn();
    expect(room.table.voiceUnknown('b')).toBeNull();
    expect(speak(room, 'b')).toEqual({ seat: 2, to: ['a'] });
    // When the days are over the voice is back.
    room.now = until + 1;
    expect(speak(room, 'a')).toEqual({ seat: 0, to: ['b'] });
  });

  it('give each phone a mark of its own for a stranger, the same whenever the two meet', () => {
    const marks = () => {
      const room = strangers('table');
      for (const [i, conn] of ['a', 'b', 'c', 'd'].entries()) room.hello(conn, i + 1);
      return Object.fromEntries(['a', 'b', 'c', 'd'].map((conn) => [conn, room.views.get(conn)!.start]));
    };
    const first = marks();
    const tagOf = (start: StartMsg, seat: number) => start.seats.find((s) => s.seat === seat)?.tag;
    // Everybody else has a mark, oneself has none, and nobody's player number is told.
    expect(first.a.seats.filter((s) => s.tag).length).toBe(3);
    expect(tagOf(first.a, first.a.you)).toBeUndefined();
    expect(first.a.seats.some((s) => s.pid)).toBe(false);
    expect(tagOf(first.a, first.b.you)).toMatch(/^[a-f0-9]{24}$/);
    // What a is given for b is not what c is given for b, nor what b is given for a.
    expect(tagOf(first.a, first.b.you)).not.toBe(tagOf(first.c, first.b.you));
    expect(tagOf(first.a, first.b.you)).not.toBe(tagOf(first.b, first.a.you));
    // At another table, another day, it is the same mark.
    const second = marks();
    expect(tagOf(second.a, second.b.you)).toBe(tagOf(first.a, first.b.you));

    // Friends know each other by their player numbers, and need no mark.
    const friends = teams().views.get('a')!.start;
    expect(friends.seats.some((s) => s.tag)).toBe(false);
    expect(friends.seats.filter((s) => s.pid).length).toBe(4);
  });

  it('can be reported by any stranger in the game, once by each', () => {
    const room = strangers('table');
    for (const [i, conn] of ['a', 'b', 'c', 'd'].entries()) room.hello(conn, i + 1);
    const seatOf = (conn: string) => room.views.get(conn)!.start.you;
    room.take(room.table.voiceKnown(pid(1), 0, room.now));
    expect(speak(room, 'a')).not.toBeNull();
    room.say('b', { t: 'report', seat: seatOf('a') });
    room.say('b', { t: 'report', seat: seatOf('a') });
    room.say('c', { t: 'report', seat: seatOf('a') });
    // Not oneself, and not a seat that is not there.
    room.say('a', { t: 'report', seat: seatOf('a') });
    room.say('b', { t: 'report', seat: 9 });
    expect(room.effect('report')).toEqual([
      { type: 'report', pid: pid(1), by: pid(2) },
      { type: 'report', pid: pid(1), by: pid(3) },
    ]);
    // The report that makes it enough: the player is told at once, and is not heard again.
    const until = room.now + 3 * 86_400_000;
    room.take(room.table.voiceKnown(pid(1), until, room.now));
    expect(room.last('a', 'voice')).toEqual({ t: 'voice', off: until });
    room.now += VOICE_REST_MS;
    expect(speak(room, 'a')).toBeNull();
  });

  it('can be reported for their name, having said nothing', () => {
    const room = strangers('table');
    for (const [i, conn] of ['a', 'b', 'c', 'd'].entries()) room.hello(conn, i + 1);
    room.say('b', { t: 'report', seat: room.views.get('a')!.start.you });
    expect(room.effect('report')).toEqual([{ type: 'report', pid: pid(1), by: pid(2) }]);
  });

  it('is known by the first message, before they are at the table', () => {
    const { table } = strangers('table');
    expect(table.strangers).toBe(true);
    expect(table.pidIn({ t: 'hello', v: PROTOCOL, key: key(1), name: 'Asha' })).toBe(pid(1));
    expect(table.pidIn({ t: 'hello', key: 'nonsense' })).toBeNull();
    expect(table.pidIn({ t: 'report', key: key(1), seat: 0 })).toBeNull();
    expect(table.pidIn(null)).toBeNull();
    expect(teams().table.strangers).toBe(false);
  });

  it('cannot be reported among friends', () => {
    const room = teams();
    expect(speak(room, 'a')).not.toBeNull();
    room.say('b', { t: 'report', seat: 0 });
    expect(room.effect('report')).toEqual([]);
  });
});

describe('the pictures players choose', () => {
  it('are shown to everybody at the table, and only if they are one of ours', () => {
    const room = strangers('table');
    const faces = ['p3', undefined, 'p99', '<img src=x>'];
    for (const [i, conn] of ['a', 'b', 'c', 'd'].entries())
      room.take(room.table.message(conn, { t: 'hello', v: PROTOCOL, key: key(i + 1), name: `P${i + 1}`, face: faces[i] }, room.now));
    const { seats } = room.views.get('b')!.start;
    const faceOf = (conn: string) => seats.find((s) => s.seat === room.views.get(conn)!.start.you)!.face;
    expect(['a', 'b', 'c', 'd'].map(faceOf)).toEqual(['p3', undefined, undefined, undefined]);
  });
});
