// A buzz of the phone, where something happens to the player that a thumb
// should feel: their turn has come, they captured or were captured, they won.
// In the app it is the phone's own; in a browser there may be one or not.

import { isNative } from './platform';
import { store } from './storage';

/** turn: a tap. hit: a knock. win: the pattern the phone has for things that went well. */
export type Buzz = 'turn' | 'hit' | 'win';

const PATTERN: Record<Buzz, number | number[]> = { turn: 18, hit: 45, win: [40, 60, 40, 60, 90] };

export const vibrates = (): boolean => store.get('vibrate') !== '0';
export const setVibrates = (on: boolean): void => store.set('vibrate', on ? '1' : '0');

export function buzz(what: Buzz): void {
  if (!vibrates()) return;
  if (!isNative) {
    // Some browsers have none, and those that do refuse it until the page has been touched.
    navigator.vibrate?.(PATTERN[what]);
    return;
  }
  void import('@capacitor/haptics')
    .then(({ Haptics, ImpactStyle, NotificationType }) =>
      what === 'win'
        ? Haptics.notification({ type: NotificationType.Success })
        : Haptics.impact({ style: what === 'hit' ? ImpactStyle.Heavy : ImpactStyle.Light }),
    )
    .catch(() => {});
}
