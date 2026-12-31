# End-to-end tests (SCRUM-100, SCRUM-183, SCRUM-185, SCRUM-184, SCRUM-182, SCRUM-190, SCRUM-189, SCRUM-221)

The principal journey and the look of the app on a phone run in a browser (Playwright, Chromium) against the Docker Compose stack, with synthetic data only. The test cases are in [`docs/testing/test-strategy.md`](../docs/testing/test-strategy.md) (`TC-SCRUM-100-nn`, `TC-SCRUM-183-nn`).

| Test case | What it checks | State |
|---|---|---|
| TC-SCRUM-100-01 | The supervisor takes the first week from next week with no shifts and adds a Saturday shift for a crew member. They assign the member that "who can come" offers (checked by `elegibilidade-worker`) and publish. The week becomes *Published* | Runs |
| TC-SCRUM-100-02 | The member is told "Schedule published", "You are on 1 shift" | Runs |
| TC-SCRUM-100-03 | The member opens the published week and their Saturday shift: it is in the column of the right Saturday (worked out in Lisbon time by the test), and the panel shows that day and the role *Crew member*, with the member's own "I'm coming" and "I can't come". The member's name is not checked, since the PWA loads the names for supervisors only | Runs |
| TC-SCRUM-100-04 | The member opens their shift, taps "I can't come" and confirms: the answer is `202`, the slot is open again, and the shift shows 0 of 1 | Runs |
| TC-SCRUM-100-05 | The colleague of this run, free and qualified (checked by `elegibilidade-worker`), is asked "Can you cover a shift?" and taps Accept: "You are covering this shift." | Runs |
| TC-SCRUM-100-06 | The supervisor opens the shift: the colleague is on it, the member is not | Runs |

`tests/settings.spec.ts` checks the hour limits on the admin's Settings page (SCRUM-177), on a phone and with the keyboard only. It puts the value there was back at the end; the two changes stay in the history:

| Test case | What it checks |
|---|---|
| TC-SCRUM-177-01, 05 | The admin changes a limit, sees "Saved." and who changed it, finds it in the history, and it is still there after a reload |
| TC-SCRUM-177-03 | 169 is refused under its field, which keeps the keyboard, and is not saved |

`tests/shell.spec.ts` checks the app shell and the look (SCRUM-183, which closes SCRUM-163). It changes no data:

| Test case | What it checks |
|---|---|
| TC-SCRUM-183-01 | No component stylesheet or template has a colour of its own: they are all in `styles.scss` |
| TC-SCRUM-183-02 | Phone: bars of 56 and 64 px, "Sign out" in the account menu, with the keyboard only. From 768 px: one bar of 64 px |
| TC-SCRUM-183-03 | With the service worker, after the first visit the app opens offline with its icons and asks no other site |
| TC-SCRUM-183-04 | At 320 and 360 px no page scrolls sideways and no menu entry is cut, also with the text at 200% (TC-SCRUM-163-01, 03). The admin has four entries, with Settings |
| TC-SCRUM-183-05 | Selects and text boxes of the member form have the same height, 48 px or more (TC-SCRUM-163-02) |
| TC-SCRUM-163-04 | The note of a week still being checked starts and ends where the week does, at 360 and 1280 px |
| TC-SCRUM-183-08 | axe finds nothing serious or critical on any page at 360 and 1280 px, Settings and the Approve and Reject of the notifications too. |
| TC-SCRUM-183-09 | Every icon the app uses is in the icon file it serves. The list of icons and how to add one are at the top of the file |
| TC-SCRUM-182-44 | The icon for the home screen of an iPhone is a PNG of 180 px with no transparent part, and `favicon.ico` is the icon of Escala |

`tests/phone-pages.spec.ts` checks "When I can't", Members and the member form (SCRUM-185). What these pages ask the API is answered by the test, so it needs no data, runs with AI on and off, and saves nothing:

| Test case | What it checks |
|---|---|
| TC-SCRUM-185-01 | AI on: the message first, and "Pick the dates myself" opens the form. AI off: only the form |
| TC-SCRUM-185-02 | With the keyboard only: a proposal in words, written again, changed, and saved only with "Yes, save it" |
| TC-SCRUM-185-03 | With the keyboard only: search, filter, open a member and edit; no API code on the page |
| TC-SCRUM-185-04 | The member form: fields of one height, controls of 44 px or more, each error under its field |
| TC-SCRUM-185-05 | At 320 px, a name of 120 letters and a member with everything: nothing cut, no sideways scroll |
| TC-SCRUM-185-06 | axe finds nothing serious or critical in any state of the three pages, at 360 and 1280 px |

