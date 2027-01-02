# Security

State of `main` at `a17f4983`, checked on 2026-12-29 (SCRUM-195). T-07 and the Jira issues of the open risks were checked again at `9db1037f`, and T-17 at `85b93706`, on the same day (SCRUM-197). T-07 and T-14 were checked again at `36af26eb` on 2026-12-30.

- `escala-threat-model.json` is the threat model (STRIDE): two data-flow diagrams and threats T-01 to T-17. It is edited in OWASP Threat Dragon v2 (open the JSON file there).
- `escala-threat-model-report.pdf`, `dfd-1-application-data-flow.svg` and `dfd-2-delivery-and-operations.svg` were exported from that model with Threat Dragon 2.6.2 on 2026-12-30. Export them again when the model changes.
- Confluence page "09 · Security and Privacy Assessment" has the data inventory and the retention periods. Its threat table was updated on 2026-12-29 and has T-01 to T-17.

## Threats

Threat Dragon has only the states Open and Mitigated. A threat that is accepted or partly mitigated is Open there, and its mitigation text says so. The full text of each mitigation is in the model.

| ID | Threat | State | Proof |
|---|---|---|---|
| T-01 | Mocked sign-in lets anyone pick a privileged user | Accepted for the MVP | Synthetic data only. TC-SCRUM-63-03: no valid token, no access |
| T-02 | Fake messages published to the broker | Mitigated | `infra/rabbitmq/setup.sh`, `infra/k8s/*/shared/networkpolicy.yaml`. No test yet |
| T-03 | Member acts on someone else's shift | Mitigated | TC-SCRUM-172-01, TC-SCRUM-73-05, TC-SCRUM-84-06, `SwapRequestServiceTest` |
| T-04 | Two members take the same cover | Mitigated | TC-SCRUM-73-02, TC-SCRUM-74-04 |
| T-05 | Wrong certification lets an unqualified member drive | Partly mitigated | TC-SCRUM-77-05, TC-SCRUM-168-02 to 168-06, TC-SCRUM-161-03, TC-SCRUM-187-01, TC-SCRUM-187-02 |
| T-06 | Member or supervisor denies an action | Partly mitigated | TC-SCRUM-177-05 (hour limits), `SupervisorApprovalIT` (the other settings), `SwapApprovalServiceTest` (who decided a swap). No test yet for the other records |
| T-07 | Free text with a health detail leaks | Partly mitigated | TC-SCRUM-75-04, 75-07, 75-08, 75-17, 75-25 and 75-30 to 75-34, TC-SCRUM-94-01 to 94-06, TC-SCRUM-97-08, TC-SCRUM-195-02, TC-SCRUM-208-01 to 208-08 |
| T-08 | Member reads other members' data | Mitigated | `MemberAccessIT`, TC-SCRUM-64-04, TC-SCRUM-82-02, TC-SCRUM-187-05 |
| T-09 | Secret committed to the repository | Partly mitigated | Sealed Secrets; gitleaks in the `security` job of `build.yml`, which does not stop a merge. No test yet |
| T-10 | IPMA or the AI slow or down | Mitigated | TC-SCRUM-76-02, TC-SCRUM-38-05, TC-SCRUM-75-28, TC-SCRUM-89-03, [AI down](../operations/rehearsals/2026-12-26-ai-down.md) and [IPMA down](../operations/rehearsals/2026-12-26-ipma-down.md) rehearsals |
| T-11 | AI usage limit exhausted | Mitigated | TC-SCRUM-75-06, TC-SCRUM-89-03 |
| T-12 | Privileged endpoints or prompt injection | Mitigated | TC-SCRUM-63-02, TC-SCRUM-195-03 to 195-05, TC-SCRUM-84-09, TC-SCRUM-38-01, TC-SCRUM-38-06, TC-SCRUM-75-01 |
| T-13 | Brute force on exposed admin UIs | Partly mitigated | `infra/argocd/ingress.yaml`, `infra/k8s/observability/grafana/`. No test yet |
| T-14 | Backups lost with the cluster | Mitigated | Copy to Azure Blob Storage after each dump, 7 days, Sealed Secret SAS per environment (`infra/k8s/*/*/backup.yaml`, `infra/backup/`, SCRUM-91). TC-SCRUM-91-01 to 91-04 (`infra/backup/test_offsite_copy.py`) |
| T-15 | Health detail written in a reason | Open | No test yet |
| T-16 | Admin account weakens a safety rule | Partly mitigated | TC-SCRUM-177-03, TC-SCRUM-177-04, TC-SCRUM-177-05, TC-SCRUM-203-03, TC-SCRUM-203-04, TC-SCRUM-203-05, TC-SCRUM-203-07, `SupervisorApprovalIT` (the history of the settings) |
| T-17 | Schedule stays on the phone after sign-out | Mitigated | The service worker keeps no answer of the API (TC-SCRUM-184-08a, `service-worker-config.spec.ts`). The app keeps the last week that was read, and signing out deletes it (`app.spec.ts`) |

