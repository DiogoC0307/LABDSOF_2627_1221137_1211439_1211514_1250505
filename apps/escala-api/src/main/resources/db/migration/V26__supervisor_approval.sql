-- Supervisor approval when the corps requires it (SCRUM-74, RN11, RF18; D-01 option C). The supervisor is informed by
-- default; the admin can turn approval on for the corps. With approval on, an accepted swap or cover waits for the
-- supervisor and nothing changes until they approve. A rejection keeps its reason so the members can see it.
-- Instants in UTC (ADR 0012).

-- The corps' settings: one row, as there is one corps per installation. approving_rank (RN11) is the lowest rank of a
-- supervisor who may approve; null means any supervisor. Who changed them last, and when.
CREATE TABLE corps_settings (
    id smallint NOT NULL,
    approval_required boolean NOT NULL DEFAULT false,
    approving_rank character varying(30),
    updated_by uuid,
    updated_at timestamp(6) with time zone,
    CONSTRAINT corps_settings_pkey PRIMARY KEY (id),
    CONSTRAINT corps_settings_single_row_check CHECK (id = 1),
    CONSTRAINT corps_settings_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES member (id),
    CONSTRAINT corps_settings_approving_rank_check CHECK (approving_rank IN ('CADET', 'TRAINEE', 'FIREFIGHTER_3RD_CLASS',
        'FIREFIGHTER_2ND_CLASS', 'FIREFIGHTER_1ST_CLASS', 'SUB_CHIEF', 'CHIEF', 'OFFICER', 'COMMANDER'))
);

INSERT INTO corps_settings (id, approval_required) VALUES (1, false);

-- A swap the colleague accepted waits in AWAITING_APPROVAL; the supervisor applies it (ACCEPTED) or rejects it
-- (REJECTED, with a reason). version: an approval and a rejection sent at once, only one is stored (RNF05).
ALTER TABLE swap_request
    ALTER COLUMN status TYPE character varying(17),
    ADD COLUMN approval_requested_at timestamp(6) with time zone,
    ADD COLUMN decided_by uuid,
    ADD COLUMN decided_at timestamp(6) with time zone,
    ADD COLUMN rejection_reason character varying(500),
    ADD COLUMN version bigint NOT NULL DEFAULT 0,
    DROP CONSTRAINT swap_request_status_check,
    ADD CONSTRAINT swap_request_status_check CHECK (status IN ('PENDING', 'DECLINED', 'ACCEPTED', 'AWAITING_APPROVAL',
        'REJECTED')),
    ADD CONSTRAINT swap_request_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES member (id),
    ADD CONSTRAINT swap_request_rejection_check CHECK ((status = 'REJECTED') = (rejection_reason IS NOT NULL));

-- A cover a member accepted waits in AWAITING with who accepted it; the supervisor fills it (FILLED) or sends it back
-- to the other members asked (OPEN, UC05 3a). The last rejection's reason and who decided are kept.
ALTER TABLE cover_request
    ALTER COLUMN status TYPE character varying(8),
    ADD COLUMN awaiting_member_id uuid,
    ADD COLUMN awaiting_since timestamp(6) with time zone,
    ADD COLUMN decided_by uuid,
    ADD COLUMN decided_at timestamp(6) with time zone,
    ADD COLUMN rejection_reason character varying(500),
    DROP CONSTRAINT cover_request_status_check,
    ADD CONSTRAINT cover_request_status_check CHECK (status IN ('OPEN', 'AWAITING', 'FILLED', 'CLOSED')),
    ADD CONSTRAINT cover_request_awaiting_member_fkey FOREIGN KEY (awaiting_member_id) REFERENCES member (id),
    ADD CONSTRAINT cover_request_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES member (id),
    ADD CONSTRAINT cover_request_awaiting_check CHECK ((status = 'AWAITING') = (awaiting_member_id IS NOT NULL)
        AND (awaiting_member_id IS NULL) = (awaiting_since IS NULL));

-- One request per slot that is still to be covered, open or waiting for the supervisor.
DROP INDEX cover_request_open_slot_idx;
CREATE UNIQUE INDEX cover_request_open_slot_idx ON cover_request (slot_id) WHERE status IN ('OPEN', 'AWAITING');

-- REJECTED: the supervisor rejected the member's acceptance; the offer is no longer valid.
ALTER TABLE cover_offer
    DROP CONSTRAINT cover_offer_withdrawn_check,
    ADD CONSTRAINT cover_offer_withdrawn_check CHECK (withdrawn_reason IN ('UNAVAILABLE', 'ON_DUTY', 'REJECTED'));

-- SWAP_APPROVAL_REQUESTED and COVER_APPROVAL_REQUESTED go to the supervisors who may approve. SWAP_REJECTED goes to
-- both members, COVER_APPROVED and COVER_REJECTED to the member who accepted. note: the rejection's reason.
ALTER TABLE notification
    ADD COLUMN note character varying(500),
    DROP CONSTRAINT notification_type_check,
    ADD CONSTRAINT notification_type_check CHECK (type IN ('WEEKLY_SCHEDULE_PUBLISHED', 'ADDED_TO_SHIFT',
        'REMOVED_FROM_SHIFT', 'SHIFT_TIMES_CHANGED', 'SHIFT_CANCELLED', 'SLOT_OPENED', 'COVER_REQUESTED',
        'COVER_ESCALATED', 'COVER_FILLED', 'SWAP_REQUESTED', 'SWAP_DECLINED', 'SHIFT_CONFIRMATION_REQUESTED',
        'SWAP_APPLIED', 'SHIFT_CONFIRMATION_EXPIRED', 'SWAP_APPROVAL_REQUESTED', 'SWAP_REJECTED',
        'COVER_APPROVAL_REQUESTED', 'COVER_APPROVED', 'COVER_REJECTED'));
