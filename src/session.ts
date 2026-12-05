// One running game. The same class drives a local game, an online game we
// host, and an online game we joined - the only difference is who is allowed
// to apply actions to the state (us, or the remote host).

import { Bot, characterOf, pickMove, type Level } from './ai/bots';
import { CAST, type BotId } from './ai/cast';
import { act, currentPlayer, type Action, type GameEvent, type GameState, type Result } from './engine/game';
import { maskState } from './fair';
import type { GuestMsg, GuestRoom, HostMsg, HostRoom } from './net/room';
import type { Hud } from './ui/hud';
import type { BoardView } from './view/scene';

export interface SeatInfo {
  seat: number;
  name: string;
  kind: 'human' | 'bot';
  /** For a bot: which member of the cast it is and the level it plays at. */
  bot?: BotId;
  level?: Level;
  /** 'local' = this device, 'bot', 'remote' (as seen by a guest), or a guest's connection id (as seen by the host). */
  owner: string;
  /** The human left; a bot is covering for them. */
  away?: boolean;
}

export interface SessionOptions {
  role: 'local' | 'host' | 'guest';
  seats: SeatInfo[];
  state: GameState;
  /** Seat whose yard is drawn nearest the player. */
  viewSeat: number;
  host?: HostRoom;
  guest?: GuestRoom;
  onOver: (state: GameState) => void;
}

const TURN_LIMIT_MS = 30000;
/** How the bot plays that covers for a person who has left or run out of time. */
const STAND_IN = characterOf('prof', 'pro');

export class Session {
  state: GameState;
  /** Every action applied so far, in order. Enough to replay the game from its seed. */
  readonly log: Action[] = [];
  /** Dice values rolled by each seat. */
  readonly rolls: Record<number, number[]> = {};
  private queued = 0;
  private chain: Promise<void> = Promise.resolve();
  private timer = 0;
  private inputOpen = false;
  private alive = true;
  /** The bots this device plays for, by seat. Each remembers the game so far. */
  private bots = new Map<number, Bot>();

  constructor(private view: BoardView, private hud: Hud, private o: SessionOptions) {
    this.state = o.state;
    view.startGame(o.state, o.viewSeat);
    view.onDice = () => this.localInput({ type: 'roll' });
    view.onToken = (seat, token) => {
      if (seat === currentPlayer(this.state).seat) this.localInput({ type: 'move', token });
    };
    this.prompt();
  }

  get seats(): SeatInfo[] {
    return this.o.seats;
  }

  dispose(): void {
    this.alive = false;
    clearTimeout(this.timer);
    this.view.onDice = this.view.onToken = null;
    this.view.setDiceActive(false);
    this.view.setPickable(-1, []);
  }

  // ------------------------------------------------------------- networking

  /** Host: a message arrived from a guest. */
  fromGuest(id: string, msg: GuestMsg): void {
    const seat = this.seats.find((s) => s.owner === id);
    if (!seat || !this.alive) return;
    if (msg.t === 'act') {
      if (currentPlayer(this.state).seat !== seat.seat) return;
      const a = msg.action;
      // Rebuild the action from scratch so nothing unexpected rides along with it.
      if (a?.type === 'roll') this.apply({ type: 'roll' });
      else if (a?.type === 'move' && Number.isInteger(a.token)) this.apply({ type: 'move', token: a.token });
    } else if (msg.t === 'emote') {
      this.emote(seat.seat, String(msg.emoji).slice(0, 4));
    }
  }

  /** Host: a guest disconnected. A bot takes over so the game keeps moving. */
  guestLeft(id: string): void {
    const seat = this.seats.find((s) => s.owner === id);
    if (!seat || !this.alive) return;
    seat.away = true;
    this.hud.setAway(seat.seat);
    this.o.host?.broadcast({ t: 'away', seat: seat.seat });
    if (this.queued === 0) this.prompt();
  }

  /** Guest: a message arrived from the host. */
  fromHost(msg: HostMsg): void {
    if (!this.alive) return;
    if (msg.t === 'update') {
      // Rebuild the action log from what we were shown, to verify the dice afterwards.
      for (const e of msg.events) {
        if (e.type === 'roll') this.log.push({ type: 'roll' });
        else if (e.type === 'move' && !e.dash) this.log.push({ type: 'move', token: e.token });
      }
      this.state = msg.state;
      this.enqueue({ state: msg.state, events: msg.events });
    } else if (msg.t === 'emote') {
      this.hud.emote(msg.seat, msg.emoji);
    } else if (msg.t === 'away') {
      this.hud.setAway(msg.seat);
    }
  }

  /** Send a reaction from the local player. */
  sendEmote(emoji: string): void {
    if (this.o.role === 'guest') this.o.guest?.send({ t: 'emote', emoji });
    else this.emote(this.o.viewSeat, emoji);
  }

  private emote(seat: number, emoji: string): void {
    this.hud.emote(seat, emoji);
    this.o.host?.broadcast({ t: 'emote', seat, emoji });
  }

  // ------------------------------------------------------------------- flow

  private isLocalHuman(seat: number): boolean {
    const info = this.seats.find((s) => s.seat === seat)!;
    return info.kind === 'human' && info.owner === 'local';
  }

