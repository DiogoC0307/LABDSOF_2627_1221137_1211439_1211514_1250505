# Functional test: "When I can't", Members and the member form on a phone (SCRUM-185)

- **Date:** 2026-12-24.
- **Version:** "Before" is branch `feat/SCRUM-183-app-shell`; "After" is branch `feat/SCRUM-185-phone-pages`, which starts from it. Everything was run again after joining `main` with SCRUM-74 (`71271c8`), which adds Settings to the admin's bar: the "After" pictures are of that version.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** Docker Compose on a laptop. Both versions of the web app used the same API and the same data.
- **Browser and device:** Chromium 159 on Windows 11, headless, with windows of 320 to 1440 px. Not a real phone.
- **Data:** synthetic only: the 12 invented members of the SCRUM-183 record. AI is off on this stack, so the pages with AI on got their answers from the test, in the browser: no text was sent to a model.

## Measured the same way, at 360 x 740 px

| Measure | Before | After |
|---|---|---|
| Members, 12 people, admin | 3.35 screens, 2 whole members on the first | 1.68 screens, 5 whole members on the first |
| Controls under 44 px in Members | 13 | 0 |
| API codes in Members and in the member form | 14 and 16 | 0 and 0 |
| Where the text box is, with AI on | 536 px, after the form | 230 px, first on the page |
| Height of the proposal | 771 px | 269 px (with "Change dates" closed) |
| From the Name field to its error | 1181 px | 4 px |
| Sideways scroll with a name of 120 letters, at 320 px | 644 to 1534 px | 0 |
| axe on the member form with errors | 5 serious (`listitem`) | 0 |
| Member form with errors, a licence and a certification | 2.24 screens | 2.47 screens |

The member form with errors is a little longer than before, because each error now has its own line under its field.

## Steps and results

| # | TC | Step | Expected | Result |
|---|---|---|---|---|
| 1 | TC-SCRUM-185-01 | "When I can't" with AI off, then on | Off: only the form. On: the message first, and "Pick the dates myself" opens the form | Pass ([01](01-when-i-cant-360.png)) |
| 2 | TC-SCRUM-185-02 | Send "não posso sábado de manhã", write it again, change the dates, save | The proposal in words, "Read automatically", and the text still there; nothing saved before "Yes, save it" | Pass ([02](02-proposal-360.png)) |
| 3 | TC-SCRUM-185-02 | Confirm, leave the page, sign out | The text is gone each time, and never in the browser's storage | Pass (automated, one test for each) |
| 4 | TC-SCRUM-185-03 | Members: search "simoes", filter "Drivers", open a member | Found without the accent; everything in words; "Edit" for the admin only | Pass ([03](03-members-360.png)) |
| 5 | TC-SCRUM-185-04 | "Save member" on an empty form with a licence and a certification | Fields of one height, 48 px; every control 44 px or more; each error under its field, and the keyboard on the first | Pass ([04](04-member-form-360.png)) |
| 6 | TC-SCRUM-185-05 | At 320 px, a name of 120 letters and a member with every function, licence and certification | Nothing cut, no sideways scroll, in the list and in the form | Pass ([05](05-longest-member-320.png)) |
| 7 | TC-SCRUM-185-02 to 04 | "When I can't" and Members from start to end with the keyboard only; on the form, the first error and the functions | Every action of these steps is reached, and the focus goes to where the next step is | Pass |

## axe, for each state (TC-SCRUM-185-06)

axe-core 4.14.1, rules WCAG 2.1 A and AA. The automated test runs at 360 and 1280 px and fails on anything serious or critical. This can be linked from SCRUM-189 (AC1) for these three pages.

| Page | State | 360 px | 1280 px |
|---|---|---|---|
| When I can't | AI off | 0 | 0 |
| When I can't | The form with errors | 0 | 0 |
| When I can't | AI on | 0 | 0 |
| When I can't | A proposal | 0 | 0 |
| When I can't | Changing the dates, with an error | 0 | 0 |
| When I can't | No dates found | 0 | 0 |
| When I can't | No dates yet | 0 | 0 |
| When I can't | Reading | 0 | 0 |
| When I can't | Taking too long | 0 | 0 |
| Members | The list | 0 | 0 |
| Members | A member open | 0 | 0 |
| Members | Nobody found | 0 | 0 |
| Members | No members yet | 0 | 0 |
| Member form | With errors | 0 | 0 |
| Member form | Editing a member with everything | 0 | 0 |

The automated part is in [`e2e/tests/phone-pages.spec.ts`](../../../../e2e/tests/phone-pages.spec.ts).

## Not covered here

- A real phone, a screen reader used by a person, and other browsers: they are part of SCRUM-189.
- A text read by a real model.
- dev, qa and prod.