`tests/schedule-phone.spec.ts` and `tests/schedule-offline.spec.ts` check the Schedule and the shift (SCRUM-184) on a made-up week, `tests/made-up-week.ts`:

| Test | What it checks |
|---|---|
| TC-SCRUM-184-01 | At 360 x 740 px, the shift not answered, its crew and its two answers are on the first screen; one tap says "I'm coming" |
| TC-SCRUM-184-02 | An open place has its words and a dashed border, on the card and in the shift |
| TC-SCRUM-184-03 | The seven days under the week go to their shifts; "Publish" stays on the screen |
| TC-SCRUM-184-05 | At 320 px, no shifts and seven open places; at 360 px, text at 200%, also with the widest letters: nothing cut |
| TC-SCRUM-184-06 | From 360 to 1440 px, the list and the hour grid show the same shifts, crew and labels, and "My covers" (SCRUM-82) is below the member's shifts and as wide |
| TC-SCRUM-184-07 | "I can't come" names the shift and sends nothing until it is confirmed |
| TC-SCRUM-184-08 | With the service worker and no network: "You are offline", when the week was loaded, and no week left after "Sign out" |
| TC-SCRUM-184-09 | Keyboard only, and axe in every state, at 360 and 1280 px |
| TC-SCRUM-184-10 | "Register extension" (SCRUM-84) at the bottom of a professional's own shift that has ended, at 320, 360 and 1280 px, opens its form. A volunteer has neither the button nor an empty bar |
| TC-SCRUM-184-11 | From 768 to 1440 px the top bar fits, with two, four and five entries and the widest letters |
| TC-SCRUM-184-12 | At 1024 and 1280 px no text of a card of the hour grid is cut, also beside an open shift and with the widest letters, and its name keeps all the words |

"The widest letters": the test spaces the letters until they are as wide as in Verdana and DejaVu Sans, so it does not depend on the fonts of the machine.

`tests/notifications-phone.spec.ts` checks the notifications and the swap dialog (SCRUM-184) on made-up notifications, `tests/made-up-notifications.ts`:

| Test | What it checks |
|---|---|
| TC-SCRUM-184-04 | Those that need an answer come first, each with its two answers side by side, for a member and for the supervisor; on a phone the list is the whole screen, and Back closes it and stays on the page |
| TC-SCRUM-184-05 | At 320 px, with the text at 100% and 200%, also with the widest letters, nothing of the list, the question and the swap is cut |
| TC-SCRUM-184-06 | A swap is asked for and accepted in its dialog, and the list says it too |
| TC-SCRUM-184-07 | "I can't come" in the list asks the same question as on the shift |
| TC-SCRUM-184-09 | Keyboard only, the list opened again right after Escape, and axe in every state, at 360 and 1280 px |
| TC-SCRUM-84-01 | Extra hours (SCRUM-84) are under "Earlier" with no answers; at 360 and 1280 px one opens "Extra hours" and closes the list, and Back goes to the page before |
| TC-SCRUM-83-01 | At 320 px, the warning that a member covers often (SCRUM-83) is read whole, with the text at 200% and the widest letters too |

`tests/swap-refused.spec.ts` checks what the member who asked for a swap sees when the rules refuse it (SCRUM-219), on made-up notifications:

| Test case | What it checks |
|---|---|
| TC-SCRUM-219-10 | At 320, 360 and 1280 px, the notification and the swap say that it can't be done, not that the colleague declined, and with the keyboard they ask someone else from there. The shift that was refused is not offered again. Nothing is cut or under 44 px; axe |
| TC-SCRUM-219-14 | At the same sizes, the old notification of that swap, once the shift is someone else's: "Ask someone else" says "You are no longer on this shift.", with no "Try again" |

`tests/portuguese.spec.ts` checks the app in Portuguese (SCRUM-199); every other test reads it in English:

