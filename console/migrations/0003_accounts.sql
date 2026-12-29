-- Accounts, made on the website. salt and hash are of what secret.js makes of
-- the password, so neither the password nor what is sent for it is in here.
CREATE TABLE accounts (
  email TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  salt TEXT NOT NULL,
  hash TEXT NOT NULL,
  agreed_to INTEGER NOT NULL,  -- which wording of the notice they were shown
  joined_at INTEGER NOT NULL,
  downloaded_at INTEGER
);

-- Where each of them has signed in to the app. The id is random and made by the app.
CREATE TABLE computers (
  email TEXT NOT NULL,
  id TEXT NOT NULL,
  version TEXT NOT NULL,
  used_at INTEGER NOT NULL,
  PRIMARY KEY (email, id)
);

-- From a design that no released version of the app ever used.
DROP TABLE people;
