// The app around its screens: where the screens are drawn, how one leads to
// another, and the game on show from its first roll to its result.
//
// Many players will be new to phones, read little, or read another language.
// So the menus follow the guidance for such users as well as the platform's:
//   - Every choice is a picture with a word or two beside it, never words alone,
//     and anything that can be a number is shown as a digit.
//   - Nothing has to be typed to play. Names are optional and room codes are digits.
//   - Each screen asks for little, already has a working answer chosen, and has
//     one large button at the bottom, within reach of a thumb, that goes on.
//   - Three top-level places (Play, Friends, Me) sit on a bottom navigation bar,
//     as Android's guidance has it. Play offers the two games and nothing else;
//     a game's own page offers the ways to play it.
//   - Screens below those have a back arrow at the top. Dialogs (leave game,
//     errors, results) are cards over what is behind them.
//
// The screens themselves are in screens/, each a function that draws into one
// of the containers here (see shell.ts for what they may ask). Everything
// about the connection to a table is in online/client.ts, which tells this
// class what to show (the `Host` part below). All words come from i18n.

import { ads } from '../ads/ads';
import { hasAgreed, noteAgreed } from '../agreed';
import type { Level } from '../ai/bots';
import { BOT_IDS, type BotId } from '../ai/cast';
import { sameTeam, seatsFor } from '../engine/game';
import { type AnyState, createPlay, inTeams, isSnakes, type PlayId } from '../engine/play';
import { verifyGame } from '../fair';
import { findGroup, type Group } from '../groups';
import { buzz } from '../haptics';
import { LANGUAGE_IDS, language, languageChosen, languageName, m, setLanguage } from '../i18n';
import { forget, type KeptGame, keep, kept, lastGame, noteLast, peopleAt, type Restored } from '../kept';
import { FORMATS, type FormatId } from '../matchmaking/protocol';
import { Link, SERVER } from '../net/link';
import { type GameOnShow, type Host, Online, type Problem, type Started, type Waiting } from '../online/client';
import { onAppLink, onBackButton } from '../platform';
import { identify, playerFace, playerId, playerKey, playerName } from '../player';
import { myRecord } from '../record';
import { botSeat, type SeatInfo, Session, type SessionOptions } from '../session';
import { noteFinish, noteStart } from '../stats';
import { type About, type ClientMsg, CODE_LENGTH, cleanCode, type Family, familyOf, type LobbyInfo } from '../table/protocol';
import { sfx } from '../view/audio';
import { type BoardView, SEAT_COLORS } from '../view/scene';
import { type Child, h } from './dom';
import { Hud } from './hud';
import { type IconId, icon } from './icons';
import { noteGame } from './records';
import { deleteScreen, moveInScreen, moveOutScreen } from './screens/data';
import { groupScreen } from './screens/groups';
import {
  accountScreen,
  faceScreen,
  findScreen,
  friendsScreen,
  gameScreen,
  homeScreen,
  medalsScreen,
  meScreen,
  settingsScreen,
  statisticsScreen,
  themesScreen,
  togetherScreen,
} from './screens/home';
import { roomScreen, seekingScreen } from './screens/online';
import { diceReport, fillScores, lastWord, verdict } from './screens/result';
import { profileScreen, setupScreen, shuffled } from './screens/setup';
import type { Shell, Tab } from './shell';
import { VoiceDesk } from './voice';
import { aboutTable, button, counts, flash, kindLabel, likeness, myName } from './widgets';

/** Games with strangers: computer players in the empty seats are easy ones, so that the people have the better of it. */
const MATCH_LEVEL: Level = 'easy';
/** A computer player that takes over from somebody who had to go plays as well as an ordinary person. */
const STAND_IN_LEVEL: Level = 'pro';
/** A screen on its way out is gone after this long at the latest. It takes about a quarter of a second (see styles.css). */
const GONE_MS = 600;
const TABS: [Tab, IconId][] = [
  ['play', 'die'],
  ['friends', 'friends'],
  ['me', 'me'],
];

