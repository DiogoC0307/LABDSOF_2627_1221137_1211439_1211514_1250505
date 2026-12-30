-- SCRUM-86, ADR 0023 (RF23, RF24, RNF04): when nobody takes a cover, a supervisor assigns a member directly, with a
-- reason, and may override RN06 (unavailable) and RN12 (weekly hours). Only new tables, new columns that are null or
-- have a default, and a wider check, so the previous version keeps working on a rollback; it cannot read a notification
-- of the new type (see Rollback in deployment-and-operations.md).

-- How long nobody has to be left to ask before the supervisor is alerted, in minutes, set per corps
ALTER TABLE corps_settings
    ADD COLUMN cover_alert_wait_minutes smallint NOT NULL DEFAULT 0,
    ADD CONSTRAINT corps_settings_cover_alert_wait_check CHECK (cover_alert_wait_minutes BETWEEN 0 AND 120);

-- And its changes in the history of the settings
ALTER TABLE corps_setting_change
    DROP CONSTRAINT corps_setting_change_setting_check,
    ADD CONSTRAINT corps_setting_change_setting_check CHECK (setting IN ('APPROVAL_REQUIRED', 'APPROVING_ROLES',
        'OVERLOAD_MULTIPLE', 'OVERLOAD_MINIMUM', 'CERTIFICATION_WARNING_DAYS', 'COVER_ALERT_WAIT_MINUTES'));

-- Since when nobody is asked nor being checked; null while someone is
ALTER TABLE cover_request
    ADD COLUMN nobody_left_since timestamp(6) with time zone;

-- One member checked to be assigned directly. Its id is the assignmentId of AvaliacaoPedida (purpose CANDIDATE) and is
-- made from the facts sent, so a check with other facts is another row
CREATE TABLE direct_check (
    id uuid NOT NULL,
    cover_request_id uuid NOT NULL,
    member_id uuid NOT NULL,
    evaluation_state character varying(9) NOT NULL,
    result character varying(10),
    violated_rules character varying(255),
    overridable_rules character varying(255),
    engine_version character varying(64),
    created_at timestamp(6) with time zone NOT NULL,
    evaluated_at timestamp(6) with time zone,
    CONSTRAINT direct_check_pkey PRIMARY KEY (id),
    CONSTRAINT direct_check_request_member_key UNIQUE (cover_request_id, member_id),
    CONSTRAINT direct_check_request_fkey FOREIGN KEY (cover_request_id) REFERENCES cover_request (id) ON DELETE CASCADE,
    CONSTRAINT direct_check_member_fkey FOREIGN KEY (member_id) REFERENCES member (id),
    CONSTRAINT direct_check_state_check CHECK (evaluation_state IN ('PENDING', 'EVALUATED', 'FAILED')),
    CONSTRAINT direct_check_result_check CHECK (result IN ('ELIGIBLE', 'INELIGIBLE'))
);

-- For the gauge escala_checks_waiting, as V11 does for the others
CREATE INDEX direct_check_state_created_idx ON direct_check (evaluation_state, created_at);

-- The record of each direct assignment. It names its own member, slot and times, because a swap changes the member of the
-- assignment and a publication replaces it. No foreign key to the slot nor to the request, as in assignment: a later
-- publication can remove them, and the record stays. overridden_rules is empty when the member passed every rule.
CREATE TABLE exceptional_assignment (
    id uuid NOT NULL,
    cover_request_id uuid NOT NULL,
    piquete_id uuid NOT NULL,
    slot_id uuid NOT NULL,
    member_id uuid NOT NULL,
    starts_at timestamp(6) with time zone NOT NULL,
    ends_at timestamp(6) with time zone NOT NULL,
    overridden_rules character varying(255) NOT NULL,
    reason character varying(500) NOT NULL,
    assigned_by uuid NOT NULL,
    assigned_at timestamp(6) with time zone NOT NULL,
    engine_version character varying(64) NOT NULL,
    CONSTRAINT exceptional_assignment_pkey PRIMARY KEY (id),
    CONSTRAINT exceptional_assignment_request_key UNIQUE (cover_request_id),
    CONSTRAINT exceptional_assignment_member_fkey FOREIGN KEY (member_id) REFERENCES member (id),
    CONSTRAINT exceptional_assignment_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES member (id),
    CONSTRAINT exceptional_assignment_not_self_check CHECK (assigned_by <> member_id)
);

CREATE INDEX exceptional_assignment_slot_idx ON exceptional_assignment (slot_id);
CREATE INDEX exceptional_assignment_member_idx ON exceptional_assignment (member_id);

-- The violated rules a recorded override may cover when the week is published again
ALTER TABLE assignment
    ADD COLUMN overridable_rules character varying(255);

-- COVER_ASSIGNED: to the member a supervisor assigned directly, with the reason in note
ALTER TABLE notification
    DROP CONSTRAINT notification_type_check,
    ADD CONSTRAINT notification_type_check CHECK (type IN ('WEEKLY_SCHEDULE_PUBLISHED', 'ADDED_TO_SHIFT',
        'REMOVED_FROM_SHIFT', 'SHIFT_TIMES_CHANGED', 'SHIFT_CANCELLED', 'SLOT_OPENED', 'COVER_REQUESTED',
        'COVER_ESCALATED', 'COVER_FILLED', 'SWAP_REQUESTED', 'SWAP_DECLINED', 'SHIFT_CONFIRMATION_REQUESTED',
        'SWAP_APPLIED', 'SHIFT_CONFIRMATION_EXPIRED', 'SWAP_APPROVAL_REQUESTED', 'SWAP_REJECTED',
        'COVER_APPROVAL_REQUESTED', 'COVER_APPROVED', 'COVER_REJECTED', 'EXTRA_HOURS_REQUESTED',
        'EXTRA_HOURS_CONTESTED', 'EXTRA_HOURS_APPROVED', 'EXTRA_HOURS_REJECTED', 'EXTRA_HOURS_REJECTED_AGAIN',
        'COVER_OVERLOAD', 'COVER_ASSIGNED'));
