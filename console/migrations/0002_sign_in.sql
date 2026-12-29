-- Where the owner is signed in. The id is a hash, so a copy of this table opens nothing.
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  until INTEGER NOT NULL
);
