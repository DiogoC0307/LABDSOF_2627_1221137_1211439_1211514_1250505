# Load test: opening the week, "I can't come" and publishing a week (SCRUM-190)

- **Date:** 2026-12-29, 04:31 to 05:26 UTC.
- **Version:** `a17f4983` from `main`, with nothing changed in `apps/`, `contracts/`, `infra/` or `compose.yaml`.
- **Where:** the Docker Compose stack of this repository, on one desktop computer. Never dev, QA or prod, because the team's machine is short of memory (SCRUM-174).
- **Who:** Diogo Pereira, with AI assistance (Claude).
- **Data:** synthetic only, made by the test and deleted at the end.
- **Measured again:** the same day, 07:21 to 07:45 UTC, before and after one change to how the week is read ([the comparison](#one-query-for-the-slots-before-and-after)). Every other section is about `a17f4983`.
- **Repeat it:** `node tools/load/run.mjs` ([README](../../../tools/load/README.md)). Everything measured is in [2026-12-29-scrum-190.json](../../../tools/load/results/2026-12-29-scrum-190.json).

## The result

| Requirement | 100 people per second | 300 people per second | 600 people per second |
|---|---|---|---|
| **RNF01**: an eligibility check in under 5 s (TC-SCRUM-190-23) | **Met**: 1.7 s | **Met**: 1.7 s | **Missed**: 9.9 s |
| **RNF02**: "I can't come" saved in under 500 ms, on its own (TC-SCRUM-190-22) | **Met**: 4 ms | **Met**: 6 ms | **Met**: 9 ms |
| **RNF02**, while everyone opens the week and a supervisor publishes (TC-SCRUM-190-23) | **Met**: 7 ms | **Met**: 10 ms | **Missed**: 5 198 ms |

Each value is the p95 of the worst of three runs. No requirement sets a time for opening the week (TC-SCRUM-190-21): its p95 was 9, 10 and 20 ms on its own.

- Up to 300 people per second of each kind, everything is quick, even while a full week is being published. There were no errors.
- At 600 of each kind at the same time, Escala can't keep up: answers take 3 to 5 seconds, about 2% of the requests get no answer, and publishing a week takes 14 to 20 seconds instead of 2 to 3.
- No eligibility check was lost, not even then. Every check that was asked for got its result, and every week was published.

After these runs, opening the week was changed to read its slots in one query, and 600 people per second was measured again. It is clearly better: no request failed any more, and opening the week on its own takes about half the time. But RNF01 and RNF02 are still missed at 600 with everything at the same time ([before and after](#one-query-for-the-slots-before-and-after)).

These numbers come from one desktop computer. They don't show what the team's machine can take (see [What this test does not show](#what-this-test-does-not-show)).

## What was run

| Scenario | What people do | At level N |
|---|---|---|
| `week` | Members open the app: the week and the notifications are asked for together, as the PWA does | N people per second, 2N requests per second |
| `unavailability` | Members say when they can't come: `POST /api/v1/unavailabilities`, four hours | N people per second, N requests per second |
| `publish` | Both of the above at the same time, while a supervisor publishes a full week every 10 seconds | 2N people per second, 3N requests per second, and 105 eligibility checks for each week |

- **Levels:** N is 100, 300 and 600. A person is one arrival. People arrive at a fixed rate whether or not the answers are quick, so they pile up when Escala slows down. At most 2 000 of each kind wait at the same time; those who arrive above that are not started, and are counted.
- **Duration:** 60 seconds for each run. Each scenario ran three times at each level: 27 runs and 1 026 140 requests.
- **People:** 225 synthetic members, "Load Member 001" to "Load Member 225", who share the arrivals. 105 are on the shifts and 120 only say when they can't come. At 100 per second, all 225 would open the app within 3 seconds.
- **A full week:** 21 shifts of 8 hours with 5 people each, so 105 places.
- **Rounds:** each round starts with a new stack and an empty database, then 40 seconds of warm-up that are not measured. The three values in the tables are the three rounds, in order.

## What it ran on

| | |
|---|---|
| Computer | Desktop with an AMD Ryzen 5 5600GT (12 threads) and 29.9 GiB of memory, Windows 11 Home |
| Docker | 29.10.2, with 12 processors and 5.8 GiB of memory |
| Container limits | None, for memory or processor, as in `compose.yaml` |
| `escala-api` | Heap of up to 4 152 MiB; 10 database connections and 200 requests at the same time (the defaults) |
| Load | k6 1.8.3 (`grafana/k6`), in a container on the same computer |
| Logs | The team's own code at `DEBUG`, as in `compose.yaml` |
| Off | AI and tracing. The fire risk came from `tools/ipma-sim`, so the real IPMA was not called |
| Also running | Windows and its usual programs, and three containers that are not part of Escala, at 0% processor. The computer was 7 to 19% busy just before each run |

## Opening the week and saying "I can't come"

Rounds 1 / 2 / 3. Times are in milliseconds, from sending the request to the end of the answer, through the nginx of the `web` container. Requests that failed are in the percentiles too.

| Scenario | Level | Measured | Requests | Per second | p50 | p95 | p99 | Errors % |
|---|---|---|---|---|---|---|---|---|
| `week` | 100 | Open the week | 6 001 / 6 000 / 6 000 | 100 / 100 / 100 | 6 / 7 / 7 | 8 / 8 / 9 | 9 / 10 / 10 | 0 / 0 / 0 |
| `week` | 300 | Open the week | 18 001 / 18 000 / 18 001 | 300 / 300 / 300 | 7 / 7 / 7 | 9 / 10 / 10 | 12 / 13 / 13 | 0 / 0 / 0 |
| `week` | 600 | Open the week | 36 001 / 36 001 / 36 001 | 600 / 600 / 600 | 9 / 9 / 9 | 16 / 20 / 18 | 29 / 42 / 33 | 0 / 0 / 0 |
| `unavailability` | 100 | Say "I can't" | 6 001 / 6 001 / 6 001 | 100 / 100 / 100 | 3 / 3 / 3 | 4 / 4 / 4 | 5 / 5 / 6 | 0 / 0 / 0 |
| `unavailability` | 300 | Say "I can't" | 18 001 / 18 001 / 18 001 | 300 / 300 / 300 | 3 / 3 / 3 | 4 / 4 / 6 | 17 / 5 / 17 | 0 / 0 / 0 |
| `unavailability` | 600 | Say "I can't" | 36 001 / 36 001 / 36 001 | 600 / 600 / 600 | 3 / 5 / 4 | 5 / 9 / 8 | 60 / 55 / 73 | 0 / 0 / 0 |
| `publish` | 100 | Open the week | 6 001 / 6 000 / 6 000 | 100 / 100 / 100 | 7 / 7 / 7 | 9 / 10 / 10 | 11 / 12 / 12 | 0 / 0 / 0 |
| `publish` | 100 | Say "I can't" | 6 001 / 6 000 / 6 000 | 100 / 100 / 100 | 3 / 5 / 3 | 4 / 7 / 5 | 6 / 10 / 7 | 0 / 0 / 0 |
| `publish` | 300 | Open the week | 18 000 / 18 001 / 18 001 | 300 / 300 / 300 | 9 / 9 / 9 | 17 / 15 / 16 | 35 / 27 / 27 | 0 / 0 / 0 |
| `publish` | 300 | Say "I can't" | 18 001 / 18 001 / 18 000 | 300 / 300 / 300 | 4 / 4 / 4 | 10 / 9 / 9 | 30 / 22 / 23 | 0 / 0 / 0 |
| `publish` | 600 | Open the week | 30 455 / 29 249 / 29 409 | 480 / 456 / 461 | 2 674 / 3 824 / 3 023 | 4 736 / 5 009 / 5 192 | 4 940 / 5 246 / 5 387 | 1.54 / 2.44 / 1.80 |
| `publish` | 600 | Say "I can't" | 31 323 / 30 316 / 30 245 | 493 / 473 / 474 | 2 689 / 3 843 / 3 081 | 4 736 / 5 001 / 5 198 | 4 938 / 5 246 / 5 385 | 2.47 / 2.94 / 2.43 |

- "Open the week" is `GET /api/v1/piquetes?week=…`. The notifications asked for with it are in the totals, not in this table.
- At 100 and 300, the slowest "I can't come" of all took 119 ms. On its own at 600 it took 297 ms. So RNF02 was met there by every request, not only by 95% of them.
- In `publish` at 600, another 10 224 / 12 436 / 12 347 people were not started, because 2 000 of their kind were already waiting.
- That case never settles: the queue grows for as long as people keep arriving. A longer run would show longer times.

## Eligibility checks

Rounds 1 / 2 / 3 of `publish`. The time is `escala_evaluation_latency_seconds`, the metric of the Grafana dashboard: from the moment `escala-api` stores the request for a check until it applies the result that `elegibilidade-worker` sent back.

| Level | Checks | Per second | p50 (s) | p95 (s) | p99 (s) | Within 5 s | Without a result | Slowest week to publish (s) |
|---|---|---|---|---|---|---|---|---|
| 100 | 525 / 525 / 525 | 8.7 / 8.8 / 8.8 | 1.2 / 1.3 / 1.1 | 1.5 / 1.7 / 1.7 | 1.7 / 1.8 / 1.8 | 100% / 100% / 100% | 0 / 0 / 0 | 2.3 / 2.3 / 2.3 |
| 300 | 525 / 525 / 525 | 8.7 / 8.7 / 8.7 | 1.1 / 1.1 / 1.3 | 1.4 / 1.6 / 1.7 | 1.4 / 1.8 / 1.9 | 100% / 100% / 100% | 0 / 0 / 0 | 2.6 / 2.4 / 3.4 |
| 600 | 420 / 420 / 420 | 6.6 / 6.5 / 6.6 | 4.8 / 5.2 / 4.8 | 9.5 / 9.3 / 9.9 | 10.7 / 10.7 / 11.2 | 53% / 48% / 53% | 0 / 0 / 0 | 17.9 / 16.3 / 19.8 |

- The metric counts by range (up to 1, 2, 5, 10 and 30 s), so the percentiles are estimated inside a range, as Grafana does. "Within 5 s" is an exact count.
- RNF01 is about a swap or a cover. These checks come from publishing a week, and use the same event, the same worker and the same metric. They arrive 105 at a time, which is harder than one swap.
- At 600 each run published four weeks instead of five, because each took longer than the 10 seconds between them.

## Where it starts to get worse

| Scenario and level | Requests per second, asked → answered | Computer | `escala-api` | Its PostgreSQL | Database connections in use, and requests waiting for one |
|---|---|---|---|---|---|
| `week` 300 | 600 → 600 | 44 to 45% | 1.3 to 1.4 processors | 0.9 to 1.0 | 4 of 10, 0 waiting |
| `publish` 300 | 900 → 900 | 63 to 66% | 2.2 to 2.3 | 1.8 to 1.9 | 9 of 10, 0 waiting |
| `week` 600 | 1 200 → 1 200 | 79 to 80% | 3.6 to 3.7 | 2.5 to 2.6 | 9 of 10, 4 waiting |
| `publish` 600 | 1 800 → 1 350 to 1 425 | 90 to 92% | 3.7 to 3.8 | 3.1 to 3.3 | **10 of 10, 190 waiting** |

On this computer the limit is between 1 200 and about 1 400 requests per second. Three things were seen there:

1. **The database connections run out.** `escala-api` handles 200 requests at the same time with 10 connections. All 10 were in use and the other 190 requests were waiting for one. The eligibility checks slow down too, because they need the same connections.
2. **The computer is nearly full.** It was at 90 to 92%, and k6 itself used about one of its 12 threads. So more connections alone would not have helped much here.
3. **nginx runs out of connections.** This is the likely cause of the requests with no answer. The test does not keep the logs, so a shorter run was made afterwards to read them. It failed in the same way (429 of its 431 failures had no answer), and in those seconds nginx wrote `1024 worker_connections are not enough, reusing connections`. The image has the default of 1 024 for each nginx process.

**Opening the week is the expensive part.** At 600 per second it used about five times more of `escala-api` and six times more of the database than saving 600 unavailabilities. One opening runs 21 queries on `slot`, one for each shift of the week (counted in the PostgreSQL log: 231 for 11 openings). This was changed afterwards, as the next section shows.

## One query for the slots, before and after

`GET /api/v1/piquetes?week=…` now reads the slots of all the shifts of the week in one query. The answer is the same, in the same order (TC-SCRUM-190-24 and 25). Only level 600 of `week` and `publish` was measured again, because that is where Escala could not keep up.

- **Before:** `515c4c42`, whose `apps/` are the same as those of `a17f4983`. **After:** `c9dea1c2`.
- **How:** three rounds of each, one before and one after in turn, on the same computer. Each round had a new stack, an empty database and 40 seconds of warm-up at 600 per second.
- **Compare only inside this table.** The first measurement warmed up at 300 per second and did other runs in between, so its numbers for the same version are a little different.
- **Data:** [2026-12-29-scrum-190-one-slot-query.json](../../../tools/load/results/2026-12-29-scrum-190-one-slot-query.json). No run was thrown away.

Rounds 1 / 2 / 3:

| At 600 people per second | Before | After |
|---|---|---|
| Queries on `slot` for 11 openings of a full week (PostgreSQL log) | 231 | 11 |
| **`week`** | | |
| Open the week, p50 (ms) | 10 / 10 / 10 | 5 / 5 / 5 |
| Open the week, p95 (ms) | 70 / 38 / 33 | 8 / 18 / 11 |
| Open the week, p99 (ms) | 173 / 84 / 71 | 14 / 36 / 26 |
| `escala-api` (processors) | 3.8 / 4.1 / 3.9 | 2.5 / 3.0 / 2.7 |
| Its PostgreSQL (processors) | 2.5 / 2.5 / 2.4 | 1.3 / 1.5 / 1.3 |
| Computer | 83% / 83% / 82% | 60% / 68% / 65% |
| Database connections in use, of 10 | 10 / 10 / 9 | 6 / 9 / 4 |
| Requests waiting for a connection | 107 / 45 / 25 | 0 / 1 / 0 |
| **`publish`** | | |
| Requests answered per second, of 1 800 | 1 511 / 1 564 / 1 581 | 1 800 / 1 697 / 1 763 |
| Requests that failed | 1 596 / 535 / 335 | 0 / 0 / 0 |
| People not started | 8 250 / 6 179 / 5 350 | 0 / 2 056 / 175 |
| Open the week, p95 (ms) | 4 624 / 4 723 / 4 639 | 132 / 2 157 / 813 |
| Say "I can't", p95 (ms): RNF02, under 500 | 4 632 / 4 765 / 4 640 | **137** / 2 163 / 818 |
| Eligibility check, p95 (s): RNF01, under 5 | 9.1 / 8.4 / 9.3 | **4.6** / 7.5 / 6.9 |
| Eligibility checks within 5 s | 46% / 49% / 52% | 100% / 67% / 74% |
| Eligibility checks without a result | 0 / 0 / 0 | 0 / 0 / 0 |
| Slowest week to publish (s) | 15.6 / 13.9 / 14.5 | 6.2 / 10.9 / 9.6 |
| Computer | 92% / 91% / 91% | 82% / 91% / 89% |
| Requests waiting for a connection | 190 / 192 / 190 | 64 / 191 / 190 |

- **Opening the week costs a quarter to a third less of `escala-api`, and about 40 to 45% less of its database.** In `week` at 600, the computer went from 83% busy to between 60 and 68%.
- **`publish` at 600 is still missed.** Both requirements were met in one round of three, and missed in the other two. The three rounds differ so much because this level is now at the edge of what this computer can do: close to 1 800 requests per second, where it was about 1 500 to 1 600.
- **What limits it is the same as before:** all 10 connections in use, with requests waiting, and a computer near 90%. Steps 2 and 3 below are about that.
- **Not changed:** publishing a week still reads the slots of each shift on its own, and so does `GET /api/v1/piquetes` without a week, which the app does not use. In `publish` there is one publication every 10 seconds and 600 openings every second.

## How Escala can grow

### What can grow today

- **`escala-api`, more replicas.** It keeps no session: the token comes with each request, so any replica can answer.
- **`elegibilidade-worker`, more replicas.** RabbitMQ shares the checks between them. It would not have changed these numbers: the worker never used more than 0.13 of a processor on average, and the limit was `escala-api` and its database. A repeated event is ignored, because each service stores the `eventId` it has already handled ([ADR 0009](../../adr/0009-transactional-outbox-and-idempotent-consumers.md)).
- **`web`, more replicas.** It only serves files and passes requests on.
- **Prod already allows two of each** (`maxReplicas: 2` in [its `hpa.yaml`](../../../infra/k8s/prod/escala-api/hpa.yaml)). The second pod of `escala-api` or of the worker starts when the processor stays above 80% of its request of 150m, which is 0.12 of a processor, for 5 minutes. At 100 people per second opening the week, `escala-api` used 0.4 to 0.5 here.

### What can't grow today

| What | Why |
|---|---|
| dev and QA | `maxReplicas: 1`. The three environments share one machine of 7.7 GiB, and more pods would use up its memory ([operations](../../operations/deployment-and-operations.md#running-dev-qa-and-prod-on-one-vm-escala-vm-77-gib)) |
| The machine | There is one. A second replica in prod shares its processor and memory with everything else, and if the machine stops, everything stops |
| RabbitMQ | One broker (`replicas: 1`) in each environment. If it stops, checks wait in the outbox until it is back |
| PostgreSQL | One for each service (`replicas: 1`), with no copy to read from |
| Outbox and scheduled jobs with two replicas | Each replica reads the same outbox rows with no lock, so an event can be sent twice. The consumers ignore the second one, but the work is not shared. The shift reminders have no lock either, so a member could be reminded twice. This was read in the code, not tested |

### What would come next, in this order

1. **Done (`c9dea1c2`): read the week with one query for the slots, instead of one for each shift.** It was the cheapest step, and it lowered the load on both the API and the database ([before and after](#one-query-for-the-slots-before-and-after)).
2. **Measure again on a machine like the team's**, with the memory limits of the pods, before choosing any other number.
3. **Then set the database connections and the nginx connections** from those measurements. PostgreSQL accepts 100 by default, and each replica of `escala-api` takes 10.
4. **Make two replicas safe:** lock the outbox rows that a replica is sending, and let only one replica run each scheduled job. Prod can already reach two replicas, so this matters before the load does.
5. **A second machine,** so that replicas add processor and memory and one failure does not stop everything.
6. **After that, a RabbitMQ cluster of three with replicated queues, and a standby PostgreSQL.** They need more than one machine to be worth it.

## What this test does not show

- **What the team's machine can take.** This is a desktop with 12 threads for one stack. The team's machine has 7.7 GiB for three environments. There a pod of `escala-api` may use 448 MiB; here the container used 809 to 1 288 MiB, with other Java settings, more logs and no tracing.
- **The real network and phones.** k6 ran on the same computer. The time to load the app, the internet and HTTPS are not included.
- **The AI.** It was off, so the free text was not measured.
- **Hours of use.** Each run took 60 seconds, on a small database.

## Runs that were not counted

The test measures how busy the computer is, and repeats a run when something else was working. Four runs were thrown away and repeated: `week` at 100 in round 1, `week` at 300 twice in round 2, and `unavailability` at 300 in round 2. The reason was another Escala stack or other work on the computer, never the result. Two earlier tests were stopped for the same reason, and none of their numbers are used here. In the second measurement no run was thrown away.

At the end of both, the stack was removed with its data (`docker compose down -v`), and no container or volume of the test was left.