export class App implements Shell, Host {
  private hud: Hud;
  /** Voice notes in the game on show. */
  private voice: VoiceDesk;
  private session: Session | null = null;
  /** The table on the game server this phone is at, if it is at one. */
  private net: Online;
  /** The clock on the screen that counts down a wait. */
  private ticker = 0;
  /** The game under way that this phone runs: what stays the same about it from its first roll to its last. */
  private local: Pick<KeptGame, 'mode' | 'teams' | 'seed' | 'lineup' | 'format'> | null = null;
  /** After a game on this phone: play it again with the same players. */
  private rematch: (() => void) | null = null;
  /** After a game with strangers: look for another one. */
  private again: (() => void) | null = null;
  private verifyNode: HTMLElement | null = null;
  private finalState: AnyState | null = null;
  /** On the result card of a game against people: the line that says how the record stands, once the server has counted the game. */
  private recordLine: { node: HTMLElement; family: Family; friend: string | null } | null = null;
  /** The saved group the game under way is played in, and where its scores show on the result card. */
  private group: Group | null = null;
  private scoreNode: HTMLElement | null = null;
  /** Where the back button leads from the screen on show; null on the first screen, where it closes the app. */
  private back: (() => void) | null = null;
  /** The screen on show and its name (see `put`), and whether the next one is a step back. */
  private shown: HTMLElement | null = null;
  private shownName = '';
  private goingBack = false;

  constructor(
    private view: BoardView,
    private ui: HTMLElement,
    hudRoot: HTMLElement,
  ) {
    this.hud = new Hud(hudRoot);
    this.voice = new VoiceDesk(this, this.hud);
    this.net = new Online(this, {
      open: (path, who, timeoutMs) => Link.open(path, who, timeoutMs),
      who: () => ({ key: playerKey(), name: myName(), face: playerFace() }),
      me: playerId,
    });
    view.onFit = (board) => this.hud.setBoard(board);
    window.addEventListener('resize', () => this.fitBoard());
    onBackButton(() => {
      if (this.session) this.confirmLeave();
      else if (this.back) this.goBack(this.back);
      else return false;
      return true;
    });
    onAppLink((url) => {
      // An invitation that is tapped in the middle of a game waits for the player to say whether they want to go.
      if (this.session && !this.session.over) return this.flash(m.game.linkWaits);
      if (languageChosen()) this.start(url);
    });
    // The first time, the player says which language they read. Whatever brought them here waits for that.
    if (languageChosen()) this.start();
    else this.chooseLanguage(() => this.start());
  }

  /** Where the app opens: an invitation link leads straight to its room, and a game that was on when the app closed is gone back to. */
  private start(address = location.href): void {
    const params = new URL(address).searchParams;
    const room = cleanCode(params.get('room') ?? '');
    const group = findGroup(params.get('g') ?? '');
    if (group) this.openGroup(group);
    else if (room.length === CODE_LENGTH) this.friends(room);
    else if (!(SERVER && this.net.resume())) this.home();
  }

  /**
   * The first screen of all, once: the languages, each under its own name in
   * its own letters, so that nobody has to read a language they do not know
   * to get to their own. The one the phone is set to comes first.
   */
  private chooseLanguage(then: () => void): void {
    this.back = null;
    const choices = [...LANGUAGE_IDS].sort((a, b) => Number(b === language()) - Number(a === language()));
    this.put(
      h(
        'div',
        { class: 'page' },
        h(
          'div',
          { class: 'page-body welcome' },
          h('h1', { class: 'logo' }, m.logo[0], ' ', h('span', {}, m.logo[1])),
          icon('globe', 'big'),
          ...choices.map((id, i) =>
            h(
              'button',
              {
                class: i === 0 ? 'btn big primary' : 'btn big',
                lang: id,
                onclick: () => {
                  sfx.click();
                  setLanguage(id);
                  then();
                },
              },
              languageName(id),
            ),
          ),
        ),
      ),
    );
  }

  get name(): string {
    return playerName();
  }

  // --------------------------------------------------------------- containers

