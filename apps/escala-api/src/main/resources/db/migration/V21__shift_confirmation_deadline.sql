-- SCRUM-71 AC2: a member who does not answer by the deadline loses the slot and is told.
ALTER TABLE slot
    DROP CONSTRAINT slot_presence_status_check,
    ADD CONSTRAINT slot_presence_status_check
        CHECK (presence_status IN ('UNCONFIRMED', 'COMING', 'CANNOT_COME', 'NO_ANSWER'));

ALTER TABLE notification
    DROP CONSTRAINT notification_type_check,
    ADD CONSTRAINT notification_type_check CHECK (type IN ('WEEKLY_SCHEDULE_PUBLISHED', 'ADDED_TO_SHIFT',
        'REMOVED_FROM_SHIFT', 'SHIFT_TIMES_CHANGED', 'SHIFT_CANCELLED', 'SLOT_OPENED', 'COVER_REQUESTED',
        'COVER_ESCALATED', 'COVER_FILLED', 'SWAP_REQUESTED', 'SWAP_DECLINED', 'SHIFT_CONFIRMATION_REQUESTED',
        'SWAP_APPLIED', 'SHIFT_CONFIRMATION_EXPIRED'));
