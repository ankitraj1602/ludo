// One running game on this phone. The same class drives a game played on the
// phone itself and a game played on the game server: the only difference is
// who applies actions to the state, this phone or the server.

import { Bot, type BotMemory, type Choice, characterOf, type Level } from './ai/bots';
import type { BotId } from './ai/cast';
import { type Action, currentPlayer, DASH_STEPS, type GameState, homeCount } from './engine/game';
import { type AnyEvent, type AnyState, hasLeft, isSnakes, ofLudo, type PlayId, play, seatOnTurn } from './engine/play';
import { TRACKS } from './engine/snakes';
import { buzz } from './haptics';
import { tipFor } from './help';
import { m } from './i18n';
import type { ClientMsg, FaceId, Link, ServerMsg } from './table/protocol';
import type { Hud, SquareCard } from './ui/hud';
import { artOf, artUrl, linkOf } from './view/art';
import type { BoardView } from './view/scene';

export interface SeatInfo {
  seat: number;
  name: string;
  kind: 'human' | 'bot';
  /** For a person: the picture they chose for themselves, if they did. */
  face?: FaceId;
  /** For a bot: which member of the cast it is and the level it plays at. */
  bot?: BotId;
  level?: Level;
  /** Who plays the seat, as this phone sees it: itself, a bot it runs, or somebody on the server. */
  owner: 'local' | 'bot' | 'remote';
  /** In a game among friends: who the person is, for the group's scoreboard. */
  pid?: string;
  /** In a game with strangers: the mark this phone is given for the person, the same whenever the two meet. */
  tag?: string;
  /** Unset while the person is connected. 'lost': expected back. 'cover': a computer player is playing for them. */
  link?: Exclude<Link, 'ok'>;
}

export interface SessionOptions {
  /** 'local': this phone runs the game. 'online': the game server does, and this phone shows it. */
  role: 'local' | 'online';
  seats: SeatInfo[];
  state: AnyState;
  /** Seat whose yard is drawn nearest the player. */
  viewSeat: number;
  /** Online: where to send what the player does. */
  link?: { send(msg: ClientMsg): void };
  /** Dice rolled before this session began, when it carries on a game already under way. */
  rolls?: Record<number, number[]>;
  /** A game on this phone that is gone on with: the actions played before, */
  log?: Action[];
  /** what each computer player remembered of it, by seat, */
  memories?: Record<number, BotMemory>;
  /** and how many people were playing on this phone when it began. */
  people?: number;
  /**
   * A game this phone runs: something has changed that would have to be
   * written down for the game to be gone on with later (an action was
   * played, or a seat changed hands).
   */
  onChange?: () => void;
  /** Online, among friends: the seat of whoever runs the room. */
  host?: number | null;
  /** Online: whether the player has muted the person in this seat, whose reactions are then not shown. */
  ignores?: (seat: number) => boolean;
  onOver: (state: AnyState) => void;
}

/** How long a bot takes to roll, to play a move it did not have to think about, and the most it adds for a close call. */
const BOT_ROLL_MS = 520;
const BOT_MOVE_MS = 320;
const BOT_PONDER_MS = 900;
/**
 * Online: how long after something is due this phone says so, and how much
 * longer each seat further round the table waits, so that the phones do not
 * all speak at once. The first to speak is enough.
 */