What the later features brought:

- **Extra hours (SCRUM-84):** T-03 (another member's hours), T-12 (approving one's own hours) and T-15 (the reasons).
- **Hour limits (SCRUM-177) and minimum rest (SCRUM-203):** T-16.
- **Direct assignment (SCRUM-86):** T-08 (the label and the reason can say that a member is away, so only supervisors and that member get them), T-12 (assigning oneself) and T-15 (the reason, which is never logged).
- **Cover balance and overload warning (SCRUM-82, SCRUM-83):** T-08. The balance is only for its owner. The warning names a member and their number of covers to the supervisors, and never tells the member (TC-SCRUM-83-01).

## Access by role

`RoleAccessIT` reads this table, so it can't differ from the API:

- With every role and without a token, it calls each address. A role with ❌ gets `403`, no token gets `401`, no controller is reached and no row of the database changes (TC-SCRUM-195-03).
- An endpoint without a line here, or a line without an endpoint, fails the test (TC-SCRUM-195-04).
- An address without a rule is closed to every role (TC-SCRUM-195-05).

A ✅ means that the role reaches the endpoint. The last column says what the service checks after that, with its test.

| Method | Address | No token | Member | Supervisor | Admin | Also checked inside the service |
|---|---|:---:|:---:|:---:|:---:|---|
| GET | `/api/v1/auth/mock-users` | ✅ | ✅ | ✅ | ✅ | |
| POST | `/api/v1/auth/mock-sign-in` | ✅ | ✅ | ✅ | ✅ | Only an active member gets a token (TC-SCRUM-63-03) |
| GET | `/api/v1/piquetes` | ❌ | ✅ | ✅ | ✅ | Shows the name, the function and the presence answer of each member on a shift |
| POST | `/api/v1/piquetes` | ❌ | ❌ | ✅ | ❌ | |
| GET | `/api/v1/piquetes/{id}` | ❌ | ✅ | ✅ | ✅ | |
| PUT | `/api/v1/piquetes/{id}` | ❌ | ❌ | ✅ | ❌ | |
| POST | `/api/v1/slots/{id}/presence` | ❌ | ✅ | ✅ | ✅ | Only the member who holds the slot, or a supervisor for them (TC-SCRUM-172-01) |
| POST | `/api/v1/assignments/{id}/confirm` | ❌ | ❌ | ✅ | ❌ | |
| POST | `/api/v1/candidate-checks` | ❌ | ❌ | ✅ | ❌ | |
| GET | `/api/v1/candidate-checks/{id}` | ❌ | ❌ | ✅ | ❌ | |
| POST | `/api/v1/schedule-publications` | ❌ | ❌ | ✅ | ❌ | |
| GET | `/api/v1/schedule-publications/{id}` | ❌ | ❌ | ✅ | ❌ | |
| GET | `/api/v1/schedule-drafts/{week}` | ❌ | ❌ | ✅ | ❌ | Only one's own draft (no test yet) |
| PUT | `/api/v1/schedule-drafts/{week}` | ❌ | ❌ | ✅ | ❌ | Only one's own draft (no test yet) |
| DELETE | `/api/v1/schedule-drafts/{week}` | ❌ | ❌ | ✅ | ❌ | Only one's own draft (no test yet) |
| GET | `/api/v1/risk/today` | ❌ | ❌ | ✅ | ❌ | |
| GET | `/api/v1/notifications` | ❌ | ✅ | ✅ | ✅ | Only one's own (`WeekPublicationIT`) |
| POST | `/api/v1/notifications/read` | ❌ | ✅ | ✅ | ✅ | Only one's own (`WeekPublicationIT`) |
| POST | `/api/v1/notifications/{id}/read` | ❌ | ✅ | ✅ | ✅ | Only one's own (`WeekPublicationIT`) |
| POST | `/api/v1/notifications/{id}/clear` | ❌ | ✅ | ✅ | ✅ | Only one's own (`ClearNotificationsIT`) |
| POST | `/api/v1/notifications/clear` | ❌ | ✅ | ✅ | ✅ | Only one's own (`ClearNotificationsIT`) |
| POST | `/api/v1/notifications/clear/undo` | ❌ | ✅ | ✅ | ✅ | Only one's own (`ClearNotificationsIT`) |
| GET | `/api/v1/swaps` | ❌ | ✅ | ✅ | ✅ | Only one's own (`SwapRequestServiceTest`) |
| POST | `/api/v1/swaps` | ❌ | ✅ | ✅ | ✅ | Only for a published shift of one's own (`SwapRequestServiceTest`) |
| GET | `/api/v1/swaps/options` | ❌ | ✅ | ✅ | ✅ | Only for a published shift of one's own (`SwapRequestServiceTest`) |
| GET | `/api/v1/swaps/{id}` | ❌ | ✅ | ✅ | ✅ | Only the two members, and who may approve it (`SwapRequestServiceTest`) |
| GET | `/api/v1/swaps/{id}/checks` | ❌ | ❌ | ✅ | ❌ | |
| POST | `/api/v1/swaps/{id}/accept` | ❌ | ✅ | ✅ | ✅ | Only the colleague who was asked (`SwapRequestServiceTest`) |
| POST | `/api/v1/swaps/{id}/decline` | ❌ | ✅ | ✅ | ✅ | Only the colleague who was asked (`SwapRequestServiceTest`) |
| POST | `/api/v1/swaps/{id}/approve` | ❌ | ❌ | ✅ | ❌ | Also a member or an admin, if the admin let their rank, or the admins, approve in Settings (`SupervisorApprovalIT`). Never one of the two members (`SwapApprovalServiceTest`) |
| POST | `/api/v1/swaps/{id}/reject` | ❌ | ❌ | ✅ | ❌ | Also a member or an admin, if the admin let their rank, or the admins, approve in Settings (`SupervisorApprovalIT`). Never one of the two members (`SwapApprovalServiceTest`) |
| POST | `/api/v1/cover-requests/{id}/accept` | ❌ | ✅ | ✅ | ✅ | Only a member who was asked (TC-SCRUM-73-05) |
| GET | `/api/v1/cover-requests/{id}` | ❌ | ❌ | ✅ | ❌ | Also a member or an admin, as for approve |
| GET | `/api/v1/cover-requests/{id}/checks` | ❌ | ❌ | ✅ | ❌ | |
| POST | `/api/v1/cover-requests/{id}/approve` | ❌ | ❌ | ✅ | ❌ | Also a member or an admin, if the admin let their rank, or the admins, approve in Settings (`SupervisorApprovalIT`). Never one of the two members (`CoverApprovalServiceTest`) |
| POST | `/api/v1/cover-requests/{id}/direct-checks` | ❌ | ❌ | ✅ | ❌ | Only after the alert that nobody took the cover (TC-SCRUM-86-02) |
| GET | `/api/v1/cover-requests/{id}/direct-checks` | ❌ | ❌ | ✅ | ❌ | |
| POST | `/api/v1/cover-requests/{id}/assign` | ❌ | ❌ | ✅ | ❌ | Never for oneself, and always with a reason (TC-SCRUM-86-02, -06) |
| POST | `/api/v1/cover-requests/{id}/reject` | ❌ | ❌ | ✅ | ❌ | Also a member or an admin, if the admin let their rank, or the admins, approve in Settings (`SupervisorApprovalIT`). Never one of the two members (`CoverApprovalServiceTest`) |
| GET | `/api/v1/extra-hours` | ❌ | ✅ | ✅ | ✅ | Only one's own (TC-SCRUM-84-06) |
| POST | `/api/v1/extra-hours` | ❌ | ✅ | ✅ | ✅ | Only a professional, for themself (TC-SCRUM-84-06) |
| POST | `/api/v1/extra-hours/{id}/end` | ❌ | ✅ | ✅ | ✅ | Only one's own (TC-SCRUM-84-06) |
| POST | `/api/v1/extra-hours/{id}/contest` | ❌ | ✅ | ✅ | ✅ | Only one's own (TC-SCRUM-84-06) |
| GET | `/api/v1/extra-hours/reviews` | ❌ | ❌ | ✅ | ❌ | Never one's own (TC-SCRUM-84-09) |
| POST | `/api/v1/extra-hours/{id}/approve` | ❌ | ❌ | ✅ | ❌ | Never one's own (TC-SCRUM-84-09) |
| POST | `/api/v1/extra-hours/{id}/reject` | ❌ | ❌ | ✅ | ❌ | Never one's own (TC-SCRUM-84-09) |
| GET | `/api/v1/members` | ❌ | ❌ | ✅ | ✅ | The contact only for the admin, and one's own (`MemberAccessIT`) |
| POST | `/api/v1/members` | ❌ | ❌ | ❌ | ✅ | |
| GET | `/api/v1/members/{id}` | ❌ | ✅ | ✅ | ✅ | A member only themself; the contact only for the admin and that member (`MemberAccessIT`) |
| PUT | `/api/v1/members/{id}` | ❌ | ❌ | ❌ | ✅ | |
| PUT | `/api/v1/members/{id}/certifications` | ❌ | ❌ | ❌ | ✅ | |
| GET | `/api/v1/members/{id}/cover-balance` | ❌ | ✅ | ✅ | ✅ | Only one's own (TC-SCRUM-82-02) |
| PUT | `/api/v1/members/{id}/cover-balance` | ❌ | ✅ | ✅ | ✅ | Only one's own (TC-SCRUM-82-02) |
| GET | `/api/v1/certification-types` | ❌ | ❌ | ✅ | ✅ | |
| GET | `/api/v1/expiring-certifications` | ❌ | ❌ | ❌ | ✅ | |
| GET | `/api/v1/unavailabilities` | ❌ | ✅ | ✅ | ✅ | Only one's own (TC-SCRUM-64-04) |
| POST | `/api/v1/unavailabilities` | ❌ | ✅ | ✅ | ✅ | Only for oneself: the member comes from the token |
| GET | `/api/v1/unavailabilities/team` | ❌ | ❌ | ✅ | ❌ | |
| GET | `/api/v1/unavailabilities/{id}` | ❌ | ✅ | ✅ | ✅ | Only one's own (TC-SCRUM-64-04) |
| DELETE | `/api/v1/unavailabilities/{id}` | ❌ | ✅ | ✅ | ✅ | Only one's own (TC-SCRUM-64-04) |
| POST | `/api/v1/unavailability-messages` | ❌ | ✅ | ✅ | ✅ | At most 10 in an hour (TC-SCRUM-75-06) |
| GET | `/api/v1/unavailability-messages/settings` | ❌ | ✅ | ✅ | ✅ | |
| GET | `/api/v1/unavailability-messages/{id}` | ❌ | ✅ | ✅ | ✅ | Only one's own (TC-SCRUM-75-05) |
| POST | `/api/v1/unavailability-messages/{id}/confirm` | ❌ | ✅ | ✅ | ✅ | Only one's own (TC-SCRUM-75-05) |
| DELETE | `/api/v1/unavailability-messages/{id}` | ❌ | ✅ | ✅ | ✅ | Only one's own (TC-SCRUM-75-05) |
| GET | `/api/v1/corps-settings` | ❌ | ❌ | ✅ | ✅ | |
| PUT | `/api/v1/corps-settings` | ❌ | ❌ | ❌ | ✅ | |
| GET | `/api/v1/corps-settings/history` | ❌ | ❌ | ❌ | ✅ | (`SupervisorApprovalIT`) |
| GET | `/api/v1/hour-limits` | ❌ | ❌ | ❌ | ✅ | |
| PUT | `/api/v1/hour-limits` | ❌ | ❌ | ❌ | ✅ | |
| GET | `/api/v1/hour-limits/history` | ❌ | ❌ | ❌ | ✅ | |

