# Test checklist — vX.Y.Z

The hand tests of the final release, done **on dev** before it goes to prod (SCRUM-198, AC2). This version [does not go through qa](final-release-draft.md#this-version-does-not-go-through-qa). The release notes say [when to run this list](final-release-draft.md#2-test-on-dev).

- **The five [principal journeys](#principal-journeys) must pass** before the release branch is created.
- The [other checks](#other-checks) cover what else is new. Do them if there is time.
- Write `Pass`, or what you saw, in the empty **Result** column. If a step fails, open a Jira Bug and write its key.

| Field | Value |
|---|---|
| Tested commit of `main` | |
| Date and time (UTC) | |
| Tester | |
| Phone and browser | |
| Is #168 in that commit? | |

> **ℹ️ Where the texts come from.** The words in quotes are the ones on the screen in `main` at `a17f498` (2026-12-28), read in the code. This list has not been run from start to end yet. #165 was merged after that: it adds a part to "Settings" and a box to "Members", and changes no step. Pull requests #166, #167, #169, #173, #175, #178, #180, #184, #186 and #188 change some screens: if they enter the release, read these steps again. The two texts that #184 changes, in 3.2 and 4.2, are here both ways. #186 and #188 change no text that is quoted here. [TODO: update before the tests, Diogo Pereira]

## Before you start

You need a computer, for the supervisor and the admin, and a phone, for the members. Use synthetic names only.

**dev already has data** from earlier tests: members, published weeks, unavailability and settings. Leave it there. Nobody empties dev for this list.

- **Do not change or delete what you did not create.** Use only the three members of steps 0.6 and 0.7, and weeks that say "No shifts yet".
- **Settings are the same for everyone.** Write down the value you find before you change one (0.5, 6.3 and 6.5), and put it back.
- **You will see other members** in the list of who can be assigned. Ignore them. In journey 4, every free and qualified member of dev is asked to cover, and the first one to accept gets the shift: answer only as *Test Member C*.
- **If the names of 0.6 and 0.7 are already there**, from an earlier run, add the date to the new ones, for example *Test Member A 31-12*. The app accepts two members with the same name, and then nobody can tell them apart.
- **Tell the team before you start.** While the list runs, nobody merges into `main`, clicks Sync on `escala-dev` or uses dev for something else.
- **At the end, leave the three members and the week there.** The app cannot delete a member.

| # | Do | Expect | Result |
|---|---|---|---|
| 0.1 | Open `https://escala-dev.duckdns.org/api/actuator/health` | `{"status":"UP"}` | |
| 0.2 | `git fetch origin && git log -n 1 origin/deploy/dev`. Then open `escala-dev` in Argo CD | The first shows the tested commit. Argo CD says *Synced* and *Healthy*. Automatic sync is off, so without a Sync dev still runs an older commit | |
| 0.3 | Ask Diogo Costa for the queues: `kubectl -n escala-dev exec rabbitmq-0 -- rabbitmqctl list_queues -q name messages` | Every DLQ at 0. If one has old messages, write down how many | |
| 0.4 | Open `https://escala-dev.duckdns.org` on the computer. Under "Who are you?" choose *Synthetic Admin* | The Schedule opens. The menu has "Members" and "Settings" | |
| 0.5 | "Settings": look at "Supervisor approves swaps and covers" | It is off. If it is on, turn it off and "Save changes" | |
| 0.6 | "Members", "Register". Name *Test Member A*, "Professional", "Crew member", "Active roster", and tick "Within the age limit". "Save member" | The member is in the list | |
| 0.7 | The same for *Test Member B* and *Test Member C* | The three are in the list | |

Why three new members: the seeded *Synthetic Member* is a volunteer, so the rules refuse them on a 12 h shift.

> **ℹ️ On Docker Compose, a command does steps 0.6 and 0.7.** #183 adds `docker compose -f tools/demo-data/compose.yaml run --rm demo-data`. It registers *Alfa Demo*, *Bravo Demo* and *Charlie Demo*, with the same data as the three members above, and nine more. It also publishes this week, from today on, and next week, and prepares the week after them, so do journey 1 in the week after those three. **On dev, the members and the shifts are made by hand.** [TODO: decide if the command may be used on dev, Diogo Pereira and Diogo Costa]

## Principal journeys

Do them in this order, on the same week. **Do not publish that week again after journey 3 starts.** If #168 is not in the tested commit, a second publish undoes the swap and the cover (SCRUM-202).

### 1. Publish a week

| # | Who | Do | Expect | Result |
|---|---|---|---|---|
| 1.1 | Synthetic Supervisor, computer | Sign in | The Schedule opens, with a line "Fire risk: … Source: IPMA" | |
| 1.2 | Synthetic Supervisor | "Next week", until a week that starts at least 3 days from today and says "No shifts yet" | The dates of that week, and "No shifts yet" | |
| 1.3 | Synthetic Supervisor | Add a shift on Tuesday, from 08:00 to 20:00, with one "Crew member". "Create shift" | "Shift details" opens. After "Checking who can come…", *Test Member A*, *B* and *C* can be assigned. *Synthetic Member* cannot | |
| 1.4 | Synthetic Supervisor | "Assign" on *Test Member A* | The member is on the shift, and the shift says "1 of 1 firefighter" and "Full" | |
| 1.5 | Synthetic Supervisor | The same on Friday with *Test Member B*, and on Sunday with *Test Member A* | Three full shifts | |
| 1.6 | Synthetic Supervisor | "Publish schedule", then "Publish" | "Publishing · checking members", then "Published" | |

### 2. See the week on the phone

| # | Who | Do | Expect | Result |
|---|---|---|---|---|
| 2.1 | Test Member A, phone | Open `https://escala-dev.duckdns.org` and sign in | The Schedule opens on "My Shifts", with the menu at the bottom of the screen | |
| 2.2 | Test Member A | Open the bell | "Schedule published", and "You are on 2 shifts." | |
| 2.3 | Test Member A | Go to the week | The shifts of Tuesday and Sunday, each with "You · Crew member", and no other | |
| 2.4 | Test Member A | "Weekly Schedule" | The three shifts of the week | |
| 2.5 | Test Member A | Open the shift of Tuesday | The day, 08:00 to 20:00, "Crew member", their name, and the buttons "I'm coming", "I can't come" and "Ask to swap" | |
| 2.6 | Test Member A | Read every screen of this journey again | Nothing is cut, and nothing scrolls sideways | |

### 3. Swap a shift

| # | Who | Do | Expect | Result |
|---|---|---|---|---|
| 3.1 | Test Member A, phone | In the shift of Tuesday, "Ask to swap" | "Swap a shift", with the Friday shift of *Test Member B* in the list | |
| 3.2 | Test Member A | Ask *Test Member B* | "Asked. They'll see both shifts in their notifications." If #184 is in the tested commit: "Asked Test Member B. They'll see both shifts in their notifications. You keep your shift until the swap is done." | |
| 3.3 | Test Member B, phone | Sign in and open the bell | "Can you swap shifts?", with both shifts | |
| 3.4 | Test Member B | "Accept" | After the check of both members, "Swap done." | |
| 3.5 | Test Member B | "My Shifts", in the week | Tuesday, and no longer Friday | |
| 3.6 | Test Member A | Sign in and open the bell, then "My Shifts" | "Swap done" in the bell. Friday and Sunday in the week | |

### 4. Cover a shift

| # | Who | Do | Expect | Result |
|---|---|---|---|---|
| 4.1 | Test Member A, phone | "Weekly Schedule". Open the shift of Sunday, "I can't come" | "Nobody yet.", and the shift shows "0 of 1 firefighter" | |
| 4.2 | Synthetic Supervisor, computer | Open the bell | "A slot is open", with the function and the shift. If #184 is in the tested commit: "A place is open" | |
| 4.3 | Test Member C, phone | Sign in and open the bell. The question can take up to a minute | "Can you cover a shift?", with "Crew member" and the Sunday | |
| 4.4 | Test Member C | "Accept" | "You are covering this shift." | |
| 4.5 | Test Member C | "My Shifts", in the week | The shift of Sunday | |
| 4.6 | Test Member C | Open the shift, "I'm coming" | The shift says "Presence: COMING", and "I'm coming" goes away | |
| 4.7 | Test Member B, phone | Open the bell | The same question, now with "Already covered." | |
| 4.8 | Synthetic Supervisor | Open the bell, then the week | "Shift covered", and *Test Member C* on the shift of Sunday | |

### 5. Say when I can't

| # | Who | Do | Expect | Result |
|---|---|---|---|---|
| 5.1 | Test Member C, phone | "When I can't", "Pick the dates myself". Choose the Wednesday of the **week after** the test week, with no times. "Save" | The day is under "Dates I can't serve" | |
| 5.2 | Test Member C | In "Say it in your own words", write that they can't come on the Thursday of that same week, with its date. "Send" | "Reading…", then "Is this right?" with that date | |
| 5.3 | Test Member C | "Yes, save it" | The day is in the list too. If no date is found, or the answer takes too long, the form opens and the text is still there: write that in the result | |
| 5.4 | Synthetic Supervisor, computer | In that week, add a shift on Wednesday, from 08:00 to 20:00, with one "Crew member" | *Test Member C* is under "Can't come during this shift", without a reason, and cannot be assigned. *Test Member A* and *B* can | |
| 5.5 | Synthetic Supervisor | "Delete", then "Delete shift". Do not publish | The shift is gone | |

## Other checks

| # | What is new | Do | Expect | Result |
|---|---|---|---|---|
| 6.1 | Minimum rest (SCRUM-160) | Synthetic Supervisor: in a week with no shifts, add a shift on Tuesday 08:00 to 20:00 and assign *Test Member A*. Add another on Wednesday 08:00 to 20:00 | *Test Member A* is not offered on Wednesday: 12 h of rest, and 24 h are needed. Delete both shifts | |
| 6.2 | Volunteers under 12 h (SCRUM-179) | The same, with a shift from 08:00 to 16:00 | *Synthetic Member* is offered. Delete the shift | |
| 6.3 | Supervisor approval (SCRUM-74) | *Synthetic Admin*: "Settings", turn on "Supervisor approves swaps and covers", "Save changes". *Test Member A* can't come on Friday, and *Test Member C* accepts | *Test Member C* reads "Waiting for the supervisor." *Synthetic Supervisor* gets "Approve cover?" | |
| 6.4 | Supervisor approval | *Synthetic Supervisor*: "Approve". *Synthetic Admin*: turn the setting off again | "Approved.", and *Test Member C* gets "Cover approved" | |
| 6.5 | Hour limits (SCRUM-177) | *Synthetic Admin*: "Settings", change one limit, "Save changes", then "History" | "Saved.", and the change in the history, with who made it. Put the value back | |
| 6.6 | Extra hours (SCRUM-84) | *Test Member B*: "Extra hours", "Register call-out", from three hours ago to two hours ago, with a reason, "Register" | "Waiting for approval" | |
| 6.7 | Extra hours | *Synthetic Supervisor*: open the bell and the notification, then "Approve" | "Extra hours to approve" opens the page. The member then reads "Approved" | |
| 6.8 | Cover balance (SCRUM-82) | *Test Member C*: "My Shifts", below the week | "Covers given", with one for each cover that they took in this test | |
| 6.9 | Installed app | On the phone, open the account menu and "Install Escala", if it is there. Open the app from the home screen | It opens without the bar of the browser | |

## At the end

| # | Do | Expect | Result |
|---|---|---|---|
| 7.1 | Check the queues again, as in 0.3 | The same numbers as in 0.3 | |
| 7.2 | Grafana, *Escala - operations*, for the time of the test. It adds up all the environments | No `5xx` share, and no rows left in the outbox. If there are, ask Diogo Costa from which environment | |
| 7.3 | Ask Diogo Costa for `kubectl -n escala-dev get pods` | No restarts since the Sync. Look at `elegibilidade-worker` first: with AI on it is the one closest to its memory limit | |
| 7.4 | Repeat 0.2 | The same commit. If it changed, the tests do not count for the release: do the five journeys again on the new one | |

**Result of the five principal journeys:** [TODO: the tester, on dev]
