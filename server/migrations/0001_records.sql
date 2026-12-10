-- A player's record in each kind of game with strangers. One row per player and kind,
-- written once when a game ends.
CREATE TABLE records (
  pid     TEXT    NOT NULL,
  board   TEXT    NOT NULL,
  games   INTEGER NOT NULL DEFAULT 0,
  wins    INTEGER NOT NULL DEFAULT 0,
  -- Wins in a row up to now, and the longest such run.
  streak  INTEGER NOT NULL DEFAULT 0,
  best    INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL,
  PRIMARY KEY (pid, board)
) WITHOUT ROWID;
