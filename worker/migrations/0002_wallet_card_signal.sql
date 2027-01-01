-- Which details of the Apple Wallet card phones have been told about, so that
-- each phone is signalled once when the published card shows something new
-- (worker/src/wallet-signal.ts). "Details" is the code that
-- app/libs/wallet-card/details.ts reads from a card.
CREATE TABLE card_signal (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  -- The published card's details at the last check.
  seen TEXT,
  -- The details every phone was last told. Empty until the first check.
  told TEXT,
  -- The details being sent: the last ones seen on two checks in a row.
  target TEXT,
  -- Details of a card Wallet was sent without saying which phone asked, while
  -- phones waited or that card was not both told and being sent. Empty text for
  -- more than one, or one that could not be read.
  handed TEXT,
  -- When every phone was last queued for a withdrawn card (Unix seconds), since
  -- the latest new card.
  recalled INTEGER,
  -- When phones began waiting, or may have (Unix seconds). Empty says that
  -- none does, so a check with nothing to do reads no phones.
  since INTEGER,
  failed INTEGER NOT NULL DEFAULT 0,
  -- How many times the queue of waiting phones has been read to send to it.
  sends INTEGER NOT NULL DEFAULT 0,
  -- Where the queue of waiting phones was left, so that phones Apple refuses
  -- take turns and cannot keep others waiting. It is a random code of this
  -- site's own, which says nothing about a phone once the phone is gone.
  last_tried TEXT NOT NULL DEFAULT '',
  -- A check holds the table until then, so that only one sends at a time.
  busy_until INTEGER NOT NULL DEFAULT 0
);

INSERT INTO card_signal (id) VALUES (1);

-- The details this phone was last told. Without any, it counts as told what
-- every phone was: the Worker from before this migration stores none.
ALTER TABLE registrations ADD COLUMN told TEXT;
-- Details of the first card the site handed this phone, or may have, that it
-- was not told of, kept until Apple accepts a signal. Empty for a card that
-- could not be read.
ALTER TABLE registrations ADD COLUMN served TEXT;
-- The send (card_signal.sends) during which the site last handed this phone a
-- card other than the one being sent.
ALTER TABLE registrations ADD COLUMN overtaken_in INTEGER;

-- A check looks phones up by push token, and reads of the whole table for each
-- would use up the database's daily allowance.
CREATE INDEX registrations_push_token ON registrations (push_token);

-- Marking a phone is not a registration, so it must not count against the
-- day's limit on those.
DROP TRIGGER registration_renewed;
CREATE TRIGGER registration_renewed AFTER UPDATE OF device_id, push_token, generation ON registrations BEGIN
  UPDATE registration_totals SET written = CASE WHEN day >= date('now') THEN written + 1 ELSE 1 END, day = max(day, date('now'));
END;
