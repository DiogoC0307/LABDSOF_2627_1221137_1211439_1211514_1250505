# Functional test: a swap that the rules refused, for who asked (SCRUM-219)

- **Date:** 2026-12-30.
- **Version:** branch `fix/SCRUM-219-tell-who-asked` with `main` at `85b93706`. "Before" is its commit `0516ae71`: the API of SCRUM-219 with the app as it was. "After" is the same API with the app of this change.
- **Version of [the old notification](#the-old-notification), tried later that day:** the branch with `main` at `3ae70551`. "Before" is its commit `efe1d520`, and "now" is this change, on the same API and worker.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** the Docker Compose stack on a laptop, with the real API and worker, and the demo data of SCRUM-217 (`tools/demo-data`).
- **Browser and device:** Chromium on Windows 11, headless, with windows of 320, 360 and 1280 px. Not a real phone and not a real screen reader.
- **Data:** synthetic only. The people do not exist.

**Result:** the member who asked reads that the swap can't be done, and asks someone else from there.

## The path

| # | Who | Does | Before | Now |
|---|---|---|---|---|
| 1 | Bravo Demo | Says that they can't come on 12 January | | |
| 2 | Alfa Demo | Asks Bravo to swap 12 January for 15 January | "Asked Bravo Demo." | The same |
| 3 | Bravo Demo | Accepts | "This swap can't be done. Unavailable then." | The same |
| 4 | Alfa Demo | Opens the notifications | "Swap declined", and nobody declined | "Swap can't be done", with "one of you can't take the other's shift" |
| 5 | Alfa Demo | Opens the notification | "This swap can't be done. Your colleague can't take this shift.", and nothing to do | The same sentence, and "Ask someone else" |
| 6 | Alfa Demo | "Ask someone else" | Had to find the shift again and ask from there | 17 shifts to choose from, and says again which shift Alfa gives |
| 7 | Alfa Demo | Asks Charlie Demo | | "Asked Charlie Demo." |
| 8 | Charlie Demo | Accepts | | "Swap done." Alfa now has 17 January |

Alfa never reads why Bravo can't: it is private (T-08).

The API still lists the shift that was refused, 18 in all, and answers "You already asked this colleague to swap these shifts." to who asks for it again. The app leaves it out.

Pictures: [the notification](01-the-notification-before-after-360.png) and [the swap](02-the-swap-before-after-360.png), before and after, at 360 px; the same at [320 px](03-the-same-at-320.png) and at [1280 px](04-the-same-at-1280.png).

## The old notification

The first try left two problems: the old notification of a swap that is over told the member to try again, and who was refused by two colleagues was still offered one of the two shifts. Both are solved here, with no change to the API: it already answers `404` for a shift that is not the member's, and `GET /api/v1/swaps` already says which swaps were refused.

| # | Who | Does | Before | Now |
|---|---|---|---|---|
| 1 | Bravo Demo and Charlie Demo | Say that they can't come on 12 January | | |
| 2 | Alfa Demo | Asks Bravo, and then Charlie, to swap 12 January. Both accept, and the rules refuse both | | |
| 3 | Alfa Demo | Asks Golf Demo, who declines | | |
| 4 | Alfa Demo | "Ask someone else", from the notification of Charlie's swap | 17 of the 18 shifts that the API gives; Bravo's is one of them | 16, without Bravo's and Charlie's |
| 5 | Alfa Demo | "Ask to swap", from their own shift | 18 of 18, with both | 16, without both |
| 6 | Charlie Demo | Can come after all, and accepts again | "Swap done." 12 January is now Charlie's | |
| 7 | Alfa Demo | Opens the old notification of Bravo's swap, and "Ask someone else" | "Could not load your colleagues' shifts. Try again.", with "Try again" | "You are no longer on this shift.", with nothing to press but "Close" |
| 8 | Alfa Demo | The same from "Swap declined", of Golf's swap | The same as in 7 | The same as in 7 |

Steps 7 and 8 were tried at 320, 360 and 1280 px, with the same result. Picture: [step 7, before and after](05-the-old-notification-before-after-360.png), at 360 px.

## Tests

| What | Result |
|---|---|
| `npx ng test --watch=false` | First try: 656 of 656. Of the 7 new tests, 3 fail on the version from before; the other 4 say who is not offered "Ask someone else", and pass on both |
| `npx ng build` | Done. It warns, as before, that the first load (775 kB) is over the budget (500 kB) |
| `npx playwright test`, on the Compose stack | First try: 150 of 150, in 2.7 minutes. The 3 new ones fail on the version from before, and pass 15 times in 15 on this one |
| `npx ng test --watch=false`, with the old notification | 682 of 682. Of the 8 new tests, 6 fail on the version from before; the other 2 say that "Try again" stays when there is no network or no answer, and pass on both |
| `npx playwright test`, with the old notification | 164 of 164, in two parts. The 3 new ones fail on the version from before |
