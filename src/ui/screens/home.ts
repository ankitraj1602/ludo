// The three places on the navigation bar: Play, Medals and Me.

import { LEVEL_IDS } from '../../ai/bots';
import { BOT_IDS, CAST } from '../../ai/cast';
import { groups } from '../../groups';
import { m } from '../../i18n';
import { kept, lastGame } from '../../kept';
import { fetchRecord, PRIVACY_URL } from '../../net/data';
import { SERVER } from '../../net/link';
import { playerKey } from '../../player';
import { myRecord, setRecord, share, wanted } from '../../record';
import { tallyOf } from '../../stats';
import { type Cell, type FriendRecord, TABLE_KEYS, type Versus } from '../../table/protocol';
import { sfx } from '../../view/audio';
import { type Hearing, setVoice, unmute, voiceSettings } from '../../voice/settings';
import { type Child, h } from '../dom';
import { beatenAt } from '../records';
import type { Shell } from '../shell';
import { button, kindLabel, MEDALS, nameInput, segmented } from '../widgets';
import { groupCard } from './groups';

/**
 * Play: the three ways to play, each a picture and a word. Above them, one
 * shortcut at most: back into the game on this phone that was not finished,
 * or, if there is none, straight into the kind of game played last.
 */
export function homeScreen(app: Shell): void {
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

  const waiting = kept();
  const last = waiting ? null : lastGame();
  const shortcut = waiting
    ? way('▶', m.home.goOn, kindLabel(waiting), () => app.continueGame(), 'primary slim')
    : last && way('🔁', m.home.again, kindLabel(last), () => app.playAgain(), 'slim');

  app.page(
    'play',
    h('div', { class: 'hero' }, h('h1', { class: 'logo' }, m.logo[0], h('span', {}, m.logo[1]))),
    h(
      'div',
      { class: 'actions' },
      shortcut,
      way('🤖', m.home.computer, m.home.computerNote, () => app.setup('computer'), waiting ? '' : 'primary'),
      way('👥', m.home.friends, m.home.friendsNote, () => app.setup('phone')),
      way('🌐', m.home.online, m.home.onlineNote, () => app.online()),
    ),
  );
}

/** Medals: the computer players, with the medals won against each of them. */
export function medalsScreen(app: Shell): void {
  app.page(
    'medals',
    h(
      'div',
      { class: 'column' },
      h('h2', {}, m.medals.title),
      h('p', { class: 'fine left' }, m.medals.intro(LEVEL_IDS.map((level) => `${MEDALS[level]} ${m.levels[level]}`).join('  '))),
      ...BOT_IDS.map((id) =>
        h(
          'button',
          { class: 'bot-pick wide', onclick: () => app.profile(id, () => app.medals()) },
          h('span', { class: 'face' }, CAST[id].avatar),
          h('span', {}, h('b', {}, m.cast[id].name), h('i', {}, m.cast[id].title)),
          h('span', { class: 'medals' }, LEVEL_IDS.map((level) => (beatenAt(id).includes(level) ? MEDALS[level] : '▫️')).join('')),
        ),
      ),
      h('p', { class: 'fine left' }, m.medals.plans),
    ),
  );
}

