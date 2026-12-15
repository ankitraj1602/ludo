// Whether the player has said yes to the rules of playing with people on other
// phones. They are asked before the first such game, because from then on
// strangers see the name they typed and can hear them, and reminded every
// three months, which the law in India asks of services like this one.

import { store } from './storage';

const KEY = 'agreed';
export const REMIND_MS = 90 * 24 * 60 * 60 * 1000;

/** A clock that was set back does not ask again and again. */
export const hasAgreed = (now = Date.now()): boolean => {
  const at = Number(store.get(KEY));
  return at > 0 && now - at < REMIND_MS;
};
export const noteAgreed = (now = Date.now()): void => store.set(KEY, String(now));
