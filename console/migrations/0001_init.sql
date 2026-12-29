-- One row for each time somebody registered on a computer. Times are in seconds.
-- key_hash belongs to the app that made the row: only it can change the row later.
CREATE TABLE people (
  id TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  version TEXT NOT NULL,
  agreed_to INTEGER NOT NULL,  -- which wording of the notice they agreed to
  joined_at INTEGER NOT NULL,
  used_at INTEGER NOT NULL
);
CREATE INDEX people_email ON people (email);

-- What GitHub said the installer's download count was, at the end of each day.
CREATE TABLE downloads (
  day TEXT NOT NULL,
  version TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (day, version)
);
