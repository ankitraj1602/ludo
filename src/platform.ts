// The few places where the Android/iOS app shell differs from a plain browser.
// Everything else in the game is the same code on every platform.

import { Capacitor } from '@capacitor/core';

export const isNative = Capacitor.isNativePlatform();

// Public web address of the game, used to build invite links from inside the
// native app (where the page's own address is a private localhost URL).
// Set VITE_PUBLIC_URL at build time once the web build is hosted.
const PUBLIC_URL = (import.meta.env.VITE_PUBLIC_URL as string | undefined)?.replace(/\/$/, '');

export function inviteLink(code: string): string | null {
  const base = PUBLIC_URL ?? (isNative ? null : location.origin + location.pathname);
  return base ? `${base}?room=${code}` : null;
}

/** A link that opens a saved group's room on the phones that know the group. */
export function groupLink(id: string): string | null {
  const base = PUBLIC_URL ?? (isNative ? null : location.origin + location.pathname);
  return base ? `${base}?g=${id}` : null;
}

export const canShare = isNative || typeof navigator.share === 'function';

/** Open the system share sheet (WhatsApp, Telegram, Messages, ...). */
export async function share(title: string, text: string, url: string | null): Promise<void> {
  try {
    if (isNative) {
      const { Share } = await import('@capacitor/share');
      await Share.share({ title, text, url: url ?? undefined, dialogTitle: title });
    } else {
      await navigator.share({ title, text, url: url ?? undefined });
    }
  } catch {
    /* the player dismissed the sheet */
  }
}

/** Android hardware back button. The handler returns false when the app should close. */
export function onBackButton(handler: () => boolean): void {
  if (!isNative) return;
  void import('@capacitor/app').then(({ App }) =>
    App.addListener('backButton', () => {
      if (!handler()) void App.exitApp();
    }),
  );
}

/** The app was opened, or came back, by way of one of the game's own links: an invitation somebody sent. */
export function onAppLink(handler: (url: string) => void): void {
  if (!isNative) return;
  void import('@capacitor/app').then(async ({ App }) => {
    let last = '';
    const open = (url?: string): void => {
      // A link that started the app is told of twice, once by each of the two below.
      if (!url || url === last || !/^https:/.test(url)) return;
      last = url;
      setTimeout(() => {
        last = '';
      }, 2000);
      handler(url);
    };
    await App.addListener('appUrlOpen', ({ url }) => open(url));
    open((await App.getLaunchUrl())?.url);
  });
}
