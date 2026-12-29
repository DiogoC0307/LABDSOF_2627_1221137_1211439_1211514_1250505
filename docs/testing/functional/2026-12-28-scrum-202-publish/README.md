# Functional test: publishing a week keeps who accepted a cover meanwhile (SCRUM-202)

- **Date:** 2026-12-28.
- **Version:** branch `fix/SCRUM-202-publish-keeps-acceptances`, which starts from `main` at `a17f4983`. The steps were done three times, the last at `249431c6`, after the corrections from two reviews of the branch, with the same results. The captures are from the first time.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** Docker Compose on a laptop: web app, API, worker, RabbitMQ and databases. The worker's checks were the real ones.
- **Browser and device:** Chromium 159 on Windows 11, headless, with windows of 320, 360 and 1280 px. Not a real phone.
- **Data:** synthetic only: a supervisor and four invented members (Rui Almeida, Marta Silva, Pedro Santos and Diana Lopes).

## The week

A published week with three shifts of 08:00 to 20:00, all with Rui as the driver, and Pedro as crew member on Tuesday. The same steps were done at each width, in a week of its own.

1. The supervisor opens the week, asks for one more crew member on Tuesday and deletes Saturday. Thursday is not touched. Nothing is published yet.
2. Rui says "I can't come" to the three shifts, and Marta accepts the three covers.
3. The supervisor, whose page still shows Rui, publishes.

The supervisor's steps were done in the app. The first publication and the answers of Rui and Marta were sent to the API.

## Steps and results

| # | TC | Step | Expected | Result |
|---|---|---|---|---|
| 1 | TC-SCRUM-202-03 | Publish, with Tuesday changed and Saturday deleted | Nothing is published. The app says which shifts changed and who is on each one now | Pass at the three widths ([01](01-shift-changed-320.png), [02](02-shift-changed-320-end.png), [03](03-shift-changed-360.png), [04](04-shift-changed-1280.png)) |
| 2 | TC-SCRUM-202-03 | "Back to the schedule", then open Tuesday | The changes are still there ("2 unpublished changes"), and Tuesday has Marta on it | Pass: the changes at the three widths, Tuesday at 360 px ([05](05-edits-kept-360.png)) |
| 3 | TC-SCRUM-202-03 | Publish again | Published: Tuesday with Marta, Pedro and one open place; Saturday cancelled | Pass at the three widths |
| 4 | TC-SCRUM-202-01 | Thursday, which the supervisor did not touch, after step 3 | Marta keeps it, Rui does not come back, and neither is told of a change on it | Pass at the three widths |
| 5 | TC-SCRUM-202-05 | After step 3, the notifications received since Marta accepted | Marta is told that Saturday was cancelled, which the supervisor chose after seeing her on it. Rui is told nothing | Pass at the three widths |
| 6 | TC-SCRUM-202-04 | In another week, through the API: publish a change to Thursday with the worker stopped; Marta accepts the cover on Tuesday while the week is `CHECKING`; start the worker | The week is published, with Marta on Tuesday and the change on Thursday | Pass |

## The message on each width

| Measure | 320 px | 360 px | 1280 px |
|---|---|---|---|
| Sideways scroll, on the page and in the message | 0 | 0 | 0 |
| The message fits in the window | Yes | Yes | Yes |
| Hidden below, reached by scrolling the list | 140 px | 89 px | 0 |
| Smallest button | 114 x 44 px | 114 x 44 px | 114 x 44 px |
| axe-core 4.14.1, WCAG 2.1 A and AA | 0 | 0 | 0 |

To a screen reader, the browser gives an `alertdialog` with the name "The week changed while you were editing" and the whole text as its description: each shift, who is on it and what publishing again does. The message says this in words, so it does not depend on its colour.

## Not covered here

- Swaps (TC-SCRUM-202-02): only in the automated test `PublishKeepsAcceptancesIT`.
- A real phone, a screen reader used by a person, and other browsers.
- dev, qa and prod.
