// In-game overlay: the four player panels, toasts, reactions and the result card.

import { type BotId, CAST } from '../ai/cast';
import { winChances } from '../ai/features';
import { homeCount } from '../engine/game';
import { type AnyState, hasLeft, inTeams, isSnakes, ranking } from '../engine/play';
import { snakesChances } from '../engine/snakes';
import { m } from '../i18n';
import type { SeatInfo } from '../session';
import type { Link } from '../table/protocol';
import { sfx } from '../view/audio';
import { type ScreenRect, SEAT_COLORS } from '../view/scene';
import { type Child, h } from './dom';

// Where each player's panel sits, going clockwise from the viewer's own seat.
const SLOTS: Record<number, string[]> = {
  4: ['bl', 'tl', 'tr', 'br'],
  6: ['bl', 'ml', 'tl', 'tr', 'mr', 'br'],
};
const EMOTES = ['👍', '😂', '😮', '😭', '🔥', '🙏'];
/** Heights in CSS pixels of the things drawn above and below the board; styles.css lays them out to match. */
const BAR = 46;
const PANEL_ROW = 64;
const EMOTE_BAR = 58;
/** From this width up the top bar's buttons fit between the two top panels instead of above them. */
const WIDE = 560;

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

export interface HudHandlers {
  onLeave: () => void;
  onEmote?: (emoji: string) => void;
  /** The player tapped a bot's picture. */
  onBot?: (bot: BotId) => void;
  /** The player tapped another person's picture. */
  onPerson?: (seat: number) => void;
  onSpeed: (fast: boolean) => void;
  voice?: VoiceHandlers;
}

interface Panel {
  root: HTMLElement;
  pips: HTMLElement;
  chance: HTMLElement;
  status: HTMLElement;
  sub: HTMLElement;
  /** What the line under the name says while nothing is wrong. */
  about: string;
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

const PEEK_MS = 2600;

export class Hud {
  private panels = new Map<number, Panel>();
  private toasts = h('div', { class: 'toasts' });
  private peekBox = h('div', { class: 'peek', hidden: true });
  private peekTimer = 0;
  private note = h('div', { class: 'banner', hidden: true });
  private seats: SeatInfo[] = [];
  private toWin = 4;
  /** Rows of panels above the board, and whether the emote bar is shown below it. */
  private rowsAbove = 1;
  private hasEmotes = false;
  private handlers: HudHandlers | null = null;
  private viewSeat = 0;
  private mic: HTMLElement | null = null;
  /** Takes the microphone button away, letting go of a note that is being recorded. */
  private dropMic: () => void = () => {};

  constructor(private root: HTMLElement) {}

