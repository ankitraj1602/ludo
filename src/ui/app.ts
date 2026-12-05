// Menus and screen flow: home, game setup, online lobby, results.

import { LEVELS, LEVEL_IDS, type Level } from '../ai/bots';
import { BOT_IDS, CAST, type BotId } from '../ai/cast';
import {
  MAX_PLAYERS, MODES, canTeam, createGame, describeRules, rulesFor, sameTeam, seatsFor, type GameState, type ModeId,
} from '../engine/game';
import { maskState, newFairSecret, verifyGame, type FairSecret } from '../fair';
import { GuestRoom, HostRoom, cleanCode, cleanName, type LobbyInfo, type PublicSeat } from '../net/room';
import { canShare, inviteLink, onBackButton, share } from '../platform';
import { Session, botSeat, type SeatInfo, type SessionOptions } from '../session';
import { sfx } from '../view/audio';
import { SEAT_COLORS, type BoardView } from '../view/scene';
import { h, store } from './dom';
import { Hud } from './hud';
import { beatenAt, noteGame, recordOf } from './records';

const TITLE = 'Ludo Nova';
/** Bots that fill the empty seats of an online room, in the order the seats are filled. */
const ROOM_BOTS: BotId[] = ['prof', 'rocky', 'dadi', 'mei', 'captain'];
const PLAYER_COUNTS = Array.from({ length: MAX_PLAYERS - 1 }, (_, i): [number, string] => [i + 2, String(i + 2)]);
const LEVEL_CHOICES = LEVEL_IDS.map((level): [Level, string] => [level, LEVELS[level].name]);
const MEDALS: Record<Level, string> = { easy: '🥉', pro: '🥈', legend: '🥇' };
const TRAITS: [keyof (typeof CAST)[BotId]['traits'], string][] = [
  ['attack', 'Attack'], ['defence', 'Defence'], ['speed', 'Speed'], ['guile', 'Guile'],
];
const teamLabel = (players: number): string =>
  players === 4 ? 'Teams 2 v 2 (opposite corners are partners)' : 'Teams 3 v 3 (every other seat is a partner)';

/** What the player last chose on the new-game screen. */
interface Table {
  mode: ModeId;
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
    if (Object.keys(MODES).includes(saved.mode as string)) table.mode = saved.mode!;
    if (Number.isInteger(saved.count) && saved.count! >= 2 && saved.count! <= MAX_PLAYERS) table.count = saved.count!;
    if (Number.isInteger(saved.people) && saved.people! >= 1 && saved.people! <= table.count) table.people = saved.people!;
    if (LEVEL_IDS.includes(saved.level as Level)) table.level = saved.level!;
    table.teams = saved.teams === true && canTeam(table.count);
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

export class App {
  private hud: Hud;
  private session: Session | null = null;
  private host: HostRoom | null = null;
  private guest: GuestRoom | null = null;
  private rematch: (() => void) | null = null;
  /** Host/local: the full secret. Guest: only the commitment until the host reveals. */
  private fair: Partial<FairSecret> = {};
  private verifyNode: HTMLElement | null = null;
  private finalState: GameState | null = null;
  private atHome = false;

  constructor(private view: BoardView, private ui: HTMLElement, hudRoot: HTMLElement) {
    this.hud = new Hud(hudRoot);
    onBackButton(() => {
      if (this.session) this.confirmLeave();
      else if (!this.atHome) this.home();
      else return false;
      return true;
    });
    const room = cleanCode(new URLSearchParams(location.search).get('room') ?? '');
    if (room.length === 5) this.joinScreen(room);
    else this.home();
  }

  private get name(): string {
    return store.get('name');
  }

  private show(...kids: (Node | string | false | null)[]): void {
    this.atHome = false;
    this.ui.replaceChildren(h('div', { class: 'screen' }, h('div', { class: 'card' }, ...kids)));
  }

  private button(label: string, onclick: () => void, cls = ''): HTMLButtonElement {
    return h('button', { class: `btn ${cls}`, onclick: () => {
      sfx.click();
      onclick();
    } }, label);
  }

  private segmented<T extends string | number>(options: [T, string][], current: T, pick: (value: T) => void): HTMLElement {
    return h('div', { class: 'seg' }, ...options.map(([value, label]) =>
      h('button', { class: value === current ? 'on' : '', onclick: () => pick(value) }, label)));
  }

