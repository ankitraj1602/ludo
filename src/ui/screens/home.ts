// The three places on the navigation bar (Play, Friends and Me), the page of
// each game, and the pages below Me.

import { LEVEL_IDS } from '../../ai/bots';
import { BOT_IDS } from '../../ai/cast';
import { groups } from '../../groups';
import { buzz, setVibrates, vibrates } from '../../haptics';
import { LANGUAGE_IDS, type Language, language, languageName, m, setLanguage } from '../../i18n';
import { kept, lastGame } from '../../kept';
import { FORMATS, type FormatId } from '../../matchmaking/protocol';
import { fetchRecord, PRIVACY_URL, RULES_URL } from '../../net/data';
import { SERVER } from '../../net/link';
import { chooseFace, playerFace, playerKey } from '../../player';
import { myRecord, setRecord, share, wanted } from '../../record';
import { tallyOf } from '../../stats';
import {
  type Cell,
  CODE_LENGTH,
  cleanCode,
  FACE_IDS,
  type Family,
  type FriendRecord,
  familyOf,
  TABLE_KEYS,
  type Versus,
} from '../../table/protocol';
import { setTheme, THEME_IDS, theme } from '../../theme';
import { sfx } from '../../view/audio';
import { type Hearing, setVoice, unmute, voiceSettings } from '../../voice/settings';
import { portrait } from '../art/faces';
import { personPicture } from '../art/people';
import { picture } from '../art/pictures';
import { type Child, h, store } from '../dom';
import { type IconId, icon } from '../icons';
import { beatenAt } from '../records';
import type { Shell } from '../shell';
import { button, counts, kindLabel, likeness, medal, myName, nameInput, segmented } from '../widgets';
import { groupCard } from './groups';

/** Something to tap that makes the sound of a tap. */
const tap = (open: () => void) => () => {
  sfx.click();
  open();
};

/** A row to tap: a picture, a word, a line under it or a value beside it, and an arrow. */
function row(picture: IconId, title: string, open: () => void, o: { note?: string; value?: string; cls?: string } = {}): HTMLElement {
  return h(
    'button',
    { class: `way ${o.cls ?? ''}`, onclick: tap(open) },
    h('span', { class: 'pic' }, icon(picture)),
    h('span', { class: 'words' }, h('b', {}, title), o.note && h('i', {}, o.note)),
    o.value && h('span', { class: 'value' }, o.value),
    icon('chevron', 'go'),
  );
}

/**
 * Play: the two games, each a picture with its name. Above them, one
 * shortcut at most: back into the game on this phone that was not finished,
 * or, if there is none, straight into the kind of game played last.
 */
export function homeScreen(app: Shell): void {
  const waiting = kept();
  const last = waiting ? null : lastGame();
  const shortcut = waiting
    ? row('go', m.home.goOn, () => app.continueGame(), { note: kindLabel(waiting), cls: 'primary slim' })
    : last && row('again', m.home.again, () => app.playAgain(), { note: kindLabel(last), cls: 'slim' });
  const game = (family: Family) =>
    h(
      'button',
      { class: 'game-card', onclick: tap(() => app.game(family)) },
      picture(family),
      h('b', {}, m.games[family]),
      h('span', { class: 'enter' }, icon('arrow')),
    );

  app.page(
    'play',
    h('h1', { class: 'logo' }, m.logo[0], ' ', h('span', {}, m.logo[1])),
    shortcut,
    h('div', { class: 'games' }, game('ludo'), game('snakes')),
  );
}

/** One of the two games: its picture, and the four ways to play it. */
export function gameScreen(app: Shell, family: Family): void {
  // With anyone, a game that comes in one size only needs no question asked.
  const sizes = formatsOf(family);
  app.sheet(m.games[family], () => app.home(), [
    h('div', { class: 'game-art' }, picture(family)),
    row('computer', m.home.computer, () => app.setup('computer', family), { note: m.home.computerNote }),
    row('phone', m.home.phone, () => app.setup('phone', family), { note: m.home.phoneNote }),
    SERVER && row('online', m.home.online, () => (sizes.length > 1 ? app.find(family) : app.anyone(sizes[0])), { note: m.home.onlineNote }),
    SERVER && row('friends', m.home.friends, () => app.friends(), { note: m.home.friendsNote }),
  ]);
}

/** The games with anyone that there are of one of the two games, smallest table first. */
const formatsOf = (family: Family): FormatId[] =>
  (Object.keys(FORMATS) as FormatId[]).filter((id) => familyOf(FORMATS[id].mode) === family);

