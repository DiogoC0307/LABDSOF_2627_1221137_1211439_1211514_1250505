-- The driving licence class a shift's Driver role needs (RN03, SCRUM-161), sent to the worker as
-- slot.requiredLicenceClass for each of its Driver slots. Null is "Not required": the licence is not checked.
-- Only a new nullable column: every shift that already exists requires no class, and the previous version never reads
-- it, so it keeps working on a rollback.

ALTER TABLE piquete
    ADD COLUMN driver_licence_class character varying(5),
    ADD CONSTRAINT piquete_driver_licence_class_check
        CHECK (driver_licence_class IN ('B', 'C1', 'C', 'C1E', 'CE'));
