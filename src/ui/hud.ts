// In-game overlay: the players' tags round the board, small so that the board
// has the screen, the menu between the two at the top, the bar under the board that says whose turn it is and rolls the die, voice
// notes and reactions, toasts, and the result card.

import type { BotId } from '../ai/cast';
import { homeCount } from '../engine/game';
import { type AnyState, hasLeft, inTeams, isSnakes, ranking } from '../engine/play';
import type { Tip } from '../help';
import { m } from '../i18n';
import type { SeatInfo } from '../session';
import type { Link } from '../table/protocol';
import { sfx } from '../view/audio';
import { type ScreenRect, SEAT_COLORS, SIDE_LAYOUT_ASPECT } from '../view/scene';
import { portrait } from './art/faces';
import { logo } from './art/logo';
import { type Child, h } from './dom';
import { type IconId, icon } from './icons';
import { likeness } from './widgets';

// Where each player's panel sits, going clockwise from the viewer's own seat.
const SLOTS: Record<number, string[]> = {
  4: ['bl', 'tl', 'tr', 'br'],
  6: ['bl', 'ml', 'tl', 'tr', 'mr', 'br'],
};
const EMOTES = ['👍', '😂', '😮', '😭', '🔥', '🙏'];
/** Heights in CSS pixels of what is drawn above and below the board; styles.css lays it out to match. Everything else is the board's. */
const TAGS = 46;
const SECOND_ROW = 42;
/** The logo stands over the tags if there is at least this much room for it, and takes no more than the second. */
const LOGO_ROOM = [64, 108];
const TURN_BAR = 62;

/** What the microphone button shows: ready, waiting for the microphone, recording, resting after a note, or switched off for this player. */
export type MicState = 'idle' | 'wait' | 'recording' | 'resting' | 'off';

/** Voice notes, in a game that has them. */
export interface VoiceHandlers {
  /** This phone can record. Without that there is no button, and voice notes are only heard. */
  canSpeak: boolean;
  /** A game in teams: the button has a switch beside it for who the note is for. */
  teams: boolean;
  /** The button was pressed, and released. `cancel`: the thumb slid away first. `team`: for the player's own side only. */
  onHold: (team: boolean) => void;
  onRelease: (cancel: boolean, team: boolean) => void;
  /** The speaker on a player's panel was tapped. */
  onReplay: (seat: number) => void;
  /** The sound control went to or from its middle state: sound on, but no voice notes in this game. */
  onQuiet: (quiet: boolean) => void;
}

/** How far the thumb slides from the microphone button, in CSS pixels, before letting go cancels the note. */
const SLIDE_AWAY = 70;

/** What the player whose turn it is has to do: roll the die, or choose which piece to move. */
export type Ask = 'roll' | 'pick';

export interface HudHandlers {
  onLeave: () => void;
  /** The button that rolls the die was pressed. */
  onRoll: () => void;
  onEmote?: (emoji: string) => void;
  /** The player tapped a bot's picture. */
  onBot?: (bot: BotId) => void;
  /** The player tapped a person's picture, their own included. Only in a game with people on other phones. */
  onPerson?: (seat: number) => void;
  onSpeed: (fast: boolean) => void;
  voice?: VoiceHandlers;
}

interface Panel {
  root: HTMLElement;
  /** The small mark on the corner of the picture: a computer player, or somebody who is away or gone. */
  mark: HTMLElement;
}

/** A square of the Snakes & Ladders board, as a card or a toast shows it. */
export interface SquareCard {
  square: number;
  /** Where its drawing is to be had, and what the drawing shows, if it has one. */
  picture?: string;
  label?: string;
  /** Whether a ladder starts on it, or a snake. */
  tone?: 'up' | 'down';
}

/** What takes a pawn from one square to another in Snakes & Ladders. */
export type Way = 'snake' | 'ladder';

const PEEK_MS = 2600;

const TIP_ICONS: Record<Tip, IconId[]> = { roll: ['die'], six: ['die', 'arrow', 'pawn'], pick: ['pawn'], climb: ['ladder', 'snake'] };

