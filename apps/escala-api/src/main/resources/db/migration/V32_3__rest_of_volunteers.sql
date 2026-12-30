-- SCRUM-203, ADR 0024: the rest of the volunteers, after any shift, is no longer the rest of the professionals after a
-- shift under 12 h. It starts with the value that was for both. Only a new column with a default and a wider check, so
-- the previous version keeps working on a rollback.
ALTER TABLE hour_limits
    ADD COLUMN rest_after_volunteer_shift integer NOT NULL DEFAULT 11,
    ADD CONSTRAINT hour_limits_volunteer_rest_check CHECK (rest_after_volunteer_shift BETWEEN 1 AND 72);

UPDATE hour_limits SET rest_after_volunteer_shift = rest_after_short_shift;

ALTER TABLE hour_limit_change
    DROP CONSTRAINT hour_limit_change_limit_name_check,
    ADD CONSTRAINT hour_limit_change_limit_name_check
        CHECK (limit_name IN ('WEEKLY_PROFESSIONAL', 'WEEKLY_VOLUNTEER', 'EXTRA_PROFESSIONAL', 'EXTRA_VOLUNTEER',
            'VOLUNTEER_SHIFT_LIMIT', 'REST_AFTER_VOLUNTEER_SHIFT', 'REST_AFTER_SHORT_SHIFT', 'REST_AFTER_DAY_SHIFT',
            'REST_AFTER_NIGHT_SHIFT', 'REST_AFTER_FULL_DAY_SHIFT'));
