import { beforeEach, describe, expect, it, vi } from 'vitest';
import { wipe } from '../storage';
import { Ads, type Port } from './ads';
import { FREE_GAMES, noteGameOver, noteShown, REST_MS, restOver, started } from './pace';

const kept = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => void kept.set(k, v),
  removeItem: (k: string) => void kept.delete(k),
  key: (i: number) => [...kept.keys()][i] ?? null,
  get length() {
    return kept.size;
  },
});

/** Google's software as the game sees it: it does what it is told and remembers what that was. */
function fake(consent = { canRequestAds: true, isConsentFormAvailable: false }) {
  const calls: string[] = [];
  const listeners = new Map<string, Set<(x?: unknown) => void>>();
  const asked: unknown[] = [];
  const say = (name: string, x?: unknown): void => {
    for (const f of [...(listeners.get(name) ?? [])]) f(x);
  };
  const call =
    (name: string, then?: () => void) =>
    async (options?: unknown): Promise<unknown> => {
      calls.push(name);
      if (options) asked.push(options);
      then?.();
      return consent;
    };
  const port = {
    initialize: call('initialize'),
    requestConsentInfo: call('requestConsentInfo'),
    showConsentForm: call('showConsentForm'),
    prepareInterstitial: call('prepareInterstitial'),
    showInterstitial: call('showInterstitial', () => say('interstitialAdShowed')),
    showBanner: call('showBanner'),
    removeBanner: call('removeBanner'),
    addListener: async (name: string, f: (x?: unknown) => void) => {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name)!.add(f);
      return { remove: async () => void listeners.get(name)!.delete(f) };
    },
  } as unknown as Port;
  return { port, calls, asked, say, listeners };
}

const past = (games: number): void => {
  for (let i = 0; i < games; i++) noteGameOver();
};
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 5));

beforeEach(() => wipe());

describe('when an advertisement may come', () => {
  it('leaves the first games alone', () => {
    expect(started()).toBe(false);
    past(FREE_GAMES);
    expect(started()).toBe(false);
    expect(started(1)).toBe(true);
    past(1);
    expect(started()).toBe(true);
  });

  it('waits a few minutes between two, and not for ever if the clock is set back', () => {
    expect(restOver(1_000_000_000)).toBe(true);
    noteShown(1_000_000_000);
    expect(restOver(1_000_000_000 + REST_MS - 1)).toBe(false);
    expect(restOver(1_000_000_000 + REST_MS)).toBe(true);
    expect(restOver(5)).toBe(true);
  });

  it('is not put out by a damaged note', () => {
    kept.set('ludo.ads', '{"games":"many","at":null}');
    expect(started()).toBe(false);
    expect(restOver()).toBe(true);
  });
});

describe('advertisements', () => {
  it('does not even start Google’s software in the first games', async () => {
    const { port, calls } = fake();
    const open = vi.fn(async () => port);
    const ads = new Ads(open, () => {});
    await ads.gameBegan();
    await ads.gameOver();
    const next = vi.fn();
    await ads.between(next);
    expect(open).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('shows one between games, goes on once it is closed, and not again at once', async () => {
    past(FREE_GAMES);
    const { port, calls, say } = fake();
    const ads = new Ads(
      async () => port,
      () => {},
    );
    await ads.gameBegan();
    await ads.gameOver();
    const next = vi.fn();
    const going = ads.between(next);
    await settle();
    expect(calls).toContain('showInterstitial');
    expect(next).not.toHaveBeenCalled();
    say('interstitialAdDismissed');
    await going;
    expect(next).toHaveBeenCalledTimes(1);

    await ads.gameBegan();
    await ads.gameOver();
    await ads.between(next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(calls.filter((c) => c === 'showInterstitial')).toHaveLength(1);
  });

  it('never asks for advertisements chosen by what the player does', async () => {
    past(FREE_GAMES);
    const { port, asked } = fake();
    const ads = new Ads(
      async () => port,
      () => {},
    );
    await ads.gameBegan();
    await ads.gameOver();
    const about = asked.filter((o) => 'adId' in (o as object));
    expect(about).toHaveLength(2);
    for (const o of about) expect(o).toMatchObject({ npa: true });
    const start = asked.filter((o) => 'tagForUnderAgeOfConsent' in (o as object));
    expect(start).toHaveLength(2);
    for (const o of start) expect(o).toMatchObject({ tagForUnderAgeOfConsent: true });
  });

  it('puts Google’s question over a result and never over a game', async () => {
    past(FREE_GAMES - 1);
    const { port, calls } = fake({ canRequestAds: false, isConsentFormAvailable: true });
    const ads = new Ads(
      async () => port,
      () => {},
    );
    await ads.gameOver();
    expect(calls).toContain('showConsentForm');
    calls.length = 0;
    await ads.gameBegan();
    expect(calls).not.toContain('showConsentForm');
  });

  it('asks for none where the player has not agreed', async () => {
    past(FREE_GAMES + 1);
    const { port, calls } = fake({ canRequestAds: false, isConsentFormAvailable: true });
    const reserve = vi.fn();
    const ads = new Ads(async () => port, reserve);
    await ads.gameBegan();
    await ads.gameOver();
    expect(calls).toContain('showConsentForm');
    expect(calls).not.toContain('prepareInterstitial');
    expect(calls).not.toContain('showBanner');
    expect(reserve).toHaveBeenLastCalledWith(0);
  });

  it('lets the player go on when nothing works, and tries again the next time', async () => {
    past(FREE_GAMES + 1);
    const { port, calls } = fake();
    let online = false;
    const ads = new Ads(
      async () => {
        if (!online) throw new Error('no internet');
        return port;
      },
      () => {},
    );
    const next = vi.fn();
    await ads.gameBegan();
    await ads.gameOver();
    await ads.between(next);
    expect(next).toHaveBeenCalledTimes(1);
    online = true;
    await ads.gameBegan();
    expect(calls).toContain('prepareInterstitial');
    (port as { showInterstitial: unknown }).showInterstitial = async () => {
      throw new Error('too old');
    };
    await ads.between(next);
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('keeps room for the strip while the result is on show, and gives it back', async () => {
    past(FREE_GAMES);
    const { port, calls, say } = fake();
    const room: number[] = [];
    const ads = new Ads(
      async () => port,
      (height) => room.push(height),
    );
    await ads.gameOver();
    say('bannerAdSizeChanged', { width: 360, height: 58 });
    ads.clear();
    await settle();
    expect(room[0]).toBeGreaterThan(0);
    expect(room.slice(-2)).toEqual([58, 0]);
    expect(calls.slice(-2)).toEqual(['showBanner', 'removeBanner']);
    // A size that comes late changes nothing.
    say('bannerAdSizeChanged', { width: 360, height: 58 });
    expect(room.at(-1)).toBe(0);
  });
});
