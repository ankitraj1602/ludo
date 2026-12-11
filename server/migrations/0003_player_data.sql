-- What it takes to delete a player's data, and to move a player to another phone.

-- Which saved groups each player is in. A group lives in a room of its own, which
-- only its members can find; this is how the server finds them all when a player
-- asks for their data to be deleted. Written once, when a group is first kept.
CREATE TABLE members (
  pid TEXT NOT NULL,
  grp TEXT NOT NULL,
  PRIMARY KEY (pid, grp)
) WITHOUT ROWID;
CREATE INDEX members_grp ON members (grp);

-- Players whose data was deleted in the last two days. A game that was still on
-- when they asked names them when it ends; with this, its result is not written
-- back into the records that were just deleted. Rows are removed after two days.
CREATE TABLE forgotten (
  pid TEXT PRIMARY KEY,
  at  INTEGER NOT NULL
) WITHOUT ROWID;

-- A player on the way to another phone: what the old phone handed over, under
-- the number it was shown, for ten minutes or until the new phone has taken it.
CREATE TABLE moves (
  code    TEXT PRIMARY KEY,
  data    TEXT NOT NULL,
  expires INTEGER NOT NULL
) WITHOUT ROWID;
