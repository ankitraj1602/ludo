// What the server writes down. One line of JSON per event, which Cloudflare's
// log search can filter by field: `level = "error"` is the question to ask
// when something is wrong, and the one to set an alert on.

export type Level = 'info' | 'warn' | 'error';

const text = (err: unknown): string => (err instanceof Error ? `${err.name}: ${err.message}` : String(err)).slice(0, 500);

/** Write an event down. `fields` must hold nothing that says who a player is: no key, no name, no address. */
export function log(level: Level, event: string, fields: Record<string, unknown> = {}): void {
  const line = JSON.stringify({ level, event, ...fields });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

/** An error as a field of a log line. */
export const failure = (err: unknown): { error: string } => ({ error: text(err) });
