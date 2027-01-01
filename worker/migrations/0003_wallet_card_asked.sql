-- Apple accepting a signal does not say that it reached the phone. This is the
-- details of the card a phone asked what changed for since it was last
-- signalled, and empty until it has. It holds no time.
ALTER TABLE registrations ADD COLUMN asked TEXT;

-- The public status looks for a phone that has not asked, and reading the whole
-- table each time would use up the database's daily allowance.
CREATE INDEX registrations_asked ON registrations (asked);

-- When the current card was first sent (Unix seconds), and how many of the
-- repeat signals for it have gone out.
ALTER TABLE card_signal ADD COLUMN sent_at INTEGER;
ALTER TABLE card_signal ADD COLUMN repeats INTEGER NOT NULL DEFAULT 0;

-- Phones already told of the card count as not asked. Without a time for that
-- card they would get no repeat signal, so its repeats count from now.
UPDATE card_signal SET sent_at = unixepoch() WHERE target IS NOT NULL;
