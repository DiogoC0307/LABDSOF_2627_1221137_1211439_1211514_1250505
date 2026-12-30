# Rehearsal of the final version: install it on 0.5.0, use it and go back (SCRUM-198)

- **Date:** 2026-12-30, 12:49 to 13:28 UTC.
- **Version:** `main` at `3ae70551` and ten pull requests, joined on a local branch that was never pushed (`311f57b5`). The table below has the commit of each.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the app with Playwright and its API with scripts.
- **Where:** Docker Compose on a laptop. A database made by 0.5.0 (`bc34682`) for parts 1, 2, 4 and 5, and an empty one for parts 3 and 6.
- **Browser and device:** Chromium on Windows 11, headless. Members at 360 px, supervisor and admin at 1280 px. 320 px was not done, and no real phone was used.
- **Data:** synthetic only. In parts 1, 2, 4 and 5 the fire risk came from the IPMA simulator, whose file is of 21 November: that is why the captures say "IPMA last updated this 939 h ago". Part 6 used the real IPMA.

| Pull request | Commit | Pull request | Commit |
|---|---|---|---|
| #191 (SCRUM-205) | `01f0c4b9` | #202 (browser tests) | `d51f506b` |
| #193 (SCRUM-219) | `19de5f5f` | #203 (SCRUM-229) | `f9a4b856` |
| #196 (SCRUM-206) | `88ca6a03` | #204 (SCRUM-221) | `13dad794` |
| #199 (SCRUM-203) | `8b8eecdf` | #205 (SCRUM-215) | `295f3375` |
| #201 (SCRUM-228) | `be508b5d` | #206 (SCRUM-230) | `6e2dc049` |

#200, which changes only documents, was there too (`73554549`). #194 (SCRUM-91) was not: it changes the backup jobs of the cluster, which Docker Compose does not run.

## Result

