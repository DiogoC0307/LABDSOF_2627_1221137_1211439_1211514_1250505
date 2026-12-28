# Functional test: shift extensions and off-hours call-outs (SCRUM-84)

- **Date:** 2026-12-25, 00:39 to 00:40 UTC.
- **Version:** branch `feat/SCRUM-84-extra-hours`, on `09007ba` plus the changes of SCRUM-84, not committed yet. A small refactor of the API came after this run, with no change of behaviour; it was checked by the automated tests only.
- **Who:** Diogo Sousa, with AI assistance (Claude), which drove the PWA with a Playwright script.
- **Where:** Docker Compose on a laptop, a project of its own (`escala-extra84`) with new databases: `escala-api`, `elegibilidade-worker`, `web`, PostgreSQL and RabbitMQ.
- **Settings:** the defaults: at most 10 h of extra hours a week for a professional.
- **Data:** synthetic only. The mock users, and "Extra Firefighter", a professional crew member registered by the admin through the API. "Synthetic Supervisor" is a professional and "Synthetic Member" is a volunteer.
- **The shift that ended** (step 9): a shift of a day that has passed cannot be published, so the supervisor published one for today, 08:00 to 20:00, in the PWA, and its shift, slot and assignment were then moved one day back in the `escala-api` database.

## Steps and results

| # | TC | Step | Expected | Result |
|---|---|---|---|---|
| 1 | RNF10 | The professional opens "Extra hours", "Register call-out", and registers with nothing filled in | Each error next to its field, the focus on the first one, nothing saved | Pass ([01](01-missing-fields.png)) |
| 2 | TC-SCRUM-84-07 | A call-out that started two hours ago, "It is still going on" | "In progress"; no notification to the supervisor | Pass ([02](02-in-progress.png)) |
| 3 | TC-SCRUM-84-07, TC-SCRUM-84-01 | "Add end", one hour ago | "Waiting for approval" | Pass ([03](03-waiting.png)) |
| 4 | TC-SCRUM-84-01 | The supervisor opens the bell and the notification | "Extra hours to approve", with no buttons to decide; it opens the "Extra hours" page | Pass ([04](04-supervisor-notified.png)) |
| 5 | TC-SCRUM-84-03 | The supervisor rejects without a reason, then with one | Refused without it; then `REJECTED` | Pass ([05](05-reject-needs-a-reason.png)) |
| 6 | TC-SCRUM-84-03 | The member reads the reason and contests with a comment | `CONTESTED`, and the supervisor is notified | Pass ([06](06-contest.png)) |
| 7 | TC-SCRUM-84-04 | The supervisor reads the comment and rejects again | Told that it will be final; `REJECTED_AGAIN`; the member has no "Contest" and reads the final text | Pass ([07](07-contested-second-decision.png), [08](08-final.png)) |
| 8 | TC-SCRUM-84-05, TC-SCRUM-84-02 | A second call-out, first with the end before the start, then of 11 h 30 min. The supervisor approves it | First refused; then a warning that it is above the 10 h, also at 360 px, and it can be approved: `APPROVED` | Pass ([09](09-end-before-start.png), [10](10-above-the-limit.png), [11](11-above-the-limit-360.png), [12](12-approved.png)) |
| 9 | TC-SCRUM-84-01 | In My shifts, the member opens the shift that ended, "Register extension", until 21:30 | The form has the shift and no start; saved from 20:00 to 21:30, `WAITING`; also at 360 px | Pass ([13](13-shift-that-ended.png), [14](14-extension.png), [15](15-extension-360.png), [16](16-my-extra-hours-360.png)) |
| 10 | TC-SCRUM-84-09 | The supervisor registers their own call-out, then approves it through the API | It is not under "To decide" and they are not notified; `403`, still `WAITING` | Pass ([17](17-supervisor-own.png)) |
| 11 | TC-SCRUM-84-06 | The volunteer signs in, and registers through the API | No "Extra hours" in the menu; `403`, nothing saved | Pass ([18](18-volunteer.png)) |

The states, the times and the notifications of steps 2 to 11 were read in the `escala-api` database.

## Not covered here

- An extension or a call-out across Monday 00:00, the clock changes, two supervisors at once, the overlaps, 24 h and 30 days: `ExtraHoursIT` and `WeekHoursTest`.
- dev, qa and prod.