Open without a token, and not in the table because they are not endpoints of a controller: the health endpoints (TC-SCRUM-63-04) and `/actuator/prometheus` (TC-SCRUM-97-01), which the web proxy does not forward (TC-SCRUM-97-02).

## Open risks

| Risk | Impact | Mitigation today | What is missing | Jira | Owner |
|---|---|---|---|---|---|
| T-01 Mocked sign-in | High: anyone with the link acts as supervisor or admin | Synthetic data only | Real sign-in before any real data | SCRUM-213 | TODO: team |
| T-05 Old certification not kept | High: no proof of what was valid on a past shift | Only the admin edits; the worker checks at the shift date | Keep the old value, who changed it and when | SCRUM-207 | TODO: team |
| T-06 Records with gaps | Medium: an action can be denied | Publications, swaps, covers, extra hours and every change of the settings are recorded | Who answered a shift confirmation for a member; who changed a member | SCRUM-207 | TODO: team |
| T-07 Free text in the log of PostgreSQL | High, but unlikely: a health detail in a log | The two services never log it, not even in an unexpected error; it is deleted; no request, message or scheduled job that makes PostgreSQL refuse a row with free text was found in the code; synthetic text only | Keep the refused row out of the log of PostgreSQL, and out of the traces (see below) | SCRUM-220 | TODO: team |
| T-09 Secret scan does not block | High: a secret can be merged | The scan runs on every pull request and shows the finding | Make the scan stop a merge | SCRUM-209 | TODO: team |
| T-13 Argo CD and Grafana on the Internet | High: control of the deployments, or access to the logs | TLS; the first password was changed; no sign-up | Allowed addresses only, or single sign-on | SCRUM-210 | TODO: team |
| T-14 Backups in the same cluster | Low since SCRUM-91: the copies outside the cluster survive the VM | A backup every night, kept 7 days in the cluster and in Azure Blob Storage; restore rehearsed into a scratch database | The restore timed from the real storage account | SCRUM-91 | Diogo Costa |
| T-15 Health detail in a reason | Medium: colleagues or supervisors read it, and it is never deleted | At most 500 characters; the reason of extra hours is not logged | A hint on the screens; a date to delete the reasons | SCRUM-211 | TODO: team |
| T-16 Admin weakens a rule | Medium: tired or unsuitable members on a shift | Hour limits from 1 to 168 h, minimum rest from 1 to 72 h and volunteer shift limit from 1 to 24 h. Each change of the settings is kept, and the admin reads it in Settings | A second person for a change that weakens a rule; real sign-in (T-01) | SCRUM-213 (sign-in) | TODO: team |
| A member who left stays in the app | High with real data, none today | Synthetic data only | Deactivate the account at once; anonymise the personal data after 12 months, when the command confirms, or on request | SCRUM-214 | TODO: team |
| OpenTelemetry API 1.60.1 | Medium: a request can use more processor time or memory | The servers limit the size of the headers | Update the API and the Java agent together (see below) | SCRUM-212 | TODO: team |
| The legal bases are suggestions of the team | High with real data, none today | Synthetic data only | Confirm them with the teaching staff and the corps before any real data | None: before a pilot | TODO: team |
| The rules come from one corps | Medium: the rest and shift limits (RN07, RN13, RN14) were confirmed by B-02 for Corps 1. Other corps may differ | The admin can change the hour limits (SCRUM-177) | Ask other corps; the composition by risk (RN10) is unknown | SCRUM-29 (Done) | TODO: team |
| The AI runs on one person's subscription | Low: if the token expires or the limit is reached, the AI stops | The form always works | For real use, an API key in place of the login | None: accepted for the academic demonstration | TODO: team |
| Everything runs on one virtual machine | Medium: it stopped answering on 2026-11-22 and 2026-11-29 | The changes of SCRUM-174; the app still shows the last week without network | A second machine | None | TODO: team |

