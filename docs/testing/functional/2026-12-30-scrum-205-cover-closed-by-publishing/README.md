# Functional test: publishing someone on a slot closes its cover request (SCRUM-205)

- **Date:** 2026-12-30.
- **Version:** branch `fix/SCRUM-205-close-cover-on-publish` at `8b8abc37`, joined on the laptop to `main` at `4cb04781` and to #195 (`88b8fc5b`, SCRUM-221) and #197 (`eef966ce`, SCRUM-182), which were approved and not merged yet.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** Docker Compose on a laptop, with an empty database: web app, API, worker, RabbitMQ and databases. The worker's checks were the real ones.
- **Browser and device:** Chromium 159 on Windows 11, headless, with windows of 320, 360 and 1280 px. Not a real phone.
- **Data:** synthetic only: a supervisor and four invented firefighters (Test Member A, B, C and D).

**Result:** whoever was asked and taps "Yes, I can" after the supervisor published someone else reads "Someone else covered it first.", and one member stays on the shift. The path was walked twice, in two weeks, with the same answers up to that tap; the first walk stopped after it, on a mistake of the script.

## Steps and results

A is on a published shift. B, C and D can cover it.

| # | TC | Step | Expected | Result |
|---|---|---|---|---|
| 1 | TC-SCRUM-205-01 | A taps "I can't come" | The slot opens, and B, C and D are asked | Pass: "Can you cover a shift?", with "Yes, I can" and "Not this time" ([01](01-asked-to-cover-360.png)) |
| 2 | TC-SCRUM-205-01 | The supervisor puts D on the slot and publishes. B still has the buttons on the screen, as the app looks for news every 30 s, and taps "Yes, I can" | It is not accepted, and B is told | Pass: `409 already_filled`, and B reads "Someone else covered it first." D is the only one on the shift ([02](02-yes-after-publishing-360.png), [03](03-the-same-at-320.png)) |
| 3 | TC-SCRUM-205-02 | C does nothing | The question can't be answered any more | Pass: at the next look for news C gets "Shift covered", and the question says "Already covered.", with no buttons ([04](04-asked-and-did-not-answer-360.png)) |
| 4 | TC-SCRUM-205-02 | D, who had been asked too, opens the notifications | D is not told that someone else has the shift | Pass: "You were assigned to a shift", and the question says "You are on this shift.", with no buttons ([05](05-put-on-the-shift-360.png)). That sentence comes with #195: before it, D still saw "Yes, I can" |
| 5 | TC-SCRUM-205-02 | A and the supervisor open the notifications | They are told | Pass: "Shift covered" ([07](07-supervisor-1280.png)) |
| 6 | TC-SCRUM-205-02 | B loads the page again | The question can't be answered | Pass: "Already covered.", with no buttons ([06](06-asked-after-a-reload-1280.png)) |

Nothing goes past the side of the screen at 320, 360 and 1280 px. The API logged no error and no warning in the two walks, and the worker logged no error.

## Left

"Shift covered" says "Someone accepted it.", also when it was the supervisor who put someone on the slot. The text is the one from when a colleague accepts, and this branch does not change the app.

## Not covered here

- Accepting in the same instant as the publication, with and without approval: in the automated test `PublicationClosesCoverIT` (TC-SCRUM-205-03).
- A cover that waits for the supervisor's approval, and two alike slots: only in that test (TC-SCRUM-205-04, 05).
- A real phone and other browsers.
- dev, qa and prod.
