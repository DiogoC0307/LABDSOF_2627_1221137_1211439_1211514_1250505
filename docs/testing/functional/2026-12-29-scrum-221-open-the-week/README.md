# Functional test: a notification opens its week (SCRUM-221)

- **Date:** 2026-12-29.
- **Version:** "Before" is `ed991380`, the last commit of PR #186. "After" is branch `fix/SCRUM-221-open-the-week`, which starts from it.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** the production build of the web app, on a laptop. The answers of the API about the week and the notifications were made up in the browser, so nothing was saved. The whole browser suite ran on the Docker Compose stack.
- **Browser and device:** Chromium on Windows 11, headless, with windows of 320, 360 and 1280 px. Not a real phone and not a real screen reader.
- **Data:** synthetic only. The people do not exist.

**Result:** the five points of this step are corrected. SCRUM-221 has more lines, which wait for the tests with people. What is new or left is [below](#left).

## What changed

| Point | Before | Now | Test | Picture |
|---|---|---|---|---|
| L16 of [the first use](../2026-12-29-scrum-182-first-use/README.md) | A tap on "Schedule published" only marked it read | It opens that week in My Shifts, and is marked read. So do being added to a shift, taken off it, its new hours and its cancellation | TC-SCRUM-221-01 to 04 | [01](01-schedule-published-before-after-360.png), [05](05-schedule-published-1280.png), [06](06-the-same-at-320.png) |
| L14 of the same | "Could not update shift confirmation.", which stayed when the network was back | "Could not send your answer.", why and what to do. "There is no network" goes away when it is back, and any of them when the answer is sent | TC-SCRUM-221-05 | [02](02-answer-not-sent-before-after-360.png) |
| Being covered | "Others are being asked to cover." and "others are being asked.", also when nobody could be asked | "The supervisor was told, and Escala started looking for someone to cover it.", and for the supervisor "Escala started looking for someone to cover it." | TC-SCRUM-221-06 | [03](03-being-covered-before-after-360.png) |
| A computer, a week with nothing to show | "Weekly Schedule" with nothing published was an empty grid. "My covers" was at the bottom of the window | "No shifts are published for this week yet.", as on a phone. "My covers" is right under what is said. While the week loads the grid is there, as before | TC-SCRUM-221-07, 08 | [04](04-nothing-to-show-before-after-1280.png) |
| The notice of an old fire risk, for the supervisor | "This fire risk may be out of date (20 h). Fire risk from IPMA last updated 20 h. Level may be higher than shown. The schedule is unchanged." | "IPMA last updated this 20 h ago, so it may be out of date and the risk may be higher now. The schedule is unchanged." In the first hour, "less than 1 h ago", and not "0 h". AC2 of SCRUM-76 asks for the age and for a warning that it may be out of date: both stay, and TC-SCRUM-76-02 passes as it was | TC-SCRUM-221-09 | [07](07-fire-risk-before-after-360.png) |

## From the bell to the week, and back

The week is in the address now, "/?week=2027-W01", except this week, which has none.

| From | What a tap on the notification does | Back |
|---|---|---|
| Another week, or another page | The week opens. On a phone it takes the step that the list had in the history | Where the member was: the same week and view, or the page, with the list closed |
| That same week | It is loaded again, as it may be from before what the notification tells | No step was added |
| That same week, after the arrows went to another one | The week opens again | The one where the arrows were |

The arrows and the calendar add no step, as before. A reload stays on the week. An address with something that is not a week shows this week.

The focus goes to the name of the week, "In 2 weeks, 4 – 10 January 2027", which a screen reader then says; with the keyboard it has its ring. axe-core (WCAG 2.1 A and AA) finds nothing serious or critical on the week that opened, at 360 and 1280 px, nor in the weekly schedule with nothing published.

An answer that was not sent is never sent by itself when the network is back: "I can't come" can't be undone, so the member taps again.

## Left

| # | Problem | Proposal |
|---|---|---|
| 1 | The question before "I can't come" says "Escala asks colleagues to cover", which may also not happen | The idea of the new sentence. It was not in this step |
| 2 | In the notifications, an answer that was not sent says "Could not send your answer. Try again.", without the reason | The reason, as on the shift |
| 3 | "Schedule" in the menu goes to this week, in My Shifts, also from another week | Accept: it is the way back to today |
| 4 | L16 also asked for "See next week" in the place of "See the weekly schedule", when nothing is published | To decide in SCRUM-221. "Weekly Schedule" says now that nothing is published, on a computer too |
| 5 | An app left open for days keeps the "This week" of the day it was opened. It was like this before. The notification opens the right week | To decide in SCRUM-221 |

## Tests

| What | Result |
|---|---|
| `npx ng test --watch=false` | 628 of 628, in 34 files |
| `npx ng build` | Done. It warns that the first load is 770 kB and the budget 500 kB. It was 767 kB before |
| `npx playwright test`, on the Compose stack | 143 of 143, in one run of 4.6 minutes on this computer, at `322b368e`, before the sentence of the fire risk changed. The CI runs all of them on each push. The 5 new ones take 6 seconds together. They passed again, on the same build, once TC-SCRUM-221-01, 03 and 04 also read the name that the week has for a screen reader |
| The new tests on the version from before | They fail: 20 unit tests (the other 608 pass) and the 5 browser tests. TC-SCRUM-221-05 stops there at the sentence, before the network is back, so that the message stayed was measured apart, on that version: it was still there 5 seconds after. With no shifts, "My covers" was 374 px under the card at 1280 x 800 px; it is 32 px or less now |
