// The few building blocks the screens share: a button, a row of choices, the
// box for the player's name, the choice of game, the buttons that send an
// invitation.

import { LEVEL_IDS, type Level } from '../ai/bots';
import { MAX_PLAYERS, MODES, type ModeId, rulesFor } from '../engine/game';
import type { PlayId } from '../engine/play';
import { isTrack, lastSquare, TRACK_IDS, TRACKS, type TrackId } from '../engine/snakes';
import { m } from '../i18n';
import { kindOf, type LastGame, type Restored } from '../kept';
import { canShare, share } from '../platform';
import { playerName } from '../player';
import { cleanName, type FaceId, type Family, familyOf, NAME_LENGTH } from '../table/protocol';
import { sfx } from '../view/audio';
import { logo } from './art/logo';
import { personPicture } from './art/people';
import { type Child, h, store } from './dom';
import { type IconId, icon } from './icons';

/** A choice on a selector: its value, the word for it and, where one helps, a drawing, or a few in a row. */
export type Option<T> = [value: T, label: string, picture?: IconId | IconId[]];

export const numbers = (from: number, to: number): Option<number>[] =>
  Array.from({ length: to - from + 1 }, (_, i): Option<number> => [from + i, String(from + i)]);
export const PLAYER_COUNTS = numbers(2, MAX_PLAYERS);

const STARS: Record<Level, IconId[]> = { easy: ['star'], pro: ['star', 'star'], legend: ['star', 'star', 'star'] };
/** The medal for beating a computer player at a level: bronze, silver or gold. One that is not won yet is an outline. */
export function medal(level: Level, won = true): HTMLElement {
  return h('span', { class: `medal ${level}${won ? ' won' : ''}` }, icon('medal'));
}
const MODE_ICONS: Record<ModeId, IconId> = { classic: 'home', rush: 'clock', surge: 'bolt' };
const TRACK_ICONS: Record<TrackId, IconId> = { climb: 'ladder', sprint: 'clock' };
/** The two games, and the game each is opened with when a player switches to it. */
type GameKind = Family;
export const FIRST: Record<GameKind, PlayId> = { ludo: 'classic', snakes: 'climb' };

// The lists of choices are made when they are shown, in the language of that moment.
export const levelChoices = (): Option<Level>[] => LEVEL_IDS.map((level) => [level, m.levels[level], STARS[level]]);
const modeChoices = (): Option<ModeId>[] => (Object.keys(MODES) as ModeId[]).map((id) => [id, m.modes[id], MODE_ICONS[id]]);
const trackChoices = (): Option<TrackId>[] => TRACK_IDS.map((id) => [id, m.tracks[id], TRACK_ICONS[id]]);
const gameChoices = (): Option<GameKind>[] => [
  ['ludo', m.games.ludo, GAME_ICONS.ludo],
  ['snakes', m.games.snakes, GAME_ICONS.snakes],
];

const GAME_ICONS: Record<GameKind, IconId> = { ludo: 'die', snakes: 'snake' };
/** A game that is waiting, or the kind played last, in a few words: "Ludo · Computer". */
export function kindLabel(game: Restored | LastGame): string {
  const { family, way } = kindOf(game);
  return m.home.kind(m.games[family], m.home.ways[way]);
}

/** What a game is called where there is room for a few words only. */
export const playName = (mode: PlayId): string => (isTrack(mode) ? m.tracks[mode] : m.modes[mode]);
export const teamLabel = (players: number): string => m.teams(players / 2);
/** What the player is called: the name they typed, or the word for somebody who typed none. */
export const myName = (): string => playerName() || m.player;

/** How many games were played and how many of them won, as two drawings with a number each: it needs no words. */
export function counts(played: number, won: number): HTMLElement {
  return h('span', { class: 'counts' }, icon('die'), String(played), icon('trophy'), String(won));
}

/** A button with its word, and before the word a drawing of what it does, if it is given one. */
/**
 * The card about a player: their picture, their name, one line, and two
 * numbers. The same for a person and for a computer player, and all there is.
 */
export function playerCard(picture: Node, name: string, color: string | null, known: Card | Promise<Card | null>): HTMLElement {
  const line = h('p', { class: 'line' }, '…');
  const number = (word: string) => {
    const value = h('b', {}, '…');
    return { value, node: h('div', {}, value, h('span', {}, word)) };
  };
  const played = number(m.me.played);
  const won = number(m.me.won);
  const show = (card: Card | null): void => {
    line.textContent = card ? card.line : m.person.failed;
    played.value.textContent = card ? String(card.played) : '–';
    won.value.textContent = card ? String(card.won) : '–';
  };
  if (known instanceof Promise) void known.then(show);
  else show(known);
  return h(
    'div',
    { class: 'player-card', style: color ? `--c:${color}` : '' },
    h('div', { class: 'avatar' }, picture),
    h('h2', {}, name),
    line,
    h('div', { class: 'numbers' }, played.node, won.node),
  );
}

