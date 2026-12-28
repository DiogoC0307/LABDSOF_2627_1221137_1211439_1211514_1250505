-- SCRUM-177, ADR 0022 (RF23): the hour limits each evaluation used, in hours, received with the request or, without
-- them, from the worker's configuration.
-- Only new nullable columns: evaluations made before this have none, and the previous version ignores them on a rollback.

ALTER TABLE evaluation
    ADD COLUMN weekly_limit_professional integer,
    ADD COLUMN weekly_limit_volunteer integer,
    ADD COLUMN extra_limit_professional integer,
    ADD COLUMN extra_limit_volunteer integer;
