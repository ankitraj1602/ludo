// Saved groups of friends: a group as a row to tap, and its scoreboard.

import { type Group, gamesOf, removeGroup, standings } from '../../groups';
import { m } from '../../i18n';
import { canShare, share } from '../../platform';
import { playerId } from '../../player';
import { sfx } from '../../view/audio';
import { h } from '../dom';
import { icon } from '../icons';
import type { Shell } from '../shell';
import { button, flash } from '../widgets';

/** The others in a group, by name: what the group is called on this phone. */
export function groupName(group: Group): string {
  const me = playerId();
  return group.members
    .filter((member) => member.pid !== me)
    .map((member) => member.name)
    .join(', ');
}

/** A saved group as a row: tap it to open the group's room, or the cup to see the scores. */
export function groupCard(app: Shell, group: Group, back: () => void): HTMLElement {
  const games = gamesOf(group);
  const leader = standings(group)[0];
  const leading = leader.pid === playerId() ? m.groups.you : leader.name;
  return h(
    'div',
    { class: 'group-card' },
    h(
      'button',
      {
        class: 'bot-pick wide',
        onclick: () => {
          sfx.click();
          app.openGroup(group);
        },
      },
      h('span', { class: 'face' }, icon('friends')),
      h('span', {}, h('b', {}, groupName(group)), h('i', {}, games ? m.groups.summary(games, leading, leader.wins) : m.groups.noGames)),
      icon('chevron', 'go'),
    ),
    h(
      'button',
      {
        class: 'btn',
        'aria-label': m.groups.scores,
        onclick: () => {
          sfx.click();
          app.groupScores(group, back);
        },
      },
      icon('trophy'),
    ),
  );
}

/** A group's scoreboard: who has won how often, to show around or to settle an argument. */
export function groupScreen(app: Shell, group: Group, back: () => void): void {
  const me = playerId();
  const table = standings(group);
  const games = gamesOf(group);
  // Players level on wins share a medal.
  const medal = (wins: number) => ['🥇', '🥈', '🥉'][table.filter((s) => s.wins > wins).length] ?? '';
  const text = [m.groups.shared(m.title, games), ...table.map((s) => `${medal(s.wins) || '▫️'} ${s.name}: ${s.wins}`)].join('\n');
  const forget = () =>
    app.dialog(
      h('h2', {}, m.groups.forgetTitle),
      h('p', { class: 'fine' }, m.groups.forgetText),
      h(
        'div',
        { class: 'row' },
        button(m.groups.keep, () => groupScreen(app, group, back), 'ghost'),
        button(
          m.groups.forgetNow,
          () => {
            removeGroup(group.id);
            back();
          },
          'primary',
        ),
      ),
    );
  app.sheet(
    `👥 ${groupName(group)}`,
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
            h('span', { class: 'rname' }, s.pid === me ? m.you(s.name) : s.name),
            h('b', {}, String(s.wins)),
            h('span', {}, String(s.games)),
          ),
        ),
        h('p', { class: 'fine left' }, m.groups.legend),
      ),
      games > 0 &&
        button(m.groups.show, () => {
          if (canShare) void share(m.title, text, null);
          else void navigator.clipboard?.writeText(text).then(() => flash(m.copied));
        }),
      button(m.groups.forget, forget, 'ghost'),
    ],
    button(m.play, () => app.openGroup(group), 'primary big'),
  );
}