  mount(seats: SeatInfo[], viewSeat: number, state: AnyState, handlers: HudHandlers): void {
    // The panels sit round the board as the seats sit round a Ludo board, in Snakes & Ladders too.
    const arms = isSnakes(state) ? (state.players.length > 4 ? 6 : 4) : state.arms;
    this.seats = seats;
    this.toWin = isSnakes(state) ? 0 : state.rules.tokensToWin;
    this.rowsAbove = arms === 6 ? 2 : 1;
    this.hasEmotes = !!handlers.onEmote;
    this.handlers = handlers;
    this.viewSeat = viewSeat;
    this.panels.clear();
    this.toasts.replaceChildren();
    const nodes: HTMLElement[] = [];

    for (const info of seats) {
      const corner = SLOTS[arms][(info.seat - viewSeat + arms) % arms];
      const pips = h('div', { class: 'pips' });
      const chance = h('span', { class: 'chance', title: m.hud.chance });
      const status = h('div', { class: 'status' });
      const about = this.subtitle(info, state, viewSeat);
      const sub = h('div', { class: 'sub' }, about);
      const root = h(
        'div',
        { class: `panel ${corner}`, style: `--c:${SEAT_COLORS[info.seat]}` },
        this.avatar(info, handlers),
        // The hint ("Tap to roll") takes the place of the line under the name, so it can never end up under another control.
        h('div', { class: 'who' }, h('div', { class: 'name' }, info.name), sub, status, h('div', { class: 'meta' }, pips, chance)),
      );
      this.panels.set(info.seat, { root, pips, chance, status, sub, about });
      nodes.push(root);
    }
    this.note = h('div', { class: 'banner', hidden: true });

    let fast = false;
    const speedBtn = h(
      'button',
      {
        class: 'chip',
        title: m.hud.speed,
        onclick: () => {
          fast = !fast;
          speedBtn.textContent = fast ? '2×' : '1×';
          handlers.onSpeed(fast);
        },
      },
      '1×',
    );
    // Sound on, and off. A game with voice notes has a state between the two: sound on, but no voice notes in this game.
    const voice = handlers.voice;
    const levels = voice ? ['🔊', '🔕', '🔇'] : ['🔊', '🔇'];
    let level = sfx.isMuted() ? levels.length - 1 : 0;
    const soundBtn = h(
      'button',
      {
        class: 'chip',
        title: m.hud.sound,
        onclick: () => {
          level = (level + 1) % levels.length;
          const off = level === levels.length - 1;
          sfx.setMuted(off);
          soundBtn.textContent = levels[level];
          if (!voice) return;
          voice.onQuiet(level > 0);
          this.toast(off ? m.voice.soundOff : level ? m.voice.soundOnly : m.voice.soundOn);
        },
      },
      levels[level],
    );
    nodes.push(
      h(
        'div',
        { class: 'topbar' },
        h('button', { class: 'chip', onclick: handlers.onLeave }, m.hud.leave),
        h('div', { class: 'spacer' }),
        speedBtn,
        soundBtn,
      ),
    );

    this.mic = null;
    this.dropMic = () => {};
    if (handlers.onEmote) {
      const speak = voice?.canSpeak ? this.micButton(voice) : [];
      nodes.push(
        h(
          'div',
          { class: speak.length ? 'emotes voiced' : 'emotes' },
          ...EMOTES.map((e) => h('button', { class: 'emote-btn', onclick: () => handlers.onEmote!(e) }, e)),
          ...speak,
        ),
      );
    }
    clearTimeout(this.peekTimer);
    this.peekBox.hidden = true;
    nodes.push(this.toasts, this.peekBox, this.note);
    this.root.replaceChildren(...nodes);
    this.root.classList.toggle('six', arms === 6);
    this.update(state);
    for (const info of seats) if (info.link) this.setLink(info.seat, info.link);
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
    const mic = h('button', { class: 'mic', title: m.voice.hold, 'aria-label': m.voice.title }, ring, h('span', { class: 'glyph' }, '🎤'));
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
      mic.parentElement?.classList.remove('voiced');
      const who = mic.previousElementSibling;
      if (who?.classList.contains('voice-to')) who.remove();
      mic.remove();
    };
    if (!voice.teams) return [mic];
    const who = h(
      'button',
      {
        class: 'chip voice-to',
        title: m.voice.toAll,
        onclick: () => {
          team = !team;
          who.textContent = team ? '🤝' : '👥';
          who.title = team ? m.voice.toTeam : m.voice.toAll;
          this.toast(team ? m.voice.toTeam : m.voice.toAll);
        },
      },
      '👥',
    );
    return [who, mic];
  }

  /** What the microphone button shows. With 'recording' and 'resting', `ms` is how long the ring takes to go round. */
  micState(state: MicState, ms = 0): void {
    const mic = this.mic;
    if (!mic) return;
    mic.className = `mic ${state}`;
    mic.style.setProperty('--ms', `${ms}ms`);
    mic.querySelector('.glyph')!.textContent = state === 'off' ? '🚫' : '🎤';
  }

  /** A player's voice note is playing, or has stopped. Their panel shows a speaker, which stays to be tapped for the note again. */
  speaking(seat: number, on: boolean): void {
    const panel = this.panels.get(seat);
    if (!panel) return;
    panel.root.classList.toggle('speaking', on);
    if (panel.root.querySelector('.speaker')) return;
    panel.root.append(h('button', { class: 'speaker', title: m.voice.again, onclick: () => this.handlers?.voice?.onReplay(seat) }, '🔊'));
  }

