// An error report from the app, made safe to write to the log.
//
// Anybody can send anything to the address reports go to, so nothing in a
// report is trusted: it is cut to size, only the fields below are read, and
// each is cut to size and stripped of anything that is not plain text. A
// report says what went wrong and in which version of the app. It does not say
// who the player is.

/** A report longer than this is cut off before it is even read. */
export const MAX_REPORT = 4096;

const LIMITS = { message: 300, stack: 1500, app: 20, where: 20, screen: 40, agent: 200 } as const;

const clean = (value: unknown, most: number): string | undefined => {
  if (typeof value !== 'string') return undefined;
  // Control characters could forge lines in a log that is read as text.
  const text = value
    .replace(/[^\P{Cc}\t\n]/gu, ' ')
    .slice(0, most)
    .trim();
  return text || undefined;
};

/** The fields of a report worth logging, or null if it is not a report. */
export function clientReport(body: string): Record<string, string> | null {
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) return null;
  const report = raw as Record<string, unknown>;
  const message = clean(report.message, LIMITS.message);
  if (!message) return null;
  const fields: Record<string, string> = { message };
  for (const key of ['stack', 'app', 'where', 'screen', 'agent'] as const) {
    const value = clean(report[key], LIMITS[key]);
    if (value) fields[key] = value;
  }
  return fields;
}
