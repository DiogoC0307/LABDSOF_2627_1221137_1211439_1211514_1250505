# Functional test: a review of every screen, with the two parts of SCRUM-184 together (SCRUM-182)

- **Date:** 2026-12-29.
- **Version:** "Before" is branch `feat/SCRUM-184-notifications-phone` (PR #167, at `9c61d29`); "After" is branch `fix/SCRUM-182-screen-review`, which starts from it.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** the production build of the web app on a laptop, with a made-up sign-in and the API's answers made up in the browser. The automated tests also ran on the Compose stack (see [Tests](#tests)).
- **Browser and device:** Chromium on Windows 11, headless, with windows of 320, 360, 768, 1024 and 1280 px. Not a real phone.
- **Data:** synthetic only. The people do not exist.

Every screen was opened for each role that sees it, at the five widths, twice: with the font of Windows and with letters as wide as in Verdana and DejaVu Sans. That is 260 combinations of screen, role and width before the corrections, and the same 260 after them. The states (loading, empty, error, offline) were opened too, 48 of them at 360 px and 46 at 1280 px, before and after. Each one was measured (what is cut, what scrolls sideways, the size of what is touched, the filled buttons, the API's codes) and most of them were looked at in a picture.

**Result:** nothing scrolls sideways on any screen at the five widths. Ten problems were corrected, some of them in more than one place; the others are [listed by severity](#what-is-left).

## Every screen

`V` volunteer member, `P` professional member, `S` supervisor, `A` admin. "All five" is 320, 360, 768, 1024 and 1280 px. The numbers are those of the lists below, which say at which widths each problem shows: `C` corrected, `L` left.

| Screen | Seen as | Seen at | What was seen |
|---|---|---|---|
| Sign-in | before signing in | All five | No problem |
| Schedule, My Shifts | V, P, A | All five | C1, C5, L1, L4 |
| Schedule, the whole week | V | All five | C1, C2, C5, L4, L6 |
| Schedule, the supervisor's week | S, also with an out-of-date fire risk | All five | C1, C5, L4, L9, L10, L18 |
| Schedule, being edited | S | All five | C4, C8, L17 |
| Choose a week | V | All five | C8, L7 |
| A shift, to answer | V, P, S, A | All five | L13 |
| A shift, with a person open | S | All five | No other problem |
| A shift that ended, with "Register extension" | P | All five | No problem |
| "I can't come" | V | All five | No problem |
| Add someone | S | All five | L15, L16 |
| Edit times and places | S | All five | C7, L14 |
| New shift | S | All five | No problem |
| Delete a shift, and publish | S | All five | No problem |
| Notifications, and rejecting in the list | V, S | All five | C3 (they were right: Extra hours now looks like them) |
| Accept a swap, and ask for one | V | All five | C6, L5, L12 |
| Account | V, P, S, A | All five | No problem |
| When I can't: with and without AI, the proposal, by hand with errors | V, and the page as P, S, A | All five | C9, C10 |
| Extra hours: the list, "Add end" and "Contest" | P, and the page as V, A | All five | C3, C9, C10, L2, L8 |
| Extra hours to decide, and rejecting | S | All five | C3, C9, C10, L8 |
| Register call-out, register extension | P | All five | No problem |
| Members, and one open | S, A | All five | L4, L11, L19 |
| Member form, new with errors and edit | A | All five | L4 |
| Settings, and its history | A | All five | C9, L3, L4, L11, L20 |

The bar at the top and the tab bar are on every page: L21.

## Corrected

Severity: **high** when someone is told something wrong or cannot read what they need; **medium** when it is harder than it should be; **low** when it is only untidy.

| # | Severity | Width, px | Screen and problem | Rule | Now | Before and after |
|---|---|---|---|---|---|---|
| C1 | High | All | While the week loads, and when it does not load, the Schedule said "No shifts yet", on each day too. A screen reader heard "no shifts" on the seven days | States; Doherty | "Loading…", then "Not loaded" if it does not come. The days say nothing until the week is known | [01](01-schedule-loading-before-after-360.png) |
| C2 | High | 320, 360, 768 | The member's whole week on a phone: each shift was as narrow as what was left beside "Published" | Nothing cut; proximity | 165 to 288 px at 320 px, 205 to 328 px at 360, 613 to 736 px at 768 | [02](02-weekly-schedule-before-after-360.png) |
| C3 | Medium | All | "Approve" and "Reject" were different in Extra hours and in the notifications: 105 x 48 and 80 x 44 px with a black label, against 144 x 44 and 146 x 44 px in blue. "Reject" and "Cancel" too | Jakob; Fitts | The same style, in one place: 142 x 44 and 144 x 44 px in Extra hours. The 2 px are the margin of the card. The notifications did not change | [03](03-approve-reject-before-after-360.png) |
| C4 | Medium | 1024 | Beside an open shift at 1024 px, "+ Add shift 20:00 – 24:00" was cut at the bottom (75 px in 68; 82 in 54 with wide letters) | Nothing cut | What does not fit is not drawn: first the times, then the words, and the "+" stays. The name of the button has all of it | [04](04-free-slots-before-after-1024.png), [10](10-schedule-beside-a-shift-1280.png) |
| C5 | Medium | 320, 360 | With wide letters the dates of the week took two lines in a bar for one, cut at the top and at the bottom at 320, 360 and 390 px | Nothing cut | The bar grows with its text. At 360 px the dates are 17 px and not 18, so that they still fit on one line | [09](09-week-bar-wide-letters-before-after-360.png) |
| C6 | Medium | 320 | At 320 px with the text at 200%, a long name in the swap dialog went out of its box (252 px in 194) | Nothing cut | It breaks | [06](06-swap-long-name-before-after-320.png) |
| C7 | Medium | All | "Licence class" was in the middle of the card, over its list | Proximity | Beside its list, on one line: 79 to 48 px high | [07](07-licence-class-before-after-360.png) |
| C8 | Medium | All; the "+" at 1024 and 1280 | The weeks of the calendar were 36 px high, "Go to this week" 40, and the "+" of each day 36 x 36 on a computer | Fitts | 44 px. On a low screen the calendar scrolls | [05](05-choose-a-week-before-after-360.png), [04](04-free-slots-before-after-1024.png) |
| C9 | Low | All | The title of the page was 22 px in Extra hours and Settings and 28 in "When I can't" and Members | Jakob | 28 px, from `styles.scss` | [03](03-approve-reject-before-after-360.png) |
| C10 | Medium | All | "My extra hours", "To decide" and "When I can't" were empty while they loaded | Doherty; states | "Loading…" | [08](08-lists-loading-before-after-360.png) |

"Before" and "After" are the same data, font and window.

## What is left

Not corrected in the first round: it changes what the app does, is in a file of another open pull request, or was over the ten corrections of this review. The last column says what became of it in the [second round](#second-round-the-app-says-only-what-it-knows). **Small** is under half a day, **medium** about a day.

| # | Severity | Width, px | Screen | Problem and rule | Proposal | Size | Second round |
|---|---|---|---|---|---|---|---|
| L2 | High | All | Extra hours, professional | While their own record loads, and for good after an error, they read "Only professionals register extra hours." and the menu has no "Extra hours". States | A third state, "not known yet", in `my-service-type.ts`: "Loading…", then an error that can be tried again | Small | Corrected |
| L3 | High | All | Settings | "Who may approve" lists the API's codes (`FIREFIGHTER_3RD_CLASS`, `CADET`). No codes shown | The words of `shared/labels.ts`, as in Members. In `corps-settings`, which PR #165 is changing | Small | Corrected once PR #165 was in: [Members and Settings](../2026-12-29-scrum-182-members-settings/README.md) |
| L1 | Medium | All | Schedule | When the server fails, it says "You are offline". States | Two sentences: no network, and "Escala is not answering. Try again." | Small | [Corrected](#second-round-the-app-says-only-what-it-knows) |
| L4 | Medium | All | Members, member form, Settings | Nothing while they load. "Edit member" is an empty form after "Could not load the member." Doherty; states | "Loading…", and no form without its member. The list and the settings are in PR #165 | Small | Corrected in the member form, and once PR #165 was in, [in the list and the settings](../2026-12-29-scrum-182-members-settings/README.md) |
| L5 | Medium | All | Ask for a swap | "Could not ask for this swap." when it was the list of colleagues that did not load. States | Its own sentence, with "Try again" | Small | Corrected |
| L6 | Medium | 1024, 1280 | Schedule on a computer, member with no shifts in the week | An empty grid with no words. States | The note of the phone, "You have no shifts this week." A test of SCRUM-67 asks for no message, so it is for the team to decide | Small | The PO decided on 29 December that a computer says it too. [Corrected](../2026-12-29-scrum-182-members-settings/README.md) |
| L7 | Medium | All | Choose a week | The name of a week for a screen reader does not have the numbers that are drawn (axe, `label-content-name-mismatch`). WCAG 2.5.3 | With SCRUM-189 | Small | With SCRUM-189 |
| L8 | Low | 320, 360 | Extra hours | "(6 h 30 min)" can break after the 6. Proximity | A space that does not break | Small | Corrected |
| L9 | Low | 320 | Schedule on a phone, supervisor | The seven days are 40 x 59 px at 320 px. Fitts | Accept: seven of 44 px do not fit in 320 | – | Accepted |
| L10 | Low | All | Schedule | The "IPMA" link is 37 x 20 px, in a sentence. Fitts | Accept: a link in a text is an exception of WCAG 2.5.8 | – | Accepted |
| L11 | Low | All | All | The second button of a pair is blue with 2 px on the Schedule, with 1 px in the notifications and Extra hours, and black in the dialogs and in "Edit" of a member; filled buttons are 48 px beside 44 px ones. Jakob | One outlined button for the whole app | Medium | Corrected |
| L12 | Low | 320 | Swap dialog, 320 px | "Close" is alone on a second line. Proximity | "Close" as the X at the top | Small | Corrected |
| L13 | Low | 320 | A shift, 320 px | "Carla Antunes, Not answered": its arrow is on a line of its own. Proximity | The state under the name when it does not fit | Small | Corrected |
| L14 | Low | All | Edit times and places | Space with nothing under "Requires TAS"; several filled buttons, as the chosen roles are filled too. Von Restorff | A chosen role in light blue with its tick | Small | Corrected |
| L15 | Low | All | Add someone | "Eva Couto" can't come and nothing says why, when the rule has no words yet. States | Words for every rule | Small | Corrected |
| L16 | Low | All | Add someone | One filled "Assign" for each person who can come. Von Restorff | Accept: each is the main action of its row | – | Accepted |
| L17 | Low | 1024 | Schedule being edited, 1024 px, wide letters | The status and the buttons go to a second line, on the left. Proximity | Align them to the right | Small | Corrected |
| L18 | Low | 320, 360, 768 | Schedule on a phone, supervisor | With an error and no week kept, the days are titles with nothing under them. States | Hide them, with "Try again" | Small | Corrected |
| L19 | Low | All | Members | "All 10" is filled beside the filled "Register member". Von Restorff | The chosen filter in light blue | Small | The chosen filter is light blue, as it shares the style of L14. [Seen again](../2026-12-29-scrum-182-members-settings/README.md) with PR #165: nothing is left |
| L20 | Low | 320, 360 | Settings, 360 px | "Times the average" and "At least, covers a month" are not aligned. Proximity | Labels of the same height | Small | Corrected once PR #165 was in: [Members and Settings](../2026-12-29-scrum-182-members-settings/README.md) |
| L21 | Low | 320 (tab bar); 1024, 1280 (week) | The bars, widest letters | A name of the tab bar is 1 px wider than its place for the admin at 320 px, and the week is slightly wider than its button at 1024 px. Nothing is hidden | Accept | – | Accepted |

## Second round: the app says only what it knows

- **Date:** 2026-12-29. "Before" is branch `feat/SCRUM-190-lazy-pages` (PR #171, at `28b8844`); "After" is branch `fix/SCRUM-182-screen-review-2`, which starts from it. Same data, font and window.
- Every screen that asks the API for something was opened with the answer held back, empty, refused by the server (503) and with no network, at 360 px, before and after: 77 states each time.

What each screen says now. "Why" is one of two sentences: **"Escala is not answering. Try again in a moment."** when the server fails, and **"There is no network. Check it, then try again."** when there is none. Each error is announced by a screen reader (`role="alert"`) and has "Try again", which asks again, says "Loading…" meanwhile, and takes away nothing that was written.

| Screen | Loading | Empty | Server error, or no network |
|---|---|---|---|
| Sign-in | "Loading…" | No person to choose | "Could not load the people." + why |
| Schedule, no week kept | "Loading…"; the days say nothing | "No shifts yet", and to a member "You have no shifts this week." | "Could not load the week's schedule." + why, "Not loaded", and no days |
| Schedule, a week kept on the device | "Loading…" | As above | "Escala is not answering. Showing the last loaded roster, last updated at 10:00." or "You are offline. Showing the last loaded roster, …". A status, not an error. To the supervisor, "Published · draft not checked", and once they change something, "1 change · draft not checked" |
| Extra hours, before their own record is here | "Loading…" | To a volunteer: "Only professionals register extra hours." | "Could not check if you register extra hours." + why. The menu keeps "Extra hours" |
| My extra hours | "Loading…" | "Nothing registered yet." | "Could not load your extra hours." + why |
| Extra hours to decide | "Loading…" | "Nothing waiting for you." | "Could not load the extra hours to decide." + why |
| When I can't, the dates | "Loading…" | "No dates yet." | "Could not load your dates." + why |
| When I can't, the message | "Reading…" | "No dates found in your message", only when it was read | The AI did not answer: "Escala could not read your message this time. Your text is still here. Pick the dates below." |
| When I can't, whether the AI is on (no change) | Only the list of dates | The form to pick the dates | The form to pick the dates, without the message box |
| Member form | "Loading…", and no form | – | "Could not load the member." + why, and no form |
| Member form, certifications | The form, as it is written | – | "Could not load the certification types." + why, over the form |
| Settings, history of the hour limits | "Loading…" | "No changes yet." | "Could not load the history." + why |
| Add someone, the members | "Checking who can come…" | "Nobody else with this role is free." | "Could not load the members." + why, and nobody is free or refused |
| Add someone, the check | "Checking who can come…" | As above | "Couldn't check who can come." and "Check again". If only some could not be checked: "Couldn't check Rui Almeida." and "Check again" |
| Ask for a swap | "Loading…" | "Nobody with the right function has another shift you can swap." | "Could not load your colleagues' shifts." + why |
| A swap that is opened | "Loading…" | – | "Could not open this swap." + why |
| Notifications (no change) | "Loading notifications" | "You're all caught up" | "Couldn't load notifications." and "Try again" |
| Fire risk, and "My covers" (no change) | Nothing | Nothing | Nothing: ADR 0013 and SCRUM-82 decided it |
| Members, and the other settings (no change) | Nothing | "No members yet." | "Could not load the members." and "Could not load the settings.", with no "Try again": PR #165. [Corrected since](../2026-12-29-scrum-182-members-settings/README.md) |

| # | Now | Before and after |
|---|---|---|
| L1, L18 | Two sentences and "Try again". With no week, no empty days and no "Edit schedule" | [11](11-schedule-not-loaded-before-after-360.png) |
| L2 | "Loading…", an error, or the page: "Only professionals register extra hours." only to who is known not to be one | [12](12-extra-hours-not-known-before-after-360.png) |
| AI with no answer | It does not say that there are no dates when nobody read the text | [13](13-ai-no-answer-before-after-360.png) |
| L4 | No empty "Edit member" | [14](14-member-form-not-loaded-before-after-360.png) |
| L5 | The colleagues that did not load have their own sentence. "Accept" and "Decline" too, which said "Could not ask for this swap." | [15](15-swap-and-members-not-loaded-before-after-360.png) |
| L15 | A sentence for each of the ten rules, and "Can't be assigned (RNxx)." for one that this version does not know | [16](16-why-they-cannot-before-after-360.png) |
| L8, L12, L13, L14, L17 | "6 h 30 min" on one line; "Close" is the X at the top; the answer under the name; the chosen role in light blue, and no space under "Requires TAS"; the week's buttons on the right | [17](17-tidy-before-after-320.png), [18](18-roles-before-after-360.png) |
| L11 | One second button: blue, a line of 2 px, 48 px high beside a first one of 48 (44 and 44 in a card with two answers) | [18](18-roles-before-after-360.png) |

Found on the way, and corrected as they were the same problem: "Nobody else with this role is free." while the members had not loaded or could not be checked; the error of one week staying on the screen in the next one; and "Published", to a supervisor whose draft on the server was not known, because the week shown was the one kept on the device. It says "Published · draft not checked", and "Try again" asks for the draft too, with the request that the app already had:

- **They changed nothing on the device:** the draft comes with the week, and the status is the right one. It comes also when they go to another page or another week and back.
- **They changed something with no network, or while the draft was coming:** what they changed stays, nothing on the server is saved over or deleted, and the status says "1 change · draft not checked". "Not published" is left out, so that on a phone it fits beside "Discard" and "Publish". With "Discard", the draft on the server comes.
- **Not changed:** publishing the week then deletes the draft on the server, as it always did.

[19](19-supervisor-draft-before-after-360.png) has both, before and now.

## What could not be seen

- **Response times** (Doherty): the answers were made up, so only the "Loading…" could be checked, and not the 400 ms.
- **A real phone**, its keyboard over the page, and other browsers. A screen reader used by a person is part of SCRUM-189.
- **Offline with the service worker**, on every page: only the Schedule and the icons have a test of it (TC-SCRUM-184-08, TC-SCRUM-183-03). Here the network was cut in the browser. The second round added "When I can't" (TC-SCRUM-182-20).
- **The text at 200%** was only seen where a test has it: the tab bar, My Shifts, the notifications and the swap dialog.
- **"Loading…" and the error after "I'm coming" on a card, at 1280 px:** on a computer the answer is in the shift and not on the card.
- **dev, qa and prod.**

## Tests

The second round, on the final code of `fix/SCRUM-182-screen-review-2`:

| Suite | Result |
|---|---|
| `npx ng test --watch=false` | 558 passed, in 33 files (578 with PR #168 joined, which changes the same page) |
| `npx ng build` | Pass: the first download is 759 kB, for a limit of 900 |
| `npx playwright test`, on the Compose stack | 109 passed in 3.4 minutes, 21 of them new. The limit of the CI is 5 minutes. With PR #168 joined, its API too, the 45 of the Schedule, of the states of each screen and of the principal journey passed |
| The new tests on the version from before | They fail, as they should: 72 without a browser for the first group, with those of the lists changed for it, and the 6 of the second group. Those of the supervisor's draft fail on `9b50d0f9` |

The first round:

| Suite | Result |
|---|---|
| `npx ng test --watch=false` | 513 passed, in 31 files |
| `npx ng build` | Pass |
| `npx playwright test`, on the Compose stack | 76 passed in 3.6 minutes; the 7 new ones take about 15 seconds. The limit of the CI is 5 minutes |
| The new tests on the version from before | They fail, as they should |

The automated part is in [`screen-review.spec.ts`](../../../../e2e/tests/screen-review.spec.ts), in TC-SCRUM-182-07 of [`shell.spec.ts`](../../../../e2e/tests/shell.spec.ts) (every page, for each role, at the five widths: nothing cut, no sideways scroll, one size of title), and in TC-SCRUM-182-03 of the unit tests ("Loading…").

axe-core (WCAG 2.1 A and AA) at 360 and 1280 px, on every screen and role: only L7.

## Before and after, for the presentation

All the pictures are in the repository, with synthetic people.

| What to show | Picture |
|---|---|
| Sign-in on a phone | [SCRUM-183, 05](../2026-12-24-scrum-183-app-shell/05-sign-in-360.png) |
| The bars and the colours of every page | [SCRUM-183, 01](../2026-12-24-scrum-183-app-shell/01-schedule-360.png), [08](../2026-12-24-scrum-183-app-shell/08-other-pages-360.png) |
| My Shifts: the shift to answer on the first screen, one tap | [SCRUM-184, 01](../2026-12-24-scrum-184-schedule-phone/01-my-shifts-before-after-360.png) |
| A shift, with its crew | [SCRUM-184, 02](../2026-12-24-scrum-184-schedule-phone/02-shift-member-before-after-360.png) |
| The supervisor's week on a phone | [SCRUM-184, 04](../2026-12-24-scrum-184-schedule-phone/04-week-supervisor-before-after-360.png) |
| Adding a driver | [SCRUM-184, 05](../2026-12-24-scrum-184-schedule-phone/05-add-a-driver-360.png) |
| The hour grid on a computer | [SCRUM-184, 08](../2026-12-24-scrum-184-schedule-phone/08-shift-supervisor-before-after-1280.png) |
| The notifications, member and supervisor | [SCRUM-184, 01](../2026-12-24-scrum-184-notifications-phone/01-list-member-before-after-360.png), [05](../2026-12-24-scrum-184-notifications-phone/05-list-supervisor-before-after-360.png) |
| A swap | [SCRUM-184, 06](../2026-12-24-scrum-184-notifications-phone/06-swap-request-before-after-360.png), [09](../2026-12-24-scrum-184-notifications-phone/09-swap-before-after-1280.png) |
| "When I can't", and the proposal of the AI | [SCRUM-185, 01](../2026-12-24-scrum-185-phone-pages/01-when-i-cant-360.png), [02](../2026-12-24-scrum-185-phone-pages/02-proposal-360.png) |
| Members and the member form | [SCRUM-185, 03](../2026-12-24-scrum-185-phone-pages/03-members-360.png), [04](../2026-12-24-scrum-185-phone-pages/04-member-form-360.png) |
| The whole week of a member, the last correction | [02](02-weekly-schedule-before-after-360.png) |
| Extra hours, with the answers of the notifications | [03](03-approve-reject-before-after-360.png) |