  /**
   * Put a screen up in place of the one on show, or take the one on show away.
   *
   * Pages are solid: one is never seen through another, and the table never
   * shows between two of them. A step forward slides the new page in over the
   * old one, a step back slides the old one off the new one, and from one
   * place on the navigation bar to another only what is in the page comes in.
   * `name` says which screen it is: a screen put up again with something
   * changed on it changes where it stands, scrolled as it was.
   */
  private put(node?: HTMLElement, name = ''): void {
    clearInterval(this.ticker);
    this.ticker = 0;
    ads.clear();
    const { ui, shown } = this;
    const same = !!name && name === this.shownName;
    const back = this.goingBack;
    this.goingBack = false;
    this.shown = node ?? null;
    this.shownName = name;
    const isPage = (el?: HTMLElement | null): boolean => el?.classList.contains('page') ?? false;
    const isTab = (el?: HTMLElement | null): boolean => !!el?.querySelector('.nav');
    // A page covers the table completely: there is nothing of it to draw until the page goes.
    this.view.rest(isPage(node));

    // Whatever was still on its way out is gone now.
    for (const el of [...ui.children]) if (el !== shown) el.remove();
    const scrolled = same ? (shown?.querySelector('.page-body')?.scrollTop ?? 0) : 0;

    if (node && isPage(node) && isPage(shown) && !same && (back || !isTab(node))) {
      if (back) {
        ui.prepend(node);
        this.seeOff(shown!, shown!, 'slide-off');
      } else {
        ui.append(node);
        node.classList.add('slide-in');
        this.seeOff(shown!, node);
      }
    } else if (isPage(shown) && !isPage(node)) {
      // The table, with or without a dialog on it, comes out from under the page.
      if (node) ui.prepend(node);
      this.seeOff(shown!, shown!, 'fade-off');
    } else {
      if (isPage(node) && shown && !same) node!.classList.add('swap');
      else if (shown) node?.classList.add('still');
      ui.replaceChildren(...(node ? [node] : []));
    }
    if (scrolled) node!.querySelector('.page-body')!.scrollTop = scrolled;
  }

  /** Take a screen away once `mover` has finished moving. Until then it can be seen and not touched. */
  private seeOff(el: HTMLElement, mover: HTMLElement, how?: string): void {
    el.inert = true;
    el.classList.remove('slide-in', 'swap', 'still');
    el.classList.add('going');
    if (how) el.classList.add(how);
    mover.addEventListener('animationend', (e) => {
      if (e.target === mover) el.remove();
    });
    // Where nothing moves (the phone is set to less motion) nothing ends either.
    setTimeout(() => el.remove(), GONE_MS);
  }

  /** Go where the back button leads. The screen there comes from the other side. */
  private goBack(to: () => void): void {
    this.goingBack = true;
    to();
    this.goingBack = false;
  }

  page(tab: Tab, ...kids: Child[]): void {
    this.back = tab === 'play' ? null : () => this.home();
    const open: Record<Tab, () => void> = { play: () => this.home(), friends: () => this.friends(), me: () => this.me() };
    const nav = h(
      'nav',
      { class: 'nav' },
      ...TABS.map(([id, picture]) =>
        h(
          'button',
          {
            class: id === tab ? 'on' : '',
            'aria-current': id === tab && 'page',
            onclick: () => {
              sfx.click();
              open[id]();
            },
          },
          h('span', { class: 'icon' }, icon(picture)),
          m.nav[id],
        ),
      ),
    );
    this.put(h('div', { class: `page tab-${tab}` }, h('div', { class: 'page-body' }, ...kids), nav), `tab:${tab}`);
  }