  /** Mark a player this phone does not want to hear. */
  setMuted(seat: number, muted: boolean): void {
    this.panels.get(seat)?.root.classList.toggle('muted', muted);
  }

  /** A message across the top of the game for as long as something is being sorted out. Null takes it away. */
  banner(text: string | null): void {
    this.note.hidden = !text;
    this.note.textContent = text ?? '';
  }

  private avatar(info: SeatInfo, handlers: HudHandlers): HTMLElement {
    const bot = info.kind === 'bot' ? info.bot : undefined;
    if (!bot) {
      const letter = info.name.slice(0, 1).toUpperCase();
      // Somebody on another phone can be tapped: whoever runs a room may have something to do about them.
      if (info.owner !== 'remote' || !handlers.onPerson) return h('div', { class: 'avatar' }, letter);
      return h('button', { class: 'avatar person', title: info.name, onclick: () => handlers.onPerson?.(info.seat) }, letter);
    }
    return h(
      'button',
      {
        class: 'avatar bot',
        title: m.setup.about(info.name),
        onclick: () => handlers.onBot?.(bot),
      },
      CAST[bot].avatar,
    );
  }

  private subtitle(info: SeatInfo, state: AnyState, viewSeat: number): string {
    const team = inTeams(state) ? `${info.seat % 2 === 0 ? m.hud.teamA : m.hud.teamB} · ` : '';
    // In Snakes & Ladders a computer player has no level: there is nothing to be good at.
    if (info.kind === 'bot') return `${team}🤖${info.level && !isSnakes(state) ? ` ${m.levels[info.level]}` : ''}`;
    // With several people on one phone, only the seat the board is turned towards is 'You'.
    return `${team}${info.owner !== 'local' ? m.hud.online : info.seat === viewSeat ? m.hud.you : m.hud.onThisPhone}`;
  }

  /**
   * Space the board must leave free, in CSS pixels, when the panels sit above
   * and below it: the top bar and the panel rows above, one panel row and the
   * emote bar below, plus the device's own safe areas.
   */
  insets(): { top: number; bottom: number } {
    const style = getComputedStyle(this.root);
    const safeTop = parseFloat(style.paddingTop) || 0;
    const safeBottom = parseFloat(style.paddingBottom) || 0;
    const panels = this.rowsAbove * PANEL_ROW;
    const above = window.innerWidth >= WIDE ? Math.max(BAR, panels) : BAR + panels;
    return { top: safeTop + above + 16, bottom: safeBottom + PANEL_ROW + (this.hasEmotes ? EMOTE_BAR : 0) + 16 };
  }

  /** Tell the panels where the board is on screen, so they can sit right against it. */
  setBoard(board: ScreenRect): void {
    this.root.style.setProperty('--board-top', `${Math.round(board.top)}px`);
    this.root.style.setProperty('--board-bottom', `${Math.round(board.bottom)}px`);
  }

  update(state: AnyState): void {
    const chances = isSnakes(state) ? snakesChances(state) : winChances(state);
    state.players.forEach((p, i) => {
      const panel = this.panels.get(p.seat);
      if (!panel) return;
      if (hasLeft(state, p.seat)) this.setLeft(p.seat);
      else panel.chance.textContent = `${Math.round(chances[i] * 100)}%`;
    });
    if (isSnakes(state)) {
      // Where each pawn stands, as the number of its square.
      for (const p of state.players) this.panels.get(p.seat)?.pips.replaceChildren(h('b', {}, String(p.at)));
      return;
    }
    for (const p of state.players) {
      const panel = this.panels.get(p.seat);
      if (!panel) continue;
      const home = homeCount(state, p);
      panel.pips.replaceChildren(...Array.from({ length: this.toWin }, (_, i) => h('i', { class: i < home ? 'on' : '' })));
    }
  }

