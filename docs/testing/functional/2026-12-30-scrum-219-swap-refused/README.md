# Functional test: a swap that the rules refused, for who asked (SCRUM-219)

- **Date:** 2026-12-30.
- **Version:** branch `fix/SCRUM-219-tell-who-asked` with `main` at `85b93706`. "Before" is its commit `0516ae71`: the API of SCRUM-219 with the app as it was. "After" is the same API with the app of this change.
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

## Left

| # | Problem | Proposal |
|---|---|---|
| 1 | After Alfa gave that shift to Charlie, the old notification still offers "Ask someone else". Who taps it reads "Could not load your colleagues' shifts. Try again.", and trying again does not help. By the code, it is the same today for a swap that a colleague declined; that was not tried | Say "You are no longer on this shift." when the API answers `404` |
| 2 | Only the shift of the swap that was opened is left out. Who was refused by two colleagues still sees the other one, and reads "You already asked this colleague to swap these shifts." | Accept, or leave them out in the API |

## Tests

| What | Result |
|---|---|
| `npx ng test --watch=false` | 656 of 656. Of the 7 new tests, 3 fail on the version from before; the other 4 say who is not offered "Ask someone else", and pass on both |
| `npx ng build` | Done. It warns, as before, that the first load (775 kB) is over the budget (500 kB) |
| `npx playwright test`, on the Compose stack | 150 of 150, in 2.7 minutes. The 3 new ones fail on the version from before, and pass 15 times in 15 on this one |
