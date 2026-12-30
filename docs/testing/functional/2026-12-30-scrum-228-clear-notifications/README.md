# Functional test: clearing notifications in the app (SCRUM-228)

- **Date:** 2026-12-30.
- **Version:** branch `feat/SCRUM-228-clear-notifications` (PR #201), with its API at `bd1423d5`.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** the Docker Compose stack on a laptop, with the demo data of SCRUM-217 (`tools/demo-data`), for pictures 02 to 05: real covers, swaps and publications, and the API of this branch. Pictures 01 and 06 are on a list made up in the browser.
- **Browser and device:** Chromium on Windows 11, headless, with windows of 320, 360 and 1280 px. Not a real phone and not a real screen reader.
- **Data:** synthetic only. The people do not exist.

**Result:** AC1 to AC6 and AC8 work in the app, on the real stack. What is left is [below](#left).

## Where the button is

Two ways were tried at 360 px, picture [01](01-two-ways-at-360.png):

| Way | What it is like |
|---|---|
| **Chosen (left):** an X in a column of its own, at the right | It is never where the text is, so a finger that opens the notification does not touch it. It is always in the same place, and the notification is no taller |
| "Clear" under the text (right) | The word is clear, but it is right under the text that opens the notification, in the same column. Each notification is 20 to 40 px taller |

With large text on a phone the words need the whole width, so the X goes under them, at the right ([06](06-text-at-200-at-360-and-320.png)). A screen reader says what it clears: "Clear Shift covered, 6 minutes ago".

## What was seen on the real stack

Bravo Demo had a swap to answer, two "Your shift changed", "Schedule published" and a cover that Alfa Demo took first.

| AC | What was done | What was seen | Picture |
|---|---|---|---|
| AC1 | "Clear" on "Shift covered", on the phone | It leaves at once, and the others stay. On the computer, opened again, it is not there either | [02](02-one-all-and-none-at-360.png), [04](04-the-same-at-320.png), [05](05-the-same-at-1280.png) |
| AC2 | "Clear all" | "Earlier" is empty, and the bell has the number of what is left | [02](02-one-all-and-none-at-360.png), [04](04-the-same-at-320.png) |
| AC3 | The same, with a swap to answer | It has no "Clear", and stays | [02](02-one-all-and-none-at-360.png) |
| AC4 | "Clear all", and the supervisor changed Bravo's shift before the API answered | "Your shift changed" stayed, on the phone and on the computer | |
| AC5 | "Undo", after one and after all | The same ones, in the same order, unread as they were | |
| AC6 | "Clear" and "Clear all" without network, with the service worker | They are back in their place, and the app says "Could not clear the notification. There is no network. Check it, then try again." | [03](03-no-network-at-360-and-320.png) |
| AC8 | The last ones cleared | "You're all caught up", with "Undo" still there | [02](02-one-all-and-none-at-360.png) |

## "Undo" and the focus

"Undo" is in the panel of the notifications, not in a message over the page: on a phone the panel is the whole screen and keeps the focus, so nothing outside it can be reached. It has no time limit. It stays until something else is cleared or the list closes.

| Step | Where the focus is |
|---|---|
| "Clear" | The next notification. After the last one, the one before it |
| "Clear all", or the only one | The title, "Notifications" |
| "Undo" | The notification that is back, or the title when they were all |

A second press less than half a second after "Clear", or Enter held down, does nothing: the next notification is already in that place. TC-SCRUM-228-16 does it all with the keyboard only, at 360 and 1280 px. axe-core (WCAG 2.1 A and AA) finds nothing serious or critical in the list, after "Clear all", without network and with the empty list.

## A cover that ended

"Shift covered" was what told the app that the request before it had ended. Now it can be cleared, and "Can you cover a shift?" must not ask again. It says "This cover is no longer open." in the place of the answers ([02](02-one-all-and-none-at-360.png), second picture).

## Left

| # | Problem | Proposal |
|---|---|---|
| 1 | A request to cover that was already **read**, whose "Shift covered" was cleared, has "Yes, I can" again after the page is loaded again. The API does not say that a read request ended. Who taps it reads "Someone else covered it first." | To decide in SCRUM-228: it needs a change in the API |
| 2 | One answered since the list opened stays under "Need your answer", with no "Clear", until the list is opened again. "Clear all" takes it too, as the API no longer waits for it | Accept: "Undo" brings it back |

## Tests

| What | Result |
|---|---|
| `npx ng test --watch=false` | 686 of 686, in 34 files. 19 are new |
| `npx playwright test`, on the Compose stack | 164 of 164, in 3.0 minutes. 6 are new |
| The code broken on purpose, in six ways | The new unit tests fail in all six: the date cut to milliseconds, no new list after clearing, nothing back after a failure, "Clear" on what needs an answer, an ended cover forgotten, and the focus with nowhere to go |