export class Hud {
  private panels = new Map<number, Panel>();
  private toasts = h('div', { class: 'toasts' });
  private peekBox = h('div', { class: 'peek', hidden: true });
  private peekTimer = 0;
  /** Help for somebody's first turns, over the bar of the turn (see help.ts). */
  private tipBox = h('div', { class: 'tip', role: 'status', hidden: true });
  private note = h('div', { class: 'banner', hidden: true });
  private seats: SeatInfo[] = [];
  private toWin = 4;
  /** The logo, over a board that leaves room for it. */
  private logo = logo('over');
  /** Two rows of tags above the board, not one. */
  private twoRows = false;
  /** The bar under the board: its button, and the words and the colour on it. */
  private turnBar: { button: HTMLButtonElement; picture: HTMLElement; label: HTMLElement } | null = null;
  private handlers: HudHandlers | null = null;
  private viewSeat = 0;
  /** Whose turn the bar under the board shows. */
  private turn = -1;
  private mic: HTMLElement | null = null;
  /** Takes the microphone button away, letting go of a note that is being recorded. */
  private dropMic: () => void = () => {};

  constructor(private root: HTMLElement) {}

  mount(seats: SeatInfo[], viewSeat: number, state: AnyState, handlers: HudHandlers): void {
    // The panels sit round the board as the seats sit round a Ludo board, in Snakes & Ladders too.
    const arms = isSnakes(state) ? (state.players.length > 4 ? 6 : 4) : state.arms;
    this.seats = seats;
    this.toWin = isSnakes(state) ? 0 : state.rules.tokensToWin;
    this.twoRows = isSnakes(state) && arms === 6;
    this.handlers = handlers;
    this.viewSeat = viewSeat;
    this.panels.clear();
    this.toasts.replaceChildren();
    const nodes: HTMLElement[] = [];

    for (const info of seats) {
      const corner = SLOTS[arms][(info.seat - viewSeat + arms) % arms];
      const mark = h('span', { class: 'mark', hidden: true });
      const root = h('div', { class: `panel ${corner}`, style: `--c:${SEAT_COLORS[info.seat]}` }, this.tag(info, handlers), mark);
      if (inTeams(state)) root.append(h('span', { class: 'team' }, info.seat % 2 === 0 ? 'A' : 'B'));
      this.panels.set(info.seat, { root, mark });
      nodes.push(root);
    }
    this.note = h('div', { class: 'banner', hidden: true });

    this.logo.hidden = true;
    nodes.push(this.logo, this.menu(handlers));

    // Under the board: whose turn it is, as a button that rolls the die when the turn is this phone's. Beside it,
    // in a game with people on other phones, the microphone and the reactions.
    this.mic = null;
    this.dropMic = () => {};
    const picture = h('span', { class: 'picture' });
    const label = h('span', { class: 'label' });
    const button = h(
      'button',
      {
        class: 'roll wait',
        disabled: true,
        onclick: () => {
          if (button.classList.contains('go')) handlers.onRoll();
        },
      },
      picture,
      label,
    );
    this.turnBar = { button, picture, label };
    this.tipBox.hidden = true;
    const bar = h('div', { class: 'turn-bar' }, button, this.tipBox);
    if (handlers.onEmote) {
      const tray = h(
        'div',
        { class: 'emote-tray', hidden: true },
        ...EMOTES.map((e) =>
          h(
            'button',
            {
              class: 'emote-btn',
              onclick: () => {
                tray.hidden = true;
                handlers.onEmote!(e);
              },
            },
            e,
          ),
        ),
      );
      const open = h(
        'button',
        {
          class: 'tool tall',
          title: m.hud.reactions,
          'aria-label': m.hud.reactions,
          onclick: () => {
            tray.hidden = !tray.hidden;
          },
        },
        icon('smile'),
      );
      bar.append(...(handlers.voice?.canSpeak ? this.micButton(handlers.voice) : []), open, tray);
    }
    nodes.push(bar);
    clearTimeout(this.peekTimer);
    this.peekBox.hidden = true;
    nodes.push(this.toasts, this.peekBox, this.note);
    this.root.replaceChildren(...nodes);
    this.root.classList.toggle('six', arms === 6);
    this.root.classList.toggle('two-rows', this.twoRows);
    this.update(state);
    for (const info of seats) if (info.link) this.setLink(info.seat, info.link);
  }

