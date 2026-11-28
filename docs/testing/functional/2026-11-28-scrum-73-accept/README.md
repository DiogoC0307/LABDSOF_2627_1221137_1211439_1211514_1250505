# Functional test: accepting a cover request (SCRUM-73)

- **Date:** 2026-11-28, 19:51 to 20:00 UTC.
- **Version:** branch `feat/SCRUM-73-accept-cover` at `b73cecc`, plus `e12010a`, the background of the note under Accept (screenshot 06 was taken after it; 01 to 05 before).
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright; the race in step 6 with two `curl` calls at once.
- **Where:** Docker Compose on a laptop, a project of its own (`escala-cover73`) with new databases: `escala-api`, `elegibilidade-worker`, `web`, PostgreSQL and RabbitMQ. Default settings.
- **Data:** synthetic only. The mock users, and four drivers registered by the admin through the API: "Driver On Slot", "Driver First", "Driver Second" and "Driver Sunday".

## Steps and results

| # | TC | Step | Expected | Result |
|---|---|---|---|---|
| 1 | — | The supervisor builds week 2026-W49 in the PWA, a driver shift on Saturday 5 Dec and one on Sunday 6 Dec, both 20:00 to 08:00 ("Driver On Slot", "Driver Sunday"), and publishes it | Week `PUBLISHED`, two `CONFIRMED` assignments | Pass |
| 2 | — | "Driver On Slot" presses "I can't come" on Saturday | One `OPEN` cover request; "Driver First", "Driver Second" and "Driver Sunday" `OFFERED` | Pass |
| 3 | TC-SCRUM-73-04 | "Driver Second" declares an unavailability on Saturday, 18:00 to 23:00 UTC (through the API), then taps Accept in the bell ([01](01-second-driver-asked.png)) | Offer `NOT_OFFERED`, `UNAVAILABLE`, at once; 409 `no_longer_eligible`, `UNAVAILABLE`; the PWA says "You can no longer take it: you are unavailable then." | Pass ([02](02-second-driver-no-longer-eligible.png)) |
| 4 | TC-SCRUM-73-01, 07 | "Driver First" taps Accept ([03](03-first-driver-asked.png)) | 200; "You are covering this shift."; the request `FILLED`; their shift shows them with "I'm coming / I can't come" | Pass: 200 in 52 ms ([04](04-first-driver-covering.png), [05](05-first-driver-holds-the-shift.png)) |
| 5 | TC-SCRUM-73-01 | The bells of the others | "Driver Sunday" (asked too): "Shift covered", and "Already covered." instead of Accept; "Driver On Slot" and the supervisor: "Shift covered" | Pass ([06](06-other-driver-told-covered.png), [07](07-vacated-driver-told-covered.png), [08](08-supervisor-told-covered.png)) |
| 6 | TC-SCRUM-73-02 | "Driver Sunday" can't come on Sunday; "Driver First" and "Driver Second" accept at once | One 200, one 409 `already_filled`, one `CONFIRMED` assignment on the slot | Pass: "Driver First" 200, "Driver Second" 409 `already_filled`. The log shows the second answer reached the conditional update 5 ms later and found the request `FILLED` |
| 7 | TC-SCRUM-73-03 | `GET /actuator/prometheus` | `escala_cover_time_to_fill_seconds_count` 2, both in the `le="900.0"` bucket | Pass: count 2, `le="900.0"` 2; `filled_at − opened_at` 2.5 s for the Sunday cover |

The browser console logs only the 409 of step 3 (the browser's own "Failed to load resource" line). `escala-api` logged no warning or error; the cover log lines carry IDs, codes and reasons only.

## Not covered here

- A shift that has started (409 `closed`): unit tests in `notifications.spec.ts` only.
- dev, qa and prod.