  sheet(title: string, back: () => void, kids: Child[], action?: Child): void {
    this.back = back;
    this.put(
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
              'aria-label': m.back,
              onclick: () => {
                sfx.click();
                this.goBack(back);
              },
            },
            icon('back'),
          ),
          h('h2', {}, title),
        ),
        h('div', { class: 'page-body' }, h('div', { class: 'column' }, ...kids)),
        action && h('footer', { class: 'action' }, action),
      ),
      title,
    );
  }

  dialog(...kids: Child[]): void {
    this.back = () => this.home();
    this.put(h('div', { class: 'screen' }, h('div', { class: 'card' }, ...kids)));
  }

  dismiss(): void {
    this.put();
  }

  flash(text: string): void {
    flash(text);
  }

  // ------------------------------------------------------------ destinations

  home(): void {
    this.leaveGame();
    homeScreen(this);
  }

  friends(room = ''): void {
    this.leaveGame();
    friendsScreen(this, room);
  }

  me(): void {
    meScreen(this);
  }

  game(family: Family): void {
    this.leaveGame();
    gameScreen(this, family);
  }

  setup(kind: 'computer' | 'phone', family: Family): void {
    setupScreen(this, kind, family);
  }

  find(family: Family): void {
    findScreen(this, family);
  }

  statistics(): void {
    statisticsScreen(this);
  }

  medals(): void {
    medalsScreen(this);
  }

  themes(): void {
    themesScreen(this);
  }

  face(): void {
    faceScreen(this);
  }

  settings(): void {
    settingsScreen(this);
  }

  account(): void {
    accountScreen(this);
  }

  profile(id: BotId, back: () => void, dialog = false): void {
    profileScreen(this, id, back, dialog);
  }

  groupScores(group: Group, back: () => void): void {
    groupScreen(this, group, back);
  }

  moveOut(): void {
    void moveOutScreen(this);
  }

  moveIn(): void {
    moveInScreen(this);
  }

  deleteData(): void {
    deleteScreen(this);
  }

  // ----------------------------------------------------------------- actions

  /**
   * A new game on this phone. `format`: it is played instead of a game with
   * strangers that nobody came to. `sure`: the player has said that it may
   * take the place of a game that was waiting.
   */
  startLocal(mode: PlayId, teams: boolean, seats: SeatInfo[], format?: FormatId, sure = false): void {
    // One game is kept at a time. If one is waiting, the player says which it is to be.
    const waiting = sure ? null : kept();
    if (waiting) return this.whichGame(waiting, () => this.startLocal(mode, teams, seats, format, true));
    // The table as it is now. A seat that changes hands during the game changes in `seats`, not here.
    const lineup = seats.map((s) => ({ ...s }));
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const state = createPlay({ mode, seats: seats.map((s) => s.seat), teams, seed });
    const viewSeat = (seats.find((s) => s.kind === 'human') ?? seats[0]).seat;
    noteLast(format ? { way: 'online', format } : { way: peopleAt(lineup) > 1 ? 'phone' : 'computer', mode, teams, lineup });
    this.playLocal({ mode, teams, seed, lineup, format }, { seats, state, viewSeat });
  }

  continueGame(): void {
    const game = kept();
    if (!game) return this.home();
    this.leaveGame();
    const { mode, teams, seed, lineup, format, seats, state, viewSeat, rolls, log, memories } = game;
    this.playLocal({ mode, teams, seed, lineup, format }, { seats, state, viewSeat, rolls, log, memories });
  }

  playAgain(): void {
    const last = lastGame();
    if (!last) return this.home();
    if (last.way === 'online') return this.anyone(last.format);
    // Against the computer the one person is whoever holds the phone, under the name they have now.
    const alone = last.way === 'computer';
    this.startLocal(
      last.mode,
      last.teams,
      last.lineup.map((s) => (alone && s.kind === 'human' ? { ...s, name: myName() } : s)),
    );
  }

  /** Before the first game with people on other phones: what is expected of everybody there. */
  private agree(then: () => void): void {
    togetherScreen(this, () => {
      noteAgreed();
      then();
    });
  }

  anyone(format: FormatId): void {
    if (!hasAgreed()) return this.agree(() => this.anyone(format));
    noteLast({ way: 'online', format });
    void this.toTable().anyone(format);
  }

  makeRoom(): void {
    if (!hasAgreed()) return this.agree(() => this.makeRoom());
    void this.toTable().makeRoom();
  }

  joinRoom(code: string): void {
    if (!hasAgreed()) return this.agree(() => this.joinRoom(code));
    void this.toTable().joinRoom(code);
  }

  openGroup(group: Group): void {
    if (!hasAgreed()) return this.agree(() => this.openGroup(group));
    void this.toTable().openGroup(group.id);
  }

  tell(msg: ClientMsg): void {
    this.net.send(msg);
  }

  restart(word: string): void {
    this.leaveGame();
    // Who the player is may have changed with what was on the phone.
    void identify().finally(() => {
      this.home();
      this.flash(word);
    });
  }

  /** On the way to a table: the invitation in the address, if the player came by one, has done its work. */
  private toTable(): Online {
    history.replaceState(null, '', location.pathname);
    return this.net;
  }

  // -------------------------------------------------------------------- game

  private begin(o: Omit<SessionOptions, 'onOver'>): void {
    this.put();
    this.session?.dispose();
    this.local = null;
    this.verifyNode = this.finalState = this.scoreNode = null;
    // The one person on this phone is its owner. Of several, nobody knows who is who.
    const here = o.seats.filter((s) => s.kind === 'human' && s.owner === 'local');
    if (here.length === 1) here[0].face = playerFace();
    // Voice notes are for a game with somebody on another phone.
    const voiced = o.role === 'online' && VoiceDesk.fits(o.seats);
    this.voice.close();
    this.hud.mount(o.seats, o.viewSeat, o.state, {
      onLeave: () => this.confirmLeave(),
      onRoll: () => this.session?.roll(),
      onEmote: o.role === 'local' ? undefined : (emoji) => this.session?.sendEmote(emoji),
      onBot: (id) => this.profile(id, () => this.dismiss(), true),
      onPerson: voiced ? (seat) => this.person(seat) : undefined,
      onSpeed: (fast) => {
        this.view.speed = fast ? 2 : 1;
      },
      voice: voiced ? this.voice.handlers(inTeams(o.state)) : undefined,
    });
    this.session = new Session(this.view, this.hud, {
      ...o,
      ignores: (seat) => this.voice.ignores(seat),
      onOver: (state) => this.over(state, o.role, o.viewSeat),
    });
    if (voiced) {
      this.voice.open({
        seats: o.seats,
        strangers: this.net.strangers,
        teams: inTeams(o.state),
        send: (frame) => this.net.speak(frame),
        report: (seat) => this.net.send({ t: 'report', seat }),
      });
    }
    void ads.gameBegan();
    this.fitBoard();
    if (import.meta.env.DEV) (window as unknown as { __ludo: unknown }).__ludo = this;
  }

  /** Put a game that this phone runs on show: a new one, or one that is gone on with. */
  private playLocal(
    local: NonNullable<App['local']>,
    o: Pick<SessionOptions, 'seats' | 'state' | 'viewSeat' | 'rolls' | 'log' | 'memories'>,
  ): void {
    const { mode, teams, lineup, format } = local;
    this.begin({ role: 'local', ...o, people: peopleAt(lineup), onChange: () => this.keepGame() });
    this.local = local;
    this.rematch = () =>
      this.startLocal(
        mode,
        teams,
        lineup.map((s) => ({ ...s })),
        format,
      );
    this.again = format ? () => this.anyone(format) : null;
    this.keepGame();
  }

  /** Write the game on this phone down, so that it can be gone on with if the app closes; once it is over, strike it out. */
  private keepGame(): void {
    const session = this.session;
    const local = this.local;
    if (!session || !local) return;
    if (session.over) return forget();
    keep({ ...local, seats: session.seats, viewSeat: session.viewSeat, log: session.log, memories: session.memories() }, session.state);
  }

  /** A game is waiting to be gone on with, and a new one would take its place. */
  private whichGame(waiting: Restored, fresh: () => void): void {
    this.dialog(
      h('h2', {}, m.game.waitingTitle),
      h('p', { class: 'tag' }, kindLabel(waiting)),
      button(m.game.goOn, () => this.continueGame(), 'primary', 'go'),
      button(m.game.fresh, fresh),
      h('p', { class: 'fine' }, m.game.freshNote),
    );
  }

  /** Size the board to the space left free: by the panels in a game, by the Play screen's title and buttons outside one. */
  private fitBoard(): void {
    if (this.session) {
      const { top, bottom } = this.hud.insets();
      return this.view.setInsets(top, bottom);
    }
    // Outside a game the table shows only behind a dialog, and has the screen to itself.
    this.view.setInsets(8, 8);
  }

  private confirmLeave(): void {
    const session = this.session;
    const online = session && this.net.active && !session.over;
    // Among strangers the seat is given up. Among friends a computer player keeps it warm. A game on this phone waits.
    const waits = !!session && !!this.local && !session.over;
    const note = online ? (this.net.strangers ? m.game.leaveStrangers : m.game.leaveFriends) : waits ? m.game.leaveKept : null;
    // Several people on one phone: one of them can go without the game ending for the others.
    const several = !!session && !online && !session.over && session.here().length > 1;
    this.dialog(
      h('h2', {}, m.game.leaveTitle),
      note ? h('p', { class: 'fine' }, note) : null,
      several ? button(m.game.someoneGoes, () => this.whoGoes(), '', 'friends') : null,
      h(
        'div',
        { class: 'row' },
        button(m.game.stay, () => this.dismiss(), 'ghost'),
        button(m.game.leave, () => this.home(), 'primary', 'leave'),
      ),
    );
  }

  /** A game on one phone: which of the people is going. */
  private whoGoes(): void {
    const people = this.session?.here() ?? [];
    this.dialog(
      h('h2', {}, m.game.whoGoes),
      ...people.map((info) => button(info.name, () => this.howGoes(info))),
      button(m.back, () => this.dismiss(), 'ghost'),
    );
  }

  /** A game on one phone: the others play on without them, or a computer player takes their seat. */
  private howGoes(info: SeatInfo): void {
    const session = this.session;
    if (!session) return;
    const done = (went: boolean) => {
      this.dismiss();
      if (!went) this.flash(m.online.gameOver);
    };
    // A computer player nobody at the table is playing against yet.
    const seated = session.seats.map((s) => s.bot);
    const standIn = BOT_IDS.find((id) => !seated.includes(id)) ?? BOT_IDS[0];
    this.dialog(
      h('h2', {}, m.game.howGoes(info.name)),
      button(m.game.takeOut, () => done(session.takeOut(info.seat)), 'primary', 'leave'),
      h('p', { class: 'fine' }, m.game.takeOutNote),
      button(m.game.computerPlays, () => done(session.handOver(info.seat, standIn, STAND_IN_LEVEL)), '', 'computer'),
      button(m.back, () => this.dismiss(), 'ghost'),
    );
  }

  /**
   * The player tapped somebody's picture. It shows how many games they have
   * played and won; their own picture shows their own. Anybody can stop hearing
   * somebody else, and report a stranger's voice note. Whoever runs a room of friends may
   * also take a player who is away out of the game.
   */
  private person(seat: number): void {
    const session = this.session;
    const info = session?.seats.find((s) => s.seat === seat);
    if (!session || !info || session.over || !this.net.active) return;
    const mayRemove = !this.net.strangers && session.host === session.viewSeat && info.link === 'cover';
    const me = seat === session.viewSeat;
    const mine = myRecord();
    const own: About = { ludo: [mine.ludo.played, mine.ludo.won], snakes: [mine.snakes.played, mine.snakes.won] };
    // A friend: how the two of them stand, in the game that is on.
    const friend = info.pid ? mine.friends.find((x) => x.pid === info.pid) : undefined;
    const versus = friend?.[familyOf(session.mode)];
    this.dialog(
      h(
        'div',
        { class: 'person-head', style: `--c:${SEAT_COLORS[seat]}` },
        h('div', { class: 'avatar' }, likeness(info.name, info.face)),
        h('h2', {}, mayRemove ? m.game.removeTitle(info.name) : info.name),
      ),
      aboutTable(me ? own : this.net.about(seat)),
      versus && versus[0] > 0 ? h('p', { class: 'versus' }, m.game.versus(info.name, versus[1], versus[2])) : null,
      ...(mayRemove
        ? [
            h('p', { class: 'fine' }, m.game.removeText),
            button(
              m.game.remove,
              () => {
                this.dismiss();
                this.net.send({ t: 'remove', seat });
              },
              'primary',
            ),
          ]
        : []),
      ...this.voice.actions(seat, () => this.dismiss()),
      button(mayRemove ? m.game.stay : m.close, () => this.dismiss(), 'ghost'),
    );
  }

  /** Put the game on show away. The table, if there is one, stays connected. */
  private dropSession(): void {
    this.session?.dispose();
    this.session = null;
    this.voice.close();
    this.local = null;
    this.rematch = this.again = null;
    this.group = null;
    this.recordLine = null;
    this.verifyNode = this.finalState = this.scoreNode = null;
    this.hud.clear();
    this.view.speed = 1;
    this.view.showMenu();
  }

  /** Leave whatever is going on: the game, and the table it is played at. */
  private leaveGame(): void {
    this.dropSession();
    this.net.leave();
    clearInterval(this.ticker);
    this.ticker = 0;
  }

  private over(state: AnyState, role: SessionOptions['role'], viewSeat: number): void {
    const session = this.session!;
    const won = state.winners.includes(viewSeat);
    if (won) buzz('win');
    this.net.finished();
    void ads.gameOver();
    this.voice.close();

    // Each way of playing has its own record. A game on one phone with several people on it has none.
    const rivals = session.seats.filter((s) => s.kind === 'bot' && s.bot && (isSnakes(state) || !sameTeam(state, s.seat, viewSeat)));
    // Medals and the record against the computer are for Ludo, where a win is earned. Snakes & Ladders is all luck.
    if (!isSnakes(state) && role === 'local' && session.people === 1) {
      noteGame(
        rivals.map((s) => ({ id: s.bot!, level: s.level ?? 'pro', won: state.winners.includes(s.seat) })),
        won,
      );
      noteStart('computer');
      noteFinish('computer', won);
    }
    // A game against people on other phones is counted by the server, which says so in a moment (see `counted`).
    const others = session.seats.filter((s) => s.kind === 'human' && s.owner === 'remote');
    let record: HTMLElement | null = null;
    if (role === 'online' && others.length) {
      record = h('p', { class: 'fine record' });
      // With one friend, what matters is the two of them. With more, or with strangers, the player's own count.
      const friend = others.length === 1 ? (others[0].pid ?? null) : null;
      this.recordLine = { node: record, family: isSnakes(state) ? 'snakes' : 'ludo', friend };
      // The server is often quicker with its count than the phone is with showing the last move.
      if (!myRecord().stale) this.counted();
    }
    let scores: HTMLElement | null = null;
    if (this.group) {
      scores = this.scoreNode = h('div', { class: 'dice-stats' });
      fillScores(scores, this.group);
    }
    const verify = h('p', { class: 'fine verify' });

    // Between games is where the advertising is. Not on the way back to the room, where friends are waiting.
    const actions = [button(m.game.done, () => void ads.between(() => this.home()), 'ghost')];
    if (this.again) actions.push(button(m.game.again, () => void ads.between(() => this.again?.()), 'primary', 'again'));
    else if (role === 'online') actions.push(button(m.game.ourRoom, () => this.net.backToRoom(), 'primary', 'room'));
    else if (this.rematch) actions.push(button(m.game.rematch, () => void ads.between(() => this.rematch?.()), 'primary', 'again'));
    this.hud.result(
      state,
      [lastWord(rivals, state.winners[0], won), record, scores, diceReport(session.seats, session.rolls), verify].filter(
        (node): node is HTMLElement => !!node,
      ),
      actions,
    );

    if (role === 'online') {
      verify.textContent = m.game.verifying;
      this.verifyNode = verify;
      this.finalState = state;
      void this.tryVerify();
    }
  }

  /** Once an online game is over and the server has shown the seed, replay the game from it. */
  private async tryVerify(): Promise<void> {
    const { fair, base } = this.net.dice;
    const { seed, salt, commit } = fair;
    const node = this.verifyNode;
    const final = this.finalState;
    const session = this.session;
    if (seed == null || salt == null || !commit || !node || !final || !session) return;
    const setup = { mode: final.mode, seats: final.players.map((p) => p.seat), teams: inTeams(final) };
    const ok = await verifyGame(setup, commit, seed, salt, session.log, final, base).catch(() => false);
    node.classList.add(ok ? 'ok' : 'bad');
    node.replaceChildren(icon(ok ? 'check' : 'cross'), verdict(ok, !!base, session.log.filter((action) => action.type === 'roll').length));
  }

  // ------------------------------------------------- what the table tells us
  //
  // The `Host` of online/client.ts: it knows what is going on at the table,
  // and this is where it is shown.

  clear(): void {
    this.dropSession();
  }

  waiting(what: Waiting, code = ''): void {
    const text: Record<Waiting, string> = {
      joining: m.online.joining(code),
      making: m.online.making,
      opening: m.online.opening,
      again: m.online.again,
      back: m.online.goingBack,
    };
    this.dialog(h('h2', {}, text[what]), h('div', { class: 'spinner' }));
  }

  seeking(format: FormatId, lobby: LobbyInfo | null): void {
    this.ticker = seekingScreen(this, format, lobby);
  }

  room(lobby: LobbyInfo): void {
    roomScreen(this, lobby);
  }

  started(start: Started): GameOnShow {
    // What this phone saw of the game before it lost the connection still counts for the dice report.
    const rolls = start.resumed ? this.session?.rolls : undefined;
    this.group = start.group;
    if (start.board) {
      const format = start.board;
      this.again = () => this.anyone(format);
    }
    const { seats, state, you: viewSeat, link, host } = start;
    this.begin({ role: 'online', seats, state, viewSeat, link, rolls, host });
    this.hud.banner(null);
    return this.session!;
  }

  stalled(): void {
    this.hud.banner(m.online.again);
  }

  ended(): void {
    this.flash(m.online.gameOver);
  }

  scores(group: Group): void {
    if (this.group?.id !== group.id) return;
    this.group = group;
    if (this.scoreNode) fillScores(this.scoreNode, group);
  }

  revealed(): void {
    void this.tryVerify();
  }

  heard(seat: number, codec: number, sound: Uint8Array): void {
    this.voice.heard(seat, codec, sound);
  }

  voiceOff(until: number): void {
    this.voice.switchedOff(until);
  }

  counted(): void {
    const line = this.recordLine;
    if (!line) return;
    const record = myRecord();
    const friend = line.friend ? record.friends.find((x) => x.pid === line.friend) : undefined;
    if (friend) {
      const [, mine, theirs] = friend[line.family];
      line.node.textContent = m.game.versus(friend.name, mine, theirs);
    } else {
      const { played, won } = record[line.family];
      line.node.replaceChildren(counts(played, won));
    }
  }

  /** Nobody else came. A game against computer players needs no server, and counts as one. */
  alone(format: FormatId): void {
    const { mode, seats } = FORMATS[format];
    const lineup = shuffled(BOT_IDS);
    this.leaveGame();
    this.startLocal(
      mode,
      false,
      seatsFor(seats).map(
        (seat, i): SeatInfo =>
          i === 0 ? { seat, name: myName(), kind: 'human', owner: 'local' } : botSeat(seat, lineup[i - 1], MATCH_LEVEL),
      ),
      format,
    );
  }

  failed(problem: Problem): void {
    this.leaveGame();
    this.dialog(
      h('h2', {}, m.online.problem),
      h('p', { class: 'tag' }, m.online.problems[problem]),
      button(m.online.toMenu, () => this.home(), 'primary'),
    );
  }

  cut(reason: 'lost' | 'late'): void {
    const again = this.again;
    const group = this.group;
    this.leaveGame();
    this.dialog(
      h('h2', {}, reason === 'late' ? m.online.wentOn : m.online.lost),
      h('p', { class: 'tag' }, reason === 'late' ? m.online.wentOnText : m.online.lostText),
      h(
        'div',
        { class: 'row' },
        button(m.online.menu, () => this.home(), 'ghost'),
        again
          ? button(m.game.again, again, 'primary', 'again')
          : group
            ? button(m.game.ourRoom, () => this.openGroup(group), 'primary', 'room')
            : null,
      ),
    );
  }

  menu(over: boolean): void {
    this.home();
    if (over) this.flash(m.online.gameOver);
  }
}