const TICK_MARGIN_MS = 250;
const TICK_STAGGER_MS = 350;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class Session {
  state: AnyState;
  /** Every action applied so far, in order. Enough to replay the game from its seed. */
  readonly log: Action[];
  /** Dice values rolled by each seat. */
  readonly rolls: Record<number, number[]>;
  private queued = 0;
  private chain: Promise<void> = Promise.resolve();
  private timer = 0;
  private dueTimer = 0;
  private decided: { state: AnyState; choice: Choice } | null = null;
  private inputOpen = false;
  /** Whose turn was asked for last, or -1. */
  private lastTurn = -1;
  private alive = true;
  /** Online: the connection is being restored, so nothing can be played for the moment. */
  private held = false;
  /** The bots this device plays for, by seat. Each remembers the game so far. */
  private bots = new Map<number, Bot>();
  /** Online, among friends: the seat of whoever runs the room, who may take out a player who is away. */
  host: number | null;
  /** How many people were playing on this phone when the game began. */
  readonly people: number;

  constructor(
    private view: BoardView,
    private hud: Hud,
    private o: SessionOptions,
  ) {
    this.state = o.state;
    this.log = [...(o.log ?? [])];
    this.rolls = o.rolls ?? {};
    this.host = o.host ?? null;
    this.people = o.people ?? this.here().length;
    view.startGame(o.state, o.viewSeat);
    view.onDice = () => this.localInput({ type: 'roll' });
    view.onToken = (seat, token) => {
      if (seat === seatOnTurn(this.state)) this.localInput({ type: 'move', token });
    };
    view.onSquare = (square, high) => this.look(square, high);
    this.prompt();
  }

  get seats(): SeatInfo[] {
    return this.o.seats;
  }

  /** The game has been played to its end. */
  get over(): boolean {
    return this.state.phase === 'over';
  }

  /** Which game this is. */
  get mode(): PlayId {
    return this.state.mode;
  }

  get viewSeat(): number {
    return this.o.viewSeat;
  }

  // ---------------------------------------------------- somebody has to go

  /** The people playing on this phone who are still in the game. */
  here(): SeatInfo[] {
    return this.seats.filter((s) => s.kind === 'human' && s.owner === 'local' && !hasLeft(this.state, s.seat));
  }

  private mayGo(seat: number): SeatInfo | null {
    if (this.o.role !== 'local' || this.over) return null;
    return this.here().find((s) => s.seat === seat) ?? null;
  }

  /**
   * A game on one phone: somebody has to go, and is taken out of the game.
   * Their pieces come off the board and the others play on, as when a player
   * leaves a game with strangers.
   */
  takeOut(seat: number): boolean {
    if (!this.mayGo(seat)) return false;
    this.apply({ type: 'leave', seat });
    return true;
  }

  /** A game on one phone: somebody has to go, and a computer player takes their seat from here on. */
  handOver(seat: number, bot: BotId, level: Level): boolean {
    const info = this.mayGo(seat);
    if (!info) return false;
    Object.assign(info, { kind: 'bot', owner: 'bot', bot, level });
    this.hud.reseat(info, this.state);
    this.o.onChange?.();
    // If it was their turn the computer player takes it, once the board has caught up.
    if (this.queued === 0) {
      this.closeInput();
      this.prompt();
    }
    return true;
  }

  dispose(): void {
    this.alive = false;
    clearTimeout(this.timer);
    clearTimeout(this.dueTimer);
    this.view.onDice = this.view.onToken = this.view.onSquare = null;
    this.view.setDiceActive(false);
    this.view.setPickable(-1, []);
  }

  // ------------------------------------------------------------------ online

  /** The connection is gone. Nothing can be played until it is back, when a new session takes over. */
  hold(): void {
    this.held = true;
    clearTimeout(this.dueTimer);
    this.closeInput();
  }

  /** A message about the game arrived from the server. */
  fromServer(msg: ServerMsg): void {
    if (!this.alive) return;
    if (msg.t === 'update') {
      // Rebuild the action log from what we were shown, to verify the dice afterwards. (In Snakes & Ladders a
      // roll is the whole turn; the pawn's walk is part of it, not an action of its own.)
      for (const e of msg.events) {
        if (e.type === 'roll') this.log.push({ type: 'roll' });
        else if (e.type === 'move' && !e.dash) this.log.push({ type: 'move', token: e.token });
        else if (e.type === 'leave') this.log.push({ type: 'leave', seat: e.seat });
      }
      this.state = msg.state;
      this.enqueue({ state: msg.state, events: msg.events }, [], Number(msg.pause) || 0);
    } else if (msg.t === 'emote') {
      if (this.o.ignores?.(msg.seat)) return;
      // After whatever is still being shown, so a reaction does not come before the move it is about.
      this.chain = this.chain.then(() => {
        if (this.alive) this.hud.emote(msg.seat, String(msg.emoji));
      });
    } else if (msg.t === 'link') {
      const info = this.seats.find((s) => s.seat === msg.seat);
      if (info?.kind !== 'human') return;
      if (msg.link === 'lost' || msg.link === 'cover') info.link = msg.link;
      else delete info.link;
      if (Number.isInteger(msg.host)) this.host = Number(msg.host);
      this.hud.setLink(info.seat, info.link ?? 'ok');
      // Whoever runs the room may take them out, and is told how.
      if (msg.link === 'cover' && this.host === this.o.viewSeat) this.hud.toast(m.game.awayHost(info.name));
    } else if (msg.t === 'due') {
      this.dueIn(Number(msg.due) || 0);
    }
  }

  /**
   * The server runs no clock. It says in how long something is due (a turn
   * running out, a lost player's time to come back), and a phone tells it when
   * that time has come. If another phone was quicker, the server just says
   * what is due next.
   */
  private dueIn(ms: number): void {
    clearTimeout(this.dueTimer);
    if (this.held) return;
    const place = Math.max(
      0,
      this.seats.findIndex((s) => s.seat === this.o.viewSeat),
    );
    this.dueTimer = window.setTimeout(() => this.o.link?.send({ t: 'tick' }), ms + TICK_MARGIN_MS + place * TICK_STAGGER_MS);
  }

  /** Send a reaction from the local player. */
  sendEmote(emoji: string): void {
    this.o.link?.send({ t: 'emote', emoji });
  }

  private emote(seat: number, emoji: string): void {
    this.hud.emote(seat, emoji);
  }

  // ------------------------------------------------------------------- flow

  private isLocalHuman(seat: number): boolean {
    const info = this.seats.find((s) => s.seat === seat)!;
    return info.kind === 'human' && info.owner === 'local';
  }

  /** The button that rolls was pressed. It does what a tap on the die does. */
  roll(): void {
    this.localInput({ type: 'roll' });
  }

  private localInput(action: Exclude<Action, { type: 'leave' }>): void {
    const s = this.state;
    if (!this.inputOpen || !this.isLocalHuman(seatOnTurn(s))) return;
    if (action.type === 'roll' ? s.phase !== 'roll' : isSnakes(s) || s.phase !== 'move' || !s.legal.includes(action.token)) return;
    this.closeInput();
    if (this.o.role === 'online') this.o.link?.send({ t: 'act', action });
    else this.apply(action);
  }

  private closeInput(): void {
    this.inputOpen = false;
    clearTimeout(this.timer);
    this.view.setDiceActive(false);
    this.view.setPickable(-1, []);
    this.hud.asked();
  }

  /** Apply an action to the real state. Only for a game this phone runs. */
  private apply(action: Action): void {
    const result = play(this.state, action);
    if (!result.events.length) return;
    this.closeInput();
    this.state = result.state;
    this.log.push(action);
    // Every bot sees what happened; some of them have something to say about it.
    const reactions: [number, string][] = [];
    if (ofLudo(result)) {
      for (const [seat, bot] of this.bots) {
        const emoji = bot.observe(result.events);
        if (emoji) reactions.push([seat, emoji]);
      }
    }
    this.o.onChange?.();
    this.enqueue(result, reactions);
  }

  /**
   * Animate results strictly in order; ask for the next action once the board
   * has caught up. `pause` is how long a computer player on the server should
   * seem to think before its move is shown.
   */
  private enqueue(result: { state: AnyState; events: AnyEvent[] }, reactions: [number, string][] = [], pause = 0): void {
    this.queued++;
    this.chain = this.chain.then(async () => {
      if (!this.alive) return;
      if (pause > 0) await sleep(Math.min(pause, 3000) / this.view.speed);
      if (!this.alive) return;
      await this.view.play(result.events, result.state, (e) => this.onEvent(e, result.state));
      if (!this.alive) return;
      for (const [seat, emoji] of reactions) this.emote(seat, emoji);
      this.hud.update(result.state);
      if (--this.queued === 0) this.prompt();
    });
  }

  /** Snakes & Ladders: a square as the cards show it, with its drawing if it has one. */
  private card(square: number): SquareCard {
    if (!isSnakes(this.state)) return { square };
    const track = TRACKS[this.state.mode];
    const id = artOf(track).get(square);
    const link = linkOf(track, square);
    return {
      square,
      picture: id && artUrl(id),
      label: id && m.art[id],
      tone: link?.from !== square ? undefined : link.kind === 'ladder' ? 'up' : 'down',
    };
  }

  /** Snakes & Ladders: a tap on a square shows its drawing, and both ends of a ladder or a snake that touches it. */
  private look(square: number, high: boolean): void {
    if (!isSnakes(this.state)) return;
    const link = linkOf(TRACKS[this.state.mode], square);
    const squares = link ? [link.from, link.to] : [square];
    this.view.highlight(squares);
    const cards = squares.map((n) => this.card(n));
    if (cards.some((card) => card.picture)) this.hud.peek(cards, link ? link.kind : null, high);
  }

  private onEvent(e: AnyEvent, after: AnyState): void {
    const name = (seat: number) => this.seats.find((s) => s.seat === seat)?.name ?? '';
    if (e.type === 'roll') this.rolls[e.seat] = [...(this.rolls[e.seat] ?? []), e.value];
    else if (e.type === 'turn') this.hud.setTurn(e.seat);
    else if (e.type === 'leave') {
      this.hud.setLeft(e.seat);
      this.hud.toast(m.hud.leftGame(name(e.seat)));
    } else if (e.type === 'pass') {
      this.hud.toast(e.reason === 'threeSixes' ? m.hud.threeSixes(name(e.seat)) : e.reason === 'retry' ? m.hud.noSix : m.hud.noMove);
    } else if (e.type === 'jump') {
      this.hud.travel(e.kind, this.card(e.from), this.card(e.to));
    } else if (e.type === 'capture') {
      this.hud.toast(m.hud.captured(name(e.by), name(e.seat)));
      if (this.isLocalHuman(e.seat) || this.isLocalHuman(e.by)) buzz('hit');
    } else if (e.type === 'home' && !isSnakes(after)) {
      const player = after.players.find((p) => p.seat === e.seat);
      if (player) this.hud.homecoming(e.seat, homeCount(after, player));
      if (this.isLocalHuman(e.seat)) buzz('win');
    } else if (e.type === 'power')
      this.hud.toast(e.kind === 'shield' ? m.hud.shield : e.kind === 'dash' ? m.hud.dash(DASH_STEPS) : m.hud.bonus);
  }

  private prompt(): void {
    clearTimeout(this.timer);
    if (this.held) return;
    const s = this.state;
    if (s.phase === 'over') {
      this.hud.setTurn(-1);
      clearTimeout(this.dueTimer);
      this.o.onOver(s);
      return;
    }
    const seat = seatOnTurn(s);
    const info = this.seats.find((x) => x.seat === seat)!;
    this.hud.setTurn(seat);
    if (!this.isLocalHuman(seat)) this.lastTurn = seat;

    if (this.o.role === 'local' && info.kind === 'bot') {
      // A bot makes up its mind as its turn starts, then takes as long over the
      // move as the choice was close: at once if forced, a moment if it had to think.
      const wait = s.phase === 'roll' || isSnakes(s) ? BOT_ROLL_MS : BOT_MOVE_MS + this.botChoice(s).doubt * BOT_PONDER_MS;
      this.timer = window.setTimeout(() => this.botAct(), wait / this.view.speed);
      return;
    }

    if (this.isLocalHuman(seat)) {
      this.inputOpen = true;
      // The turn has come round from somebody else, and the player may be looking elsewhere.
      if (this.lastTurn !== seat && this.lastTurn >= 0) buzz('turn');
      this.lastTurn = seat;
      if (s.phase === 'roll' || isSnakes(s)) {
        this.view.setDiceActive(true);
        this.hud.ask(seat, 'roll', tipFor(s, seat, 'roll'));
      } else if (new Set(s.legal.map((t) => currentPlayer(s).tokens[t])).size === 1) {
        // Every legal token stands on the same square, so there is no real choice to make.
        this.timer = window.setTimeout(() => this.localInput({ type: 'move', token: s.legal[0] }), 280);
      } else {
        this.view.setPickable(seat, s.legal, s.die ?? 0);
        this.hud.ask(seat, 'pick', tipFor(s, seat, 'pick'));
      }
    }
  }

  /** What each computer player this phone plays for remembers of the game, by seat. */
  memories(): Record<number, BotMemory> {
    const memories: Record<number, BotMemory> = {};
    for (const [seat, bot] of this.bots) memories[seat] = bot.memory();
    // One that has not had to choose a move since the game was gone on with still remembers what it did before.
    for (const info of this.seats) {
      const before = this.o.memories?.[info.seat];
      if (info.kind === 'bot' && before && !this.bots.has(info.seat)) memories[info.seat] = before;
    }
    return memories;
  }

  /** Have the seat's bot play the current turn. */
  private botAct(): void {
    const s = this.state;
    if (!this.alive || s.phase === 'over') return;
    if (s.phase === 'roll' || isSnakes(s)) return this.apply({ type: 'roll' });
    this.apply({ type: 'move', token: this.botChoice(s).token });
  }

  /** What the bot on turn plays in the current position. It decides once, however often it is asked. */
  private botChoice(s: GameState): Choice {
    if (this.decided?.state === s) return this.decided.choice;
    const seat = currentPlayer(s).seat;
    const info = this.seats.find((x) => x.seat === seat)!;
    // A seated bot keeps its memory, and its plan, for the whole game.
    let bot = this.bots.get(seat);
    if (!bot) {
      bot = new Bot(characterOf(info.bot ?? 'prof', info.level ?? 'pro'), seat, undefined, this.o.memories?.[seat]);
      this.bots.set(seat, bot);
    }
    const choice = bot.choose(s);
    const tell = bot.tell();
    if (tell) this.emote(seat, tell);
    this.decided = { state: s, choice };
    return choice;
  }
}

export function botSeat(seat: number, bot: BotId, level: Level): SeatInfo {
  return { seat, name: m.cast[bot].name, kind: 'bot', bot, level, owner: 'bot' };
}
