// Playing online: the waiting room of a game with anyone, and a room of
// friends before the game.

import { LEVEL_IDS, type Level } from '../../ai/bots';
import { canTeam, seatsFor } from '../../engine/game';
import { isPlay } from '../../engine/play';
import { isTrack } from '../../engine/snakes';
import { findGroup } from '../../groups';
import { m } from '../../i18n';
import { FORMATS, type FormatId } from '../../matchmaking/protocol';
import { groupLink, inviteLink } from '../../platform';
import { cleanCode, cleanFace, cleanName, familyOf, type LobbyInfo, ROOM_BOTS, type Settings } from '../../table/protocol';
import { SEAT_COLORS } from '../../view/scene';
import { logo } from '../art/logo';
import { type Child, h } from '../dom';
import { icon } from '../icons';
import type { Shell } from '../shell';
import {
  button,
  check,
  hops,
  levelChoices,
  likeness,
  modePicker,
  myName,
  PLAYER_COUNTS,
  playName,
  segmented,
  shareRow,
  teamLabel,
} from '../widgets';
import { groupName } from './groups';

const asLevel = (level: unknown): Level => (LEVEL_IDS.includes(level as Level) ? (level as Level) : 'pro');

/**
 * The waiting room of a game with anyone: who has come so far, and how long
 * until it starts regardless. Returns the clock that counts the wait down, for
 * the app to stop when the screen goes; 0 if there is none.
 */
export function seekingScreen(app: Shell, format: FormatId, lobby: LobbyInfo | null): number {
  const { seats } = FORMATS[format];
  const names = lobby ? lobby.names.map(cleanName) : [myName()];
  const clock = h('b', { class: 'countdown' });
  const face = (mark: Child, label: string, cls = '') => h('div', { class: `pick ${cls}` }, h('span', { class: 'face' }, mark), label);
  app.sheet(m.online.seekTitle, () => app.game(familyOf(FORMATS[format].mode)), [
    logo('waiting'),
    h(
      'div',
      { class: 'group seeking' },
      h(
        'div',
        { class: 'faces' },
        ...names.map((name, i) => face(likeness(name, cleanFace(lobby?.faces?.[i])), name, 'here')),
        ...Array.from({ length: Math.max(0, seats - names.length) }, () => face('?', '…', 'wanted')),
      ),
      h('p', { class: 'tag' }, m.online.looking),
      clock,
    ),
    h('p', { class: 'fine' }, m.online.emptySeats),
  ]);
  if (lobby?.waitMs == null) return 0;
  const ends = Date.now() + lobby.waitMs;
  const tick = () => {
    clock.textContent = String(Math.max(0, Math.ceil((ends - Date.now()) / 1000)));
  };
  tick();
  return window.setInterval(tick, 250);
}

/**
 * A room of friends, before the game: a room with a number to pass round, or
 * the room of a saved group, which its members find by tapping the group on
 * their own phones. Whoever made the room, or has been in it longest,
 * chooses the game and starts it; the others see what is chosen and wait.
 */
export function roomScreen(app: Shell, lobby: LobbyInfo): void {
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
  const set = (change: Partial<Settings>) => app.tell({ t: 'set', settings: { ...settings, ...change } });
  const snakes = isTrack(settings.mode);

  const invite = ours
    ? h(
        'div',
        { class: 'group' },
        h('h3', {}, icon('friends'), group ? groupName(group) : m.room.ourRoom),
        h('p', { class: 'fine left' }, waiting.length ? m.room.friendsCome : m.room.everyoneHere),
        waiting.length > 0 && group && shareRow(m.room.callFriends(m.title), groupLink(group.id)),
      )
    : h(
        'div',
        { class: 'group' },
        h('div', { class: 'code' }, ...code.split('').map((digit) => h('span', {}, digit))),
        shareRow(m.room.invite(m.title, code), inviteLink(code), code),
      );

  const people = h(
    'div',
    { class: 'group' },
    h('label', {}, m.room.inRoom),
    ...names.map((name, i) =>
      h(
        'div',
        { class: 'seat-row', style: `--c:${SEAT_COLORS[colors[i] ?? 0]}` },
        h('span', { class: 'avatar' }, likeness(name, cleanFace(lobby.faces?.[i]))),
        h('span', { class: 'joined' }, i === lobby.you ? m.you(name) : name),
        i === 0 && h('span', { class: 'blurb host', title: m.room.starts }, icon('crown')),
      ),
    ),
    ...waiting.map((name) =>
      h('div', { class: 'seat-row waiting' }, h('span', { class: 'dot' }), h('span', { class: 'blurb' }, icon('wait'), name)),
    ),
    ...Array.from({ length: bots }, (_, k) => {
      const bot = ROOM_BOTS[(names.length + k - 1) % ROOM_BOTS.length];
      return h(
        'div',
        { class: 'seat-row', style: `--c:${SEAT_COLORS[colors[names.length + k] ?? 0]}` },
        h('span', { class: 'dot' }),
        h('span', { class: 'blurb' }, m.room.empty(m.cast[bot].name)),
      );
    }),
    owner && bots > 0 && !snakes && h('label', {}, m.room.botLevel),
    owner && bots > 0 && !snakes && segmented<Level>(levelChoices(), asLevel(settings.level), (level) => set({ level })),
  );

  const choices = owner
    ? h(
        'div',
        { class: 'group' },
        h('label', {}, m.room.players),
        segmented<number>(PLAYER_COUNTS, settings.count, (n) => {
          if (n < least) return app.flash(ours ? m.room.groupIsBigger : m.room.tooManyHere);
          set({ count: n, teams: settings.teams && canTeam(n) });
        }),
        h('label', {}, m.room.game),
        modePicker(settings.mode, settings.count, (mode) => set({ mode, teams: settings.teams && !isTrack(mode) })),
        !snakes && canTeam(settings.count) && check(teamLabel(settings.count), settings.teams, (teams) => set({ teams })),
      )
    : h(
        'p',
        { class: 'tag' },
        m.room.chosen(isPlay(settings.mode) ? playName(settings.mode) : '', settings.teams && canTeam(count), count),
      );

  const start = () => {
    if (ours && names.length < 2) return app.flash(m.room.waitForFriend);
    app.tell({ t: 'start' });
  };
  app.sheet(
    ours ? m.room.ours : owner ? m.room.mine : m.room.numbered(code),
    () => app.friends(),
    [invite, people, choices, !owner && hops(), !owner && h('p', { class: 'fine' }, m.room.waitingFor(names[0] ?? m.room.yourFriend))],
    owner ? button(m.play, start, 'primary big') : undefined,
  );
}
