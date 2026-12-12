// The player's own data: taking it to another phone, and deleting it.
//
// There is no account, so there is no "sign in on the new phone". The old
// phone is shown a number; typed into the new phone within ten minutes, it
// brings the player across. Digits only, like a room's number: anyone can read
// them out, whatever they read.

import { pack, unpack } from '../../carry';
import { m } from '../../i18n';
import { type Failure, forgetOnServer, moveIn, moveOut } from '../../net/data';
import { SERVER } from '../../net/link';
import { wipe } from '../../storage';
import { cleanMoveCode, isKey, MOVE_LENGTH } from '../../table/protocol';
import { h, store } from '../dom';
import { icon } from '../icons';
import type { Shell } from '../shell';
import { button } from '../widgets';

const working = (app: Shell): void => app.dialog(h('h2', {}, m.data.working), h('div', { class: 'spinner' }));

function problem(app: Shell, text: string): void {
  app.dialog(
    h('h2', {}, m.online.problem),
    h('p', { class: 'tag' }, text),
    button(m.back, () => app.account(), 'primary'),
  );
}

const failed = (app: Shell, why: Failure): void => problem(app, m.online.problems[why]);

/** A number as a row of large digits, in two halves so that it is easy to read out. */
const digits = (code: string): HTMLElement =>
  h('div', { class: 'code long' }, ...code.split('').map((digit, i) => h('span', { class: i === code.length / 2 ? 'gap' : '' }, digit)));

/** On the old phone: hand the player to the server, and show the number that fetches them. */
export async function moveOutScreen(app: Shell): Promise<void> {
  working(app);
  // A player who has never been online has no key yet; `pack` has nothing to take then.
  const data = pack();
  const reply = data ? await moveOut(data) : 'reach';
  if (typeof reply === 'string') return failed(app, reply);
  app.sheet(m.data.move, () => app.account(), [
    h(
      'div',
      { class: 'group' },
      h('h3', {}, icon('phone'), m.data.numberTitle),
      digits(reply.code),
      h('p', { class: 'fine left' }, m.data.numberText(Math.round(reply.ms / 60_000))),
    ),
  ]);
}

/** On the new phone: type the number, and become the player it stands for. */
export function moveInScreen(app: Shell): void {
  const code = h('input', {
    class: 'input code-input',
    placeholder: '0'.repeat(MOVE_LENGTH),
    maxlength: MOVE_LENGTH,
    inputmode: 'numeric',
    autocomplete: 'off',
    'aria-label': m.data.numberLabel,
    oninput: () => {
      code.value = cleanMoveCode(code.value);
    },
  });
  const take = async (number: string) => {
    working(app);
    const reply = await moveIn(number);
    if (reply === 'wrong') return problem(app, m.data.wrong);
    if (typeof reply === 'string') return failed(app, reply);
    if (!unpack(reply.data)) return problem(app, m.data.wrong);
    app.restart(m.data.moved);
  };
  // What this phone has is replaced. That is said before it is done, since it cannot be undone.
  const confirm = () => {
    const number = cleanMoveCode(code.value);
    if (number.length !== MOVE_LENGTH) return app.flash(m.data.digits(MOVE_LENGTH));
    app.dialog(
      h('h2', {}, m.data.replaceTitle),
      h('p', { class: 'fine' }, m.data.replaceText),
      h(
        'div',
        { class: 'row' },
        button(m.data.keep, () => app.account(), 'ghost'),
        button(m.data.replace, () => void take(number), 'primary'),
      ),
    );
  };
  app.sheet(
    m.data.move,
    () => app.account(),
    [h('div', { class: 'group' }, h('h3', {}, icon('phone'), m.data.enterTitle), h('p', { class: 'fine left' }, m.data.enterText), code)],
    button(m.data.take, confirm, 'primary big'),
  );
}

/** Delete everything: on the server first, then on this phone. If the server cannot be reached, nothing is deleted and the player is told. */
export function deleteScreen(app: Shell): void {
  const remove = async () => {
    working(app);
    const key = store.get('key');
    // Somebody who never played online is not known to the server, and a build without a server has none to ask.
    const why = SERVER && isKey(key) ? await forgetOnServer(key) : null;
    if (why) return failed(app, why);
    wipe();
    app.restart(m.data.deleted);
  };
  app.dialog(
    h('h2', {}, m.data.deleteTitle),
    h('p', { class: 'fine' }, m.data.deleteText),
    h(
      'div',
      { class: 'row' },
      button(m.data.keep, () => app.account(), 'primary'),
      button(m.data.deleteNow, () => void remove(), 'ghost'),
    ),
  );
}
