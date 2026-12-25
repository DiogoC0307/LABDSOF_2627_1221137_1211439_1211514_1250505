# Functional test: minimum rest between shifts (SCRUM-160, RN07)

- **Date:** 2026-12-24, 22:47 to 22:48 UTC.
- **Version:** branch `feat/SCRUM-160-minimum-rest-shifts`, on `f01b0dd` plus the changes of SCRUM-160, not committed yet. Engine `REGRAS_V5`.
- **Who:** Diogo Sousa, with AI assistance (Claude), which drove the PWA with a Playwright script.
- **Where:** Docker Compose on a laptop, a project of its own (`escala-rest160`) with new databases: `escala-api`, `elegibilidade-worker`, `web`, PostgreSQL and RabbitMQ.
- **Settings:** the defaults: 11 h of rest after a shift under 12 h; for professionals, 24 h after a day shift and 48 h after a night shift of 12 h or more, and 72 h after 24 h.
- **Data:** synthetic only. The mock users, and two professionals, crew members, registered by the admin through the API: "Rest Night" and "Rest Free".

## Steps and results

| # | TC | Step | Expected | Result |
|---|---|---|---|---|
| 1 | — | The supervisor puts "Rest Night" on Sunday 3 January, 20:00 to 08:00, and publishes the week | Week `PUBLISHED` | Pass ([01](01-night-shift-published.png)) |
| 2 | TC-SCRUM-160-04 | In the next week, the supervisor adds a shift on Tuesday 5 January, 08:00 to 20:00: 24 h after the night shift, which is in the week before | "Rest Night" is not under "Can be assigned"; "Rest Free" is | Pass ([02](02-24-hours-later-not-offered.png)). "Rest Free" is assigned |
| 3 | TC-SCRUM-160-04 | The supervisor adds a shift on Wednesday 6 January, 08:00 to 20:00: exactly 48 h after the night shift, and 12 h after the Tuesday shift | "Rest Night" is offered; "Rest Free", who needs 24 h after a 12 h day shift, is not | Pass ([03](03-48-hours-later-offered.png)). "Rest Night" is assigned |
| 4 | TC-SCRUM-160-04 | The Wednesday shift now starts at 07:45, 47 h 45 min after the night shift. Publish | Week `BLOCKED`, the assignment `INELIGIBLE` with RN07 only, and the conflict says why | Pass: "Rest Night (Crew member) doesn't have enough rest between this shift and another one." ([04](04-publish-blocked.png)) |
| 5 | — | The same conflict at 360 px | The whole message can be read | Pass ([05](05-publish-blocked-360.png)) |
| 6 | TC-SCRUM-160-04 | "Show shift", the start goes back to 08:00. Publish | Week `PUBLISHED` | Pass ([06](06-fixed-and-published.png)) |

The states and rule codes of steps 1, 4 and 6 were read in the `escala-api` database.

## Not covered here

- The 11 h rest, the 72 h rest, volunteers, the clock changes and other configured values: `EligibilityRulesTest` and `MinimumRestTest`.
- Swaps and covers in the PWA.
- dev, qa and prod.