  setTurn(seat: number): void {
    for (const [s, panel] of this.panels) {
      panel.root.classList.toggle('active', s === seat);
      this.setHint(panel, '');
    }
  }

  hint(seat: number, text: string): void {
    const panel = this.panels.get(seat);
    if (panel) this.setHint(panel, text);
  }

  private setHint(panel: Panel, text: string): void {
    panel.status.textContent = text;
    panel.root.classList.toggle('hinting', !!text);
  }

  /** Mark a player who is out of the game: greyed, struck through and stamped, so nobody waits for them. */
  setLeft(seat: number): void {
    const panel = this.panels.get(seat);
    if (!panel || panel.root.classList.contains('left')) return;
    panel.root.classList.add('left');
    panel.root.classList.remove('active', 'away');
    panel.sub.textContent = m.hud.left;
    panel.chance.textContent = '';
    this.setHint(panel, '');
    panel.root.append(h('span', { class: 'left-stamp' }, m.hud.leftStamp));
    // Whoever is out of the game has no more to say in it.
    if (seat === this.viewSeat) this.dropMic();
  }

  /** A seat has changed hands: a computer player has taken over from a person. The panel is drawn for who has it now. */
  reseat(info: SeatInfo, state: AnyState): void {
    const panel = this.panels.get(info.seat);
    if (!panel || !this.handlers) return;
    panel.root.firstElementChild?.replaceWith(this.avatar(info, this.handlers));
    panel.about = this.subtitle(info, state, this.viewSeat);
    panel.sub.textContent = panel.about;
  }

  /** Show whether a person's phone is connected: fine, lost and expected back, or gone with a bot playing for them. */
  setLink(seat: number, link: Link): void {
    const panel = this.panels.get(seat);
    if (!panel || panel.root.classList.contains('left')) return;
    panel.root.classList.toggle('away', link !== 'ok');
    panel.sub.textContent = link === 'lost' ? m.hud.connecting : link === 'cover' ? m.hud.covering : panel.about;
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
  travel(sign: string, from: SquareCard, to: SquareCard): void {
    const drawing = (card: SquareCard) => card.picture && h('img', { src: card.picture, alt: '' });
    this.say('toast travel', drawing(from), String(from.square), sign, String(to.square), drawing(to));
  }

  /**
   * A closer look at a square of the board, or at the two a ladder or a snake joins. It goes by itself, and is
   * shown in the half of the screen that was not tapped, so that it does not cover the squares it is about.
   */
  peek(cards: SquareCard[], sign: string | null, high: boolean): void {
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
    this.peekBox.replaceChildren(...(sign && figures.length === 2 ? [figures[0], h('span', { class: 'go' }, sign), figures[1]] : figures));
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
    const title =
      mine.length === 1 && state.winners.includes(mine[0].seat)
        ? state.winners.length > 1
          ? m.hud.teamWins
          : m.hud.youWin
        : m.hud.wins(state.winners.map(name));
    const reached = (seat: number): string => {
      if (isSnakes(state)) return `▦ ${state.players.find((x) => x.seat === seat)?.at ?? 0}`;
      return m.hud.home(homeCount(state, state.players.find((x) => x.seat === seat)!));
    };
    const rows = ranking(state).map((seat, i) => {
      const left = hasLeft(state, seat);
      return h(
        'div',
        { class: left ? 'rank gone' : 'rank', style: `--c:${SEAT_COLORS[seat]}` },
        h('span', { class: 'place' }, left ? '🚪' : state.winners.includes(seat) ? '🏆' : `${i + 1}`),
        h('span', { class: 'dot' }),
        h('span', { class: 'rname' }, name(seat)),
        h('span', { class: 'rhome' }, left ? 'Left' : reached(seat)),
      );
    });
    this.root.append(
      h(
        'div',
        { class: 'screen' },
        h('div', { class: 'card result' }, h('h2', {}, title), ...rows, ...extra, h('div', { class: 'row' }, ...actions)),
      ),
    );
  }

  clear(): void {
    this.panels.clear();
    this.root.replaceChildren();
  }
}
