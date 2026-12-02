-- A slot can require its member to hold a valid TAS on the day the shift starts (RN02, SCRUM-168).
-- Only a new column with a default: every slot that already exists requires no TAS, and the previous version never
-- reads it, so it keeps working on a rollback.

ALTER TABLE slot
    ADD COLUMN requires_tas boolean NOT NULL DEFAULT false;
