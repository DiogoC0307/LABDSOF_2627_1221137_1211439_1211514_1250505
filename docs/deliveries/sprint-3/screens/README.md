# Final screens of the redesigned app (SCRUM-182)

Pictures for the slides, the pitch and the README. All at 2x: the member's are of a 360 px wide window, the supervisor's and the admin's of a 1280 px wide one.

- **Date:** 2026-12-29. 03, 04, 05, 06, 08 and 12 were taken again on 2027-01-01.
- **Version:** branch `fix/SCRUM-189-keep-focus` (PR #180, at `e0efc221`), which has the whole redesign. 09, 10, 11 and the pair of the week are of branch `fix/SCRUM-182-members-settings`, at `2d72146d`, which has PR #184 and PR #165 too. 03, 04, 05, 06, 08 and 12 are of `main` at `569da354`. On 2027-01-01 the other six were taken with that version too, and are the same.
- **Data:** synthetic only. The people do not exist, and the week is the same in every picture: 4 to 10 January 2027, seen on Tuesday at 10:00.
- **How:** the web app of that version in Chromium on Windows 11, headless, not a real phone. The answers of the API were made up in the browser, in the shapes of [the contract](../../../../contracts/openapi.yaml). The scripts are in [capture/](capture/). The six of 2027-01-01 were taken with a changed copy of `shoot.cjs`, which is not in the repository yet: it has the fields that the API sends now, and the sentence of 06 in Portuguese.

## The pictures

| Picture | What it shows | Issue |
|---|---|---|
| [01-my-shifts.png](01-my-shifts.png) | The member's week: the shift that needs an answer first, then today and the rest | SCRUM-67, redesigned in SCRUM-184 |
| [02-shift-to-answer.png](02-shift-to-answer.png) | A shift: who is on it, who is missing, and "I'm coming", "Ask to swap" and "I can't come" | SCRUM-70, redesigned in SCRUM-184 |
| [03-notifications.png](03-notifications.png) | The notifications: what needs an answer comes first, with its buttons | SCRUM-184 |
| [04-cover-accepted.png](04-cover-accepted.png) | A cover: the member said "Yes, I can" and is now on the shift | SCRUM-73, redesigned in SCRUM-184 |
| [05-swap.png](05-swap.png) | A swap: the shift the member gives and the one they take, before accepting | SCRUM-68 and SCRUM-69, redesigned in SCRUM-184 |
| [06-when-i-cant-ai.png](06-when-i-cant-ai.png) | "When I can't" with the AI: the dates read from a sentence in Portuguese, which are saved only after "Yes, save it" | SCRUM-75 and SCRUM-89, redesigned in SCRUM-185 |
| [07-when-i-cant-form.png](07-when-i-cant-form.png) | "When I can't" with the form, when the AI is off | SCRUM-64, redesigned in SCRUM-185 |
| [08-extra-hours.png](08-extra-hours.png) | The member's extra hours: waiting, approved, and rejected with the reason | SCRUM-84 |
| [09-week.png](09-week.png) | The supervisor's week, with the two shifts that still need someone in yellow | SCRUM-65, redesigned in SCRUM-184 |
| [10-add-someone.png](10-add-someone.png) | Adding a driver: who can come, and the reason of each one who can't | SCRUM-171, with the reasons of SCRUM-160, SCRUM-169 and SCRUM-179, redesigned in SCRUM-184 |
| [11-publish.png](11-publish.png) | Publishing the week: the app asks first, and says how many changes the members will see | SCRUM-66, redesigned in SCRUM-184 |
| [12-settings.png](12-settings.png) | The admin's settings: approval of swaps and covers, cover warnings, certifications to renew, the hour limits, the minimum rest, and the last changes | SCRUM-74, SCRUM-83, SCRUM-81, SCRUM-86, SCRUM-177 and SCRUM-203 |

## Before and after

| Picture | Before | After |
|---|---|---|
| [before-after-1-my-shifts.png](before-after-1-my-shifts.png) | v0.4.0, 29 November 2026 | 01: `e0efc221`, 29 December 2026 |
| [before-after-2-shift.png](before-after-2-shift.png) | v0.4.0, 29 November 2026 | 02: `e0efc221`, 29 December 2026 |
| [before-after-3-when-i-cant.png](before-after-3-when-i-cant.png) | v0.4.0, 29 November 2026 | 07: `e0efc221`, 29 December 2026 |
| [before-after-4-week.png](before-after-4-week.png) | v0.4.0, 29 November 2026 | 09: `2d72146d`, 29 December 2026 |

"Before" is the real web app, built from the tag `v0.4.0`, in a window of the same size and with the same week. It got only what the API of v0.4.0 sent, so:

- A member read "Unknown member" on a shift. The API sent only the ID of each person, and the app loaded the names for supervisors only. The names came on 2 December 2026, with SCRUM-67, so the slides of Sprint 2 already show the member's own.
- The bell counts one notification and not two: that version did not ask for the presence with a notification.
- The lines of text cut in "Today's piquete" and in the week are that version's own.

## On a slide

- The member's pictures and the pairs 1 to 3 are readable at a third of the slide's width.
- The supervisor's and the admin's are readable at a third of the width for the titles, the times and the buttons. For the reasons in 10 and the text in 12, use half the slide or more.
- `before-after-4-week.png` needs the full width of the slide.

## How to take them

From the root of the repository, with the version to show checked out, after `npm ci` and `npx playwright install chromium` in `e2e/`, and `pip install pillow`:

1. `docker compose -f docs/deliveries/sprint-3/screens/capture/compose.yaml up -d --build --wait` serves that version and v0.4.0, without the API. When you finish, the same command with `down --rmi local` takes them away.
2. `node docs/deliveries/sprint-3/screens/capture/shoot.cjs` takes the pictures. It has to end with "no problems"; if not, it says what changed in the app or in the API.
3. `python docs/deliveries/sprint-3/screens/capture/pairs.py "v1.2.3, 2 January 2027"` puts them in this folder and joins the pairs, with that text over "After". Then update the version, the date and the pairs table above.

## Pictures to take again

| When this goes into `main` | Take again |
|---|---|
| PR #165 (SCRUM-81) | 12: Settings has one more card, "Certifications to renew". Done on 29 December 2026 |
| PR #184 (SCRUM-182) | 09, 10, 11 and the pair of the week: the bar with the dates is wider. Done on 29 December 2026. In 08 one letter changes, "My Shifts": done on 1 January 2027 |
| PR #201 (SCRUM-228) | 03, 04 and 05: "Clear all" and the "×" of each notification. Done on 1 January 2027 |
| PR #199 (SCRUM-203) | 12: Settings has a new layout, with the minimum rest and the changes. Done on 1 January 2027 |
| PR #213 (SCRUM-199) | 06: the page asks for the sentence in Portuguese. Done on 1 January 2027 |

PRs #168 and #172 change what happens when a publication finds conflicts, which is in none of these pictures.
