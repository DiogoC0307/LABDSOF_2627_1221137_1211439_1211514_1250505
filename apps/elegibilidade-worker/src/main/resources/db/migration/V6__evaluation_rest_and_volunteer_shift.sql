-- SCRUM-203, ADR 0024 (RF23): the minimum rests and the limit on a volunteer's shift each evaluation used, in hours,
-- received with the request or, without them, from the worker's configuration.
-- Only new nullable columns: evaluations made before this have none, and the previous version ignores them on a rollback.

ALTER TABLE evaluation
    ADD COLUMN rest_after_short_shift integer,
    ADD COLUMN rest_after_day_shift integer,
    ADD COLUMN rest_after_night_shift integer,
    ADD COLUMN rest_after_full_day_shift integer,
    ADD COLUMN volunteer_shift_limit integer;
