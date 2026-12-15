// Advertising, which is what pays for the game.
//
// Everything here is a favour the game can do without: no advertisement to be
// had, no internet, Google's software failing to start. Whatever goes wrong,
// the player goes where they were going (`between` always calls back), and
// nothing of it is shown to them.
//
// Advertisements are never chosen by what a player does or likes. Players of
// 13 and over are welcome, the law in India treats everybody under 18 as a
// child, and the game does not ask anybody's age, so every player gets what
// a young one may be shown. That is three things together: `npa`, the mark for
// users under the age of consent, and the rating. The app also gives up the
// phone's advertising number (see AndroidManifest.xml).

import type { AdMobPlugin, BannerAdOptions } from '@capacitor-community/admob';
import { isNative } from '../platform';
import { noteGameOver, noteShown, restOver, started } from './pace';
import { testing, units } from './units';

/** The part of the plugin that is used, so that a test can stand in for it. */
export type Port = Pick<
  AdMobPlugin,
  | 'initialize'
  | 'requestConsentInfo'
  | 'showConsentForm'
  | 'prepareInterstitial'
  | 'showInterstitial'
  | 'showBanner'
  | 'removeBanner'
  | 'addListener'
>;

/** A full-screen advertisement that has not come up after this long is given up on. */
const PATIENCE_MS = 3000;
/** One that was fetched is good for an hour, says Google. A little less, to be safe. */
const FRESH_MS = 50 * 60_000;

/** Space kept for the strip before it says how high it is, in CSS pixels. */
const STRIP = 64;

export class Ads {
  private port: Promise<Port | null> | null = null;
  private loading = false;
  /** When the full-screen advertisement that is ready was fetched, or 0. */
  private loadedAt = 0;
  private strip = false;

  constructor(
    private open: () => Promise<Port>,
    /** Keep so much room free at the bottom of the result. */
    private reserve: (height: number) => void,
  ) {}

  /**
   * Google's software, started the first time it is needed: not when the app
   * opens, and not at all for somebody who plays one game and goes. `mayAsk`:
   * its question may come up now, which it may over a result and never over a
   * game.
   */
  private async start(mayAsk: boolean): Promise<Port | null> {
    this.port ??= this.begin(mayAsk).catch(() => null);
    const port = await this.port;
    // Most likely there was no internet, or the question is still to be asked. The next time tries again.
    if (!port) this.port = null;
    return port;
  }

  private async begin(mayAsk: boolean): Promise<Port | null> {
    const port = await this.open();
    const consent = await port.requestConsentInfo({ tagForUnderAgeOfConsent: true });
    // In some countries Google has to ask first. Its own dialog does that.
    const ask = mayAsk && consent.isConsentFormAvailable;
    if (!consent.canRequestAds && !(ask && (await port.showConsentForm()).canRequestAds)) return null;
    await port.initialize({
      initializeForTesting: testing,
      tagForUnderAgeOfConsent: true,
      maxAdContentRating: 'Teen' as never,
    });
    await port.addListener(
      'bannerAdSizeChanged' as never,
      ((size: { height: number }) => {
        if (this.strip) this.reserve(size.height);
      }) as never,
    );
    await port.addListener('bannerAdFailedToLoad' as never, (() => this.reserve(0)) as never);
    return port;
  }

  /** A game has begun. If there may be an advertisement after it, one is fetched now, so that nobody waits for it then. */
  async gameBegan(): Promise<void> {
    this.clear();
    if (!started(1) || this.loading || this.ready()) return;
    this.loading = true;
    try {
      const port = await this.start(false);
      await port?.prepareInterstitial({ adId: units.between, isTesting: testing, npa: true });
      if (port) this.loadedAt = Date.now();
    } catch {
      /* nothing to be had: the next game tries again */
    } finally {
      this.loading = false;
    }
  }

  private ready(): boolean {
    return this.loadedAt > 0 && Date.now() - this.loadedAt < FRESH_MS;
  }

  /** A game was played to its end and its result is on show: a strip goes below it. */
  async gameOver(): Promise<void> {
    noteGameOver();
    if (!started()) {
      // The next game may have an advertisement after it: what Google has to ask is asked now.
      if (started(1)) await this.start(true);
      return;
    }
    this.strip = true;
    // The room is made before the strip comes, so that nothing moves under a thumb.
    this.reserve(STRIP);
    try {
      const port = await this.start(true);
      if (!port) return this.reserve(0);
      const options: BannerAdOptions = {
        adId: units.result,
        isTesting: testing,
        npa: true,
        adSize: 'ADAPTIVE_BANNER' as never,
        position: 'BOTTOM_CENTER' as never,
        margin: 0,
      };
      if (this.strip) await port.showBanner(options);
      // The player was quicker.
      if (!this.strip) await port.removeBanner();
    } catch {
      this.reserve(0);
    }
  }

  /** The result is gone, and the strip with it. */
  clear(): void {
    if (!this.strip) return;
    this.strip = false;
    this.reserve(0);
    void this.port?.then((port) => port?.removeBanner()).catch(() => {});
  }

  /** On the way from a result to somewhere else: an advertisement if one is due and ready, and then `next`, whatever happens. */
  async between(next: () => void): Promise<void> {
    this.clear();
    const port = this.ready() && started() && restOver() ? await this.start(false) : null;
    if (!port) return next();
    this.loadedAt = 0;
    const stop: { remove: () => Promise<void> }[] = [];
    try {
      await new Promise<void>((done, fail) => {
        const late = setTimeout(done, PATIENCE_MS);
        const on = async (name: string, then: () => void): Promise<void> => {
          stop.push(await port.addListener(name as never, then as never));
        };
        Promise.all([
          on('interstitialAdShowed', () => {
            clearTimeout(late);
            noteShown();
          }),
          on('interstitialAdDismissed', done),
          on('interstitialAdFailedToShow', done),
        ])
          .then(() => port.showInterstitial())
          .catch(fail);
      });
    } catch {
      /* it would not show */
    } finally {
      for (const listener of stop) void listener.remove();
      next();
    }
  }
}

/** The advertisements of the app. In a browser there are none: AdMob is for apps. */
export const ads = new Ads(
  async () => {
    if (!isNative) throw new Error('no advertising here');
    return (await import('@capacitor-community/admob')).AdMob;
  },
  (height) => document.documentElement.style.setProperty('--strip', `${height}px`),
);
