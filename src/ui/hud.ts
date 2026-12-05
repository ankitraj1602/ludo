// In-game overlay: the four player panels, toasts, reactions and the result card.

import { LEVELS } from '../ai/bots';
import { CAST, type BotId } from '../ai/cast';
import { winChances } from '../ai/features';
import { homeCount, standings, type GameState } from '../engine/game';
import type { SeatInfo } from '../session';
import { sfx } from '../view/audio';
import { SEAT_COLORS } from '../view/scene';
import { h } from './dom';

// Where each player's panel sits, going clockwise from the viewer's own seat.
const SLOTS: Record<number, string[]> = {
  4: ['bl', 'tl', 'tr', 'br'],
  6: ['bl', 'ml', 'tl', 'tr', 'mr', 'br'],
};
const EMOTES = ['👍', '😂', '😮', '😭', '🔥', '🙏'];

export interface HudHandlers {
  onLeave: () => void;
  onEmote?: (emoji: string) => void;
  /** The player tapped a bot's picture. */
  onBot?: (bot: BotId) => void;
  onSpeed: (fast: boolean) => void;
}

interface Panel {
  root: HTMLElement;
  pips: HTMLElement;
  chance: HTMLElement;
  status: HTMLElement;
  sub: HTMLElement;
}

export class Hud {
  private panels = new Map<number, Panel>();
  private toasts = h('div', { class: 'toasts' });
  private seats: SeatInfo[] = [];
  private toWin = 4;

  constructor(private root: HTMLElement) {}

  mount(seats: SeatInfo[], viewSeat: number, state: GameState, handlers: HudHandlers): void {
    this.seats = seats;
    this.toWin = state.rules.tokensToWin;
    this.panels.clear();
    this.toasts.replaceChildren();
    const nodes: HTMLElement[] = [];

    for (const info of seats) {
      const corner = SLOTS[state.arms][(info.seat - viewSeat + state.arms) % state.arms];
      const pips = h('div', { class: 'pips' });
      const chance = h('span', { class: 'chance', title: 'Estimated chance of winning' });
      const status = h('div', { class: 'status' });
      const sub = h('div', { class: 'sub' }, this.subtitle(info, state, viewSeat));
      const root = h(
        'div',
        { class: `panel ${corner}`, style: `--c:${SEAT_COLORS[info.seat]}` },
        this.avatar(info, handlers),
        h('div', { class: 'who' }, h('div', { class: 'name' }, info.name), sub, h('div', { class: 'meta' }, pips, chance)),
        status,
      );
      this.panels.set(info.seat, { root, pips, chance, status, sub });
      nodes.push(root);
    }

    let fast = false;
    const speedBtn = h('button', { class: 'chip', title: 'Animation speed', onclick: () => {
      fast = !fast;
      speedBtn.textContent = fast ? '2×' : '1×';
      handlers.onSpeed(fast);
    } }, '1×');
    const soundBtn = h('button', { class: 'chip', title: 'Sound', onclick: () => {
      sfx.setMuted(!sfx.isMuted());
      soundBtn.textContent = sfx.isMuted() ? '🔇' : '🔊';
    } }, sfx.isMuted() ? '🔇' : '🔊');
    nodes.push(h('div', { class: 'topbar' },
      h('button', { class: 'chip', onclick: handlers.onLeave }, '✕ Leave'),
      h('div', { class: 'spacer' }),
      speedBtn,
      soundBtn,
    ));

    if (handlers.onEmote) {
      nodes.push(h('div', { class: 'emotes' }, ...EMOTES.map((e) =>
        h('button', { class: 'emote-btn', onclick: () => handlers.onEmote!(e) }, e))));
    }
    nodes.push(this.toasts);
    this.root.replaceChildren(...nodes);
    this.root.classList.toggle('six', state.arms === 6);
    this.update(state);
  }

  private avatar(info: SeatInfo, handlers: HudHandlers): HTMLElement {
    const bot = info.kind === 'bot' ? info.bot : undefined;
    if (!bot) return h('div', { class: 'avatar' }, info.name.slice(0, 1).toUpperCase());
    return h('button', {
      class: 'avatar bot', title: `About ${info.name}`, onclick: () => handlers.onBot?.(bot),
    }, CAST[bot].avatar);
  }

  private subtitle(info: SeatInfo, state: GameState, viewSeat: number): string {
    const team = state.rules.teams ? (info.seat % 2 === 0 ? 'Team A · ' : 'Team B · ') : '';
    if (info.kind === 'bot') return `${team}Bot${info.level ? ` · ${LEVELS[info.level].name}` : ''}`;
    // With several people on one phone, only the seat the board is turned towards is 'You'.
    return `${team}${info.owner !== 'local' ? 'Online' : info.seat === viewSeat ? 'You' : 'On this phone'}`;
  }

  update(state: GameState): void {
    const chances = winChances(state);
    state.players.forEach((p, i) => {
      const panel = this.panels.get(p.seat);
      if (panel) panel.chance.textContent = `${Math.round(chances[i] * 100)}%`;
    });
    for (const p of state.players) {
      const panel = this.panels.get(p.seat);
      if (!panel) continue;
      const home = homeCount(state, p);
      panel.pips.replaceChildren(...Array.from({ length: this.toWin }, (_, i) =>
        h('i', { class: i < home ? 'on' : '' })));
    }
  }

  setTurn(seat: number): void {
    for (const [s, panel] of this.panels) {
      panel.root.classList.toggle('active', s === seat);
      panel.status.textContent = '';
    }
  }

  hint(seat: number, text: string): void {
    const panel = this.panels.get(seat);
    if (panel) panel.status.textContent = text;
  }

  setAway(seat: number): void {
    const panel = this.panels.get(seat);
    if (!panel) return;
    panel.root.classList.add('away');
    panel.sub.textContent = 'Left · bot playing';
  }

  toast(text: string): void {
    const node = h('div', { class: 'toast' }, text);
    this.toasts.append(node);
    while (this.toasts.childElementCount > 2) this.toasts.firstElementChild!.remove();
    setTimeout(() => node.remove(), 2200);
  }

  emote(seat: number, emoji: string): void {
    const panel = this.panels.get(seat);
    if (!panel) return;
    const node = h('div', { class: 'emote-pop' }, emoji);
    panel.root.append(node);
    setTimeout(() => node.remove(), 1800);
  }

  /** Result card with final standings. */
  result(state: GameState, extra: Node[], actions: Node[]): void {
    const name = (seat: number) => this.seats.find((s) => s.seat === seat)?.name ?? '';
    const title = state.winners.map(name).join(' & ') + (state.winners.length > 1 ? ' win!' : ' wins!');
    const rows = standings(state).map((seat, i) => {
      const p = state.players.find((x) => x.seat === seat)!;
      return h('div', { class: 'rank', style: `--c:${SEAT_COLORS[seat]}` },
        h('span', { class: 'place' }, state.winners.includes(seat) ? '🏆' : `${i + 1}`),
        h('span', { class: 'dot' }),
        h('span', { class: 'rname' }, name(seat)),
        h('span', { class: 'rhome' }, `${homeCount(state, p)} home`),
      );
    });
    this.root.append(h('div', { class: 'screen' },
      h('div', { class: 'card result' }, h('h2', {}, title), ...rows, ...extra, h('div', { class: 'row' }, ...actions))));
  }

  clear(): void {
    this.panels.clear();
    this.root.replaceChildren();
  }
}