export interface Card {
  line: string;
  played: number;
  won: number;
}

/**
 * The letter that stands for a player who has no picture: the first of their
 * name, whole. A name may begin with a letter that takes two units of a
 * string, and half of one is not a letter.
 */
export const initial = (name: string): string => (Array.from(name.trim())[0] ?? '?').toUpperCase();
/** A person in a round frame: the picture they chose, or the first letter of their name. */
export const likeness = (name: string, face?: FaceId | null): Node => (face ? personPicture(face) : document.createTextNode(initial(name)));

export function button(label: string, onclick: () => void, cls = '', picture?: IconId): HTMLButtonElement {
  return h(
    'button',
    {
      class: `btn ${cls}`,
      onclick: () => {
        sfx.click();
        onclick();
      },
    },
    picture ? icon(picture) : null,
    label,
  );
}

/** One choice out of a few, as a row of buttons. A choice with a picture shows it above its word. */
export function segmented<T extends string | number>(options: Option<T>[], current: T, pick: (value: T) => void): HTMLElement {
  return h(
    'div',
    { class: 'seg' },
    ...options.map(([value, label, picture]) =>
      h(
        'button',
        {
          class: `${value === current ? 'on' : ''} ${picture ? 'pictured' : ''}`,
          'aria-pressed': String(value === current),
          onclick: () => {
            sfx.click();
            pick(value);
          },
        },
        picture && h('span', { class: 'pic' }, ...[picture].flat().map((id) => icon(id))),
        label,
      ),
    ),
  );
}

/** The box for the player's own name. What is typed is kept as it is typed. */
export function nameInput(): HTMLInputElement {
  return h('input', {
    class: 'input',
    placeholder: m.yourName,
    'aria-label': m.myName,
    maxlength: NAME_LENGTH,
    value: playerName(),
    autocomplete: 'off',
    oninput: (e: Event) => store.set('name', cleanName((e.target as HTMLInputElement).value)),
  });
}

/**
 * Choice of game: which of the two, then which form of it, with the rules of the chosen one in a line underneath.
 * `settled`: which of the two has been chosen already, on the way here.
 */
export function modePicker(mode: PlayId, players: number, pick: (mode: PlayId) => void, settled = false): HTMLElement {
  const kind = familyOf(mode);
  return h(
    'div',
    { class: 'field' },
    !settled &&
      segmented<GameKind>(gameChoices(), kind, (next) => {
        if (next !== kind) pick(FIRST[next]);
      }),
    isTrack(mode) ? segmented<TrackId>(trackChoices(), mode, pick) : segmented<ModeId>(modeChoices(), mode, pick),
    h('p', { class: 'fine' }, isTrack(mode) ? m.track(lastSquare(TRACKS[mode])) : m.rules(rulesFor(mode, players))),
  );
}

/** A box to tick. */
export function check(label: string, checked: boolean, change: (checked: boolean) => void): HTMLElement {
  return h(
    'label',
    { class: 'check' },
    h('input', { type: 'checkbox', checked, onchange: (e: Event) => change((e.target as HTMLInputElement).checked) }),
    label,
  );
}

export function flash(text: string): void {
  const node = h('div', { class: 'flash' }, text);
  document.body.append(node);
  setTimeout(() => node.remove(), 1800);
}

/** The buttons that send an invitation through whatever the player uses to talk to friends. */
export function shareRow(text: string, link: string | null, code?: string): HTMLElement {
  const message = link ? `${text} ${link}` : text;
  const copy = link ?? code;
  const outside = (label: string, href: string): Child => h('a', { class: 'btn', target: '_blank', rel: 'noopener', href }, label);
  return h(
    'div',
    { class: 'row share' },
    canShare && button(m.share.share, () => void share(m.title, text, link)),
    outside(m.share.whatsapp, `https://wa.me/?text=${encodeURIComponent(message)}`),
    link && outside(m.share.telegram, `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`),
    copy && button(link ? m.share.copyLink : m.share.copyCode, () => void navigator.clipboard?.writeText(copy).then(() => flash(m.copied))),
  );
}

/** Four pieces hopping one after the other: something is on its way. */
export const hops = (): HTMLElement => h('div', { class: 'hops', 'aria-hidden': 'true' }, ...[0, 1, 2, 3].map(() => h('i', {})));

/** What is shown while the server is asked for something: the logo, what is being waited for, and the hopping pieces. */
export const loading = (what: string): HTMLElement =>
  h('div', { class: 'loading', role: 'status' }, logo('waiting'), h('h2', {}, what), hops());
