# Functional test: night shifts in a row and long shifts of volunteers (SCRUM-179, RN13 and RN14)

- **Date:** 2026-12-25, 00:09 to 00:10 UTC (step 0 at 00:06).
- **Version:** branch `feat/SCRUM-179-volunteer-shift-rules`, on `2b89134` (SCRUM-160) plus the changes of SCRUM-179, not committed yet. Engine `REGRAS_V6`. After this run the worker's limits were grouped in one record (`RuleLimits`), with no change of behaviour; that was checked by the automated tests only.
- **Who:** Diogo Sousa, with AI assistance (Claude), which drove the PWA with a Playwright script.
- **Where:** Docker Compose on a laptop, a project of its own (`escala-vol179`) with new databases: `escala-api`, `elegibilidade-worker`, `web`, PostgreSQL and RabbitMQ.
- **Settings:** the defaults: a volunteer's shift must be shorter than 12 h, and 24 h a week for volunteers.
- **Data:** synthetic only. The mock users, and two crew members registered by the admin through the API: "Night Volunteer", a volunteer, and "Night Professional", a professional.

## Steps and results

| # | TC | Step | Expected | Result |
|---|---|---|---|---|
| 0 | — | The smoke check of the [deployment docs](../../../operations/deployment-and-operations.md): create a piquete with only a date | Its slot goes from `PENDING` to `ELIGIBLE` | Pass (API, no screenshot) |
| 1 | TC-SCRUM-179-04 | The supervisor adds a shift on Monday 4 January, 08:00 to 20:00 | "Night Volunteer" is not under "Can be assigned" (RN14); "Night Professional" is | Pass ([01](01-12-hours-volunteer-not-offered.png)). "Night Professional" is assigned |
| 2 | TC-SCRUM-179-03 | A shift on Tuesday 5 January, 22:00 to 06:00 | "Night Volunteer" is offered | Pass ([02](02-8-hour-night-volunteer-offered.png)). They are assigned and the week is `PUBLISHED` ([03](03-night-published.png)) |
| 3 | TC-SCRUM-179-01 | A shift on Wednesday 6 January, 22:00 to 06:00, the next night | "Night Volunteer" is not offered (RN13); "Night Professional" is | Pass ([04](04-next-night-volunteer-not-offered.png)). "Night Professional" is assigned |
| 4 | TC-SCRUM-179-02 | A shift on Thursday 7 January, 22:00 to 06:00, with one free night between; "Night Professional" was on the night before | Both are offered | Pass ([05](05-night-after-volunteer-offered.png)). "Night Volunteer" is assigned |
| 5 | TC-SCRUM-179-01 | The Thursday shift is now 02:00 to 07:00, which is the night of Wednesday. Publish | Week `BLOCKED`; both shifts of the volunteer `INELIGIBLE` with RN13 only, and the conflicts say why | Pass: "Night Volunteer (Crew member) is on a night shift the night before or after, and volunteers can't do two in a row." ([06](06-publish-blocked-rn13.png), at 360 px [06](06-publish-blocked-rn13-360.png), where the list scrolls) |
| 6 | TC-SCRUM-179-04 | The Thursday shift is now 19:00 to 07:00, 12 h. Publish | Week `BLOCKED`; that assignment `INELIGIBLE` with RN14 only | Pass: "Night Volunteer (Crew member) can't be on this shift, as it is too long for a volunteer." ([07](07-publish-blocked-rn14.png), at 360 px [07](07-publish-blocked-rn14-360.png)) |
| 7 | TC-SCRUM-179-02 | The Thursday shift goes back to 22:00 to 06:00. Publish | Week `PUBLISHED` | Pass ([08](08-fixed-and-published.png)) |

The results and rule codes of steps 1 to 7 were read in the `escala-api` database.

## Not covered here

- 24 h, 11 h 59 min, the clock changes and other configured limits: `EligibilityRulesTest` and `VolunteerShiftTest`.
- Swaps and covers in the PWA.
- dev, qa and prod.
