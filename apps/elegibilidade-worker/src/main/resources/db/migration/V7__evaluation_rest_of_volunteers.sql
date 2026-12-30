-- SCRUM-203, ADR 0024 (RF23): the rest of the volunteers that each evaluation used, in hours; rest_after_short_shift is
-- now only the professionals'. A new nullable column: evaluations made before this have none.
ALTER TABLE evaluation
    ADD COLUMN rest_after_volunteer_shift integer;
