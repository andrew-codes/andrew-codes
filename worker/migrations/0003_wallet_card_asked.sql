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

-- Where a round has got to is a phone's push token. Once the last registration
-- with it goes, the one before it takes its place, so that no code of a removed
-- card is kept and the round goes on from the same point.
CREATE TRIGGER repeat_place_removed AFTER DELETE ON registrations
WHEN old.push_token = (SELECT repeat_from FROM card_signal) AND NOT EXISTS (SELECT 1 FROM registrations WHERE push_token = old.push_token) BEGIN
  UPDATE card_signal SET repeat_from = coalesce((SELECT max(push_token) FROM registrations WHERE push_token < old.push_token), '');
END;

CREATE TRIGGER repeat_place_replaced AFTER UPDATE OF push_token ON registrations
WHEN old.push_token = (SELECT repeat_from FROM card_signal) AND NOT EXISTS (SELECT 1 FROM registrations WHERE push_token = old.push_token) BEGIN
  UPDATE card_signal SET repeat_from = coalesce((SELECT max(push_token) FROM registrations WHERE push_token < old.push_token), '');
END;