  private localInput(action: Action): void {
    const s = this.state;
    if (!this.inputOpen || !this.isLocalHuman(currentPlayer(s).seat)) return;
    if (action.type === 'roll' ? s.phase !== 'roll' : s.phase !== 'move' || !s.legal.includes(action.token)) return;
    this.closeInput();
    if (this.o.role === 'guest') this.o.guest?.send({ t: 'act', action });
    else this.apply(action);
  }

  private closeInput(): void {
    this.inputOpen = false;
    clearTimeout(this.timer);
    this.view.setDiceActive(false);
    this.view.setPickable(-1, []);
  }

  /** Authoritative: apply an action to the real state. Never called on a guest. */
  private apply(action: Action): void {
    const result = act(this.state, action);
    if (!result.events.length) return;
    this.closeInput();
    this.state = result.state;
    this.log.push(action);
    this.o.host?.broadcast({ t: 'update', events: result.events, state: maskState(result.state) });
    // Every bot sees what happened; some of them have something to say about it.
    const reactions: [number, string][] = [];
    for (const [seat, bot] of this.bots) {
      const emoji = bot.observe(result.events);
      if (emoji) reactions.push([seat, emoji]);
    }
    this.enqueue(result, reactions);
  }

  /** Animate results strictly in order; ask for the next action once the board has caught up. */
  private enqueue(result: Result, reactions: [number, string][] = []): void {
    this.queued++;
    this.chain = this.chain.then(async () => {
      if (!this.alive) return;
      await this.view.play(result.events, result.state, (e) => this.onEvent(e));
      if (!this.alive) return;
      for (const [seat, emoji] of reactions) this.emote(seat, emoji);
      this.hud.update(result.state);
      if (--this.queued === 0) this.prompt();
    });
  }

  private onEvent(e: GameEvent): void {
    const name = (seat: number) => this.seats.find((s) => s.seat === seat)?.name ?? '';
    if (e.type === 'roll') (this.rolls[e.seat] ??= []).push(e.value);
    else if (e.type === 'turn') this.hud.setTurn(e.seat);
    else if (e.type === 'pass') {
      this.hud.toast(
        e.reason === 'threeSixes' ? `Three sixes! ${name(e.seat)} loses the turn`
          : e.reason === 'retry' ? 'No six — roll again'
            : 'No move available',
      );
    } else if (e.type === 'capture') this.hud.toast(`${name(e.by)} captured ${name(e.seat)}!`);
    else if (e.type === 'power') this.hud.toast(e.kind === 'shield' ? 'Shield up!' : e.kind === 'dash' ? `Dash! +3` : 'Bonus roll!');
  }

  private prompt(): void {
    clearTimeout(this.timer);
    const s = this.state;
    if (s.phase === 'over') {
      this.hud.setTurn(-1);
      this.o.onOver(s);
      return;
    }
    const seat = currentPlayer(s).seat;
    const info = this.seats.find((x) => x.seat === seat)!;
    this.hud.setTurn(seat);
    const authoritative = this.o.role !== 'guest';

    if (authoritative && (info.kind === 'bot' || info.away)) {
      this.timer = window.setTimeout(() => this.botAct(), (s.phase === 'roll' ? 520 : 420) / this.view.speed);
      return;
    }

    if (this.isLocalHuman(seat)) {
      this.inputOpen = true;
      if (s.phase === 'roll') {
        this.view.setDiceActive(true);
        this.hud.hint(seat, 'Tap the dice');
      } else if (new Set(s.legal.map((t) => currentPlayer(s).tokens[t])).size === 1) {
        // Every legal token stands on the same square, so there is no real choice to make.
        this.timer = window.setTimeout(() => this.localInput({ type: 'move', token: s.legal[0] }), 280);
        return;
      } else {
        this.view.setPickable(seat, s.legal);
        this.hud.hint(seat, 'Pick a token');
      }
    }

    // Online, nobody can hold the table hostage: after the limit a bot plays the turn.
    if (this.o.role === 'host') this.timer = window.setTimeout(() => this.botAct(), TURN_LIMIT_MS);
  }

  /** Have a bot play the current turn: the seat's own bot, or a stand-in if a person sits there. */
  private botAct(): void {
    if (!this.alive || this.state.phase === 'over') return;
    const s = this.state;
    if (s.phase === 'roll') return this.apply({ type: 'roll' });
    const seat = currentPlayer(s).seat;
    const info = this.seats.find((x) => x.seat === seat)!;
    if (info.kind !== 'bot' || !info.bot) {
      // A stand-in plays one move cold, with no memory of the game and no plan.
      return this.apply({ type: 'move', token: pickMove(s, STAND_IN) });
    }
    // A seated bot keeps its memory, and its plan, for the whole game.
    let bot = this.bots.get(seat);
    if (!bot) this.bots.set(seat, bot = new Bot(characterOf(info.bot, info.level ?? 'pro'), seat));
    const token = bot.move(s);
    const tell = bot.tell();
    if (tell) this.emote(seat, tell);
    this.apply({ type: 'move', token });
  }
}

export function botSeat(seat: number, bot: BotId, level: Level): SeatInfo {
  return { seat, name: CAST[bot].name, kind: 'bot', bot, level, owner: 'bot' };
}