| Test | What it checks |
|---|---|
| TC-SCRUM-199-01 | In a browser in `pt-PT`, the sign-in screen, the menu and a page are in Portuguese at first open |
| TC-SCRUM-199-03, 04 | Chosen in the account menu, the page changes at once and keeps a date already written. At 320, 360 and 1280 px, with the widest letters, nothing of the week and the notifications is cut |
| TC-SCRUM-199-06 | At 320 and 360 px, with the widest letters, how many people each role needs stays inside its card, in "Adicionar turno" and in "Editar horas e vagas" |
| TC-SCRUM-199-07 | At the same sizes, the five entries of an admin who is a professional are whole in the bar at the bottom |

`tests/cover-refused.spec.ts` checks what the app says when the rules no longer let someone take a cover (SCRUM-204), with the API's answers made up. The longest text is every sentence that the API has for a rule:

| Test | What it checks |
|---|---|
| TC-SCRUM-204-17 | The member, with the keyboard: while they are checked again, "Yes, I can" stays; once refused, the reason is said in the part that a screen reader already follows, the answers go, and the focus is on the notification. At 320, 360 and 1280 px, with the text at 200% and the widest letters, nothing is cut; axe |
| TC-SCRUM-204-18 | The same for the supervisor, who can then only reject, and the rejection is sent |
| TC-SCRUM-229-09 | The same for a swap that the supervisor approves: "Approve" keeps the focus while both members are checked again, and then the refusal says who and why |

`tests/notifications-clear.spec.ts` checks clearing them, one or all, and "Undo" (SCRUM-228), on the same made-up notifications:

| Test | What it checks |
|---|---|
| TC-SCRUM-228-06 | Without network, what was cleared goes back to its place, and the reason is on the screen; axe |
| TC-SCRUM-228-09 | At 360 px, "Clear" takes one off and "Clear all" the others; "Undo" brings them back in the same order; opened again, what was cleared is still gone |
| TC-SCRUM-228-14 | At 320, 360 and 1280 px, with the text at 100% and 200%, also with the widest letters, "Clear" is 44 px or more and apart from what opens the notification, and nothing is cut |
| TC-SCRUM-228-15 | With the last one cleared, "You're all caught up", and "Undo" is still there, at 360 and 1280 px; axe |
| TC-SCRUM-228-16 | With the keyboard only, the focus goes to the next one, or to the title, and "Undo" can be reached, at 360 and 1280 px; axe |

`tests/screen-review.spec.ts` keeps what the review of every screen corrected (SCRUM-182), on the same made-up week and notifications. TC-SCRUM-182-07 and 44 are in `tests/shell.spec.ts`, and TC-SCRUM-182-03 ("Loading…") in the unit tests:

| Test | What it checks |
|---|---|
| TC-SCRUM-182-01 | At 320, 360 and 768 px, in the whole week of a member, every shift is as wide as the page, with "Published" beside the first title |
| TC-SCRUM-182-02 | "Approve" and "Reject", and "Reject" and "Cancel", have the same style, height and distance in the notifications and in Extra hours |
| TC-SCRUM-182-04 | At 1024 and 1280 px no words of a free slot of the hour grid are cut, also beside an open shift and with the widest letters |
| TC-SCRUM-182-05 | At 320 px, with the text at 200%, a long name in the swap dialog breaks and is not cut |
| TC-SCRUM-182-06 | The weeks of the calendar and the "+" of each day are 44 px or more; on a low screen the calendar scrolls to its last button. "Licence class" is beside its list |
| TC-SCRUM-182-07 | Every page, for each role, at 320, 360, 768, 1024 and 1280 px: nothing cut, no sideways scroll, and titles of one size |
| TC-SCRUM-182-08 | With the widest letters, the dates of the week are not cut in their bar at 320, 360, 390 and 1280 px, also in a week of two years |
| TC-SCRUM-182-21 | At 320 px "6 h 30 min" is on one line in Extra hours, also with the widest letters |
| TC-SCRUM-182-22 | At 320, 360 and 1280 px "Close" is the X at the top of the swap dialog, 44 px, with "Accept" and "Decline" on one line under it |
| TC-SCRUM-182-23 | At 320 px, with the widest letters, what someone answered is under their name and the arrow stays at the end of the row |
| TC-SCRUM-182-24 | A chosen role is light blue with its tick, and there is no empty space under "Requires TAS" |
| TC-SCRUM-182-25 | At 1024 px, with the widest letters, the status and the buttons of the week are on the right |
| TC-SCRUM-182-26 | The second button is the same on the Schedule, in a dialog, in Extra hours and in "When I can't", and as high as the first |
| TC-SCRUM-182-34 | At 1024 and 1280 px the arrows of the week stay where they are in four weeks with dates of different lengths |
| TC-SCRUM-182-35 | At 320 and 360 px an open place says "Nobody yet. Add someone" while the supervisor edits, its words are not cut, and a tap shows who can come |
| TC-SCRUM-182-41 | Members, with what expires, and Settings, with an error, at 320, 360, 768, 1024 and 1280 px: fields side by side are level, nothing is cut or under 44 px; axe |
| TC-SCRUM-182-43 | At 1280 px, a week that a member opens for the first time shows its shifts, and one opens. The error it guards against was seen only in WebKit, the engine of Safari, which CI does not run |

