# Functional test: the notifications and the swap on a phone (SCRUM-184, second part)

- **Date:** 2026-12-24.
- **Version:** "Before" is the first part of SCRUM-184 with SCRUM-187 (PR #150); "After" is branch `feat/SCRUM-184-notifications-phone`, which starts from it.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** Docker Compose on a laptop, built from the branch.
- **Browser and device:** Chromium on Windows 11, headless, with windows of 320, 360 and 1280 px. Not a real phone.
- **Data:** synthetic only. The notifications, the swap and the people are made up in the test (`e2e/tests/made-up-notifications.ts`) and answered in the browser. The principal journey (SCRUM-100) ran against the real API of the stack, with a real request to cover.

## Steps and results

| # | TC | Step | Expected | Result |
|---|---|---|---|---|
| 1 | TC-SCRUM-184-04 | A member with a shift to confirm, a request to cover and a swap opens the list | "Need your answer" first, each with its two answers side by side; the newer "Schedule published" is under "Earlier" | Pass ([01](01-list-member-before-after-360.png), [02](02-list-member-before-after-320.png), [03](03-list-member-before-after-1280.png)) |
| 2 | TC-SCRUM-184-04 | "Not this time" | Only marked as read; "You can still say yes until someone else does.", and "Yes, I can" still works after the page is loaded again | Pass ([04](04-question-and-answers-360.png)) |
| 3 | TC-SCRUM-184-04 | "Decline" on a swap, then load the page again | "You declined this swap.", under "Earlier", with no answers | Pass. **Before**, a swap already declined asked again after the page was loaded |
| 4 | TC-SCRUM-184-04 | The supervisor rejects a swap with no reason, then with one, and approves a cover | They come first; nothing is sent without a reason | Pass ([05](05-list-supervisor-before-after-360.png)) |
| 5 | TC-SCRUM-184-04 | On a phone: Back with the list open; with the question over it; after closing it with the arrow or Escape | The whole screen; Back closes what is on top and stays on the page, and leaves no step behind | Pass (30 of 30 runs) |
| 6 | TC-SCRUM-184-04 | At 10:00, a shift of today to confirm that ended at 08:00, and one that started at 08:00; a cover and a swap of a shift that started at 08:00 | Only the one still on is first, with its two answers. The others are under "Earlier" with no answers, and say "The shift has ended.", "The shift has started." or "One of these shifts has started." | Pass ([10](10-shift-ended-320.png)). **It failed before**, on the shift's card and here |
| 7 | TC-SCRUM-184-05 | 320 px, text at 100% and 200% | Nothing cut, every control 44 px or more | Pass ([02](02-list-member-before-after-320.png), [08](08-swap-before-after-320.png)). **Before**, the names of the colleagues to ask were written one over the other |
| 8 | TC-SCRUM-184-06 | Ask for a swap from the shift; accept one in its dialog | As before, in the new look; the list says "Swap done." too | Pass ([06](06-swap-request-before-after-360.png), [07](07-swap-ask-before-after-360.png), [09](09-swap-before-after-1280.png)) |
| 9 | TC-SCRUM-184-07 | "I can't come" in the list, "Keep my shift", and again | The same question as on the shift; nothing is sent, not even "read", until it is confirmed; "I'm coming" is one tap | Pass ([04](04-question-and-answers-360.png)). **Before**, one tap gave the place up |
| 10 | TC-SCRUM-184-09 | The keyboard only; Escape and the bell again at once | The focus stays in the list, goes to the notification answered, and back to the bell | Pass. **It failed before:** the bell said that the list was open and nothing showed |
| 11 | TC-SCRUM-100-01 to 06 | The principal journey, against the API of the stack | As before, with "Yes, I can" for a cover | Pass (automated) |
| 12 | TC-SCRUM-184-04 | A member who said "Yes, I can" to two covers, one then approved and one rejected with a reason, opens the list | Both requests are under "Earlier" with no answers, and say "You are covering this shift." and "Rejected:" with the reason; nothing cut at 320 px, and axe finds nothing | Pass ([11](11-cover-decided-360-320.png)). **It failed before:** "Yes, I can" was still there |
| 13 | TC-SCRUM-84-01 | 2026-12-28, with the first part and `main` merged in: the supervisor is told about extra hours (SCRUM-84), taps them, and goes Back; at 360 and 1280 px, and again from the page itself | They are under "Earlier" with no answers. "Extra hours" opens, the list closes, and one Back returns to the Schedule | Pass ([12](12-extra-hours-and-warning-320-360.png), [13](13-extra-hours-opened-360.png), [14](14-extra-hours-and-warning-1280.png)). **It failed on a phone right after the merge:** the list closed and the page did not open, because the browser took the list's step out of the history and the new page with it |
| 14 | TC-SCRUM-83-01 | 2026-12-28: the supervisor is told that a member covers often (SCRUM-83), at 320 px, with the text at 100% and 200% and with letters as wide as on Linux | The whole sentence is read, under "Earlier" with no answers; axe finds nothing | Pass ([12](12-extra-hours-and-warning-320-360.png), [14](14-extra-hours-and-warning-1280.png)) |
| 15 | TC-SCRUM-184-04 | 2026-12-28: the two answers of each notification at 360 px, with letters as wide as on Linux | Side by side. Below 416 px they now start under the icon and not under the text; pictures 01 and 04 are from before | Pass ([12](12-extra-hours-and-warning-320-360.png)). **It failed before:** "Not this time" went under "Yes, I can" |

Steps 13 to 15 ran on the production build with a made-up sign-in, and not on the Compose stack; the CI runs them on the stack.

axe-core 4.14.1 (WCAG 2.1 A and AA) finds nothing serious or critical at 360 and 1280 px in the list, the list with answers given, the question and the swap.

The automated part is in [`notifications-phone.spec.ts`](../../../../e2e/tests/notifications-phone.spec.ts).

## What still needs an answer

The list of notifications says whether a shift was confirmed, but not whether a cover, a swap or an approval was answered. So:

- **Swaps and approvals:** the app reads the swap or the cover when the list opens, with the requests it already used for the swap dialog and for the names of an approval.
- **Covers:** one is "to answer" until it is read. The API has no "no", so opening it, "Not this time" and "Mark all as read" all move it to "Earlier" the next time the list opens.
- **A shift to confirm** is answered until it ends, as on its card. Then it is under "Earlier" with "The shift has ended." and no answers.
- **Covers, swaps and approvals** are answered until the shift starts, because the API closes them then; for a swap, the first of its two shifts. The swap dialog, which the list opens, does the same.
- **In the shift**, "Ask to swap" goes when it starts, and the supervisor's "Mark as coming" and "Mark as can't come" when it ends.

## Not covered here

- A real phone, a screen reader used by a person, and other browsers: they are part of SCRUM-189.
- dev, qa and prod.
