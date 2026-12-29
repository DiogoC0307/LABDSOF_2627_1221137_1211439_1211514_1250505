# Release notes — vX.Y.Z (draft)

| Field | Value |
|---|---|
| Status | Draft |
| Version | `vX.Y.Z` [TODO: choose the number, Diogo Costa] |
| Owner | Diogo Costa (release and deploy), to be confirmed [TODO: confirm, Diogo Costa] |
| Prepared by | Diogo Pereira, with AI assistance (Claude) |
| Jira | SCRUM-198 Sprint 3 deliverable 15 - Final release and technical demonstration |
| Sprint | Sprint 3 (delivery on 2027-01-03) |
| Dates | Candidate on qa by 2026-12-30, final on prod on 2027-01-02 |
| Previous release | [v0.5.0](https://github.com/DiogoC0307/LABDSOF_2627_1221137_1211439_1211514_1250505/releases/tag/v0.5.0), commit `bc34682`, on prod since 2026-12-06 (`deploy/prod`: `0.5.0`; `deploy/qa`: `0.5.0-rc.5`) |
| Content | `main` at `a17f498` (2026-12-28) |
| Last updated | 2026-12-29 |

> **ℹ️ About this page.** This is the draft of the notes of the final release, for the release owner. It lists what changed on `main` since the commit of v0.5.0, the new migrations and configuration, and the steps to install and to go back. The process is the one in the [README](../../README.md#releasing-git-flow) and in [Deployment and Operations](../operations/deployment-and-operations.md). Pull requests merged after `a17f498` must be moved from [Not merged yet](#not-merged-yet) to the tables above it. The hand tests are in the [QA checklist](qa-checklist.md) and the demonstration is in the [demo script](demo-script.md).

## Read this first

1. **qa is down.** `https://escala-qa.duckdns.org/api/actuator/health` answered `503` on 2026-12-24 and again on 2026-12-29 at 06:28 UTC. dev and prod answered `200`. Nothing can be tested on qa before it is back.
2. **Cut the release from the latest `main`**, and prove it with the [two commands](#1-cut-the-release-from-the-latest-main). v0.5.0 was cut from a commit of 2026-11-29. When it reached qa on 2026-12-06, `main` already had 104 commits that v0.5.0 did not have.
3. **v0.5.0 is older than v0.4.0.** The commit of v0.5.0 is an ancestor of the commit of v0.4.0 (`be52ae7`). `deploy/prod` had 0.4.0 since 2026-11-29, so on 2026-12-06 prod went back to older code: it lost today's piquete (SCRUM-78, #110) and the smaller resource limits (SCRUM-174, #114). Both come back with this release.
4. **Going back to 0.5.0 needs SQL first.** Without it 0.5.0 starts and reports healthy, but the schedule, the notifications and the accepting of covers can answer `500`. See [Rollback](#rollback).
5. **Decide on #168 before the cut.** Without it, publishing a week undoes the covers and swaps accepted while the supervisor was editing it (SCRUM-202).

## Highlights

None of this is in v0.5.0.

- **Swaps.** A member asks a colleague to swap a published shift. The colleague accepts, the worker checks both members, and the two shifts change hands.
- **My Shifts.** A member opens Schedule on their own week. The view is made for the phone and shows today first.
- **Covers and presence:**
  - a member gets a notification that asks them to confirm a shift before it starts;
  - a member who does not answer in time frees the slot, and the free and qualified colleagues are asked;
  - each member sees their own cover balance, and the supervisor is warned when someone covers too often.
- **Supervisor approval** of swaps and covers, when the corps turns it on in Settings.
- **New eligibility rules**, checked before an assignment, a swap or a cover:
  - weekly hours for professionals and volunteers;
  - minimum rest between shifts;
  - valid TAS;
  - driving licence and active-roster age limit;
  - for volunteers, shifts under 12 h and no two night shifts in a row.
- **Settings page** for the admin: hour limits with their history, supervisor approval, and the warning about members who cover often.
- **Extra hours.** Professionals register a shift extension or an off-hours call-out, and a supervisor decides.
- **New look and app shell**, made for the phone.
- **AI.** Prompt v2 reads more ways of saying when a member can't serve. The model has 7 s to answer, then the member gets the form.
- **Operations.** The broker keeps its messages across a restart, one trace follows a request through the outbox, and IPMA down and AI down were rehearsed.

## What changed since v0.5.0

Issues and pull requests come from the merges in `git log bc34682..a17f498`; titles, types and states come from Jira on 2026-12-29. Every issue is Done in Jira unless the table says otherwise.

### Stories

| Story | Pull requests |
|---|---|
| SCRUM-67 See my week's shifts on my phone | #129 |
| SCRUM-68 Ask a colleague to swap a shift | #113 |
| SCRUM-69 Check a swap and apply it | #118 |
| SCRUM-70 Confirm presence before a shift | #117 (the notification that asks) |
| SCRUM-71 Free the slot when someone can't come or doesn't answer | #123 |
| SCRUM-73 Accept a cover request | #109 (v0.5.0 has the feature already) |
| SCRUM-74 Supervisor approval when the corps requires it | #144 |
| SCRUM-78 See today's piquete with its filled and open slots | #110 (was in v0.4.0) |
| SCRUM-79 Block an assignment when no valid evaluation exists | #120, #125, #126 |
| SCRUM-80 Record the rule version with each evaluation | #147 |
| SCRUM-82 See my private cover balance | #154 |
| SCRUM-83 Warn the supervisor when a member covers too often | #164 |
| SCRUM-84 Register a shift extension or off-hours call-out after the fact | #162 |
| SCRUM-89 Fall back to the form when AI finds no dates, is off or is slow | #127 (model timeout of 7 s) |
| SCRUM-159 Record whether a member is a professional or a volunteer | #130 |
| SCRUM-160 Check the minimum rest between shifts before an assignment, swap or cover | #159 |
| SCRUM-161 Check the driving licence and the active-roster age limit | #141 |
| SCRUM-168 Check that a member's TAS is valid for a slot that requires it | #128 |
| SCRUM-169 Limit weekly hours and extra hours for professionals and volunteers | #131 |
| SCRUM-177 Let the admin change the weekly and extra hour limits in the app (in review) | #153, #155 |
| SCRUM-179 Volunteers: no two night shifts in a row, and shifts under 12 h | #161 |
| SCRUM-183 New look and app shell, made for the phone | #149 |
| SCRUM-185 "When I can't" and Members redesigned for the phone | #157 |

### Bugs

| Bug | Pull requests |
|---|---|
| SCRUM-155 RabbitMQ loses queued messages on restart | #143 |
| SCRUM-172 Presence: any signed-in member can answer for any slot | #132 |
| SCRUM-174 The team VM stops responding | #114 (was in v0.4.0), #116 |
| SCRUM-175 A member sees "Unknown member" instead of their own name on their shift | #146 |
| SCRUM-176 After Accept on a cover request, the week grid shows the slot as open until the page is reloaded | #145 |
| SCRUM-178 Weeks published through the publish flow never send "Are you coming?" nor expire unanswered slots | #134 |
| SCRUM-187 Accepting a swap does not check the members who take the shifts | #150 |

### Tasks and decisions

| Item | Pull requests |
|---|---|
| SCRUM-90 Claude Code CLI login in the worker with a long-lived token as a Sealed Secret | #121, #122, #133 |
| SCRUM-93 Keep one trace across the outbox | #142 |
| SCRUM-98 Scripted failure demo: worker down | #124 (on dev) |
| SCRUM-100 End-to-end test of the principal journey in CI | #115, #119 |
| SCRUM-101 Sprint 2 deliverables page, documentation update and review preparation | #135, #136 |
| SCRUM-157 AI prompt v1, measured on new cases | #151, #152 |
| SCRUM-180 ADR 0022: admin-editable hour limits with audit (in review) | #140 |
| SCRUM-181 ADR 0023: supervisor override of availability and weekly hours (Backlog; the ADR is merged, the feature does not exist) | #160 |
| SCRUM-186 Root README and test strategy describe today's Escala | #148 |
| SCRUM-195 Security review and updated threat model (in progress) | #156 |
| SCRUM-196 Degraded modes shown: IPMA down and AI down | #163 |
| SCRUM-201 AI prompt v2, measured on new cases (in review) | #158 |

### Without an issue key

- #137 and #139: documents and slides of the Sprint 2 delivery.
- `bbf66b1` "Fixing tempo" (2026-11-29) and `fe2e11b` "Fixing VM shutdown" (2026-11-30): two commits made directly on `main`, with no pull request. The second one brings the JVM settings, the autoscaler limits and the trace sampling listed in [Configuration](#configuration-by-environment).

### Not merged yet

Open on 2026-12-29. None of this is in `main` at `a17f498`.

| Issue | Pull requests | Note |
|---|---|---|
| **SCRUM-202 Publishing a week undoes a cover or a swap accepted while the supervisor was editing it** | #168 | The bug is in `main`. See [Known problems](#known-problems) |
| SCRUM-204 A member can accept two covers that together break the minimum rest or the weekly hours | #172 (after #168), #175 (web part, after #173) | The bug is in `main` |
| SCRUM-81 Warn about certifications that expire soon | #165 | Brings the migration `V31__certification_warning.sql` |
| SCRUM-182 Improve the design and make the app responsive (feedback) | #169, #173 | Web only |
| SCRUM-184 Schedule, shift and notifications redesigned for the phone | #166, then #167 | Web only; changes labels used in the QA checklist |
| SCRUM-189 Accessibility review | #178 (after #175) | Web only: ten corrections. The part that a person tests is not done yet |
| SCRUM-190 Performance and scalability evidence | #171, #174, #176 (draft) | #174 changes the nginx configuration of the three environments. #176 is the load test, and also changes `escala-api`: opening a week reads its slots in one query, not one for each shift |
| SCRUM-191 Architecture views that match the code | #179 (draft) | Documents only |
| SCRUM-195 Security review and updated threat model | #170 | Document and tests |
| No issue key | #138 (Dependabot, `css-what`) | Conflicts with `main` |

[TODO: which of these enter the release, Diogo Costa and Diogo Pereira. After the cut only fixes go into the release branch.]

## Database migrations

Each service runs its own migrations when it starts (ADR 0019). v0.5.0 is at V16 (`escala-api`) and V3 (`elegibilidade-worker`), so qa and prod run V17 to V30 and V4 to V5 on the first start. dev has run them all. No older migration was changed since `bc34682`.

"Safe for 0.5.0?" says whether 0.5.0 still works on a database that has the migration.

### `escala-api` (`apps/escala-api/src/main/resources/db/migration`)

| Version | What it does | PR | Safe for 0.5.0? |
|---|---|---|---|
| V17 | Table `swap_request`; two columns and two types in `notification` | #113 | Migration yes, **rows no** |
| V18 | `notification.slot_id` and the type that asks for the presence | #117 | Migration yes, **rows no** |
| V19 | Accepted swaps, and the type "swap applied" | #118 | Migration yes, **rows no** |
| **V20** | `assignment.evaluation_event_id` and **`assignment.changed_at`, `NOT NULL` with no default**; tables `swap_check` and `assignment_confirmation` | #120 | **No.** 0.5.0 does not write `changed_at`, so every new assignment fails |
| V21 | `slot.presence_status` accepts `NO_ANSWER`; one more notification type | #123 | Migration yes, **rows no** |
| V22 | `slot.requires_tas`, default `false` | #128 | Yes |
| V23 | `member.service_type`, default `PROFESSIONAL`; the seeded *Synthetic Member* becomes a volunteer | #130 | Yes |
| V24 | `piquete.driver_licence_class`, nullable | #141 | Yes |
| V25 | `outbox_event.traceparent`, nullable | #142 | Yes |
| V26 | Table `corps_settings`; the states of an approval in swaps, cover requests and cover offers; five notification types | #144 | Migration yes, **rows no** |
| V27 | Table `cover_balance_preference`, and indexes | #154 | Yes |
| V28 | Tables `hour_limits` (40, 24, 10 and 8 hours) and `hour_limit_change` | #153 | Yes |
| V29 | Table `extra_hours_request`; five notification types | #162 | Migration yes, **rows no** |
| V30 | Two limits in `corps_settings`; table `cover_overload_warning`; one notification type | #164 | Migration yes, **rows no** |

"Rows no" means that the new version writes values that 0.5.0 cannot read. The SQL in [Rollback](#rollback) puts them back.

"Yes" comes from reading the migration: a new table, or a new column that is nullable or has a default. Part of it was also [tried](#what-was-tested-and-what-was-not): 0.5.0 created a shift and started a publication on V30. Registering a member with 0.5.0 on V30, and its worker on V5, were not tried.

### `elegibilidade-worker` (`apps/elegibilidade-worker/src/main/resources/db/migration`)

| Version | What it does | PR | Safe for 0.5.0? |
|---|---|---|---|
| V4 | `outbox_event.traceparent`, nullable | #142 | Yes |
| V5 | Four nullable columns in `evaluation`, with the hour limits used | #153 | Yes |

V20 does not keep the rule of [Deploy](../operations/deployment-and-operations.md#deploy) that a migration works with the previous version of the service. A merged migration is never edited, so the fix is either the first line of the rollback SQL or a new migration that gives `changed_at` a default. [TODO: decide, Diogo Costa and the author of SCRUM-79]

## Configuration by environment

What changes when an environment goes from 0.5.0 to this release. "Before" is the manifest of 0.5.0. dev already runs `main`, so all of this is there; the dev column is only for comparison.

| Setting | dev | qa | prod | Where |
|---|---|---|---|---|
| Secret `claude-code-auth`, key `token` → `CLAUDE_CODE_OAUTH_TOKEN` | yes | **new** | none (AI off) | `infra/k8s/<env>/elegibilidade-worker/` (#121) |
| `AI_ENABLED`, the same in both services | `true` | `true` | `false` | ConfigMaps, no change |
| `escala-api` memory limit | 448Mi | 448Mi (before: 640Mi) | 448Mi (before: 768Mi) | `deployment.yaml` |
| `elegibilidade-worker` memory limit | 512Mi | 512Mi (before: 1Gi) | 512Mi (before: 768Mi) | `deployment.yaml` |
| `JAVA_OPTS`: heap up to 60 % of the limit, serial GC, first-tier compiler | yes | new | new | ConfigMaps |
| Pods of `escala-api` and `web` (autoscaler) | 1 | 1 (before: 1 to 2) | 1 to 2 (before: 2 to 4) | `hpa.yaml` |
| Pods of `elegibilidade-worker` (autoscaler) | 1 | 1 (before: 1 to 2) | 1 to 2 (before: 1 to 4) | `hpa.yaml` |
| Share of traces kept (`OTEL_TRACES_SAMPLER_ARG`) | 0.25 | 0.25 (before: all) | 0.1 (before: all) | ConfigMaps |
| `startupProbe` of the two Java services, up to 5 minutes | yes | new | new | `deployment.yaml` (#116) |
| RabbitMQ: StatefulSet with the volume `data-rabbitmq-0` (512Mi) in place of the Deployment, limit 256Mi (before: 512Mi) | yes | new | new | `shared/rabbitmq.yaml` (#143) |
| RabbitMQ policy `free-text-dlq-7-days` on `worker.extracao-pedida.dlq` | yes | new | new | `shared/rabbitmq-config.yaml` (#156) |

- **The token on qa.** The reference is not optional: without the Secret the worker pod does not start. This is the first time that it reaches qa.
- **Memory of the worker with AI on.** The comment beside the qa limit adds up to more than the limit: 381Mi measured plus a peak of 191 MiB is 572 MiB, for a limit of 512Mi. Those numbers are from 2026-11-23, before the smaller JVM settings of 2026-11-30. The AI test on dev passed with the same 512Mi on 2026-12-04. [TODO: watch the restarts of the worker on qa while free text is sent, Diogo Costa]
- **The VM is short of memory with the three environments running.** On 2026-12-01 every free text on dev timed out until qa and prod were scaled down ([record](../testing/functional/2026-12-04-ai-on-dev.md)). Start the environments one at a time.
- **New optional variables.** They have defaults in the code and are not set in any ConfigMap:
  - `escala-api`: `SHIFT_CONFIRMATION_ANSWER_DEADLINE_HOURS` (4) and `SWAP_MINIMUM_NOTICE` (`PT2H`);
  - `elegibilidade-worker`: `MAX_WEEKLY_HOURS_PROFESSIONAL` (40), `MAX_WEEKLY_HOURS_VOLUNTEER` (24), `MAX_EXTRA_HOURS_PROFESSIONAL` (10), `MAX_EXTRA_HOURS_VOLUNTEER` (8), `VOLUNTEER_SHIFT_LIMIT` (12), and `MIN_REST_AFTER_SHORT_SHIFT`, `_DAY_`, `_NIGHT_` and `_FULL_DAY_SHIFT` (11, 24, 48 and 72).
- **Changed in the app, not in a file:** the hour limits, the supervisor approval and the warning about members who cover often are now in Settings, for the admin.
- **The two services go together.** The event `AvaliacaoPedida` now requires `serviceType`, and the rules engine is `REGRAS_V6`.

## Upgrade: 0.5.0 → X.Y.Z

### Before the cut

- qa answers `200` again.
- The pull requests of [Not merged yet](#not-merged-yet) that enter are merged, and the Build on `main` is green.
- The number of the version is chosen. The workflow accepts only a branch named `release/MAJOR.MINOR.PATCH`.

### 1. Cut the release from the latest `main`

```bash
git checkout main && git pull
git checkout -b release/X.Y.Z
```

Run the two commands of AC1 **before the push**, because the push starts the build and the deploy to qa:

```bash
git log --oneline origin/main..release/X.Y.Z
git log --oneline release/X.Y.Z..origin/main
```

**Both must print nothing.** The first shows commits of the release that are not in `main`. The second shows commits of `main` that the release does not have: it is the one that would have caught v0.5.0. Keep the output, with the date, in SCRUM-198.

```bash
git push -u origin release/X.Y.Z
```

The pipeline builds `X.Y.Z-rc.<n>` and publishes `deploy/qa`.

### 2. Install on qa

1. **Check that the queues are empty.** The broker changes from a Deployment without a volume to a StatefulSet, so any message still in it is lost once:

   ```bash
   kubectl -n escala-qa exec deploy/rabbitmq -- rabbitmqctl list_queues -q name messages
   ```

   A message in `worker.extracao-pedida.dlq` holds what a member wrote: let it go with the old broker. If the broker of qa is stopped, there is nothing to check, because it has no volume.
2. Click **Sync** on `escala-qa` in Argo CD.
3. **Check the installation:**
   - `/api/actuator/health` answers `200`;
   - the log of `escala-api` says that Flyway applied up to V30, or V31 if #165 entered, and the log of `elegibilidade-worker` up to V5;
   - `kubectl -n escala-qa get pvc data-rabbitmq-0` shows `Bound`;
   - `kubectl -n escala-qa exec rabbitmq-0 -- rabbitmqctl list_queues -q name messages` shows every DLQ at 0.
4. **Run the [QA checklist](qa-checklist.md).** Its five principal journeys must pass before prod (AC2).
5. **Fix what qa finds** with pull requests into `release/X.Y.Z`: fixes only. Each merge makes a new candidate and needs a new Sync. From then on, the first command of AC1 lists only those fixes.

### 3. Install on prod

1. Take a backup of both databases:

   ```bash
   kubectl -n escala-prod create job --from=cronjob/backup-pg-escala-api backup-api-before-release
   kubectl -n escala-prod create job --from=cronjob/backup-pg-elegibilidade-worker backup-worker-before-release
   ```
2. Check that the queues of `escala-prod` are empty, as on qa.
3. Publish the GitHub Release `vX.Y.Z` with `release/X.Y.Z` as the target. The pipeline retags the images that qa tested and publishes `deploy/prod`. Approve `production` if asked.
4. Click **Sync** on `escala-prod`.
5. **Check prod (AC3):**
   - `/api/actuator/health` answers `200`;
   - `git fetch origin && git log -n 1 origin/deploy/prod` shows `X.Y.Z`;
   - Flyway, the volume and the DLQs as on qa;
   - *When I can't* shows only the form, because AI is off on prod.

### 4. Finish

- Open a pull request from `release/X.Y.Z` into `main`, and delete the branch after the merge.
- Rename this file to `docs/releases/vX.Y.Z.md`, set its status, and paste it into the GitHub Release.

## Rollback

The command, from the [README](../../README.md#releasing-git-flow):

```bash
gh workflow run rollback.yml -f environment=prod -f tag=0.5.0
```

Then click **Sync** on `escala-prod`. A rollback does not undo the database, so the SQL below comes first.

### Steps

1. **Take a backup**, as in the upgrade. The SQL deletes notifications.
2. **Drain the work in flight.** Wait until `escala_outbox_pending` is 0 and the queues are empty: 0.5.0 does not know the new fields of the events.
3. **Run this SQL** in the database of `escala-api`. It can run more than once.

   ```sql
   BEGIN;
   -- V20: 0.5.0 does not write this column
   ALTER TABLE assignment ALTER COLUMN changed_at SET DEFAULT now();
   -- the 16 notification types that 0.5.0 does not know
   DELETE FROM notification WHERE type NOT IN ('WEEKLY_SCHEDULE_PUBLISHED', 'ADDED_TO_SHIFT', 'REMOVED_FROM_SHIFT',
     'SHIFT_TIMES_CHANGED', 'SHIFT_CANCELLED', 'SLOT_OPENED', 'COVER_REQUESTED', 'COVER_ESCALATED', 'COVER_FILLED');
   -- V21: nobody answered in time; for 0.5.0, the member can't come
   UPDATE slot SET presence_status = 'CANNOT_COME' WHERE presence_status = 'NO_ANSWER';
   -- V26: covers waiting for the supervisor are open again, and the member who accepted can accept again
   UPDATE cover_offer o SET status = 'OFFERED', accepted_at = NULL FROM cover_request r
     WHERE r.id = o.cover_request_id AND r.status = 'AWAITING' AND o.member_id = r.awaiting_member_id;
   UPDATE cover_request SET status = 'OPEN', awaiting_member_id = NULL, awaiting_since = NULL WHERE status = 'AWAITING';
   UPDATE cover_offer SET withdrawn_reason = 'UNAVAILABLE' WHERE withdrawn_reason = 'REJECTED';
   COMMIT;
   ```

   In the cluster, with the SQL saved in `rollback.sql` (only Diogo Costa has access today, SCRUM-92):

   ```bash
   kubectl -n escala-prod exec -i pg-escala-api-0 -- sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < rollback.sql
   ```
4. **Run the workflow and click Sync.**
5. **Run the SQL again.** The new version may have written rows between step 3 and the moment it stopped.
6. **Check more than the health.** Sign in as *Synthetic Supervisor*, open the current week and the notifications, and publish a week. Check that the DLQs are empty, and open a Jira Bug.

**To go forward again**, install the release as before. No SQL is needed. The deleted notifications do not come back.

### What was tested, and what was not

The SQL was tested on 2026-12-29 with `escala-api` built from `bc34682` and from `a17f498`, on one PostgreSQL 17 made for the test. All the data was synthetic.

The new version wrote its own rows, through its API and its scheduler: a cover waiting for the supervisor, a cover that the supervisor rejected, and a member who did not answer in time. No broker and no worker were running, so SQL put in what the worker would have answered.

| Step | Result |
|---|---|
| 0.5.0 creates the database, then the new version starts on it | Flyway applied V17 to V30; readiness `200` |
| 0.5.0 on that database, with those rows and **no SQL** | It starts and **readiness is `200`**. The notifications, the week with the unanswered shift, the accepting of a cover and the publishing of a week answer `500` (`No enum constant … NO_ANSWER`, and `changed_at` without a value) |
| The SQL, twice, then 0.5.0 again | The notifications and the weeks answer `200`. The member who was waiting for the supervisor accepts again (`200`), the one who was rejected cannot (`409`), and the cover of the unanswered shift is accepted (`200`). A new shift is created (`201`), and a publication starts (`202`) |
| The new version again, with no SQL | Readiness `200`. The notifications and the three weeks answer `200`, and a new shift is created |

An earlier test the same day put one row of each of the 16 new notification types in by SQL: the same SQL removes them all.

**Not tested:**

- the end of a publication on 0.5.0, which needs the answer of the worker, and the worker of 0.5.0 on V5;
- swaps that are waiting. 0.5.0 has no swaps, so they stay in their table until the new version returns;
- the workflow with these versions, the cluster, and the time that it takes.

A rollback has never been rehearsed on prod. [TODO: rehearse X.Y.Z → 0.5.0 → X.Y.Z on qa before 2027-01-02, Diogo Costa]

### Two ways back, with different manifests

| Way | Images | Manifests |
|---|---|---|
| The *Rollback* workflow | 0.5.0 | Those of the branch it runs on, `main` by default. The broker keeps its volume and the **limits stay small**: 448Mi for `escala-api`, 512Mi for the worker. The images of 0.5.0 do not read `JAVA_OPTS` (they fix the heap at 70 % of the limit) and ran on prod with 768Mi, so watch for `OOMKilled` |
| *History and rollback* in Argo CD | 0.5.0 | Those of 0.5.0: 768Mi, at least 2 pods, and the **broker without a volume**, so its messages are lost again |

[TODO: choose one, Diogo Costa. The steps above assume the workflow.]

## Known problems

**In the app:**

- **Publishing undoes a cover or a swap** accepted while the supervisor was editing the week (SCRUM-202, fixed in #168). Until #168 is in, publish a week before anyone accepts a cover or a swap on it, and do not publish it again after that.
- **Two covers can break the rules together.** A member can accept two covers that break the minimum rest or the weekly hours (SCRUM-204, fixed in #172).
- **A cover request can stay open** after the supervisor fills the slot by publishing, so two members can end up on it (SCRUM-205).
- **A swap that is waiting is lost without a message** when the supervisor changes one of its shifts (SCRUM-206).
- **AI turned off while a member is writing:** the member gets the form but loses the text ([record](../operations/rehearsals/2026-12-26-ai-down.md)).
- **A slow model looks like a text without dates.** The member reads "No dates found in your message", although the text was never read.

**In operations:**

- **AI is off on prod**, so members there use the form.
- **An unexpected error is logged with its message**, which may hold what a member wrote (SCRUM-208).
- **The backups stay on the VM's disk** (SCRUM-91), and only Diogo Costa has access to the cluster (SCRUM-92).
- **No alerts are defined** (see [Observability](../operations/deployment-and-operations.md#observability)).
- **`infra/argocd/apps.yaml` still turns on the automatic sync** of dev and qa. It has been off in the cluster since 2026-11-29. Applying the file again would turn it back on.
- **Sign-in is simulated in every environment**, prod included (ADR 0006), so only synthetic members may exist.

## Done when

- [ ] The version number and the owner are written here
- [ ] The two commands of AC1 printed nothing on the day of the cut
- [ ] The tables match what is in `release/X.Y.Z`
- [ ] The five principal journeys of the [QA checklist](qa-checklist.md) passed on qa
- [ ] The rollback is rehearsed, or written here as not rehearsed
- [ ] prod shows `X.Y.Z` and answers `200`
- [ ] The [demonstration](demo-script.md) was rehearsed and its plan B is recorded
- [ ] Reviewed by Diogo Costa, and pasted into the GitHub Release `vX.Y.Z`
