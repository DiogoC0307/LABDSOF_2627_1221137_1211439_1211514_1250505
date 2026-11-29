-- Accepting a cover request (SCRUM-73, ADR 0021). The first member asked who accepts takes the slot at once: the
-- request becomes FILLED by one conditional update, so only the first stored answer wins, and the member holds the slot
-- through a CONFIRMED assignment of the request, not of a published week. An offer whose member's facts changed after
-- they were asked (a new unavailability, or another shift at the same time) is withdrawn: NOT_OFFERED with the reason.
-- Instants in UTC (ADR 0012).

-- Who filled the request, and when: set together with status FILLED, never otherwise. version: every change of a
-- request moves it on, so a change made from an older copy (the deadline check, a late answer) fails instead of
-- undoing an acceptance.
ALTER TABLE cover_request
    ADD COLUMN version bigint NOT NULL DEFAULT 0,
    ADD COLUMN filled_by_member_id uuid,
    ADD COLUMN filled_at timestamp(6) with time zone,
    ADD CONSTRAINT cover_request_filled_by_fkey FOREIGN KEY (filled_by_member_id) REFERENCES member (id),
    ADD CONSTRAINT cover_request_filled_check CHECK ((status = 'FILLED') = (filled_at IS NOT NULL)
        AND (filled_at IS NULL) = (filled_by_member_id IS NULL));

-- ACCEPTED: the member took the slot. withdrawn_reason: why an offer stopped being valid after the member was asked
-- (UNAVAILABLE, ON_DUTY); the offer is then NOT_OFFERED and accepting it answers 409 no_longer_eligible.
ALTER TABLE cover_offer
    ADD COLUMN withdrawn_reason character varying(11),
    ADD COLUMN withdrawn_at timestamp(6) with time zone,
    ADD COLUMN accepted_at timestamp(6) with time zone,
    DROP CONSTRAINT cover_offer_status_check,
    ADD CONSTRAINT cover_offer_status_check CHECK (status IN ('CHECKING', 'OFFERED', 'NOT_OFFERED', 'ACCEPTED')),
    ADD CONSTRAINT cover_offer_withdrawn_check CHECK (withdrawn_reason IN ('UNAVAILABLE', 'ON_DUTY')),
    ADD CONSTRAINT cover_offer_withdrawn_at_check CHECK ((withdrawn_reason IS NULL) = (withdrawn_at IS NULL));

-- An assignment comes from a published week (publication_id) or from an accepted cover request (cover_request_id),
-- never both. cover_request_id has no foreign key, as slot_id has none: the request goes with its slot when a later
-- publication removes the slot, and the assignment is kept as the record of who held it.
ALTER TABLE assignment
    ALTER COLUMN publication_id DROP NOT NULL,
    ADD COLUMN cover_request_id uuid,
    ADD CONSTRAINT assignment_origin_check CHECK (num_nonnulls(publication_id, cover_request_id) = 1);

CREATE INDEX assignment_cover_request_idx ON assignment (cover_request_id);

-- COVER_FILLED: the member who couldn't come, the others asked and the supervisor are told the slot is covered.
ALTER TABLE notification
    DROP CONSTRAINT notification_type_check,
    ADD CONSTRAINT notification_type_check CHECK (type IN ('WEEKLY_SCHEDULE_PUBLISHED', 'ADDED_TO_SHIFT',
        'REMOVED_FROM_SHIFT', 'SHIFT_TIMES_CHANGED', 'SHIFT_CANCELLED', 'SLOT_OPENED', 'COVER_REQUESTED',
        'COVER_ESCALATED', 'COVER_FILLED'));
