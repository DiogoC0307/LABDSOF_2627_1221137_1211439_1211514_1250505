# Functional test: Members and Settings, and the week with no shifts on a computer (SCRUM-182, SCRUM-189)

- **Date:** 2026-12-29.
- **Version:** "Before" is `16d239d6`: PR #184, at `3dc7a802`, with `main` joined, which has the box "Expiring soon" and the card "Certifications to renew" of PR #165. "After" is branch `fix/SCRUM-182-members-settings`, which starts from it.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** the production build of the web app on the Docker Compose stack, on a laptop. The answers of the API about the week, the members and the settings were made up in the browser, so nothing was saved.
- **Browser and device:** Chromium on Windows 11, headless, with windows of 320, 360 and 1280 px (768 and 1024 px too in the automated tests). Not a real phone.
- **Data:** synthetic only. The people do not exist.

**Result:** the lines that the two reviews left for after PR #165 are corrected. What is new or left is [below](#left).

## The week with no shifts

SCRUM-67 asked for the empty grid and no message on a computer. The PO decided on 29 December 2026 that a computer says it too, so that a member can tell a week with nothing from one that did not load.

| The week | What a member reads in My Shifts, on a phone and on a computer |
|---|---|
| Has no shifts of theirs | "You have no shifts this week.", "The arrows above show other weeks." and "See the weekly schedule". The status is "Published" |
| Is loading | The status is "Loading…". On a computer the days are drawn, empty, as at every change of week |
| Did not load, as the server fails | "Could not load the week's schedule. Escala is not answering. Try again in a moment.", "Try again" and "Not loaded" |
| Did not load, as there is no network | "Could not load the week's schedule. There is no network. Check it, then try again.", "Try again" and "Not loaded" |

Pictures: [the four at 360 px](01-week-four-cases-360.png), [the four at 1280 px](02-week-four-cases-1280.png), and [before and after at 1280 px](03-week-no-shifts-before-after-1280.png). A week kept on the device is shown with its own sentence, as before.

## Members and Settings

| Line | Before | Now | Test | Picture |
|---|---|---|---|---|
| L3 of [the review of every screen](../2026-12-29-scrum-182-screen-review/README.md) | "Who may approve" had "Supervisors ranked FIREFIGHTER_3RD_CLASS or above", cut in the closed list | "Firefighter, 3rd class", read whole at 320 px, and under the list "With a rank, only supervisors of that rank or above." | TC-SCRUM-182-37, 41 | [04](04-settings-before-after-360.png), [05](05-settings-before-after-1280.png) |
| L4 | Nothing while they load, and "Save changes" with nothing to save. When they fail, no reason and no "Try again" | "Loading…", then the reason and "Try again", which asks only for what did not come | TC-SCRUM-182-38 | [08](08-members-not-loaded-before-after-360.png), [09](09-settings-not-loaded-before-after-360.png) |
| L19 | The chosen filter was already light blue | No change was needed | – | [06](06-members-before-after-360.png) |
| L20 | At 320 and 360 px "Times the average" had its box 19 px over the one beside it | Level, also with an error under one of them | TC-SCRUM-182-41 | [04](04-settings-before-after-360.png) |
| L1 of [the accessibility review](../2026-12-30-scrum-189-accessibility/README.md) | After "Save member", "Remove" and "Save changes" the focus was on nothing | On what was saved, on the button that adds one, and on "Save changes". While the answer comes the button keeps it, and pressing again sends nothing. With something wrong, on the first field to correct | TC-SCRUM-182-40 | – |
| L6 of the same | The switch moved with "reduce motion" on | It does not | TC-SCRUM-189-07 | – |
| L7 of the same | "Loading…" of the history was not announced | It is an `<output>` | TC-SCRUM-189-14 | – |
| L13 of [the first use](../2026-12-29-scrum-182-first-use/README.md) | After "Save member" nothing said that the member was added, and the licence class started at "B" | "Demo Newcomer was added.", or "The changes to … were saved.", over the list. "Choose…", and a licence without its class is not saved | TC-SCRUM-182-42 | [06](06-members-before-after-360.png), [07](07-members-before-after-1280.png), [10](10-licence-class-before-after-360.png) |

In 04 the picture is of the whole page, so the bar of tabs is in the middle of it; on a phone it stays at the bottom.

The two new parts of PR #165 were reviewed too. At 320 px the lines of the box "Expiring soon" touched the line between two people: each has 6 px now. The field of "Certifications to renew" keeps its size. Who sees the box, its days and its order were not touched (SCRUM-81).

axe-core (WCAG 2.1 A and AA) at 360 and 1280 px finds nothing serious or critical in Members, with the box, and in Settings, with an error. TC-SCRUM-182-40 registers a member, finds one, opens their form and changes the settings with the keyboard only.

## Left

| # | Problem | Proposal |
|---|---|---|
| 1 | The title "Expiring soon (next 30 days)" is also over certifications that have expired | "Expired or expiring soon". A text of SCRUM-81, for who has that story |
| 2 | The box shows "TAS"; the whole name is only in a tooltip, which a phone does not have | The name under the person. Also SCRUM-81 |
| 3 | When the box does not load, Members says nothing about it. TC-SCRUM-81-01 asks for that | To decide in SCRUM-81: the admin cannot tell "nobody" from "did not load" |
| 4 | On a computer, while the week loads, the only sign is "Loading…" on the right | Accept. Hiding the days would make the page jump at every change of week |
| 5 | A new certification starts at the first one of the list, as the licence did | "Choose…" there too. It was not in L13 |
| 6 | "Weekly Schedule" with nothing published is still an empty grid on a computer. On a phone it says so | The sentence of the phone |

## Tests

| What | Result |
|---|---|
| `npx ng test --watch=false` | 603 of 603, in 34 files |
| `npx ng build` | Done. It warns that the first load is 767 kB and the budget 500 kB, as before |
| `npx playwright test`, on the Compose stack | 138 of 138, in one run of 5.0 minutes on this computer, at `2d72146d`; 134 of them are from before, one with one more field to correct in the form. The CI stops at 5 minutes, and is faster |
| The new tests on the version from before | They fail: 17 unit tests, run one by one, each for its own problem, and the 4 new browser tests with TC-SCRUM-189-07. TC-SCRUM-182-41 stops there one step before it measures, as "Save changes" did not go to the field to correct. That the fields were not level was measured apart, on that version: their tops were at 555 and 574 px at 320 and at 360 px, and level at 768 and 1280 px |
