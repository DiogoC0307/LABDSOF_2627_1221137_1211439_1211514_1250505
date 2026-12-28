-- SCRUM-177, ADR 0022: the corps' weekly and extra hour limits, one value for professionals and one for volunteers. They
-- were configuration of elegibilidade-worker; the admin now changes them in the app, and every change is kept.
-- Only new tables: the previous version never reads them, so it keeps working on a rollback.
-- hour_limits has one row, created here with the worker's defaults. changed_by is null until someone changes a value.

CREATE TABLE hour_limits (
    id integer NOT NULL,
    weekly_professional integer NOT NULL,
    weekly_volunteer integer NOT NULL,
    extra_professional integer NOT NULL,
    extra_volunteer integer NOT NULL,
    changed_by uuid,
    changed_at timestamp(6) with time zone,
    CONSTRAINT hour_limits_pkey PRIMARY KEY (id),
    CONSTRAINT hour_limits_one_row_check CHECK (id = 1),
    CONSTRAINT hour_limits_range_check CHECK (weekly_professional BETWEEN 1 AND 168
        AND weekly_volunteer BETWEEN 1 AND 168
        AND extra_professional BETWEEN 1 AND 168
        AND extra_volunteer BETWEEN 1 AND 168),
    CONSTRAINT hour_limits_changed_by_fk FOREIGN KEY (changed_by) REFERENCES member (id)
);

INSERT INTO hour_limits (id, weekly_professional, weekly_volunteer, extra_professional, extra_volunteer)
VALUES (1, 40, 24, 10, 8);

-- One row for each value that changed
CREATE TABLE hour_limit_change (
    id uuid NOT NULL,
    limit_name character varying(30) NOT NULL,
    old_value integer NOT NULL,
    new_value integer NOT NULL,
    changed_by uuid NOT NULL,
    changed_at timestamp(6) with time zone NOT NULL,
    CONSTRAINT hour_limit_change_pkey PRIMARY KEY (id),
    CONSTRAINT hour_limit_change_limit_name_check
        CHECK (limit_name IN ('WEEKLY_PROFESSIONAL', 'WEEKLY_VOLUNTEER', 'EXTRA_PROFESSIONAL', 'EXTRA_VOLUNTEER')),
    CONSTRAINT hour_limit_change_changed_by_fk FOREIGN KEY (changed_by) REFERENCES member (id)
);