**T-07, the log of PostgreSQL.** When a row fails a `CHECK` or a `NOT NULL`, PostgreSQL writes `Failing row contains (…)` in its own log, with the first 64 bytes of each value. This was tried on 2026-12-29 with Docker Compose, on `unavailability_message` and `extra_hours_request`: the text of the member was in the log of PostgreSQL, and not in the log of `escala-api`. The log of RabbitMQ did not have the text either, with the message in its queue and then in its dead-letter queue. A repeated key, a missing foreign key and a text that is too long do not write the row. On Kubernetes, Alloy sends the logs of every pod of the `escala-*` namespaces to Loki, which keeps them 90 days. With `log_error_verbosity=terse`, a row refused in a request is not written; SQL typed by hand still is, with its values. It is not set in any environment.

The traces have the same gap: the message of a failed SQL statement, with the refused row, can be in Tempo for 3 days (see [Observability](../operations/deployment-and-operations.md#observability)).

## Last security scan

Job `security` of the [Build run 52819361148](https://github.com/DiogoC0307/LABDSOF_2627_1221137_1211439_1211514_1250505/actions/runs/52819361148), on `main` at `36af26eb`, 2026-12-30. The job reports and does not stop a merge.

| Check | Result | What we do |
|---|---|---|
| Secrets (gitleaks, 584 commits) | 0 | Nothing |
| `apps/web` packages (npm audit) | 0 | Nothing |
| `escala-api` and `elegibilidade-worker` libraries (OSV), high or critical | 0 | Nothing |
| The same, medium: CVE-2026-118259 in `opentelemetry-api` 1.60.1 (fixed in 1.67.0) | 1 in each service | Accepted for now |
| The same, medium: CVE-2026-45292 in `opentelemetry-api` 1.60.1 (fixed in 1.62.0) | 1 in each service | Accepted for now |

Why the two are accepted for now: the API must not be newer than the one inside the Java agent of the Dockerfiles (agent 2.26.1 has 1.60.1), or the trace across the outbox breaks (SCRUM-93). The agent and the API are updated together.