  /**
   * One button between the two tags at the top, and what opens from it: the
   * sound, the speed, and the way out. Each is a picture and a word. They are
   * wanted once a game at most, and the board has better use for the room.
   */
  private menu(handlers: HudHandlers): HTMLElement {
    const row = (picture: IconId, word: string, press: () => void) => {
      const glyph = h('span', { class: 'glyph' }, icon(picture));
      const label = h('span', {}, word);
      return { node: h('button', { class: 'menu-row', onclick: press }, glyph, label), glyph, label };
    };
    const open = (on: boolean) => {
      list.hidden = veil.hidden = !on;
    };

    // Sound on, and off. A game with voice notes has a state between the two: sound on, but no voice notes in this game.
    const voice = handlers.voice;
    const levels: [IconId, string][] = [['sound', m.voice.soundOn], ...(voice ? [['micOff', m.voice.soundOnly] as [IconId, string]] : [])];
    levels.push(['mute', m.voice.soundOff]);
    let level = sfx.isMuted() ? levels.length - 1 : 0;
    const sound = row(...levels[level], () => {
      level = (level + 1) % levels.length;
      sfx.setMuted(level === levels.length - 1);
      sound.glyph.replaceChildren(icon(levels[level][0]));
      sound.label.textContent = levels[level][1];
      voice?.onQuiet(level > 0);
    });
    let fast = false;
    const speed = row('go', m.hud.slow, () => {
      fast = !fast;
      speed.glyph.replaceChildren(icon(fast ? 'bolt' : 'go'));
      speed.label.textContent = fast ? m.hud.fast : m.hud.slow;
      handlers.onSpeed(fast);
    });
    const leave = row('leave', m.hud.leave, () => {
      open(false);
      handlers.onLeave();
    });
    const list = h('div', { class: 'menu-list', hidden: true }, sound.node, speed.node, leave.node);
    const veil = h('div', { class: 'menu-veil', hidden: true, onclick: () => open(false) });
    const button = h(
      'button',
      { class: 'tool', title: m.hud.menu, 'aria-label': m.hud.menu, onclick: () => open(list.hidden === true) },
      icon('menu'),
    );
    return h('div', { class: 'topbar' }, veil, button, list);
  }

  /**
   * The microphone button: held to record, let go to send, slid away to
   * cancel. A ring round it fills while a note is recorded and empties while
   * the button rests afterwards. In a game in teams a switch beside it says
   * who the note is for.
   */
  private micButton(voice: VoiceHandlers): HTMLElement[] {
    let team = false;
    let from: { x: number; y: number } | null = null;
    let away = false;
    const ring = h('span', { class: 'ring' });
    const mic = h(
      'button',
      { class: 'mic', title: m.voice.hold, 'aria-label': m.voice.title },
      ring,
      h('span', { class: 'glyph' }, icon('mic')),
    );
    const let_go = (cancel: boolean) => {
      if (!from) return;
      from = null;
      mic.classList.remove('away');
      voice.onRelease(cancel, team);
    };
    mic.addEventListener('pointerdown', (e) => {
      if (mic.classList.contains('resting')) return;
      e.preventDefault();
      try {
        // So that the release is heard of wherever the thumb has wandered to.
        mic.setPointerCapture(e.pointerId);
      } catch {
        /* a press that cannot be followed is still a press */
      }
      from = { x: e.clientX, y: e.clientY };
      away = false;
      voice.onHold(team);
    });
    mic.addEventListener('pointermove', (e) => {
      if (!from) return;
      away = Math.hypot(e.clientX - from.x, e.clientY - from.y) > SLIDE_AWAY;
      mic.classList.toggle('away', away);
    });
    mic.addEventListener('pointerup', () => let_go(away));
    mic.addEventListener('pointercancel', () => let_go(true));
    // A long press must not bring up the phone's own menu over the game.
    mic.addEventListener('contextmenu', (e) => e.preventDefault());
    this.mic = mic;
    this.dropMic = () => {
      let_go(true);
      this.mic = null;
      const who = mic.previousElementSibling;
      if (who?.classList.contains('voice-to')) who.remove();
      mic.remove();
    };
    if (!voice.teams) return [mic];
    const who = h(
      'button',
      {
        class: 'tool tall voice-to',
        title: m.voice.toAll,
        onclick: () => {
          team = !team;
          who.replaceChildren(icon(team ? 'friends' : 'everyone'));
          who.title = team ? m.voice.toTeam : m.voice.toAll;
          this.toast(team ? m.voice.toTeam : m.voice.toAll);
        },
      },
      icon('everyone'),
    );
    return [who, mic];
  }

  /** What the microphone button shows. With 'recording' and 'resting', `ms` is how long the ring takes to go round. */
  micState(state: MicState, ms = 0): void {
    const mic = this.mic;
    if (!mic) return;
    mic.className = `mic ${state}`;
    mic.style.setProperty('--ms', `${ms}ms`);
    mic.querySelector('.glyph')!.replaceChildren(icon(state === 'off' ? 'micOff' : 'mic'));
  }

