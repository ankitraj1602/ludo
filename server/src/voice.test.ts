import { beforeEach, describe, expect, it } from 'vitest';
import { database } from './testdb';
import {
  REPORT_WINDOW_MS,
  REPORTS_TO_SILENCE,
  reportVoice,
  VOICE_OFF_MS,
  voiceForgetStatements,
  voiceOff,
  voiceSweepStatements,
} from './voice';

const pid = (letter: string): string => letter.repeat(32);
const LOUD = pid('a');
const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;

let db: D1Database;
let raw: ReturnType<typeof database>['raw'];
beforeEach(() => {
  ({ db, raw } = database());
});

const count = (table: string): number => Number((raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n);

describe('reports of voice notes', () => {
  it('leave a player nobody has reported alone', async () => {
    expect(await voiceOff(db, LOUD, NOW)).toBe(0);
  });

  it('switch a voice off when enough different people have reported it, and not before', async () => {
    expect(REPORTS_TO_SILENCE).toBe(3);
    expect(await reportVoice(db, LOUD, pid('b'), NOW)).toBe(0);
    // The same person again is still one person.
    expect(await reportVoice(db, LOUD, pid('b'), NOW + 1000)).toBe(0);
    expect(await reportVoice(db, LOUD, pid('c'), NOW + 2000)).toBe(0);
    expect(await voiceOff(db, LOUD, NOW + 3000)).toBe(0);
    const until = await reportVoice(db, LOUD, pid('d'), NOW + 4000);
    expect(until).toBe(NOW + 4000 + VOICE_OFF_MS);
    expect(await voiceOff(db, LOUD, NOW + 5000)).toBe(until);
    // Nobody else is touched by it.
    expect(await voiceOff(db, pid('b'), NOW + 5000)).toBe(0);
    // And the voice is back when the days are over.
    expect(await voiceOff(db, LOUD, until)).toBe(0);
  });

  it('do not count reports that are too old', async () => {
    await reportVoice(db, LOUD, pid('b'), NOW);
    await reportVoice(db, LOUD, pid('c'), NOW + DAY);
    expect(await reportVoice(db, LOUD, pid('d'), NOW + REPORT_WINDOW_MS + 1)).toBe(0);
    // With one more in time, the two newer ones and it are enough.
    expect(await reportVoice(db, LOUD, pid('e'), NOW + REPORT_WINDOW_MS + 2)).toBe(NOW + REPORT_WINDOW_MS + 2 + VOICE_OFF_MS);
  });

  it('do not make the time longer while the voice is off, and do not count twice', async () => {
    for (const [i, by] of ['b', 'c'].entries()) await reportVoice(db, LOUD, pid(by), NOW + i);
    const until = await reportVoice(db, LOUD, pid('d'), NOW + 2);
    // The reports that did it are used up.
    expect(count('reports')).toBe(0);
    // More reports while it is off change nothing about when it ends.
    for (const [i, by] of ['e', 'f', 'g', 'h'].entries()) expect(await reportVoice(db, LOUD, pid(by), NOW + DAY + i)).toBe(until);
    expect(await voiceOff(db, LOUD, NOW + DAY + 10)).toBe(until);
    // Afterwards it takes new reports, from enough people again, to switch it off again.
    const later = until + 1;
    expect(await voiceOff(db, LOUD, later)).toBe(0);
    expect(await reportVoice(db, LOUD, pid('b'), later)).toBe(later + VOICE_OFF_MS);
    // (The four made while it was off were within the week, and one more made it three in time.)
  });

  it('are removed with the player, whichever side of them the player was on', async () => {
    await reportVoice(db, LOUD, pid('b'), NOW);
    await reportVoice(db, pid('c'), LOUD, NOW);
    await reportVoice(db, pid('c'), pid('b'), NOW);
    for (const by of ['d', 'e', 'f']) await reportVoice(db, pid('g'), pid(by), NOW);
    for (const by of ['d', 'e', 'f']) await reportVoice(db, LOUD, pid(by), NOW + 1);
    expect(await voiceOff(db, LOUD, NOW + 2)).toBeGreaterThan(0);
    await db.batch(voiceForgetStatements(db, LOUD));
    expect(await voiceOff(db, LOUD, NOW + 2)).toBe(0);
    expect(raw.prepare('SELECT pid, reporter FROM reports').all()).toEqual([{ pid: pid('c'), reporter: pid('b') }]);
    expect(await voiceOff(db, pid('g'), NOW + 2)).toBeGreaterThan(0);
  });

  it('are tidied away when they have done their work', async () => {
    await reportVoice(db, LOUD, pid('b'), NOW);
    await reportVoice(db, LOUD, pid('c'), NOW + 2 * DAY);
    for (const by of ['d', 'e', 'f']) await reportVoice(db, pid('g'), pid(by), NOW);
    const [reports, voices] = await db.batch(voiceSweepStatements(db, NOW + REPORT_WINDOW_MS + DAY));
    expect(reports.meta.changes).toBe(1);
    expect(voices.meta.changes).toBe(1);
    expect(count('reports')).toBe(1);
    expect(count('voice_off')).toBe(0);
  });
});
