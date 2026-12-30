# Rehearsal on the final `main`: install it on 0.5.0, use it and go back (SCRUM-198)

- **Date:** 2026-12-30, 22:29 to 22:54 UTC.
- **Version:** `main` at `3eec908`, with #199, #201, #208 and #210. The images were built from `dfd5a1b3`, the last commit of #210, which has the same files.
- **Who:** Claude Code, for Diogo Pereira, driving the app with Playwright and its API with scripts. No person did these steps by hand.
- **Where:** Docker Compose on a laptop, with the broker and the worker running.
- **Browser and device:** Chromium on Windows 11, headless. Members at 360 px, supervisor and admin at 1280 px. 320 px was not done, and no real phone was used.
- **Data:** synthetic only. The two databases are the ones that 0.5.0 (`bc34682`) made for the [first rehearsal](../2026-12-30-scrum-198-final-rehearsal/README.md), saved with `pg_dump` and restored. The fire risk came from the IPMA simulator, whose file is of 21 November: that is why the captures say "IPMA last updated this 949 h ago".

This repeats parts 1, 2, 4 and 5 of the first rehearsal, because `main` changed after it.

## Result

**`main` at `3eec908` installs on a database of 0.5.0, works, and goes back to 0.5.0 with the SQL of the [release notes](../../../releases/final-release-draft.md#rollback).** Nothing in that SQL had to change.

| Part | Result |
|---|---|
| 1. Install on a database of 0.5.0 | Pass |
| 2. The test checklist, with the new steps 6.20 to 6.22 | Pass |
| 3. Go back to 0.5.0, and forward again | Pass, with the SQL |

## 1. Install on a database of 0.5.0

- Flyway applied 21 migrations in `escala-api`, V17 to V34 (0.19 s), and 5 in `elegibilidade-worker`, V4 to V8 (0.04 s), in order. Everything was up after 18 s.
- 27 of 27 checks of the data passed: the week, the notifications of each person, the 14 members, the unavailability, the draft and the certifications were the same.
- The cover that 0.5.0 left open was accepted after one "Check pending", 1.2 s later.
- The limits had their default values, approval was off, and both histories were empty.
- **The shifts that 0.5.0 published:** nobody was asked "Are you coming?" until the week was published again, as in [the first rehearsal](../2026-12-30-scrum-198-final-rehearsal/README.md#5-the-shifts-that-050-published). After that, the question came in 45 s. One shift was 4 h 5 min away: nobody answered, and its place opened at its deadline.

## 2. The test checklist

Steps 0.4 to 0.6, 1.1 to 4.8, 6.1 to 6.9 and 6.11 to 6.22 of the [checklist](../../../releases/qa-checklist.md), on the database of part 1. **All passed.** The new steps:

| Step | What was seen |
|---|---|
| 6.20 | *Test Member A* reads "Waiting for the supervisor." *Synthetic Admin* gets "Approve cover?" and approves ([01](01-admin-approves-1280.png)). The shift is of *Test Member A* |
| 6.21 | "Nobody has covered yet". With no reason: "Write a reason.", and the place is still empty. With a reason: "Test Member B was assigned, and was told with your reason." The shift shows "Exceptional" and the reason ([02](02-assigned-directly-1280.png)), and the member reads it in the bell |
| 6.22 | The page changes to Portuguese, with the day that was chosen still there ([03](03-portuguese-360.png)), and back to English |

- **6.21, the 30 minutes:** nobody waited for them. The time at which the place opened was moved back 31 minutes in the database.
- **6.20 and 6.21 failed at first because of the script**, and passed when they were repeated: it waited for a text that is on another page, it asked the database for a column that does not exist, and it opened an older notification.
- **0.6 and 0.7:** the three members were registered through the API. One was opened in the app and saved again.
- **0.8:** the default limits were read through the API, and not on the Settings page.
- **6.9:** only what a browser can say. The manifest is read and the service worker is active.
- **Not done:** 0.1 to 0.3 and 7.1 to 7.4, which are of dev, 5.1 to 5.5 (AI off), and 6.10, which needs a Mac or an iPad.

## 3. Go back to 0.5.0, and forward again

The new version first wrote what 0.5.0 does not know: 55 notifications of at least 13 types, one shift that nobody answered, one cover waiting for the supervisor, one that was rejected, swaps in four states, a member assigned directly, extra hours and changed limits. The queues and the outbox were empty before each change of version.

| Step | Result |
|---|---|
| 0.5.0 with no SQL | Up after 18 s, readiness `200`. `500` in the notifications of 4 of 8 people, in the week with the unanswered shift, in two of the covers and in the start of a publication |
| The SQL, twice | 55 notifications deleted, and 1, 1, 1 and 1 rows corrected. The second time, 0 |
| 0.5.0 with the SQL | Every week and every notification opens. A new week is checked by its worker and published, a member can't come and a colleague covers, and a new member is registered |
| The new version, with no SQL | Up after 24 s. Everything opens, with the week that 0.5.0 published. The extra hours, the limits and their 13 changes are there, and a member can be assigned directly |

- **The week of a member who was assigned directly while away:** 0.5.0 refuses to publish it again, because of the unavailability (RN06). The release notes say so.
- **A cover that a publication had closed** could not be accepted on 0.5.0: one answered `409` and the other `404`, as in the first rehearsal.
- **One scheduled job of 0.5.0 failed once** ("Unexpected error occurred in scheduled task"), also as in the first rehearsal. Its time was not kept. It is probably the job that reads every place when 0.5.0 starts, before the SQL, and does not know the state "nobody answered" (read in the code).
- **Two swaps were still waiting.** For both, the first "Approve" answered that the members are being checked again, and the second one approved it.
- **A week that 0.5.0 published during the rollback:** in 75 s, nobody was asked about its shift of the next 24 hours. The supervisor has to publish it again. Here the start of the shift was corrected with SQL instead, and the member was asked 33 s later.
- **Logs:** no `ERROR` in the new version after going forward again.

## Not repeated

- **Two copies of the API** and **the demo script**, parts 3 and 6 of the first rehearsal.
- **The cluster:** the volume of the broker, the memory of the pods, and the two versions answering at the same time during the Sync.
