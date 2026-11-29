-- SCRUM-70 / RF42: the member is asked to confirm a shift through a notification, which names the slot to answer for.
ALTER TABLE notification
    ADD COLUMN slot_id uuid,
    DROP CONSTRAINT notification_type_check,
    ADD CONSTRAINT notification_type_check CHECK (type IN ('WEEKLY_SCHEDULE_PUBLISHED', 'ADDED_TO_SHIFT',
        'REMOVED_FROM_SHIFT', 'SHIFT_TIMES_CHANGED', 'SHIFT_CANCELLED', 'SLOT_OPENED', 'COVER_REQUESTED',
        'COVER_ESCALATED', 'COVER_FILLED', 'SWAP_REQUESTED', 'SWAP_DECLINED', 'SHIFT_CONFIRMATION_REQUESTED'));