  /** A player's voice note is playing, or has stopped. Their panel shows a speaker, which stays to be tapped for the note again. */
  speaking(seat: number, on: boolean): void {
    const panel = this.panels.get(seat);
    if (!panel) return;
    panel.root.classList.toggle('speaking', on);
    if (panel.root.querySelector('.speaker')) return;
    panel.root.append(
      h('button', { class: 'speaker', title: m.voice.again, onclick: () => this.handlers?.voice?.onReplay(seat) }, icon('sound')),
    );
  }

  /** Mark a player this phone does not want to hear. */
  setMuted(seat: number, muted: boolean): void {
    const root = this.panels.get(seat)?.root;
    if (!root) return;
    root.classList.toggle('muted', muted);
    root.querySelector('.muted-mark')?.remove();
    if (muted) root.append(h('span', { class: 'muted-mark' }, icon('mute')));
  }

  /** A message across the top of the game for as long as something is being sorted out. Null takes it away. */
  banner(text: string | null): void {
    this.note.hidden = !text;
    this.note.textContent = text ?? '';
  }

  /** A player's tag: their picture and their name, and nothing else. A tap says a little more about them. */
  private tag(info: SeatInfo, handlers: HudHandlers): HTMLElement {
    const bot = info.kind === 'bot' ? info.bot : undefined;
    const inside = [
      h('span', { class: 'avatar' }, bot ? portrait(bot) : likeness(info.name, info.face)),
      h('span', { class: 'name' }, info.name),
    ];
    const press = bot ? handlers.onBot && (() => handlers.onBot?.(bot)) : handlers.onPerson && (() => handlers.onPerson?.(info.seat));
    return press
      ? h('button', { class: 'who', title: m.setup.about(info.name), onclick: press }, ...inside)
      : h('div', { class: 'who' }, ...inside);
  }

  /**
   * Space the board must leave free, in CSS pixels, on a screen that is
   * taller than wide: a row of tags above it, and below it another and the
   * bar of the turn, plus the device's own safe areas. With six players the
   * two in the middle have their tags in the corners that a round Ludo board
   * leaves empty. A Snakes & Ladders board has squares in its corners, so
   * there they get a row of their own.
   */
  insets(): { top: number; bottom: number } {
    const style = getComputedStyle(this.root);
    const safeTop = parseFloat(style.paddingTop) || 0;
    const safeBottom = parseFloat(style.paddingBottom) || 0;
    return { top: safeTop + TAGS + (this.twoRows ? SECOND_ROW : 0), bottom: safeBottom + TAGS + TURN_BAR };
  }

  /** Tell the panels where the board is on screen, so they can sit right against it. */
  setBoard(board: ScreenRect): void {
    this.root.style.setProperty('--board-top', `${Math.round(board.top)}px`);
    this.root.style.setProperty('--board-bottom', `${Math.round(board.bottom)}px`);
    const safeTop = parseFloat(getComputedStyle(this.root).paddingTop) || 0;
    const room = board.top - TAGS - (this.twoRows ? SECOND_ROW : 0) - safeTop;
    this.logo.hidden = room < LOGO_ROOM[0] || window.innerWidth >= SIDE_LAYOUT_ASPECT * window.innerHeight;
    this.root.style.setProperty('--logo-height', `${Math.round(Math.min(LOGO_ROOM[1], room - 14))}px`);
    this.root.style.setProperty('--logo-middle', `${Math.round(safeTop + room / 2)}px`);
  }

  update(state: AnyState): void {
    for (const p of state.players) if (hasLeft(state, p.seat)) this.setLeft(p.seat);
  }

  /** One more of a player's pieces is home: their picture over the board for a moment, and a star for each piece they need. */
  homecoming(seat: number, home: number): void {
    const info = this.seats.find((s) => s.seat === seat);
    if (!info || !this.toWin) return;
    this.root.querySelector('.homecoming')?.remove();
    const face = info.kind === 'bot' && info.bot ? portrait(info.bot) : likeness(info.name, info.face);
    const node = h(
      'div',
      { class: 'homecoming', style: `--c:${SEAT_COLORS[seat]}` },
      h('span', { class: 'avatar' }, face),
      h(
        'span',
        { class: 'stars' },
        ...Array.from({ length: this.toWin }, (_, i) =>
          h('i', { class: i < home - 1 ? 'on' : i === home - 1 ? 'on new' : '' }, icon('star')),
        ),
      ),
    );
    this.root.append(node);
    setTimeout(() => node.remove(), 2300);
  }

