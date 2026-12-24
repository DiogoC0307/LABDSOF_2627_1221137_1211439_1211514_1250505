# Functional test: colours, app shell and sign-in on a phone (SCRUM-183, closes SCRUM-163)

- **Date:** 2026-12-24.
- **Version:** "Before" is `main` at `9730965`; "After" is branch `feat/SCRUM-183-app-shell`.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** Docker Compose on a laptop, a project of its own with new databases. Both versions of the web app used the same API and the same data.
- **Data:** synthetic only: 12 invented members, week 2026-W52 published, one swap request. The IPMA simulator answers with an old time, so the supervisor's page has the notice of an out-of-date fire risk before and after.

## Steps and results

| # | TC | Step | Expected | Result |
|---|---|---|---|---|
| 1 | TC-SCRUM-183-02 | The Schedule at 360 x 740 as member and supervisor | Top bar 56 px, tab bar 64 px, no "Sign out" in the bar | Pass: the bars were 69 and 92 px. The first shift is 12 px higher (member 393 to 381, supervisor 537 to 525) ([01](01-schedule-360.png)) |
| 2 | TC-SCRUM-183-02 | Tap the circle with the initials | Name, role and "Sign out"; Escape closes it and the focus goes back | Pass ([09](09-account-menu-360.png)) |
| 3 | — | The Schedule at 1440 x 900, being edited and as a member | The same page, with round buttons and the new bar | Pass ([02](02-schedule-supervisor-1440.png), [03](03-schedule-member-1440.png)) |
| 4 | — | The shift panel and the notifications at 360 px | The same fields, states and actions | Pass ([04](04-shift-and-notifications-360.png)) |
| 5 | TC-SCRUM-183-07 | Sign in at 360 px | Cards with initials, name and role; supervisor and admin first; it says that the sign-in is simulated and the people are invented | Pass ([05](05-sign-in-360.png)) |
| 6 | TC-SCRUM-183-04, TC-SCRUM-163-01, 03 | Every page at 320 and 360 px, as member, supervisor and admin | No sideways scroll, no menu entry cut, also with the text at 200% | Pass. Before, at 320 px, the Schedule was up to 9 px too wide and the member form 16 px ([06](06-schedule-320.png)) |
| 7 | — | The Schedule at 768 px | One bar, on one line | Pass: 145 px before, 65 px after ([07](07-tablet-768.png)) |
| 8 | TC-SCRUM-183-05, TC-SCRUM-163-02 | The member form with a licence and a certification | Selects and text boxes with the same height, 48 px or more | Pass: selects 19 to 48 px, text boxes 64 to 48 px ([08](08-other-pages-360.png)) |
| 9 | TC-SCRUM-183-03 | First visit, then offline and reload | The app opens with its icons and asked no other site | Pass (automated) |
| 10 | TC-SCRUM-183-08 | axe on every page at 360 and 1280 px | Nothing serious or critical | Pass, with one exception written in the test: the name of the shift cards, which SCRUM-184 makes again |
| 11 | TC-SCRUM-163-04 | A week whose checks do not finish in a minute, at 360 and 1280 px (answers made up in the browser, nothing saved) | The note "Still checking the members on this week…" starts and ends where the week does | Pass: at 1280 px the note went from the left edge of the page (0 px) to 24 px, as the week ([10](10-note-1280.png)) |
| 12 | TC-SCRUM-183-04, 08 | After joining `main` with SCRUM-74 (`71271c8`): the admin's bar with four entries at 320 and 360 px, Settings with and without the approval, and a swap and a cover to approve in the notifications | Nothing cut, no sideways scroll, nothing serious or critical in axe | Pass: 80 and 90 px for each entry, every name on one line, also uncut with the text at 200% ([11](11-settings-four-tabs.png)) |

The automated part is in [`e2e/tests/shell.spec.ts`](../../../../e2e/tests/shell.spec.ts).

## Not covered here

- A real phone: the sizes are those of Chromium.
- dev, qa and prod.
