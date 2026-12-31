# Functional test: assign someone directly when nobody accepts a cover (SCRUM-86, D-02, ADR 0023)

- **Date:** 2026-12-30, 20:06 to 20:07, UTC (the same as Lisbon time in winter).
- **Version:** branch `feat/SCRUM-86-direct-assignment`, on `ee2bf4e0` (SCRUM-203 with `main`) plus the changes of SCRUM-86, not committed yet. Engine `REGRAS_V7`.
- **Who:** Diogo Sousa, with AI assistance (Claude), which drove the PWA with a Playwright script.
- **Where:** Docker Compose on a laptop, a project of its own (`escala-direct86`) with new databases: `escala-api`, `elegibilidade-worker`, `web`, PostgreSQL and RabbitMQ.
- **Data:** synthetic only. The mock users, and five professional drivers registered by the admin through the API. A week published through the API, 25 to 31 January 2027:
  - "Firefighter Replaced": Thursday 08:00 to 16:00 and Saturday 08:00 to 14:00, the two shifts they then can't come to;
  - "Firefighter Unavailable": unavailable the whole Thursday (RN06);
  - "Firefighter Over Hours": 33 h from Monday to Wednesday, so Thursday makes 41 h (RN12);
  - "Firefighter On Shift": on another shift on Thursday, 10:00 to 14:00 (RN05);
  - "Firefighter Free": passes every rule. They were registered after the first alert, or they would have been asked and there would be no alert.

An earlier run, the same day, showed a fault in the dialog: the radio button was above the name of the member, not beside it. It was corrected. The test was then repeated on the version above, with the new Settings page of SCRUM-203 and names that say the situation of each member, and everything below is from that run.

## Steps and results

| # | TC | Step | Expected | Result |
|---|---|---|---|---|
| 1 | TC-SCRUM-86-01 | The admin writes 121 as the wait before the alert, then 0 | An error under the field, then saved. The API refuses 121, -1 and 1.5 with `400` | Pass ([error](01-wait-setting-error-1280.png), [saved](01-wait-setting-1280.png); at 360 px [error](01-wait-setting-error-360.png), [saved](01-wait-setting-360.png)) |
| 2 | TC-SCRUM-86-01 | "Firefighter Replaced" can't come on Thursday, and nobody is free and qualified | With a wait of 0, the supervisor is alerted at once, with "Assign directly" | Pass: under 1 s after the request ([02](02-alert-1280.png), at 360 px [02](02-alert-360.png)) |
| 3 | TC-SCRUM-86-02, 03, 05 | The supervisor opens "Assign directly", with the keyboard | "Firefighter Free" can be chosen; "Firefighter Unavailable" and "Firefighter Over Hours" with "Override" and why; "Firefighter On Shift" can't be chosen | Pass ([03](03-dialog-1280.png), at 360 px [03](03-dialog-360.png)) |
| 4 | TC-SCRUM-86-03, 06 | They choose "Firefighter Unavailable" and press Assign | An error for the confirmation and one for the reason, the focus on the first, and nothing is assigned | Pass ([04](04-reason-and-confirmation-missing-1280.png), at 360 px [04](04-reason-and-confirmation-missing-360.png)) |
| 5 | TC-SCRUM-86-03 | They confirm the override, write a reason and assign | "Firefighter Unavailable" has the place. The record has RN06, the reason, who assigned and `REGRAS_V7` | Pass ([05](05-override-confirmed-1280.png), at 360 px [05](05-override-confirmed-360.png) and [06](06-assigned-360.png)) |
| 6 | TC-SCRUM-86-02 | The shift as the supervisor, as "Firefighter Unavailable" and as "Firefighter Over Hours" | "Exceptional" and the reason for the first two only | Pass ([supervisor](07-shift-supervisor-1280.png), [the member](08-shift-assigned-member-1280.png), [another member](09-shift-another-member-1280.png); at 360 px [07](07-shift-supervisor-360.png), [08](08-shift-assigned-member-360.png), [09](09-shift-another-member-360.png)) |
| 7 | TC-SCRUM-86-03 | "Firefighter Unavailable" opens the bell | "You were assigned to a shift", with the reason | Pass ([10](10-notification-1280.png), at 360 px [10](10-notification-360.png)) |
| 8 | TC-SCRUM-86-02 | "Firefighter Replaced" can't come on Saturday; four members are asked and nobody answers in 30 min | The supervisor is alerted, and the shift says "Nobody took the Driver place." | Pass ([11](11-shift-nobody-took-1280.png)). The 30 min were not waited: the script moved the start of the request back 31 min in the database |
| 9 | TC-SCRUM-86-02 | The supervisor assigns "Firefighter Free" from the shift, with a reason | No confirmation is asked. "Firefighter Free" has the place and the reason; the others who were asked, and "Firefighter Replaced", get `COVER_FILLED` | Pass ([12](12-eligible-1280.png), [13](13-assigned-without-override-1280.png)) |
| 10 | TC-SCRUM-86-03 | The week is published again through the API, with one more place on Thursday | Published, with "Firefighter Unavailable" on the same slot, still "Exceptional" | Pass |
| 11 | TC-SCRUM-86-03 | The same, with the record of the override deleted in the database | Blocked by RN06 | Pass |
| 12 | TC-SCRUM-86-02 | A member calls `POST /api/v1/cover-requests/{id}/assign` | `403` | Pass |

Also checked: `escala_assignments_exceptional_total` is 2 after the two assignments; the reason of step 5 is not in the log of `escala-api`; axe finds nothing against WCAG 2.1 A and AA in the alert, the dialog, its errors, its end and the shift; and no page scrolls sideways at 360 px.

## Not covered here

- 50 h and 50 h 01 min, the volunteer's 32 h and the approved extra hours: `OverridableRulesTest`.
- Two supervisors at once, a member who accepts at the same moment, a check that is out of date, and a swap afterwards: `DirectAssignmentIT`.
- A wait above 0: `DirectAssignmentIT` and `DirectCheckTest`.
- A screen reader. The names, the errors and the focus were checked by axe and by the script only.
- dev, qa and prod.
