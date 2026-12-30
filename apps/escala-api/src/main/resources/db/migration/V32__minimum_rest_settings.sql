-- SCRUM-203, ADR 0024: the minimum rest after a shift (RN07) and the limit on a volunteer's shift (RN14) were
-- configuration of elegibilidade-worker; the admin now changes them in the app too. The row starts with the worker's
-- defaults. Only new columns with a default and a wider check, so the previous version keeps working on a rollback; it
-- cannot read a hour_limit_change row with one of the new names (see Rollback in deployment-and-operations.md).

ALTER TABLE hour_limits
    ADD COLUMN rest_after_short_shift integer NOT NULL DEFAULT 11,
    ADD COLUMN rest_after_day_shift integer NOT NULL DEFAULT 24,
    ADD COLUMN rest_after_night_shift integer NOT NULL DEFAULT 48,
    ADD COLUMN rest_after_full_day_shift integer NOT NULL DEFAULT 72,
    ADD COLUMN volunteer_shift_limit integer NOT NULL DEFAULT 12,
    ADD CONSTRAINT hour_limits_rest_check CHECK (rest_after_short_shift BETWEEN 1 AND 72
        AND rest_after_day_shift BETWEEN 1 AND 72
        AND rest_after_night_shift BETWEEN 1 AND 72
        AND rest_after_full_day_shift BETWEEN 1 AND 72),
    ADD CONSTRAINT hour_limits_volunteer_shift_check CHECK (volunteer_shift_limit BETWEEN 1 AND 24);

ALTER TABLE hour_limit_change
    DROP CONSTRAINT hour_limit_change_limit_name_check,
    ADD CONSTRAINT hour_limit_change_limit_name_check
        CHECK (limit_name IN ('WEEKLY_PROFESSIONAL', 'WEEKLY_VOLUNTEER', 'EXTRA_PROFESSIONAL', 'EXTRA_VOLUNTEER',
            'VOLUNTEER_SHIFT_LIMIT', 'REST_AFTER_SHORT_SHIFT', 'REST_AFTER_DAY_SHIFT', 'REST_AFTER_NIGHT_SHIFT',
            'REST_AFTER_FULL_DAY_SHIFT'));
