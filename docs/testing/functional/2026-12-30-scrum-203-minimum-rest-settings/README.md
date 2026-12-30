# Functional test: minimum rest and volunteer shift limit in Settings (SCRUM-203, RN07 and RN14)

- **Date:** 2026-12-30, 01:35 to 01:38, Lisbon time.
- **Version:** branch `feat/SCRUM-203-minimum-rest-settings`, on `85b9370` plus the changes of SCRUM-203, not committed yet. Engine `REGRAS_V6`.
- **Who:** Diogo Sousa, with AI assistance (Claude), which drove the PWA with a Playwright script.
- **Where:** Docker Compose on a laptop, a project of its own (`escala-rest203`) with new databases: `escala-api`, `elegibilidade-worker`, `web`, PostgreSQL and RabbitMQ.
- **Settings:** the defaults of the migration: rests of 11, 24, 48 and 72 h, and a volunteer's shift shorter than 12 h.
- **Data:** synthetic only. The mock users, and three crew members registered by the admin through the API: "Rest Professional" and "Rest Colleague", professionals, and "Rest Volunteer", a volunteer. Two weeks published through the API with the defaults, each with a shift on Monday, 08:00 to 20:00, for "Rest Professional", and one on Tuesday, 22:00 to 06:00, which is 26 h later. In the week of 1 February, "Rest Colleague" is on the Tuesday shift; in the week of 8 February, "Rest Professional" is.

The script stopped twice at a click that it got wrong, not at a fault of the PWA. The first time, the values were set back to the defaults and their history was deleted in the database, and it ran again from step 1. The second time, after step 7, it went on from step 7.

## Steps and results

| # | TC | Step | Expected | Result |
|---|---|---|---|---|
| 1 | TC-SCRUM-203-01 | The admin opens Settings | "Minimum rest" with 11, 24, 48 and 72, "Shift shorter than" with 12, and nobody has changed them | Pass ([01](01-defaults-1280.png), at 360 px [01](01-defaults-360.png)) |
| 2 | TC-SCRUM-203-02 | The supervisor looks at who can come on Tuesday 2 February, 22:00 to 06:00 | "Rest Professional" and "Rest Volunteer" can | Pass ([02](02-before-both-can-come-1280.png)) |
| 3 | TC-SCRUM-203-03, 07 | The admin saves an empty rest, 1.5, 73 and 0, and 25 for the volunteers' shift | An error under each field, and nothing is saved | Pass ([03](03-errors-1280.png), at 360 px [03](03-errors-360.png)). After loading the page again, the night rest is still 48 |
| 4 | TC-SCRUM-203-01, 05 | The admin saves 36 h after a day shift, and 8 h for the volunteers' shift | Saved, with who and when in each section | Pass ([04](04-saved-1280.png)) |
| 5 | TC-SCRUM-203-05 | The admin opens History | The old and the new value, who and when | Pass ([05](05-history-1280.png), at 360 px [05](05-history-360.png)) |
| 6 | TC-SCRUM-203-02, 07 | Step 2 again | Neither can come: too little rest, and too long for a volunteer | Pass ([06](06-after-nobody-can-come-1280.png), at 360 px [06](06-after-nobody-can-come-360.png)) |
| 7 | TC-SCRUM-203-06 | The supervisor opens the week of 8 February | Still "Published", with "Rest Professional" on both shifts | Pass ([07](07-published-week-stays-1280.png)) |
| 8 | TC-SCRUM-203-06 | The supervisor changes the places of the Tuesday shift and publishes the week again | Not published; the conflicts say why | Pass ([08](08-publish-again-conflict-1280.png)) |
| 9 | TC-SCRUM-203-04 | A member and a supervisor open `/settings` | No Settings in the navigation, and the address leads to Schedule. The API answers 403 to `GET` and `PUT` | Pass ([09](09-member-no-settings-1280.png), [10](10-supervisor-no-settings-1280.png)) |

In the worker's database, every evaluation has the five values it used: 11, 24, 48, 72 and 12 before step 4, and 11, 36, 48, 72 and 8 after it.

## Not covered here

- The API's 400 with the field and the code, and the values 1, 72 and 24, which are accepted: `HourLimitsIT`.
- A swap and a cover checked with the new values: `SwapChecksServiceTest` for the swap. Both use the same request to the worker as an assignment.
- dev, qa and prod.
