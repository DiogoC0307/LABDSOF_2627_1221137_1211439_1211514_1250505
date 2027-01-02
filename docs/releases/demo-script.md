# Demo script — final release

The script of the Sprint 3 technical demonstration (SCRUM-198, AC4). It shows the principal journey, one degraded mode, the dashboard and the pipeline.

| Field | Value |
|---|---|
| Date, place and time allowed | [TODO: Diogo Pereira] |
| Version shown | `v0.6.0` |
| Environment of parts 1, 3 and 4 | prod [TODO: confirm, Diogo Pereira] |
| Environment of part 2 | Docker Compose on a laptop |
| Rehearsed on | [TODO: date, and who was there] |

## Plan

The times are a proposal, for 12 minutes. [TODO: correct them after the rehearsal]

On 2026-12-30 an AI followed parts 1 and 2 in a browser, on Docker Compose, from an empty database: once with `main` at `3ae7055`, once with #191, #196 and #199 too, and once with #193 and #201 to #206 as well. Every step works in the three. Without anyone talking, part 1 took 8 seconds with a reload before each bell, 77 seconds waiting for it, and 87 seconds with little signal on the phones; part 2 took 11 to 13 seconds, and 10 of them are the wait of step 2.2. **It does not count as the rehearsal of the team.** An AI also followed part 3 on Docker Compose, right after part 1, and checked that the pages of part 4 exist. Not tried: Grafana on the VM, and anything on prod, which answered `503` that evening.

