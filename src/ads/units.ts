// The places in the game where an advertisement can be, as AdMob knows them.
//
// LIVE is the player's app: the units made in the AdMob account. They are no
// secret, since every copy of the app holds them. Until they are filled in,
// and in every build that is not the one for the store, the units are the ones
// Google gives out for trying things: they always fill, earn nothing, and may
// be tapped. Tapping one's own live advertisements gets an AdMob account
// closed, so a build that is being worked on never has them.
//
// The app's own id is in android/app/src/main/res/values/admob.xml. It has to
// be changed together with these.

export interface Units {
  /** "Between games": full-screen, after the result. */
  between: string;
  /** "Result": the strip below the result. */
  result: string;
}

/** Google's units for trying things: https://developers.google.com/admob/android/test-ads */
const TEST: Units = {
  between: 'ca-app-pub-3940256099942544/1033173712',
  result: 'ca-app-pub-3940256099942544/9214589741',
};

const LIVE: Units | null = null;

export const testing = LIVE === null || import.meta.env.MODE !== 'production';
export const units: Units = testing ? TEST : (LIVE ?? TEST);