  /** Whose turn it is now; -1 when it is nobody's, because the game is over. */
  setTurn(seat: number): void {
    for (const [s, panel] of this.panels) panel.root.classList.toggle('active', s === seat);
    this.showTurn(seat, null);
  }

  /** The player on this phone whose turn it is has something to do. */
  ask(seat: number, what: Ask, tip: Tip | null = null): void {
    this.showTurn(seat, what);
    this.tipBox.hidden = !tip;
    if (!tip) return;
    this.tipBox.className = `tip ${what}`;
    this.tipBox.replaceChildren(...TIP_ICONS[tip].map((id) => icon(id)), h('span', {}, m.hud.tips[tip]));
  }

  /** What was asked for has been done, or cannot be done any more. */
  asked(): void {
    this.tipBox.hidden = true;
    this.showTurn(this.turn, null);
  }

  /**
   * The bar under the board. It always says whose turn it is, in that player's
   * colour. When this phone has to roll it is the button to roll with, large
   * and near the thumb; when a piece has to be chosen it says so.
   */
  private showTurn(seat: number, what: Ask | null): void {
    this.turn = seat;
    const bar = this.turnBar;
    if (!bar) return;
    const info = this.seats.find((s) => s.seat === seat);
    bar.button.hidden = !info;
    if (!info) return;
    // With one person on this phone their turn can be called theirs; among several, only a name says whose it is.
    const here = this.seats.filter((s) => s.kind === 'human' && s.owner === 'local');
    const mine = here.length === 1 && here[0].seat === seat;
    bar.button.className = `roll ${what === 'roll' ? 'go' : what === 'pick' ? 'choose' : 'wait'}`;
    bar.button.disabled = what !== 'roll';
    bar.button.style.setProperty('--c', SEAT_COLORS[seat]);
    bar.picture.replaceChildren(what === 'roll' ? icon('die') : what === 'pick' ? icon('pawn') : h('i', { class: 'dot' }));
    const who = mine ? m.hud.yourTurn : info.name;
    bar.label.textContent =
      what === 'roll' ? (mine ? m.hud.roll : `${info.name} · ${m.hud.roll}`) : what === 'pick' ? m.hud.pickToken : who;
  }

  /** Mark a player who is out of the game: greyed, struck through and stamped, so nobody waits for them. */
  setLeft(seat: number): void {
    const panel = this.panels.get(seat);
    if (!panel || panel.root.classList.contains('left')) return;
    panel.root.classList.add('left');
    panel.root.classList.remove('active', 'away');
    this.setMark(seat, 'leave', m.hud.left);
    // Whoever is out of the game has no more to say in it.
    if (seat === this.viewSeat) this.dropMic();
  }

  /** A seat has changed hands: a computer player has taken over from a person. The panel is drawn for who has it now. */
  reseat(info: SeatInfo, state: AnyState): void {
    const panel = this.panels.get(info.seat);
    if (!panel || !this.handlers) return;
    panel.root.firstElementChild?.replaceWith(this.tag(info, this.handlers));
    if (!hasLeft(state, info.seat)) this.setMark(info.seat, null);
  }

  /** Show whether a person's phone is connected: fine, lost and expected back, or gone with a bot playing for them. */
  setLink(seat: number, link: Link): void {
    const panel = this.panels.get(seat);
    if (!panel || panel.root.classList.contains('left')) return;
    panel.root.classList.toggle('away', link !== 'ok');
    if (link === 'lost') this.setMark(seat, 'wait', m.hud.connecting);
    else if (link === 'cover') this.setMark(seat, 'computer', m.hud.covering);
    else this.setMark(seat, null);
  }

  /** A small mark on the corner of a player's picture, and what it means in words for whoever cannot see it. */
  private setMark(seat: number, picture: IconId | null, word = ''): void {
    const mark = this.panels.get(seat)?.mark;
    if (!mark) return;
    mark.hidden = !picture;
    mark.title = word;
    mark.replaceChildren(...(picture ? [icon(picture)] : []));
  }

  toast(text: string): void {
    this.say('toast', text);
  }

