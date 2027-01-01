-- Apple accepting a signal does not say that it reached the phone. This holds no
-- time: the details of the card a phone was signalled about, with "asked " before
-- them once it has asked what changed for that card.
ALTER TABLE registrations ADD COLUMN receipt TEXT;

-- The public status looks for a phone that has not asked, and reading the whole
-- table each time would use up the database's daily allowance.
CREATE INDEX registrations_receipt ON registrations (receipt);

-- The card that the repeats are timed for, when it was first sent (Unix
-- seconds), how many rounds of repeats have opened, and where the open one has
-- got to, empty once it is done. The check fills them in, also for a card sent
-- before this.
ALTER TABLE card_signal ADD COLUMN sent_card TEXT;
ALTER TABLE card_signal ADD COLUMN sent_at INTEGER;
ALTER TABLE card_signal ADD COLUMN round INTEGER NOT NULL DEFAULT 0;
ALTER TABLE card_signal ADD COLUMN repeat_from TEXT;
