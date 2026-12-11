// The three places on the navigation bar: Play, Medals and Me.

import { LEVEL_IDS } from '../../ai/bots';
import { BOT_IDS, CAST } from '../../ai/cast';
import { groups } from '../../groups';
import { m } from '../../i18n';
import { FORMATS, type FormatId } from '../../matchmaking/protocol';
import { PRIVACY_URL } from '../../net/data';
import { SERVER } from '../../net/link';
import { tallyOf } from '../../stats';
import { sfx } from '../../view/audio';
import { type Child, h } from '../dom';
import { beatenAt } from '../records';
import type { Shell } from '../shell';
import { button, MEDALS, nameInput, segmented } from '../widgets';
import { groupCard } from './groups';

/** Play: the three ways to play, each a picture and a word. */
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

  app.page(
    'play',
    h('div', { class: 'hero' }, h('h1', { class: 'logo' }, m.logo[0], h('span', {}, m.logo[1]))),
    h(
      'div',
      { class: 'actions' },
      way('🤖', m.home.computer, m.home.computerNote, () => app.setup('computer'), 'primary'),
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
  const online = (Object.keys(FORMATS) as FormatId[]).map((format) => tallyOf(format));
  const total = (pick: (tally: (typeof online)[number]) => number) => online.reduce((sum, tally) => sum + pick(tally), 0);
  const stat = (icon: string, value: string | number, label: string) =>
    h('div', { class: 'stat' }, h('span', { class: 'pic' }, icon), h('b', {}, String(value)), h('span', {}, label));
  const saved = groups();
  const again = () => app.me();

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
      h('label', {}, m.me.anyone),
      h(
        'div',
        { class: 'stats' },
        stat(
          '🎲',
          total((tally) => tally.games),
          m.me.games,
        ),
        stat(
          '🏆',
          total((tally) => tally.wins),
          m.me.wins,
        ),
        stat('🔥', Math.max(...online.map((tally) => tally.best)), m.me.streak),
      ),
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
      h('label', {}, m.me.fair),
      h('p', { class: 'fine left' }, m.me.fairText),
      ...data,
    ),
  );
}
