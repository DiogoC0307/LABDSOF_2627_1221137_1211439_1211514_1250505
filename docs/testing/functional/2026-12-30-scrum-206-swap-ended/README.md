# Functional test: a swap that ended because a shift changed (SCRUM-206)

- **Date:** 2026-12-30.
- **Version:** branch `fix/SCRUM-206-swap-ends-when-shift-changes`, with the API at `dd06368a` and the app at `360d9750`. "Before" is the app and the API of `main` and of this branch before those two commits: the swap already ended, and the app said that it was rejected.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright. The requests, the Accept of the colleague and the weeks published again were sent to the API; what each person reads, and "Ask someone else", were seen and done in the PWA.
- **Where:** the Docker Compose stack on a laptop, with the real API and worker, and the demo data of SCRUM-217 (`tools/demo-data`).
- **Browser and device:** Chromium on Windows 11, headless, with windows of 320, 360 and 1280 px. Not a real phone and not a real screen reader.
- **Data:** synthetic only. The people do not exist.

**Result:** nobody reads that the swap was rejected when it was a shift that changed. A rejection of the supervisor reads as before, with the reason.

## The paths

Alfa Demo asks Bravo Demo to swap a Tuesday for a Friday, both from 08:00 to 20:00. All four were walked at the three widths, with the same result.

| # | What happens | Who reads it | Before | Now |
|---|---|---|---|---|
| 1 | Bravo has not answered, and the week is published with Alfa's Tuesday until 18:00 | Alfa, in the list | "Swap rejected", "Rejected: One of the two shifts changed, so the swap did not go ahead." | "Swap can't be done", with both shifts and "One of the two shifts changed, so the swap did not go ahead." |
| | | Alfa, in the swap | "Rejected: One of the two shifts changed…", and nothing to do | "This swap can't be done. One of the two shifts changed.", and "Ask someone else" |
| | | Alfa, after "Ask someone else" | | "You give: Crew member", with the Tuesday as it is now, 08:00 – 18:00. They ask Delta Demo: "Asked Delta Demo." |
| | | Bravo, under what they were asked | "Rejected: One of the two shifts changed…" | "This swap can't be done. One of the two shifts changed.", and nothing to answer |
| 2 | Swaps need approval. Bravo accepts, the supervisor is asked to approve, and the week is published with Bravo's Friday until 18:00 | The supervisor, in the list | "Swap rejected" | "Swap can't be done" |
| | | The supervisor, under "Approve swap?" | "Already decided.", and nobody had decided | "This swap can't be done. One of the two shifts changed.", with no Approve and no Reject |
| 3 | Bravo accepts, and the supervisor rejects it: "Both are needed." | Alfa, in the list and in the swap | "Swap rejected", "Rejected: Both are needed." | The same, and no "Ask someone else" |
| 4 | Bravo has not answered, and the week is published with Charlie Demo in Alfa's place | Alfa, in the swap | "Rejected: One of the two shifts changed…" | "This swap can't be done. One of the two shifts changed.", and no "Ask someone else": they have no shift to give |

Pictures, before and after at 360 px: [who asked](01-who-asked-before-after-360.png), and [the colleague and the supervisor](02-colleague-and-supervisor-before-after-360.png). The same now at [320 px](03-the-same-at-320.png) and at [1280 px](04-the-same-at-1280.png).

## Found on the way

When the shift changed while a swap was still being checked, whoever had pressed Accept read "Swap done.". It was false: the swap had ended. Now they read that it can't be done (TC-SCRUM-206-14).

## Left

| # | Problem | Proposal |
|---|---|---|
| 1 | Who had the old answers still open and presses one reads what the API answers to a swap that is closed: "This request is already declined." or "This request is already closed.", without saying why | Let the API say that a shift changed |
| 2 | A supervisor who opens the swap from the notification reads "Yours" and "Theirs", as if one of the shifts were theirs. It was so before this change | Show both names to who is not in the swap |

## Tests

| What | Result |
|---|---|
| `npx ng test --watch=false` | 679 of 679, with `main` at `172be149`. Of the new tests of this change, 12 fail on the version from before |
| `npx playwright test`, on the Compose stack | 165 of 165, with `main` at `172be149`. The 9 new ones fail with the app of `main`, since the title is "Swap rejected" |
