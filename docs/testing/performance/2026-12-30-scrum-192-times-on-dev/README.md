# Two times of the roadmap, measured on dev (SCRUM-192)

- **Date:** 2026-12-30. The changes from 00:57 to 01:17 UTC; the covers from 01:20 to 01:24 and from 02:29 to 02:35 UTC.
- **Version:** `85b93706` of `main`, on dev (`deploy/dev` at `c097db13`), the same before, between and after the measurements.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Browsers and devices:** Chromium on Windows 11, headless, on one computer, over the internet. One browser for each person: the supervisor at 1280 px, the members at 360 px. Not real phones.
- **Data:** synthetic only. The people do not exist.

## The result

| Metric of the roadmap | What was measured | Times | Shortest | Median | p95 | Longest |
|---|---|---|---|---|---|---|
| **A change reaches the member in under 1 minute** (R1) | From the answer of the API to "Publish" until the number on the member's bell changes | 20 | 2.0 s | **16.2 s** | 29.7 s | **29.9 s** |
| **Median time to cover under 15 minutes** (R2), only the part of the app | From "I can't come" until the request is on the colleague's bell | 10 | 3.5 s | **18.5 s** | | 31.0 s |
| | From "I can't come" until the shift is covered, with the colleague tapping "Yes, I can" at once | 10 | 3.8 s | **18.8 s** | | **31.2 s** |

- **R1 is met with the app open:** 20 of 20 changes arrived in under 30 seconds.
- **The times of R2 are not how long a person takes to decide.** The script taps "Yes, I can" as soon as the request arrives. How long people take is measured in the tests with people. What this shows is that the app uses about half a minute, at most, of the 15 minutes.

The p95 is the 19th of 20. With 10 times, a p95 would only be the longest one again.

## What decides these times

- **The app asks for new notifications every 30 seconds** (`NOTIFICATIONS_EVERY_MS`). Between two questions there were 30.0 seconds, every time. So the time is how long is left until the next question.
- **The check of the members comes first,** and takes up to 3 seconds. In cover 2, "I can't come" was stored 0.8 seconds before a question. The request was not ready yet and arrived with the next question: that is the longest time, 31.0 seconds.
- **"Yes, I can" is quick:** 0.2 to 0.3 seconds from the new number on the bell to the shift covered.

## How it was measured

The first four covers were made before other work, and the last six an hour later, with the same version on dev.

**A change (R1).** The member has the app open and does nothing. The supervisor changes the end of a shift of that member, from 12:00 to 13:00 or back, and publishes the week. The clock starts when the answer to "Publish" arrives, and stops when the number on the bell changes on the member's screen. The page of the member is never read again.

**A cover (R2).** Two members, each on the app. One opens a shift and says "I can't come". The clock starts with that tap. The colleague opens the bell when the number changes and taps "Yes, I can". The clock stops when the API answers that the shift is theirs. Five covers were asked by one of them and five by the other.

- Both clocks are of the same computer.
- **The moments were spread over the 30 seconds,** one in each twentieth for the changes and one in each tenth for the covers. Otherwise, a script that always acts at the same moment gets the same time every time.
- Each time, the notification was checked: it is the right one, for the right shift.
- Each shift was read again after the cover, and the colleague was on it.

## Every time

The raw results are in [`changes.jsonl`](changes.jsonl) and [`covers.jsonl`](covers.jsonl), one line for each time, with the hour of each moment in UTC.

**Changes,** in seconds, in the order they were made:

12.4, 3.3, 29.9, 20.3, 2.0, 9.0, 6.9, 10.7, 5.7, 18.0, 13.6, 15.4, 26.0, 16.9, 24.5, 8.6, 29.7, 27.8, 22.1, 22.9

**Covers,** in seconds:

| | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| On the bell | 17.7 | 31.0 | 23.3 | 26.2 | 3.5 | 10.4 | 29.4 | 6.9 | 19.3 | 14.7 |
| Covered | 17.9 | 31.2 | 23.5 | 26.4 | 3.8 | 10.8 | 29.7 | 7.3 | 19.6 | 15.0 |

## What it looks like

The older items on the list come from the trial of the script, just before.

| The change on the bell | The request to the colleague | Covered |
|---|---|---|
| ![My Shifts at 360 px, with the number 1 on the bell](01-change-on-the-bell-360.png) | ![Notifications at 360 px: "Can you cover a shift?", with "Yes, I can" and "Not this time"](02-request-to-the-colleague-360.png) | ![The same notification, with "You are covering this shift."](03-covered-360.png) |

## What this does not show

- **A closed app.** Escala sends no push notifications: who has the app closed sees the change when they open it.
- **A phone with the app in the background,** which may ask less often. It was not measured.
- **Many people at the same time.** That is the [load test](../2026-12-29-scrum-190-load-test.md).
- **The release candidate.** This is `main` before it.

## What was left on dev

The 11 shifts of these measurements were deleted, and the settings, the hour limits and the cover balances are the same as before. Two members, Accept Crew D and Accept Crew E, had their 30 older notifications marked as read. The other synthetic members were told of these shifts and covers too, and those notifications are marked as read. The app lists the newest 50, so 4 and 8 older ones of two of them are no longer on the list.
