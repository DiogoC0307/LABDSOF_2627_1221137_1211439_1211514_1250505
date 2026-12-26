-- SCRUM-81 (RF03): the admin sees the certifications that expire within this many days, and those already expired,
-- above the member list. 30 by default (decided on 2026-12-06), set per corps. Only a new column with a default, so the
-- previous version keeps working on a rollback.
ALTER TABLE corps_settings
    ADD COLUMN certification_warning_days smallint NOT NULL DEFAULT 30,
    ADD CONSTRAINT corps_settings_certification_warning_check CHECK (certification_warning_days BETWEEN 1 AND 365);
