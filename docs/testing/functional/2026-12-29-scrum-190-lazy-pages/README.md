# Functional test: the first visit downloads only the Schedule (SCRUM-190, web part)

- **Date:** 2026-12-29.
- **Version:** "Before" is branch `fix/SCRUM-182-screen-review` (PR #169, at `bfa49f56`); "After" is branch `feat/SCRUM-190-lazy-pages`, which starts from it.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** the production build of the web app on a laptop. The times and the automated tests are on the Docker Compose stack.
- **Browser and device:** Chromium on Windows 11, headless. Not a real phone.
- **Data:** synthetic only.

**Result:** the first download goes from 978.25 to **753.03 kB**. On Chrome's "Slow 4G" the week is on the screen 1.3 seconds sooner. The build fails above 1 MB; with PR #168 joined too, the total is 757.15 kB.

## Size, by file

From `npx ng build`, before compression:

| File | When it comes | Before | After |
|---|---|---|---|
| `main` | First visit | 942.14 kB | 716.86 kB |
| `styles` | First visit | 36.10 kB | 36.17 kB |
| **Initial total** | | **978.25 kB** | **753.03 kB** |
| `time-field`: the boxes of the times, with the form field, the list and the text box of Angular Material | A supervisor adds a shift or edits its times | in `main` | 107.35 kB |
| Shared by the pages with a form (`@angular/forms`) | With the first of them | in `main` | 45.78 kB |
| `corps-settings` | Settings | in `main` | 41.02 kB |
| `unavailability` | "When I can't" | in `main` | 20.99 kB |
| `member-form` | Register or edit a member | in `main` | 15.97 kB |
| `extra-hours` | Extra hours | in `main` | 15.76 kB |
| `members-list` | Members | in `main` | 8.10 kB |
| Two small shared files | With the pages that use them | in `main` | 2.48 kB |

The five pages alone would bring it to 899.38 kB. The rest is `time-field`. The swap dialog, the other dialogs of the Schedule and "Register extension" stay in `main`: they are about 20 kB together, and most of what they use is there for the rest of the page.

## Time until the week is on the screen

At 360 x 740 px, with nothing kept from an earlier visit, already signed in, on "Slow 4G" as Chrome's DevTools has it (1.44 Mb/s down, 0.675 Mb/s up, 562.5 ms for each request). Both versions were served by the same nginx, with the configuration of the stack and the same API.

| | 1 | 2 | 3 | Middle | Downloaded |
|---|---|---|---|---|---|
| Before: the bar | 7.06 s | 7.06 s | 7.04 s | 7.06 s | |
| Before: the week | 7.44 s | 7.43 s | 7.42 s | **7.43 s** | 1001 kB |
| After: the bar | 5.56 s | 5.56 s | 5.54 s | 5.56 s | |
| After: the week | 6.13 s | 6.18 s | 6.16 s | **6.16 s** | 775 kB |
| Before: the sign-in, not signed in | 7.56 s | 7.58 s | 7.57 s | 7.57 s | 999 kB |
| After: the sign-in, not signed in | 6.54 s | 6.54 s | 6.57 s | 6.54 s | 774 kB |

**What would help more:** nginx sends the files as they are. With `gzip on` for the scripts and the styles, tried on the laptop only, the week is there in **3.34 s** (3.34, 3.29 and 3.37) and the download is 261 kB. That is in `infra/`, so it was not changed here.

## What was seen

| # | Step | Expected | Seen | Test |
|---|---|---|---|---|
| 1 | First visit, and a shift opened | No file of another page is asked for | As expected | TC-SCRUM-190-01 |
| 2 | Each page opened for the first time, its files held back, at 360 and 1280 px | The bar does not move, "Loading…" at once, and the page then comes in the same column. The focus stays on the link and the tab says "Escala", as before | As expected ([01](01-loading-and-not-opened-360.png)) | TC-SCRUM-190-02 |
| 3 | A page opened with no network, before the service worker has kept the app | "This page did not open. There is no network. Check it, then try again.", with the bar. "Try again" opens the page when the network is back | As expected ([01](01-loading-and-not-opened-360.png), [02](02-not-opened-320-1280.png)) | TC-SCRUM-190-03, 10 |
| 4 | A page opened when its file is no longer on the server | "Reload to open it. There may be a new version of Escala." "Reload" opens the page | As expected ([01](01-loading-and-not-opened-360.png)) | TC-SCRUM-190-04, 10 |
| 5 | Back to the Schedule while a page is coming | The Schedule stays | As expected | TC-SCRUM-190-05 |
| 6 | "Add shift" with the files held back, at 360 and 1280 px | "Loading…" in the place of the times; the dialog and the focus do not move | As expected ([03](03-add-shift-360.png)) | TC-SCRUM-190-06 |
| 7 | "Add shift" and "Edit times and places" when the files do not come, at 360 and 1280 px | "Could not load the times. Check your network, then reload the page." The rest can be used | As expected ([03](03-add-shift-360.png)) | TC-SCRUM-190-07 |
| 8 | "Extra hours" from the notifications of a phone, with a slow network | The page stays, and Back goes to the Schedule | As expected | TC-SCRUM-190-08 |
| 9 | With the service worker, no network after the first visit | Every page opens, from its link and loaded again, and "Add shift" has its times | As expected | TC-SCRUM-190-09 |

At 320, 360, 768, 1024 and 1280 px, "Loading…" and "This page did not open" are not cut and do not scroll sideways. axe finds nothing on the second.

Found and corrected on the way: "Try again" did nothing at first. It used the reload of the "new version" notice, which waits for the service worker, and in this case there is none.

## What to know

- While a page is coming, the menu still marks the page before. It changes when the page is there, as the address does.
- The page before is taken off the screen while the next one comes. Whoever goes back to the Schedule meanwhile has it loaded again, as after any other page.
- After a page did not open once, it says so until it is loaded again, also when the network is back. That is what its button does.
- "When I can't" and Settings still move when the answer of the API comes, as before this change. Chrome's layout shift at 360 px, with the API 0.6 s slower: 0.087 before and after in "When I can't"; 0.071 and 0.031 before, 0.059 after in Settings.

## What could not be seen

- A real phone, other browsers, and dev, qa and prod.
- A real deploy while the app is open: the missing file was made up in the browser, with the answer nginx gives for a file it does not have.

## Tests

| Suite | Result |
|---|---|
| `npx ng test --watch=false` | 516 passed, in 32 files; 536 with PR #168 joined |
| `npx ng build` | Pass |
| `npx playwright test`, on the Compose stack | 88 passed in 3.1 minutes; the 12 new ones take about 16 seconds. The limit of the CI is 5 minutes |
