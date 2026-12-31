-- One row for each phone that has the Apple Wallet card, holding only what
-- Apple needs to tell that phone the card changed. Both codes come from Apple
-- and name nobody. The row goes when the card is removed.
CREATE TABLE registrations (
  device_id TEXT PRIMARY KEY NOT NULL,
  push_token TEXT NOT NULL
) WITHOUT ROWID;

-- How many registrations were written on the latest day that had any (UTC).
CREATE TABLE registration_budget (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  day TEXT NOT NULL,
  used INTEGER NOT NULL
);

INSERT INTO registration_budget (id, day, used) VALUES (1, '', 0);
