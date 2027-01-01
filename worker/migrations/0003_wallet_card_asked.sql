-- Apple accepting a signal does not say that it reached the phone. These hold no
-- time. "asked" is the details of the card a phone asked what changed for since
-- it was first signalled about it. "signalled" is the details of the card it was
-- last signalled about for the first time, empty once the site has handed it
-- another. "repeated" is how many of that card's repeats have gone to it.
ALTER TABLE registrations ADD COLUMN asked TEXT;
ALTER TABLE registrations ADD COLUMN signalled TEXT;
ALTER TABLE registrations ADD COLUMN repeated INTEGER NOT NULL DEFAULT 0;

-- The public status looks for a phone that has not asked, and reading the whole
-- table each time would use up the database's daily allowance.
CREATE INDEX registrations_asked ON registrations (asked);

-- The card that the repeats are timed for, when it was first sent (Unix
-- seconds), and how many of its repeats are over. The check fills them in, also
-- for a card sent before this.
ALTER TABLE card_signal ADD COLUMN sent_card TEXT;
ALTER TABLE card_signal ADD COLUMN sent_at INTEGER;
ALTER TABLE card_signal ADD COLUMN repeats INTEGER NOT NULL DEFAULT 0;