  private say(cls: string, ...kids: Child[]): void {
    const node = h('div', { class: cls }, ...kids);
    this.toasts.append(node);
    while (this.toasts.childElementCount > 2) this.toasts.firstElementChild!.remove();
    setTimeout(() => node.remove(), 2200);
  }

  /** A pawn went up a ladder or down a snake. Drawings and digits only: it reads the same in every language. */
  travel(by: Way, from: SquareCard, to: SquareCard): void {
    const drawing = (card: SquareCard) => card.picture && h('img', { src: card.picture, alt: '' });
    this.say(`toast travel ${by}`, drawing(from), String(from.square), icon(by), String(to.square), drawing(to));
  }

  /**
   * A closer look at a square of the board, or at the two a ladder or a snake joins. It goes by itself, and is
   * shown in the half of the screen that was not tapped, so that it does not cover the squares it is about.
   */
  peek(cards: SquareCard[], by: Way | null, high: boolean): void {
    const figures = cards.map((card) =>
      h(
        'figure',
        {},
        h(
          'div',
          { class: `sq ${card.tone ?? ''}` },
          h('b', {}, String(card.square)),
          card.picture && h('img', { src: card.picture, alt: '' }),
        ),
        card.label && h('figcaption', {}, card.label),
      ),
    );
    this.peekBox.replaceChildren(
      ...(by && figures.length === 2 ? [figures[0], h('span', { class: `go ${by}` }, icon(by)), figures[1]] : figures),
    );
    this.peekBox.className = `peek ${high ? 'below' : 'above'}`;
    this.peekBox.hidden = false;
    clearTimeout(this.peekTimer);
    this.peekTimer = window.setTimeout(() => {
      this.peekBox.hidden = true;
    }, PEEK_MS);
  }

  emote(seat: number, emoji: string): void {
    const panel = this.panels.get(seat);
    if (!panel) return;
    const node = h('div', { class: 'emote-pop' }, emoji);
    panel.root.append(node);
    setTimeout(() => node.remove(), 1800);
  }

  /** Result card with final standings. */
  result(state: AnyState, extra: Node[], actions: Node[]): void {
    const name = (seat: number) => this.seats.find((s) => s.seat === seat)?.name ?? '';
    // With one person on this phone the result can be said to them directly, which names alone cannot do among strangers.
    const mine = this.seats.filter((s) => s.kind === 'human' && s.owner === 'local');
    const me = mine.length === 1 ? mine[0].seat : -1;
    const won = state.winners.includes(me);
    const title = won ? (state.winners.length > 1 ? m.hud.teamWins : m.hud.youWin) : m.hud.wins(state.winners.map(name));
    const order = ranking(state);
    // Whoever did not win is told where they came. Between two sides there is nothing to tell but who won.
    const place = me >= 0 && !won && !inTeams(state) && !hasLeft(state, me) ? order.indexOf(me) + 1 : 0;
    const reached = (seat: number): Child => {
      // In Snakes & Ladders, the square the pawn stands on, drawn as a square.
      if (isSnakes(state)) return h('b', { class: 'at' }, String(state.players.find((x) => x.seat === seat)?.at ?? 0));
      return m.hud.home(homeCount(state, state.players.find((x) => x.seat === seat)!));
    };
    const rows = order.map((seat, i) => {
      const left = hasLeft(state, seat);
      return h(
        'div',
        { class: `rank${left ? ' gone' : ''}${seat === me ? ' me' : ''}`, style: `--c:${SEAT_COLORS[seat]}` },
        h('span', { class: 'place' }, left ? icon('leave') : state.winners.includes(seat) ? icon('trophy') : `${i + 1}`),
        h('span', { class: 'dot' }),
        h('span', { class: 'rname' }, name(seat)),
        h('span', { class: 'rhome' }, left ? m.hud.left : reached(seat)),
      );
    });
    this.root.append(
      h(
        'div',
        { class: 'screen' },
        h(
          'div',
          { class: 'card result' },
          // The winner's colour, with the cup in it: lit up when the cup is this player's.
          h('div', { class: won ? 'crest won' : 'crest', style: `--c:${SEAT_COLORS[state.winners[0] ?? 0]}` }, icon('trophy')),
          h('h2', {}, title),
          place > 0 && h('p', { class: 'tag' }, m.hud.yourPlace(place)),
          ...rows,
          ...extra,
          h('div', { class: 'row' }, ...actions),
        ),
      ),
    );
  }

  clear(): void {
    this.turnBar = null;
    this.panels.clear();
    this.root.replaceChildren();
  }
}
