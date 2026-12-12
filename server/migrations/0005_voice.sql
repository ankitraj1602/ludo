-- What keeps voice notes civil. See server/src/voice.ts, which is the only
-- thing that reads or writes these. No voice note is ever stored: the tables
-- hold who reported whom, and whose voice notes are switched off.

-- One row for each two people, the second having reported the first. Reported
-- again, the row's time moves on; it does not become two reports.
CREATE TABLE reports (
  pid      TEXT    NOT NULL,
  reporter TEXT    NOT NULL,
  at       INTEGER NOT NULL,
  PRIMARY KEY (pid, reporter)
) WITHOUT ROWID;

-- For a player who has their data deleted: the reports they made.
CREATE INDEX reports_reporter ON reports (reporter);

-- The players whose voice notes are off, and until when (milliseconds since 1970).
CREATE TABLE voice_off (
  pid   TEXT    PRIMARY KEY,
  until INTEGER NOT NULL
) WITHOUT ROWID;