| Part | What it shows | Time | Who shows it | Plan B |
|---|---|---|---|---|
| Opening | The problem, and who uses Escala | 0:30 | [TODO] | Not needed |
| [1. Principal journey](#1-principal-journey) | Publish a week, see it on the phone, swap, cover, unavailability | 5:00 | [TODO: one supervisor and one or two members] | Recording of the rehearsal [TODO: link] |
| [2. Degraded mode](#2-degraded-mode-ai-down) | The AI does not answer, and the member still finishes | 2:30 | [TODO] | Recording [TODO: link]. Screenshots [03](../operations/rehearsals/2026-12-26-ai-down/03-slow-reading.png), [05](../operations/rehearsals/2026-12-26-ai-down/05-no-answer-form.png) and [06](../operations/rehearsals/2026-12-26-ai-down/06-no-answer-saved.png) |
| [3. Dashboard](#3-dashboard) | What just happened, in numbers | 2:00 | [TODO] | Recording [TODO: link]. Screenshot [09](../operations/rehearsals/2026-12-26-ai-down/09-grafana-operations.png) |
| [4. Pipeline](#4-pipeline) | From a pull request to prod | 2:00 | [TODO] | Recording [TODO: link] |

> **ℹ️ Publish once, at step 1.2.** If the week is published again, the covers and swaps already accepted are kept (SCRUM-202, #168).

**Record every part at the rehearsal**, on the version that will be shown. The only video in the repository, [`showcase-sprint2-v2.mp4`](../deliveries/sprint-2/showcase-sprint2-v2.mp4), is from Sprint 2: it has the old look and no swaps, so it is not a plan B for part 1.

## Before the demonstration

### The day before

- [ ] The release is on prod and `/api/actuator/health` answers `200`
- [ ] The five principal journeys of the [test checklist](qa-checklist.md) passed on dev
- [ ] The synthetic admin registered *Alfa Demo*, *Bravo Demo* and *Charlie Demo*: professional, "Crew member", "Active roster", "Within the age limit"
- [ ] *Synthetic Supervisor* prepared the week, **without publishing it**. It starts at least 3 days after the demonstration, and every shift is from 08:00 to 20:00 with one crew member:
  - Tuesday: *Alfa Demo*
  - Friday: *Bravo Demo*
  - Sunday: nobody yet

  On Docker Compose, the command of #183 registers these three members and prepares this same week: `docker compose -f tools/demo-data/compose.yaml run --rm demo-data`. On dev and prod they are made by hand. [TODO: decide if the command may be used on dev, Diogo Pereira]
- [ ] "Supervisor can approve swaps and covers" is off in Settings
- [ ] Settings shows under "Minimum rest" 11 for volunteers, and 11, 24, 48 and 72 for professionals, and 12 in "Maximum shift hours"
- [ ] The whole script was rehearsed with a clock, and every part was recorded
- [ ] The images of Docker Compose are built on the laptop: `docker compose build`
- [ ] The browsers are in English (UK). In English (US) the form shows 9 January as 01/09/2027, and in Portuguese the free text is underlined in red

### On the day, on the laptop

In this order. With the images already built, steps 1 to 3 take less than a minute.

1. Start from zero: `docker compose down -v`. It deletes **everything** in the Escala of the laptop.
2. Start Escala with AI on: `AI_ENABLED=true docker compose up -d --wait`. In PowerShell, `$env:AI_ENABLED = "true"` first, then `docker compose up -d --wait`.
3. Run the command of #183: `docker compose -f tools/demo-data/compose.yaml run --rm demo-data`. Run it on the day, after 04:00: a place opens only when its member was asked at least 4 hours before the shift.
4. Sign in only after the command has run. After a start from zero, Alfa, Bravo and Charlie have to sign in again. Every bell must say "You're all caught up".
5. As *Synthetic Supervisor*, go to the prepared week: the arrow "Next week", twice.
6. If part 1 is shown or recorded on this laptop, do it now. It needs the worker.
7. Only then pause the worker, for [part 2](#2-degraded-mode-ai-down).

- **Why on the day:** 4 hours before a shift, Escala opens the place of whoever was asked in time and did not answer, and asks others to cover it. An Escala filled the day before has questions in the bells that are not part of this script. On a Wednesday or a Saturday, the places of the night shift open at 16:00, and the bell of the supervisor says so (read in the code, not seen): finish before that.
- **Start Escala between 09:40 and 12:30, and finish part 1 before 14:30.** IPMA published its file at 09:35 on 2026-12-29, 2026-12-30 and 2026-12-31. **It does not always do it, so look at the screen first:** on 2027-01-01 no file had come by 10:50, and the warning was on the screen. Escala shows a warning on the page of the supervisor when its last good reading is more than 3 hours old. Started before 09:35 or after 12:35, it can show the warning from the start: on 2026-12-30, started at 13:14, it did. Started in between, the warning comes between 14:35 and 15:35 (read in the code, not seen).
- **On prod, if it has been on since before 09:35,** the page has no warning from 10:35 at the latest until 14:35 at the earliest (read in the code; on dev it went away at 10:00 on 2026-12-30).
- **To see step 1.6 as on prod,** start Escala with `AI_ENABLED=false` for part 1, and change it to `true` before part 2. The change takes 13 to 18 seconds, and everyone stays signed in.

### 30 minutes before

- [ ] **Before anything else, on every device and browser profile: Escala is in English**, as this script is. Escala opens in Portuguese on a device in Portuguese: in the account menu, choose "English". The choice stays on that device, also after "Sign out"
- [ ] The computer has *Synthetic Supervisor* signed in, on the prepared week
- [ ] One phone per member, or one browser profile per member at phone size: *Alfa Demo*, *Bravo Demo* and *Charlie Demo* signed in
- [ ] The phone is shown on the big screen
- [ ] Compose runs on the laptop of part 2, with AI on (see [below](#2-degraded-mode-ai-down))
- [ ] Grafana and GitHub are open and signed in. No password on the big screen
- [ ] The recordings are on the laptop, not only online

## 1. Principal journey

The bell looks for news every 30 seconds. Reload the page rather than wait.

| Step | Time | Who | Do | Say |
|---|---|---|---|---|
| 1.1 | 1:00 | Supervisor | Open the shift of Sunday. Wait for "can come" ("3 can come" with the data of the command). Scroll the panel: "5 can't come" shows the reasons. Scroll back, and press "Assign" beside *Alfa Demo* | The worker checks every member against the rules: hours, rest, licence, unavailability |
| 1.2 | 0:30 | Supervisor | "Publish schedule", then "Publish". Wait for "Published". Not "Discard changes", beside it. If you press it, the page asks first: "Keep editing" | The week is checked again before anyone sees it |
| 1.3 | 0:45 | Alfa, phone | Reload, open the bell and press "Schedule published": the week opens in "My Shifts" | The member has the week in the pocket, and no list to look through |
| 1.4 | 1:00 | Alfa and Bravo | Alfa opens the shift of Tuesday, "Ask to swap", and scrolls to the end of the list: "Ask Bravo Demo", the last one, with the Friday of this week. Bravo reloads, opens the bell, "Swap with Alfa Demo?", and presses "Accept". Wait for "Swap done." | Both members are checked for the shift they take. Nobody calls the supervisor |
| 1.5 | 1:00 | Alfa and Charlie | Alfa closes the shift, opens the one of Sunday, and presses "I can't come", twice: the page asks first. Charlie reloads, opens the bell, and in "Can you cover a shift?", with the date of this Sunday, presses "Yes, I can". Wait for "You are covering this shift." | Only members who are free and qualified are asked. The first answer wins |
| 1.6 | 0:45 | Charlie | "When I can't". If the free text shows (AI on), press "Pick the dates myself". Choose a weekday of another week in "First day" and in "Last day", "Save". Scroll down: the day is in "Dates I can't serve" | Only the dates are kept. Nobody sees why |

**If a step hangs:** without 1.1 and 1.2 the week is not published, and 1.3, 1.4 and 1.5 have nothing to show: go to the recording, and show only 1.6 live. If 1.2 stays in "Publishing", wait and reload. If 1.3, 1.4 or 1.5 hangs, go on with the next one: they do not need one another. If two steps hang, go to the recording.

- **In step 1.5, after the swap, the week of Alfa still shows Tuesday** until the page reads it again. After "I can't come" it shows Friday.
- AI is off on prod, so step 1.6 shows the form. The free text is shown in part 2.
- The worker answers in seconds. If "Checking who can come…" stays for 20 seconds, the page says "Couldn't check who can come." and has a "Check again" button.
- **On a slow network, wait:** with every answer 3 seconds late, "can come" shows after 7 seconds in step 1.1, and "Published" after 13 seconds in step 1.2 ([record](../testing/functional/2026-12-30-scrum-230-slow-answers/README.md)).
- **With little signal on a phone, every step works,** but step 1.5 takes about 40 seconds. With no network, the page says "You are offline. Showing the last loaded roster", and the bell says "Couldn't load notifications." When the network is back, reload.
- **Before you record part 1 again,** press "Mark all as read" in every bell. Then press only what has the dates of this week: an old "Schedule published" opens the old week. In the bell of Charlie, an old request says "You are covering this shift." or "Already covered."; one that nobody accepted still shows "Yes, I can".

## 2. Degraded mode: AI down

This is the case "No answer" of the [AI down rehearsal](../operations/rehearsals/2026-12-26-ai-down.md) of 2026-12-26. No model is called and no token is needed.

**Prepare**, at least 10 minutes before, with the images already built. If part 1 is on this laptop too, pause the worker only after it:

```bash
AI_ENABLED=true docker compose up -d --wait
docker compose pause elegibilidade-worker
```

In PowerShell, set `$env:AI_ENABLED = "true"` first, then run the two `docker compose` commands.

| Step | Time | Do | Say |
|---|---|---|---|
| 2.1 | 0:30 | On `http://localhost:8000`, as *Synthetic Member*, open "When I can't" and write "Teste sintético: não posso no sábado, 9 de janeiro.", or another day still to come | A member can write it in their own words |
| 2.2 | 0:30 | "Send". "Reading…" shows, and after 10 seconds: "This is taking too long. Your text is still here; pick the dates below." | The AI does not answer. The member is told, and the text is not lost |
| 2.3 | 0:30 | Choose the date in "First day" and in "Last day", "Save". Scroll down: the day is in "Dates I can't serve" | The member finishes without the AI. The AI only fills a form that already exists |
| 2.4 | 0:30 | `docker compose unpause elegibilidade-worker` | The late answer changes nothing: what the member saved stays |
| 2.5 | 0:30 | `docker compose exec rabbitmq rabbitmqctl list_queues -q name messages \| Select-String dlq` (in bash, `grep dlq`) | Every dead-letter queue is at 0: nothing was lost |

**Another choice: IPMA down.** The [IPMA rehearsal](../operations/rehearsals/2026-12-26-ipma-down.md) shows the last fire risk with a warning when it is more than 3 hours old. The age counts from the time inside the forecast (07:45 in the rehearsal), not from the moment IPMA stops. The real IPMA also shows the warning, without the simulator, when its last good reading is more than 3 hours old. The file of the simulator in the repository is of 21 November, so its age has to be changed first, as in the record. The screenshots have the text of the warning from before the new look: [before](../operations/rehearsals/2026-12-26-ipma-down/01-before.png), [warning](../operations/rehearsals/2026-12-26-ipma-down/03-past-3h-warning.png) and [recovered](../operations/rehearsals/2026-12-26-ipma-down/04-recovered.png).

## Start again after a mistake

On Docker Compose, with the data of the command. Almost every mistake is repaired without `docker compose down -v`.

| Mistake | What to do |
|---|---|
| Any mistake after the week is published | Run the command again (1 to 2 seconds). It prepares the next free week: the supervisor goes one week ahead, and part 1 starts again |
| The wrong person at step 1.1 | Open their row, "Remove", and assign *Alfa Demo* |
| "Discard changes" | "Keep editing", and nothing is lost. After "Discard", run the command again and reload the page: it prepares the same week again |
| "Publish" with nobody on Sunday | The app refuses: "The schedule has conflicts". Press "Show shift" and assign *Alfa Demo* |
| The week was published with the wrong person | Change the person and publish again. *Alfa Demo* gets "You were assigned to a shift" |
| Bravo presses "Decline" | Alfa asks again, and Bravo accepts |
| Charlie presses "Not this time" | "Yes, I can" is still there, and works |
| Alfa presses "I can't come" on the wrong shift | The supervisor assigns *Alfa Demo* again and publishes |
| The week was published again while a swap waited for Bravo | If one of the two shifts changed, the swap can't be done any more. Alfa asks again |
| Part 2 | "Remove" beside the saved date, pause the worker, and start part 2 again. Without "Remove" the date shows twice |
| The worker was not paused before 2.2 | "Escala could not read your message this time. Your text is still here. Pick the dates below." Pause it and send again |

Part 1 can be recorded 7 times. At the eighth, the command says that there are no free weeks, and Escala has to start from zero. What changes each time:

- the bells keep the old notifications;
- the list of step 1.4 gets longer and has more than one *Bravo Demo*: choose the one with the Friday of the week you are recording;
- after the third cover of Charlie, the supervisor gets "A member is covering often".

## 3. Dashboard

Grafana, `https://escala-grafana.duckdns.org`, folder *Escala*, dashboard *Escala - operations*. It opens with the last 6 hours: choose "Last 30 minutes" first. Prometheus reads the services every 30 seconds, so part 1 is already there.

| Step | Time | Panel | Say |
|---|---|---|---|
| 3.1 | 0:30 | "Evaluations requested and completed" | These are the checks of part 1: who can come, the publication, the swap and the cover |
| 3.2 | 0:30 | "SLI 1 - evaluation latency p95 (target < 5 s)" | How long a supervisor waits for the rules. On a laptop, on 2026-12-30: between 0.6 and 1.1 seconds. [TODO: the value on prod] |
| 3.3 | 0:30 | "SLI 2 - checks without DLQ or exceptional assignment (target >= 95 %)" and "Dead-letter queues" | How many checks end without a person having to repair them |
| 3.4 | 0:30 | "Checks waiting for the worker" | When the worker stops, this goes up. When it comes back, it goes down to 0 |

- **On a laptop, wait one minute after Escala starts before part 1.** Prometheus misses what happens before its first reading.
- "Checks waiting for the worker" (step 3.4) counts who can come, the publication and the free text. A swap or a cover that waits is not in it.
- The dashboard adds up all the environments of the VM, so nobody uses dev during the demonstration. Part 2 runs on the laptop, so its pause does not appear here: point to the screenshot of plan B, which shows it.
- No alerts are defined yet. Say so if someone asks.

## 4. Pipeline

| Step | Time | Open | Say |
|---|---|---|---|
| 4.1 | 0:40 | Pull request [#196](https://github.com/DiogoC0307/LABDSOF_2627_1221137_1211439_1211514_1250505/pull/196), tab *Checks* | Every pull request is built and tested before it is merged. An end-to-end test publishes a week, tells the member, and covers a shift, as in part 1 |
| 4.2 | 0:40 | *Actions*, the last *Deploy QA* and *Deploy PROD* runs | The push of a release branch builds the images. Publishing the release sends those images to prod: nothing is built again. This version was tested on dev and not on qa, because the VM does not cope with the three environments |
| 4.3 | 0:20 | The history of the branch `deploy/prod` | Everything that was on prod, and when |
| 4.4 | 0:20 | `https://escala-prod.duckdns.org/api/actuator/health`, and the [release notes](v0.6.0.md) | Prod answers `UP`. Its version is the last commit of `deploy/prod`, from step 4.3, and it is the one of the notes. The way back is written there |

Do not run a deploy or a rollback during the demonstration. A rollback to 0.5.0 needs SQL first, and has not been rehearsed on prod.

## After the demonstration

- [ ] `docker compose down` on the laptop of part 2
- [ ] Write in SCRUM-198 what was shown live and what came from a recording
