# Demo script — final release

The script of the Sprint 3 technical demonstration (SCRUM-198, AC4). It shows the principal journey, one degraded mode, the dashboard and the pipeline.

| Field | Value |
|---|---|
| Date, place and time allowed | [TODO: Diogo Pereira] |
| Version shown | `vX.Y.Z` [TODO: Diogo Costa] |
| Environment of parts 1, 3 and 4 | prod [TODO: confirm, Diogo Costa] |
| Environment of part 2 | Docker Compose on a laptop |
| Rehearsed on | [TODO: date, and who was there] |

## Plan

The times are a proposal, for 12 minutes. [TODO: correct them after the rehearsal]

| Part | What it shows | Time | Who shows it | Plan B |
|---|---|---|---|---|
| Opening | The problem, and who uses Escala | 0:30 | [TODO] | Not needed |
| [1. Principal journey](#1-principal-journey) | Publish a week, see it on the phone, swap, cover, unavailability | 5:00 | [TODO: one supervisor and one or two members] | Recording of the rehearsal [TODO: link] |
| [2. Degraded mode](#2-degraded-mode-ai-down) | The AI does not answer, and the member still finishes | 2:30 | [TODO] | Recording [TODO: link]. Screenshots [03](../operations/rehearsals/2026-12-26-ai-down/03-slow-reading.png), [05](../operations/rehearsals/2026-12-26-ai-down/05-no-answer-form.png) and [06](../operations/rehearsals/2026-12-26-ai-down/06-no-answer-saved.png) |
| [3. Dashboard](#3-dashboard) | What just happened, in numbers | 2:00 | [TODO] | Recording [TODO: link]. Screenshot [09](../operations/rehearsals/2026-12-26-ai-down/09-grafana-operations.png) |
| [4. Pipeline](#4-pipeline) | From a pull request to prod | 2:00 | [TODO] | Recording [TODO: link] |

> **⚠️ Publish the week before anyone accepts a cover or a swap.** If #168 is not in the release, publishing undoes the covers and swaps accepted while the supervisor was editing the week (SCRUM-202). Publish once, at step 1.2, and do not touch "Publish schedule" again.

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

  On Docker Compose, the command of #183 registers these three members and prepares this same week: `docker compose -f tools/demo-data/compose.yaml run --rm demo-data`. On dev and prod they are made by hand. [TODO: decide if the command may be used on dev, Diogo Pereira and Diogo Costa]
- [ ] "Supervisor can approve swaps and covers" is off in Settings
- [ ] The whole script was rehearsed with a clock, and every part was recorded

### On the day, on the laptop

- [ ] Escala starts from zero, with the images already built. `docker compose down -v` deletes **everything** in the Escala of the laptop. Start it again, with AI on (see [part 2](#2-degraded-mode-ai-down)), and run the command of #183 before the worker is paused: it needs the worker to publish the weeks

  Why on the day: 4 hours before a shift, Escala opens the place of whoever did not answer, and asks others to cover it. The command publishes shifts from that day on, so an Escala filled the day before has questions in the bells that are not part of this script.

### 30 minutes before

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
| 1.1 | 1:00 | Supervisor | Open the shift of Sunday. Wait for "Can be assigned", and assign *Alfa Demo* | The worker checks every member against the rules: hours, rest, licence, unavailability |
| 1.2 | 0:30 | Supervisor | "Publish schedule", then "Publish". Wait for "Published" | The week is checked again before anyone sees it |
| 1.3 | 0:45 | Alfa, phone | Open the bell: "Schedule published". Then "My Shifts", in that week | The member has the week in the pocket, and no list to look through |
| 1.4 | 1:00 | Alfa and Bravo | Alfa opens the shift of Tuesday, "Ask to swap", and asks Bravo. Bravo opens the bell and presses "Accept". Wait for "Swap done." | Both members are checked for the shift they take. Nobody calls the supervisor |
| 1.5 | 1:00 | Alfa and Charlie | Alfa opens the shift of Sunday and presses "I can't come". Charlie opens the bell, "Can you cover a shift?", "Accept" | Only members who are free and qualified are asked. The first answer wins |
| 1.6 | 0:45 | Charlie | "When I can't", choose a day in another week, "Save" | Only the dates are kept. Nobody sees why |

**If a step hangs:** go on with the next one. If two steps hang, go to the recording.

- AI is off on prod, so step 1.6 shows the form. The free text is shown in part 2.
- The worker answers in seconds. If "Checking who can come…" stays for 20 seconds, the page says "Couldn't check who can come." and has a "Check again" button.

## 2. Degraded mode: AI down

This is the case "No answer" of the [AI down rehearsal](../operations/rehearsals/2026-12-26-ai-down.md) of 2026-12-26. No model is called and no token is needed.

**Prepare**, at least 10 minutes before, with the images already built:

```bash
AI_ENABLED=true docker compose up -d --wait
docker compose pause elegibilidade-worker
```

In PowerShell, set `$env:AI_ENABLED = "true"` first, then run the two `docker compose` commands.

| Step | Time | Do | Say |
|---|---|---|---|
| 2.1 | 0:30 | On `http://localhost:8000`, as *Synthetic Member*, open "When I can't" and write "Synthetic test: I cannot come on Saturday 9 January.", or another day still to come | A member can write it in their own words |
| 2.2 | 0:30 | "Send". "Reading…" shows, and after 10 seconds: "This is taking too long. Your text is still here; pick the dates below." | The AI does not answer. The member is told, and the text is not lost |
| 2.3 | 0:30 | Choose the date in the form, "Save" | The member finishes without the AI. The AI only fills a form that already exists |
| 2.4 | 0:30 | `docker compose unpause elegibilidade-worker` | The late answer changes nothing: what the member saved stays |
| 2.5 | 0:30 | `docker compose exec rabbitmq rabbitmqctl list_queues -q name messages` | Every dead-letter queue is at 0: nothing was lost |

**Another choice: IPMA down.** The [IPMA rehearsal](../operations/rehearsals/2026-12-26-ipma-down.md) shows the last fire risk with a warning when it is more than 3 hours old. The age counts from the time inside the forecast (07:45 in the rehearsal), not from the moment IPMA stops. To show the warning, the simulator needs a forecast published more than 3 hours before, as in the record. Screenshots: [before](../operations/rehearsals/2026-12-26-ipma-down/01-before.png), [warning](../operations/rehearsals/2026-12-26-ipma-down/03-past-3h-warning.png) and [recovered](../operations/rehearsals/2026-12-26-ipma-down/04-recovered.png).

## 3. Dashboard

Grafana, `https://escala-grafana.duckdns.org`, folder *Escala*, dashboard *Escala - operations*, last 30 minutes. Prometheus reads the services every 30 seconds, so part 1 is already there.

| Step | Time | Panel | Say |
|---|---|---|---|
| 3.1 | 0:30 | "Evaluations requested and completed" | These are the checks of part 1: who can come, the publication, the swap and the cover |
| 3.2 | 0:30 | "SLI 1 - evaluation latency p95 (target < 5 s)" | How long a supervisor waits for the rules. [TODO: the value seen at the rehearsal] |
| 3.3 | 0:30 | "SLI 2 - checks without DLQ or exceptional assignment (target >= 95 %)" and "Dead-letter queues" | How many checks end without a person having to repair them |
| 3.4 | 0:30 | "Checks waiting for the worker" | When the worker stops, this goes up. When it comes back, it goes down to 0 |

- The dashboard adds up all the environments of the VM, so nobody uses dev during the demonstration. Part 2 runs on the laptop, so its pause does not appear here: point to the screenshot of plan B, which shows it.
- No alerts are defined yet. Say so if someone asks.

## 4. Pipeline

| Step | Time | Open | Say |
|---|---|---|---|
| 4.1 | 0:40 | A merged pull request, tab *Checks* [TODO: which one] | Every pull request is built and tested before it is merged. An end-to-end test publishes a week, tells the member, and covers a shift, as in part 1 |
| 4.2 | 0:40 | *Actions*, the last *Deploy QA* and *Deploy PROD* runs | The push of a release branch builds the images. Publishing the release sends those images to prod: nothing is built again. This version was tested on dev and not on qa, because the VM does not cope with the three environments |
| 4.3 | 0:20 | The history of the branch `deploy/prod` | Everything that was on prod, and when |
| 4.4 | 0:20 | `https://escala-prod.duckdns.org/api/actuator/health`, and the [release notes](final-release-draft.md) | The version on prod is the one of the notes, and the way back is written there |

Do not run a deploy or a rollback during the demonstration. A rollback to 0.5.0 needs SQL first, and has not been rehearsed on prod.

## After the demonstration

- [ ] `docker compose down` on the laptop of part 2
- [ ] Write in SCRUM-198 what was shown live and what came from a recording
