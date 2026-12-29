# Functional test: two taps that misled (SCRUM-221)

- **Date:** 2026-12-29.
- **Version:** "Before" is `22643d2c`, the last commit of PR #190. "After" is branch `fix/SCRUM-221-two-taps`, which starts from it. "Before" ran together with `main` at `dc83ee11`, and "After" with `main` at `ee2c0397`; pictures 01 and 02 with the first of them.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** the Docker Compose stack on a laptop, with the demo data of SCRUM-217 (`tools/demo-data`), for pictures 01 and 02: real covers and real publications. The others, and the tests, are on a week made up in the browser.
- **Browser and device:** Chromium on Windows 11, headless, with windows of 320, 360 and 1280 px. Not a real phone and not a real screen reader.
- **Data:** synthetic only. The people do not exist.

**Result:** both points are corrected. What is left is [below](#left).

## What changed

| Point | Before | Now | Test | Picture |
|---|---|---|---|---|
| "Can you cover a shift?", for a member who covered it | After a reload, "Yes, I can" was back | "You are covering this shift." in the place of the button | TC-SCRUM-221-10, 11, 14 | [01](01-you-are-covering-before-after-360.png), [06](06-the-same-at-320.png), [07](07-the-focus-on-the-request-360.png) |
| The same, for a member whom the supervisor put on that shift | "Yes, I can" stayed. Who tapped it read "You can no longer take it: you are on another shift then." | "You are on this shift.", within half a minute if the list is open | TC-SCRUM-221-10, 11, 14 | [02](02-you-are-on-this-shift-before-after-360.png), [03](03-you-are-on-this-shift-1280.png) |
| "Discard changes", with two changes or more | One tap lost them all | "Discard 12 changes?", with "Keep editing" and "Discard". With one change it is as before | TC-SCRUM-221-12, 13, 15 | [04](04-discard-asks-360.png), [05](05-discard-asks-1280.png), [06](06-the-same-at-320.png) |

## How the app knows

The API did not change. It gives the week to any member who is signed in, with who is on each place. The app reads the week of each request that can still be answered:

| When | Why |
|---|---|
| When the notifications come, before the list is opened | "Yes, I can" is not there for a moment. In the three openings after a reload or on another page, on the real stack, it was never drawn |
| Each time that the list is opened | The member may have answered on another device |
| When there is a new notification about that week | The supervisor may have published it |

If the week can not be read, "Yes, I can" stays, and the API still refuses who can't take the shift.

The week does not say why the member is on the shift. "You are on this shift." is for who has a newer notification that says that they were added to it, or that a swap was done. Any other member got there by covering it.

## The focus

| Step | Where the focus is |
|---|---|
| The question opens | "Keep editing" |
| "Keep editing", or Escape | "Discard changes" again, and nothing was lost |
| "Discard", this week | "Edit schedule", which takes its place |
| "Discard", a later week | The week, as nothing takes its place |
| The supervisor puts the member on the shift while the focus is on "Yes, I can" | The notification, as its answers go away |

TC-SCRUM-221-15 does it with the keyboard only, at 360 and 1280 px, on both weeks, and TC-SCRUM-221-14 the last row. axe-core (WCAG 2.1 A and AA) finds nothing serious or critical in the question nor in the list, at both widths.

## Left

| # | Problem | Proposal |
|---|---|---|
| 1 | When a cover needs the approval of the supervisor, "Yes, I can" is back after a reload until they decide. The API does not tell the member that their answer waits. A second tap changes nothing, and says again that it waits | To decide in SCRUM-221: it needs a change in the API |
| 2 | A member asked twice to cover the same shift, who is then put on it, reads "You are on this shift." under both requests | Accept: it is true of both |
| 3 | A member who covered a shift and then can't come sees "Yes, I can" again under the first request. The answer is right: "This cover is no longer open." | To decide in SCRUM-221: the app does not know that the request ended |

## Tests

| What | Result |
|---|---|
| `npx ng test --watch=false` | 667 of 667, in 34 files |
| `npx ng build` | Done. It warns, as before, that the first load (777 kB) is over the budget (500 kB) |
| `npx playwright test`, on the Compose stack | 156 of 156, with this branch and `main` at `ee2c0397`, before #175 was merged there. In two goes: this computer ran out of memory after 77 of them, and the files that were left ran after. The CI runs all of them in one go on each push. The 5 new ones passed 25 times in 25 |
| The new tests on the version from before | They fail: 13 of the 14 unit tests and 4 of the 5 browser tests. The other unit test, TC-SCRUM-221-13, keeps what did not change: with one change there is no question. The fifth browser test, with the keyboard on "Yes, I can" when it goes away, was written after, and failed on the first version of this correction (`4efa3430`) |
