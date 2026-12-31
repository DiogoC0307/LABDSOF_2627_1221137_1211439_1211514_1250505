# Functional test: the supervisor approves a swap that is checked again (SCRUM-229)

- **Date:** 2026-12-30.
- **Version:** branch `fix/SCRUM-229-check-again-before-approving` (#203), with its API at `6953d8ef`. "Before" is the app of `main` at `3ae70551` on the same API. "Now" is the app of this branch at `65bddffe`.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** the Docker Compose stack on a laptop, with the demo data of SCRUM-217 (`tools/demo-data`). The checks were the real ones (`REGRAS_V6`).
- **Browser and device:** Chromium on Windows 11, headless, with windows of 360 and 1280 px. Not a real phone and not a real screen reader.
- **Data:** synthetic only. The people do not exist.

**Result:** pass, at 360 and 1280 px.

For each step, *Alfa Demo* (professional) asked *Foxtrot Demo* (volunteer) for a swap of two shifts of 10 hours, and Foxtrot accepted. With the approval of the supervisor on, the swap waited. The admin then changed a weekly limit, and the supervisor pressed "Approve" with the keyboard.

| # | The admin changed | "Approve" | "Approve" again, once the rules had answered |
|---|---|---|---|
| 1 | 40 h to 38 h, and 24 h to 22 h: both can still take the shifts | `409` "Check pending". The app says "Escala is checking both members again. Try again in a moment.", with "Approve" and "Reject" | `200`. "Approved.", and the two shifts change hands ([01](01-checked-again-360.png), [03](03-both-cases-1280.png)) |
| 2 | The limit of volunteers to 9 h | The same | `409` `not_eligible`. "This swap can't be approved. Foxtrot Demo: Over the weekly hours limit with this shift." Only "Reject" is left, and nothing changes ([02](02-refused-360.png), [03](03-both-cases-1280.png)) |
| 3 | Both limits to 9 h | The same | The same, with a sentence for each member ([02](02-refused-360.png)) |

- **Before,** step 1 said "Escala is checking this member's shifts again. Try again in a moment.", the sentence of a cover ([01](01-checked-again-360.png)).
- **The rules answered** 0.5 to 0.8 seconds after "Approve". Pressed again before that, the app says the same sentence again.
- **The focus** stays on "Approve" while the members are checked, so pressing Enter again is enough. When "Approve" goes, the focus is on the notification.
- **For a screen reader,** each sentence comes in the same `output`, which is on the page from the start: first the check, then "Approved." or who can't and why.
- **"Reject"** after steps 2 and 3 asked for the reason, and the swap was rejected.

The other notifications in the pictures are of the other steps, on the same database.

## Automated tests

| What | Result |
|---|---|
| `npx ng test --watch=false` | 669 of 669, in 34 files. TC-SCRUM-229-07 and 08 are new. 07 fails on the version from before; 08 keeps what the API's refusal already did |
| `npx playwright test`, on the Compose stack | 160 of 160. TC-SCRUM-229-09 is new, at 360 and 320 px and at 1280 px, and both fail on the version from before |

In a first run of the browser tests four others failed, because the approval of the supervisor was still on from the steps above. With it off, as on a new database, all passed.