  private nameInput(): HTMLInputElement {
    return h('input', {
      class: 'input', placeholder: 'Your name', maxlength: 14, value: this.name, autocomplete: 'off',
      oninput: (e: Event) => store.set('name', cleanName((e.target as HTMLInputElement).value)),
    });
  }

  private modePicker(mode: ModeId, players: number, pick: (m: ModeId) => void): HTMLElement {
    return h('div', { class: 'modes' }, ...(Object.keys(MODES) as ModeId[]).map((id) =>
      h('button', { class: `mode ${id === mode ? 'on' : ''}`, onclick: () => pick(id) },
        h('b', {}, MODES[id].name), h('span', {}, describeRules(rulesFor(id, players))))));
  }

  // -------------------------------------------------------------------- home

  private home(): void {
    this.leaveGame();
    const games = Number(store.get('games', '0'));
    const wins = Number(store.get('wins', '0'));
    this.show(
      h('h1', { class: 'logo' }, 'LUDO', h('span', {}, 'NOVA')),
      h('p', { class: 'tag' }, 'Fair dice. Honest bots. Real friends.'),
      this.nameInput(),
      this.button('Play with bots', () => this.setup({ people: 1 }), 'primary'),
      this.button('Pass & play on this phone', () => this.setup({ people: 2 })),
      this.button('Play with friends online', () => void this.hostLobby()),
      this.button('Join with a code', () => this.joinScreen()),
      this.button('Meet the bots', () => this.roster(), 'ghost'),
      h('p', { class: 'fine' }, games ? `${wins} wins in ${games} games · ` : '', 'Bots are always labelled. Every online roll can be verified.'),
    );
    this.atHome = true;
  }

  // ------------------------------------------------------------------- setup

