// Menus and screen flow.
//
// Many players will be new to phones, read little, or read another language.
// So the menus follow the guidance for such users as well as the platform's:
//   - Every choice is a picture with a word or two beside it, never words alone,
//     and anything that can be a number is shown as a digit.
//   - Nothing has to be typed to play. Names are optional and room codes are digits.
//   - Each screen asks for little, already has a working answer chosen, and has
//     one large button at the bottom, within reach of a thumb, that goes on.
//   - Three top-level places (Play, Medals, Me) sit on a bottom navigation bar,
//     as Android's guidance has it. Play offers the three ways to play and nothing else.
//   - Screens below those have a back arrow at the top. Dialogs (leave game,
//     errors, results) are cards over what is behind them.

import { LEVEL_IDS, LEVELS, type Level } from '../ai/bots';
import { BOT_IDS, type BotId, CAST } from '../ai/cast';
import { canTeam, describeRules, MAX_PLAYERS, MODES, type ModeId, rulesFor, sameTeam, seatsFor } from '../engine/game';
import { type AnyState, createPlay, inTeams, isPlay, isSnakes, type PlayId } from '../engine/play';
import { describeTrack, isTrack, TRACK_IDS, TRACKS, type TrackId } from '../engine/snakes';
import { type Base, type FairSecret, verifyGame } from '../fair';
import { findGroup, type Group, gamesOf, groups, keepGroup, parseGroup, removeGroup, standings } from '../groups';
import { FORMATS, type FormatId, isFormat, isId } from '../matchmaking/protocol';
import { type Ended, Link, SERVER } from '../net/link';
import { canShare, groupLink, inviteLink, onBackButton, share } from '../platform';
import { playerId, playerKey } from '../player';
import { botSeat, type SeatInfo, Session, type SessionOptions } from '../session';
import { type Board, noteFinish, noteStart, setTally, tallyOf } from '../stats';
import { load, save } from '../storage';
import {
  CODE_LENGTH,
  cleanCode,
  cleanName,
  type LobbyInfo,
  ROOM_BOTS,
  type ServerMsg,
  type Settings,
  type StartMsg,
} from '../table/protocol';
import { sfx } from '../view/audio';
import { type BoardView, SEAT_COLORS } from '../view/scene';
import { type Child, h, store } from './dom';
import { Hud } from './hud';
import { beatenAt, noteGame, recordOf } from './records';

const TITLE = 'Ludo Nova';
/** Games with strangers: computer players in the empty seats are easy ones, so that the people have the better of it. */
const MATCH_LEVEL: Level = 'easy';
/** How often to ask for another table when the one matchmaking pointed to had no seat after all. */
const MATCH_TRIES = 3;
/**
 * Finding the game again after the connection is lost: how long each try may
 * take, and the pause before each one. Among strangers a seat is kept for a
 * quarter of a minute; among friends it is kept for as long as the game lasts.
 */
const REACH_MS = 5000;
const RECOVER_PAUSES_MS = [0, 1000, 2000, 3000, 4000, 5000, 5000, 5000, 5000, 5000];
/** The game this phone was in when the app was closed is gone back to if that was less than this long ago. */
const LIVE_MS = 3 * 60 * 60 * 1000;
const LIVE = 'live';
/** In a waiting room for a game with anyone: how long after the wait is over this phone says so, and how much later each further one does. */
const TICK_MARGIN_MS = 250;
const TICK_STAGGER_MS = 350;
/** A choice on a selector: its value, the word for it and, where one helps, a picture. */
type Option<T> = [value: T, label: string, icon?: string];
const numbers = (from: number, to: number): Option<number>[] =>
  Array.from({ length: to - from + 1 }, (_, i): Option<number> => [from + i, String(from + i)]);
const PLAYER_COUNTS = numbers(2, MAX_PLAYERS);
const STARS: Record<Level, string> = { easy: '⭐', pro: '⭐⭐', legend: '⭐⭐⭐' };
const LEVEL_CHOICES = LEVEL_IDS.map((level): Option<Level> => [level, LEVELS[level].name, STARS[level]]);
const MODE_ICONS: Record<ModeId, string> = { classic: '🏠', rush: '⏱️', surge: '⚡' };
const MODE_CHOICES = (Object.keys(MODES) as ModeId[]).map((id): Option<ModeId> => [id, MODES[id].name, MODE_ICONS[id]]);
/** The two games, and the boards of the second. */
type GameKind = 'ludo' | 'snakes';
const GAME_CHOICES: Option<GameKind>[] = [
  ['ludo', 'Ludo', '🎲'],
  ['snakes', 'Snakes & Ladders', '🐍'],
];
const TRACK_ICONS: Record<TrackId, string> = { climb: '🪜', sprint: '⏱️' };
const TRACK_CHOICES = TRACK_IDS.map((id): Option<TrackId> => [id, TRACKS[id].name, TRACK_ICONS[id]]);
/** The game each of the two is opened with when a player switches to it. */
const FIRST: Record<GameKind, PlayId> = { ludo: 'classic', snakes: 'climb' };
const playName = (mode: PlayId): string => (isTrack(mode) ? `🐍 ${TRACKS[mode].name}` : MODES[mode].name);
const MEDALS: Record<Level, string> = { easy: '🥉', pro: '🥈', legend: '🥇' };
const TRAITS: [keyof (typeof CAST)[BotId]['traits'], string][] = [
  ['attack', 'Attack'],
  ['defence', 'Defence'],
  ['speed', 'Speed'],
  ['guile', 'Guile'],
];
type Tab = 'play' | 'medals' | 'me';
const TABS: [Tab, string, string][] = [
  ['play', '🎲', 'Play'],
  ['medals', '🏅', 'Medals'],
  ['me', '👤', 'Me'],
];
const teamLabel = (players: number): string => `🤝 Teams: ${players / 2} against ${players / 2}`;

/** What the player last chose on the new-game screen. */
interface Table {
  mode: PlayId;
  /** Seats at the table. */
  count: number;
  /** How many of them are people sharing this phone; bots take the rest. */
  people: number;
  level: Level;
  teams: boolean;
}

function lastTable(): Table {
  const table: Table = { mode: 'classic', count: 4, people: 1, level: 'pro', teams: false };
  try {
    const saved = JSON.parse(store.get('table', '{}')) as Partial<Table>;
    if (isPlay(saved.mode)) table.mode = saved.mode;
    if (Number.isInteger(saved.count) && saved.count! >= 2 && saved.count! <= MAX_PLAYERS) table.count = saved.count!;
    if (Number.isInteger(saved.people) && saved.people! >= 1 && saved.people! <= table.count) table.people = saved.people!;
    if (LEVEL_IDS.includes(saved.level as Level)) table.level = saved.level!;
    table.teams = saved.teams === true && canTeam(table.count) && !isTrack(table.mode);
  } catch {
    /* nothing usable saved */
  }
  return table;
}

function shuffled<T>(items: T[]): T[] {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const k = Math.floor(Math.random() * (i + 1));
    [list[i], list[k]] = [list[k], list[i]];
  }
  return list;
}

const asBot = (id: unknown): BotId => (BOT_IDS.includes(id as BotId) ? (id as BotId) : ROOM_BOTS[0]);
const asLevel = (level: unknown): Level => (LEVEL_IDS.includes(level as Level) ? (level as Level) : 'pro');

/** What the player is doing online, which decides what an answer from the server means. */
type Mode = { kind: 'anyone'; format: FormatId; tries: number } | { kind: 'room' } | { kind: 'group'; id: string };

