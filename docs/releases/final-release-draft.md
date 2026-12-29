# Release notes — vX.Y.Z (draft)

| Field | Value |
|---|---|
| Status | Draft |
| Version | `vX.Y.Z` [TODO: choose the number, Diogo Costa] |
| Owner | Diogo Costa (release and deploy), to be confirmed [TODO: confirm, Diogo Costa] |
| Prepared by | Diogo Pereira, with AI assistance (Claude) |
| Jira | SCRUM-198 Sprint 3 deliverable 15 - Final release and technical demonstration |
| Sprint | Sprint 3 (delivery on 2027-01-03) |
| Dates | Tests on dev: [TODO: date, Diogo Pereira]. Prod on 2027-01-02 |
| Previous release | [v0.5.0](https://github.com/DiogoC0307/LABDSOF_2627_1221137_1211439_1211514_1250505/releases/tag/v0.5.0), commit `bc34682`, on prod since 2026-12-06 (`deploy/prod`: `0.5.0`) |
| Content | `main` at `3fbc95f` (2026-12-29) |
| Tested commit | [TODO: the commit tested on dev, which is also the one of the release, Diogo Pereira] |
| Last updated | 2026-12-29 |

> **ℹ️ About this page.** This is the draft of the notes of the final release, for the release owner. It lists what changed on `main` since the commit of v0.5.0, the new migrations and configuration, and the steps to install and to go back. The process is the one in the [README](../../README.md#releasing-git-flow) and in [Deployment and Operations](../operations/deployment-and-operations.md), except for one thing: [this version does not go through qa](#this-version-does-not-go-through-qa). Pull requests merged after `3fbc95f` must be moved from [Not merged yet](#not-merged-yet) to the tables above it. The hand tests are in the [test checklist](qa-checklist.md) and the demonstration is in the [demo script](demo-script.md).

## Read this first

1. **This version does not go through qa.** It is tested on dev and goes from there to prod. [What that means, and what is lost](#this-version-does-not-go-through-qa).
2. **Cut the release from the latest `main`**, which is also the commit that was tested, and prove it with the [commands of step 3](#3-cut-the-release-from-the-tested-commit). v0.5.0 was cut from a commit of 2026-11-29. When it reached qa on 2026-12-06, `main` already had 104 commits that v0.5.0 did not have.
3. **v0.5.0 is older than v0.4.0.** The commit of v0.5.0 is an ancestor of the commit of v0.4.0 (`be52ae7`). `deploy/prod` had 0.4.0 since 2026-11-29, so on 2026-12-06 prod went back to older code: it lost today's piquete (SCRUM-78, #110) and the smaller resource limits (SCRUM-174, #114). Both come back with this release.
4. **Going back to 0.5.0 needs SQL first.** Without it 0.5.0 starts and reports healthy, but the schedule, the notifications and the accepting of covers can answer `500`. See [Rollback](#rollback).
5. **Decide on #168 before the cut.** Without it, publishing a week undoes the covers and swaps accepted while the supervisor was editing it (SCRUM-202).

## This version does not go through qa

| Question | Answer |
|---|---|
| Who decided | Diogo Costa, who runs the VM. He told Diogo Pereira |
| When | 2026-12-29 |
| Why | dev, qa and prod share one VM, and it does not cope with qa running. On 2026-12-01 every free text on dev timed out until qa and prod were scaled down ([record](../testing/functional/2026-12-04-ai-on-dev.md)) |
| What happens instead | The [test checklist](qa-checklist.md) runs on dev, on one commit of `main`. The release is cut from that same commit and goes to prod |
| What stays the same | The push of `release/X.Y.Z` still builds the images that prod needs and publishes `deploy/qa`. **Nobody clicks Sync on `escala-qa`** |

**One criterion of the Definition of Done is not met in this version:** "it is in qa (…) before the Sprint Review". AC2 of SCRUM-198 also asks for the principal journeys on qa: here they are done on dev.

What is lost:

1. **The migrations run on a database of 0.5.0 for the first time on prod.** dev ran them one by one, as each pull request was merged. Two things make up for it:
   - the [backup](#4-install-on-prod) of both databases just before;
   - a rehearsal of the upgrade on Docker Compose, from a database made by 0.5.0 with members, a published week and a cover. **It passed on 2026-12-29**, with #166 to #188 together: Flyway applied V17 to V31 in `escala-api` and V4 and V5 in `elegibilidade-worker` in 0.2 seconds, all the data was still there, the published week opened, and the logs had no `ERROR`.
2. **The Kubernetes files of prod go from 0.5.0 to this version in one step, for the first time.** The broker gets a volume, and the two Java services get less memory (see [Configuration](#configuration-by-environment)). Docker Compose does not test this, so look at the pods and the queues right after the Sync.
3. **The images are built again.** The push of the release branch builds them from the tested commit, and prod gets those. It is the same code, but not always the same images that dev ran. When v0.4.0 was cut in this way, from a commit that dev already had, the second build gave the same three images. That is not guaranteed, so [step 3](#3-cut-the-release-from-the-tested-commit) compares them.
4. **The rollback is not rehearsed on a cluster** (see [Rollback](#what-was-tested-and-what-was-not)).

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
- **Expiring certifications.** The admin sees, above the member list, the certifications that have expired or expire within 30 days. The number of days is in Settings.
- **Extra hours.** Professionals register a shift extension or an off-hours call-out, and a supervisor decides.
- **New look and app shell**, made for the phone.
- **AI.** Prompt v2 reads more ways of saying when a member can't serve. The model has 7 s to answer, then the member gets the form.
- **Operations.** The broker keeps its messages across a restart, one trace follows a request through the outbox, and IPMA down and AI down were rehearsed.

## What changed since v0.5.0

Issues and pull requests come from the merges in `git log bc34682..3fbc95f`; titles, types and states come from Jira on 2026-12-29. Every issue is Done in Jira unless the table says otherwise.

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
| SCRUM-81 Warn about certifications that expire soon | #165 |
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

Open on 2026-12-29. None of this is in `main` at `3fbc95f`.

| Issue | Pull requests | Note |
|---|---|---|
| **SCRUM-202 Publishing a week undoes a cover or a swap accepted while the supervisor was editing it** | #168 | The bug is in `main`. See [Known problems](#known-problems) |
| SCRUM-204 A member can accept two covers that together break the minimum rest or the weekly hours | #172 (after #168), #175 (web part, after #173) | The bug is in `main` |
| SCRUM-218 A member who can't come is asked again, or reads "Thanks, you're coming", once a colleague takes the shift | #185 | The bug is in `main`. `escala-api` only, no migration |
| SCRUM-222 After a swap or a new publication, a member can lose the shift without ever being asked to confirm | #187 (draft, after #168 and #172, and not without #185) | The bug is in `main`. `escala-api` only, no migration. See [Known problems](#known-problems) |
| SCRUM-208 An unexpected error is logged with its message, which may hold what a member wrote | #182 | The bug is in `main`. Both services, no migration |
| SCRUM-182 Improve the design and make the app responsive (feedback) | #169, #173, #181 (after #180), #184 (after #181), #186 (after #184) | Web only. #181 has only pictures and documents |
| SCRUM-221 Correct what still delays a newcomer | #188 (draft, after #186) | Web only, and a part of the issue: a notification of the member's shifts opens its week |
| SCRUM-184 Schedule, shift and notifications redesigned for the phone | #166, then #167 | Web only; changes labels used in the test checklist |
| SCRUM-189 Accessibility review | #178 (after #175), #180 (after #178) | Web only: ten corrections, and the focus of the keyboard. The part that a person tests is not done yet |
| SCRUM-190 Performance and scalability evidence | #171, #174, #176 | #174 changes the nginx configuration of the three environments. #176 is the load test, and also changes `escala-api`: opening a week reads its slots in one query, not one for each shift |
| SCRUM-191 Architecture views that match the code | #179 | Documents only |
| SCRUM-195 Security review and updated threat model | #170 | Document and tests |
| SCRUM-217 Load a synthetic corps with one command | #183 | A tool outside the apps |
| No issue key | #138 (Dependabot, `css-what`) | Conflicts with `main` |

[TODO: which of these enter the release, Diogo Costa and Diogo Pereira. Once the tests on dev start, only fixes go into `main`, and each fix means testing again.]

## Database migrations

Each service runs its own migrations when it starts (ADR 0019). v0.5.0 is at V16 (`escala-api`) and V3 (`elegibilidade-worker`), so prod runs V17 to V31 and V4 to V5 on the first start. dev runs each one at the first Sync after its merge. No older migration was changed since `bc34682`.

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
| V31 | `corps_settings.certification_warning_days`, default 30 | #165 | Yes |

"Rows no" means that the new version writes values that 0.5.0 cannot read. The SQL in [Rollback](#rollback) puts them back.

"Yes" comes from reading the migration: a new table, or a new column that is nullable or has a default. Part of it was also [tried](#what-was-tested-and-what-was-not): 0.5.0 created a shift and started a publication on V30. Registering a member with 0.5.0 on V30, its worker on V5, and anything on V31 were not tried.

### `elegibilidade-worker` (`apps/elegibilidade-worker/src/main/resources/db/migration`)

| Version | What it does | PR | Safe for 0.5.0? |
|---|---|---|---|
| V4 | `outbox_event.traceparent`, nullable | #142 | Yes |
| V5 | Four nullable columns in `evaluation`, with the hour limits used | #153 | Yes |

V20 does not keep the rule of [Deploy](../operations/deployment-and-operations.md#deploy) that a migration works with the previous version of the service. A merged migration is never edited, so the fix is either the first line of the rollback SQL or a new migration that gives `changed_at` a default. [TODO: decide, Diogo Costa and the author of SCRUM-79]

## Configuration by environment

What changes when prod goes from 0.5.0 to this release. "Before" is the manifest of 0.5.0. dev already runs `main`, so all of this is there; the dev column is only for comparison.

| Setting | dev | prod | Where |
|---|---|---|---|
| Secret `claude-code-auth`, key `token` → `CLAUDE_CODE_OAUTH_TOKEN` | yes | none (AI off) | `infra/k8s/<env>/elegibilidade-worker/` (#121) |
| `AI_ENABLED`, the same in both services | `true` | `false` | ConfigMaps, no change |
| `escala-api` memory limit | 448Mi | 448Mi (before: 768Mi) | `deployment.yaml` |
| `elegibilidade-worker` memory limit | 512Mi | 512Mi (before: 768Mi) | `deployment.yaml` |
| `JAVA_OPTS`: heap up to 60 % of the limit, serial GC, first-tier compiler | yes | new | ConfigMaps |
| Pods of `escala-api` and `web` (autoscaler) | 1 | 1 to 2 (before: 2 to 4) | `hpa.yaml` |
| Pods of `elegibilidade-worker` (autoscaler) | 1 | 1 to 2 (before: 1 to 4) | `hpa.yaml` |
| Share of traces kept (`OTEL_TRACES_SAMPLER_ARG`) | 0.25 | 0.1 (before: all) | ConfigMaps |
| `startupProbe` of the two Java services, up to 5 minutes | yes | new | `deployment.yaml` (#116) |
| RabbitMQ: StatefulSet with the volume `data-rabbitmq-0` (512Mi) in place of the Deployment, limit 256Mi (before: 512Mi) | yes | new | `shared/rabbitmq.yaml` (#143) |
| RabbitMQ policy `free-text-dlq-7-days` on `worker.extracao-pedida.dlq` | yes | new | `shared/rabbitmq-config.yaml` (#156) |

qa is not in the table, because this version is not installed there. Its files are in `infra/k8s/qa`.

- **AI is on on dev and off on prod.** What the tests on dev show about free text does not happen on prod, where members use the form.
- **Memory of the worker with AI on.** The comment beside the limit of dev adds up to more than the limit: 381Mi measured plus a peak of 191 MiB is 572 MiB, for a limit of 512Mi. Those numbers are from 2026-11-23, before the smaller JVM settings of 2026-11-30. The AI test on dev passed with the same 512Mi on 2026-12-04. Step 7.3 of the checklist looks at the restarts of the worker. prod has AI off.
- **New optional variables.** They have defaults in the code and are not set in any ConfigMap:
  - `escala-api`: `SHIFT_CONFIRMATION_ANSWER_DEADLINE_HOURS` (4) and `SWAP_MINIMUM_NOTICE` (`PT2H`);
  - `elegibilidade-worker`: `MAX_WEEKLY_HOURS_PROFESSIONAL` (40), `MAX_WEEKLY_HOURS_VOLUNTEER` (24), `MAX_EXTRA_HOURS_PROFESSIONAL` (10), `MAX_EXTRA_HOURS_VOLUNTEER` (8), `VOLUNTEER_SHIFT_LIMIT` (12), and `MIN_REST_AFTER_SHORT_SHIFT`, `_DAY_`, `_NIGHT_` and `_FULL_DAY_SHIFT` (11, 24, 48 and 72).
- **Changed in the app, not in a file:** the hour limits, the supervisor approval and the warning about members who cover often are now in Settings, for the admin.
- **The two services go together.** The event `AvaliacaoPedida` now requires `serviceType`, and the rules engine is `REGRAS_V6`.

## Upgrade: 0.5.0 → X.Y.Z

In these steps, **the tested commit** is one commit of `main`: the tests on dev, the release branch and prod all use it.

### 1. Stop `main` at one commit

- The pull requests of [Not merged yet](#not-merged-yet) that enter are merged, and the runs of *Build* and *Deploy DEV* on the last one are green.
- The number of the version is chosen. The workflow accepts only a branch named `release/MAJOR.MINOR.PATCH`.
- **From here until step 3 is done, nobody merges into `main`.** Its last commit is the tested commit:

  ```bash
  git fetch origin
  git rev-parse origin/main
  git log -n 1 origin/deploy/dev
  ```

  The second and the third command must name the same commit. Keep it in SCRUM-198. It goes into the table at the top of this page only after step 3, because a change to this page is also a commit on `main`.
- Click **Sync** on `escala-dev` in Argo CD, and wait until it says *Synced* and *Healthy*. Automatic sync is off, so without the click dev keeps the version it had.

### 2. Test on dev

1. **Run the [test checklist](qa-checklist.md).** Its five principal journeys must pass before the release branch exists (AC2, on dev and not on qa).
2. **Fix what the tests find** with pull requests into `main`: fixes only. The last commit is then a new one, so go back to step 1 and do the five journeys again.

### 3. Cut the release from the tested commit

1. **Before the push, Diogo Costa checks in Argo CD that automatic sync is off on `escala-qa`.** The push publishes `deploy/qa`. With automatic sync on, qa would start on the VM by itself.
2. Create the branch, and check it **before the push**:

   ```bash
   git fetch origin
   git rev-parse origin/main
   git checkout -b release/X.Y.Z origin/main
   git log --oneline origin/main..release/X.Y.Z
   git log --oneline release/X.Y.Z..origin/main
   ```

   - The second command must print the tested commit. If it prints another one, somebody merged after the tests: go back to step 1.
   - **The last two must print nothing** (AC1). The first of them shows commits of the release that are not in `main`. The other shows commits of `main` that the release does not have: it is the one that would have caught v0.5.0. Keep the output, with the date, in SCRUM-198.
3. Push it:

   ```bash
   git push -u origin release/X.Y.Z
   ```

   The workflow *Deploy QA* builds the images again, with the tested commit and `X.Y.Z-rc.<n>` as tags, and publishes `deploy/qa`. **Nobody clicks Sync on `escala-qa`.** `main` can move again.
4. **Wait until *Deploy QA* is green.** *Deploy PROD* takes the images tagged with the tested commit. dev already made that tag, so nothing stops a release that is published too soon.
5. **Compare the images** with the ones that dev ran:

   ```bash
   gh run list --commit <tested commit> --json databaseId,workflowName
   gh run view <run of Deploy DEV> --log | grep "exporting manifest sha256"
   gh run view <run of Deploy QA> --log | grep "exporting manifest sha256"
   ```

   Each run prints one `sha256` for each of the three images. If they are the same in both runs, prod gets the images that were tested. If not, the code is the same, but the images are not. To test them too, put them on dev, click Sync on `escala-dev` and do the five journeys again. This way was not tried yet:

   ```bash
   gh workflow run rollback.yml -f environment=dev -f tag=X.Y.Z-rc.<n>
   ```
6. **If something still has to change after the push**, correct it on `main` and do steps 1 and 2 again. Then bring the branch to the new tested commit, before anything else is merged, and repeat from 4:

   ```bash
   git fetch origin
   git push origin origin/main:release/X.Y.Z
   ```

### 4. Install on prod

1. Take a backup of both databases, and check that both jobs finished:

   ```bash
   kubectl -n escala-prod create job --from=cronjob/backup-pg-escala-api backup-api-before-release
   kubectl -n escala-prod create job --from=cronjob/backup-pg-elegibilidade-worker backup-worker-before-release
   kubectl -n escala-prod get jobs
   ```

   The command to restore one is in the [README](../../README.md#database-backups).
2. **Check that the queues are empty.** The broker changes from a Deployment without a volume to a StatefulSet, so any message still in it is lost once:

   ```bash
   kubectl -n escala-prod exec deploy/rabbitmq -- rabbitmqctl list_queues -q name messages
   ```
3. Publish the GitHub Release `vX.Y.Z` with `release/X.Y.Z` as the target. The pipeline gives the images of step 3 the tag `X.Y.Z` and publishes `deploy/prod`. Approve `production` if asked.
4. **Warn the team, then click Sync on `escala-prod`. Until the new API answers, nobody publishes a week or accepts a cover.**
   - On Docker Compose the API did not answer for 25 seconds (rehearsal of 2026-12-29). Docker Compose stops the old version before it starts the new one.
   - On prod the old version answers until the new one is ready (`maxSurge: 1` and `maxUnavailable: 0` in `infra/k8s/prod/escala-api/deployment.yaml`), so no stop is expected. But during that time 0.5.0 works on the migrated database. Every new assignment fails (V20). If the new version has already written something that 0.5.0 cannot read, the schedule, the notifications and the accepting of covers can answer `500` (see "rows no" in [Database migrations](#database-migrations)). This was read in the files and not tried. [TODO: confirm, Diogo Costa]
   - How long it takes on the VM: on dev, the Sync of 2026-12-29 at 23:38 UTC was *Healthy* again after 2 minutes. It is not the same case: on dev the old version stops first (`maxSurge: 0`).
   - A cover that was already open in 0.5.0 can answer "Escala is checking your shifts again. Try again in a moment." to the first "Yes, I can". In the rehearsal the second one, a second later, was accepted.
5. **Check prod (AC3).** This is the first time that this version starts on a database of 0.5.0:
   - `/api/actuator/health` answers `200`;
   - `git fetch origin && git log -n 1 origin/deploy/prod` shows `X.Y.Z`;
   - the log of `escala-api` says that Flyway applied up to V31, and the log of `elegibilidade-worker` up to V5;
   - `kubectl -n escala-prod get pvc data-rabbitmq-0` shows `Bound`;
   - `kubectl -n escala-prod exec rabbitmq-0 -- rabbitmqctl list_queues -q name messages` shows every DLQ at 0;
   - `kubectl -n escala-prod get pods` shows no restarts;
   - a week that was published before the release still opens, and so do the notifications;
   - *When I can't* shows only the form, because AI is off on prod.

### 5. Finish

- If `release/X.Y.Z` got commits of its own, open a pull request from it into `main`. Then delete the branch.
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

**This rollback is not rehearsed on a cluster.** It was planned for qa, which stays off, and no rollback has ever been rehearsed on prod. [TODO: decide whether to rehearse it on Docker Compose before 2027-01-02, Diogo Costa]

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
- **A member can lose a shift without being asked if they are coming.** Whoever gets a shift in a swap or in a week published again, less than 24 hours before it, keeps the answer of the member before them. Nobody asks them, and 4 hours before the shift they can lose it. Until then the supervisor can see them as coming (SCRUM-222, fixed in #187).
- **A cover request can stay open** after the supervisor fills the slot by publishing, so two members can end up on it (SCRUM-205).
- **A swap that is waiting is lost without a message** when the supervisor changes one of its shifts (SCRUM-206).
- **AI turned off while a member is writing:** the member gets the form but loses the text ([record](../operations/rehearsals/2026-12-26-ai-down.md)).
- **A slow model looks like a text without dates.** The member reads "No dates found in your message", although the text was never read.

**In operations:**

- **AI is off on prod**, so members there use the form.
- **An unexpected error is logged with its message**, which may hold what a member wrote (SCRUM-208, fixed in #182).
- **The backups stay on the VM's disk** (SCRUM-91), and only Diogo Costa has access to the cluster (SCRUM-92).
- **No alerts are defined** (see [Observability](../operations/deployment-and-operations.md#observability)).
- **`infra/argocd/apps.yaml` still turns on the automatic sync** of dev and qa. It has been off in the cluster since 2026-11-29. Applying the file again would turn it back on, and qa would then start at the next push of a release branch.
- **Sign-in is simulated in every environment**, prod included (ADR 0006), so only synthetic members may exist.

## Done when

- [ ] The version number and the owner are written here
- [ ] The tested commit is written here, and `release/X.Y.Z` was cut from it
- [ ] The two commands of AC1 printed nothing on the day of the cut
- [ ] The tables match what is in `release/X.Y.Z`
- [ ] The five principal journeys of the [test checklist](qa-checklist.md) passed on dev, on the tested commit
- [ ] The upgrade from 0.5.0 was rehearsed on Docker Compose, and the result is written here
- [ ] The rollback is rehearsed, or written here as not rehearsed
- [ ] prod shows `X.Y.Z` and answers `200`
- [ ] The [demonstration](demo-script.md) was rehearsed and its plan B is recorded
- [ ] Reviewed by Diogo Costa, and pasted into the GitHub Release `vX.Y.Z`