`tests/screen-states.spec.ts` checks what each screen says before it knows (SCRUM-182). It holds what the page asks, and answers it with an error, with no network, and then for real:

| Test | What it checks |
|---|---|
| TC-SCRUM-182-18 | Sign-in, the Schedule (with and without a week kept on the device), Extra hours, "When I can't", the member form, the changes in Settings, adding a driver and asking for a swap: "Loading…", then "Escala is not answering", then "There is no network", then the page. Nothing is said that is not known; at 320, 360, 768, 1024 and 1280 px nothing is cut and "Try again" is 44 px; axe; "Try again" asks again, with the keyboard too, keeps the focus on the page, and keeps what was written |
| TC-SCRUM-182-19 | When the AI gives no answer, Escala says so, and not that the message has no dates; the text stays and the form opens |
| TC-SCRUM-182-20 | With the service worker and no network, the page says that there is no network, and "Try again" works once it is back |
| TC-SCRUM-182-38 | The same for Members, with the box of what expires, and for Settings |
| TC-SCRUM-182-39 | The same at 1280 px for a member with no shifts in the week: "You have no shifts this week." only once the week is here, in the place of the empty grid; with the keyboard, "See the weekly schedule" shows the seven days and has the focus there |
| TC-SCRUM-182-27 | After a week kept on the device, "Try again" brings the draft that the supervisor has on the server. If they changed something meanwhile, that stays, the draft on the server too, and the status says "1 change · draft not checked", which fits beside its buttons at the five widths. "Discard" then brings the draft on the server |

`tests/slow-network.spec.ts` checks what was false while an answer was on its way (SCRUM-221), at 320, 360 and 1280 px. It holds the answers until the test lets them go, on the made-up week and notifications:

| Test | What it checks |
|---|---|
| TC-SCRUM-221-19 | With a swap already declined on another device, the notifications show that they load, and then come once, with no "Accept" and nothing moving after; axe. One that still waits has "Accept" from the first moment, and at once the next time that the list opens |
| TC-SCRUM-221-20 | "Remove" pressed twice sends one request, and the dates go with no error, before the list is read again; the focus goes to its title |
| TC-SCRUM-221-21 | A shift opened before the members are here says "Loading…" in the place of the name, never "Unknown member" |
| TC-SCRUM-221-23 | A week seen with no shifts, and published since then, says "Loading…" until it is read again, never "No shifts yet"; axe |
| TC-SCRUM-221-24 | Opened again, the bar of a professional has "Extra hours" from the first moment, and that of a volunteer does not; no entry moves when their record comes |
| TC-SCRUM-221-25, 27 | After "Sign out" nothing is left on the device. At the next sign-in the place of "Extra hours" is empty until the record comes, and "When I can't" stays under the finger; axe |
| TC-SCRUM-221-28 | A past week says "Loading…" until it is here, and no button moves when it comes, with the widest letters |

`tests/notification-week.spec.ts`, and two tests of `tests/screen-states.spec.ts`, check the way from a notification to its week, and what is said when there is nothing (SCRUM-221), on the made-up week and notifications:

