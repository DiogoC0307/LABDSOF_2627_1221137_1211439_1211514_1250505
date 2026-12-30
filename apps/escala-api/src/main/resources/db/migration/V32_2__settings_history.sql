-- Every change of these settings, as hour_limit_change keeps those of the limits: one row for each value that changed,
-- never updated nor deleted. The values are text, as they are of different kinds; approving roles are codes with commas.
CREATE TABLE corps_setting_change (
    id uuid NOT NULL,
    setting character varying(30) NOT NULL,
    old_value character varying(255) NOT NULL,
    new_value character varying(255) NOT NULL,
    changed_by uuid NOT NULL,
    changed_at timestamp(6) with time zone NOT NULL,
    CONSTRAINT corps_setting_change_pkey PRIMARY KEY (id),
    CONSTRAINT corps_setting_change_setting_check CHECK (setting IN ('APPROVAL_REQUIRED', 'APPROVING_ROLES',
        'OVERLOAD_MULTIPLE', 'OVERLOAD_MINIMUM', 'CERTIFICATION_WARNING_DAYS')),
    CONSTRAINT corps_setting_change_changed_by_fkey FOREIGN KEY (changed_by) REFERENCES member (id)
);
