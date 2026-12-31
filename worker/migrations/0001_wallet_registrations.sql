-- One row for each phone that has the Apple Wallet card, holding only what
-- Apple needs to tell that phone the card changed. Both codes come from Apple
-- and name nobody. The row goes when the card is removed.
CREATE TABLE registrations (
  device_id TEXT PRIMARY KEY NOT NULL,
  push_token TEXT NOT NULL,
  -- Random, and new each time the phone registers. Clearing up after a signal
  -- names this, so it cannot remove a phone that registered in the meantime.
  generation TEXT NOT NULL
) WITHOUT ROWID;

-- What the limits are checked against. The number of phones is kept, not
-- counted, because D1 charges for each row a count reads and even a refused
-- request would read them all. The day is the database's own, in UTC, and never
-- goes back.
CREATE TABLE registration_totals (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  phones INTEGER NOT NULL,
  day TEXT NOT NULL,
  written INTEGER NOT NULL
);

INSERT INTO registration_totals (id, phones, day, written) VALUES (1, 0, '', 0);

-- Triggers, so that no statement can change a phone and leave the totals behind.
CREATE TRIGGER registration_added AFTER INSERT ON registrations BEGIN
  UPDATE registration_totals SET phones = phones + 1, written = CASE WHEN day >= date('now') THEN written + 1 ELSE 1 END, day = max(day, date('now'));
END;

CREATE TRIGGER registration_renewed AFTER UPDATE ON registrations BEGIN
  UPDATE registration_totals SET written = CASE WHEN day >= date('now') THEN written + 1 ELSE 1 END, day = max(day, date('now'));
END;

CREATE TRIGGER registration_removed AFTER DELETE ON registrations BEGIN
  UPDATE registration_totals SET phones = phones - 1;
END;

-- The published card, by its file's ETag, and when it changed (Unix seconds).
CREATE TABLE published_card (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  etag TEXT NOT NULL,
  changed_at INTEGER NOT NULL
);

INSERT INTO published_card (id, etag, changed_at) VALUES (1, '', 0);
