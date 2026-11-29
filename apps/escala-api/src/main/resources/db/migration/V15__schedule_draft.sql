-- The week a supervisor is building, saved on the server as they edit it (SCRUM-170), so a reload or another device
-- finds it again. One draft per supervisor and week. plan is the week as POST /api/v1/schedule-publications takes it
-- (JSON), checked the same way when it is saved. Members never see it: they see the week as last published. The draft
-- is removed when the supervisor discards it, and is no longer returned once they publish the week after saving it.
CREATE TABLE schedule_draft (
    id uuid NOT NULL,
    week character varying(8) NOT NULL,
    supervisor_id uuid NOT NULL,
    plan text NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    CONSTRAINT schedule_draft_pkey PRIMARY KEY (id),
    CONSTRAINT schedule_draft_week_supervisor_key UNIQUE (week, supervisor_id),
    CONSTRAINT schedule_draft_supervisor_fkey FOREIGN KEY (supervisor_id) REFERENCES member (id)
);