/** A game with anyone: how many are to play it. The answer given last is the one offered. */
export function findScreen(app: Shell, family: Family): void {
  const formats = formatsOf(family);
  let format = formats.find((id) => id === store.get('format')) ?? formats[0];
  const render = () =>
    app.sheet(
      m.home.online,
      () => app.game(family),
      [
        h('label', {}, m.find.players),
        segmented<FormatId>(
          formats.map((id) => [id, String(FORMATS[id].seats)]),
          format,
          (next) => {
            format = next;
            render();
          },
        ),
        h('p', { class: 'fine left' }, m.online.emptySeats),
      ],
      button(
        m.find.go,
        () => {
          store.set('format', format);
          app.anyone(format);
        },
        'primary big',
      ),
    );
  render();
}

/**
 * Friends: join a room with the number a friend sent, make a room to invite
 * them to, or open the room of the people played with before. Someone who
 * arrives by an invitation is shown the number they were sent, ready to join.
 */
export function friendsScreen(app: Shell, prefill = ''): void {
  if (!SERVER)
    return app.page('friends', h('div', { class: 'column' }, h('h2', {}, m.friends.title), h('p', { class: 'tag' }, m.online.off)));
  const code = h('input', {
    class: 'input code-input',
    placeholder: '0'.repeat(CODE_LENGTH),
    maxlength: CODE_LENGTH,
    value: prefill,
    inputmode: 'numeric',
    autocomplete: 'off',
    'aria-label': m.online.roomNumber,
    oninput: () => {
      code.value = cleanCode(code.value);
    },
  });
  const join = () => {
    const number = cleanCode(code.value);
    if (number.length !== CODE_LENGTH) return app.flash(m.online.digits(CODE_LENGTH));
    app.joinRoom(number);
  };
  const saved = groups();
  app.page(
    'friends',
    h(
      'div',
      { class: 'column' },
      h('h2', {}, m.friends.title),
      h(
        'div',
        { class: 'group' },
        h('h3', {}, icon('number'), m.friends.join),
        h('p', { class: 'fine left' }, m.online.joinText),
        code,
        button(m.online.join, join, 'primary'),
      ),
      row('room', m.friends.make, () => app.makeRoom(), { note: m.friends.makeNote }),
      h('label', {}, m.friends.groups),
      saved.length
        ? h('div', { class: 'list' }, ...saved.map((group) => groupCard(app, group, () => app.friends())))
        : h('p', { class: 'fine left' }, m.me.noGroups),
    ),
  );
}

/** What is expected of everybody who plays with people on other phones. Said yes to once, and again every few months. */
export function togetherScreen(app: Shell, agree: () => void): void {
  const say = (picture: IconId, text: string) =>
    h('div', { class: 'say' }, h('span', { class: 'pic' }, icon(picture)), h('span', {}, text));
  const link = (href: string | null, text: string) => href && h('a', { class: 'link', href, target: '_blank', rel: 'noopener' }, text);
  app.sheet(
    m.together.title,
    () => app.home(),
    [
      say('check', m.together.age),
      say('smile', m.together.kind),
      say('mute', m.together.private),
      say('flag', m.together.tap),
      h('p', { class: 'fine links' }, link(RULES_URL, m.together.rules), link(PRIVACY_URL, m.together.privacy)),
    ],
    button(m.together.agree, agree, 'primary big', 'check'),
  );
}

/** Me: who the player is, how they have done, and the way to everything that is theirs to set. */
export function meScreen(app: Shell): void {
  const medals = BOT_IDS.reduce((sum, id) => sum + beatenAt(id).length, 0);
  const computer = tallyOf('computer');
  const { ludo, snakes } = myRecord();
  const stat = (value: string | number, label: string) => h('div', { class: 'stat' }, h('b', {}, String(value)), h('span', {}, label));
  app.page(
    'me',
    h(
      'div',
      { class: 'column' },
      h('h2', {}, m.me.title),
      h(
        'div',
        { class: 'myself' },
        h(
          'button',
          { class: 'avatar', 'aria-label': m.me.picture, onclick: tap(() => app.face()) },
          likeness(myName(), playerFace()),
          h('span', { class: 'edit' }, icon('pencil')),
        ),
        h('div', { class: 'field' }, h('label', {}, m.myName), nameInput()),
      ),
      h(
        'div',
        { class: 'stats' },
        stat(computer.games + ludo.played + snakes.played, m.me.played),
        stat(computer.wins + ludo.won + snakes.won, m.me.won),
        stat(Math.max(computer.streak, ludo.streak), m.me.streak),
      ),
      row('statistics', m.me.statistics, () => app.statistics()),
      row('medal', m.medals.title, () => app.medals(), { value: `${medals}/${BOT_IDS.length * LEVEL_IDS.length}` }),
      row('themes', m.themes.title, () => app.themes(), { value: m.themes.names[theme()] }),
      row('settings', m.me.settings, () => app.settings()),
      row('data', m.data.title, () => app.account()),
    ),
  );
}