/** The game this phone was in, kept so that it can be gone back to after the app was closed. */
interface Live {
  at: string;
  mode: Mode;
  time: number;
}

function liveGame(): Live | null {
  const raw = load(LIVE) as Partial<Live> | null;
  if (!raw || typeof raw.at !== 'string' || !/^(table|room|group)\/[a-z0-9]{6,40}$/.test(raw.at)) return null;
  if (typeof raw.time !== 'number' || Date.now() - raw.time > LIVE_MS) return null;
  const m = raw.mode as { kind?: unknown; format?: unknown; id?: unknown } | undefined;
  const mode: Mode | null =
    m?.kind === 'anyone' && isFormat(m.format)
      ? { kind: 'anyone', format: m.format, tries: MATCH_TRIES }
      : m?.kind === 'group' && isId(m.id)
        ? { kind: 'group', id: m.id }
        : m?.kind === 'room'
          ? { kind: 'room' }
          : null;
  return mode && { at: raw.at, mode, time: raw.time };
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class App {
  private hud: Hud;
  private session: Session | null = null;
  /** The connection to the table this phone is at, in its waiting room or in its game. */
  private link: Link | null = null;
  private mode: Mode | null = null;
  /** Where that table is on the server, for going back to it after losing the connection. */
  private at: string | null = null;
  /** The table's waiting room as the server last described it. */
  private lobby: LobbyInfo | null = null;
  /** The connection is being restored. */
  private recovering = false;
  /** The app was opened again while a game was on, and is finding its way back to it. */
  private resuming = false;
  private lobbyTimer = 0;
  private ticker = 0;
  /** After a game on this phone: play it again with the same players. */
  private rematch: (() => void) | null = null;
  /** After a game with strangers: look for another one. */
  private again: (() => void) | null = null;
  /** The lock on the dice, and once the game is over the seed it was a lock on. */
  private fair: Partial<FairSecret> = {};
  /** Where the dice check starts, if this phone did not see the game from its first roll. */
  private base: Base | null = null;
  private verifyNode: HTMLElement | null = null;
  private finalState: AnyState | null = null;
  /** Which of the player's own records the game under way counts for. */
  private board: Board | null = null;
  /** The saved group the game under way is played in, and where its scores show on the result card. */
  private group: Group | null = null;
  private scoreNode: HTMLElement | null = null;
  /** Goes up whenever the player moves on, so that something still on its way knows it is no longer wanted. */
  private flow = 0;
  /** Where the back button leads from the screen on show; null on the first screen, where it closes the app. */
  private back: (() => void) | null = null;

  constructor(
    private view: BoardView,
    private ui: HTMLElement,
    hudRoot: HTMLElement,
  ) {
    this.hud = new Hud(hudRoot);
    view.onFit = (board) => this.hud.setBoard(board);
    window.addEventListener('resize', () => this.fitBoard());
    onBackButton(() => {
      if (this.session) this.confirmLeave();
      else if (this.back) this.back();
      else return false;
      return true;
    });
    // An invitation link leads straight to its room, and a game that was on when the app closed is gone back to.
    const params = new URLSearchParams(location.search);
    const room = cleanCode(params.get('room') ?? '');
    const group = findGroup(params.get('g') ?? '');
    const live = SERVER ? liveGame() : null;
    if (group) void this.openGroup(group);
    else if (room.length === CODE_LENGTH) this.friends(room);
    else if (live) this.resume(live);
    else this.play();
  }

  private get name(): string {
    return store.get('name');
  }

  // --------------------------------------------------------------- containers

  /** A top-level destination: its content above the navigation bar. */
  private page(tab: Tab, ...kids: Child[]): void {
    this.back = tab === 'play' ? null : () => this.play();
    const nav = h(
      'nav',
      { class: 'nav' },
      ...TABS.map(([id, icon, label]) =>
        h(
          'button',
          {
            class: id === tab ? 'on' : '',
            'aria-current': id === tab && 'page',
            onclick: () => {
              sfx.click();
              if (id === 'play') this.play();
              else if (id === 'medals') this.medals();
              else this.me();
            },
          },
          h('span', { class: 'icon' }, icon),
          label,
        ),
      ),
    );
    this.ui.replaceChildren(h('div', { class: `page tab-${tab}` }, h('div', { class: 'page-body' }, ...kids), nav));
  }

  /** A screen below a destination: a back arrow and title, scrolling content, and its main action pinned at the bottom. */
  private sheet(title: string, back: () => void, kids: Child[], action?: Child): void {
    this.back = back;
    this.ui.replaceChildren(
      h(
        'div',
        { class: 'page' },
        h(
          'header',
          { class: 'appbar' },
          h(
            'button',
            {
              class: 'back',
              'aria-label': 'Back',
              onclick: () => {
                sfx.click();
                back();
              },
            },
            '←',
          ),
          h('h2', {}, title),
        ),
        h('div', { class: 'page-body' }, h('div', { class: 'column' }, ...kids)),
        action && h('footer', { class: 'action' }, action),
      ),
    );
  }

  /** A dialog: a card over whatever is behind it. */
  private show(...kids: Child[]): void {
    this.back = () => this.play();
    this.ui.replaceChildren(h('div', { class: 'screen' }, h('div', { class: 'card' }, ...kids)));
  }

  private button(label: string, onclick: () => void, cls = ''): HTMLButtonElement {
    return h(
      'button',
      {
        class: `btn ${cls}`,
        onclick: () => {
          sfx.click();
          onclick();
        },
      },
      label,
    );
  }

  /** One choice out of a few, as a row of buttons. A choice with a picture shows it above its word. */
  private segmented<T extends string | number>(options: Option<T>[], current: T, pick: (value: T) => void): HTMLElement {
    return h(
      'div',
      { class: 'seg' },
      ...options.map(([value, label, icon]) =>
        h(
          'button',
          {
            class: `${value === current ? 'on' : ''} ${icon ? 'pictured' : ''}`,
            'aria-pressed': String(value === current),
            onclick: () => {
              sfx.click();
              pick(value);
            },
          },
          icon && h('span', { class: 'pic' }, icon),
          label,
        ),
      ),
    );
  }

  private nameInput(): HTMLInputElement {
    return h('input', {
      class: 'input',
      placeholder: 'Your name',
      maxlength: 14,
      value: this.name,
      autocomplete: 'off',
      oninput: (e: Event) => store.set('name', cleanName((e.target as HTMLInputElement).value)),
    });
  }

  /** Choice of game: which of the two, then which form of it, with the rules of the chosen one in a line underneath. */
  private modePicker(mode: PlayId, players: number, pick: (m: PlayId) => void): HTMLElement {
    const kind: GameKind = isTrack(mode) ? 'snakes' : 'ludo';
    return h(
      'div',
      { class: 'field' },
      this.segmented<GameKind>(GAME_CHOICES, kind, (next) => {
        if (next !== kind) pick(FIRST[next]);
      }),
      isTrack(mode) ? this.segmented<TrackId>(TRACK_CHOICES, mode, pick) : this.segmented<ModeId>(MODE_CHOICES, mode, pick),
      h('p', { class: 'fine' }, isTrack(mode) ? describeTrack(TRACKS[mode]) : describeRules(rulesFor(mode, players))),
    );
  }

  /** Who sits where. People are spread evenly round the table, so two of them in a team game are partners. */
  private seating(table: Table, lineup: BotId[], names: string[]): SeatInfo[] {
    const taken = new Set(Array.from({ length: table.people }, (_, i) => Math.floor((i * table.count) / table.people)));
    let person = 0;
    let bot = 0;
    return seatsFor(table.count).map(
      (seat, i): SeatInfo =>
        taken.has(i)
          ? { seat, name: cleanName(names[person++]), kind: 'human', owner: 'local' }
          : botSeat(seat, lineup[bot++], table.level),
    );
  }

  private playerNames(): string[] {
    return Array.from({ length: MAX_PLAYERS }, (_, i) => (i === 0 && this.name) || `Player ${i + 1}`);
  }

  // ------------------------------------------------------------ destinations

  /** Play: the three ways to play, each a picture and a word. */
  private play(): void {
    this.leaveGame();
    const way = (icon: string, title: string, note: string, open: () => void, cls = '') =>
      h(
        'button',
        {
          class: `way ${cls}`,
          onclick: () => {
            sfx.click();
            open();
          },
        },
        h('span', { class: 'pic' }, icon),
        h('span', {}, h('b', {}, title), h('i', {}, note)),
        h('span', { class: 'go' }, '▶'),
      );

    this.page(
      'play',
      h('div', { class: 'hero' }, h('h1', { class: 'logo' }, 'LUDO', h('span', {}, 'NOVA'))),
      h(
        'div',
        { class: 'actions' },
        way('🤖', 'Computer', 'Play now', () => this.setup('computer'), 'primary'),
        way('👥', 'Friends', 'On this phone', () => this.setup('phone')),
        way('🌐', 'Online', 'Anyone, or friends far away', () => this.friends()),
      ),
    );
    this.fitBoard();
  }

  /** Medals: the computer players, with the medals won against each of them. */
  private medals(): void {
    this.page(
      'medals',
      h(
        'div',
        { class: 'column' },
        h('h2', {}, 'Medals'),
        h(
          'p',
          { class: 'fine left' },
          `Beat a computer player to win its medal: ${LEVEL_IDS.map((l) => `${MEDALS[l]} ${LEVELS[l].name}`).join('  ')}`,
        ),
        ...BOT_IDS.map((id) =>
          h(
            'button',
            { class: 'bot-pick wide', onclick: () => this.profile(id, () => this.medals()) },
            h('span', { class: 'face' }, CAST[id].avatar),
            h('span', {}, h('b', {}, CAST[id].name), h('i', {}, CAST[id].title)),
            h('span', { class: 'medals' }, LEVEL_IDS.map((l) => (beatenAt(id).includes(l) ? MEDALS[l] : '▫️')).join('')),
          ),
        ),
        h(
          'p',
          { class: 'fine left' },
          'In a game they sometimes show their plan: 🎯 chasing you, 🛡️ staying safe, 💨 running home. Not all of them tell the truth.',
        ),
      ),
    );
  }

  /** Me: name, records and sound. Each way of playing has a record of its own. */
  private me(): void {
    const medals = BOT_IDS.reduce((sum, id) => sum + beatenAt(id).length, 0);
    const computer = tallyOf('computer');
    const online = (Object.keys(FORMATS) as FormatId[]).map((format) => tallyOf(format));
    const total = (pick: (t: (typeof online)[number]) => number) => online.reduce((sum, t) => sum + pick(t), 0);
    const stat = (icon: string, value: string | number, label: string) =>
      h('div', { class: 'stat' }, h('span', { class: 'pic' }, icon), h('b', {}, String(value)), h('span', {}, label));
    const saved = groups();
    this.page(
      'me',
      h(
        'div',
        { class: 'column' },
        h('h2', {}, 'Me'),
        h('label', {}, 'My name'),
        this.nameInput(),
        h('label', {}, '🤖 Against the computer'),
        h(
          'div',
          { class: 'stats' },
          stat('🎲', computer.games, 'Games'),
          stat('🏆', computer.wins, 'Wins'),
          stat('🔥', computer.best, 'Wins in a row'),
          stat('🏅', `${medals}/${BOT_IDS.length * LEVEL_IDS.length}`, 'Medals'),
        ),
        h('label', {}, '🌍 With anyone'),
        h(
          'div',
          { class: 'stats' },
          stat(
            '🎲',
            total((t) => t.games),
            'Games',
          ),
          stat(
            '🏆',
            total((t) => t.wins),
            'Wins',
          ),
          stat('🔥', Math.max(...online.map((t) => t.best)), 'Wins in a row'),
        ),
        h('label', {}, '👥 With friends'),
        saved.length
          ? h('div', { class: 'group' }, ...saved.map((group) => this.groupCard(group, () => this.me())))
          : h('p', { class: 'fine left' }, 'Play in a room with friends. The scores of each group of friends are kept here.'),
        h('label', {}, 'Sound'),
        this.segmented<string>(
          [
            ['on', 'On', '🔊'],
            ['off', 'Off', '🔇'],
          ],
          sfx.isMuted() ? 'off' : 'on',
          (value) => {
            sfx.setMuted(value === 'off');
            this.me();
          },
        ),
        h('label', {}, 'Fair play'),
        h(
          'p',
          { class: 'fine left' },
          'The dice are the same for everyone. Computer players never see a roll before it happens and never change one. After an online game, every phone can check all the rolls.',
        ),
      ),
    );
  }

  // ------------------------------------------------------------------- setup

  /**
   * New game on this phone. Against the computer there is one person and the
   * rest are computer players; with friends, any number of people share the
   * phone and computer players can fill more seats.
   */
  private setup(kind: 'computer' | 'phone'): void {
    const table = lastTable();
    table.people = kind === 'computer' ? 1 : Math.max(2, table.people);
    table.count = Math.max(table.count, table.people);
    if (!canTeam(table.count)) table.teams = false;
    const lineup = shuffled(BOT_IDS);
    // Snakes & Ladders has no teams, and nothing a computer player could be better or worse at.
    const snakes = () => isTrack(table.mode);
    const names = this.playerNames();

    const render = () => {
      const bots = table.count - table.people;
      const seats = this.seating(table, lineup, names);
      const resize = (people: number, computers: number) => {
        table.people = people;
        table.count = Math.min(MAX_PLAYERS, people + computers);
        if (!canTeam(table.count)) table.teams = false;
        render();
      };
      const sizes =
        kind === 'computer'
          ? [h('label', {}, 'Players'), this.segmented<number>(PLAYER_COUNTS, table.count, (n) => resize(1, n - 1))]
          : [
              h('label', {}, '👥 People'),
              this.segmented<number>(PLAYER_COUNTS, table.people, (n) => resize(n, bots)),
              table.people < MAX_PLAYERS && h('label', {}, '🤖 Computer players'),
              table.people < MAX_PLAYERS &&
                this.segmented<number>(numbers(0, MAX_PLAYERS - table.people), bots, (n) => resize(table.people, n)),
            ];

      // People sharing the phone can put their names in, but do not have to.
      const people =
        kind === 'phone' &&
        h(
          'div',
          { class: 'group' },
          h('label', {}, 'Names'),
          ...seats
            .filter((info) => info.kind === 'human')
            .map((info, k) =>
              h(
                'div',
                { class: 'seat-row', style: `--c:${SEAT_COLORS[info.seat]}` },
                h('span', { class: 'dot' }),
                h('input', {
                  class: 'input',
                  maxlength: 14,
                  value: names[k],
                  'aria-label': `Name of player ${k + 1}`,
                  oninput: (e: Event) => {
                    names[k] = (e.target as HTMLInputElement).value;
                  },
                }),
              ),
            ),
        );

      // The computer players at the table: tap a face to read about one, or deal a different set.
      const rivals =
        bots > 0 &&
        h(
          'div',
          { class: 'group' },
          h('label', {}, kind === 'computer' ? 'You play against' : 'Also playing'),
          h(
            'div',
            { class: 'faces' },
            ...seats
              .filter((info) => info.bot)
              .map((info) =>
                h(
                  'button',
                  {
                    class: 'pick',
                    style: `--c:${SEAT_COLORS[info.seat]}`,
                    title: `About ${info.name}`,
                    onclick: () => this.profile(info.bot!, render),
                  },
                  h('span', { class: 'face' }, CAST[info.bot!].avatar),
                  info.name,
                ),
              ),
            h(
              'button',
              {
                class: 'pick',
                title: 'Play against others',
                onclick: () => {
                  sfx.click();
                  lineup.push(...lineup.splice(0, bots));
                  render();
                },
              },
              h('span', { class: 'face' }, '🔄'),
              'Others',
            ),
          ),
          !snakes() && h('label', {}, 'Level'),
          !snakes() &&
            this.segmented<Level>(LEVEL_CHOICES, table.level, (level) => {
              table.level = level;
              render();
            }),
        );

      this.sheet(
        kind === 'computer' ? '🤖 Computer' : '👥 Friends',
        () => this.play(),
        [
          h('div', { class: 'group' }, ...sizes),
          rivals,
          h(
            'div',
            { class: 'group' },
            h('label', {}, 'Game'),
            this.modePicker(table.mode, table.count, (m) => {
              table.mode = m;
              if (isTrack(m)) table.teams = false;
              render();
            }),
            !snakes() &&
              canTeam(table.count) &&
              h(
                'label',
                { class: 'check' },
                h('input', {
                  type: 'checkbox',
                  checked: table.teams,
                  onchange: (e: Event) => {
                    table.teams = (e.target as HTMLInputElement).checked;
                    render();
                  },
                }),
                teamLabel(table.count),
              ),
          ),
          people,
        ],
        this.button(
          '▶  Play',
          () => {
            store.set('table', JSON.stringify(table));
            this.startLocal(table.mode, table.teams, this.seating(table, lineup, names));
          },
          'primary big',
        ),
      );
    };
    render();
  }

  /** One member of the cast: who they are, how they play and the player's record against them. */
  private profile(id: BotId, back: () => void, dialog = false): void {
    const p = CAST[id];
    const body: Child[] = [
      h(
        'div',
        { class: 'profile-head' },
        h('span', { class: 'face big' }, p.avatar),
        h('div', {}, h('h2', {}, p.fullName), h('p', { class: 'blurb' }, `${p.title} · ${p.age} · ${p.from}`)),
      ),
      h('p', { class: 'story' }, p.story),
      h('p', { class: 'quote' }, `“${p.quote}”`),
      h('label', {}, 'How they play'),
      h('p', { class: 'story' }, p.style),
      h(
        'div',
        { class: 'traits' },
        ...TRAITS.flatMap(([key, label]) => [
          h('span', {}, label),
          h(
            'span',
            { class: 'bar', title: `${p.traits[key]} out of 5` },
            ...Array.from({ length: 5 }, (_, i) => h('i', { class: i < p.traits[key] ? 'on' : '' })),
          ),
        ]),
      ),
      h('label', {}, 'Your record'),
      h(
        'div',
        { class: 'record' },
        ...LEVEL_IDS.flatMap((level) => {
          const tally = recordOf(id, level);
          return [
            h('span', {}, `${tally.won ? MEDALS[level] : '▫️'} ${LEVELS[level].name}`),
            h(
              'span',
              { class: 'blurb' },
              tally.played ? `you won ${tally.won}, ${p.name} won ${tally.lost}, of ${tally.played}` : 'not played yet',
            ),
          ];
        }),
      ),
    ];
    if (dialog) this.show(...body, this.button('Close', back, 'ghost'));
    else this.sheet(p.name, back, body);
  }

  private startLocal(mode: PlayId, teams: boolean, seats: SeatInfo[]): void {
    this.rematch = () =>
      this.startLocal(
        mode,
        teams,
        seats.map((s) => ({ ...s })),
      );
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const state = createPlay({ mode, seats: seats.map((s) => s.seat), teams, seed });
    const viewSeat = (seats.find((s) => s.kind === 'human') ?? seats[0]).seat;
    this.begin({ role: 'local', seats, state, viewSeat });
  }

  // -------------------------------------------------------------------- game

  private begin(o: Omit<SessionOptions, 'onOver'>): void {
    this.ui.replaceChildren();
    this.session?.dispose();
    this.verifyNode = this.finalState = this.scoreNode = null;
    this.hud.mount(o.seats, o.viewSeat, o.state, {
      onLeave: () => this.confirmLeave(),
      onEmote: o.role === 'local' ? undefined : (emoji) => this.session?.sendEmote(emoji),
      onBot: (id) => this.profile(id, () => this.ui.replaceChildren(), true),
      onSpeed: (fast) => (this.view.speed = fast ? 2 : 1),
    });
    this.session = new Session(this.view, this.hud, { ...o, onOver: (state) => this.over(state, o.role, o.viewSeat) });
    this.fitBoard();
    if (import.meta.env.DEV) (window as unknown as { __ludo: unknown }).__ludo = this;
  }

  /** Size the board to the space left free: by the panels in a game, by the Play screen's title and buttons outside one. */
  private fitBoard(): void {
    if (this.session) {
      const { top, bottom } = this.hud.insets();
      return this.view.setInsets(top, bottom);
    }
    const hero = this.ui.querySelector('.hero')?.getBoundingClientRect();
    const actions = this.ui.querySelector('.actions')?.getBoundingClientRect();
    const nav = this.ui.querySelector('.nav')?.getBoundingClientRect();
    if (!hero || !actions || !nav) return;
    // On a wide screen the title and buttons are beside the board, so only the navigation bar is in its way.
    const beside = actions.left >= hero.right;
    this.view.setInsets(beside ? 8 : hero.bottom + 8, window.innerHeight - (beside ? nav.top : actions.top) + 8);
  }

  private confirmLeave(): void {
    const online = this.session && this.mode && this.session.state.phase !== 'over';
    // Among strangers the seat is given up. Among friends a computer player keeps it warm.
    const note = !online
      ? null
      : this.mode?.kind === 'anyone'
        ? '🚪 The others play on without you.'
        : '🤖 A computer player plays for you until you are back.';
    this.show(
      h('h2', {}, 'Leave this game?'),
      note ? h('p', { class: 'fine' }, note) : null,
      h(
        'div',
        { class: 'row' },
        this.button('Stay', () => this.ui.replaceChildren(), 'ghost'),
        this.button('Leave', () => this.play(), 'primary'),
      ),
    );
  }

  /** Put the game on show away. The table, if there is one, stays connected. */
  private dropSession(): void {
    this.session?.dispose();
    this.session = null;
    this.rematch = this.again = null;
    this.base = this.board = this.group = null;
    this.verifyNode = this.finalState = this.scoreNode = null;
    save(LIVE, null);
    this.hud.clear();
    this.view.speed = 1;
    this.view.showMenu();
  }

  /** Leave whatever is going on: the game, and the table it is played at. Leaving is a goodbye, not a lost connection. */
  private leaveGame(): void {
    this.flow++;
    this.dropSession();
    this.link?.close();
    this.link = this.mode = this.at = this.lobby = null;
    this.recovering = this.resuming = false;
    clearTimeout(this.lobbyTimer);
    clearInterval(this.ticker);
  }

  private over(state: AnyState, role: SessionOptions['role'], viewSeat: number): void {
    const session = this.session!;
    const won = state.winners.includes(viewSeat);
    save(LIVE, null);

    // Each way of playing has its own record. A game on one phone with several people on it has none.
    const rivals = session.seats.filter((s) => s.kind === 'bot' && s.bot && (isSnakes(state) || !sameTeam(state, s.seat, viewSeat)));
    // Medals and the record against the computer are for Ludo, where a win is earned. Snakes & Ladders is all luck.
    if (!isSnakes(state) && role === 'local' && session.seats.filter((s) => s.kind === 'human').length === 1) {
      noteGame(
        rivals.map((s) => ({ id: s.bot!, level: s.level ?? 'pro', won: state.winners.includes(s.seat) })),
        won,
      );
      noteStart('computer');
      noteFinish('computer', won);
    }
    if (this.board) {
      // A game with strangers was counted when it began. The server's own count follows and takes this one's place.
      noteFinish(this.board, won);
      this.board = null;
    }
    let scores: HTMLElement | null = null;
    if (this.group) {
      scores = this.scoreNode = h('div', { class: 'dice-stats' });
      this.fillScore();
    }

    const victor = rivals.find((s) => s.seat === state.winners[0]);
    const speaker = victor ?? (won ? rivals[Math.floor(Math.random() * rivals.length)] : undefined);
    const words =
      speaker &&
      h('p', { class: 'quote' }, `“${victor ? CAST[speaker.bot!].win : CAST[speaker.bot!].lose}”`, h('span', {}, ` — ${speaker.name}`));

    const stats = h(
      'div',
      { class: 'dice-stats' },
      h('div', { class: 'ds-head' }, h('span', {}, 'Dice report'), h('span', {}, 'rolls'), h('span', {}, 'sixes'), h('span', {}, 'avg')),
      ...session.seats.map((info) => {
        const rolls = session.rolls[info.seat] ?? [];
        const avg = rolls.length ? rolls.reduce((a, b) => a + b, 0) / rolls.length : 0;
        return h(
          'div',
          { class: 'ds-row', style: `--c:${SEAT_COLORS[info.seat]}` },
          h('span', {}, h('i', { class: 'dot' }), info.name),
          h('span', {}, String(rolls.length)),
          h('span', {}, String(rolls.filter((r) => r === 6).length)),
          h('span', {}, avg.toFixed(2)),
        );
      }),
    );
    const verify = h('p', { class: 'fine verify' });

    const actions = [this.button('Done', () => this.play(), 'ghost')];
    if (this.again) actions.push(this.button('▶  Play again', () => this.again?.(), 'primary'));
    else if (role === 'online') actions.push(this.button('▶  Our room', () => this.backToRoom(), 'primary'));
    else if (this.rematch) actions.push(this.button('Rematch', () => this.rematch?.(), 'primary'));
    this.hud.result(
      state,
      [words, scores, stats, verify].filter((node): node is HTMLElement => !!node),
      actions,
    );

    if (role === 'online') {
      verify.textContent = 'Verifying dice…';
      this.verifyNode = verify;
      this.finalState = state;
      void this.tryVerify();
    }
  }

  /** The group's scoreboard on the result card. The new scores come from the server a moment after the game ends. */
  private fillScore(): void {
    const node = this.scoreNode;
    const group = this.group;
    if (!node || !group) return;
    const me = playerId();
    node.replaceChildren(
      h('div', { class: 'ds-head' }, h('span', {}, 'Our scores'), h('span', {}, ''), h('span', {}, '🏆'), h('span', {}, '🎲')),
      ...standings(group).map((s) =>
        h(
          'div',
          { class: 'ds-row' },
          h('span', {}, s.pid === me ? `${s.name} (you)` : s.name),
          h('span', {}, ''),
          h('span', {}, String(s.wins)),
          h('span', {}, String(s.games)),
        ),
      ),
    );
  }

  /** Once an online game is over and the server has shown the seed, replay the game from it. */
  private async tryVerify(): Promise<void> {
    const { seed, salt, commit } = this.fair;
    const node = this.verifyNode;
    const final = this.finalState;
    const session = this.session;
    const base = this.base;
    if (seed == null || salt == null || !commit || !node || !final || !session) return;
    const setup = { mode: final.mode, seats: final.players.map((p) => p.seat), teams: inTeams(final) };
    const ok = await verifyGame(setup, commit, seed, salt, session.log, final, base).catch(() => false);
    const rolls = session.log.filter((a) => a.type === 'roll').length;
    node.classList.add(ok ? 'ok' : 'bad');
    node.textContent = !ok
      ? '✖ The dice could not be verified against the seed locked before the game.'
      : base
        ? `✔ Dice verified: the ${rolls} rolls since this phone connected again match the locked seed.`
        : `✔ Dice verified: all ${rolls} rolls match the seed locked before the first roll.`;
  }

  // ------------------------------------------------------------------ online
  //
  // Every online game is played at a table on the game server: one connection,
  // kept from the waiting room to the end of the game. The server decides
  // everything; this phone shows what it is told and sends what the player does.

  private get who(): { key: string; name: string } {
    return { key: playerKey(), name: this.name || 'Player' };
  }

  /** Go to a table. What it says from then on is acted on in `fromServer`. */
  private async enter(path: string, mode: Mode, busy: string): Promise<void> {
    this.leaveGame();
    history.replaceState(null, '', location.pathname);
    this.mode = mode;
    if (mode.kind === 'anyone') this.seeking(null);
    else this.show(h('h2', {}, busy), h('div', { class: 'spinner' }));
    const turn = this.flow;
    let link: Link;
    try {
      link = await Link.open(path, this.who);
    } catch {
      if (turn === this.flow) this.error('Could not reach the game. Check your internet and try again.');
      return;
    }
    if (turn !== this.flow) return link.close();
    this.attach(link);
  }

  private attach(link: Link): void {
    this.link = link;
    link.onMessage = (msg) => this.fromServer(link, msg);
    link.onClose = (why) => this.linkClosed(link, why);
  }

  private fromServer(link: Link, msg: ServerMsg): void {
    if (this.link !== link) return;
    const mode = this.mode;
    switch (msg.t) {
      case 'lobby':
        return this.inLobby(msg.lobby);
      case 'start':
        return this.started(link, msg);
      case 'reveal':
        this.fair = { ...this.fair, seed: Number(msg.seed), salt: String(msg.salt) };
        return void this.tryVerify();
      case 'score': {
        const group = parseGroup(msg.group);
        if (!group?.members.some((m) => m.pid === playerId())) return;
        const kept = keepGroup(group);
        if (this.group?.id === kept.id) {
          this.group = kept;
          this.fillScore();
        }
        return;
      }
      case 'record':
        if (isFormat(msg.board)) setTally(msg.board, msg.tally);
        return;
      case 'alone':
        return this.alone();
      case 'full':
        // No seat at this table. For a game with anyone that only means: another table.
        if (this.session || this.resuming) return this.missed();
        if (mode?.kind === 'anyone') {
          return mode.tries < MATCH_TRIES
            ? void this.anyone(mode.format, mode.tries + 1)
            : this.error('Could not find a game. Please try again.');
        }
        return this.error(
          mode?.kind === 'group'
            ? 'Your friends are in a game. Try again when it is over.'
            : 'That room is full, or its game has already started.',
        );
      case 'gone':
        if (this.session || this.resuming) return this.missed();
        return this.error(
          mode?.kind === 'group' ? 'This group could not be found. Try again in a moment.' : 'There is no room with that number.',
        );
      case 'old':
        return this.error('Please update the app to play online.');
      case 'moved':
        return this.error('This game is now open on another screen.');
      case 'busy':
        // Too much was asked of the server from this address. Trying again at once would only make it worse.
        if (this.session || this.resuming) return this.cut('lost');
        return this.error('Too many tries. Please wait a minute and try again.');
      case 'due':
        // In a waiting room for a game with anyone, what is due is the start of the game.
        if (!this.session) return this.startDue(Number(msg.due) || 0);
        return this.session.fromServer(msg);
      default:
        this.session?.fromServer(msg);
    }
  }

  private linkClosed(link: Link, why: Ended): void {
    if (this.link !== link) return;
    this.link = null;
    // 'moved' has been said in so many words. After a game the table has nothing more to say.
    if (why === 'moved' || this.session?.state.phase === 'over') return;
    void this.recover();
  }

  /**
   * The connection to the table is gone. Connect again: the server knows the
   * player, and gives them their seat back, or their place in the waiting room.
   */
  private async recover(): Promise<void> {
    const at = this.at;
    if (this.recovering) return;
    if (!at) return this.cut('lost');
    this.recovering = true;
    const session = this.session;
    session?.hold();
    if (session) this.hud.banner('📶 Connecting again…');
    else if (!this.resuming) this.show(h('h2', {}, '📶 Connecting again…'), h('div', { class: 'spinner' }));
    const turn = this.flow;
    for (const pause of RECOVER_PAUSES_MS) {
      if (pause) await sleep(pause);
      if (turn !== this.flow) return;
      try {
        const link = await Link.open(at, this.who, REACH_MS);
        // The player may have left while this was going on.
        if (turn !== this.flow) return link.close(false);
        this.recovering = false;
        return this.attach(link);
      } catch {
        /* not yet; try again */
      }
    }
    if (turn !== this.flow) return;
    this.recovering = false;
    this.cut('lost');
  }

  /** The app was closed while a game was on. Go back to it. */
  private resume(live: Live): void {
    this.mode = live.mode;
    this.at = live.at;
    this.resuming = true;
    this.show(h('h2', {}, 'Going back to your game…'), h('div', { class: 'spinner' }));
    void this.recover();
  }

  /** The game this phone came back for is no longer there for it. */
  private missed(): void {
    if (!this.resuming) return this.cut('late');
    // Opening the app long after is not a surprise worth a screen of its own.
    this.play();
    this.flash('That game is over');
  }

  /** The game is lost to this phone: it could not be reached again, or it went on without this player for too long. */
  private cut(reason: 'lost' | 'late'): void {
    const again = this.again;
    const group = this.group;
    this.leaveGame();
    this.show(
      h('h2', {}, reason === 'late' ? '🚪 The game went on without you' : '📶 Connection lost'),
      h(
        'p',
        { class: 'tag' },
        reason === 'late' ? 'You were away for too long.' : 'This phone could not reach the game. Check your internet.',
      ),
      h(
        'div',
        { class: 'row' },
        this.button('Menu', () => this.play(), 'ghost'),
        again
          ? this.button('▶  Play again', again, 'primary')
          : group
            ? this.button('▶  Our room', () => void this.openGroup(group), 'primary')
            : null,
      ),
    );
  }

  /** The server describes the table's waiting room: on arriving, and whenever somebody comes or goes or the game is changed. */
  private inLobby(lobby: LobbyInfo): void {
    this.lobby = lobby;
    this.at = String(lobby.at);
    this.resuming = false;
    if (lobby.kind === 'group') {
      const group = parseGroup(lobby.group);
      if (group?.members.some((m) => m.pid === playerId())) keepGroup(group);
    }
    const session = this.session;
    // After a game the result stays on show; the room is one tap away.
    if (session?.state.phase === 'over') return;
    if (session) {
      // Back in the waiting room while this phone still shows a game: the game ended while it was away.
      this.dropSession();
      this.flash('That game is over');
    }
    this.showLobby();
  }

  private showLobby(): void {
    const lobby = this.lobby;
    if (!lobby) return;
    if (lobby.kind === 'open') this.seeking(lobby);
    else this.room(lobby);
  }

  /** From the result of a game with friends, back to the room they are in. */
  private backToRoom(): void {
    const { at, mode } = this;
    if (this.link && this.lobby) {
      this.dropSession();
      return this.showLobby();
    }
    // The connection went after the game ended.
    if (at && mode) return void this.enter(at, mode, 'Opening your room…');
    this.play();
  }

  /** The game starts, or this phone is back in one that is under way. */
  private started(link: Link, msg: StartMsg): void {
    clearTimeout(this.lobbyTimer);
    clearInterval(this.ticker);
    const resumed = msg.resumed === true;
    // What this phone saw of the game before it lost the connection still counts for the dice report.
    const rolls = resumed ? this.session?.rolls : undefined;
    this.base = resumed ? { state: msg.state, drawn: Number(msg.drawn) || 0 } : null;
    this.fair = { commit: String(msg.commit) };
    const me = playerId();
    const group = parseGroup(msg.group);
    this.group = group?.members.some((m) => m.pid === me) ? keepGroup(group, false) : null;
    this.board = isFormat(msg.board) ? msg.board : null;
    if (this.board) {
      const format = this.board;
      // It counts from now, whoever leaves and however it ends.
      if (!resumed) noteStart(format);
      this.again = () => void this.anyone(format);
    }
    const seats: SeatInfo[] = msg.seats.map((s) => ({
      seat: s.seat,
      name: cleanName(s.name),
      kind: s.kind === 'bot' ? 'bot' : 'human',
      ...(s.kind === 'bot' ? { bot: asBot(s.bot), level: asLevel(s.level) } : {}),
      owner: s.seat === msg.you ? 'local' : s.kind === 'bot' ? 'bot' : 'remote',
      ...(s.link === 'lost' || s.link === 'cover' ? { link: s.link } : {}),
      ...(isId(s.pid) ? { pid: s.pid } : {}),
    }));
    this.begin({ role: 'online', seats, state: msg.state, viewSeat: msg.you, link, rolls });
    this.recovering = this.resuming = false;
    this.hud.banner(null);
    if (this.at && this.mode) save(LIVE, { at: this.at, mode: this.mode, time: Date.now() } satisfies Live);
  }

  // ------------------------------------------------------- online: with anyone

  /** Play with anyone. The server finds a table; the empty seats go to easy computer players. */
  private anyone(format: FormatId, tries = 0): Promise<void> {
    return this.enter(`play/${format}`, { kind: 'anyone', format, tries }, '');
  }

  /** The waiting room of a game with anyone: who has come so far, and how long until it starts regardless. */
  private seeking(lobby: LobbyInfo | null): void {
    const mode = this.mode;
    if (mode?.kind !== 'anyone') return;
    const { seats } = FORMATS[mode.format];
    const names = lobby ? lobby.names.map(cleanName) : [this.name || 'Player'];
    const clock = h('b', { class: 'countdown' });
    clearInterval(this.ticker);
    if (lobby?.waitMs != null) {
      const ends = Date.now() + lobby.waitMs;
      const tick = () => (clock.textContent = String(Math.max(0, Math.ceil((ends - Date.now()) / 1000))));
      tick();
      this.ticker = window.setInterval(tick, 250);
      this.startDue(lobby.waitMs);
    }
    const face = (icon: string, label: string, cls = '') => h('div', { class: `pick ${cls}` }, h('span', { class: 'face' }, icon), label);
    this.sheet('🌍 Finding players', () => this.friends(), [
      h(
        'div',
        { class: 'group seeking' },
        h(
          'div',
          { class: 'faces' },
          ...names.map((name) => face('🙂', name, 'here')),
          ...Array.from({ length: Math.max(0, seats - names.length) }, () => face('❔', '…', 'wanted')),
        ),
        h('p', { class: 'tag' }, 'Looking for players…'),
        clock,
      ),
      h('p', { class: 'fine' }, '🤖 Computer players take the seats that stay empty.'),
    ]);
  }

  /**
   * The table starts with whoever is there once the wait is over, and it is a
   * phone that tells it so: the server keeps no clock running. Each phone
   * waits a little longer than the one before, so one of them speaks.
   */
  private startDue(ms: number): void {
    clearTimeout(this.lobbyTimer);
    const place = this.lobby?.you ?? 0;
    this.lobbyTimer = window.setTimeout(() => this.link?.send({ t: 'tick' }), ms + TICK_MARGIN_MS + place * TICK_STAGGER_MS);
  }

  /** Nobody else came. A game against computer players needs no server, and counts as one. */
  private alone(): void {
    const mode = this.mode;
    if (mode?.kind !== 'anyone') return;
    const format = mode.format;
    const { mode: game, seats } = FORMATS[format];
    const name = this.name || 'Player';
    const lineup = shuffled(BOT_IDS);
    this.leaveGame();
    this.startLocal(
      game,
      false,
      seatsFor(seats).map(
        (seat, i): SeatInfo => (i === 0 ? { seat, name, kind: 'human', owner: 'local' } : botSeat(seat, lineup[i - 1], MATCH_LEVEL)),
      ),
    );
    this.again = () => void this.anyone(format);
  }

  // -------------------------------------------------------- online: with friends

  /** The buttons that send an invitation through whatever the player uses to talk to friends. */
  private shareRow(text: string, link: string | null, code?: string): HTMLElement {
    const message = link ? `${text} ${link}` : text;
    const copy = link ?? code;
    return h(
      'div',
      { class: 'row share' },
      canShare && this.button('Share…', () => void share(TITLE, text, link)),
      h('a', { class: 'btn', target: '_blank', rel: 'noopener', href: `https://wa.me/?text=${encodeURIComponent(message)}` }, 'WhatsApp'),
      link &&
        h(
          'a',
          {
            class: 'btn',
            target: '_blank',
            rel: 'noopener',
            href: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`,
          },
          'Telegram',
        ),
      copy &&
        this.button(link ? 'Copy link' : 'Copy code', () => void navigator.clipboard?.writeText(copy).then(() => this.flash('Copied'))),
    );
  }

  /**
   * A room of friends, before the game: a room with a number to pass round, or
   * the room of a saved group, which its members find by tapping the group on
   * their own phones. Whoever made the room, or has been in it longest,
   * chooses the game and starts it; the others see what is chosen and wait.
   */
  private room(lobby: LobbyInfo): void {
    const { settings, owner } = lobby;
    const names = lobby.names.map(cleanName);
    const code = cleanCode(String(lobby.code ?? ''));
    const ours = lobby.kind === 'group';
    const group = ours ? findGroup(String(lobby.group?.id ?? '')) : null;
    const waiting = ours && Array.isArray(lobby.missing) ? lobby.missing.map(cleanName) : [];
    // Members who have not come are left out of the game; computer players take the seats beyond the people.
    const count = Math.max(2, names.length, settings.count - waiting.length);
    const colors = seatsFor(count);
    // A group's room is for playing with the group: alone in it, there is no game to fill up yet.
    const bots = ours && names.length < 2 ? 0 : Math.max(0, count - names.length);
    const least = ours ? names.length + waiting.length : names.length;
    const set = (change: Partial<Settings>) => this.link?.send({ t: 'set', settings: { ...settings, ...change } });
    const snakes = isTrack(settings.mode);

    const invite = ours
      ? h(
          'div',
          { class: 'group' },
          h('h3', {}, `👥 ${group ? this.groupName(group) : 'Our room'}`),
          h(
            'p',
            { class: 'fine left' },
            waiting.length ? 'Your friends come in from their own phones: Online, then this group. Call them:' : 'Everyone is here.',
          ),
          waiting.length > 0 && group && this.shareRow(`Come and play ${TITLE}. I am in our room.`, groupLink(group.id)),
        )
      : h(
          'div',
          { class: 'group' },
          h('div', { class: 'code' }, ...code.split('').map((c) => h('span', {}, c))),
          this.shareRow(`Play ${TITLE} with me. Room number: ${code}`, inviteLink(code), code),
        );

    const people = h(
      'div',
      { class: 'group' },
      h('label', {}, 'In the room'),
      ...names.map((name, i) =>
        h(
          'div',
          { class: 'seat-row', style: `--c:${SEAT_COLORS[colors[i] ?? 0]}` },
          h('span', { class: 'dot' }),
          h('span', { class: 'joined' }, i === lobby.you ? `${name} (you)` : name),
          i === 0 && h('span', { class: 'blurb', title: 'Starts the game' }, '👑'),
        ),
      ),
      ...waiting.map((name) =>
        h('div', { class: 'seat-row waiting' }, h('span', { class: 'dot' }), h('span', { class: 'blurb' }, `⏳ ${name}`)),
      ),
      ...Array.from({ length: bots }, (_, k) =>
        h(
          'div',
          { class: 'seat-row', style: `--c:${SEAT_COLORS[colors[names.length + k] ?? 0]}` },
          h('span', { class: 'dot' }),
          h('span', { class: 'blurb' }, `Empty: 🤖 ${CAST[asBot(ROOM_BOTS[(names.length + k - 1) % ROOM_BOTS.length])].name} will play`),
        ),
      ),
      owner && bots > 0 && !snakes && h('label', {}, 'Level of the computer players'),
      owner && bots > 0 && !snakes && this.segmented<Level>(LEVEL_CHOICES, asLevel(settings.level), (level) => set({ level })),
    );

    const choices = owner
      ? h(
          'div',
          { class: 'group' },
          h('label', {}, 'Players'),
          this.segmented<number>(PLAYER_COUNTS, settings.count, (n) => {
            if (n < least) return this.flash(ours ? 'The group has more players than that' : 'Too many players are already in the room');
            set({ count: n, teams: settings.teams && canTeam(n) });
          }),
          h('label', {}, 'Game'),
          this.modePicker(settings.mode, settings.count, (mode) => set({ mode, teams: settings.teams && !isTrack(mode) })),
          !snakes &&
            canTeam(settings.count) &&
            h(
              'label',
              { class: 'check' },
              h('input', {
                type: 'checkbox',
                checked: settings.teams,
                onchange: (e: Event) => set({ teams: (e.target as HTMLInputElement).checked }),
              }),
              teamLabel(settings.count),
            ),
        )
      : h(
          'p',
          { class: 'tag' },
          `${isPlay(settings.mode) ? playName(settings.mode) : ''}${settings.teams && canTeam(count) ? ' · Teams' : ''} · ${count} players`,
        );

    const start = () => {
      if (ours && names.length < 2) return this.flash('Wait for a friend to come in');
      this.link?.send({ t: 'start' });
    };
    this.sheet(
      ours ? '👥 Our room' : owner ? '🌐 My room' : `Room ${code}`,
      () => this.friends(),
      [
        invite,
        people,
        choices,
        !owner && h('div', { class: 'spinner' }),
        !owner && h('p', { class: 'fine' }, `Waiting for ${names[0] ?? 'your friend'} to start…`),
      ],
      owner ? this.button('▶  Play', start, 'primary big') : undefined,
    );
  }

  /** Play online: with anyone, with the same friends as before, or in a room made or joined with a number. */
  private friends(prefill = ''): void {
    this.leaveGame();
    if (!SERVER) {
      return this.sheet('🌐 Online', () => this.play(), [
        h('p', { class: 'tag' }, 'Playing online is not switched on in this version of the app.'),
      ]);
    }
    const code = h('input', {
      class: 'input code-input',
      placeholder: '0'.repeat(CODE_LENGTH),
      maxlength: CODE_LENGTH,
      value: prefill,
      inputmode: 'numeric',
      autocomplete: 'off',
      'aria-label': 'Room number',
      oninput: () => (code.value = cleanCode(code.value)),
    });
    const joining = h(
      'div',
      { class: 'group' },
      h('h3', {}, '🔢 Join a room'),
      h('p', { class: 'fine left' }, 'Type the number your friend sent you.'),
      code,
      this.button(
        'Join',
        () => {
          const number = cleanCode(code.value);
          if (number.length !== CODE_LENGTH) return this.flash(`The room number has ${CODE_LENGTH} digits`);
          void this.enter(`room/${number}`, { kind: 'room' }, `Joining ${number}…`);
        },
        prefill ? 'primary' : '',
      ),
    );
    const starting = h(
      'div',
      { class: 'group' },
      h('h3', {}, '🏠 Make a room'),
      h('p', { class: 'fine left' }, 'You get a number to send to your friends.'),
      this.button('Make a room', () => void this.enter('room', { kind: 'room' }, 'Making your room…')),
    );
    const anyone = h(
      'div',
      { class: 'group' },
      h('h3', {}, '🌍 Play with anyone'),
      h('p', { class: 'fine left' }, 'We find other players for you.'),
      h(
        'div',
        { class: 'row' },
        this.button('👤👤  2', () => void this.anyone('duel'), prefill ? '' : 'primary big'),
        this.button('👥👥  4', () => void this.anyone('table'), prefill ? '' : 'primary big'),
      ),
    );
    // The people played with before: one tap opens their room again, with no number to pass round.
    const saved = groups();
    const again =
      saved.length > 0 &&
      h(
        'div',
        { class: 'group' },
        h('h3', {}, '⭐ Same friends again'),
        ...saved.slice(0, 4).map((group) => this.groupCard(group, () => this.friends())),
      );
    // Someone who arrived by an invitation link is here to join.
    this.sheet('🌐 Online', () => this.play(), [
      ...(prefill ? [joining, anyone, again, starting] : [anyone, again, starting, joining]),
      h('label', {}, 'My name'),
      this.nameInput(),
    ]);
  }

  /** The others in a group, by name: what the group is called on this phone. */
  private groupName(group: Group): string {
    const me = playerId();
    return group.members
      .filter((m) => m.pid !== me)
      .map((m) => m.name)
      .join(', ');
  }

  /** A saved group as a row: tap it to open the group's room, or the cup to see the scores. */
  private groupCard(group: Group, back: () => void): HTMLElement {
    const games = gamesOf(group);
    const leader = standings(group)[0];
    const leading = leader.pid === playerId() ? 'You' : leader.name;
    return h(
      'div',
      { class: 'group-card' },
      h(
        'button',
        {
          class: 'bot-pick wide',
          onclick: () => {
            sfx.click();
            void this.openGroup(group);
          },
        },
        h('span', { class: 'face' }, '👥'),
        h('span', {}, h('b', {}, this.groupName(group)), h('i', {}, games ? `🎲 ${games}   🏆 ${leading} ${leader.wins}` : 'No games yet')),
        h('span', { class: 'go' }, '▶'),
      ),
      h(
        'button',
        {
          class: 'btn',
          'aria-label': 'Scores',
          onclick: () => {
            sfx.click();
            this.groupSheet(group, back);
          },
        },
        '🏆',
      ),
    );
  }

  /** A group's scoreboard: who has won how often, to show around or to settle an argument. */
  private groupSheet(group: Group, back: () => void): void {
    const me = playerId();
    const table = standings(group);
    const games = gamesOf(group);
    // Players level on wins share a medal.
    const medal = (wins: number) => ['🥇', '🥈', '🥉'][table.filter((s) => s.wins > wins).length] ?? '';
    const text = [
      `🏆 ${TITLE}: our scores after ${games} ${games === 1 ? 'game' : 'games'}`,
      ...table.map((s) => `${medal(s.wins) || '▫️'} ${s.name}: ${s.wins}`),
    ].join('\n');
    const forget = () =>
      this.show(
        h('h2', {}, 'Forget this group?'),
        h('p', { class: 'fine' }, 'Its scores are removed from this phone.'),
        h(
          'div',
          { class: 'row' },
          this.button('Keep', () => this.groupSheet(group, back), 'ghost'),
          this.button(
            'Forget',
            () => {
              removeGroup(group.id);
              back();
            },
            'primary',
          ),
        ),
      );
    this.sheet(
      `👥 ${this.groupName(group)}`,
      back,
      [
        h(
          'div',
          { class: 'group' },
          h('div', { class: 'score-row head' }, h('span', {}), h('span', {}), h('span', {}, '🏆'), h('span', {}, '🎲')),
          ...table.map((s) =>
            h(
              'div',
              { class: `score-row ${s.pid === me ? 'me' : ''}` },
              h('span', {}, games ? medal(s.wins) : ''),
              h('span', { class: 'rname' }, s.pid === me ? `${s.name} (you)` : s.name),
              h('b', {}, String(s.wins)),
              h('span', {}, String(s.games)),
            ),
          ),
          h('p', { class: 'fine left' }, '🏆 games won    🎲 games played'),
        ),
        games > 0 &&
          this.button('📣 Show the scores to friends', () => {
            if (canShare) void share(TITLE, text, null);
            else void navigator.clipboard?.writeText(text).then(() => this.flash('Copied'));
          }),
        this.button('Forget this group', forget, 'ghost'),
      ],
      this.button('▶  Play', () => void this.openGroup(group), 'primary big'),
    );
  }

  /** Go to a saved group's own room on the server. Whoever is there first chooses the game; the others find them there. */
  private openGroup(group: Group): Promise<void> {
    return this.enter(`group/${group.id}`, { kind: 'group', id: group.id }, 'Opening your room…');
  }

  // ------------------------------------------------------------------- misc

  private error(message: string): void {
    this.leaveGame();
    this.show(
      h('h2', {}, 'Something went wrong'),
      h('p', { class: 'tag' }, message),
      this.button('Back to menu', () => this.play(), 'primary'),
    );
  }

  private flash(text: string): void {
    const node = h('div', { class: 'flash' }, text);
    document.body.append(node);
    setTimeout(() => node.remove(), 1800);
  }
}
