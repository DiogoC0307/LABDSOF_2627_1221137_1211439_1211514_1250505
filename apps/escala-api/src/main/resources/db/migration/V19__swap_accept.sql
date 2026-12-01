-- Accepting a swap applies it (SCRUM-69). The two published assignments exchange holders. No worker check (SCRUM-79).
-- SWAP_APPLIED tells both members and the supervisor. COVER_FILLED and SHIFT_CONFIRMATION_REQUESTED stay.

ALTER TABLE swap_request
    ADD COLUMN accepted_at timestamp(6) with time zone,
    DROP CONSTRAINT swap_request_status_check,
    ADD CONSTRAINT swap_request_status_check CHECK (status IN ('PENDING', 'DECLINED', 'ACCEPTED'));

ALTER TABLE notification
    DROP CONSTRAINT notification_type_check,
    ADD CONSTRAINT notification_type_check CHECK (type IN ('WEEKLY_SCHEDULE_PUBLISHED', 'ADDED_TO_SHIFT',
        'REMOVED_FROM_SHIFT', 'SHIFT_TIMES_CHANGED', 'SHIFT_CANCELLED', 'SLOT_OPENED', 'COVER_REQUESTED',
        'COVER_ESCALATED', 'COVER_FILLED', 'SWAP_REQUESTED', 'SWAP_DECLINED', 'SHIFT_CONFIRMATION_REQUESTED',
        'SWAP_APPLIED'));
