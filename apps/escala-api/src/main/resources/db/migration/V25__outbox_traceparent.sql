-- SCRUM-93: the W3C traceparent of the request that wrote the outbox row, so the relay publishes the event in the same
-- trace. Null for rows written outside a span or before this version: the relay then starts a new trace, as before.
-- Only a new nullable column, so the previous version keeps working on a rollback.

ALTER TABLE outbox_event
    ADD COLUMN traceparent character varying(55);
