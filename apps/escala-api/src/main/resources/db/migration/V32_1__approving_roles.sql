-- SCRUM-203, RN11: with approval on, every supervisor approves swaps and covers, and the admin chooses who else may: the
-- admins, and members of the ranks listed here, whatever they may do in the app. Before, approving_rank said which
-- supervisors could; it is no longer read, and stays so that the previous version keeps working on a rollback.
ALTER TABLE corps_settings
    ADD COLUMN admins_approve boolean NOT NULL DEFAULT false;

CREATE TABLE corps_settings_approving_rank (
    corps_settings_id smallint NOT NULL,
    rank character varying(30) NOT NULL,
    CONSTRAINT corps_settings_approving_rank_pkey PRIMARY KEY (corps_settings_id, rank),
    CONSTRAINT corps_settings_approving_rank_settings_fkey FOREIGN KEY (corps_settings_id) REFERENCES corps_settings (id),
    CONSTRAINT corps_settings_approving_rank_rank_check CHECK (rank IN ('CADET', 'TRAINEE', 'FIREFIGHTER_3RD_CLASS',
        'FIREFIGHTER_2ND_CLASS', 'FIREFIGHTER_1ST_CLASS', 'SUB_CHIEF', 'CHIEF', 'OFFICER', 'COMMANDER'))
);
