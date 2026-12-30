# Functional test: minimum rest, volunteer shift limit and the new Settings page (SCRUM-203, RN07, RN11 and RN14)

- **Date:** 2026-12-30, 19:08 to 19:12, Lisbon time. It replaces the record of the same day at 01:35, made with the page before its redesign (commit `8b8eecd`).
- **Version:** branch `feat/SCRUM-203-minimum-rest-settings`, on `8b8eecd` plus the changes of SCRUM-203 that are not committed yet. Engine `REGRAS_V6`.
- **Who:** Diogo Sousa, with AI assistance (Claude), which drove the PWA with a Playwright script.
- **Where:** Docker Compose on a laptop, a project of its own (`escala-rest203`) with new databases: `escala-api`, `elegibilidade-worker`, `web`, PostgreSQL and RabbitMQ.
- **Settings:** the defaults of the migration: rests of 11 h for volunteers and of 11, 24, 48 and 72 h for professionals, and a volunteer's shift shorter than 12 h.
- **Data:** synthetic only. The mock users, and three crew members registered by the admin through the API: "Rest Professional" and "Rest Colleague", professionals, and "Rest Volunteer", a volunteer. Three weeks published through the API with the defaults, each with a shift on Monday, 08:00 to 20:00, for "Rest Professional", and one on Tuesday, 22:00 to 06:00, which is 26 h later. In the week of 1 February, "Rest Colleague" is on the Tuesday shift; in the week of 8 February, "Rest Professional" is. In the week of 15 February, "Rest Colleague" and "Rest Volunteer" are both on a shift on Monday, 08:00 to 15:30, and on one on Tuesday, 02:30 to 06:30, which is 11 h later.

## Steps and results

| # | TC | Step | Expected | Result |
|---|---|---|---|---|
| 1 | TC-SCRUM-203-01 | The admin opens Settings | "Minimum rest" with 11 for volunteers, and 11, 24, 48 and 72 for professionals; "Maximum shift hours" with 12 for volunteers; "No changes yet" | Pass ([01](01-defaults-1280.png), at 360 px [01](01-defaults-360.png)) |
| 2 | TC-SCRUM-203-02 | The supervisor looks at who can come on Tuesday 2 February, 22:00 to 06:00 | "Rest Professional" and "Rest Volunteer" can | Pass ([02](02-before-both-can-come-1280.png)) |
| 3 | TC-SCRUM-203-03, 07 | The admin saves "ten", an empty rest, 1.5, 73 and 0, and 25 for the volunteers' shift | An error under each field, and nothing is saved | Pass ([03](03-errors-1280.png), at 360 px [03](03-errors-360.png)). After loading the page again, the night rest is still 48 |
| 4 | TC-SCRUM-203-01, 05 | The admin turns the approval on, adds "Chief" to who can approve, and saves 3 covers without warnings, 45 days before a certification expires, 12 h for professionals after less than 12 h, 36 h after a day shift, and 8 h for the volunteers' shift | Saved at once; "Changes" has the seven, with the old and the new value, who and when; the rest of the volunteers is still 11 | Pass ([04](04-saved-1280.png), at 360 px [05](05-changes-360.png)). After loading the page again, the values are kept |
| 5 | | The admin closes "Changes" and opens it again | The panel leaves and comes back | Pass ([05](05-changes-closed-1280.png)) |
| 6 | TC-SCRUM-203-02, 07 | Step 2 again | Neither can come: too little rest, and too long for a volunteer | Pass ([06](06-after-nobody-can-come-1280.png), at 360 px [06](06-after-nobody-can-come-360.png)) |
| 7 | TC-SCRUM-203-06 | The supervisor opens the week of 8 February | Still "Published", with "Rest Professional" on both shifts | Pass ([07](07-published-week-stays-1280.png)) |
| 8 | TC-SCRUM-203-06 | The supervisor changes the places of the Tuesday shift and publishes the week again | Not published; the conflicts say why | Pass ([08](08-publish-again-conflict-1280.png)) |
| 9 | TC-SCRUM-203-02 | The week of 15 February again, now in the week of 22 February, through the API: 11 h between two short shifts | Before step 4 it was published. Now only the professional is refused, with RN07: 12 h for them, 11 h for the volunteer | Pass |
| 10 | TC-SCRUM-203-04 | A member and a supervisor open `/settings` | No Settings in the navigation, and the address leads to Schedule. The API answers 403 to `GET` and `PUT`, and to the changes | Pass ([09](09-member-no-settings-1280.png), [10](10-supervisor-no-settings-1280.png)) |

In the worker's database, every evaluation has the six values it used: 11 (volunteers), 11, 24, 48, 72 and 12 before step 4, and 11, 12, 36, 48, 72 and 8 after it.

After this test, one thing changed in the PWA: while Settings opens for the first time, "Loading…" is as wide as the page, so nothing jumps (`e2e`, TC-SCRUM-190-02).

## Not covered here

- A member with an added role who approves a swap: `SupervisorApprovalIT`.
- The API's 400 with the field and the code, and the values 1, 72 and 24, which are accepted: `HourLimitsIT`.
- A swap and a cover checked with the new values: `SwapChecksServiceTest` for the swap. Both use the same request to the worker as an assignment.
- dev, qa and prod.