/** The player's picture: a set of people to choose from. A tap chooses, and it shows at once. */
export function faceScreen(app: Shell): void {
  const chosen = playerFace();
  app.sheet(m.me.picture, () => app.me(), [
    h(
      'div',
      { class: 'people' },
      ...FACE_IDS.map((id, i) =>
        h(
          'button',
          {
            class: id === chosen ? 'on' : '',
            'aria-label': m.me.pictureNumber(i + 1),
            'aria-pressed': String(id === chosen),
            onclick: tap(() => {
              chooseFace(id);
              app.face();
            }),
          },
          personPicture(id),
        ),
      ),
    ),
  ]);
}

/** Statistics: each way of playing has a record of its own. */
export function statisticsScreen(app: Shell): void {
  const medals = BOT_IDS.reduce((sum, id) => sum + beatenAt(id).length, 0);
  const computer = tallyOf('computer');
  const { ludo, snakes, friends } = myRecord();
  const stat = (picture: IconId, value: string | number, label: string) =>
    h('div', { class: 'stat' }, h('span', { class: 'pic' }, icon(picture)), h('b', {}, String(value)), h('span', {}, label));
  /** One line of a breakdown: what it is of, and how many were played and won. */
  const line = (label: string, [played, won]: Cell) =>
    played > 0 && h('div', { class: 'tally-row' }, h('span', {}, label), h('b', {}, counts(played, won)));
  /** A friend in one of the two games: the game's picture, their name, the games together and who won how many. */
  const friendRow = (picture: IconId, friend: FriendRecord, [together, mine, theirs]: Versus) =>
    together > 0 &&
    h(
      'div',
      { class: 'tally-row' },
      h('span', {}, icon(picture), friend.name),
      h('b', {}, `${m.me.together(together)}   ${m.me.score(mine, theirs)}`),
    );
  // The server keeps this record. If the copy here may be behind, it is asked for, and the page drawn again with it.
  if (SERVER && wanted()) {
    void fetchRecord(playerKey()).then((fetched) => {
      if (typeof fetched === 'string') return;
      setRecord(fetched);
      if (document.querySelector('.page:not(.going) .statistics')) app.statistics();
    });
  }
  app.sheet(m.me.statistics, () => app.me(), [
    h('label', { class: 'statistics' }, m.me.computer),
    h(
      'div',
      { class: 'stats' },
      stat('die', computer.games, m.me.games),
      stat('trophy', computer.wins, m.me.wins),
      stat('flame', computer.best, m.me.streak),
      stat('medal', `${medals}/${BOT_IDS.length * LEVEL_IDS.length}`, m.me.medals),
    ),
    h('label', {}, m.me.people),
    h(
      'div',
      { class: 'stats' },
      stat('die', ludo.played, m.me.games),
      stat('trophy', ludo.won, m.me.wins),
      stat('chart', m.me.percent(share([ludo.played, ludo.won])), m.me.share),
      stat('flame', ludo.streak, m.me.streak),
    ),
    ludo.played > 0 &&
      h(
        'div',
        { class: 'tally' },
        h('div', { class: 'tally-row' }, h('span', {}, m.me.lost), h('b', {}, String(ludo.played - ludo.won))),
        h('div', { class: 'tally-row' }, h('span', {}, m.me.best), h('b', {}, String(ludo.best))),
        line(m.me.anyone, ludo.anyone),
        line(m.me.withFriends, ludo.friends),
        ...TABLE_KEYS.map((key) => line(m.me.tables[key], ludo.table[key])),
      ),
    snakes.played > 0 && h('label', {}, m.me.snakes),
    snakes.played > 0 && h('div', { class: 'stats' }, stat('die', snakes.played, m.me.games), stat('trophy', snakes.won, m.me.wins)),
    h('label', {}, m.me.rivals),
    friends.length
      ? h(
          'div',
          { class: 'tally' },
          ...friends.flatMap((friend) => [friendRow('die', friend, friend.ludo), friendRow('snake', friend, friend.snakes)]),
        )
      : h('p', { class: 'fine left' }, m.me.noRivals),
    h('label', {}, m.me.fair),
    h('p', { class: 'fine left' }, m.me.fairText),
  ]);
}

