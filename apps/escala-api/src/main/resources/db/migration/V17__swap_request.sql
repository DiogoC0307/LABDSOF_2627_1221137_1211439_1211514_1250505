-- A member asks one colleague to swap two published shifts (SCRUM-68). Nothing is applied here: accepting a swap and
-- changing both schedules is SCRUM-69. Instants in UTC (ADR 0012); ends are exclusive.
-- The colleague is told in the app (RF20), with both shifts. A decline is stored so the member who asked can open the
-- request and see it, then ask someone else. A shift that starts in less than the corps notice (2 h by default) is
-- refused in the service, not stored.
-- Version 17: the main branch already uses 16 for accepting a cover (SCRUM-73). This check keeps COVER_FILLED.

-- One request between two confirmed assignments. PENDING until the colleague declines. At most one PENDING request for
-- the same pair, so asking again while the first is still open does not send a second notification.
CREATE TABLE swap_request (
    id uuid NOT NULL,
    requester_id uuid NOT NULL,
    colleague_id uuid NOT NULL,
    requester_assignment_id uuid NOT NULL,
    colleague_assignment_id uuid NOT NULL,
    requester_slot_id uuid NOT NULL,
    colleague_slot_id uuid NOT NULL,
    requester_piquete_id uuid NOT NULL,
    requester_role character varying(11) NOT NULL,
    colleague_role character varying(11) NOT NULL,
    requester_starts_at timestamp(6) with time zone NOT NULL,
    requester_ends_at timestamp(6) with time zone NOT NULL,
    colleague_starts_at timestamp(6) with time zone NOT NULL,
    colleague_ends_at timestamp(6) with time zone NOT NULL,
    week character varying(8) NOT NULL,
    status character varying(8) NOT NULL,
    created_at timestamp(6) with time zone NOT NULL,
    declined_at timestamp(6) with time zone,
    CONSTRAINT swap_request_pkey PRIMARY KEY (id),
    CONSTRAINT swap_request_requester_fkey FOREIGN KEY (requester_id) REFERENCES member (id),
    CONSTRAINT swap_request_colleague_fkey FOREIGN KEY (colleague_id) REFERENCES member (id),
    CONSTRAINT swap_request_requester_role_check CHECK (requester_role IN ('CREW_CHIEF', 'DRIVER', 'CREW_MEMBER')),
    CONSTRAINT swap_request_colleague_role_check CHECK (colleague_role IN ('CREW_CHIEF', 'DRIVER', 'CREW_MEMBER')),
    CONSTRAINT swap_request_status_check CHECK (status IN ('PENDING', 'DECLINED')),
    CONSTRAINT swap_request_requester_period_check CHECK (requester_ends_at > requester_starts_at),
    CONSTRAINT swap_request_colleague_period_check CHECK (colleague_ends_at > colleague_starts_at),
    CONSTRAINT swap_request_distinct_members_check CHECK (requester_id <> colleague_id),
    CONSTRAINT swap_request_distinct_slots_check CHECK (requester_slot_id <> colleague_slot_id)
);

CREATE UNIQUE INDEX swap_request_pending_pair_idx
    ON swap_request (requester_assignment_id, colleague_assignment_id)
    WHERE status = 'PENDING';

CREATE INDEX swap_request_requester_idx ON swap_request (requester_id, created_at DESC);
CREATE INDEX swap_request_colleague_idx ON swap_request (colleague_id, created_at DESC);

-- The colleague is asked (SWAP_REQUESTED) and the member who asked is told of a decline (SWAP_DECLINED). Both shifts
-- are the notification's own times (theirs: starts_at) and previous times (the colleague's shift). counterpart_role is
-- the function of that second shift. The PWA writes the text from these fields. COVER_FILLED stays (SCRUM-73).
ALTER TABLE notification
    ADD COLUMN swap_request_id uuid,
    ADD COLUMN counterpart_role character varying(11),
    DROP CONSTRAINT notification_type_check,
    ADD CONSTRAINT notification_type_check CHECK (type IN ('WEEKLY_SCHEDULE_PUBLISHED', 'ADDED_TO_SHIFT',
        'REMOVED_FROM_SHIFT', 'SHIFT_TIMES_CHANGED', 'SHIFT_CANCELLED', 'SLOT_OPENED', 'COVER_REQUESTED',
        'COVER_ESCALATED', 'COVER_FILLED', 'SWAP_REQUESTED', 'SWAP_DECLINED')),
    ADD CONSTRAINT notification_counterpart_role_check CHECK (counterpart_role IN ('CREW_CHIEF', 'DRIVER', 'CREW_MEMBER'));

CREATE INDEX notification_swap_request_idx ON notification (swap_request_id);
