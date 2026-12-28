# Functional test: the Schedule and the shift on a phone (SCRUM-184, first part)

- **Date:** 2026-12-24.
- **Version:** "Before" is branch `feat/SCRUM-185-phone-pages`; "After" is branch `feat/SCRUM-184-schedule-phone`, which starts from it, with `main` at `b7fea57`, which adds "My covers, last 12 months" (SCRUM-82). The notifications and the swap dialog are the second part of the story and are not here.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** Docker Compose on a laptop. Both versions of the web app used the same API.
- **Browser and device:** Chromium 159 on Windows 11, headless, with windows of 320 to 1440 px. Not a real phone.
- **Data:** synthetic only. The week of 21 to 27 December 2026, its people and its answers are made up in the test (`e2e/tests/made-up-week.ts`) and answered in the browser. The principal journey (SCRUM-100) ran against the real API of the stack.

## Measured the same way, at 360 x 740 px

| Measure | Before | After | Target |
|---|---|---|---|
| Where the first shift starts, member | 381 px | 238 px | under 240 px |
| Where the first shift starts, supervisor | 421 px | 284 px | under 320 px |
| The same, with the notice of an out-of-date fire risk | 525 px | 388 px | under 320 px: not reached, accepted |
| Taps to say "I'm coming" from opening the app | 2 | 1 | 1 |
| Taps to say "I can't come" | 2, with no question | 2, the second confirms | |

The notice of an out-of-date fire risk is shown whole, by decision of the Product Owner, who accepted the 388 px of those days on 2026-12-24. At 320 px it starts at 238 px (member) and 304 px (supervisor).

## Steps and results

| # | TC | Step | Expected | Result |
|---|---|---|---|---|
| 1 | TC-SCRUM-184-01 | A member with a shift today and one not answered opens Escala at 360 x 740 | The one not answered is first, with its day, times, crew and both buttons above the tab bar, without scrolling; one tap says "I'm coming" | Pass ([01](01-my-shifts-before-after-360.png)) |
| 2 | TC-SCRUM-184-02 | A shift with an open place, as member and supervisor, on the card and open | Each place is drawn; the open one has a dashed border and its words: "Needs 1 driver", "Nobody yet", "Needed" | Pass ([02](02-shift-member-before-after-360.png), [04](04-week-supervisor-before-after-360.png)) |
| 3 | TC-SCRUM-184-03 | The supervisor taps Sunday and then Monday under the week, assigns a driver, scrolls to the end | Each day says full, needs people or no shifts, and goes to its shifts, also to a day that has passed; "Publish" stays above the tab bar | Pass ([05](05-add-a-driver-360.png), [06](06-edit-times-and-places-360.png), [07](07-one-change-360.png)) |
| 4 | TC-SCRUM-184-05 | At 320 px, a member with no shift and a shift with seven open places; at 360 px, text at 200% | Nothing cut, no sideways scroll, and the empty week says what to do next | Pass ([10](10-shift-member-320.png)). The label of the seven open places went out of the shift, and at 200% the seven days touched each other: both corrected here |
| 5 | TC-SCRUM-184-06 | The same week at 360, 768, 1024 and 1440 px | The list and the hour grid have the same shifts, crew and labels; a shift opens over the page or beside the week | Pass ([08](08-shift-supervisor-before-after-1280.png), [09](09-my-shifts-1280.png)) |
| 6 | TC-SCRUM-184-06 | "My covers" (SCRUM-82) at 360, 768, 1024 and 1440 px | Below the member's shifts and as wide, in the same colours, and not in the weekly schedule | Pass ([09](09-my-shifts-1280.png)). It was 24rem wide in the middle of a computer |
| 7 | TC-SCRUM-184-07 | "I can't come", then "Keep my shift", Escape, and "I can't come" again | The question names the shift and says that the place opens now; nothing is sent until it is confirmed | Pass ([03](03-i-cant-come-360.png)) |
| 8 | TC-SCRUM-184-08 | With the service worker on, open a week, lose the network, open the app again | "You are offline" and the time the week was loaded; no week on the phone after "Sign out" | Pass. **It failed before:** the service worker answered as if it were the API, and the page wrote the present time |
| 9 | TC-SCRUM-184-09 | A shift with the keyboard only; axe in every state below | The focus stays in the shift, and Escape goes back to its card; nothing serious or critical | Pass |
| 10 | TC-SCRUM-100-01 to 06 | The principal journey, against the API of the stack | As before, with the question before "I can't come" | Pass (automated) |

## Again on 2026-12-28, with `main` at `a17f498`