/** Medals: the computer players, with the medals won against each of them. */
export function medalsScreen(app: Shell): void {
  app.sheet(m.medals.title, () => app.me(), [
    h('p', { class: 'fine left' }, m.medals.intro),
    h('div', { class: 'medal-key' }, ...LEVEL_IDS.map((level) => h('span', {}, medal(level), m.levels[level]))),
    ...BOT_IDS.map((id) =>
      h(
        'button',
        { class: 'bot-pick wide', onclick: () => app.profile(id, () => app.medals()) },
        h('span', { class: 'face' }, portrait(id)),
        h('span', {}, h('b', {}, m.cast[id].name), h('i', {}, m.cast[id].title)),
        h('span', { class: 'medals' }, ...LEVEL_IDS.map((level) => medal(level, beatenAt(id).includes(level)))),
      ),
    ),
    h('p', { class: 'fine left' }, m.medals.plans),
  ]);
}

/**
 * Themes: the three looks, each shown as itself with the two pictures in its
 * colours. A tap puts the game into it at once, this page included.
 */
export function themesScreen(app: Shell): void {
  const chosen = theme();
  app.sheet(
    m.themes.title,
    () => app.me(),
    THEME_IDS.map((id) =>
      h(
        'button',
        {
          class: `theme-card ${id === chosen ? 'on' : ''}`,
          'data-theme': id,
          'aria-pressed': String(id === chosen),
          onclick: tap(() => {
            setTheme(id);
            app.themes();
          }),
        },
        h('span', { class: 'pair' }, picture('ludo', id), picture('snakes', id)),
        h('span', { class: 'foot' }, h('b', {}, m.themes.names[id]), h('span', { class: 'mark' }, id === chosen && icon('check'))),
      ),
    ),
  );
}

/** Settings: sound, and who may be heard. */
export function settingsScreen(app: Shell): void {
  const again = () => app.settings();
  const voice = voiceSettings();
  app.sheet(m.me.settings, () => app.me(), [
    // Each language under its own name, in its own letters.
    LANGUAGE_IDS.length > 1 && h('label', {}, m.me.language),
    LANGUAGE_IDS.length > 1 &&
      segmented<Language>(
        LANGUAGE_IDS.map((id) => [id, languageName(id)]),
        language(),
        (id) => {
          setLanguage(id);
          again();
        },
      ),
    h('label', {}, m.me.sound),
    segmented<string>(
      [
        ['on', m.me.on, 'sound'],
        ['off', m.me.off, 'mute'],
      ],
      sfx.isMuted() ? 'off' : 'on',
      (value) => {
        sfx.setMuted(value === 'off');
        again();
      },
    ),
    h('label', {}, m.me.vibration),
    segmented<string>(
      [
        ['on', m.me.on, 'vibrate'],
        ['off', m.me.off, 'cross'],
      ],
      vibrates() ? 'on' : 'off',
      (value) => {
        setVibrates(value === 'on');
        buzz('turn');
        again();
      },
    ),
    SERVER && h('label', {}, m.voice.title),
    SERVER &&
      segmented<Hearing>(
        [
          ['everyone', m.voice.hearing.everyone, 'globe'],
          ['friends', m.voice.hearing.friends, 'friends'],
          ['nobody', m.voice.hearing.nobody, 'micOff'],
        ],
        voice.hearing,
        (hearing) => {
          // Chosen here, the question a stranger's first voice note brings has been answered.
          setVoice({ hearing, asked: true });
          again();
        },
      ),
    voice.muted.length > 0 && h('label', {}, m.voice.mutedTitle),
    voice.muted.length > 0 &&
      h(
        'div',
        { class: 'tally' },
        ...voice.muted.map((who) =>
          h(
            'div',
            { class: 'tally-row' },
            h('span', {}, icon('mute'), who.name),
            button(
              m.voice.unmute,
              () => {
                unmute(who.id);
                again();
              },
              'ghost small',
            ),
          ),
        ),
      ),
  ]);
}

/** My data: what the player can do about what the game keeps of them. */
export function accountScreen(app: Shell): void {
  // Moving to another phone needs the game server. Deleting does not: without one there is only this phone to clear.
  const kids: Child[] = [
    SERVER && h('p', { class: 'fine left' }, m.data.moveText),
    SERVER && button(m.data.old, () => app.moveOut()),
    SERVER && button(m.data.fresh, () => app.moveIn()),
    PRIVACY_URL && h('a', { class: 'btn ghost', target: '_blank', rel: 'noopener', href: PRIVACY_URL }, icon('lock'), m.data.privacy),
    button(m.data.delete, () => app.deleteData(), 'ghost', 'trash'),
  ];
  app.sheet(m.data.title, () => app.me(), kids);
}
