-- Whether a member is a professional or a volunteer (SCRUM-159): RN13 and RN14 apply only to volunteers, and RN07 has
-- different values for each.
-- Only a new column with a default: the previous version never reads it and still inserts members without it, so it
-- keeps working on a rollback.
-- While sign-in is mocked only synthetic members exist (09, T-01): they all become professionals except the synthetic
-- member, a volunteer, so the volunteer rules have someone to apply to.

ALTER TABLE member
    ADD COLUMN service_type character varying(20) NOT NULL DEFAULT 'PROFESSIONAL',
    ADD CONSTRAINT member_service_type_check CHECK (service_type IN ('PROFESSIONAL', 'VOLUNTEER'));

UPDATE member SET service_type = 'VOLUNTEER' WHERE id = '00000000-0000-4000-8000-000000000001';
