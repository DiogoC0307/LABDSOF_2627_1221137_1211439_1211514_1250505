# Escala redesign: what to build

**The Schedule page is the reference.** Its colours, white bars, light blue shift cards and labels stay. This work does two things: it makes the Schedule shorter on a phone, and it brings every other page (sign-in, "When I can't", notifications, Members, the member form, Settings) to the same look.

The twelve screens are in [`screens/`](screens/) (PNG, 2x). Where a picture and this file disagree, this file wins. The pictures are in English; the app is in Portuguese or English (SCRUM-199, [ADR 0025](../adr/0025-show-the-app-in-portuguese-or-english-with-our-own-dictionaries.md)).

Stories: SCRUM-183 (look, shell, sign-in), SCRUM-185 (When I can't, Members, member form), SCRUM-184 (Schedule, shift, notifications). Settings is built with SCRUM-177.

## Colours: the ones already in the Schedule

They are set once in `apps/web/src/styles.scss`: Angular Material's own (`--mat-sys-*`) and the app's (`--app-*`); `tailwind.css` points to them (ADR 0020). No component stylesheet or template has a colour of its own, and TC-SCRUM-183-01 checks it.

| Token | Value | Use |
|---|---|---|
| blue (primary) | `#0B5CAB` | What you can press, the day of today, the chosen tab |
| blue tint | `#EEF5FC`, border `#A9C6E8` | A shift, a proposal to confirm |
| blue container | `#D6E7FA`, text `#084A8C` | Person circles, the chosen shift, the chosen tab's icon |
| purple | `#5A3CB4`, tint `#F1ECFB` | You. Nothing else is purple |
| green | text `#1D5B2A`, tint `#E3F4E6`, stripe `#7CC68A` | Full, coming, published |
| amber | text `#6E4300`, tint `#FFF0D1`, stripe `#F2C94C`, dashes and dots `#C77700` | Someone is needed, not published, fire risk |
| red (error) | `#B3261E` | Remove, errors, the notifications count, the flame |
| page | `#F5F4F1` | Background of every page. It replaces `#F4F6F8` |
| surface | `#FFFFFF`, border `#D9D7D2`, divider `#ECEBE7` | Bars, lists, sheets |
| ink | `#1C1B19` | Text |
| grey | `#57554F` | Second line of text, and the past days, which had `#75726B` (under 4.5:1 on their background) |
| field border | `#85827B` | 1.5 px, 3:1 on white |

## Type, shape and size

- **Font: the device's own (`system-ui`), as today.** No text font to download. The pictures were drawn with Inter, so the letters look slightly different on a real phone.
- **Sizes:** 26 to 30 page titles (28 unless a page says otherwise: `h1` in `styles.scss`), 24 to 28 the time on a sheet, 18 section titles and shift times, 16 to 17 text, names and buttons, 15 second line, 14 labels, 13 at least. Use rem.
- **Shapes:** buttons (on the Schedule too), labels and the search box are fully round. `--app-button-shape` in `styles.scss` is the one place for the buttons: `12px` there brings back the earlier shape; fields and shift cards 12; white cards 16; sheets 20 on top.
- **Heights:** main buttons and fields 48, other controls 44 at least, list rows 56 at least, top bar 56 (64 from 768 px), tab bar 64 plus the safe area. A tab label that does not fit goes on two lines and the bar grows. On a very short screen (under 320 px high, as with a zoom of 400%) the bars are not fixed. **Page margin:** 16. **Gap:** 8 to 14.
- **Two answers on a card** (Approve and Reject, Reject and Cancel) are `.answer-pair`, in `styles.scss`: side by side and as wide as each other, 44 high, the first filled and the second outlined in blue. The same in a notification and in Extra hours (SCRUM-182). One answer alone is as wide as the card.
- **The second button** is one in the whole app: white, blue text, a blue line of 2 px, as high as the first one beside it (48; 44 in `.answer-pair`). Material's outlined button has it from `styles.scss`, and a native one with `.secondary`. Only what removes something is red.
- **What is chosen** (a role, a day, a filter) is light blue with a blue line, and a tick where there can be more than one: only the main action is filled.
- **While something loads, and when it does not** (SCRUM-182): "Loading…"; then what happened, why and what to do, with "Try again": `app-load-error` and `whyNot()`, in `shared/load-error.ts`. "There is no network. Check it, then try again." and "Escala is not answering. Try again in a moment." are two sentences. Nothing is said to be empty, or not allowed, before it is known.
- No gradients and no shadows, except under something that floats (a menu or a dialog on a computer).
- **Icons:** Material Symbols, served by Escala as one small file with only the icons in use. The icons in the pictures are only placeholders. `e2e/tests/shell.spec.ts` has the list and how to add one, and TC-SCRUM-183-09 fails when the app uses an icon that is not in the file.
- **From 768 to 1023 px** the bar is one line, with the person's circle and no name. The name is there from 1024 px.

## Shared components

| Component | What it does |
|---|---|
| `person-circle` | Initials in a circle: another member (blue), you (purple), an open place (dashed amber, "+"), past (grey) |
| `shift-card` | The present card: stripe, time, and "3 of 4 firefighters" or "You · Driver". New: the circles of the crew. Used by the week list, the hour grid and My Shifts |
| `sheet` | Bottom sheet on a phone, the present side panel from 1024 px. CDK focus trap, Escape, focus back to what opened it |
| `account-menu` | Opens from the circle: name, role, "Install Escala" when offered, "Sign out" |
| `labels.ts` | API codes to words: ranks, functions, roster, roles, presence, licence, certification. One place for all of them |

## Screens

| Picture | File today | What changes |
|---|---|---|
| 01 My shifts | `schedule/schedule.*`, `schedule/week-schedule.*` | Same bars and cards, less height: "Published" goes beside "Today", the card is not inside another card, and past days are behind "Show Monday 21 December". A shift still to answer has "I'm coming" and "I can't come" on the card |
| 02 A shift | `schedule/shift-panel.*` | One row per person instead of one box per role. For a member there are no disabled time fields. The actions stay at the bottom |
| 03 When I can't | `unavailability/*` | AI on: the message first, "Pick the dates myself" opens the form. AI off (production today): only the form. Dates in words. The text stays while the proposal is shown, and "Write again" deletes the proposal, not the text |
| 04 Notifications | `notifications/notification-bell.*` | Same colours and icons. "Need your answer" first, two answers side by side, then "Earlier". A full page on a phone, the present menu on a computer |
| 05 Sign in | `sign-in/*` | A list of people in place of the wall of blue buttons. Supervisor and admin first. It still says the sign-in is a simulation and the data is synthetic |
| 06 The week, supervisor | `schedule/week-schedule.*`, `week-selector.*` | The seven days under the week: a dot says "needs people" or "full", and a day takes you to it in the list. Status and "Publish" in a bar at the bottom: "2 changes not published" with "Discard" and "Publish", or "Published" with "Edit schedule". "Discard" asks first when it would lose more than one change |
| 07 Add someone | `schedule/shift-panel.*` | Opens from an open place. Who can come, then who can't and why. "Edit times and places" opens the present editor in the new look |
| 08 Members | `members/members-list.*` | Search, filter by function, one row per member. The row opens in place with rank, roster, role, licences, certifications and contact, and "Edit" for the admin |
| 09 Member form | `members/member-form.*` | Fields and selects with the same height; functions as buttons with a tick. All the present fields stay (licences and certifications too), even if the picture stops before them. "Professional or volunteer" stays a list, and "Save member" is at the end of the form, with the tab bar still on the screen |
| 10 Settings | `settings/corps-settings.ts` (PR #144) | Built with SCRUM-177, not here |
| 11 On a computer | `schedule/week-schedule.*` | The hour grid stays. New: the crew's circles, the text at the top of the card, and the side panel with one row per person |
| — Extra hours | `extra-hours/*` | No picture: built with SCRUM-84 in this look. One card per request, its state in words and colour, and its actions on the card; the forms are dialogs |
| 12 Colours, type, components | `styles.scss`, `tailwind.css` | The tokens above |

## Rules that come from the product

- Use only data the web client already gets. If something in a picture is not in the API, leave it out and say so. Known cases:
  - "Expiring" and "TAS ends on 10 January" are SCRUM-81 (Pedro Costa).
  - "Not this time" on a cover has no endpoint, so it only marks the notification as read and says "You can still say yes until someone else does." A request to cover that was read is under "Earlier" the next time the list opens, still with "Yes, I can".
  - The notification of a shift to confirm has no function, so the list does not write it. Its title stays "Confirm your shift tomorrow at 20:00" (SCRUM-70 AC1), not "Are you coming?".
  - The circles use the initials of `memberName`, which every slot already has for members too (SCRUM-67). When it is null, the place is open.
- "I can't come" frees the place at once and can't be undone, so ask to confirm first (SCRUM-184 AC7). "I'm coming" can still become "I can't come". A member answers until the shift ends, by the Lisbon clock: one of today that has ended is not under "Need your answer" and has no answers, one still on keeps them. The notifications do the same, and say "The shift has ended." The supervisor's "Mark as coming" and "Mark as can't come" go then too.
- "Ask to swap", and the answers to a cover, a swap or an approval, go when the shift starts, because the API refuses them from then on; for a swap, when the first of its two shifts starts. The notification says "The shift has started." or "One of these shifts has started."
- A cover the supervisor approved or rejected (SCRUM-74) is no longer a question: its request goes to "Earlier" with no answers, and says "You are covering this shift." or "Rejected:" and the reason.
- The supervisor can answer for a member (SCRUM-172). Then the buttons say "Mark as coming" and "Mark as can't come", never "I'm coming".
- "Nothing is saved until you confirm" stays true for the AI proposal, and "Read automatically" stays visible (SCRUM-75 AC1).
- The fire risk always shows its source with the link to www.ipma.pt, the time of the data, and the notice when it may be out of date (SCRUM-76).
- Until the data is here, the page says "Loading…"; when it does not come, that it could not be loaded. Never "No shifts yet" or an empty list before the answer of the API (SCRUM-182).
- The offline note, the conflicts dialog, "save failed" and the past-week states stay, in the same look.

## Before and after, measured the same way

360 x 740 px, the same synthetic data. "Before" is `main` at 9730965. The supervisor's page has the four-line notice of an out-of-date fire risk in every column.

| Measure | Before | After SCRUM-183 | Target | Story that reaches it |
|---|---|---|---|---|
| Where the first shift starts, member | 393 px | 381 px | under 240 px | SCRUM-184: 238 px |
| Where the first shift starts, supervisor | 537 px | 525 px | under 320 px | SCRUM-184: 284 px without the notice (421 px before it). With the notice 388 px, accepted by the Product Owner on 2026-12-24 so that the notice stays whole |
| Taps to say "I'm coming" from opening the app | 2 (shift, button) | 2 | 1 | SCRUM-184: 1 |
| Members with 12 people, admin | 3.4 screens | 3.4 screens | under 2 screens | SCRUM-185: 1.7 screens |
| Height of the selects in the member form | 19 px | 48 px | 48 px | SCRUM-183 |
| Controls under 44 px in the member form | 5 | 0 | 0 | SCRUM-183 |
| Top bar and tab bar | 69 and 92 px | 57 and 64 px (with the 1 px line of the top bar) | 56 and 64 px | SCRUM-183 |

Check at 320, 360, 390, 768, 1024 and 1440 px: no sideways scroll, nothing cut off, targets of 44 px or more, axe without serious or critical issues, and every action reached with the keyboard only.
