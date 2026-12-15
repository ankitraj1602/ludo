// Voice notes, as far as the database has anything to do with them.
//
// A voice note itself never comes near it: the table passes the sound on to
// the phones at it and keeps nothing (see `voice` in room.ts). What is kept is
// what stops a player who uses their voice to abuse strangers:
//
//   `reports`    who reported whom, and when. One row for each two people,
//                however often the one reports the other.
//   `voice_off`  the players whose voice notes are switched off, and until
//                when.
//
// Nobody listens to anything, and nobody decides: when enough different
// people have reported the same player within a few days, that player's voice
// notes are off for a few days, and strangers see "Player" in place of the
// name they typed. One person alone cannot do that to another, and a player's
// friends cannot either: only strangers can report (see `report` in
// src/table/table.ts), and only somebody in the same game.

/** This many different people have to report a player, */
export const REPORTS_TO_SILENCE = 3;
/** within this long, */
export const REPORT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
/** for the player's voice notes to be off for this long. */
export const VOICE_OFF_MS = 3 * 24 * 60 * 60 * 1000;

/** Until when the player's voice notes are off, in milliseconds since 1970; 0 if they are not. One row read. */
export async function voiceOff(db: D1Database, pid: string, now: number): Promise<number> {
  const row = await db.prepare('SELECT until FROM voice_off WHERE pid = ?1 AND until > ?2').bind(pid, now).first<{ until: number }>();
  return row?.until ?? 0;
}

/**
 * Write a report down, and switch the reported player's voice notes off if
 * this was the report that made it enough. Returns until when they are off,
 * or 0. One batch, so two reports at the same moment cannot both miss the
 * other.
 */
export async function reportVoice(db: D1Database, pid: string, reporter: string, now: number): Promise<number> {
  const until = now + VOICE_OFF_MS;
  const results = await db.batch<{ until: number }>([
    db
      .prepare('INSERT INTO reports (pid, reporter, at) VALUES (?1, ?2, ?3) ON CONFLICT (pid, reporter) DO UPDATE SET at = excluded.at')
      .bind(pid, reporter, now),
    // Somebody whose voice is off already stays off as long as was said then, and no longer.
    db
      .prepare(
        `INSERT INTO voice_off (pid, until)
         SELECT ?1, ?2
         WHERE (SELECT COUNT(*) FROM reports WHERE pid = ?1 AND at > ?3) >= ?4
         ON CONFLICT (pid) DO UPDATE SET until = excluded.until WHERE voice_off.until <= ?5`,
      )
      .bind(pid, until, now - REPORT_WINDOW_MS, REPORTS_TO_SILENCE, now),
    // The reports that did it have done their work: the same ones do not count again when the days are over.
    db.prepare('DELETE FROM reports WHERE pid = ?1 AND EXISTS (SELECT 1 FROM voice_off WHERE pid = ?1 AND until = ?2)').bind(pid, until),
    db.prepare('SELECT until FROM voice_off WHERE pid = ?1 AND until > ?2').bind(pid, now),
  ]);
  return results[3].results[0]?.until ?? 0;
}

/** The statements that remove everything about a player: the reports about them, the ones they made, and their voice being off. */
export function voiceForgetStatements(db: D1Database, pid: string): D1PreparedStatement[] {
  return [
    db.prepare('DELETE FROM reports WHERE pid = ?1').bind(pid),
    db.prepare('DELETE FROM reports WHERE reporter = ?1').bind(pid),
    db.prepare('DELETE FROM voice_off WHERE pid = ?1').bind(pid),
  ];
}

/** The statements that remove what has done its work: reports too old to count, and voices that are on again. */
export function voiceSweepStatements(db: D1Database, now: number): D1PreparedStatement[] {
  return [
    db.prepare('DELETE FROM reports WHERE at <= ?1').bind(now - REPORT_WINDOW_MS),
    db.prepare('DELETE FROM voice_off WHERE until <= ?1').bind(now),
  ];
}
