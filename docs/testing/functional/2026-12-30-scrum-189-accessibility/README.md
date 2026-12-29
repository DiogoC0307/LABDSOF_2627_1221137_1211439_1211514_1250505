# Functional test: accessibility review, the part a machine can do (SCRUM-189)

- **Date:** 2026-12-29 for the part below. The part for a person is [ready to be done](#the-part-for-a-person), and **not done yet**.
- **Version:** "Before" is branch `fix/SCRUM-204-cover-reason` (PR #175, at `073fc2f`); "After" is branch `test/SCRUM-189-accessibility-review`, which starts from it. [The focus when the pressed button goes away](#the-focus-when-the-pressed-button-goes-away) came after, on branch `fix/SCRUM-189-keep-focus`, which starts from the second one, and [publishing](#publishing-a-week-scrum-216) last, on branch `fix/SCRUM-216-focus-after-publish`.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** the Docker Compose stack, with its simulated sign-in; most answers of the API were made up in the browser, to open every state.
- **Browser and device:** Chromium on Windows 11, headless, with windows of 360 x 740 and 1280 x 900 px, and of 320 x 256 px, which is a window of 1280 x 1024 px at 400% zoom. Not a real phone.
- **Rules:** WCAG 2.1, levels A and AA (RNF10), with axe-core 4.14.1.
- **Data:** synthetic only. The people do not exist.

**Result:** 91 states of the screens were opened at the two widths, before and after, by a script that was used once and is not in the branch. axe found 12 serious or critical before and none after. Ten problems were corrected, and three more after them (C11 to C13); of the eight smaller problems that were left, five were corrected later and [three are left](#what-is-left), none of which stops anyone.

This does not close SCRUM-189. A machine finds only part of the problems: the keyboard, a real phone, the contrast in the street and a screen reader are for a person (AC2).

## Every screen, role and state

Each state is opened by a test that runs in CI, with axe at 360 and 1280 px. In **bold**, the states that no test covered before. What every role has ("all") is tested as the member.

| Screen | Role | State | Test |
|---|---|---|---|
| Sign in | before signing in | The people to choose | TC-SCRUM-183-08 |
| | | Not loaded | TC-SCRUM-182-18 |
| My Shifts | member | The week, and on a phone the earlier days | TC-SCRUM-184-09 |
| | | **An answer not sent, on the card**; **a week with no shifts** | TC-SCRUM-189-03 |
| | | Not loaded; the week kept on the device | TC-SCRUM-182-18 |
| Weekly Schedule | member | **The week** | TC-SCRUM-189-03 |
| Choose a week | all | **The calendar** | TC-SCRUM-189-03 |
| A shift | member | To answer; "Tell them you can't come?" | TC-SCRUM-184-09 |
| | | **Answered**; **the answer not sent** | TC-SCRUM-189-03 |
| | | Ended | TC-SCRUM-184-10 |
| | professional | **"Register extension", with errors** | TC-SCRUM-189-03 |
| Ask to swap | member | **The colleagues**; **nobody**; **refused**; **asked** | TC-SCRUM-189-03 |
| | | Not loaded | TC-SCRUM-182-18 |
| A swap | member | To answer | TC-SCRUM-184-09 |
| | | **Accepted**; **declined, "Ask someone else"** | TC-SCRUM-189-03 |
| | | Not loaded | TC-SCRUM-182-18 |
| Notifications | member | A cover, a swap and a shift to answer; "I can't come"; answered | TC-SCRUM-184-09 |
| | | **None**; **not loaded**; **loading** | TC-SCRUM-189-03 |
| | | A cover that the rules refuse | TC-SCRUM-204-17 |
| | supervisor | To approve, and rejecting with no reason | TC-SCRUM-183-08 |
| | | A cover that the rules refuse | TC-SCRUM-204-18 |
| Your account | all | Open | TC-SCRUM-183-08 |
| Schedule | supervisor | Published, with a fire risk out of date; one change not published | TC-SCRUM-184-09 |
| | | **Being edited**; **an empty week**; **published now**; **not published, as the server failed** | TC-SCRUM-189-03 |
| | | Not loaded | TC-SCRUM-182-18 |
| | | Changes, and a draft not checked | TC-SCRUM-182-27 |
| A shift | supervisor | What can be done for a person | TC-SCRUM-184-09 |
| | | **Being edited, with a person open** | TC-SCRUM-189-03 |
| Add someone | supervisor | Who can come | TC-SCRUM-184-09 |
| | | **Checking**; **not checked** | TC-SCRUM-189-03 |
| | | The members not loaded | TC-SCRUM-182-18 |
| Edit times and places | supervisor | Open | TC-SCRUM-184-09 |
| | | Its files not loaded, here and in "Add shift" | TC-SCRUM-190-07 |
| Add shift | supervisor | **With an error** | TC-SCRUM-189-03 |
| Delete this shift?, Publish?, and the conflicts | supervisor | **Open** | TC-SCRUM-189-03 |
| When I can't | member | With and without the AI; the form with errors; the proposal, and changing it with an error; no dates found; reading; too long; no dates yet | TC-SCRUM-185-06 |
| | | **A date not removed** | TC-SCRUM-189-03 |
| | | Not loaded | TC-SCRUM-182-18 |
| | | **The AI gave no answer** | TC-SCRUM-182-19 |
| Extra hours | professional | The six states of a request; contesting with an error; "Register call-out" with errors | TC-SCRUM-183-08 |
| | | **Adding the end, with an error** | TC-SCRUM-189-03 |
| | | Not loaded | TC-SCRUM-182-18 |
| | volunteer | **"Only professionals register extra hours."** | TC-SCRUM-189-03 |
| Extra hours to decide | supervisor | To decide and decided; rejecting with no reason | TC-SCRUM-183-08 |
| | | **Not decided, as the server failed** | TC-SCRUM-189-03 |
| | | Not loaded | TC-SCRUM-182-18 |
| Members | supervisor, admin | The list; one open; nobody found; none yet | TC-SCRUM-183-08, TC-SCRUM-185-06 |
| | admin | **Not loaded** | TC-SCRUM-189-03, TC-SCRUM-182-38 |
| Register member, Edit member | admin | New, with errors; a member with everything | TC-SCRUM-185-06 |
| | | Not loaded | TC-SCRUM-182-18 |
| Settings | admin | As it opens, and with the approval on | TC-SCRUM-183-08 |
| | | **Hour limits with an error**; **saved**; **the history**; **not loaded** | TC-SCRUM-189-03 |
| | | The history not loaded | TC-SCRUM-182-18 |
| All | all | **"A new version of Escala is available."** | TC-SCRUM-189-03 |
| | | "This page did not open" | TC-SCRUM-190-03 |

The tests with "Not loaded" had axe at 360 px only, and now have it at 1280 px too.

## axe

axe-core 4.14.1, with the tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and `best-practice`, and the rule `label-content-name-mismatch` (2.5.3), which axe leaves off as experimental. The 91 states at the two widths are 182 pages.

| Impact | Before | After | Which |
|---|---|---|---|
| Critical | 0 | 0 | |
| Serious | 12 elements, on 4 pages | 0 | `label-content-name-mismatch`: the weeks of the calendar. `scrollable-region-focusable`: a shift on a computer, when an answer is not sent |
| Moderate | 78 elements, on 62 pages | 0 | Best practices, not WCAG. `page-has-heading-one`: the Schedule. `landmark-no-duplicate-banner` and `landmark-unique`: the list of notifications |
| Minor | 0 | 0 | |

The tests of the CI fail for what is serious or critical, and write the rest as annotations in the HTML report.

axe could not decide the contrast of 653 texts, on 102 of the pages: what a dialog, a list or a bar covers in part, and the number on the bell, which is too short for it. Worked out from the colour of each text and of what is behind it, all of them pass: the closest to its limit has 6.1 to 1, for the 4.5 of the rule. It also asks someone to look at the invisible points at the two ends of a dialog, with which Angular keeps the focus inside: Tab does not stop on them, but for the list of notifications on a computer, which is now C12.

## What axe does not see

Checked on the same states at the two widths, except where it says so.

| What | Rule | Before | After |
|---|---|---|---|
| Each page has its own title | 2.4.2 | **Failed:** every page was "Escala" | Passed: "Members – Escala", "When I can't – Escala", "Sign in – Escala" |
| What has the focus can be seen, and the bars do not hide it | 2.4.7 | **Failed:** at 360 px, 31 of 643 stops of Tab were under the tabs or "Publish", 22 of them whole; at 1280 px, some were under the top bar, going back with Shift+Tab | Passed: nothing is under the bars (TC-SCRUM-189-04). In "Add shift", at 360 px, one box was a third under the buttons of the dialog: now C13 |
| The order of the focus | 2.4.3 | Passed: it follows the page, stays inside what opens over it, and reaches every control | Passed. The people on a shift are one more stop (C7) |
| Closing a dialog gives the focus back | 2.4.3 | Passed: about 110 ways to close something (Escape, Cancel, Close, the answer), at the two widths | The same. When the button that was pressed went away, or was off for a moment, the focus was lost: now C11, and [publishing](#publishing-a-week-scrum-216) (L1, L2 and L10) |
| More space between letters, words, lines and paragraphs | 1.4.12 | Passed, but for L4 and L5 | The same |
| Zoom at 400% | 1.4.10 | No page scrolls sideways. **Failed:** the last buttons of the dialogs, of the calendar and of a shift were off the screen, with no way to see them | Passed: every control comes to the screen with the focus |
| Messages are announced and the focus stays | 4.1.3 | Every answer and every error was. **Failed:** "Asked. They'll see both shifts…" and most "Loading…" were not | They are in an `<output>`, which is a `status` for a screen reader, but for L7. Whether each one is really spoken is for a person to hear: lines 5 and 6 of [the script](#the-part-for-a-person) |
| The name of each button has the words that are seen | 2.5.3 | **Failed:** the weeks of the calendar | Passed |
| "Reduce motion" is respected | asked by the issue; 2.3.3 is level AAA | The arrow of the calendar and the one of a person turned, in 150 ms | Nothing of the app moves. The switch of Settings did (L6), until it was [corrected](../2026-12-29-scrum-182-members-settings/README.md) |
| Answering a shift, with the keyboard only | 2.1.1 | Passed | Passed (TC-SCRUM-189-05) |
| Saying when one can't, with the keyboard only | 2.1.1 | Passed | Passed (TC-SCRUM-189-06) |

## Corrected

Severity: **high** when someone cannot do what they came for; **medium** when it is harder than it should be; **low** when it is only untidy.

| # | Severity | Screen and problem | Rule | Now |
|---|---|---|---|---|
| C1 | High | At 400% zoom, the last buttons of a dialog were off the screen: "Tell them you can't come?", "Publish", "Delete shift", the conflicts, asking for a swap, registering extra hours | 1.4.10 | The dialog ends inside the screen and scrolls ([01](01-zoom-400-before-after.png)) |
| C2 | High | At 400% zoom, the weeks of the calendar and "Go to this week" were off the screen | 1.4.10 | The calendar opens over the bar and scrolls ([01](01-zoom-400-before-after.png)) |
| C3 | Medium | At 400% zoom, the last buttons of a shift with an error, and "You're all caught up", were off the screen | 1.4.10 | The whole shift scrolls, and the list too |
| C4 | Medium | With the keyboard, what had the focus was under the tabs, "Publish" or the top bar | 2.4.7 | The page stops before the bars ([02](02-focus-and-bars-before-after.png), where "before" is the same page with the correction turned off) |
| C5 | Medium | Every page had the same title in the tab, and in the list of pages of a screen reader | 2.4.2 | The name of the page, then "Escala" |
| C6 | Medium | Voice control could not choose a week by the numbers that are drawn | 2.5.3 | The name of a week ends with its seven days. It was L7 of the [review of SCRUM-182](../2026-12-29-scrum-182-screen-review/README.md) |
| C7 | Medium | With the keyboard, the people on a shift could not be scrolled when there is nothing to press among them | 2.1.1 | They take the focus, as "Who is on this shift", and the arrows scroll them |
| C8 | Medium | "Asked. They'll see both shifts…" and "Loading…" were plain text, which a screen reader does not announce | 4.1.3 | They are in a `status`, as the other answers of the app |
| C9 | Low | The Schedule had no main heading, and the list of notifications was a second banner | 1.3.1, best practice | A heading that only a screen reader finds, and no second banner |
| C10 | Low | Two arrows turned with "reduce motion" on | 2.3.3 | They do not |
| C11 | Medium | When the button that was pressed went away, the focus was on nothing. It was L1 | 2.4.3 | It goes to the next control of the same block, or to its title: [the table is below](#the-focus-when-the-pressed-button-goes-away). [Members and Settings](../2026-12-29-scrum-182-members-settings/README.md) and [publishing](#publishing-a-week-scrum-216) were corrected later |
| C12 | Low | On a computer, with no notifications or before they load, Tab stopped on a point that nobody sees. It was L3 | 2.4.3 | "Close notifications" is there too, as on a phone ([05](05-close-notifications-at-1280.png)) |
| C13 | Low | In "Add shift", at 360 px, the number of drivers with TAS took the focus with a third of its box under the buttons of the dialog. It was L9 | 2.4.7 | What takes the focus in a dialog of the Schedule stops 16 px before its edges, so the ring is whole |
| C14 | Low | With ten or more unread notifications the bell shows "9+", but its name said the real number, "Notifications, 10 unread". Found by SCRUM-224, as the browser tests never had more than nine | 2.5.3 | The name has what is seen: "Notifications, 9+ unread" (TC-SCRUM-189-15) |

[03](03-now-at-320-and-360.png) and [04](04-now-at-1280.png) are the screens that changed, as they are now.

## The focus when the pressed button goes away

The rule, everywhere: the focus goes to the next control of the same block; if there is none, to the title of the block; never to the top of the page. Measured with a real press on each button, at 360 px, with the keyboard, the mouse and a finger: of 39 cases with the keyboard, the focus was lost in 23 when the answer came, and in 34 while it was coming. Now it is lost in none.

| Where | Button | Where the focus goes |
|---|---|---|
| A card of My Shifts | "I'm coming" | The card, which opens the shift (as before) |
| | "I can't come" | The week (as before) |
| A shift, member | "I'm coming" | The next action: "Ask to swap" |
| | "I can't come" | The week, as the shift closes (as before) |
| A shift, supervisor | "Mark as coming" | "Mark as can't come" of the same person |
| | "Mark as can't come" | The title of the shift, as the person leaves it |
| Add someone | "Check again" | The title, "Who can come" |
| | "Show … more" | The first person that was not shown |
| A swap | "Ask", "Accept", "Decline", "Ask someone else" | The title, "Swap a shift" |
| Notifications | "Yes, I can", "Not this time", "I'm coming", "Accept", "Decline", "Approve", and "Reject" when it is sent | The notification that was answered |
| | "Reject" | With the keyboard, the box of the reason. With the mouse or a finger, the notification, as going to the box would open the keyboard of the phone |
| | "Cancel" of the reason | "Reject" |
| | "Try again" | The title, "Notifications" |
| When I can't | "Save", "Yes, save it" and "Remove" | The title "Dates I can't serve", over what was saved. With the mouse or a finger "Save" keeps it |
| | "Save", when it was not saved | It stays on "Save" |
| | "Send" | The dates that were read |
| | "Send" or "Try again", when the AI was turned off meanwhile | The first day of the form |
| My Shifts | "See the weekly schedule" | The week |
| | "Hide" and "Show" | It stays on the button |
| Schedule, supervisor | "Edit schedule" | "Stop editing", in its place |
| | "Stop editing", "Discard" | "Edit schedule", in its place; in a week with nothing published, where it is not there, the week |
| | "Publish", while the week is sent | It stays on the button, "Publishing…", which says that it is off and does nothing when it is pressed |
| | Closing "The schedule has conflicts" or "The week changed while you were editing", and when publishing fails | "Publish" |
| | "Publish", when the week is published | It stays on the button on a computer. On a phone the button goes away: "Edit schedule", or the week when it is not there |
| Members, the form | "Save member" | "… was added.", over the list. It stays on "Save member" when it was not saved |
| | "Remove" of a licence or of a certification | The button that adds one, or the next "Remove" |
| Settings | "Save changes" | It stays on the button. With something wrong, the first field to correct |
| Sign in | The person | The title of the page |
| Your account | "Sign out" | The title, "Who are you?" |

- **While the answer is coming**, the button is `aria-disabled` and no longer `disabled`: it keeps the focus, a screen reader says that it is off, and pressing it again sends nothing.
- **The answer is announced once.** It is in one `status`, and what takes the focus does not have its words (TC-SCRUM-189-08 to 13). Whether a screen reader stops one to say the other is for a person to hear: lines 3, 5, 6, 10 and 13 of [the script](#the-part-for-a-person).
- **With the mouse and a finger nothing new is drawn**: no ring, no colour, and the page does not scroll to where the focus went. A button that already had the ring of the keyboard, and is then pressed with a finger, passes the ring on: that is how the browser does it.

### Publishing a week (SCRUM-216)

"Publish" was off while the week was sent, and a button that is off loses the focus: whether it came back was a matter of chance. Now it is `aria-disabled` and keeps it. Measured with the keyboard, 24 times in a row in each case, with answers that take 0, 20, 60 and 150 ms:

| How it ends | Lost before, at 360 px | Lost before, at 1280 px | Lost now |
|---|---|---|---|
| "The schedule has conflicts" is closed | 19 of 24 | 19 of 24 | 0 of 48 |
| "The week changed while you were editing" is closed | 20 of 24 | 18 of 24 | 0 of 48 |
| Publishing fails | 21 of 24 | 19 of 24 | 0 of 48 |

- **It publishes once.** Two fast presses of Enter on "Publish" opened the dialog twice, and the week could be sent twice. Now there is one dialog and one request. With a double click or two taps it was already so.
- **It says "Publishing…" until the week is read again.** Before, it was on again for that moment, with the changes that had just been published.
- **With the mouse and a finger it looks the same**, before and after, at the two widths.

[08](08-focus-while-publishing-at-320-and-360.png) and [09](09-focus-while-publishing-at-1280.png) are where the focus is, with the keyboard.

## What is left

L3 and L9 are corrected (C12 and C13), and the others keep their numbers. L6, L7 and the part of L1 in Members and Settings were [corrected later](../2026-12-29-scrum-182-members-settings/README.md), once PR #165 was in; publishing (the rest of L1, L2 and L10) in [SCRUM-216](#publishing-a-week-scrum-216). L4, L5 and L8 are left, for the team to decide (AC3). **Small** is under half a day, **medium** about a day.

| # | Severity | Rule | Screen | Problem | Proposal | Size |
|---|---|---|---|---|---|---|
| L1 | Medium | 2.4.3 | Where the button that was pressed goes away, or is off for a moment: "Save member", and "Remove" of a licence or of a certification; "Save changes" in Settings; "Publish" | The focus is on nothing. The answer is announced, and in Chromium the next Tab nearly always goes on from the same place, but a screen reader may go back to the top | `keepFocus()` of `shared/focus.ts` and `disabledInteractive`, as in the other screens now. [Corrected](#publishing-a-week-scrum-216), and in [Members and Settings](../2026-12-29-scrum-182-members-settings/README.md) before | – |
| L2 | Medium | 2.4.3 | Schedule, supervisor | Closing "The week changed while you were editing" leaves the focus on no button. It comes with PR #168 | [Corrected](#publishing-a-week-scrum-216): it goes back to "Publish" | – |
| L4 | Low | 1.4.12 | Schedule on a computer, being edited, beside an open shift | With more space between letters, the times of a short free slot are cut. The name of its button has them | Accept, or only the "+" there | Small |
| L5 | Low | 1.4.12 | The top bar, on a computer | With more space between letters, a long name ends in "…". "Your account" has all of it | Accept | – |
| L6 | Low | 2.3.3 (AAA) | Settings | The switch of Angular Material moves for 75 ms with "reduce motion" on | [Corrected](../2026-12-29-scrum-182-members-settings/README.md): off in `corps-settings` | – |
| L7 | Low | 4.1.3 | Settings | "Loading…" of the hour limits is not announced | [Corrected](../2026-12-29-scrum-182-members-settings/README.md): an `<output>`, as in the other screens | – |
| L8 | Low | 2.4.7 | Every page and dialog | A title that takes the focus when its page opens has no ring around it. It cannot be pressed, so it is not a failure | Accept | – |
| L10 | Low | 2.4.3 | Schedule, supervisor: closing "The schedule has conflicts", and when publishing fails | Now and then (6 times in 24; the version from before does it too) the focus does not go back to "Publish", which is off while the week is being published | [Corrected](#publishing-a-week-scrum-216): `disabledInteractive` on "Publish", so that it never loses the focus | – |

## The part for a person

About 45 minutes, with the app of the development environment and the simulated sign-in, and synthetic data only. Start with 10 to 12, so that the member has a shift to answer. **Nothing below is filled in yet.**

| | |
|---|---|
| Date | Not done yet |
| Who | Not done yet |
| Phone, system and browser | Not done yet |
| Computer and browser | Not done yet |
| Screen reader | Not done yet |

- **Keyboard**, on a computer: put the mouse away. Tab, Shift+Tab, Enter, Space, the arrows and Escape do everything, and one always sees where one is.
- **Phone**, with one hand: everything is read and pressed with no zoom, and nothing wrong is pressed by mistake.
- **In the street**, in daylight, with the brightness on automatic: every word and every state is read.
- **Screen reader**, TalkBack or VoiceOver on the phone: each control says what it is, and each answer is heard with no need to look for it.

Write "OK", or what went wrong, with the words that were on the screen.

| # | Screen, and what to do there | Sign in as | Keyboard | Phone | In the street | Screen reader |
|---|---|---|---|---|---|---|
| 1 | Sign in: choose the person | – | Not done yet | Not done yet | Not done yet | Not done yet |
| 2 | My Shifts: find the next shift, and read its state | member | Not done yet | Not done yet | Not done yet | Not done yet |
| 3 | A shift: open it, "I'm coming", then "I can't come" and confirm | member | Not done yet | Not done yet | Not done yet | Not done yet |
| 4 | Weekly Schedule: next week, then choose a week in the calendar | member | Not done yet | Not done yet | Not done yet | Not done yet |
| 5 | Ask to swap: open it from a shift, ask one colleague, close | member | Not done yet | Not done yet | Not done yet | Not done yet |
| 6 | Notifications: open them, answer a cover, close | member | Not done yet | Not done yet | Not done yet | Not done yet |
| 7 | When I can't: write a message or pick the dates, save, remove | member | Not done yet | Not done yet | Not done yet | Not done yet |
| 8 | Extra hours: register a call-out with no reason, correct it, send | admin, who is a professional | Not done yet | Not done yet | Not done yet | Not done yet |
| 9 | Your account: open it, sign out | member | Not done yet | Not done yet | Not done yet | Not done yet |
| 10 | Schedule: open a shift, mark a person as coming | supervisor | Not done yet | Not done yet | Not done yet | Not done yet |
| 11 | Edit schedule: add a shift, add someone, change the times, delete | supervisor | Not done yet | Not done yet | Not done yet | Not done yet |
| 12 | Publish: publish the week, and read what it says | supervisor | Not done yet | Not done yet | Not done yet | Not done yet |
| 13 | Notifications: approve one, reject one with its reason (with the approval on in Settings) | supervisor | Not done yet | Not done yet | Not done yet | Not done yet |
| 14 | Extra hours to decide: approve one, reject one | supervisor | Not done yet | Not done yet | Not done yet | Not done yet |
| 15 | Members: search, open one, register one with an error | admin | Not done yet | Not done yet | Not done yet | Not done yet |
| 16 | Settings: change a limit to 169, correct it, save, open the history | admin | Not done yet | Not done yet | Not done yet | Not done yet |
| 17 | With no network: open the app again | member | – | Not done yet | – | Not done yet |

## Tests

On 2026-12-29:

| What | Result |
|---|---|
| `npx ng test --watch=false` | 575 passed, 2 of them new (TC-SCRUM-189-01 and 02) |
| `npx ng build` | Passed; the first download is 762 kB |
| `npx playwright test`, on Docker Compose | 124 passed, 11 of them new (TC-SCRUM-189-03 to 07), in 4 min 42 s with the computer busy, and in 4 min 52 s in the CI. The limit is 5 minutes, so two tests of "When I can't" no longer wait 10 s each: they move the clock of the browser on |

The new browser tests fail on the version from before where there was something to correct: the bars, the titles, the motion, "Asked." and the zoom.

For the focus when the pressed button goes away, on the same day and on branch `fix/SCRUM-189-keep-focus`:

| What | Result |
|---|---|
| `npx ng test --watch=false` | 575 passed; those of the notifications, the swap and "When I can't" now look for `aria-disabled` |
| `npx ng build` | Passed; the first download is 765 kB |
| `npx playwright test`, on Docker Compose | 130 passed, 6 of them new (TC-SCRUM-189-08 to 13), in 4.3 minutes. The limit is 5 |
| The six new tests on the version from before, served beside this one | The six fail |
| The six new tests, 6 times each, 3 at the same time | 36 passed |
| 39 presses at 360 px, with the keyboard, the mouse and a finger, by a script that is not in the branch | With the keyboard the focus is never lost. With the mouse and a finger there is no new ring or colour |
| "Add shift" at 360 px, from the box to the edge of the part that scrolls | 8 px, for a ring of 4 px; it was 0 |

[06](06-focus-after-the-answer-at-320-and-360.png) and [07](07-focus-after-the-answer-at-1280.png) are where the focus is after an answer, with the keyboard. In the swap it is on the title, which has no ring (L8).

For [publishing a week](#publishing-a-week-scrum-216), on the same day and on branch `fix/SCRUM-216-focus-after-publish`:

| What | Result |
|---|---|
| `npx ng test --watch=false` | 653 passed, 4 of them new (TC-SCRUM-216-01 and 03); 3 of the 4 fail on the version from before |
| `npx ng build` | Passed; the first download is 775 kB |
| `npx playwright test`, on Docker Compose | 148 passed, 4 of them new (TC-SCRUM-216-01 to 04), in 4.6 minutes with one file at a time. The limit is 5; SCRUM-224 gives the room back |
| The four new browser tests on the version from before, served beside this one, 5 times each | The 20 fail. In TC-SCRUM-216-02, which publishes 24 times in a row, the focus was lost 86 times in 120 |
| The four new browser tests, 10 times each, 3 at the same time | 40 passed |