`main` brought the extra hours (SCRUM-84), whose "Register extension" was a button in the row of the person in the old shift panel. In the new one it is in the bar at the bottom, with the other things a person can do about their own shift. All the steps above ran again in the browser and passed.

| # | TC | Step | Expected | Result |
|---|---|---|---|---|
| 11 | TC-SCRUM-184-01, 05 | My Shifts and a shift not answered, at 320, 360 and 1280 px | As in steps 1 and 4, with "Extra hours" in the menu | Pass ([11](11-with-main-320-360.png), [12](12-with-main-1280.png)) |
| 12 | TC-SCRUM-184-10 | A professional opens their own shift of Monday, which has ended, at 320, 360 and 1280 px, and presses "Register extension" | The button is on the screen without scrolling, 48 px high; the form opens for that shift, and "Cancel" goes back to the button. Nothing cut, no sideways scroll, nothing serious in axe | Pass ([13](13-register-extension-320-360.png), [14](14-register-extension-1280.png)) |
| 13 | TC-SCRUM-184-10 | The same shift as a volunteer, and a professional's shift still to come | No "Register extension"; for the volunteer, no empty bar at the bottom | Pass |

In picture 14, "You said you're coming" is cut at the end of a card of the week. Steps 14 to 16 are after the correction.

## The top bar and the cards on a tablet and a computer (2026-12-28)

With "Extra hours" (SCRUM-84) the top bar did not fit from 768 px, and more so with the wider font of Linux: with a font as wide, the page went 93 px past the screen at 768 px and 112 px at 1024 px for a supervisor. In the hour grid, the words at the end of a narrow card were cut.

| # | TC | Step | Expected | Result |
|---|---|---|---|---|
| 14 | TC-SCRUM-184-11 | The top bar from 768 to 1440 px, as a member (2 entries), a supervisor (4) and an admin who is a professional (5), with the letters as wide as in Verdana | No sideways scroll, a bar of 64 px, the account whole on the screen, and nothing over anything else. Up to 1279 px the icon is over the name of the entry | Pass ([15](15-top-bar-768-1024-1280.png)) |
| 15 | TC-SCRUM-184-12 | My Shifts at 1024 x 768 and 1280 x 800, with and without a shift open beside the week | No text of a card is cut. A narrow card says "You", "Needs 1" and "Coming"; beside an open shift at 1024 px, where a day is 53 px wide, the check alone says "Coming". The circles that do not fit are not drawn. The name a screen reader reads is the same as on a wide card | Pass ([16](16-my-shifts-768-1024-1280.png)) |
| 16 | TC-SCRUM-184-12 | The same as a supervisor, also with seven open places and with a night shift, drawn in two parts of 4 and 8 hours | As in step 15; the part of 4 hours has its times and "Full" or "Needs 1", without circles | Pass ([17](17-week-1024-1280.png)) |
| 17 | TC-SCRUM-184-05 | The supervisor's week at 360 px with the text at 200%, with letters as wide as on Linux: published, editing, and with one change | The status and the buttons of the bar at the bottom can all be read, the buttons under the status when they do not fit beside it. Before, "Published" was under "Edit schedule" | Pass ([18](18-bottom-bar-200-percent-360.png)) |

These steps ran on the production build with a made-up sign-in and week, and not on the Compose stack; the CI runs them on the stack.

A phone that already had the old copy of the week still has it the first time the app is opened after the update. It is gone the next time.

## axe, for each state (TC-SCRUM-184-09)

axe-core 4.14.1, rules WCAG 2.1 A and AA. The automated test runs at 360 and 1280 px and fails on anything serious or critical. At 360 px every control is also 44 px or more, but for the link to IPMA, which is inside a sentence.

| Who | State | 360 px | 1280 px |
|---|---|---|---|
| Supervisor | The week, with the notice of the fire risk | 0 | 0 |
| Supervisor | A shift, with what can be done for a person | 0 | 0 |
| Supervisor | The people for a place | 0 | 0 |
| Supervisor | Times and places | 0 | 0 |
| Supervisor | One change not published | 0 | 0 |
| Member | My Shifts | 0 | 0 |
| Member | With the earlier day | 0 | (always shown) |
| Member | A shift | 0 | 0 |
| Member | "Tell them you can't come?" | 0 | 0 |

The automated part is in [`schedule-phone.spec.ts`](../../../../e2e/tests/schedule-phone.spec.ts) and [`schedule-offline.spec.ts`](../../../../e2e/tests/schedule-offline.spec.ts).

## Not covered here

- TC-SCRUM-184-04 (notifications): second part of the story.
- A real phone, a screen reader used by a person, and other browsers: they are part of SCRUM-189.
- dev, qa and prod.
