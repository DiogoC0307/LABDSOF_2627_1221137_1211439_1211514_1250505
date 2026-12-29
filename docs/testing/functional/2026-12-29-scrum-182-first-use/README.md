# Functional test: using Escala for the first time (SCRUM-182)

> **An AI did this, not people. It is not a test with users.** Claude used the app as three newcomers would, reading only what is on the screen. It had worked on this code before, so it can miss what a real newcomer would stumble on. The tests with people are on 31 December.

- **Date:** 2026-12-29.
- **Who:** Claude (AI), for Diogo Pereira, moving a browser one tap at a time.
- **Version:** "Before" is `docs/SCRUM-182-final-screens` (PR #181, at `bce7c3b`) joined on one computer with #168, #172 and #183. "After" is the same with branch `fix/SCRUM-182-first-use`, which starts from #181 only.
- **Where:** the Docker Compose stack, with the API and the worker answering for real. The weeks were filled with the command of SCRUM-217 (#183). For the nine tasks the current week was published too, by hand; task 1 was also done without it.
- **Browser and device:** Chromium on Windows 11, headless, one clean window for each person: 360 x 740 px, and 1280 x 800 for the supervisor on a computer. Not a real phone.
- **Data:** synthetic only. The people do not exist.

**Result:** the nine tasks can be done. The swap is the one that can leave someone waiting for ever. Ten small problems were [corrected](#corrected); the others are [listed](#left) with a proposal.

## The nine tasks

Taps are the shortest way, with the sign-in, and without typing. Detours are in the text.

| # | Task | Taps | Where I stopped to think | What I expected, and what happened |
|---|---|---|---|---|
| 1 | A volunteer sees when they work, and confirms | 2, or 3 when the shift is next week | With a shift this week, nowhere. With the command's data only, on the first screen: "You have no shifts this week." and nothing about the next one (C10) | With a shift this week, "I'm coming" is the first thing on the screen. [With none](#a-week-with-no-shifts), I expected the button there, or the notification, to take me to my shift, and neither did (L16) |
| 2 | A member is ill, can't go tomorrow, and wants someone to know | 3 | After confirming: did anybody get this? The card says "Wednesday 30 December", not "tomorrow" | I expected to read who was told. It said only "You said you can't come" (C1) |
| 3 | A colleague gets the request and accepts | 3 | Nowhere | "You are covering this shift." Whoever answers second reads "Someone else covered it first." Then My Shifts asks the colleague if they are coming to the shift they have just accepted (L4) |
| 4 | A member swaps a Saturday shift, and the colleague answers | 4 to ask, 3 to accept | Long, before finding it: nothing on the shift says that it opens, or that a swap exists. Then on "They need the function of yours…" (C2), and after asking: who, and do I still have my shift? (C3) | The first colleague accepted and read "This swap can't be done. Shift too long for a volunteer." The member who asked was told nothing (L1). With the second colleague it worked |
| 5 | A member can't from 12 to 15 January: with the AI, then with the form | AI 4 to its answer and 5 to save, form 6 | The example in the box is in Portuguese, and everything else in English (L12) | With no key for the AI: "Escala could not read your message this time. Your text is still here", and the form opens. With the form: "12 – 15 January, All day" is in the list |
| 6 | The supervisor fills the empty place of the coming week, and publishes | Computer 7, phone 10 | On the computer the arrow of the week moved, and my second click hit nothing (C4). On the phone I looked for a button to add someone; there was only "Edit times and places" (C5) | A member of the week had just said they can't come, so publishing was refused, with the name, the day and the reason. It does not say that nothing was published (L8). I put someone else there and published on the phone |
| 7 | The supervisor approves some extra hours and rejects others | 3 to approve, 5 to reject | Nowhere | "Approved", "Rejected". Without a reason: "Write a reason." The member reads the reason with two full stops (C6) |
| 8 | The admin adds a member with a licence and TAS | 13 | The licence starts at class "B", already chosen (L13) | It goes to the date I had left out and says "Enter the expiry date." After "Save member" there is only the list, and nothing says that the member was added (L13) |
| 9 | The network goes away in the middle of an answer, and comes back | 1, and 1 to try again, with the app already open | Nowhere | "There is no network. Check it, then try again." and the same button works when it is back. Without network the app opens on the last week, and says from when |

### A week with no shifts

The command of SCRUM-217 fills the next week and prepares the one after it. This week stays empty, so this is what people will see first on 31 December, unless it is filled too:

1. Demo Member F, a volunteer, opens the app: "You have no shifts this week." and "See the weekly schedule". That button opens the same week, also empty: "No shifts are published for this week yet."
2. The bell has a 1: "Schedule published. 4 – 10 January 2027 is ready. You are on 2 shifts." It is the only place that says that there is a shift. A tap on it marks it as read, and does not open that week.
3. The arrow at the top does: two shifts, Tuesday 5 and Saturday 9 January, both with "I'm coming". So there is a shift to confirm in that data.

**What the data does not have** is a shift tomorrow, so nobody can do task 2 ("I can't go tomorrow") or get "Confirm your shift tomorrow". For that, the current week has to be published too.

**The reading of the AI was not the real one.** There was no key for it on this computer. The sentence "Is this right? 12 – 15 January, All day" was seen with an answer made up in the browser, and saving it gave an error because that message did not exist in the API. That way was not walked to the end; the form was.

## Corrected

Severity: **stops** when someone can't do what they came for, **delays** when they have to stop and think, **annoys** when it is only untidy. Each one has a test that failed before.

| # | Severity | Problem | Now | Test | Before and after |
|---|---|---|---|---|---|
| C1 | Delays | After "I can't come" nothing said that somebody was told | "The supervisor was told. Escala is now looking for someone to cover it." It does not say that colleagues were asked: when nobody has the function, or the rules refuse everyone, only the supervisor is told. On the real stack, the supervisor had it at once | TC-SCRUM-182-29 | [02](02-i-cant-come-before-after-360.png) |
| C2 | Delays | The swap did not say which shift I give, and explained the functions in a sentence that is hard to follow | "You give: Crew member, Saturday 26 December, 08:00 – 20:00. Choose the shift you want instead. The rules are checked when they accept." | TC-SCRUM-182-30 | [03](03-ask-to-swap-before-after-360.png) |
| C3 | Delays | "Asked." did not say who, or what happens to my shift | "Asked Filipe Simões. … You keep your shift until the swap is done." | TC-SCRUM-182-30 | [04](04-swap-asked-before-after-360.png) |
| C4 | Delays | On a computer the bar of the week was as wide as its dates, so the arrow moved up to 45 px from one week to the next | One width, 344 px | TC-SCRUM-182-34 | [09](09-week-arrows-before-after-1280.png). Nothing changes at 360 px |
| C5 | Delays | On a phone nothing said that a tap on an open place shows who can come | "Nobody yet. Add someone", only while editing | TC-SCRUM-182-35 | [05](05-open-place-before-after-360.png) |
| C6 | Annoys | "Already counted in the shift report.. Open to contest it." | One full stop, or the end that the reason already has | TC-SCRUM-182-31 | [06](06-reason-and-place-before-after-360.png) |
| C7 | Annoys | "A slot is open" and "The slot was opened": the rest of the app says "place" | "A place is open", "Your place was opened for others to cover." | TC-SCRUM-182-32 | [06](06-reason-and-place-before-after-360.png), [07](07-place-open-before-after-360.png) |
| C8 | Annoys | From "My Shifts" to "Weekly Schedule", "Schedule" was no longer marked in the menu, and did not come back. A screen reader did not hear the current page either | It stays marked | TC-SCRUM-182-28 | [01](01-tab-before-after-360.png) |
| C9 | Annoys | With no network, "Dates I can't serve" had an empty box under the error | No box | TC-SCRUM-182-33 | [08](08-no-network-before-after-360.png) |
| C10 | Delays | "You have no shifts this week." did not say where the next ones are | "The arrows above show other weeks." | TC-SCRUM-182-36 | [13](13-empty-week-before-after-360.png) |

C8 is a correction of the code and not of a text, an order or a space. It is small, and can be taken out alone: Angular takes `aria-current` away at each change of the address, unless it is the one that writes it.

"My shifts", in Extra hours, is now "My Shifts", as in the button; that word has no test.

In 01 to 10, "Before" and "After" are the same week, made up in the browser, with the same font and window. In 02 and in the first part of 10 the member is only on Saturday's shift, so nothing is left in My Shifts after "I can't come". 13 is the real stack with the data of the command, and shows two volunteers, F and G, who both have shifts only in the next week. 11, 12 and 14 are also the real stack. The new texts were also seen at [320 px](10-after-320.png) and at 1280 px: nothing is cut.

## Left

Not small, or in a file that this review can't touch: the API, `members/`, `settings/`, and the windows for publishing and the week (`schedule-dialogs.ts`, `week-schedule.ts` and its tests), which #168 and #172 are changing.

In Jira since 29 December: L1 is SCRUM-219, L3 is SCRUM-218, L15 is part of SCRUM-217, and the others are in SCRUM-221. L13 is corrected in the pull request that follows this one.

| # | Severity | Problem | Proposal |
|---|---|---|---|
| L1 | Stops | When the rules refuse a swap that the colleague accepted, the member who asked is never told ([11](11-left-swap-refused-360.png)) | API: a notification to who asked, with the reason that the colleague reads |
| L2 | Delays | In a swap for a 12 h shift, volunteers are offered, and then refused by the 12 h rule | API: leave out of the options who the rules already refuse, or say why beside the name |
| L3 | Delays | After "I can't come", the member's notification asks again "Are you coming?". When a colleague says they are coming to that shift, the member who can't come reads "Thanks, you're coming." ([12](12-left-wrong-answer-360.png)) | API: the answer in `presenceStatus` is the one of the place now. It should be the one of the member who reads it |
| L4 | Delays | Who accepts a cover is asked by My Shifts if they are coming. After the page is loaded again, the notification offers "Yes, I can" again | API: accepting a cover is saying "I'm coming", and the member can read what became of the request |
| L5 | Delays | Nothing on a shift says that it opens, or that a swap can be asked for. The nearest button is "I can't come", which can't be undone | A line on the card, "Swap or see who is on it". It is a new part of the card, to be agreed |
| L6 | Delays | After asking, the shift shows no trace of the swap that is waiting, and one tap asks without a question | API: the swap that is waiting comes with the shift. Then "Waiting for Filipe Simões" on it, with a way to take it back |
| L7 | Delays | "Swap done" gives the two shifts and not which one is now mine. "Someone accepted it." gives no name, not even to the supervisor | API: the names, and who asked, in the notification |
| L8 | Delays | "The schedule has conflicts" does not say that nothing was published. After "Show shift", the shift is green and "Full", with no sign of the conflict | The first sentence of #168, "Nothing was published…", always. The conflict on the shift is a new part of the grid |
| L9 | Annoys | "Publish this week's schedule?" for a week that is two weeks ahead | "Publish this schedule?", when #168 and #172 are in |
| L10 | Annoys | This week does not say that a week ahead has an open place | A number on the arrow, or a notification to the supervisor. New |
| L11 | Annoys | For the supervisor, "Extra hours to approve … Open to decide." stays the same after it is decided | API: what was decided, in the notification |
| L12 | Annoys | The example "não posso sábado de manhã" is in Portuguese in an app in English. "Dates I can't serve" and "last loaded roster" are not words that a newcomer uses | To decide: members will write in Portuguese, so the example may be right. "Dates I can't come", "last loaded schedule" |
| L13 | Annoys | Members: nothing says that the member was added, and the licence class starts at "B" | "Demo Newcomer was added." and "Choose…" first. [Corrected](../2026-12-29-scrum-182-members-settings/README.md) after this review |
| L14 | Annoys | "Could not update shift confirmation." is long, and stays on the screen when the network is back | "Could not send your answer.", and take it away when the network is back |
| L15 | Annoys | With the names of the demo data, the three circles of a shift can all say "DA" | Names with other initials in the command of SCRUM-217 (#183) |
| L16 | Delays | A tap on "Schedule published… You are on 2 shifts." only marks it as read ([14](14-left-published-leads-nowhere-360.png)), and "See the weekly schedule" opens the same empty week | The notification opens its week, and with nothing published the button is "See next week". Both are new |

Seen, and right as they are: the bell keeps its number until each notification is opened or "Mark all as read" is pressed, and an answered question stays in its place until the list is closed (SCRUM-184). Volunteers have no "Extra hours" (SCRUM-84).

## Tests

On the branch, on this computer, after the last text was changed:

| What | Result |
|---|---|
| Unit tests of `apps/web` | 581 of 581, in 34 files |
| Production build of `apps/web` | Done. It warns that the first load is 766 kB and the budget 500 kB |
| Browser tests, on the Compose stack of this branch | 134 of 134, in one run of 4.5 minutes |

- **The new tests failed before.** With the code of #181 and the new tests, 10 of 581 unit tests and the 4 browser tests failed, each for the problem it is about. The arrow of the week, for example, was at 281, 296, 251 and 261 px in four weeks. TC-SCRUM-182-36 came later, and also failed before its line was written.
- **The suite has little time left.** It stops after 5 minutes. It took 4.5 here, and 4 in the CI.
- **On the real stack**, before the texts of the swap were made shorter: a member said "I can't come" and the supervisor's bell had "A place is open" at once; the menu stayed marked; a member asked for a swap and read which shift they give and who was asked.