| Test | What it checks |
|---|---|
| TC-SCRUM-221-01 | At 360 px, one tap on "Schedule published" opens that week in My Shifts, two weeks from now, with the list closed; Back returns to the week, the view or the page it was opened from, and a reload stays; axe |
| TC-SCRUM-221-03 | On the week that is on the screen, the notification loads it again and adds no step to the history; after the arrows it returns to it |
| TC-SCRUM-221-04 | At 1280 px, with the keyboard only, the focus goes from the bell to the name of the week, with its ring; axe |
| TC-SCRUM-221-05 | "Could not send your answer. There is no network." goes away when it is back, and the answer is not sent by itself |
| TC-SCRUM-221-07, 08 | At 1280 px, the weekly schedule with nothing published says so in the place of the empty grid; "My covers" is right under a week with nothing to show or that did not load; the grid is there while a week loads; axe |

`tests/two-taps.spec.ts` checks two taps that misled (SCRUM-221), on the made-up week and notifications, at 360 and 1280 px:

| Test | What it checks |
|---|---|
| TC-SCRUM-221-14 | "Can you cover a shift?" says "You are covering this shift." after "Yes, I can" and a reload, and "You are on this shift." when the supervisor put the member there, in the place of its answers; axe. If the keyboard was on "Yes, I can" at that moment, the focus goes to the notification |
| TC-SCRUM-221-15 | With the keyboard only, "Discard changes" asks "Discard 2 changes?". The focus starts on "Keep editing", goes back to "Discard changes" with it and with Escape, and after "Discard" to "Edit schedule", or to the week when nothing takes its place; axe |

`tests/swap-ended.spec.ts` checks what is said of a swap that ended because a published week changed one of its shifts (SCRUM-206), at 320, 360 and 1280 px, with the API's answers made up:

- TC-SCRUM-206-15: who asked reads that it can't be done, never that it was rejected, and asks someone else for their shift as it is now
- TC-SCRUM-206-16 and 17: the colleague who was asked, and the supervisor who had to approve it, read the same and have nothing left to answer

`tests/direct-assign.spec.ts` checks that "Assign directly" says what went wrong where the supervisor is looking (SCRUM-230), at 320, 360 and 1280 px, with nineteen made-up people. TC-SCRUM-230-11: "Choose a member.", "Write a reason." and "Could not assign" are in sight as soon as "Assign" is pressed; nothing is cut; axe.

`tests/pages-on-demand.spec.ts` checks the files that come only when a page opens (SCRUM-190). It holds them back, or answers them itself, and changes no data:

| Test | What it checks |
|---|---|
| TC-SCRUM-190-01 | The first visit, and a shift that is opened, ask for no file of another page |
| TC-SCRUM-190-02 | At 360 and 1280 px, each page opened for the first time has the bar and "Loading…" at once, and nothing jumps when it comes; the focus stays on the link, and the tab says which page it is |
| TC-SCRUM-190-03, 04 | With no network, or when a new version took the old files off the server, the page says what to do, and its button opens it |
| TC-SCRUM-190-05 | Going back to the Schedule while a page is coming keeps the Schedule |
| TC-SCRUM-190-06, 07 | At 360 and 1280 px, the times of a shift are "Loading…" in the place of their boxes, and say so when they do not come |
| TC-SCRUM-190-08 | "Extra hours" from the notifications of a phone, with a slow network, stays, and Back goes to the Schedule |
| TC-SCRUM-190-09 | With the service worker, after the first visit every page opens with no network, from its link and loaded again |

`tests/accessibility.spec.ts` is the part of the accessibility review that a machine can do (SCRUM-189), on the states that no other test opens. Which test covers each screen, role and state is in [the record of the review](../docs/testing/functional/2026-12-30-scrum-189-accessibility/README.md):