  /** New game on this phone: any number of people, with bots in the remaining seats. */
  private setup(preset: Partial<Table> = {}): void {
    const table = { ...lastTable(), ...preset };
    table.count = Math.max(table.count, table.people);
    const lineup = shuffled(BOT_IDS);
    const names = Array.from({ length: MAX_PLAYERS }, (_, i) => (i === 0 && this.name) || `Player ${i + 1}`);

    /** Who sits where. People are spread evenly round the table, so two of them in a team game are partners. */
    const seating = (): SeatInfo[] => {
      const taken = new Set(Array.from({ length: table.people }, (_, i) => Math.floor((i * table.count) / table.people)));
      let person = 0;
      let bot = 0;
      return seatsFor(table.count).map((seat, i): SeatInfo => (taken.has(i)
        ? { seat, name: cleanName(names[person++]), kind: 'human', owner: 'local' }
        : botSeat(seat, lineup[bot++], table.level)));
    };

    const render = () => {
      const bots = table.count - table.people;
      const team = (seat: number) => (table.teams ? (seat % 2 === 0 ? 'Team A' : 'Team B') : '');
      let person = 0;
      let bot = 0;
      const rows = seating().map((info) => {
        if (info.kind === 'human') {
          const k = person++;
          return h('div', { class: 'seat-row', style: `--c:${SEAT_COLORS[info.seat]}` },
            h('span', { class: 'dot' }),
            h('input', { class: 'input', maxlength: 14, value: names[k], oninput: (e: Event) => {
              names[k] = (e.target as HTMLInputElement).value;
            } }),
            h('span', { class: 'blurb' }, team(info.seat) || 'On this phone'));
        }
        const k = bot++;
        const id = info.bot!;
        return h('div', { class: 'seat-row', style: `--c:${SEAT_COLORS[info.seat]}` },
          h('span', { class: 'dot' }),
          h('button', { class: 'bot-pick', title: `About ${CAST[id].name}`, onclick: () => this.profile(id, render) },
            h('span', { class: 'face' }, CAST[id].avatar),
            h('span', {}, h('b', {}, CAST[id].name), h('i', {}, [CAST[id].title, team(info.seat)].filter(Boolean).join(' · ')))),
          h('button', { class: 'chip', title: 'Play someone else', onclick: () => {
            // Bring in the next member of the cast who is not at the table.
            const [next] = lineup.splice(bots, 1);
            lineup.push(lineup[k]);
            lineup[k] = next;
            render();
          } }, 'Swap'));
      });

      this.show(
        h('h2', {}, 'New game'),
        h('label', {}, 'Players at the table'),
        this.segmented<number>(PLAYER_COUNTS, table.count, (n) => {
          table.count = n;
          table.people = Math.min(table.people, n);
          if (!canTeam(n)) table.teams = false;
          render();
        }),
        h('label', {}, 'People on this phone'),
        this.segmented<number>(Array.from({ length: table.count }, (_, i): [number, string] => [i + 1, String(i + 1)]), table.people, (n) => {
          table.people = n;
          render();
        }),
        bots > 0 && h('label', {}, bots === 1 ? 'Level of the bot' : `Level of the ${bots} bots`),
        bots > 0 && this.segmented<Level>(LEVEL_CHOICES, table.level, (level) => {
          table.level = level;
          render();
        }),
        bots > 0 && h('p', { class: 'fine' }, LEVELS[table.level].blurb),
        this.modePicker(table.mode, table.count, (m) => {
          table.mode = m;
          render();
        }),
        canTeam(table.count) && h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: table.teams, onchange: (e: Event) => {
            table.teams = (e.target as HTMLInputElement).checked;
            render();
          } }), ` ${teamLabel(table.count)}`),
        ...rows,
        h('div', { class: 'row' },
          this.button('Back', () => this.home(), 'ghost'),
          this.button('Start', () => {
            store.set('table', JSON.stringify(table));
            this.startLocal(table.mode, table.teams, seating());
          }, 'primary')),
      );
    };
    render();
  }

  // ------------------------------------------------------------ the cast

  /** Everyone in the cast, with the medals the player has won against them. */
  private roster(): void {
    this.show(
      h('h2', {}, 'Meet the bots'),
      h('p', { class: 'fine' }, `Eight regulars, each at three levels. Beat one to win its medal: ${LEVEL_IDS.map((l) => `${MEDALS[l]} ${LEVELS[l].name}`).join(', ')}.`),
      ...BOT_IDS.map((id) => h('button', { class: 'bot-pick wide', onclick: () => this.profile(id, () => this.roster()) },
        h('span', { class: 'face' }, CAST[id].avatar),
        h('span', {}, h('b', {}, CAST[id].name), h('i', {}, CAST[id].title)),
        h('span', { class: 'medals' }, beatenAt(id).map((l) => MEDALS[l]).join('')))),
      h('p', { class: 'fine' }, 'A bot sometimes lets its plan show: 🎯 hunting, 🛡️ digging in, 💨 making a run. Not every tell is honest.'),
      this.button('Back', () => this.home(), 'ghost'),
    );
  }

  /** One member of the cast: who they are, how they play and the player's record against them. */
  private profile(id: BotId, back: () => void): void {
    const p = CAST[id];
    this.show(
      h('div', { class: 'profile-head' },
        h('span', { class: 'face big' }, p.avatar),
        h('div', {}, h('h2', {}, p.fullName), h('p', { class: 'blurb' }, `${p.title} · ${p.age} · ${p.from}`))),
      h('p', { class: 'story' }, p.story),
      h('p', { class: 'quote' }, `“${p.quote}”`),
      h('label', {}, 'At the board'),
      h('p', { class: 'story' }, p.style),
      h('div', { class: 'traits' }, ...TRAITS.flatMap(([key, label]) => [
        h('span', {}, label),
        h('span', { class: 'bar', title: `${p.traits[key]} out of 5` }, ...Array.from({ length: 5 }, (_, i) => h('i', { class: i < p.traits[key] ? 'on' : '' }))),
      ])),
      h('label', {}, 'Your record'),
      h('div', { class: 'record' }, ...LEVEL_IDS.flatMap((level) => {
        const tally = recordOf(id, level);
        return [
          h('span', {}, `${tally.won ? MEDALS[level] : '·'} ${LEVELS[level].name}`),
          h('span', { class: 'blurb' }, tally.played ? `you won ${tally.won}, ${p.name} won ${tally.lost}, of ${tally.played}` : 'not played yet'),
        ];
      })),
      this.button('Back', back, 'ghost'),
    );
  }

  private startLocal(mode: ModeId, teams: boolean, seats: SeatInfo[]): void {
    this.rematch = () => this.startLocal(mode, teams, seats.map((s) => ({ ...s })));
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const state = createGame({ mode, seats: seats.map((s) => s.seat), teams, seed });
    const viewSeat = (seats.find((s) => s.kind === 'human') ?? seats[0]).seat;
    this.begin({ role: 'local', seats, state, viewSeat });
  }

  // -------------------------------------------------------------------- game

  private begin(o: Omit<SessionOptions, 'onOver'>): void {
    this.ui.replaceChildren();
    this.session?.dispose();
    this.verifyNode = this.finalState = null;
    this.hud.mount(o.seats, o.viewSeat, o.state, {
      onLeave: () => this.confirmLeave(),
      onEmote: o.role === 'local' ? undefined : (emoji) => this.session?.sendEmote(emoji),
      onBot: (id) => this.profile(id, () => this.ui.replaceChildren()),
      onSpeed: (fast) => (this.view.speed = fast ? 2 : 1),
    });
    this.session = new Session(this.view, this.hud, { ...o, onOver: (state) => this.over(state, o.role, o.viewSeat) });
    if (import.meta.env.DEV) (window as unknown as { __ludo: unknown }).__ludo = this;
  }

  private confirmLeave(): void {
    this.show(
      h('h2', {}, 'Leave this game?'),
      this.session && this.host ? h('p', { class: 'fine' }, 'You are the host. Leaving ends the game for everyone.') : null,
      h('div', { class: 'row' },
        this.button('Stay', () => this.ui.replaceChildren(), 'ghost'),
        this.button('Leave', () => this.home(), 'primary')),
    );
  }

  private leaveGame(): void {
    this.session?.dispose();
    this.session = null;
    this.host?.close();
    this.guest?.close();
    this.host = this.guest = null;
    this.rematch = null;
    this.hud.clear();
    this.view.speed = 1;
    this.view.showMenu();
  }

  private over(state: GameState, role: SessionOptions['role'], viewSeat: number): void {
    const session = this.session!;
    store.set('games', String(Number(store.get('games', '0')) + 1));
    const won = state.winners.includes(viewSeat);
    if (won) store.set('wins', String(Number(store.get('wins', '0')) + 1));

    // Bots on the other side from the player. The record counts only games with one person at the table.
    const rivals = session.seats.filter((s) => s.kind === 'bot' && s.bot && !sameTeam(state, s.seat, viewSeat));
    if (role === 'local' && session.seats.filter((s) => s.kind === 'human').length === 1) {
      noteGame(rivals.map((s) => ({ id: s.bot!, level: s.level ?? 'pro', won: state.winners.includes(s.seat) })), won);
    }
    const victor = rivals.find((s) => s.seat === state.winners[0]);
    const speaker = victor ?? (won ? rivals[Math.floor(Math.random() * rivals.length)] : undefined);
    const words = speaker && h('p', { class: 'quote' },
      `“${victor ? CAST[speaker.bot!].win : CAST[speaker.bot!].lose}”`, h('span', {}, ` — ${speaker.name}`));

    const stats = h('div', { class: 'dice-stats' },
      h('div', { class: 'ds-head' }, h('span', {}, 'Dice report'), h('span', {}, 'rolls'), h('span', {}, 'sixes'), h('span', {}, 'avg')),
      ...session.seats.map((info) => {
        const rolls = session.rolls[info.seat] ?? [];
        const avg = rolls.length ? rolls.reduce((a, b) => a + b, 0) / rolls.length : 0;
        return h('div', { class: 'ds-row', style: `--c:${SEAT_COLORS[info.seat]}` },
          h('span', {}, h('i', { class: 'dot' }), info.name),
          h('span', {}, String(rolls.length)),
          h('span', {}, String(rolls.filter((r) => r === 6).length)),
          h('span', {}, avg.toFixed(2)));
      }));
    const verify = h('p', { class: 'fine verify' });

    const actions = [this.button('Home', () => this.home(), 'ghost')];
    if (role !== 'guest' && this.rematch) actions.push(this.button('Rematch', () => this.rematch?.(), 'primary'));
    this.hud.result(state, words ? [words, stats, verify] : [stats, verify], actions);

    if (role === 'host' && this.fair.salt != null) {
      this.host?.broadcast({ t: 'reveal', seed: this.fair.seed!, salt: this.fair.salt });
      verify.textContent = 'Dice seed revealed — every player’s device is checking the rolls.';
    } else if (role === 'guest') {
      verify.textContent = 'Verifying dice…';
      this.verifyNode = verify;
      this.finalState = state;
      void this.tryVerify();
    }
  }

  /** Guest: once the game is over and the host has revealed the seed, replay it. */
  private async tryVerify(): Promise<void> {
    const { seed, salt, commit } = this.fair;
    const node = this.verifyNode;
    const final = this.finalState;
    const session = this.session;
    if (seed == null || salt == null || !commit || !node || !final || !session) return;
    const setup = { mode: final.mode, seats: final.players.map((p) => p.seat), teams: final.rules.teams };
    const ok = await verifyGame(setup, commit, seed, salt, session.log, final).catch(() => false);
    const rolls = session.log.filter((a) => a.type === 'roll').length;
    node.classList.add(ok ? 'ok' : 'bad');
    node.textContent = ok
      ? `✔ Dice verified: all ${rolls} rolls match the seed locked before the first roll.`
      : '✖ The dice could not be verified against the seed locked before the game.';
  }

  // ------------------------------------------------------------ online: host

  private async hostLobby(): Promise<void> {
    this.leaveGame();
    this.show(h('h2', {}, 'Creating room…'), h('div', { class: 'spinner' }));
    let host: HostRoom;
    try {
      host = this.host = await HostRoom.create();
    } catch (err) {
      return this.error((err as Error).message);
    }
    const lobby = { mode: 'classic' as ModeId, count: 4, teams: false };
    let level = lastTable().level;
    const guests: { id: string; name: string }[] = [];
    let playing = false;
    const myName = () => this.name || 'Host';
    const info = (): LobbyInfo => ({ ...lobby, names: [myName(), ...guests.map((g) => g.name)] });

    const start = async () => {
      playing = true;
      const nums = seatsFor(lobby.count);
      const seats: SeatInfo[] = [{ seat: nums[0], name: myName(), kind: 'human', owner: 'local' }];
      for (const g of guests.slice(0, lobby.count - 1)) seats.push({ seat: nums[seats.length], name: g.name, kind: 'human', owner: g.id });
      while (seats.length < lobby.count) seats.push(botSeat(nums[seats.length], ROOM_BOTS[seats.length - 1], level));
      const fair = this.fair = await newFairSecret();
      const state = createGame({ mode: lobby.mode, seats: nums, teams: lobby.teams, seed: fair.seed });
      const publicSeats: PublicSeat[] = seats.map(({ seat, name, kind, bot, level }) => ({ seat, name, kind, bot, level }));
      for (const s of seats) {
        if (s.kind === 'human' && s.owner !== 'local') {
          host.send(s.owner, { t: 'start', seats: publicSeats, state: maskState(state), you: s.seat, commit: fair.commit });
        }
      }
      this.rematch = () => void start();
      this.begin({ role: 'host', seats, state, viewSeat: nums[0], host });
    };

    const render = () => {
      host.broadcast({ t: 'lobby', lobby: info() });
      if (playing) return;
      const link = inviteLink(host.code);
      const text = `Join my ${TITLE} room — code ${host.code}`;
      const message = link ? `${text} ${link}` : text;
      const nums = seatsFor(lobby.count);
      const names = info().names;
      this.show(
        h('h2', {}, 'Your room'),
        h('div', { class: 'code' }, ...host.code.split('').map((c) => h('span', {}, c))),
        h('div', { class: 'row share' },
          canShare && this.button('Share…', () => void share(TITLE, text, link)),
          h('a', { class: 'btn', target: '_blank', rel: 'noopener', href: `https://wa.me/?text=${encodeURIComponent(message)}` }, 'WhatsApp'),
          link && h('a', { class: 'btn', target: '_blank', rel: 'noopener', href: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}` }, 'Telegram'),
          this.button(link ? 'Copy link' : 'Copy code', () => void navigator.clipboard?.writeText(link ?? host.code).then(() => this.flash('Copied')))),
        this.modePicker(lobby.mode, lobby.count, (m) => {
          lobby.mode = m;
          render();
        }),
        h('label', {}, 'Players'),
        this.segmented<number>(PLAYER_COUNTS, lobby.count, (n) => {
          if (n < guests.length + 1) return this.flash('Too many players are already in the room');
          lobby.count = n;
          if (!canTeam(n)) lobby.teams = false;
          render();
        }),
        canTeam(lobby.count) && h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: lobby.teams, onchange: (e: Event) => {
            lobby.teams = (e.target as HTMLInputElement).checked;
            render();
          } }), ` ${teamLabel(lobby.count)}`),
        ...nums.map((seat, i) => h('div', { class: 'seat-row', style: `--c:${SEAT_COLORS[seat]}` },
          h('span', { class: 'dot' }),
          h('span', { class: names[i] ? 'joined' : 'blurb' }, names[i] ?? `Open — ${CAST[ROOM_BOTS[i - 1]].name} (bot) fills in`),
          i === 0 && h('span', { class: 'blurb' }, 'Host'))),
        names.length < lobby.count && h('label', {}, 'Level of the bots in open seats'),
        names.length < lobby.count && this.segmented<Level>(LEVEL_CHOICES, level, (picked) => {
          level = picked;
          render();
        }),
        h('div', { class: 'row' },
          this.button('Back', () => this.home(), 'ghost'),
          this.button(guests.length ? 'Start game' : 'Start with bots', () => void start(), 'primary')),
        h('p', { class: 'fine' }, 'Players connect directly to each other. Keep this screen open while friends join.'),
      );
    };

    host.onJoin = (id, name) => {
      if (playing || guests.length >= lobby.count - 1) {
        host.send(id, { t: 'full' });
        host.kick(id);
        return;
      }
      guests.push({ id, name });
      this.flash(`${name} joined`);
      render();
    };
    host.onLeave = (id) => {
      const i = guests.findIndex((g) => g.id === id);
      if (i >= 0) guests.splice(i, 1);
      if (playing) this.session?.guestLeft(id);
      else render();
    };
    host.onMessage = (id, msg) => this.session?.fromGuest(id, msg);
    render();
  }

  // ----------------------------------------------------------- online: guest

  private joinScreen(prefill = ''): void {
    this.leaveGame();
    const code = h('input', {
      class: 'input code-input', placeholder: 'CODE', maxlength: 5, value: prefill, autocomplete: 'off', autocapitalize: 'characters',
      oninput: () => (code.value = cleanCode(code.value)),
    });
    this.show(
      h('h2', {}, 'Join a room'),
      this.nameInput(),
      code,
      h('div', { class: 'row' },
        this.button('Back', () => this.home(), 'ghost'),
        this.button('Join', () => {
          if (cleanCode(code.value).length !== 5) return this.flash('Enter the 5-character room code');
          void this.join(cleanCode(code.value));
        }, 'primary')),
    );
  }

  private async join(code: string): Promise<void> {
    this.show(h('h2', {}, `Joining ${code}…`), h('div', { class: 'spinner' }));
    let guest: GuestRoom;
    try {
      guest = this.guest = await GuestRoom.join(code, this.name || 'Guest');
    } catch (err) {
      return this.error((err as Error).message);
    }
    history.replaceState(null, '', location.pathname);

    guest.onClose = () => this.error('The host closed the room.');
    guest.onMessage = (msg) => {
      if (msg.t === 'lobby') {
        if (this.session && this.session.state.phase !== 'over') return;
        const nums = seatsFor(msg.lobby.count);
        this.show(
          h('h2', {}, `Room ${code}`),
          h('p', { class: 'tag' }, `${MODES[msg.lobby.mode].name}${msg.lobby.teams ? ' · Teams' : ''} · ${msg.lobby.count} players`),
          ...nums.map((seat, i) => h('div', { class: 'seat-row', style: `--c:${SEAT_COLORS[seat]}` },
            h('span', { class: 'dot' }),
            h('span', { class: msg.lobby.names[i] ? 'joined' : 'blurb' }, cleanName(msg.lobby.names[i] ?? 'Open seat')))),
          h('div', { class: 'spinner' }),
          h('p', { class: 'fine' }, 'Waiting for the host to start…'),
          this.button('Leave', () => this.home(), 'ghost'),
        );
      } else if (msg.t === 'full') {
        this.error('That room is full or the game has already started.');
      } else if (msg.t === 'start') {
        this.fair = { commit: String(msg.commit) };
        const seats: SeatInfo[] = msg.seats.map((s) => ({
          seat: s.seat, name: cleanName(s.name), kind: s.kind === 'bot' ? 'bot' : 'human',
          ...(s.kind === 'bot' ? { bot: asBot(s.bot), level: asLevel(s.level) } : {}),
          owner: s.seat === msg.you ? 'local' : s.kind === 'bot' ? 'bot' : 'remote',
        }));
        this.begin({ role: 'guest', seats, state: msg.state, viewSeat: msg.you, guest });
      } else if (msg.t === 'reveal') {
        this.fair = { ...this.fair, seed: msg.seed, salt: msg.salt };
        void this.tryVerify();
      } else {
        this.session?.fromHost(msg);
      }
    };
  }

  // ------------------------------------------------------------------- misc

  private error(message: string): void {
    this.leaveGame();
    this.show(h('h2', {}, 'Something went wrong'), h('p', { class: 'tag' }, message), this.button('Back to menu', () => this.home(), 'primary'));
  }

  private flash(text: string): void {
    const node = h('div', { class: 'flash' }, text);
    document.body.append(node);
    setTimeout(() => node.remove(), 1800);
  }
}
