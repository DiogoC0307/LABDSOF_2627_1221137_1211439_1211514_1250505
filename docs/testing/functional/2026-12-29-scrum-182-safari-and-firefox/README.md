# Functional test: Escala in Safari and in Firefox (SCRUM-182)

- **Date:** 2026-12-29.
- **Version:** the numbers by browser are of `22643d2c`, the last commit of PR #190, with `main` at `5d89760e`. The two corrections are on `7f3fbf91`, the last commit of PR #188, with `main` at `86613f4e`.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** the Docker Compose stack on a laptop with Windows 11.
- **Browsers:** WebKit, the engine of Safari, Firefox and Chromium, as Playwright 1.65.1 brings them, headless. **Not a real iPhone, iPad or Mac:** what only they can tell is [in the list below](#on-a-real-iphone).
- **Data:** synthetic only. The people do not exist.

**Result:** in WebKit at 390 px and in Firefox a person can do everything of the principal journey. One serious error was found, on a wide screen in WebKit, and is corrected. So is the icon of the home screen of an iPhone.

## What was corrected

| Problem | Who has it | Now | Test | Picture |
|---|---|---|---|---|
| A week that a member opens for the first time looks empty, with "Published" beside it. The shifts are 8 px high and do not open. Loading the page again does not put it right | In WebKit, at 1024 px or more: a Mac with Safari, or an iPad on its side. Not on a phone (390 and 768 px were tried), and not the supervisor | The shifts are there, and open | TC-SCRUM-182-43 | [01](01-a-week-in-webkit-before-after-1280.png) |
| The icon for the home screen of an iPhone was an SVG, which it is not known to take | Who adds Escala to the home screen | A PNG of 180 px, made from `icon.svg`, with no transparent part. The iPhone rounds the corners | TC-SCRUM-182-44 | [02](02-the-icon-at-180.png) |
| `favicon.ico` and eight PNG files were the logo of Angular | Any browser that does not take the SVG icon. Nothing used the PNG files, but each device kept them | `favicon.ico` is the icon of Escala, and the PNG files are gone | TC-SCRUM-182-44 | |

**CI does not see the first one.** It runs only Chromium, which never had it. If it comes back, only a run in WebKit tells: TC-SCRUM-182-43 fails there 5 times in 5 without the correction and passes 5 times in 5 with it. In Chromium it always passes. A picture of the page puts the error right for a moment, so picture 01 is from the video of the test.

## The browser suite in the three engines

Before the corrections, 151 tests in each:

| Engine | Passed | Failed because of the app | Failed because of the test | Did not run |
|---|---|---|---|---|
| Chromium | 151 | 0 | 0 | 0 |
| WebKit | 124 | 2 | 22 | 3 |
| Firefox | 114 | 2 | 35 | 0 |

- **Because of the app:** in WebKit, the empty week and the bar of the admin; in Firefox, the bar of the admin and "Save member". Only the first one is serious. The others are [below](#left).
- **Because of the test, in WebKit:** 17 expect the focus on a button after a click, or Tab to stop on links, which Safari does not do unless it is set to. 5 measured before the screen had stopped, and pass with a short wait.
- **Because of the test, in Firefox:** 29 say "Page crashed". 24 of them pass without axe, and Firefox never crashed outside the test runner; that points to the tool, but it is not proved. 3 are about having no network, which Playwright does not take away from the installed app in Firefox. 3 say that text is cut at 1024 px, and in the pictures all of it can be read.

The principal journey was also done by script on the real API, in WebKit at 390 px with touch, in Firefox and in Chromium: sign in, see the week, open a shift, answer, swap, cover, ask for extra hours, say when one can't come, and publish. All of it passed in the three, with the AI off.

## On a real iPhone

What Playwright can not tell: the keyboard on the screen, the date and time pickers, the bars of Safari, the home screen, and the app coming back after the phone was locked. In Safari:

1. **Open the app and sign in.** The bar at the bottom is whole, above the line of the iPhone.
2. **Slide the week up and down.** The bar at the bottom does not jump, and does not cover the last shift.
3. **Open a shift and tap "Ask to swap".** All the buttons can be seen, none behind the bar of Safari.
4. **In "Extra hours", tap "Register call-out", then "Reason".** The screen does not zoom, and what you write can be seen with the keyboard open.
5. **In the same place, choose the day and the time.** The picker of the iPhone opens, and what you choose fits in its box.
6. **In "When I can't", save a date.** "Save" can be reached with the keyboard open, and the date that is saved is the one you chose.
7. **Share, then "Add to Home Screen".** The icon is a white E on blue.
8. **Open the app from that icon, turn on airplane mode, and open it again.** It shows the last week and says that there is no network.
9. **With the app open, lock the iPhone for a minute. Meanwhile, a colleague asks you for a swap on another phone.** Unlock it: the number on the bell comes in less than a minute, without loading the page again.

With a Mac or an iPad: sign in as a member, with a wide window or the iPad on its side, and go to the next week with the arrow. The shifts are there.

## Left

None of these stops anybody. They were seen in the engines of Playwright.

| # | Problem | Proposal |
|---|---|---|
| 1 | In Safari, the focus does not go back to the button after a dialog closes. With a finger nobody notices; with a keyboard or VoiceOver it may matter, and that was not tried | Next sprint |
| 2 | At 360 px, the bar of the admin, with five entries, grows from 64 to 73.5 px in "When I can't" (WebKit and Firefox) and in "Extra hours" (WebKit). In Chromium it is always 73.5 px. Members and supervisors always have 64 px | Next sprint |
| 3 | In Firefox at 360 px, a date that is not filled in is cut by the icon of the calendar | Next sprint |
| 4 | In Firefox at 360 px, going down with Tab, "Save member" is under the bar | Next sprint |

## Tests

| What | Result |
|---|---|
| `npx ng test --watch=false` | 629 of 629, on the branch before it takes `main` |
| `npx ng build` | Done. It warns, as before, that the first load is over the budget |
| `npx playwright test`, on the Compose stack | 149 of 149 in Chromium, in 2.8 minutes |
| TC-SCRUM-182-43 and 44, five times in each engine | They pass in WebKit and in Chromium. On the version from before, 43 fails in WebKit and 44 in both |
