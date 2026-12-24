-- SCRUM-82 (RF44): a member's private cover balance. The counts come from cover_request (who filled it, whose slot it
-- was, and when); only whether the member hid the card is kept here, so it stays hidden on every device. A member with
-- no row sees the card. Instants in UTC (ADR 0012).
CREATE TABLE cover_balance_preference (
    member_id uuid NOT NULL,
    hidden boolean NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    CONSTRAINT cover_balance_preference_pkey PRIMARY KEY (member_id),
    CONSTRAINT cover_balance_preference_member_fkey FOREIGN KEY (member_id) REFERENCES member (id)
);

-- The two counts of the balance, by member and by when the request was filled
CREATE INDEX cover_request_filled_by_idx ON cover_request (filled_by_member_id, filled_at) WHERE status = 'FILLED';
CREATE INDEX cover_request_vacated_filled_idx ON cover_request (vacated_member_id, filled_at) WHERE status = 'FILLED';
