-- SCRUM-86, ADR 0023 (RF23): the failed rules a supervisor may override in a direct assignment, as the codes in
-- violated_rules, and the approved extra hours received with the request, in minutes for each week by its Monday
-- ("2026-11-30=240").
-- Only new nullable columns: evaluations made before this have none, and the previous version ignores them on a rollback.

ALTER TABLE evaluation
    ADD COLUMN overridable_rules character varying(255),
    ADD COLUMN approved_extra_minutes character varying(255);
