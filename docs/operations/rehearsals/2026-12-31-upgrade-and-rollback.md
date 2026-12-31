# Rehearsal: install v0.6.0 on 0.5.0, go back, and install it again (SCRUM-198), Docker Compose, 2026-12-31

The way of the [release notes](../../releases/v0.6.0.md#4-install-on-prod) was done from the start to the end with the code that goes to prod and the memory limits of prod: turn on 0.5.0, back up, install, [go back](../../releases/v0.6.0.md#rollback), and install again. It repeats the [rehearsal of 2026-12-30](../../testing/functional/2026-12-30-scrum-198-final-main/README.md), which was before #214 and did not have the limits of prod.

- **Who:** Claude Code, for Diogo Pereira, driving the app with Playwright (Chromium, 360 and 1280 px) and its API with scripts. No person did these steps by hand.
- **Version:** `main` at `569da354`, and 0.5.0 (`bc34682`).
- **Where:** Docker Compose on one computer, with the services, the profile and the switches of prod: AI off and the OpenTelemetry agent on. Each Java service had two processors. The stack was removed afterwards (`down -v`).
- **Memory limits:** first the ones that prod has now, with 0.5.0: 768 MiB for each Java service and 512 for RabbitMQ. From the first Sync on, those of `infra/k8s/prod` in `main`: 576 MiB and 40% of heap for `escala-api`, 512 MiB and 25% for `elegibilidade-worker`, 256 for RabbitMQ, 192 for each PostgreSQL, 64 for `web`.
- **Commands:** those of the release notes, in two scripts for the day of the release, which are not in the repository. `kubectl` was a stand-in that did the same on Docker, and "Sync" was `docker compose up`.
- **Data:** synthetic only, made by 0.5.0: 14 members, a published week, a draft and an open cover.

Times are UTC, which is also Lisbon time on this date.

## Step log

| Time (UTC) | Step | Result |
|---|---|---|
| 16:58:36 | **Turn on 0.5.0**, back up both databases, look at the queues | Ready for the Sync after 68 s. 0.5.0 answered 14 s after its container started |
| 16:59:44 | **Install, first time** | Flyway applied 21 migrations in `escala-api` (up to V34) and 5 in `elegibilidade-worker` (up to V8), in 0.2 s |
| 17:00:19 | What 0.5.0 left | 27 of 27 checks passed: the week, the notifications, the members, the draft and the open cover |
| 17:01:15 | [Journeys 1 to 5](../../releases/qa-checklist.md#principal-journeys), and a direct assignment (step 6.21) after the real 30 minutes | Passed. Steps 5.2 and 5.3 look for the text box of the AI, which prod does not have: they were done again with the form only |
| 17:34:16 | **Go back to 0.5.0**, with the SQL before and after | 7 notifications deleted, and 0 the second time. The four `UPDATE` found nothing to change |
| 17:34:46 | On 0.5.0 | 9 of 9 checks passed. A cover left open by the new version was accepted, and a new week was checked and published. The week with a direct assignment was refused (RN06), as the release notes say |
| 18:14:05 | **Install again**, with the script as it was | It stopped and changed nothing: see [What failed](#what-failed-and-was-corrected) |
| 18:14:20 | **Install again**, with the script corrected | No migration to run |
| 18:14:52 | What was left open | One cover opened by 0.5.0 and one by the new version were accepted. A swap opened before going back still waited, and was accepted |
| 18:14:54 | Journeys 1 to 5, and the direct assignment after another real 30 minutes | All passed |
| 18:48:59 | **From the start once more**, on new volumes, with the corrected script | Ready for the Sync after 71 s. The same migrations, and 27 of 27 checks |

From 18:07 to 18:13 the stack was stopped for another test. That time is in none of the tables.

## Times

"No answer" is from the first request without a `200` to the next `200`, asked twice a second. The first line is the readiness of `escala-api`, asked directly. The second is `/api/actuator/health` through `web`, the address that the release notes use.

| | Install | Go back | Install again | Install, from the start |
|---|---|---|---|---|
| Sync | 16:59:44 | 17:34:18 | 18:14:20 | 18:50:10 |
| **No answer from `escala-api`** | **22 s** | **23 s** | **20 s** | **26 s** |
| No answer through `web` | 22 s | 23 s | 20 s | 30 s |
| From the Sync to the last check of the script | 34 s | 26 s | 30 s | 40 s |

## Memory

In MiB, what cannot be freed (`anon` and `kernel` of the container), read every second. This is what makes Kubernetes stop a container. After each of these three, ten people read at the same time for two minutes: 126,981 to 302,075 requests, 95% of them under 20 ms, with no error.

| | Limit | Install | Go back | Install again |
|---|---|---|---|---|
| `escala-api`, highest in the first 2 minutes | 576 | 481 | 478 | 479 |
| `escala-api`, after half an hour | 576 | 485 | 496 | 481 |
| `escala-api`, highest | 576 | 491 | 500 | 487 |
| `elegibilidade-worker`, highest in the first 2 minutes | 512 | 313 | 351 | 312 |
| `elegibilidade-worker`, after half an hour | 512 | 313 | 368 | 314 |
| `elegibilidade-worker`, highest | 512 | 317 | 396 | 319 |

The database of `escala-api` never passed 52 of 192, and `web` 14 of 64. The readings are in [measurements.txt](2026-12-31-upgrade-and-rollback/measurements.txt).

## Restarts

| | Install | Go back | Install again | Install, from the start |
|---|---|---|---|---|
| The two services, `web` and the two databases | 0 | 0 | 0 | 0 |
| RabbitMQ | 0 | 0 | 1, when the stack was turned on before it | 1, at its first start |

**RabbitMQ was killed twice while it started, for lack of memory, and came back by itself in seconds.** Its start alone was then repeated, with 256 MiB:

| How it starts | Starts | Killed | Highest, in MiB |
|---|---|---|---|
| With the health check of Compose, from second 5 | 20 | 10 | 256 |
| With the start command of prod, and no check | 20 | 0 | 198 |
| The same, with half a processor | 10 | 0 | 189 |
| With the check of prod, from second 30, and half a processor | 10 | 0 | 236 |
| The same, with 0.3 of a processor | 10 | 0 | 233 |
| With the check of prod, half a processor and an empty volume | 10 | 0 | 239 |

So the early check of Compose is what kills it. On prod the first check is at 30 s, but only 17 MiB are left there (SCRUM-240).

## Result

**Passed.** The version installs on a database of 0.5.0, works within the limits of prod, goes back to 0.5.0 and installs again. The logs of both services were read twice, after going back and after the second installation. They had no `ERROR` of the app: only the traces that could not be sent, because this stack has no Tempo. They were not read after the first installation, nor after the one from the start.

## What failed, and was corrected

- **The script that installs stopped the second time.** After going back, RabbitMQ is already a StatefulSet, and the script looked for the Deployment of 0.5.0. It now uses the one that exists.
- **The steps to install again were not complete.** The GitHub Release exists by then and cannot be published twice. The [release notes](../../releases/v0.6.0.md#rollback) now say which command to use. It comes from reading the workflow, and was not run.

## Seen during the rehearsal

- **While RabbitMQ starts, `elegibilidade-worker` can write `ERROR`, and it recovers by itself.** Seen later on the same day, at 21:15, when the same images started on an empty stack and RabbitMQ was killed three times: five lines between 21:16:12 and 21:16:21, first `ACCESS_REFUSED` and then `no exchange 'escala.events'`. All its consumers were connected by 21:16:28. `escala-api` had no `ERROR` of the app.
- **After going back and installing again, the question of a waiting swap is no longer in the bell**, because the SQL deletes that notification. The colleague still finds the swap in the list of swaps, and can accept it there.

## Not proven

- **The cluster:** Argo CD, the workflows on prod, the speed of the VM and the copy of the backup outside the cluster. The VM takes longer: on dev, on 2026-12-31, a new `escala-api` was ready after 41 s, with no migration to run.
- **The two versions at the same time.** Compose stops the old one first. On prod the new one starts while the old one still answers.
- **The wait for the GitHub Release** was skipped, because `v0.6.0` does not exist yet.
- **The rows that the four `UPDATE` of the SQL correct** did not exist this time. They were in the [rehearsal of 2026-12-30](../../testing/functional/2026-12-30-scrum-198-final-main/README.md#3-go-back-to-050-and-forward-again), with the same SQL. `escala-api`, `elegibilidade-worker` and `compose.yaml` did not change between that version (`3eec908`) and this one.
