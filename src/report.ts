// Telling the game server when the app runs into an error, so that a fault
// players are hitting is found out about without waiting for one of them to
// write in. A report says what went wrong, where in the code, and in which
// version of the app on what kind of device. It does not say who the player
// is: no key, no id, no name.
//
// The server writes reports to its log (server/src/report.ts) and counts
// against each address how many it sends. The app holds back too: the same
// error is reported once, and only the first few of a run are reported at all,
// since a fault that repeats every frame would otherwise send thousands.

import { SERVER } from './net/link';

declare const __APP_VERSION__: string;

/** At most this many reports are sent each time the app runs. */
export const MOST_REPORTS = 5;

export interface Report {
  message: string;
  stack?: string;
  /** The version of the app, and what it runs on: web, android or ios. */
  app: string;
  where: string;
  agent?: string;
}

/** What is known about something that was thrown. Code can throw anything, not only errors. */
export function describeError(thrown: unknown): { message: string; stack?: string } {
  if (thrown instanceof Error) return { message: `${thrown.name}: ${thrown.message}`.slice(0, 300), stack: thrown.stack?.slice(0, 1500) };
  let message: string;
  try {
    message = typeof thrown === 'string' ? thrown : (JSON.stringify(thrown) ?? String(thrown));
  } catch {
    message = String(thrown);
  }
  return { message: message.slice(0, 300) || 'unknown error' };
}

/** Decides which errors are worth sending, and sends them with `send`. */
export class Reporter {
  private seen = new Set<string>();

  constructor(
    private send: (report: Report) => void,
    private about: Pick<Report, 'app' | 'where' | 'agent'>,
  ) {}

  report(thrown: unknown): void {
    const { message, stack } = describeError(thrown);
    if (this.seen.has(message) || this.seen.size >= MOST_REPORTS) return;
    this.seen.add(message);
    try {
      this.send({ message, ...(stack ? { stack } : {}), ...this.about });
    } catch {
      /* an error report must never be the cause of an error */
    }
  }
}

let reporter: Reporter | null = null;

/** Report an error that was caught, and so would otherwise go unseen. */
export const report = (thrown: unknown): void => reporter?.report(thrown);

/** Start reporting the errors nothing caught. `where` is what the app runs on. Does nothing in a build without a server. */
export function watchErrors(where: string): void {
  if (!SERVER || reporter) return;
  const url = `${SERVER.replace(/^ws/, 'http')}/report`;
  reporter = new Reporter(
    (body) => {
      // A beacon is sent even if the page is closing, and needs no answer.
      const text = JSON.stringify(body);
      if (!navigator.sendBeacon?.(url, text))
        void fetch(url, { method: 'POST', body: text, mode: 'no-cors', keepalive: true }).catch(() => {});
    },
    { app: __APP_VERSION__, where, agent: navigator.userAgent },
  );
  window.addEventListener('error', (e) => report(e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => report(e.reason));
}