| Test case | What it checks |
|---|---|
| TC-SCRUM-189-03 | For the member, the supervisor and the admin: axe at 360 and 1280 px (nothing serious or critical), no text cut with more space between letters, words and lines, and at 400% zoom no sideways scroll and every control within reach. Each dialog gives the focus back to what opened it |
| TC-SCRUM-189-04 | At 360 and 1280 px, going down with Tab and up with Shift+Tab, what has the focus is never under the top bar, the tabs or "Publish" |
| TC-SCRUM-189-05 | With the keyboard only, at 360 and 1280 px: a member opens a shift, says they are coming, then that they can't, and hears each answer |
| TC-SCRUM-189-06 | With the keyboard only, at 360 and 1280 px: a member goes to "When I can't" and saves a day |
| TC-SCRUM-189-07 | With "reduce motion" on, nothing moves in the week, the calendar, a shift, the notifications and the switch of Settings |
| TC-SCRUM-189-08 to 13 | When the button that was pressed goes away, the focus goes to the next control or to the title, never to the top of the page: on a shift (08), in the notifications (09, with "Close" on a computer), in a swap (10), in "When I can't" (11), editing the week (12, with the room for the ring in "Add shift"), and signing in and out and My Shifts (13). The button keeps the focus while its answer comes, pressing it again sends nothing, the answer is in one `status`, and after a mouse or a finger there is no ring |
| TC-SCRUM-182-40, 42 | With the keyboard only, the admin registers a member (the first time the server fails), adds and removes a licence and a certification, finds a member and opens their form, and changes the settings. The focus is never lost, and "Demo Newcomer was added." is seen and has it |

`tests/axe.ts` is what every spec calls. It fails a test for what is serious or critical in WCAG 2.1 A and AA; what is moderate or minor, and axe's best practices, are written as annotations of the test in the HTML report.

## Run it locally

```bash
docker compose up -d --build --wait          # from the repository root: the stack with its seeded users, AI off
cd e2e
npm ci
npx playwright install chromium              # once; in CI with --with-deps
npx playwright test                          # E2E_BASE_URL defaults to http://localhost:8000
npx playwright show-report                   # the HTML report; the trace of a failed test is in it
```

## Rules the test keeps

- **Lisbon time:** the browser uses `timezoneId: 'Europe/Lisbon'` and `locale: 'en-GB'`, and the CI job sets `TZ=Europe/Lisbon`. "Next week", Saturday and night shifts must not change with the zone of the machine, and the CI runner is in UTC. The app follows the language of the browser (SCRUM-199): the tests read it in English, and `portuguese.spec.ts` in Portuguese.
- **No fixed waits:** the worker's answers are awaited with `expect.poll` or `toPass` and an explicit timeout (60 s, as long as the PWA itself follows a publication). `waitForTimeout` is not used.
- **Two files at a time (SCRUM-224):** `workers: 2`, and the tests of one file keep their order (`fullyParallel: false`). So nothing that a file saves on the server may change the result of another file. Only two files save there: `principal-journey.spec.ts` (its own two members, their week and its draft) and `settings.spec.ts` (the weekly limit of the volunteers; the members of the journey are professionals). The others answer in the browser what they would save, and pass with the next week empty, in draft or published, and with any limits. A new test does the same, or saves only data of its own.
- **Isolated data:** each run registers its own member and colleague, `E2E Member <GITHUB_RUN_ID>` and `E2E Colleague <GITHUB_RUN_ID>` (`local-<time>` outside CI), and publishes the first week from next week that has no shifts and no draft saved on the server (SCRUM-170). On a new database this is next week. A run stopped halfway, or a second run on the same database, therefore does not reuse the first run's data. The colleague is new, so the only request to cover they get is this run's.
- **Under 5 minutes, stopped after 8:** on 2026-12-30 the 210 tests took from 3 and a half to 4 and a half minutes in the CI, with two files at a time; a computer that is busy takes longer. `globalTimeout` stops the run after 8 minutes: it is there for a run that hangs, and the target is still 5 minutes (SCRUM-100). A new test must still be short, or take the place of another; to wait for a time of the app, move the clock of the browser on (`page.clock`).
- **In CI:** the `e2e` job of `build.yml` runs `npx playwright test` with no `continue-on-error`, so a failed test fails the job and the Build. The HTML report, with the trace and a screenshot of a failed test, is uploaded as the artefact `e2e-report` on every run (`if: always()`); when the job fails, the Compose logs too (`e2e-compose-logs`).
- **No retries**, and the service worker is blocked, so the PWA's cache never serves an app from an earlier stack. Only TC-SCRUM-183-03 and TC-SCRUM-184-08 allow it, each in a browser context of its own.
- **It fails when the worker is down:** with `elegibilidade-worker` stopped, "who can come" never offers the member, and TC-SCRUM-100-01 fails after 60 s; the report keeps the trace and a screenshot ("Couldn't check who can come."). With the worker stopped after the member says they can't come, nobody is checked for the cover, the colleague is never asked, and TC-SCRUM-100-05 fails after 60 s.
