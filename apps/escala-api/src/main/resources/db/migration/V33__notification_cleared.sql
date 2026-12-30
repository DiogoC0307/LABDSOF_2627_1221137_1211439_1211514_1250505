-- SCRUM-228 (RF20): when the member cleared a notification from their list; null while it is there. The row is kept, as
-- the proof that they were told. Only a new column that can be null, so the previous version keeps working on a rollback:
-- it shows the cleared ones again.
ALTER TABLE notification ADD COLUMN cleared_at timestamp(6) with time zone;

-- The bell asks for the list every 30 seconds: it does not go through all that was cleared
CREATE INDEX notification_member_uncleared_idx ON notification (member_id, created_at DESC) WHERE cleared_at IS NULL;