/** Me: name, records, sound, and what the player can do about their own data. Each way of playing has a record of its own. */
export function meScreen(app: Shell): void {
  const medals = BOT_IDS.reduce((sum, id) => sum + beatenAt(id).length, 0);
  const computer = tallyOf('computer');
  const { ludo, snakes, friends } = myRecord();
  const stat = (icon: string, value: string | number, label: string) =>
    h('div', { class: 'stat' }, h('span', { class: 'pic' }, icon), h('b', {}, String(value)), h('span', {}, label));
  /** One line of a breakdown: what it is of, and how many were played and won. */
  const line = (label: string, [played, won]: Cell) =>
    played > 0 && h('div', { class: 'tally-row' }, h('span', {}, label), h('b', {}, m.me.line(played, won)));
  /** A friend in one of the two games: the game's picture, their name, the games together and who won how many. */
  const friendRow = (picture: string, friend: FriendRecord, [together, mine, theirs]: Versus) =>
    together > 0 &&
    h(
      'div',
      { class: 'tally-row' },
      h('span', {}, `${picture} ${friend.name}`),
      h('b', {}, `${m.me.together(together)}   ${m.me.score(mine, theirs)}`),
    );
  // The server keeps this record. If the copy here may be behind, it is asked for, and the page drawn again with it.
  if (SERVER && wanted()) {
    void fetchRecord(playerKey()).then((fetched) => {
      if (typeof fetched === 'string') return;
      setRecord(fetched);
      if (document.querySelector('.tab-me')) app.me();
    });
  }
  const saved = groups();
  const again = () => app.me();
  const voice = voiceSettings();

  // Moving to another phone needs the game server. Deleting does not: without one there is only this phone to clear.
  const data: Child[] = [
    h('label', {}, m.data.title),
    SERVER && h('p', { class: 'fine left' }, m.data.moveText),
    SERVER &&
      h(
        'div',
        { class: 'row' },
        button(m.data.old, () => app.moveOut()),
        button(m.data.fresh, () => app.moveIn()),
      ),
    h(
      'div',
      { class: 'row' },
      PRIVACY_URL && h('a', { class: 'btn ghost', target: '_blank', rel: 'noopener', href: PRIVACY_URL }, m.data.privacy),
      button(m.data.delete, () => app.deleteData(), 'ghost'),
    ),
  ];

  app.page(
    'me',
    h(
      'div',
      { class: 'column' },
      h('h2', {}, m.me.title),
      h('label', {}, m.myName),
      nameInput(),
      h('label', {}, m.me.computer),
      h(
        'div',
        { class: 'stats' },
        stat('🎲', computer.games, m.me.games),
        stat('🏆', computer.wins, m.me.wins),
        stat('🔥', computer.best, m.me.streak),
        stat('🏅', `${medals}/${BOT_IDS.length * LEVEL_IDS.length}`, m.me.medals),
      ),
      h('label', {}, m.me.people),
      h(
        'div',
        { class: 'stats' },
        stat('🎲', ludo.played, m.me.games),
        stat('🏆', ludo.won, m.me.wins),
        stat('📈', m.me.percent(share([ludo.played, ludo.won])), m.me.share),
        stat('🔥', ludo.streak, m.me.streak),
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
      snakes.played > 0 && h('div', { class: 'stats' }, stat('🎲', snakes.played, m.me.games), stat('🏆', snakes.won, m.me.wins)),
      h('label', {}, m.me.rivals),
      friends.length
        ? h(
            'div',
            { class: 'tally' },
            ...friends.flatMap((friend) => [friendRow('🎲', friend, friend.ludo), friendRow('🐍', friend, friend.snakes)]),
          )
        : h('p', { class: 'fine left' }, m.me.noRivals),
      h('label', {}, m.me.friends),
      saved.length
        ? h('div', { class: 'group' }, ...saved.map((group) => groupCard(app, group, again)))
        : h('p', { class: 'fine left' }, m.me.noGroups),
      h('label', {}, m.me.sound),
      segmented<string>(
        [
          ['on', m.me.on, '🔊'],
          ['off', m.me.off, '🔇'],
        ],
        sfx.isMuted() ? 'off' : 'on',
        (value) => {
          sfx.setMuted(value === 'off');
          app.me();
        },
      ),
      SERVER && h('label', {}, m.voice.title),
      SERVER &&
        segmented<Hearing>(
          [
            ['everyone', m.voice.hearing.everyone, '🌍'],
            ['friends', m.voice.hearing.friends, '👥'],
            ['nobody', m.voice.hearing.nobody, '🔕'],
          ],
          voice.hearing,
          (hearing) => {
            // Chosen here, the question a stranger's first voice note brings has been answered.
            setVoice({ hearing, asked: true });
            app.me();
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
              h('span', {}, `🔇 ${who.name}`),
              button(
                m.voice.unmute,
                () => {
                  unmute(who.id);
                  app.me();
                },
                'ghost small',
              ),
            ),
          ),
        ),
      h('label', {}, m.me.fair),
      h('p', { class: 'fine left' }, m.me.fairText),
      ...data,
    ),
  );
}
