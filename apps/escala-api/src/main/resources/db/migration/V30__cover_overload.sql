-- SCRUM-83 (RF45, the §5.5 counter-metric): the supervisor is warned when a member's covers in a calendar month (Lisbon)
-- are more than overload_multiple times the corps' average of that month, and at least overload_minimum. Both are set
-- per corps; the defaults are those decided on 2026-12-06 (2x and 3). Only new columns with defaults, a new table and a
-- wider check, so the previous version keeps working on a rollback.
ALTER TABLE corps_settings
    ADD COLUMN overload_multiple numeric(3, 1) NOT NULL DEFAULT 2.0,
    ADD COLUMN overload_minimum smallint NOT NULL DEFAULT 3,
    ADD CONSTRAINT corps_settings_overload_check CHECK (overload_multiple BETWEEN 1.0 AND 10.0
        AND overload_minimum BETWEEN 1 AND 31);

-- One warning per member per month (AC3): the row is written with the first one, so a later cover sends none.
-- month is the Lisbon calendar month, as 2026-12.
CREATE TABLE cover_overload_warning (
    member_id uuid NOT NULL,
    month character(7) NOT NULL,
    covers integer NOT NULL,
    warned_at timestamp(6) with time zone NOT NULL,
    CONSTRAINT cover_overload_warning_pkey PRIMARY KEY (member_id, month),
    CONSTRAINT cover_overload_warning_member_fkey FOREIGN KEY (member_id) REFERENCES member (id)
);

ALTER TABLE notification
    DROP CONSTRAINT notification_type_check,
    ADD CONSTRAINT notification_type_check CHECK (type IN ('WEEKLY_SCHEDULE_PUBLISHED', 'ADDED_TO_SHIFT',
        'REMOVED_FROM_SHIFT', 'SHIFT_TIMES_CHANGED', 'SHIFT_CANCELLED', 'SLOT_OPENED', 'COVER_REQUESTED',
        'COVER_ESCALATED', 'COVER_FILLED', 'SWAP_REQUESTED', 'SWAP_DECLINED', 'SHIFT_CONFIRMATION_REQUESTED',
        'SWAP_APPLIED', 'SHIFT_CONFIRMATION_EXPIRED', 'SWAP_APPROVAL_REQUESTED', 'SWAP_REJECTED',
        'COVER_APPROVAL_REQUESTED', 'COVER_APPROVED', 'COVER_REJECTED', 'EXTRA_HOURS_REQUESTED',
        'EXTRA_HOURS_CONTESTED', 'EXTRA_HOURS_APPROVED', 'EXTRA_HOURS_REJECTED', 'EXTRA_HOURS_REJECTED_AGAIN',
        'COVER_OVERLOAD'));
