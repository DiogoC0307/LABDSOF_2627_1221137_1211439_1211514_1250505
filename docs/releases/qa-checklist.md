# Test checklist — v0.6.0

The hand tests of the final release, done **on dev** before it goes to prod (SCRUM-198, AC2). This version [does not go through qa](v0.6.0.md#this-version-does-not-go-through-qa). The release notes say [when to run this list](v0.6.0.md#2-test-on-dev).

- **The five [principal journeys](#principal-journeys) must pass** before the release branch is created.
- The [other checks](#other-checks) cover what else is new. Do them if there is time.
- Write `Pass`, or what you saw, in the empty **Result** column. If a step fails, open a Jira Bug and write its key.

| Field | Value |
|---|---|
| Tested commit of `main` | |
| Date and time (UTC) | |
| Tester | |
| Phone and browser | |

> **ℹ️ Where the texts come from.** The words in quotes are the ones on the screen in `main` at `3eec908` (2026-12-30), checked in the code. **An AI did the list on dev on 2026-12-30**, in a browser, with `main` at `85b9370`: of 51 steps, 47 passed, none failed, and 0.3, 6.9, 7.1 and 7.2 were not done ([record](../testing/functional/2026-12-30-scrum-198-checklist-on-dev/README.md)). It does not count for the release, which is tested on its own commit. #190, #192, #195 and #197 entered after it. They change steps 1.6, 2.3, 4.4, 5.2, 5.3, 6.1 and 6.9, and steps 6.10 and 6.11 are new. So journeys 1 to 5, 6.1 and 6.11 were repeated on dev with `main` at `3ae7055`, and passed ([what was seen](../testing/functional/2026-12-30-scrum-198-checklist-on-dev/README.md#repeated-on-main-at-3ae7055)). On the same day journeys 1 to 4 and the other checks, with these changes and with 0.8 and 6.11 to 6.14, were done on Docker Compose with `main` at `3ae7055` and #191, #196 and #199 joined: they passed. Later on the same day 0.4 to 0.6, journeys 1 to 4, 6.1 to 6.8 and 6.11 to 6.19 were done on Docker Compose with #191, #193, #196, #199 and #201 to #206 joined, and passed ([record](../testing/functional/2026-12-30-scrum-198-final-rehearsal/README.md)). 5.1 to 5.5 were not repeated there, 6.9 needs a phone, and 6.10 needs a Mac or an iPad. At night the same steps and the new 6.20 to 6.22 were done on Docker Compose with `main` at `3eec908`, and passed ([record](../testing/functional/2026-12-30-scrum-198-final-main/README.md)). #211 and #213 entered after it. The only text in English that they change is the question of "When I can't", which now also says "Write it in Portuguese." #211 changes the window of step 6.21. On 2027-01-01 journeys 1 to 5 and 6.21 were done on dev with both, `main` at `569da354`, and passed ([record](../testing/functional/2027-01-01-scrum-197-final-version-on-dev/README.md)). If a pull request that changes a screen is merged after that commit, read its steps again. [TODO: check before the tests, Diogo Pereira]

## Before you start

You need a computer, for the supervisor and the admin, and a phone, for the members. Use synthetic names only.

**dev already has data** from earlier tests: members, published weeks, unavailability and settings. Leave it there. Nobody empties dev for this list.

- **Do not change or delete what you did not create.** Use only the three members of steps 0.6 and 0.7, and weeks that say "No shifts yet".
- **Settings are the same for everyone.** Write down the value you find before you change one, and put it back.
- **You will see other members** in the list of who can be assigned. Ignore them. In journey 4, every free and qualified member of dev is asked to cover, and the first one to accept gets the shift: answer only as *Test Member C*.
- **If the names of 0.6 and 0.7 are already there**, from an earlier run, add the date to the new ones, for example *Test Member A 31-12*. The app accepts two members with the same name, and then nobody can tell them apart.
- **Tell the team before you start.** While the list runs, nobody merges into `main`, clicks Sync on `escala-dev` or uses dev for something else.
- **At the end, leave the three members and the week there.** The app cannot delete a member.

| # | Do | Expect | Result |
|---|---|---|---|
| 0.1 | Open `https://escala-dev.duckdns.org/api/actuator/health` | `{"status":"UP"}` | |
| 0.2 | `git fetch origin && git log -n 1 origin/deploy/dev`. Then open `escala-dev` in Argo CD | The first shows the tested commit. Argo CD says *Synced* and *Healthy*. Automatic sync is off, so without a Sync dev still runs an older commit | |
| 0.3 | Ask Diogo Costa for the queues: `kubectl -n escala-dev exec rabbitmq-0 -- rabbitmqctl list_queues -q name messages` | Every DLQ at 0. If one has old messages, write down how many | |
| 0.4 | Open `https://escala-dev.duckdns.org` on the computer. Under "Who are you?" choose *Synthetic Admin*. **On every device: if Escala is in Portuguese, choose "English" in the account menu**, because this list is in English | The Schedule opens. The menu has "Members" and "Settings" | |
| 0.5 | "Settings": look at "Supervisor can approve swaps and covers" | It is off. If it is on, turn it off and "Save changes" | |
| 0.6 | "Members", "Register". Name *Test Member A*, "Professional", "Crew member", "Active roster", and tick "Within the age limit". "Save member" | The member is in the list | |
| 0.7 | The same for *Test Member B* and *Test Member C* | The three are in the list | |
| 0.8 | "Settings": look at "Minimum rest", and at "Maximum shift hours" under "Hour limits" | 11 for volunteers, 11, 24, 48 and 72 for professionals, and 12. Steps 6.1 and 6.2 need the 24 and the 12: if they are others, write them down, change them, and put them back at the end | |

Why three new members: the seeded *Synthetic Member* is a volunteer, so the rules refuse them on a 12 h shift.

> **ℹ️ On Docker Compose, a command does steps 0.6 and 0.7:** `docker compose -f tools/demo-data/compose.yaml run --rm demo-data`. It registers *Alfa Demo*, *Bravo Demo* and *Charlie Demo*, with the same data as the three members above, and nine more. It also publishes this week, from today on, and next week, and prepares the week after them, so do journey 1 in the week after those three. **On dev, the members and the shifts are made by hand.** [TODO: decide if the command may be used on dev, Diogo Pereira]

## Principal journeys

Do them in this order, on the same week, and publish that week only once. If it is published again, the swap and the cover already accepted are kept (SCRUM-202, #168).

### 1. Publish a week

| # | Who | Do | Expect | Result |
|---|---|---|---|---|
| 1.1 | Synthetic Supervisor, computer | Sign in | The Schedule opens, with a line that starts with "Fire risk today:" and ends with "IPMA" and a time. If the last good reading is more than 3 hours old, a warning below starts with "IPMA last updated this" | |
| 1.2 | Synthetic Supervisor | "Next week", until a week that starts at least 3 days from today and says "No shifts yet" | The dates of that week, and "No shifts yet" | |
| 1.3 | Synthetic Supervisor | Add a shift on Tuesday, from 08:00 to 20:00, with one "Crew member". "Create shift" | "Shift details" opens. After "Checking who can come…", the page says how many "can come" and shows the first three; the button below shows the rest. *Test Member A*, *B* and *C* are there. *Synthetic Member* is further down, in the list that says how many "can't come" | |
| 1.4 | Synthetic Supervisor | "Assign" on *Test Member A* | The member is on the shift, and the shift says "1 of 1 firefighter" and "Full" | |
| 1.5 | Synthetic Supervisor | The same on Friday with *Test Member B*, and on Sunday with *Test Member A* | Three full shifts | |
| 1.6 | Synthetic Supervisor | "Publish schedule", then "Publish" | The button says "Publishing…" and the week "Publishing · checking members", then "Published" | |

### 2. See the week on the phone

| # | Who | Do | Expect | Result |
|---|---|---|---|---|
| 2.1 | Test Member A, phone | Open `https://escala-dev.duckdns.org` and sign in | The Schedule opens on "My Shifts", with the menu at the bottom of the screen | |
| 2.2 | Test Member A | Open the bell | "Schedule published", and "You are on 2 shifts." | |
| 2.3 | Test Member A | Press "Schedule published" | The week opens, with the shifts of Tuesday and Sunday, each with "You · Crew member", and no other | |
| 2.4 | Test Member A | "Weekly Schedule" | The three shifts of the week | |
| 2.5 | Test Member A | Open the shift of Tuesday | The day, 08:00 to 20:00, "Crew member", their name, and the buttons "I'm coming", "I can't come" and "Ask to swap" | |
| 2.6 | Test Member A | Read every screen of this journey again | Nothing is cut, and nothing scrolls sideways | |

### 3. Swap a shift

| # | Who | Do | Expect | Result |
|---|---|---|---|---|
| 3.1 | Test Member A, phone | In the shift of Tuesday, "Ask to swap" | "Swap a shift", with the Friday shift of *Test Member B* in the list | |
| 3.2 | Test Member A | Ask *Test Member B* | "Asked Test Member B. They'll see both shifts in their notifications. You keep your shift until the swap is done." | |
| 3.3 | Test Member B, phone | Sign in and open the bell | "Swap with Test Member A?", with both shifts | |
| 3.4 | Test Member B | "Accept" | After the check of both members, "Swap done." | |
| 3.5 | Test Member B | "My Shifts", in the week | Tuesday, and no longer Friday | |
| 3.6 | Test Member A | Sign in and open the bell, then "My Shifts" | "Swap done" in the bell. Friday and Sunday in the week | |

### 4. Cover a shift

| # | Who | Do | Expect | Result |
|---|---|---|---|---|
| 4.1 | Test Member A, phone | "Weekly Schedule". Open the shift of Sunday, "I can't come". The page asks "Tell them you can't come?": press "I can't come" again | "Nobody yet", and the shift shows "0 of 1 firefighter" | |
| 4.2 | Synthetic Supervisor, computer | Open the bell | "A place is open", with the function and the shift | |
| 4.3 | Test Member C, phone | Sign in and open the bell. The question can take up to a minute | "Can you cover a shift?", with "Crew member" and the Sunday | |
| 4.4 | Test Member C | "Yes, I can". Beside it there is "Not this time". Then load the page again and open the bell | "You are covering this shift.", also after the reload, and no "Yes, I can" | |
| 4.5 | Test Member C | "My Shifts", in the week | The shift of Sunday | |
| 4.6 | Test Member C | Open the shift, "I'm coming" | "Coming" beside their name, and the button "I'm coming" goes away | |
| 4.7 | Test Member B, phone | Open the bell | The same question, now with "Already covered." | |
| 4.8 | Synthetic Supervisor | Open the bell, then the week | "Shift covered", and *Test Member C* on the shift of Sunday | |

### 5. Say when I can't

| # | Who | Do | Expect | Result |
|---|---|---|---|---|
| 5.1 | Test Member C, phone | "When I can't", "Pick the dates myself". Choose the Wednesday of the **week after** the test week, with no times. "Save" | The day is under "Dates I can't serve" | |
| 5.2 | Test Member C | In "Say it in your own words", write that they can't come on the Thursday of that same week, with its date. "Send" | "Reading…", then "Is this right?" with that date | |
| 5.3 | Test Member C | "Yes, save it" | The day is in the list too. If no date is found, or the answer takes too long, the form opens and the text is still there: write that in the result | |
| 5.4 | Synthetic Supervisor, computer | In that week, add a shift on Wednesday, from 08:00 to 20:00, with one "Crew member" | *Test Member C* is in the list that says how many "can't come", with "Said they can't come during this shift." and nothing about why. *Test Member A* and *B* can be assigned | |
| 5.5 | Synthetic Supervisor | "Edit times and places", then "Delete shift". The page asks "Delete this shift?": press "Delete shift" again. Do not publish | The shift is gone | |

## Other checks

| # | What is new | Do | Expect | Result |
|---|---|---|---|---|
| 6.1 | Minimum rest (SCRUM-160) | Synthetic Supervisor: in a week with no shifts, add a shift on Tuesday 08:00 to 20:00 and assign *Test Member A*. Add another on Wednesday 08:00 to 20:00. Then "Discard changes" (on a phone, "Discard"), and "Discard" | *Test Member A* is not offered on Wednesday: 12 h of rest, and 24 h are needed. "Discard changes" asks first, "Discard 2 changes?", and the week is empty again (SCRUM-221) | |
| 6.2 | Volunteers under 12 h (SCRUM-179) | The same, with a shift from 08:00 to 16:00 | *Synthetic Member* is offered. Delete the shift | |
| 6.3 | Supervisor approval (SCRUM-74) | *Synthetic Admin*: "Settings", turn on "Supervisor can approve swaps and covers", "Save changes". *Test Member A* can't come on Friday, and *Test Member C* accepts | *Test Member C* reads "Waiting for the supervisor." *Synthetic Supervisor* gets "Approve cover?" | |
| 6.4 | Supervisor approval | *Synthetic Supervisor*: "Approve". *Synthetic Admin*: turn the setting off again | "Approved.", and *Test Member C* gets "Cover approved" | |
| 6.5 | Hour limits (SCRUM-177) | *Synthetic Admin*: "Settings", change one limit, "Save changes" | "Saved.", and the change under "Changes", with who made it. Put the value back | |
| 6.6 | Extra hours (SCRUM-84) | *Test Member B*: "Extra hours", "Register call-out", from three hours ago to two hours ago, with a reason, "Register" | "Waiting for approval" | |
| 6.7 | Extra hours | *Synthetic Supervisor*: open the bell and the notification, then "Approve" | "Extra hours to approve" opens the page. The member then reads "Approved" | |
| 6.8 | Cover balance (SCRUM-82) | *Test Member C*: "My Shifts", below the week | "Covers given", with one for each cover that they took in this test | |
| 6.9 | Installed app | On the phone, open the account menu and "Install Escala", if it is there. On an iPhone, "Share" and "Add to Home Screen" in Safari. Open the app from the home screen | The icon is the one of Escala, and the app opens without the bar of the browser | |
| 6.10 | A wide screen in Safari (SCRUM-182, #197) | On a Mac or an iPad, if there is one: *Test Member A* signs in for the first time on that device, and opens the test week | The shifts are there, and open. No automated test sees this error, because they run in Chromium | |
| 6.11 | Someone who was asked is put on the shift (SCRUM-221) | *Test Member B*, in the shift of Tuesday: "I can't come", twice. *Synthetic Supervisor*: open that shift, "Assign" on *Test Member A*, and publish the week | *Test Member B* reads "You said you can't come." *Test Member A* opens the bell: "Can you cover a shift?" now says "You are on this shift.", with no "Yes, I can" | |
| 6.12 | The others who were asked (SCRUM-205) | After 6.11, *Test Member C* opens the bell | "Shift covered", and the question about the Tuesday says "Already covered.", with no "Yes, I can" | |
| 6.13 | A swap whose shift changed (SCRUM-206) | *Test Member C*, in the shift of Sunday: "Ask to swap", and ask whoever is on the Tuesday. *Synthetic Supervisor*, in the shift of Sunday: "Edit times and places", end at 19:00, and publish the week | Both members get "Swap can't be done", with "One of the two shifts changed, so the swap did not go ahead." *Test Member C* opens it, and has the button "Ask someone else" | |
| 6.14 | Minimum rest in Settings (SCRUM-203) | *Synthetic Admin*: "Settings", in "Minimum rest" change "Required after 12 h or more, day shift" from 24 to 11, "Save changes". *Synthetic Supervisor*: do 6.1 again. *Synthetic Admin*: put the 24 back, "Save changes" | *Test Member A* is offered on Wednesday. "Changes" shows both changes, with who made them | |
| 6.15 | A swap that the rules refuse (SCRUM-219) | After 6.4 and 6.11. *Test Member A*: "When I can't", "Pick the dates myself", the Friday of the test week, "Save". *Test Member C*, in the shift of that Friday: "Ask to swap", and ask *Test Member A*, who has the Tuesday. *Test Member A*: "Accept" | *Test Member A* reads "This swap can't be done. Unavailable then." *Test Member C* gets "Swap can't be done", with "one of you can't take the other's shift". They open it, and have the button "Ask someone else" | |
| 6.16 | Clear the notifications (SCRUM-228) | *Test Member C* opens the bell. Under "Earlier", press the X beside one notification, then "Undo". Then "Clear all", and "Undo" again | It goes away and comes back. "Clear all" empties "Earlier", and what needs an answer stays. After "Undo" they are all there | |
| 6.17 | A limit that changes while a swap waits for the supervisor (SCRUM-229) | *Synthetic Admin*: turn on the supervisor approval, as in 6.3, "Save changes". *Test Member C*, in the shift of Sunday: "Ask to swap", and ask *Test Member A*, who has the Tuesday. *Test Member A*: "Accept". *Synthetic Admin*: in "Hour limits", take 2 from the weekly hours of "Professionals", "Save changes". *Synthetic Supervisor*: open the bell, "Approve", and a few seconds later "Approve" again. *Synthetic Admin*: put both values back | The first time, "Escala is checking both members again. Try again in a moment." The second time, "Approved.", and the two shifts change hands | |
| 6.18 | A slow network (SCRUM-221) | On the computer, in Chrome: F12, "Network", and the slowest network of its list. *Test Member A*: "Weekly Schedule", then "Previous week" until a week that is over | "Loading…" until the week is there, and only then "Past week · can't be changed" | |
| 6.19 | A slow network, for the supervisor (SCRUM-230) | On the computer, with the slowest network of the list, as in 6.18. *Synthetic Supervisor*: in a week with no shift, do 1.3 and wait. "Assign" on *Test Member A*, and publish the week. At the end, choose "No throttling" | How many "can come", and not "Couldn't check who can come." Then the week says "Published" | |
| 6.20 | Who else approves (SCRUM-203) | After 6.17. *Synthetic Admin*: turn on the supervisor approval, "Add role", "Admin", "Save changes". *Test Member C*, in the shift of Tuesday: "I can't come", twice. *Test Member A*, in the bell: "Yes, I can". *Synthetic Admin*: open the bell, "Approve". Then take the role out, turn the approval off, and "Save changes" | *Test Member A* reads "Waiting for the supervisor." *Synthetic Admin* gets "Approve cover?" too, and then "Approved." The shift of Tuesday is of *Test Member A* | |
| 6.21 | Assign someone directly (SCRUM-86) | After 6.20. *Test Member A*, in the shift of Tuesday: "I can't come", twice. Nobody answers the question, for 30 minutes. *Synthetic Supervisor*: open the bell, "Assign directly". Choose a test member who can be chosen, and press "Assign" with no reason. Then write a reason, and "Assign" | The supervisor gets "Nobody has covered yet". With no reason, there is an error under "Reason" and nothing is assigned. Then "… was assigned, and was told with your reason." The shift shows "Exceptional" and the reason. The member gets "You were assigned to a shift", with the reason | |
| 6.22 | Portuguese or English (SCRUM-199) | *Test Member A*: "When I can't", "Pick the dates myself", and choose a day. Do not save. In the account menu choose "Português". Then choose "English" again | The page changes to Portuguese at once, and the day is still there. Then it is in English again | |

## At the end

| # | Do | Expect | Result |
|---|---|---|---|
| 7.1 | Check the queues again, as in 0.3 | The same numbers as in 0.3 | |
| 7.2 | Grafana, *Escala - operations*, for the time of the test. It adds up all the environments | No `5xx` share, and no rows left in the outbox. If there are, ask Diogo Costa from which environment | |
| 7.3 | Ask Diogo Costa for `kubectl -n escala-dev get pods` | No restarts since the Sync. Look at `elegibilidade-worker` first: with AI on it is the one closest to its memory limit | |
| 7.4 | Repeat 0.2 | The same commit. If it changed, the tests do not count for the release: do the five journeys again on the new one | |

**Result of the five principal journeys:** [TODO: the tester, on dev]
