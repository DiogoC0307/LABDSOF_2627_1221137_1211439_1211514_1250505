-- Shift extensions and off-hours call-outs (SCRUM-84, ADR 0022): a professional registers extra time they served, and a
-- supervisor approves it or rejects it with a reason. After a first rejection the member can contest once; a second
-- rejection is final. Published shifts never change. Instants in UTC (ADR 0012); ends are exclusive.
-- Only a new table and a new column: the previous version never reads them.

-- EXTENSION: time right after one of the member's shifts, so it starts when that shift ended (assignment_id, and
-- shift_starts_at as it was then). CALL_OUT: time outside any shift. ends_at is null only while IN_PROGRESS.
-- rejected_*: the first rejection. contested_at and contest_comment: the member's one contest. decided_*: the last
-- word, an approval or the second rejection (final_rejection_reason).
-- version: a decision names the version the supervisor read, so a late one never counts for a contested request.
CREATE TABLE extra_hours_request (
    id uuid NOT NULL,
    member_id uuid NOT NULL,
    kind character varying(9) NOT NULL,
    assignment_id uuid,
    shift_starts_at timestamp(6) with time zone,
    starts_at timestamp(6) with time zone NOT NULL,
    ends_at timestamp(6) with time zone,
    reason character varying(500) NOT NULL,
    status character varying(14) NOT NULL,
    created_at timestamp(6) with time zone NOT NULL,
    submitted_at timestamp(6) with time zone,
    rejected_by uuid,
    rejected_at timestamp(6) with time zone,
    rejection_reason character varying(500),
    contested_at timestamp(6) with time zone,
    contest_comment character varying(500),
    decided_by uuid,
    decided_at timestamp(6) with time zone,
    final_rejection_reason character varying(500),
    version bigint NOT NULL DEFAULT 0,
    CONSTRAINT extra_hours_request_pkey PRIMARY KEY (id),
    CONSTRAINT extra_hours_request_member_fkey FOREIGN KEY (member_id) REFERENCES member (id),
    CONSTRAINT extra_hours_request_assignment_fkey FOREIGN KEY (assignment_id) REFERENCES assignment (id),
    CONSTRAINT extra_hours_request_rejected_by_fkey FOREIGN KEY (rejected_by) REFERENCES member (id),
    CONSTRAINT extra_hours_request_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES member (id),
    CONSTRAINT extra_hours_request_kind_check CHECK (kind IN ('EXTENSION', 'CALL_OUT')),
    CONSTRAINT extra_hours_request_shift_check CHECK ((kind = 'EXTENSION') = (assignment_id IS NOT NULL)
        AND (assignment_id IS NULL) = (shift_starts_at IS NULL)),
    CONSTRAINT extra_hours_request_status_check CHECK (status IN ('IN_PROGRESS', 'WAITING', 'APPROVED', 'REJECTED',
        'CONTESTED', 'REJECTED_AGAIN')),
    CONSTRAINT extra_hours_request_end_check CHECK ((status = 'IN_PROGRESS') = (ends_at IS NULL)
        AND (ends_at IS NULL) = (submitted_at IS NULL)
        AND ends_at > starts_at AND ends_at <= starts_at + interval '24 hours'),
    CONSTRAINT extra_hours_request_rejection_check CHECK ((rejected_at IS NULL) = (rejected_by IS NULL)
        AND (rejected_at IS NULL) = (rejection_reason IS NULL)
        AND (status <> 'REJECTED' OR rejected_at IS NOT NULL)),
    CONSTRAINT extra_hours_request_contest_check CHECK ((contested_at IS NULL) = (contest_comment IS NULL)
        AND (contested_at IS NULL OR rejected_at IS NOT NULL)
        AND (status NOT IN ('CONTESTED', 'REJECTED_AGAIN') OR contested_at IS NOT NULL)),
    CONSTRAINT extra_hours_request_decision_check CHECK ((status IN ('APPROVED', 'REJECTED_AGAIN')) = (decided_at IS NOT NULL)
        AND (decided_at IS NULL) = (decided_by IS NULL)
        AND (status = 'REJECTED_AGAIN') = (final_rejection_reason IS NOT NULL)),
    CONSTRAINT extra_hours_request_not_own_check CHECK (rejected_by <> member_id AND decided_by <> member_id)
);

CREATE INDEX extra_hours_request_member_idx ON extra_hours_request (member_id, starts_at);
CREATE INDEX extra_hours_request_status_idx ON extra_hours_request (status);

-- At most one in progress for each member.
CREATE UNIQUE INDEX extra_hours_request_in_progress_idx ON extra_hours_request (member_id) WHERE status = 'IN_PROGRESS';

-- EXTRA_HOURS_REQUESTED and EXTRA_HOURS_CONTESTED go to the supervisors except the member themself; the others to the
-- member, with the rejection's reason in note.
ALTER TABLE notification
    ADD COLUMN extra_hours_id uuid,
    DROP CONSTRAINT notification_type_check,
    ADD CONSTRAINT notification_type_check CHECK (type IN ('WEEKLY_SCHEDULE_PUBLISHED', 'ADDED_TO_SHIFT',
        'REMOVED_FROM_SHIFT', 'SHIFT_TIMES_CHANGED', 'SHIFT_CANCELLED', 'SLOT_OPENED', 'COVER_REQUESTED',
        'COVER_ESCALATED', 'COVER_FILLED', 'SWAP_REQUESTED', 'SWAP_DECLINED', 'SHIFT_CONFIRMATION_REQUESTED',
        'SWAP_APPLIED', 'SHIFT_CONFIRMATION_EXPIRED', 'SWAP_APPROVAL_REQUESTED', 'SWAP_REJECTED',
        'COVER_APPROVAL_REQUESTED', 'COVER_APPROVED', 'COVER_REJECTED', 'EXTRA_HOURS_REQUESTED',
        'EXTRA_HOURS_CONTESTED', 'EXTRA_HOURS_APPROVED', 'EXTRA_HOURS_REJECTED', 'EXTRA_HOURS_REJECTED_AGAIN'));
