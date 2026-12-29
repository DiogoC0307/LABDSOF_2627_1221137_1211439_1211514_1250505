# QA checklist — vX.Y.Z

The hand tests of the release candidate on qa, before it goes to prod (SCRUM-198, AC2). The [release notes](final-release-draft.md) say how to install the candidate.

- **The five [principal journeys](#principal-journeys) must pass** before the release goes to prod.
- The [other checks](#other-checks) cover what else is new. Do them if there is time.
- Write `Pass`, or what you saw, in the empty **Result** column. If a step fails, open a Jira Bug and write its key.

| Field | Value |
|---|---|
| Candidate (`X.Y.Z-rc.<n>`) | |
| Date and time (UTC) | |
| Tester | |
| Phone and browser | |
| Is #168 in the candidate? | |

> **ℹ️ Where the texts come from.** The words in quotes are the ones on the screen in `main` at `a17f498` (2026-12-28), read in the code. This list has not been run from start to end yet. Pull requests #166, #167, #169, #173, #175, #178 and #180 change some screens: if they enter the release, read these steps again. [TODO: update after the cut, Diogo Pereira]

## Before you start

You need a computer, for the supervisor and the admin, and a phone, for the members. Use synthetic names only.

| # | Do | Expect | Result |
|---|---|---|---|
| 0.1 | Open `https://escala-qa.duckdns.org/api/actuator/health` | `{"status":"UP"}`. It answered `503` on 2026-12-29 | |
| 0.2 | `git fetch origin && git log -n 1 origin/deploy/qa` | The candidate under test, `X.Y.Z-rc.<n>` | |
| 0.3 | Ask Diogo Costa for the queues: `kubectl -n escala-qa exec rabbitmq-0 -- rabbitmqctl list_queues -q name messages` | Every DLQ at 0 | |
| 0.4 | Open `https://escala-qa.duckdns.org` on the computer. Under "Who are you?" choose *Synthetic Admin* | The Schedule opens. The menu has "Members" and "Settings" | |
| 0.5 | "Settings": look at "Supervisor approves swaps and covers" | It is off. If it is on, turn it off and "Save changes" | |
| 0.6 | "Members", "Register". Name *QA Member A*, "Professional", "Crew member", "Active roster", and tick "Within the age limit". "Save member" | The member is in the list | |
| 0.7 | The same for *QA Member B* and *QA Member C* | The three are in the list | |

Why three new members: the seeded *Synthetic Member* is a volunteer, so the rules refuse them on a 12 h shift.

> **ℹ️ On Docker Compose, a command does steps 0.6 and 0.7.** #183 adds `docker compose -f tools/demo-data/compose.yaml run --rm demo-data`. It registers *Demo Member A*, *B* and *C*, with the same data as the three members above, and nine more. It also publishes next week and prepares the week after it, so do journey 1 in the week after those two. **On qa, the members and the shifts are made by hand.** [TODO: decide if the command may be used on qa, Diogo Pereira and Diogo Costa]

## Principal journeys

Do them in this order, on the same week. **Do not publish that week again after journey 3 starts.** If #168 is not in the candidate, a second publish undoes the swap and the cover (SCRUM-202).

### 1. Publish a week

| # | Who | Do | Expect | Result |
|---|---|---|---|---|
| 1.1 | Synthetic Supervisor, computer | Sign in | The Schedule opens, with a line "Fire risk: … Source: IPMA" | |
| 1.2 | Synthetic Supervisor | "Next week", until a week that starts at least 3 days from today and says "No shifts yet" | The dates of that week, and "No shifts yet" | |
| 1.3 | Synthetic Supervisor | Add a shift on Tuesday, from 08:00 to 20:00, with one "Crew member". "Create shift" | "Shift details" opens. After "Checking who can come…", *QA Member A*, *B* and *C* can be assigned. *Synthetic Member* cannot | |
| 1.4 | Synthetic Supervisor | "Assign" on *QA Member A* | The member is on the shift, and the shift says "1 of 1 firefighter" and "Full" | |
| 1.5 | Synthetic Supervisor | The same on Friday with *QA Member B*, and on Sunday with *QA Member A* | Three full shifts | |
| 1.6 | Synthetic Supervisor | "Publish schedule", then "Publish" | "Publishing · checking members", then "Published" | |

### 2. See the week on the phone

| # | Who | Do | Expect | Result |
|---|---|---|---|---|
| 2.1 | QA Member A, phone | Open `https://escala-qa.duckdns.org` and sign in | The Schedule opens on "My Shifts", with the menu at the bottom of the screen | |
| 2.2 | QA Member A | Open the bell | "Schedule published", and "You are on 2 shifts." | |
| 2.3 | QA Member A | Go to the week | The shifts of Tuesday and Sunday, each with "You · Crew member", and no other | |
| 2.4 | QA Member A | "Weekly Schedule" | The three shifts of the week | |
| 2.5 | QA Member A | Open the shift of Tuesday | The day, 08:00 to 20:00, "Crew member", their name, and the buttons "I'm coming", "I can't come" and "Ask to swap" | |
| 2.6 | QA Member A | Read every screen of this journey again | Nothing is cut, and nothing scrolls sideways | |

### 3. Swap a shift

| # | Who | Do | Expect | Result |
|---|---|---|---|---|
| 3.1 | QA Member A, phone | In the shift of Tuesday, "Ask to swap" | "Swap a shift", with the Friday shift of *QA Member B* in the list | |
| 3.2 | QA Member A | Ask *QA Member B* | "Asked. They'll see both shifts in their notifications." | |
| 3.3 | QA Member B, phone | Sign in and open the bell | "Can you swap shifts?", with both shifts | |
| 3.4 | QA Member B | "Accept" | After the check of both members, "Swap done." | |
| 3.5 | QA Member B | "My Shifts", in the week | Tuesday, and no longer Friday | |
| 3.6 | QA Member A | Sign in and open the bell, then "My Shifts" | "Swap done" in the bell. Friday and Sunday in the week | |

### 4. Cover a shift

| # | Who | Do | Expect | Result |
|---|---|---|---|---|
| 4.1 | QA Member A, phone | "Weekly Schedule". Open the shift of Sunday, "I can't come" | "Nobody yet.", and the shift shows "0 of 1 firefighter" | |
| 4.2 | Synthetic Supervisor, computer | Open the bell | "A slot is open", with the function and the shift | |
| 4.3 | QA Member C, phone | Sign in and open the bell. The question can take up to a minute | "Can you cover a shift?", with "Crew member" and the Sunday | |
| 4.4 | QA Member C | "Accept" | "You are covering this shift." | |
| 4.5 | QA Member C | "My Shifts", in the week | The shift of Sunday | |
| 4.6 | QA Member C | Open the shift, "I'm coming" | The shift says "Presence: COMING", and "I'm coming" goes away | |
| 4.7 | QA Member B, phone | Open the bell | The same question, now with "Already covered." | |
| 4.8 | Synthetic Supervisor | Open the bell, then the week | "Shift covered", and *QA Member C* on the shift of Sunday | |

### 5. Say when I can't

| # | Who | Do | Expect | Result |
|---|---|---|---|---|
| 5.1 | QA Member C, phone | "When I can't", "Pick the dates myself". Choose the Wednesday of the **week after** the test week, with no times. "Save" | The day is under "Dates I can't serve" | |
| 5.2 | QA Member C | In "Say it in your own words", write that they can't come on the Thursday of that same week, with its date. "Send" | "Reading…", then "Is this right?" with that date | |
| 5.3 | QA Member C | "Yes, save it" | The day is in the list too. If no date is found, or the answer takes too long, the form opens and the text is still there: write that in the result | |
| 5.4 | Synthetic Supervisor, computer | In that week, add a shift on Wednesday, from 08:00 to 20:00, with one "Crew member" | *QA Member C* is under "Can't come during this shift", without a reason, and cannot be assigned. *QA Member A* and *B* can | |
| 5.5 | Synthetic Supervisor | "Delete", then "Delete shift". Do not publish | The shift is gone | |

## Other checks

| # | What is new | Do | Expect | Result |
|---|---|---|---|---|
| 6.1 | Minimum rest (SCRUM-160) | Synthetic Supervisor: in a week with no shifts, add a shift on Tuesday 08:00 to 20:00 and assign *QA Member A*. Add another on Wednesday 08:00 to 20:00 | *QA Member A* is not offered on Wednesday: 12 h of rest, and 24 h are needed. Delete both shifts | |
| 6.2 | Volunteers under 12 h (SCRUM-179) | The same, with a shift from 08:00 to 16:00 | *Synthetic Member* is offered. Delete the shift | |
| 6.3 | Supervisor approval (SCRUM-74) | *Synthetic Admin*: "Settings", turn on "Supervisor approves swaps and covers", "Save changes". *QA Member A* can't come on Friday, and *QA Member C* accepts | *QA Member C* reads "Waiting for the supervisor." *Synthetic Supervisor* gets "Approve cover?" | |
| 6.4 | Supervisor approval | *Synthetic Supervisor*: "Approve". *Synthetic Admin*: turn the setting off again | "Approved.", and *QA Member C* gets "Cover approved" | |
| 6.5 | Hour limits (SCRUM-177) | *Synthetic Admin*: "Settings", change one limit, "Save changes", then "History" | "Saved.", and the change in the history, with who made it. Put the value back | |
| 6.6 | Extra hours (SCRUM-84) | *QA Member B*: "Extra hours", "Register call-out", from three hours ago to two hours ago, with a reason, "Register" | "Waiting for approval" | |
| 6.7 | Extra hours | *Synthetic Supervisor*: open the bell and the notification, then "Approve" | "Extra hours to approve" opens the page. The member then reads "Approved" | |
| 6.8 | Cover balance (SCRUM-82) | *QA Member C*: "My Shifts", below the week | "Covers given", with one for each cover that they took in this test | |
| 6.9 | Installed app | On the phone, open the account menu and "Install Escala", if it is there. Open the app from the home screen | It opens without the bar of the browser | |

## At the end

| # | Do | Expect | Result |
|---|---|---|---|
| 7.1 | Check the queues again, as in 0.3 | Every DLQ at 0 | |
| 7.2 | Grafana, *Escala - operations*, for qa and the time of the test | No `5xx` share, and no rows left in the outbox | |
| 7.3 | Ask Diogo Costa for `kubectl -n escala-qa get pods` | No restarts since the installation. Look at `elegibilidade-worker` first | |

**Result of the five principal journeys:** [TODO: the tester, on qa]