**The final version installs on a database of 0.5.0, works, and goes back to 0.5.0 with the SQL of the [release notes](../../../releases/final-release-draft.md#rollback).** One thing is not as the notes said: [part 5](#5-the-shifts-that-050-published).

| Part | Result |
|---|---|
| 1. Install on a database of 0.5.0 | Pass |
| 2. The test checklist | Pass |
| 3. Two copies of the API | Pass: each reminder came once |
| 4. Go back to 0.5.0, and forward again | Pass, with the SQL |
| 5. The shifts that 0.5.0 published | **Nobody is asked about them until the week is published again** |
| 6. The demo script, parts 1 and 2 | Pass |

Before it, the automated tests passed on the same code: 410 in `elegibilidade-worker` and 765 of the web. The 711 of `escala-api` and the 208 in the browser ran without #206, which changes only the web.

## 1. Install on a database of 0.5.0

0.5.0 made the database: members, a published week, one being prepared, covers, unavailability and certifications. Then the new version started on it.

- Flyway applied V17 to V33 in `escala-api` (17 migrations, 0.18 s) and V4 to V6 in `elegibilidade-worker` (0.02 s), in order. Everything was up after 18 s.
- The data was the same: the week, the notifications of each person, the members, the unavailability and the draft.
- The cover that 0.5.0 left open was accepted after one "Escala is checking your shifts again", 1.2 s later.
- The new limits had their default values, with an empty history. With a rest of 36 h saved, the next check refused a member who had passed with 24 h.
- No `ERROR` in the logs.

## 2. The test checklist

Steps 0.4 to 0.6, 1.1 to 4.8, 6.1 to 6.9 and 6.11 to 6.19 of the [checklist](../../../releases/qa-checklist.md), on the database of part 1. **All passed**, every text was the one written there, and no page scrolled sideways.

| Step | What was seen |
|---|---|
| 0.6 | The three members were already there. One was opened and saved again |
| 6.9 | Only what a browser can say: the manifest is read and the service worker is active |
| 6.15 | Both messages, and "Ask someone else" ([01](01-swap-refused-360.png)). *Test Member A* had the Sunday and not the Tuesday |
| 6.16 | One cleared: 7, 6, and 7 after "Undo". "Clear all": 0, and 7 after "Undo". A question that waits for an answer stays ([02](02-clear-all-keeps-the-question-360.png)) |
| 6.17 | The first "Approve" checks both members again ([03](03-checked-again-1280.png)), the second one approves, and the shifts change hands |
| 6.18 | "Loading…" and then "Past week · can't be changed" ([04](04-loading-1280.png)). 34 s the first time, 2 s after that |
| 6.19 | "14 can come" after 4.6 s ([05](05-who-can-come-slow-1280.png)), and "Published" 9.5 s after the tap |

- **The slow network** of 6.18 and 6.19 was a proxy in front of the app: each answer 2 s late, and 50 kB/s. The slow network that Playwright sets on a page does not reach what goes through the service worker. With the developer tools of Chrome, as the checklist says, it was not tried.
- **6.15 and 6.18 failed at first because of the script**, and passed when repeated. It left the bell open over the shift, and it used the slow network of Playwright.
- **Not done:** 0.1 to 0.3 and 7.1 to 7.4, which are of dev, 5.1 to 5.5, and 6.10, which needs a Mac or an iPad.

## 3. Two copies of the API

Two containers of `escala-api` on the same database and broker, with five members to ask in the next 24 hours. The test removes the five reminders, lets the two copies work, and counts.

| When | Rounds | Reminders sent twice |
|---|---|---|
| Both copies start together | 5 | 0 |
| One minute after | 5 | 0 |
| Both copies look every second | 120 | 0 |

- **Both copies did part of the work:** in the 120 rounds, one sent 265 reminders and the other 335.
- **The bell of the member** has one "Confirm your shift today at 20:00".
- **Events:** in 60 checks of candidates, 480 events left the outbox, 280 by one copy and 200 by the other, and none by both.

## 4. Go back to 0.5.0, and forward again

The new version first wrote what 0.5.0 does not know: 69 notifications of 12 types, one shift that nobody answered, two covers waiting for the supervisor, two that were rejected, swaps in four states, extra hours and five changed limits. The queues and the outbox were empty before each change of version.

| Step | Result |
|---|---|
| 0.5.0 with no SQL | Readiness `200`. `500` in the notifications of 4 of 8 people, in the week with the unanswered shift, in two of the covers and in the start of a publication |
| The SQL, twice | 69 notifications deleted, and 1, 2, 2 and 2 rows corrected. The second time, 0 |
| 0.5.0 with the SQL | Every week and every notification opens. A new week is checked by its worker and published, a member can't come and a colleague covers, and a new member is registered |
| The new version, with no SQL | Up after 19 s. Everything opens, with the week that 0.5.0 published. The extra hours, the limits and their 13 changes are there |

- **Cleared notifications** show again on 0.5.0, and are hidden again after it.
- **Two swaps were still waiting.** The one that nobody had answered was accepted. For both, the first "Approve" answered that the members are being checked again, and the second one approved it, as in 6.17.

## 5. The shifts that 0.5.0 published

The release notes said that 0.5.0 marks the shifts of the next 24 hours as asked, and that their places open 4 hours before. That was read in the code, and it is not what happens.

- **What 0.5.0 does:** it writes the time of the publication in `slot.shift_starts_at`, and not the start of the shift. So it asks nobody, and marks nothing.
- **What the new version does with those shifts:** it reads that time as the start, so the shift looks over. In 8 minutes, no member with a shift in the next 24 hours was asked. Only the question "Are you coming?" and the opening of the place use this column. The week, its covers and its swaps use the times of the shift (read in the code; the covers were also tried).
- **What corrects it:** the supervisor publishes that week again, with any change. All its shifts got their right start, and the members of the next 24 hours were asked 42 s later. One shift was 4 h 5 min away: nobody answered, and its place opened at its deadline.
- **A week that 0.5.0 publishes during a rollback** has the same problem when the new version returns.

## 6. The demo script, parts 1 and 2

On an empty database, with the data of the command and AI on, with no token. Every step of the [script](../../../releases/demo-script.md) worked as written.

- **Part 1:** 8 s without anyone talking, with a reload before each bell.
- **Part 2:** 11 s, and 10 of them are the wait of step 2.2. The late answer of the AI changed nothing, and every queue was at 0.
- **Started at 13:14 UTC**, the warning about the age of the fire risk was there from the start, as the script says for a start after 12:35.

## What is left for the final `main`

**Done later on the same day, with `main` at `3eec908`:** [record](../2026-12-30-scrum-198-final-main/README.md). What was written here at the time:

- Compare its code with the one rehearsed here. If it is the same without `docs/`, this rehearsal is valid. If not, do parts 1 and 4 again.
- The cluster: #194, the volume of the broker, and the two versions answering at the same time during the Sync.
