-- SCRUM-79 / RF24: an assignment is confirmed only with a current ELIGIBLE evaluation. The audit stores that
-- evaluation and the engine version (RF23). A swap waits for its own checks (purpose SWAP) and is not applied before
-- they arrive. An answer that is not newer than the one stored is ignored.

ALTER TABLE assignment
    ADD COLUMN evaluation_event_id uuid,
    ADD COLUMN changed_at timestamp(6) with time zone;

UPDATE assignment SET changed_at = proposed_at WHERE changed_at IS NULL;

ALTER TABLE assignment ALTER COLUMN changed_at SET NOT NULL;

-- One side of a swap: the member checked for the shift they would take. Its id is the assignmentId of AvaliacaoPedida.
CREATE TABLE swap_check (
    id uuid NOT NULL,
    swap_request_id uuid NOT NULL,
    member_id uuid NOT NULL,
    slot_id uuid NOT NULL,
    evaluation_state character varying(9) NOT NULL,
    result character varying(10),
    violated_rules character varying(255),
    engine_version character varying(64),
    evaluated_at timestamp(6) with time zone,
    evaluation_event_id uuid,
    CONSTRAINT swap_check_pkey PRIMARY KEY (id),
    CONSTRAINT swap_check_request_fkey FOREIGN KEY (swap_request_id) REFERENCES swap_request (id),
    CONSTRAINT swap_check_member_fkey FOREIGN KEY (member_id) REFERENCES member (id),
    CONSTRAINT swap_check_state_check CHECK (evaluation_state IN ('PENDING', 'EVALUATED', 'FAILED')),
    CONSTRAINT swap_check_result_check CHECK (result IN ('ELIGIBLE', 'INELIGIBLE'))
);

CREATE INDEX swap_check_request_idx ON swap_check (swap_request_id);

-- Who confirmed an assignment, and which evaluation allowed it (RF23).
CREATE TABLE assignment_confirmation (
    id uuid NOT NULL,
    assignment_id uuid NOT NULL,
    evaluation_id uuid,
    engine_version character varying(64) NOT NULL,
    confirmed_by uuid NOT NULL,
    confirmed_at timestamp(6) with time zone NOT NULL,
    CONSTRAINT assignment_confirmation_pkey PRIMARY KEY (id),
    CONSTRAINT assignment_confirmation_assignment_fkey FOREIGN KEY (assignment_id) REFERENCES assignment (id),
    CONSTRAINT assignment_confirmation_member_fkey FOREIGN KEY (confirmed_by) REFERENCES member (id)
);
