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
| Content | `main` at `3eec908` (2026-12-30) |
| Tested commit | [TODO: the commit tested on dev, which is also the one of the release, Diogo Pereira] |
| Last updated | 2026-12-30 |

> **ℹ️ About this page.** This is the draft of the notes of the final release, for the release owner. It lists what changed on `main` since the commit of v0.5.0, the new migrations and configuration, and the steps to install and to go back. The process is the one in the [README](../../README.md#releasing-git-flow) and in [Deployment and Operations](../operations/deployment-and-operations.md), except for one thing: [this version does not go through qa](#this-version-does-not-go-through-qa). A pull request merged after `3eec908` is not in the tables yet. The hand tests are in the [test checklist](qa-checklist.md) and the demonstration is in the [demo script](demo-script.md).

## Read this first

1. **This version does not go through qa.** It is tested on dev and goes from there to prod. [What that means, and what is lost](#this-version-does-not-go-through-qa).
2. **Cut the release from the latest `main`**, which is also the commit that was tested, and prove it with the [commands of step 3](#3-cut-the-release-from-the-tested-commit). v0.5.0 was cut from a commit of 2026-11-29. When it reached qa on 2026-12-06, `main` already had 104 commits that v0.5.0 did not have.
3. **v0.5.0 is older than v0.4.0.** The commit of v0.5.0 is an ancestor of the commit of v0.4.0 (`be52ae7`). `deploy/prod` had 0.4.0 since 2026-11-29, so on 2026-12-06 prod went back to older code: it lost today's piquete (SCRUM-78, #110) and the smaller resource limits (SCRUM-174, #114). Both come back with this release.
4. **Going back to 0.5.0 needs SQL first.** Without it 0.5.0 starts and reports healthy, but the schedule, the notifications and the accepting of covers can answer `500`. See [Rollback](#rollback).
5. **prod did not answer on 2026-12-30** (`503`). Turn it on before the backup: it is the [first step of the installation](#4-install-on-prod).

## This version does not go through qa

| Question | Answer |
|---|---|
| Who decided | Diogo Costa, who runs the VM, told Diogo Pereira |
| When | 2026-12-29 |
| Why | dev, qa and prod share one VM, and it does not cope with qa running. On 2026-12-01 every free text on dev timed out until qa and prod were scaled down ([record](../testing/functional/2026-12-04-ai-on-dev.md)) |
| What happens instead | The [test checklist](qa-checklist.md) runs on dev, on one commit of `main`. The release is cut from that same commit and goes to prod |
| What stays the same | The push of `release/X.Y.Z` still builds the images that prod needs and publishes `deploy/qa`. **Nobody clicks Sync on `escala-qa`** |

**One criterion of the Definition of Done is not met in this version:** "it is in qa (…) before the Sprint Review". AC2 of SCRUM-198 also asks for the principal journeys on qa: here they are done on dev.

What is lost:

1. **The migrations run on a database of 0.5.0 for the first time on prod.** dev ran them one by one, as each pull request was merged. What makes up for it:
   - the [backup](#4-install-on-prod) of both databases just before;
   - a rehearsal of the upgrade on Docker Compose, from a database made by 0.5.0 with members, a published week and a cover. **It passed on 2026-12-30 with `main` at `3eec908`** ([record](../testing/functional/2026-12-30-scrum-198-final-main/README.md)): Flyway applied V17 to V34 in `escala-api` and V4 to V8 in `elegibilidade-worker` in 0.2 seconds, all the data was still there, the published week opened, the cover that was open could be accepted, and the logs had no `ERROR`. If a pull request that changes the code enters after `3eec908`, see [what to repeat](#what-was-tested-and-what-was-not).
2. **The Kubernetes files of prod go from 0.5.0 to this version in one step, for the first time.** The broker gets a volume, and the two Java services get less memory (see [Configuration](#configuration-by-environment)). **`escala-api` does not start with what `main` gives it at `3eec908`; #214 corrects it** ([memory](#memory-of-the-two-java-services)). Docker Compose does not test this, so look at the pods and the queues right after the Sync.
3. **The images are built again.** The push of the release branch builds them from the tested commit, and prod gets those. It is the same code, but not always the same images that dev ran. When v0.4.0 was cut in this way, from a commit that dev already had, the second build gave the same three images. That is not guaranteed, so [step 3](#3-cut-the-release-from-the-tested-commit) compares them.
4. **The rollback is not rehearsed on a cluster** (see [Rollback](#what-was-tested-and-what-was-not)).

## Highlights

None of this is in v0.5.0.

- **Swaps.** A member asks a colleague to swap a published shift. The colleague accepts, the worker checks both members, and the two shifts change hands.
- **Who asked for a swap is told when the rules refuse it**, and can ask someone else from there.
- **My Shifts.** A member opens Schedule on their own week. The view is made for the phone and shows today first.
- **Covers and presence:**
  - a member gets a notification that asks them to confirm a shift before it starts;
  - a member who does not answer in time frees the slot, and the free and qualified colleagues are asked;
  - each member sees their own cover balance, and the supervisor is warned when someone covers too often.
- **Portuguese or English.** Escala opens in Portuguese on a device in Portuguese, and in English on the others. Each person can change it in the account menu, at once and without losing what they are writing. The choice belongs to the device, and stays after "Sign out" ([ADR 0025](../adr/0025-show-the-app-in-portuguese-or-english-with-our-own-dictionaries.md)).
- **When nobody accepts a cover, a supervisor assigns someone directly**, with a written reason. If the member said that they can't come, or goes over the weekly hours, the supervisor can confirm it all the same, up to the weekly limit plus the extra hours. No other rule can be passed over ([ADR 0023](../adr/0023-let-the-supervisor-override-availability-and-weekly-hours-with-a-reason.md)).
- **Supervisor approval** of swaps and covers, when the corps turns it on in Settings.
- **A swap is checked again when the supervisor approves it**, if a limit or a shift changed after it was checked.
- **What members agree on is not lost.** When the supervisor publishes a week, the covers and swaps accepted while they were editing it stay. If one of them clashes with the new week, nothing is published and the supervisor reads who is on the shift.
- **Two covers that break the rules together.** A member who gets a shift is checked again for the other covers they were asked, so they can't take two that together break the rest or the weekly hours.
- **New eligibility rules**, checked before an assignment, a swap or a cover:
  - weekly hours for professionals and volunteers;
  - minimum rest between shifts;
  - valid TAS;
  - driving licence and active-roster age limit;
  - for volunteers, shifts under 12 h and no two night shifts in a row.
- **Settings page** for the admin: hour limits with their history, supervisor approval, and the warning about members who cover often.
- **Minimum rest and volunteer shift limit in Settings.** The admin changes the six values without a new deploy: a rest for volunteers, four for professionals, and the longest shift of a volunteer. The list "Changes" says who changed each setting, and when.
- **Who else approves swaps and covers.** With the approval on, every supervisor approves, and the admin can add the admins, or everyone of a rank, also members. The lowest rank of a supervisor, which #144 brought, no longer counts. This changes RN11.
- **Expiring certifications.** The admin sees, above the member list, the certifications that have expired or expire within 30 days. The number of days is in Settings.
- **Extra hours.** Professionals register a shift extension or an off-hours call-out, and a supervisor decides.
- **New look**, made for the phone: the menu, the Schedule, the shifts, the swaps, the notifications, "When I can't" and Members.
- **Easier for who starts.** A notification about a member's shifts opens the week it speaks of, "Yes, I can" goes away once the member is on the shift, and "Discard changes" asks first when it would lose two changes or more.
- **Clear the notifications.** A member clears one, or all of those that need no answer, and can undo it.
- **Faster to open.** The first visit downloads the Schedule and not the other pages, and the app comes compressed: 221 kB in place of 959 kB. On a slow mobile network, simulated on a laptop, a member who opens the app for the first time sees the week after 3.1 seconds in place of 7.2 ([record](../testing/performance/2026-12-29-web-compression/README.md)).
- **On a slow network, a page says "Loading…"** until it knows the answer, and not that there is nothing.
- **On a slow network, the supervisor sees who can come,** and a week that was published says "Published".
- **Accessibility.** The review corrected what a machine can find on every screen, and the keyboard focus stays in its place when a button goes away ([record](../testing/functional/2026-12-30-scrum-189-accessibility/README.md)). The part that a person does, with a screen reader and a real phone, is not done yet.
- **AI.** Prompt v2 reads more ways of saying when a member can't serve. The model has 7 s to answer, then the member gets the form.
- **Operations.** The broker keeps its messages across a restart, one trace follows a request through the outbox, the nightly backups are also copied outside the cluster, and IPMA down and AI down were rehearsed.
- **A reminder comes once**, also with two copies of the API running. prod can have two.

## What changed since v0.5.0

Issues and pull requests come from the merges in `git log bc34682..3eec908`; titles, types and states come from Jira on 2026-12-30. Every issue is Done in Jira unless the table says otherwise.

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
| SCRUM-86 Assign someone directly when nobody accepts a cover (in review) | #208 |
| SCRUM-89 Fall back to the form when AI finds no dates, is off or is slow | #127 (model timeout of 7 s) |
| SCRUM-159 Record whether a member is a professional or a volunteer | #130 |
| SCRUM-160 Check the minimum rest between shifts before an assignment, swap or cover | #159 |
| SCRUM-161 Check the driving licence and the active-roster age limit | #141 |
| SCRUM-168 Check that a member's TAS is valid for a slot that requires it | #128 |
| SCRUM-169 Limit weekly hours and extra hours for professionals and volunteers | #131 |
| SCRUM-177 Let the admin change the weekly and extra hour limits in the app | #153, #155 |
| SCRUM-179 Volunteers: no two night shifts in a row, and shifts under 12 h | #161 |
| SCRUM-183 New look and app shell, made for the phone | #149 |
| SCRUM-184 Schedule, shift and notifications redesigned for the phone | #166, #167 |
| SCRUM-185 "When I can't" and Members redesigned for the phone | #157 |
| SCRUM-199 Show Escala in Portuguese or English (in review) | #210 |
| SCRUM-203 Let the admin change the minimum rest between shifts in the app | #199 |
| SCRUM-228 Clear one notification, or all of them, from my list (in review) | #201 |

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
| SCRUM-202 Publishing a week undoes a cover or a swap accepted while the supervisor was editing it | #168 |
| SCRUM-204 A member can accept two covers that together break the minimum rest or the weekly hours | #172, #175 (web part) |
| SCRUM-205 A cover request stays open after the supervisor fills the slot by publishing, so two members can end up on it (in review) | #191 |
| SCRUM-206 A swap waiting for its checks or for approval is lost without a word when the supervisor changes one of the shifts (in review) | #196 |
| SCRUM-208 An unexpected error is logged with its message, which may hold what a member wrote (in review) | #182 |
| SCRUM-215 With two replicas of the API, a member can get the same shift reminder twice (in review) | #205 |
| SCRUM-216 Publishing a week can leave the keyboard focus on nothing (in review) | #190 |
| SCRUM-218 A member who said they can't come is asked again, or reads "Thanks, you're coming", once a colleague takes the shift (in review) | #185 |
| SCRUM-219 The member who asked for a swap is never told that the rules refused it (in review) | #193, #207 and #209 (browser tests that wait for the right moment) |
| SCRUM-222 After a swap or a new publication, the member who takes the place can lose the shift without ever being asked to confirm (in review) | #187 |
| SCRUM-224 The browser tests are close to their 5-minute limit, so a slow CI machine can fail a good pull request (in review) | #189 |
| SCRUM-226 A discarded message can get its text back if the AI answers at the same moment (in review) | #192 |
| SCRUM-229 A swap waiting for the supervisor is approved with the hour limits of before, when the admin changed them in between (in review) | #203 |
| SCRUM-230 On a slow network the supervisor can't see who can come, and a published week looks not published (in review) | #206 |

### Tasks and decisions

| Item | Pull requests |
|---|---|
| SCRUM-90 Claude Code CLI login in the worker with a long-lived token as a Sealed Secret | #121, #122, #133 |
| SCRUM-91 Copy the database backups outside the cluster and test a restore | #194 |
| SCRUM-93 Keep one trace across the outbox | #142 |
| SCRUM-98 Scripted failure demo: worker down | #124 (on dev) |
| SCRUM-100 End-to-end test of the principal journey in CI | #115, #119, #202 (two tests wait for the right moment) |
| SCRUM-101 Sprint 2 deliverables page, documentation update and review preparation | #135, #136 |
| SCRUM-157 AI prompt v1, measured on new cases | #151, #152 |
| SCRUM-180 ADR 0022: admin-editable hour limits with audit (in review) | #140 |
| SCRUM-181 ADR 0023: supervisor override of availability and weekly hours (Backlog; the ADR is merged, the feature does not exist) | #160 |
| SCRUM-182 Improve the design and make the app responsive, from feedback | #169, #173, #181, #184, #186, #197 |
| SCRUM-186 Root README and test strategy describe today's Escala | #148 |
| SCRUM-189 Accessibility review (in progress) | #178, #180 |
| SCRUM-190 Performance and scalability evidence | #171, #174 (the app comes compressed), #176 (a load test; opening a week reads its slots in one query) |
| SCRUM-191 Architecture evolution narrative (in progress) | #179 |
| SCRUM-195 Security review and updated threat model (in progress) | #156, #170 |
| SCRUM-196 Degraded modes shown: IPMA down and AI down | #163 |
| SCRUM-198 Final release and technical demonstration (this page, the checklist and the demo script; Ready) | #177 |
| SCRUM-201 AI prompt v2, measured on new cases | #158 |
| SCRUM-217 Load a synthetic corps with one command (in review; a tool outside the apps) | #183 |
| SCRUM-221 Correct what still delays a newcomer (in progress) | #188, #195 |
| SCRUM-221, what each page says on a slow network (in progress) | #204 |

### Without an issue key

- #137 and #139: documents and slides of the Sprint 2 delivery.
- `bbf66b1` "Fixing tempo" (2026-11-29) and `fe2e11b` "Fixing VM shutdown" (2026-11-30): two commits made directly on `main`, with no pull request. The second one brings the JVM settings, the autoscaler limits and the trace sampling listed in [Configuration](#configuration-by-environment).

### Not merged yet

Open on 2026-12-30. None of this is in `main` at `3eec908`.

| Issue | Pull request | Note |
|---|---|---|
| SCRUM-232 `escala-api` needs more memory to start, and the worker a smaller heap | #214 | **Blocks the release**, see [memory](#memory-of-the-two-java-services). In review. [TODO: merge, Diogo Costa] |
| SCRUM-230 On a slow network, "Assign directly" gives up before the answer | #211 | In review. It corrects #208 |
| SCRUM-199 Small corrections to the app in Portuguese on a phone | #213 | In review. It corrects #210 |
| SCRUM-100 The browser tests may take 8 minutes instead of 5 | #212 | In review. Tests only |
| SCRUM-197 Known limitations and technical-debt register | #198, #200 | Documents only: this page and the install steps |

[TODO: when `main` stops, Diogo Costa and Diogo Pereira. Once the tests on dev start, only fixes go into `main`, and each fix means testing again.]

## Database migrations

Each service runs its own migrations when it starts (ADR 0019). v0.5.0 is at V16 (`escala-api`) and V3 (`elegibilidade-worker`), so on the first start prod runs every migration of the two tables below. dev runs each one at the first Sync after its merge. No older migration was changed since `bc34682`.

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
| V32 | Five columns in `hour_limits`: the four minimum rests and the shift limit of volunteers, with the values that the worker already used (11, 24, 48, 72 and 12 hours). `hour_limit_change` accepts their names | #199 | Yes |
| V32.1 | `corps_settings.admins_approve`, default no; table `corps_settings_approving_rank`. `approving_rank` stays, but the new version does not read it | #199 | Yes |
| V32.2 | Table `corps_setting_change`: the history of the other settings | #199 | Yes |
| V32.3 | `hour_limits.rest_after_volunteer_shift`, which starts with the rest after a shift under 12 hours | #199 | Yes |
| V33 | `notification.cleared_at`, nullable, and an index for the list of the bell | #201 | Yes |
| V34 | Tables `direct_check` and `exceptional_assignment`; `corps_settings.cover_alert_wait_minutes`, default 0; one nullable column in `cover_request` and one in `assignment`; one notification type | #208 | Migration yes, **rows no** |

"Rows no" means that the new version writes values that 0.5.0 cannot read. The SQL in [Rollback](#rollback) puts them back.

"Yes" comes from reading the migration: a new table, or a new column that is nullable or has a default. It was also [tried](#what-was-tested-and-what-was-not) on 2026-12-30, before V32.1 to V32.3, V34, V7 and V8 existed: on a database with V17 to V33 and V4 to V6, 0.5.0 and its worker registered a member, checked and published a week, and covered a shift.

### `elegibilidade-worker` (`apps/elegibilidade-worker/src/main/resources/db/migration`)

| Version | What it does | PR | Safe for 0.5.0? |
|---|---|---|---|
| V4 | `outbox_event.traceparent`, nullable | #142 | Yes |
| V5 | Four nullable columns in `evaluation`, with the hour limits used | #153 | Yes |
| V6 | Five nullable columns in `evaluation`, with the minimum rests and the volunteer limit used | #199 | Yes |
| V7 | One more nullable column in `evaluation`, with the rest of volunteers used | #199 | Yes |
| V8 | Two nullable columns in `evaluation`: the rules that a supervisor may pass over, and the extra hours already approved | #208 | Yes |

V20 does not keep the rule of [Deploy](../operations/deployment-and-operations.md#deploy) that a migration works with the previous version of the service. A merged migration is never edited, so the fix is either the first line of the rollback SQL or a new migration that gives `changed_at` a default. [TODO: decide, Diogo Costa and the author of SCRUM-79]

## Configuration by environment

What changes when prod goes from 0.5.0 to this release. "Before" is the manifest of 0.5.0. dev already runs `main`, so all of this is there; the dev column is only for comparison.

| Setting | dev | prod | Where |
|---|---|---|---|
| Secret `claude-code-auth`, key `token` → `CLAUDE_CODE_OAUTH_TOKEN` | yes | none (AI off) | `infra/k8s/<env>/elegibilidade-worker/` (#121) |
| `AI_ENABLED`, the same in both services | `true` | `false` | ConfigMaps, no change |
| `escala-api` [memory limit](#memory-of-the-two-java-services) | 576Mi | 576Mi (before: 768Mi) | `deployment.yaml` (#214) |
| `elegibilidade-worker` memory limit | 512Mi | 512Mi (before: 768Mi) | `deployment.yaml` |
| `JAVA_OPTS`: heap up to 40 % of the limit in `escala-api` and 25 % in `elegibilidade-worker`, serial GC, first-tier compiler | yes | new | ConfigMaps (the shares: #214) |
| Pods of `escala-api` and `web` (autoscaler) | 1 | 1 to 2 (before: 2 to 4) | `hpa.yaml` |
| Pods of `elegibilidade-worker` (autoscaler) | 1 | 1 to 2 (before: 1 to 4) | `hpa.yaml` |
| Share of traces kept (`OTEL_TRACES_SAMPLER_ARG`) | 0.25 | 0.1 (before: all) | ConfigMaps |
| `startupProbe` of the two Java services, up to 5 minutes | yes | new | `deployment.yaml` (#116) |
| RabbitMQ: StatefulSet with the volume `data-rabbitmq-0` (512Mi) in place of the Deployment, limit 256Mi (before: 512Mi) | yes | new | `shared/rabbitmq.yaml` (#143) |
| RabbitMQ policy `free-text-dlq-7-days` on `worker.extracao-pedida.dlq` | yes | new | `shared/rabbitmq-config.yaml` (#156) |
| nginx sends the app compressed, and never the answers of `/api/` | yes | new | `web/configmap.yaml` (#174) |
| The backup jobs also copy each dump to Azure Blob Storage, with the Secret `backup-offsite` | yes | new | `backup.yaml` of the two services, `shared/sealed-secret-backup-offsite.yaml` (#194) |
| `web` memory limit | 64Mi | 64Mi (before: 96Mi) | `deployment.yaml` |

qa is not in the table, because this version is not installed there. Its files are in `infra/k8s/qa`.

- **AI is on on dev and off on prod.** What the tests on dev show about free text does not happen on prod, where members use the form.
- **Memory of the worker with AI on.** The Claude Code process runs inside the worker's container and takes about 115Mi while it reads a message. With the whole heap taken as well, the worker used 461Mi of its 512Mi ([memory](#memory-of-the-two-java-services)). Step 7.3 of the checklist looks at its restarts. prod has AI off.
- **New optional variables.** They have defaults in the code and are not set in any ConfigMap:
  - `escala-api`: `SHIFT_CONFIRMATION_ANSWER_DEADLINE_HOURS` (4) and `SWAP_MINIMUM_NOTICE` (`PT2H`);
  - `elegibilidade-worker`: `MAX_WEEKLY_HOURS_PROFESSIONAL` (40), `MAX_WEEKLY_HOURS_VOLUNTEER` (24), `MAX_EXTRA_HOURS_PROFESSIONAL` (10), `MAX_EXTRA_HOURS_VOLUNTEER` (8), `VOLUNTEER_SHIFT_LIMIT` (12), and `MIN_REST_AFTER_VOLUNTEER_SHIFT`, `_SHORT_`, `_DAY_`, `_NIGHT_` and `_FULL_DAY_SHIFT` (11, 11, 24, 48 and 72).
- **Changed in the app, not in a file:** the hour limits, the supervisor approval and the warning about members who cover often are now in Settings, for the admin.
- **The minimum rests and the volunteer limit are in Settings too.** `MIN_REST_*` and `VOLUNTEER_SHIFT_LIMIT` count only for a check that comes without them. A worker with a rest of 0 hours, or not in whole hours, does not start.
- **The two services go together.** The event `AvaliacaoPedida` now requires `serviceType`, and the rules engine is `REGRAS_V7`.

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

1. **Check that prod is on.** On 2026-12-30, at 18:15, 18:49 and 19:05 UTC, `https://escala-prod.duckdns.org` answered `503` ("no available server"), the same as qa, which is scaled down. The likely cause is that prod was scaled to 0 too, to save memory. [TODO: confirm the cause, Diogo Costa]

   ```bash
   kubectl -n escala-prod get deployments,statefulsets,hpa
   kubectl -n escala-prod get pods
   ```

   - `0/0` in `READY` means that it was scaled to 0. `0/1` is another problem: the pod does not start, and `kubectl -n escala-prod describe pod <pod>` and its logs say why.
   - **A Sync does not start `escala-api`, `elegibilidade-worker` and `web` again.** Their files do not say how many copies they have, and an autoscaler stops at 0. The two databases and RabbitMQ have `replicas: 1` in their files, so a Sync brings those back.
   - Look at [the memory of the VM](#memory-dev-and-prod-on-at-the-same-time) first. Then start what is at `0/0`, in this order. Each `rollout status` waits for its pod:

     ```bash
     kubectl -n escala-prod scale statefulset/pg-escala-api statefulset/pg-elegibilidade-worker --replicas=1
     kubectl -n escala-prod rollout status statefulset/pg-escala-api
     kubectl -n escala-prod rollout status statefulset/pg-elegibilidade-worker
     kubectl -n escala-prod scale deployment/rabbitmq --replicas=1
     kubectl -n escala-prod rollout status deployment/rabbitmq
     kubectl -n escala-prod scale deployment/escala-api deployment/elegibilidade-worker deployment/web --replicas=1
     kubectl -n escala-prod rollout status deployment/escala-api
     kubectl -n escala-prod rollout status deployment/elegibilidade-worker
     ```

     In 0.5.0 the autoscalers then start a second copy of `escala-api` and of `web`.
   - **Go on only when `https://escala-prod.duckdns.org/api/actuator/health` answers `200`.** The backup needs the databases, and the look at the queues needs RabbitMQ.
   - These commands come from the files of `deploy/prod` (0.5.0). They were read there, not tried.
2. Take a backup of both databases, and check that both jobs finished:

   ```bash
   kubectl -n escala-prod create job --from=cronjob/backup-pg-escala-api backup-api-before-release
   kubectl -n escala-prod create job --from=cronjob/backup-pg-elegibilidade-worker backup-worker-before-release
   kubectl -n escala-prod get jobs
   ```

   The command to restore one is in the [README](../../README.md#database-backups).
3. **Check that the queues are empty.** The broker changes from a Deployment without a volume to a StatefulSet, so any message still in it is lost once:

   ```bash
   kubectl -n escala-prod exec deploy/rabbitmq -- rabbitmqctl list_queues -q name messages
   ```
4. Publish the GitHub Release `vX.Y.Z` with `release/X.Y.Z` as the target. The pipeline gives the images of step 3 the tag `X.Y.Z` and publishes `deploy/prod`. Approve `production` if asked.
5. **Warn the team, then click Sync on `escala-prod`. Until the new API answers, nobody publishes a week or accepts a cover.**
   - **Tick *Prune* in the Sync panel.** The broker of 0.5.0 is a Deployment, and the new one is a StatefulSet with the same labels. prod has no automatic sync, and a manual Sync deletes the old one only with *Prune*. If both stay, the same address leads to two brokers, and a message can go to the one where nobody waits for it. Read in the files and in the [documentation of Argo CD](https://argo-cd.readthedocs.io/en/stable/user-guide/commands/argocd_app_sync/), not tried. [TODO: confirm, Diogo Costa]
   - On Docker Compose the API did not answer for 25 seconds (rehearsal of 2026-12-29). Docker Compose stops the old version before it starts the new one.
   - On prod the old version answers until the new one is ready (`maxSurge: 1` and `maxUnavailable: 0` in `infra/k8s/prod/escala-api/deployment.yaml`), so no stop is expected. But during that time 0.5.0 works on the migrated database. Every new assignment fails (V20). If the new version has already written something that 0.5.0 cannot read, the schedule, the notifications and the accepting of covers can answer `500` (see "rows no" in [Database migrations](#database-migrations)). That 0.5.0 answers `500` on such a database was [seen on Docker Compose](#what-was-tested-and-what-was-not). That the two versions answer at the same time during the Sync was read in the files and not tried. [TODO: confirm, Diogo Costa]
   - How long it takes on the VM: on dev, the Sync of 2026-12-29 at 23:38 UTC was *Healthy* again after 2 minutes. It is not the same case: on dev the old version stops first (`maxSurge: 0`).
   - A cover that was already open in 0.5.0 can answer "Escala is checking your shifts again. Try again in a moment." to the first "Yes, I can". In the rehearsal the second one, a second later, was accepted.
   - **Nobody is asked "Are you coming?" about a shift that 0.5.0 published**, and its place does not open 4 hours before. 0.5.0 keeps the time of the publication where the new version reads the start of the shift. The week opens, and its covers work ([record](../testing/functional/2026-12-30-scrum-198-final-rehearsal/README.md#5-the-shifts-that-050-published)).
   - **So, after installing, the supervisor publishes again each week that is not over**, with one change in it: with no change, "Publish schedule" is off. The members with a shift in the next 24 hours are then asked within a minute.
   - **If the demonstration is on prod on the same day, publish a new week after installing**, and show that one.
6. **Check prod (AC3).** This is the first time that this version starts on a database of 0.5.0:
   - `/api/actuator/health` answers `200`;
   - `git fetch origin && git log -n 1 origin/deploy/prod` shows `X.Y.Z`;
   - `kubectl -n escala-prod get deployments` shows at least `1/1` for `escala-api`, `elegibilidade-worker` and `web`, and no `rabbitmq`, which is now a StatefulSet. **Do not trust *Healthy* alone:** Argo CD compares the copies that run with the copies that were asked for, so a Deployment at 0 is *Healthy* ([documentation](https://argo-cd.readthedocs.io/en/stable/operator-manual/health/#deployment-replicaset-statefulset-daemonset)). For one at `0/0`, use the `scale` command of the first step above;
   - the logs of `escala-api` and of `elegibilidade-worker` say that Flyway applied everything up to the last version of each table in [Database migrations](#database-migrations);
   - `kubectl -n escala-prod get pvc data-rabbitmq-0` shows `Bound`;
   - `kubectl -n escala-prod exec rabbitmq-0 -- rabbitmqctl list_queues -q name messages` shows every DLQ at 0;
   - `kubectl -n escala-prod get pods` shows no restarts;
   - a backup also leaves the cluster: `kubectl -n escala-prod create job --from=cronjob/backup-pg-escala-api backup-after-release`, and a minute later `kubectl -n escala-prod logs job/backup-after-release -c offsite-copy` says `off-cluster copy stored` ([more](../operations/deployment-and-operations.md#backups-outside-the-cluster-and-restore-scrum-91));
   - a week that was published before the release still opens, and so do the notifications;
   - *When I can't* shows only the form, because AI is off on prod;
   - as *Synthetic Admin*, Settings shows under "Minimum rest" 11 for volunteers, and 11, 24, 48 and 72 for professionals, and 12 in "Maximum shift hours".

### 5. Finish

- If `release/X.Y.Z` got commits of its own, open a pull request from it into `main`. Then delete the branch.
- Rename this file to `docs/releases/vX.Y.Z.md`, set its status, and paste it into the GitHub Release.

### Memory of the two Java services

**With `main` at `3eec908`, `escala-api` does not start on dev, and prod has the same settings.** dev got this version on 2026-12-30 at 23:24 UTC. Kubernetes stops the API about 18 seconds after each start, with `OOMKilled` (exit code 137). #214 (SCRUM-232) corrects it in dev, qa and prod.

The same happened in Docker on one computer, 3 times out of 3, with the limit and the `JAVA_OPTS` of dev. The Java heap may take 60% of the limit, 269Mi. The other 179Mi are for everything else, which needs about 215Mi to start and 270Mi in use.

`escala-api`:

| Limit | `MaxRAMPercentage` | What happened | Left free |
|---|---|---|---|
| 448Mi | 60 (`3eec908`) | Killed at the start | |
| 448Mi | 40 | It runs | 15Mi |
| 512Mi | 60 | Killed at the start | |
| 576Mi | 60 | It ran, but the heap may take 346Mi, and with the 270Mi of the rest that is over the limit | |
| **576Mi** | **40** (#214) | **It runs** | **90Mi** |
| 640Mi | 60 | It ran with the same readers. With the whole heap taken it was killed under them | |
| 640Mi | 50 | It runs | 65Mi |

`elegibilidade-worker` starts with what it has, but it was killed too when the heap was full:

| Limit | `MaxRAMPercentage` | AI | What happened | Left free |
|---|---|---|---|---|
| 512Mi | 60 (`3eec908`) | on or off | Killed before any load | |
| 512Mi | 40, 35 | on | Killed when the AI answered | |
| 512Mi | 30 | on | It runs | 21Mi |
| **512Mi** | **25** (#214) | **on** (dev) | **It runs** | **51Mi** |
| **512Mi** | **25** (#214) | **off** (prod) | **It runs** | **160Mi** |
| 576Mi | 30 | on | It runs | 67Mi |

"Left free" is with the whole heap taken, on two processors, as on the VM. The API had ten people reading at the same time for 35 seconds. The worker had thousands of checks and one message after another. The Claude Code process was the real one, and a local server answered it in place of the model.

With 576Mi and 40, the app went from the databases of 0.5.0 to this version. With both changes of #214, journeys 1 to 5 of the [test checklist](qa-checklist.md) passed, with the free text also answered by that local server.

- **More memory alone is not enough:** see the line of 640Mi and 60.
- **On the VM:** 128Mi more for each copy of the API, and nothing more for the worker.
- **Not tried on a cluster** before the first Sync of dev with #214. [TODO: the result on dev]

### Memory: dev and prod on at the same time

dev, qa and prod share one VM of 7.7 GiB ([operations](../operations/deployment-and-operations.md#running-dev-qa-and-prod-on-one-vm-escala-vm-77-gib)). These are the sums of the memory limits in the Kubernetes files. A limit is the most that a container may use, not what it uses.

| What is on | Limits |
|---|---|
| dev, this version | 1.75 GiB |
| prod, 0.5.0 (2 copies of `escala-api` and of `web`, 1 of the worker) | 3.4 GiB |
| prod, this version (1 copy of each, up to 2) | 1.75 GiB, up to 2.9 GiB |
| Prometheus, Grafana, Loki, Tempo and Alloy | 1.4 GiB |

- **Before the Sync, dev and prod together can use 6.6 GiB of the 7.7.** What is left is for k3s, Argo CD and the system, and the repository has no number for those. After the Sync it is 4.9 GiB, up to 6.1.
- **It fits on paper, but nobody measured it.** [TODO: `kubectl top nodes` with dev and prod on, Diogo Costa]

The order, for the day of the release:

1. qa stays at 0. Nobody clicks Sync on `escala-qa`.
2. dev is on, for the tests of [step 2](#2-test-on-dev).
3. prod goes on after the tests, with the commands of [step 4](#4-install-on-prod). After each `rollout status`, look at `kubectl top nodes`.
4. **If the memory is not enough, turn dev off, and not prod.** After the tests nobody needs dev, and the demonstration does not use it. The same command with `--replicas=1` brings it back. [TODO: agree, Diogo Costa]

   ```bash
   kubectl -n escala-dev scale deployment/escala-api deployment/elegibilidade-worker deployment/web --replicas=0
   ```

What it looks like when the memory is not enough: on 2026-12-01 every free text on dev timed out, until qa and prod were scaled down ([record](../testing/functional/2026-12-04-ai-on-dev.md)).

## Rollback

The command, from the [README](../../README.md#releasing-git-flow):

```bash
gh workflow run rollback.yml -f environment=prod -f tag=0.5.0
```

Then click **Sync** on `escala-prod`. A rollback does not undo the database, so the SQL below comes first.

### Steps

1. **Take a backup**, as in the upgrade. The SQL deletes notifications.
2. **Drain the work in flight.** Wait until `escala_outbox_pending` is 0 and the queues are empty: 0.5.0 does not know the new fields of the events.
3. **Run this SQL** in the database of `escala-api`. It can run more than once. [What it changes for good](#what-the-sql-changes-for-good) is below.

   ```sql
   BEGIN;
   -- V20: 0.5.0 does not write this column
   ALTER TABLE assignment ALTER COLUMN changed_at SET DEFAULT now();
   -- the 17 notification types that 0.5.0 does not know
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

**To go forward again**, install the release as before. No SQL is needed.

### What the SQL changes for good

These do not come back when the new version returns:

- the notifications of the 17 types that 0.5.0 does not know are deleted;
- a cover that was waiting for the supervisor is open again, so the member has to accept it again;
- a member rejected by the supervisor is written as unavailable, and "nobody answered" as "can't come".

What 0.5.0 does not know and only ignores is still there when the new version returns: the swaps, the extra hours, the settings and the hour limits.

- **The six values, who else approves, and the history of both stay too.**
- **What members cleared from the bell shows again while 0.5.0 runs**, and is hidden again when the new version returns.
- **A week that 0.5.0 publishes during a rollback** has the same problem as the ones from before the release: publish it again when the new version returns ([step 4](#4-install-on-prod)).
- **While 0.5.0 runs, its worker does not check the new rules** of the [Highlights](#highlights): the weekly hours, the minimum rest, the TAS, the driving licence, the age limit and the ones for volunteers.
- **A member who was assigned directly keeps the shift**, and the record with the reason stays. 0.5.0 does not read that record, so it refuses to publish that week again while the member can't come.
- **On dev, going back only to a `main` without #210** needs no SQL. The warnings that a member covers often, made by the new version, then show as technical text (JSON).
- **On dev, going back only to a `main` without #208** needs one line of SQL: see [Deployment and Operations](../operations/deployment-and-operations.md#rolling-back-to-a-version-without-direct-assignments).
- **On dev, going back only to a `main` without #199** needs no SQL for #199. If one of the six values was changed, "History" in Settings answers `500` until the new version returns, and the worker uses its variables. Who approves goes back to the lowest rank that was set before: see [Deployment and Operations](../operations/deployment-and-operations.md#rollback).

### What was tested, and what was not

On 2026-12-30 the whole way was done on Docker Compose, with the broker and the worker running: `bc34682`, then the new version, then `bc34682` again with its own worker, then the new version. The new version was **`main` at `3eec908`** ([record](../testing/functional/2026-12-30-scrum-198-final-main/README.md)). All the data was synthetic.

| Step | Result |
|---|---|
| 0.5.0 makes the database, then the new version starts on it | Flyway applied V17 to V34, and V4 to V8. Readiness `200` |
| The new version writes what 0.5.0 does not know | A cover waiting for the supervisor, one that the supervisor rejected, a shift that nobody answered, swaps in four states, a member assigned directly, extra hours, changed limits, 2 cleared notifications, and 55 notifications of at least 13 types |
| 0.5.0 on that database, with **no SQL** | It starts and **readiness is `200`**. These answer `500`: the notifications of 4 of 8 people, the week with the unanswered shift, accepting two of the covers, and publishing a week |
| The SQL, twice | The first time it deletes the 55 notifications and corrects one row of each of the other four kinds. The second time it changes nothing |
| 0.5.0 again, after the SQL | Every notification and every week answers `200`. The member who was waiting for the supervisor accepts again (`200`), the one who was rejected cannot (`409`), and the cover of the unanswered shift is accepted (`200`). A member is registered, a new week is checked by the worker of 0.5.0 and published, and a member who can't come is covered by a colleague |
| The new version again, with no SQL | Everything opens, with the week that 0.5.0 published. The swap that nobody had answered is accepted. It and the one that was waiting are approved at the second "Approve": the first one checks the members again. The extra hours, the limits with their history and the cleared notifications are as they were, and a member can be assigned directly |

An [earlier rehearsal](../testing/functional/2026-12-30-scrum-198-final-rehearsal/README.md) of the same day, before #208 and #210, had the same result with 69 notifications of 12 types.

**If a pull request enters after `3eec908`:** compare the two commits without `docs/`. If `apps/escala-api`, `apps/elegibilidade-worker` or `compose.yaml` changed, do the upgrade and the rollback again. #211 and #213 change only the web, and #212 only the browser tests. After #211, do step 6.21 of the [test checklist](qa-checklist.md) again: it changes that window.

On 2026-12-29 a test put one row of each of the 16 notification types that were new then in by SQL: the same SQL removes them all. The 17th came with #208.

**Not tested:** the workflow with these versions, the cluster, and the time that it takes. **This rollback is not rehearsed on a cluster.** It was planned for qa, which stays off, and no rollback has ever been rehearsed on prod.

### Two ways back, with different manifests

| Way | Images | Manifests |
|---|---|---|
| The *Rollback* workflow | 0.5.0 | Those of the branch it runs on, `main` by default. The broker keeps its volume and the **limits stay small**: 576Mi for `escala-api`, 512Mi for the worker. The images of 0.5.0 do not read `JAVA_OPTS` (they fix the heap at 70 % of the limit) and ran on prod with 768Mi, so watch for `OOMKilled` |
| *History and rollback* in Argo CD | 0.5.0 | Those of 0.5.0: 768Mi, at least 2 pods, and the **broker without a volume**, so its messages are lost again |

[TODO: choose one, Diogo Costa. The steps above assume the workflow.]

## Known problems

**In the app:**

- **A swap can wait for nothing** when one of its shifts changes without a publication: a member says "I can't come", or another swap of that shift is done first. Accepting it is refused, but nobody is told before that.
- **"Yes, I can" is back after a reload** on a request already read, when the member cleared its "Shift covered". Who presses it reads "Someone else covered it first."
- **A member asked shortly before the deadline can lose the shift a minute later**, and an answer still counts when the hours of the shift change after it (SCRUM-223).
- **A cover already offered is not checked again** when the member's functions, licence or certifications change, or when a limit changes. It is checked again only when the member's shifts change ([ADR 0021](../adr/0021-accept-a-cover-at-once-and-withdraw-offers-when-facts-change.md)).
- **"Yes, I can" is back after a reload** while the cover waits for the supervisor. The app does not know that the member already answered.
- **While the worker is stopped, a member who accepted a swap sees the question again** when the bell is opened again, as if there were no answer. The swap is applied when the worker returns, with no new answer ([record](../operations/rehearsals/2026-12-30-worker-down-swap.md)).
- **The warning that the fire risk is old can show every afternoon**, also when IPMA answers. It was seen on one day (SCRUM-225).
- **With two Settings pages open, the older one can bring back who may approve.** Saving sends every value of the page, also the ones that were changed in the other one since. No warning is shown, but "Changes" keeps a record. Reload the page before changing something.
- **When a rank can no longer approve while a request waits**, its members read "You may not approve this one.", and the buttons are back after a reload. A rank added after the request can approve it, but is not told of it.
- **The hours above the weekly limit of a direct assignment do not show in the extra hours.** They count for the limit, but the supervisor and the member do not see them in that list.
- **The Portuguese words are a proposal of the team.** No firefighter has checked them yet. The boxes for dates and times keep the format of the browser, in both languages.
- **AI turned off while a member is writing:** the member gets the form but loses the text ([record](../operations/rehearsals/2026-12-26-ai-down.md)).
- **The AI can read the wrong day.** On dev, on 2026-12-30, "quinta à noite" (Thursday night) came back as a Friday. The app shows the date and asks "Is this right?" before it saves anything ([record](../testing/functional/2026-12-30-scrum-198-checklist-on-dev/README.md)). AI is off on prod.

**In operations:**

- **AI is off on prod**, so members there use the form.
- **When PostgreSQL refuses a row, the text in it can stay in its log and in the traces** (SCRUM-220). It is rare: no request of the app that does it was found.
- **Only Diogo Costa has access to the cluster** (SCRUM-92).
- **The restore from the copy outside the cluster was tried with an emulator of Azure** (SCRUM-91), and not yet from the real storage account.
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
