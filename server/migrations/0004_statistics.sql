-- The players' records against people on other phones: strangers and friends.
-- See server/src/records.ts, which is the only thing that reads or writes them.
--
-- This takes the place of `records`, which counted games with strangers only,
-- one row per format. That table was never used by a released version of the
-- game, so what it held is not carried over.
DROP TABLE records;

-- One row for each player and game ('ludo', 'snakes'). Every game is in
-- `played`; it is also in one of `ap` (with anyone) and `fp` (with friends),
-- and in one of `p2` to `p6` and `pt` (the table: how many seats, or a game in
-- teams whatever its size). Beside each is how many of those were won.
CREATE TABLE tallies (
  pid    TEXT    NOT NULL,
  family TEXT    NOT NULL,
  played INTEGER NOT NULL DEFAULT 0,
  won    INTEGER NOT NULL DEFAULT 0,
  -- Wins in a row up to now, and the longest such run.
  streak INTEGER NOT NULL DEFAULT 0,
  best   INTEGER NOT NULL DEFAULT 0,
  ap INTEGER NOT NULL DEFAULT 0, aw INTEGER NOT NULL DEFAULT 0,
  fp INTEGER NOT NULL DEFAULT 0, fw INTEGER NOT NULL DEFAULT 0,
  p2 INTEGER NOT NULL DEFAULT 0, w2 INTEGER NOT NULL DEFAULT 0,
  p3 INTEGER NOT NULL DEFAULT 0, w3 INTEGER NOT NULL DEFAULT 0,
  p4 INTEGER NOT NULL DEFAULT 0, w4 INTEGER NOT NULL DEFAULT 0,
  p5 INTEGER NOT NULL DEFAULT 0, w5 INTEGER NOT NULL DEFAULT 0,
  p6 INTEGER NOT NULL DEFAULT 0, w6 INTEGER NOT NULL DEFAULT 0,
  pt INTEGER NOT NULL DEFAULT 0, wt INTEGER NOT NULL DEFAULT 0,
  -- Games with strangers walked out of. Shown to nobody; kept for matchmaking to use one day.
  quits  INTEGER NOT NULL DEFAULT 0,
  -- When a game was last counted, and which: a result written a second time is not counted twice.
  at     INTEGER NOT NULL,
  last   TEXT,
  PRIMARY KEY (pid, family)
) WITHOUT ROWID;

-- One row for each two people who have played in a room together, `a` being
-- the one whose id sorts first. For Ludo (l) and Snakes & Ladders (s): games
-- together, and games each won when the other did not.
CREATE TABLE pairs (
  a      TEXT    NOT NULL,
  b      TEXT    NOT NULL,
  a_name TEXT    NOT NULL,
  b_name TEXT    NOT NULL,
  lg INTEGER NOT NULL DEFAULT 0, la INTEGER NOT NULL DEFAULT 0, lb INTEGER NOT NULL DEFAULT 0,
  sg INTEGER NOT NULL DEFAULT 0, sa INTEGER NOT NULL DEFAULT 0, sb INTEGER NOT NULL DEFAULT 0,
  at     INTEGER NOT NULL,
  last   TEXT,
  PRIMARY KEY (a, b)
) WITHOUT ROWID;

-- A player's friends are the pairs they are either half of.
CREATE INDEX pairs_b ON pairs (b);
