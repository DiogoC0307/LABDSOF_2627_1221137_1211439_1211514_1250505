# Technical Design

| Field | Value |
|---|---|
| Status | Done |
| Deliverable | Sprint 1 · #7 Technical Design; updated for Sprint 2 (§7.2.2 #14) |
| Sources | Assignment §6, §7.1.2 #7, §7.2.2 #14; D-00; **04 · Product Vision**; **08 · Architecture Decision Records** |
| Jira | SCRUM-39; SCRUM-101 (Sprint 2 update); SCRUM-191 (diagrams redrawn from the code and from `infra/`) |

**Source of truth**

- This file in Git. Confluence **07 · Technical Design** is a copy, updated by hand, with the PlantUML exports below (Confluence does not render Mermaid).
- PlantUML: [`c4-system-context.puml`](c4-system-context.puml), [`c4-containers.puml`](c4-containers.puml), [`c4-deployment.puml`](c4-deployment.puml), [`domain_model.puml`](domain_model.puml), [`high_level_system_architecture.puml`](high_level_system_architecture.puml). The pictures are in [`images/`](images/); [Where each box comes from](#where-each-box-comes-from) has the file that proves each box and arrow, and how to draw them again
- Contracts: [`contracts/`](../../contracts/)
- ADR numbers: [ADR index](../adr/README.md) and **08 · Architecture Decision Records**

## Summary

Escala is a mobile roster for members of one volunteer fire corps: they see their shifts, say when they cannot serve, swap, confirm presence, and get cover requests only if they are free and qualified (**D-00**, UJ1 / UJ3 / UJ6). Angular PWA plus two Spring Boot Java 21 services ([ADR 0002](../adr/0002-split-backend-into-two-independently-deployable-components.md), [ADR 0015](../adr/0015-implement-elegibilidade-worker-in-java-with-spring-boot.md)). `escala-api` owns the published schedule and its changes; `elegibilidade-worker` runs deterministic function checks, text extraction and the IPMA poll. The client uses REST/HTTPS; the services use RabbitMQ ([ADR 0005](../adr/0005-use-rabbitmq-as-message-broker.md)). Each service has its own PostgreSQL ([ADR 0003](../adr/0003-one-postgresql-database-per-component.md)). AI extracts unavailability only, behind `AI_ENABLED` ([ADR 0011](../adr/0011-call-a-language-model-behind-a-feature-flag.md)); the extractor is Claude Haiku via the Claude Code CLI ([ADR 0016](../adr/0016-use-claude-haiku-through-the-claude-code-cli.md)). AI never decides swaps or cover ([ADR 0007](../adr/0007-deterministic-eligibility-engine-ai-never-decides.md), RF34 Won't). IPMA is **shown**, not used to set composition (RN10 off, RF27/RF28 Won't). Local and evaluation: Docker Compose (`docker compose up --build`). Cluster (team demo): Kubernetes + GitHub Actions + Argo CD. Readiness, never dispatch.

## Technology selection

Why these technologies, not others. Each row is an accepted ADR; 0016 was accepted on 2026-11-22 with the results of SCRUM-38 (two accuracy targets of 06 not met; prompts v1 and v2 were measured on 2026-12-24 in SCRUM-157 and SCRUM-201, and the product uses v2 by decision of the PO on that day). Same table as **High Level System Architecture**.

| Choice | Why it fits Escala | Rejected | ADR |
|---|---|---|---|
| Angular PWA | Roster on the phone without an app store; last-loaded roster readable offline (RNF06) | Native apps (two stores) | 0017 |
| Angular Material + CDK, TailwindCSS | Accessible ready-made controls towards WCAG 2.1 AA (RNF10); one palette for components and layout | Hand-written SCSS; PrimeNG; Bootstrap | 0020 |
| Two Spring Boot Java 21 services | Roster writes stay up when a check or IPMA call is slow; same language on both backends | Monolith; Python worker | 0002, 0015 |
| PostgreSQL, one database per service | Each service owns its data; no foreign keys across the queue | Shared database | 0003 |
| Flyway SQL migrations per service | Every schema change is a reviewed file; Hibernate only validates; rolling back an image never needs a database restore (RNF08) | `ddl-auto=update`; Liquibase | 0019 |
| RabbitMQ + outbox | At-least-once delivery; retries 5 s / 30 s / 2 min, then the DLQ; 202 without waiting (RNF02) | Synchronous REST between services; Kafka (operational cost) | 0005, 0009 |
| IPMA open data, hourly cache | Fire risk shown as information only | Using the RCM to size the *piquete* (RN10 off) | 0010, 0013 |
| Claude Haiku via CLI, `AI_ENABLED` | Extraction of unavailability only; the `evaluation` profile turns it off | AI that decides swaps or cover | 0007, 0011, 0016 |
| Docker Compose for evaluation | One command on a staff laptop (§12); Kubernetes with Argo CD stays the team's demo and release host | Kubernetes as the evaluation contract | 0018 |

**Where it runs.** Evaluation / walking skeleton: Docker Compose (`docker compose up --build`). That stack is the web PWA, two Java services, two PostgreSQL databases and RabbitMQ. Profile `observability` adds Tempo, Prometheus and Grafana. A profile `evaluation` adds `ipma-sim` (`tools/ipma-sim`, SCRUM-76) and is started with `IPMA_BASE_URL=http://ipma-sim:8090 docker compose --profile evaluation up --build`. Set `AI_ENABLED=false` for that profile. Team demo host: Kubernetes overlays under `infra/k8s` (dev / qa / prod, Argo CD, duckdns). Compose is the evaluation contract.

## System context

Source: [`c4-system-context.puml`](c4-system-context.puml).

![Escala — System context (C4 level 1)](images/c4-system-context.png)

## Containers

Source: [`c4-containers.puml`](c4-containers.puml). The same parts run on Docker Compose and on Kubernetes; `ipma-sim` runs only in the Compose profile `evaluation`.

![Escala — Containers (C4 level 2)](images/c4-containers.png)

- The browser talks only to `web`: nginx serves the PWA and forwards `/api/` to `escala-api`.
- `escala-api` and `elegibilidade-worker` never call each other. They exchange five events through RabbitMQ, each one written to the sender's outbox first.
- No arrow crosses into another component's database.
- Only the worker leaves the system: to IPMA every hour and, with `AI_ENABLED=true`, to Claude Haiku. That call is made by the Claude Code CLI, a process inside the worker's container (ADR 0016), not by an HTTP client of the worker.

## Components and data ownership

No component reads another component's database ([ADR 0003](../adr/0003-one-postgresql-database-per-component.md)). The worker gets the facts it needs on the event ([ADR 0008](../adr/0008-events-carry-the-state-the-consumer-needs.md)).

| Component | Responsibility | Owns data | Talks to | Sync / async |
|---|---|---|---|---|
| `escala-api` | Published schedule, members, unavailability, swaps, presence, cover, the history of the hour limits and the minimum rest (`hour_limit_change`) and of the other settings (`corps_setting_change`), who confirmed an assignment and the evaluation that allowed it (`assignment_confirmation`); DailyRisk display read model | `escala-db` | `web`; RabbitMQ | Sync REST (from `web`); async events (RabbitMQ) |
| `elegibilidade-worker` | Function checks (RF21), extraction (RF31, ADR 0016), cached RCM (RF25, RF29) | `elegibilidade-db` | RabbitMQ; IPMA; Claude Code CLI | Async events (RabbitMQ); sync HTTP (IPMA); local process (Claude Code CLI) |
| `web` | Member and supervisor screens; roster offline (RNF06) | None | `escala-api` | Sync REST |
| `ipma-sim` | IPMA paths and §6.5 failures (`evaluation` profile, SCRUM-76) | None | `elegibilidade-worker` | Sync HTTP |

Split by question: published roster versus slow or external work. If the worker is down, `escala-api` still accepts unavailability, swap requests and cover accepts; publishing a week or applying a swap waits for a valid check (RF24). A cover is filled at once, from the check made when the member was asked (ADR 0021).

## Asynchronous workflows

| Workflow | Trigger | Result | Why async |
|---|---|---|---|
| Function check | `AvaliacaoPedida` (`SWAP` / `COVER` / `ASSIGNMENT` / `CANDIDATE`) | `AvaliacaoConcluida` | Product path: 202 without waiting (RNF02); schedule changes only after `ELIGIBLE` (RF24). Walking skeleton `POST /api/v1/piquetes` returns 201 + `Location` |
| Extraction | `ExtracaoPedida` (free text and the reference date only; no name or member ID) | `ExtracaoConcluida` (`schemaVersion` 2, SCRUM-75): a list of `periods` in the format of 06 and of the evaluation dataset (`startDate`, `endDate` inclusive; optional `weekdays` and `startTime`/`endTime` in Lisbon time), with `method` `MODEL` / `BASELINE` / `FALLBACK`. An empty list means no proposal: the form is shown. If any proposed period has already ended or starts more than 6 months ahead, the worker rejects the whole proposal and sends an empty list (06), never a partial one. The member edits and confirms before anything counts (RF32) | Model may be down; form stays up (RF35) |
| Risk update | Hourly poll | `RiscoAtualizado` | Display only; does not change slots |

```mermaid
sequenceDiagram
  autonumber
  actor M as Member
  participant WEB as web
  participant API as escala-api
  participant MQ as RabbitMQ
  participant WK as elegibilidade-worker
  M->>WEB: Publish a week or accept a swap
  WEB->>API: POST with X-Trace-Id
  API->>API: Transaction: pending + outbox AvaliacaoPedida
  API-->>WEB: 202 check pending
  API->>MQ: Outbox publishes AvaliacaoPedida
  MQ->>WK: At least once
  alt new eventId
    WK->>WK: Deterministic rules, no AI
    WK->>MQ: Outbox AvaliacaoConcluida
    MQ->>API: Store result or ignore duplicate / older
  else retry then DLQ
    Note over MQ: 5 s, 30 s, 2 min, then DLQ
  end
```

**Eligibility flow (outbox, idempotency, DLQ):** the walking-skeleton `POST /api/v1/piquetes` returns **201** + `Location`; **202** is the contract for a publication, a candidate check and a swap still waiting for its checks (the sequence above); accepting a cover answers **200** at once (ADR 0021). The API writes pending state and an outbox row in one transaction; the outbox publishes `AvaliacaoPedida`; the worker ignores a duplicate `eventId` or stores the result and publishes `AvaliacaoConcluida`; failures retry after 5 s, 30 s and 2 min, then the dead-letter queue.

## Reliability of messaging

| §6.3 | Mechanism | Tests |
|---|---|---|
| Retries | A listener that fails does not wait: the message is published to the broker's retry queue `<queue>.retry.5s`, then `.retry.30s`, then `.retry.2m`, with the count in the header `escala-retry-count`. Each retry queue's TTL is the delay; it then sends the message back to its queue. The count travels with the message, so it survives a restart of the service ([ADR 0005](../adr/0005-use-rabbitmq-as-message-broker.md), [ADR 0009](../adr/0009-transactional-outbox-and-idempotent-consumers.md)) | TC-SCRUM-95-01 ([api](../../apps/escala-api/src/test/java/pt/isep/escala/escalaapi/messaging/RetryCountSurvivesRestartIT.java), [worker](../../apps/elegibilidade-worker/src/test/java/pt/isep/escala/elegibilidadeworker/messaging/RetryCountSurvivesRestartIT.java)) |
| Failures | After the third retry, or at once for a malformed message (not JSON, or an ID that is not a UUID), the message is rejected without requeue and the broker dead-letters it through `escala.dlx` to `<queue>.dlq`. `default-requeue-rejected=false`, so no message is ever put back in its queue in a loop | TC-SCRUM-95-01, TC-SCRUM-95-04 ([api](../../apps/escala-api/src/test/java/pt/isep/escala/escalaapi/messaging/MalformedMessageIT.java), [worker](../../apps/elegibilidade-worker/src/test/java/pt/isep/escala/elegibilidadeworker/messaging/MalformedMessageIT.java)) |
| Duplicates | `eventId` stored in `processed_event` in the same transaction as the effect; a second delivery is ignored ([ADR 0009](../adr/0009-transactional-outbox-and-idempotent-consumers.md), RNF05) | TC-SCRUM-95-02 ([api](../../apps/escala-api/src/test/java/pt/isep/escala/escalaapi/messaging/DuplicateDeliveryIT.java), [worker](../../apps/elegibilidade-worker/src/test/java/pt/isep/escala/elegibilidadeworker/messaging/DuplicateDeliveryIT.java)) |
| Eventual consistency | A slot is `PENDING`, then `ELIGIBLE` (evaluated) or `EVALUATION_FAILED` (failed), visible on `GET /api/v1/piquetes`. A failed evaluation never makes a slot `ELIGIBLE` and does not change a slot that is no longer `PENDING`; a swap or cover is not applied without a valid check ([ADR 0008](../adr/0008-events-carry-the-state-the-consumer-needs.md), RF24) | TC-SCRUM-95-03 ([api](../../apps/escala-api/src/test/java/pt/isep/escala/escalaapi/messaging/EvaluationStatesIT.java), [worker](../../apps/elegibilidade-worker/src/test/java/pt/isep/escala/elegibilidadeworker/messaging/EvaluationFailedIT.java)) |
| Topology | The queues, retry queues, DLQs and their arguments live in `infra/rabbitmq/definitions.json` (imported by the broker in Compose and in the clusters) and are declared again in code for the tests; a test keeps them equal, and keeps the three ConfigMap copies equal to the file | TC-SCRUM-95-05 ([api](../../apps/escala-api/src/test/java/pt/isep/escala/escalaapi/messaging/TopologyMatchesDefinitionsIT.java), [worker](../../apps/elegibilidade-worker/src/test/java/pt/isep/escala/elegibilidadeworker/messaging/TopologyMatchesDefinitionsIT.java)) |
| Broker start-up | A refused login does not stop a listener for good (`possibleAuthenticationFailureFatal=false`): it keeps trying and consumes once its user exists | TC-SCRUM-95-06 ([api](../../apps/escala-api/src/test/java/pt/isep/escala/escalaapi/messaging/ListenerAuthenticationIT.java), [worker](../../apps/elegibilidade-worker/src/test/java/pt/isep/escala/elegibilidadeworker/messaging/ListenerAuthenticationIT.java)) |

**Republish, then acknowledge.** A retry is published as a persistent message, on its own connection with publisher confirms and `mandatory`, and the original message is acknowledged only after the broker has confirmed and routed the copy. If the service stops between the two steps, the message is delivered twice but never lost; the consumer ignores the duplicate by its `eventId` (TC-SCRUM-95-02). The application's other connection, which the outbox uses, has publisher confirms too (next paragraph).

**Publish, then mark published (SCRUM-155).** The outbox relay sends each row as a persistent message with correlated publisher confirms (`spring.rabbitmq.publisher-confirm-type=correlated`) and waits up to 10 s for the broker's answer. It sets `published_at` only on an ack; on a nack, a timeout or a lost connection the row stays unpublished, the rest of the batch waits, and the row is sent again on the next run (every 500 ms). The relay refuses to start on a connection without confirms. A row can therefore be sent twice (confirmed, but the relay stopped before committing `published_at`); the consumer ignores the second copy by its `eventId` (RNF05). The broker keeps what it confirmed: every queue in `definitions.json` is durable, the messages are persistent, and in dev, qa and prod RabbitMQ is a StatefulSet with its data folder on a volume, so a restart of its pod keeps the queued messages (before SCRUM-155 it was a Deployment without a volume and lost them; a slot whose `AvaliacaoPedida` was lost stayed `PENDING` for ever, RNF04).

| SCRUM-155 | Mechanism | Tests |
|---|---|---|
| Durable broker | Durable queues, persistent messages; `rabbitmq` StatefulSet with a 512Mi volume at `/var/lib/rabbitmq` (`infra/k8s/*/shared/rabbitmq.yaml`); Compose has the `rabbitmq-data` volume | TC-SCRUM-155-01 ([BrokerRestartKeepsMessagesIT](../../apps/escala-api/src/test/java/pt/isep/escala/escalaapi/outbox/BrokerRestartKeepsMessagesIT.java), restarts the broker container) |
| Publisher confirms | `published_at` only on ack; nack or no answer leaves the row for the next run | TC-SCRUM-155-02 ([OutboxPublisherConfirmsIT](../../apps/escala-api/src/test/java/pt/isep/escala/escalaapi/outbox/OutboxPublisherConfirmsIT.java), a real nack; `OutboxPublisherTest` in [api](../../apps/escala-api/src/test/java/pt/isep/escala/escalaapi/outbox/OutboxPublisherTest.java) and [worker](../../apps/elegibilidade-worker/src/test/java/pt/isep/escala/elegibilidadeworker/outbox/OutboxPublisherTest.java)) |
| Duplicate after a republish | The `eventId` idempotency above | TC-SCRUM-155-03 (the TC-SCRUM-95-02 tests) |

**Two copies of `escala-api` (SCRUM-215).** Prod can have two (HPA `maxReplicas: 2`), and each runs every scheduled job. Five of them first take a PostgreSQL lock of their own (`pg_try_advisory_xact_lock`, [JobLock](../../apps/escala-api/src/main/java/pt/isep/escala/escalaapi/scheduling/JobLock.java)): the outbox relay, the reminders before a shift, the slots of who did not answer, the covers that nobody accepted, and the deletion of old free texts. The copy that does not get the lock does nothing and tries again on its next run. The lock lasts as long as the job's transaction, so a copy that stops halfway gives it back, and the rows it had not marked are sent by the other. The copies take turns and do not share the rows of one run, which keeps their order. The check after a swap and the deletion of old unavailabilities and candidate checks need no lock: they repeat nothing with two copies. The relay of `elegibilidade-worker` has no lock: with two workers an event can be sent twice, and the consumer ignores the second by its `eventId`.

| SCRUM-215 | Mechanism | Tests |
|---|---|---|
| One reminder, one alert, one cover request | One lock for each job | TC-SCRUM-215-01, 04, 05, 06 ([JobsInTwoCopiesIT](../../apps/escala-api/src/test/java/pt/isep/escala/escalaapi/piquete/JobsInTwoCopiesIT.java)), 07 (`UnavailabilityMessageIT`) |
| Each event sent by one copy, none left behind | The relay's lock, given back when the transaction ends | TC-SCRUM-215-02, 03 ([OutboxInTwoCopiesIT](../../apps/escala-api/src/test/java/pt/isep/escala/escalaapi/outbox/OutboxInTwoCopiesIT.java)) |

The outbox does not use `mandatory`: a message the broker confirms but cannot route (no queue bound) is dropped, as before. Every routing key the services publish is bound in `definitions.json` (TC-SCRUM-95-05).

**When an evaluation fails.**

- The worker cannot evaluate a request after the retries: it answers `AvaliacaoConcluida` with `result` `FAILED`, and the request goes to `worker.avaliacao-pedida.dlq`.
- `escala-api` cannot apply a result after the retries: it marks the slot `EVALUATION_FAILED`, and the result goes to `api.avaliacao-concluida.dlq`.
- If the worker's database is down, the `FAILED` answer cannot be written either: the slot stays `PENDING` until the DLQ is replayed.
- A failed evaluation is resolved by replaying the DLQ (operator) until the product offers a retry. What the supervisor sees and whether they can ask for a new check belong to the schedule stories (SCRUM-65, SCRUM-79). Replay steps: **Operations · Deployment and Operations**, "Replay a dead-letter queue".

Exchange `escala.events`. Consumers ignore a result older than the stored one (`outdated`). `ExtracaoPedida` holds free text, so a RabbitMQ policy deletes the messages of `worker.extracao-pedida.dlq` after 7 days (**09 · Security and Privacy Assessment**; `policies` in `infra/rabbitmq/definitions.json`, SCRUM-195). It is a policy because the arguments of a queue that already exists cannot change.

## External integration — IPMA

Endpoints: RCM `rcm-d{0,1,2}.json`; warnings `warnings_www.json`. Poll hourly by the worker ([ADR 0010](../adr/0010-poll-ipma-hourly-and-cache-the-last-valid-value.md)). DICO **1312**. Timeout **5 s**, two retries. Staleness **3 h**: show age and an assumed-higher *warning*; **do not** add slots ([ADR 0013](../adr/0013-assume-the-higher-risk-when-ipma-data-is-unusable.md), D-00). Cite IPMA as the source, with a link to its site, wherever its data is shown, and notify `webmaster@ipma.pt` (**AI Usage and Third-Party Attribution**).

| §6.5 | Detection | Behaviour |
|---|---|---|
| Unavailable | Timeout 5 s or HTTP error | Last cache + age; after 3 h, warning |
| Delayed | Old `dataPrev` / `fileDate` | Same |
| Incomplete | DICO missing | Keep last value for our municipality |
| Invalid | Bad JSON or RCM not 1–5 | Reject; keep last valid |

The simulator (`tools/ipma-sim`, Compose profile `evaluation`) serves the §6.5 modes `ok`, `unavailable`, `delayed`, `incomplete` and `invalid`. Fixtures (SCRUM-43): `tools/ipma-sim/fixtures/` holds the fetched `rcm-d0.json` and `warnings_www.json`, plus municipality-missing, invalid JSON and empty bodies.

## Degraded modes

| Down | Behaviour | Message |
|---|---|---|
| IPMA | Last RCM + age; warning only | "IPMA last updated this {age} ago, so it may be out of date and the risk may be higher now. The schedule is unchanged." |
| AI | Form fallback (RF35, ADR 0011); the `evaluation` profile sets `AI_ENABLED=false` | Off: only the form, with no message. On: "This is taking too long. Your text is still here; pick the dates below." after 10 s, or "Escala could not read your message this time. Your text is still here. Pick the dates below." when it fails |
| Worker or RabbitMQ | Requests 202; a week is not published and a swap not applied; covers already offered can still be accepted (ADR 0021) | "Check pending. Your shift will update when the check completes." |

If Escala itself is down, the corps uses the phone. Runbook: [Deployment and Operations](../operations/deployment-and-operations.md).

## Data model

Source: [`domain_model.puml`](domain_model.puml), with the names of the `@Entity` classes, compared with the migrations up to V30 in `escala-api` and V5 in `elegibilidade-worker`, plus V32 to V32_3 and V6 and V7 (SCRUM-203), V33 (SCRUM-228) and what V34 and V8 add (SCRUM-86). Cross-service IDs are references on events, never foreign keys. Instants in UTC; PWA shows `Europe/Lisbon` ([ADR 0012](../adr/0012-store-instants-in-utc.md)).

![Escala — Domain model, every entity](images/domain_model.png)

`escala-db` (blue):

- **Members and settings:** `Member` (with its functions), `MemberCertification` and `CertificationType` (TAS and TAT), `DrivingLicence`, `ExtraHoursRequest` (SCRUM-84), `CorpsSettings` (approval of swaps and covers, SCRUM-74, the overload warning, SCRUM-83, the days of the certification warning, SCRUM-81, and the wait before the alert, SCRUM-86) and its history `SettingChange`, `HourLimitSettings` and `HourLimitChange` (SCRUM-177, SCRUM-203), `CoverBalancePreference`, and the table `cover_overload_warning`, which has no class.
- **Roster:** `ScheduleDraft`, `WeekPublication`, `Piquete`, `Slot` (with the member's presence answer), `CandidateCheck`, `Assignment`, `AssignmentConfirmation`, `DailyRisk` (display only).
- **Unavailability, swaps and covers:** `Unavailability`, `UnavailabilityMessage` (the text is deleted on confirmation, on discard or after 24 hours), `SwapRequest` and `SwapCheck`, `CoverRequest` and `CoverOffer`, `DirectCheck` and `ExceptionalAssignment` (SCRUM-86), `Notification`.

`elegibilidade-db` (orange): `Evaluation` and `RiskObservation`. The worker stores no extraction: the periods it reads go back in `ExtracaoConcluida`.

Both databases also have `outbox_event` and `processed_event`, which are technical and are not drawn.

![Escala — Domain model, members and settings](images/domain_model_members.png)

![Escala — Domain model, shifts and assignments](images/domain_model_roster.png)

![Escala — Domain model, unavailability, swaps and covers](images/domain_model_changes.png)

![Escala — Domain model, elegibilidade-worker](images/domain_model_worker.png)

**Not built, so not drawn.** Earlier versions of the diagram had them for Sprint 3: `Vehicle`, `VehicleType` and `CompositionRule` (RN10 is off), `ServiceHoursEntry`, `AuditRecord`, `UnavailabilityExtraction` and `WeatherWarning` (the poll asks IPMA for the warnings and does not use them). The certification warning (SCRUM-81) is built but has no table: the list is made when it is asked for. `Application` is replaced by the cover offer: the first acceptance fills the slot (ADR 0021).

**Violated rules.** The worker stores the codes of the rules a member breaks (`RN01`, `RN02`, `RN03`, `RN05`, `RN06`, `RN07`, `RN08`, `RN12`, `RN13`, `RN14`) as a list on its evaluation and sends them in `AvaliacaoConcluida.violatedRules`. `escala-api` keeps the same codes on the row that asked for the check (Assignment, CandidateCheck, CoverOffer, DirectCheck or SwapCheck) and turns each into a fixed sentence (`RuleReasons`, RF22), so no text from the event reaches the screen. The purpose of a check (`SWAP`, `COVER`, `ASSIGNMENT`, `CANDIDATE`) and the member travel on `AvaliacaoPedida` and are not stored by the worker.

Consistency is strong inside each database and eventual between services (visible states). Free text is deleted after confirmation (RNF09). No names, contacts or date of birth leave `escala-db`; free text leaves once in `ExtracaoPedida`.

**D-01** (supervisor informed of swaps by default; approval per corps) and **D-02** (nobody accepts a cover: supervisor escalation and exceptional assignment with a reason) were decided by the PO on 2026-10-31 (SCRUM-50, SCRUM-51); see the **Investor Decision Log**.

## API outline

- REST: [`contracts/openapi.yaml`](../../contracts/openapi.yaml)
- Events: [`contracts/events/`](../../contracts/events/) — envelope `eventId`, `type`, `schemaVersion`, `occurredAt`, `traceId`
- Auth: mocked bearer token with `memberId` and `role` ([ADR 0006](../adr/0006-mock-authentication-and-enforce-roles.md)), implemented in SCRUM-63:
  - `GET /api/v1/auth/mock-users` lists the seeded synthetic users (ID, name, role) and `POST /api/v1/auth/mock-sign-in` returns the token of one of them; the PWA shows them on its sign-in screen and keeps the session in `localStorage`.
  - The token is `mock.` and the base64url of `{"memberId","role"}`. It is **not signed**: `escala-api` accepts it only for an active member whose role in the `member` table (migration V3) is the role in the token. Anyone can build the token of a seeded user, the same exposure as the mocked sign-in itself (09, T-01): synthetic data only, real authentication before any real data.
  - `auth/SecurityConfig` checks the role on the server for every request, path by path. Reading the schedule is open to any role; building and publishing it (writing piquetes, candidate checks, drafts, publications, confirming an assignment) and today's risk are `SUPERVISOR` only (09: the admin does not build the schedule); members and certifications are written by `ADMIN` only. No token, or one that is not accepted, answers `401`; a role that is not allowed, `403`; any other path is refused. The health endpoints and the two sign-in endpoints stay open. Tests: TC-SCRUM-63-01 to 04 ([test strategy](../testing/test-strategy.md)).
  - The token is never logged. Endpoints that act for a member will take it from the token (`SignedInMember`), never from the body (T-03, SCRUM-68 and SCRUM-73).
- Members (SCRUM-77): `GET` and `POST /api/v1/members`, `GET` and `PUT /api/v1/members/{id}`, `PUT /api/v1/members/{id}/certifications` and `GET /api/v1/certification-types`.
  - Only `ADMIN` registers and edits (09: "Edit members and certifications"); `SUPERVISOR` and `ADMIN` read the list; a `MEMBER` reads only themself. A new member is always `MEMBER`: changing a role waits for audit records (T-06).
  - The contact is in the answer only for the admin and the member themself, and is never logged (09, data minimisation).
  - Functions are the slot roles (`CREW_CHIEF`, `DRIVER`, `CREW_MEMBER`). There is one certification per type and one licence per class: a renewal replaces the dates, with no history. A driver needs a licence; a certification cannot expire before it was issued.
  - An invalid request answers `400` with `errors: [{field, code}]` and never the values (`ValidationErrorResponse` in the contract); every `400` of the API has this format since SCRUM-88. Tests: TC-SCRUM-77-01, 02 and 05.
  - No qualification rule (RN01, RN02) runs in `escala-api`: the eligibility rules belong to the worker (ADR 0007, SCRUM-65 and SCRUM-79).
- Corps settings (SCRUM-74, SCRUM-81, SCRUM-83, SCRUM-86): `GET /api/v1/corps-settings` for `SUPERVISOR` and `ADMIN`, `PUT` and `GET /api/v1/corps-settings/history` for `ADMIN` only. `corps_settings` has one row; `corps_setting_change` keeps each value that changed: old, new, who and when (SCRUM-203).
  - `approvalRequired` (off by default), and who may approve besides every supervisor (RN11): the admins (`adminsApprove`) and the members of the ranks in `approvingRanks`. Nobody else by default.
  - `overloadMultiple` (1.0 to 10.0, 2.0 by default) and `overloadMinimum` (1 to 31, 3 by default), for the overload warning; `certificationWarningDays` (1 to 365, 30 by default), for the expiring certifications; `coverAlertWaitMinutes`, for the direct assignment.
  - Only `approvalRequired` is required in a `PUT`; what is left out stays as it is. A number out of its range answers `400` with the field and a code, and nothing is saved.
- Expiring certifications (SCRUM-81, RF03): `GET /api/v1/expiring-certifications`, `ADMIN` only (`403` for the other roles).
  - The certifications of active members that expire within `certificationWarningDays`, and those already expired, earliest expiry first. Days are Lisbon dates, as for RN02: a certification is valid on its expiry date (`daysLeft` 0) and `expired` from the next day.
  - No notification is sent. The PWA shows the list above the members as "Expiring soon (next 30 days)". Tests: TC-SCRUM-81-01 to 03.
- Hour limits (SCRUM-177, [ADR 0022](../adr/0022-let-the-admin-edit-the-hour-limits-with-an-audit.md)): `GET` and `PUT /api/v1/hour-limits`, `GET /api/v1/hour-limits/history`, `ADMIN` only (`403` for the other roles).
  - Four whole numbers from 1 to 168: weekly and extra hours, for professionals and for volunteers. An invalid one answers `400` with the field and a code, and nothing is saved. `hour_limits` has one row, created with 40, 24, 10 and 8; `hour_limit_change` keeps each value that changed: old, new, who and when.
  - Every `AvaliacaoPedida` carries the limits in force as `hourLimits`, an optional field (`schemaVersion` stays 1). The worker checks RN12 with them, or with its own configuration when a request has none, and keeps the four limits it used on its `evaluation` (RF23). Tests: TC-SCRUM-177-02 to 05.
- Minimum rest and volunteer shift limit in Settings (SCRUM-203, [ADR 0024](../adr/0024-let-the-admin-edit-the-minimum-rest-and-the-volunteer-shift-limit.md)): two more groups of the same resource, `minimumRest` (five rests, from 1 to 72: one for volunteers, four for professionals) and `volunteerShift` (`shorterThan`, from 1 to 24), with the same errors, roles and history.
  - A group that is not sent stays as it is; one that is sent must be complete. `minimumRestChangedBy` and `minimumRestChangedAt` are of the minimum rest, `changedBy` and `changedAt` of the other limits; both come from `hour_limit_change`. V32 adds five columns to `hour_limits`, with 11, 24, 48, 72 and 12; V32_3 adds the rest of the volunteers, which starts as the rest after a shift under 12 h.
  - Every `AvaliacaoPedida` carries them as `minimumRest` and `volunteerShiftLimit`, optional fields. The worker checks RN07 and RN14 with them, or with its own configuration when a request has none, and keeps the six values on its `evaluation` (V6 and V7, RF23). The rules are the same, so the engine stayed `REGRAS_V6`. Tests: TC-SCRUM-203-01 to 07.
- Minimum rest (RN07, SCRUM-160): every `AvaliacaoPedida` carries the `period` (`DAY` or `NIGHT`) of the slot and of each other shift, an optional field (`schemaVersion` stays 1), and the member's shifts within 3 days of the slot, the longest rest there is.
  - The worker compares the slot with each of them, before and after it, in real hours. The earlier shift decides the rest: 11 h under 12 h; for professionals, 24 h after a day shift and 48 h after a night shift of 12 h or more, and 72 h after 24 h. The admin sets the four values (SCRUM-203). A shift sent with no period gets the rest of a night shift.
  - For a candidate check, the shifts of the open week come from the supervisor's draft and the published ones of the weeks beside it from `escala-db`. A published week is never changed by the rule; publishing it again checks it. Tests: TC-SCRUM-160-01 to 05 and 10.
- Volunteers (RN13 and RN14, SCRUM-179): two rules of the worker that do not apply to professionals.
  - RN13: no night shifts on two nights in a row, whether the other shift is the night before or the night after. A shift belongs to the date in Lisbon it starts on, or to the date before when it starts before 08:00. A shift sent with no period does not count as a night. Two shifts on the same night are for RN05 and RN07.
  - RN14: the shift is shorter than a limit, in real hours. It checks only the shift asked for, not the member's other shifts. The admin sets the limit (SCRUM-203), 12 h by default.
  - The walking skeleton's check of a new slot, a whole day, is for a placeholder professional, so RN14 does not refuse it. A published week is never changed by the rules; publishing it again checks it. Tests: TC-SCRUM-179-01 to 04.
- Extra hours (SCRUM-84, [ADR 0022](../adr/0022-let-the-admin-edit-the-hour-limits-with-an-audit.md)): `GET` and `POST /api/v1/extra-hours`, `POST /api/v1/extra-hours/{id}/end` and `/contest` for the member; `GET /api/v1/extra-hours/reviews`, `POST /api/v1/extra-hours/{id}/approve` and `/reject` for a supervisor. Only in `escala-api`: no event, and nothing for the worker. Migration V29 (`extra_hours_request`, `notification.extra_hours_id` and five types).
  - A professional, whatever their role, registers a shift extension or an off-hours call-out; a volunteer gets `403`. An extension names the slot of an ended shift of their own and starts when that shift ended: the server sets it. A call-out has a start.
  - Without an end it is `IN_PROGRESS`, at most one per member, and nobody is asked. With the end it is `WAITING` and every supervisor except the member is told (`EXTRA_HOURS_REQUESTED`).
  - Any supervisor decides, and nobody else (the approving roles in Settings are for swaps and covers), but never on their own (`403`; it is not in their list either). With no other supervisor it stays waiting. `APPROVED` is final. A rejection needs a reason: `REJECTED` can be contested once, with a comment (`CONTESTED`, the supervisors are asked again), and a second rejection is `REJECTED_AGAIN`, final in Escala.
  - A decision carries the `version` the supervisor read, so a retry or an old page never becomes the second, final rejection: it answers `409` `not_waiting`. Changes of one member's requests go one at a time (a lock on the member's row).
  - `400` and nothing saved: an end not after the start, a start or an end in the future, more than 24 h, a start more than 30 days ago, a time over a confirmed shift or over another request. Touching is not an overlap. A request rejected only once does not block its time, but once a newer request has that time it can no longer be contested (`409` `time_taken`).
  - Hours count in the week they were served, Monday to Sunday in Lisbon, split at Monday 00:00, as the time that really passed (ADR 0012). The supervisor sees the member's approved hours of that week and this request against `extra_professional`: above it is a warning, never a refusal.
  - **Decision: approved extra hours change no rule and no schedule.** They do not count for RN05 (overlap), RN07 (minimum rest) or RN12 (weekly hours), and the published shifts stay as they are. An extension or a call-out is an exception that already happened; the rules check what is planned.
  - The reason, the comment and the rejection reasons stay with the request, as for swaps, and are never logged. Tests: TC-SCRUM-84-01 to 09.
- Unavailability by form (SCRUM-64): `GET` and `POST /api/v1/unavailabilities`, `GET` and `DELETE /api/v1/unavailabilities/{id}`.
  - Every role declares its own periods; the member comes from the token, never from the body (T-03). A period of another member answers `404`, not `403`, and nothing changes.
  - Dates and times only, never a reason (09). `startsAt` and `endsAt` are ISO 8601 with an offset, stored in UTC (ADR 0012); the end is exclusive. In the PWA, a day without a time runs from 00:00 to 00:00 of the next day in Europe/Lisbon, and periods are shown in Lisbon time.
  - `201` with `Location` in under 500 ms (RNF02): one insert, no event. A period that has already ended (`in_the_past`) or starts more than 6 months ahead (`too_far_ahead`, as on 06) is refused; overlapping periods are kept; a change is `DELETE` and `POST`, there is no `PUT`.
  - A daily job (`UnavailabilityRetention`, 03:30 UTC) deletes the periods that ended more than 30 days ago (09, "Retention and deletion"). Tests: TC-SCRUM-64-01 to 04.
- The team's unavailability, to build the schedule (SCRUM-65): `GET /api/v1/unavailabilities/team?week=2026-W48`, supervisor only (`403` for the other roles).
  - Every member's periods that overlap the week, from Monday 00:00 in Lisbon to the Tuesday after it, so a night shift that starts on Sunday is covered until it ends. Who and when only: `memberId`, `startsAt`, `endsAt`, never an ID, the source or a reason (09). A missing week or one that does not exist answers `400` (`invalid_week`).
  - The Schedule page asks for it, with `GET /api/v1/members`, when the supervisor opens a shift: a member who can't come for some or all of the shift's time is listed and is not a candidate.
- Building and publishing the week (SCRUM-65, SCRUM-66, SCRUM-170, SCRUM-171, SCRUM-79). Every write is `SUPERVISOR` only.
  - `GET /api/v1/piquetes?week=2026-W48` lists the week's shifts and, once the week is published, who holds each slot. Any role reads it; it is also how a member sees their own shifts (SCRUM-67). `PUT /api/v1/piquetes/{id}` changes a shift's day, period, times and crew: a day that has passed in Lisbon answers `409`, and a slot someone holds is never removed.
  - `POST /api/v1/candidate-checks` checks every member with the role for a shift being built (`AvaliacaoPedida`, purpose `CANDIDATE`) and answers `202`. The PWA polls `GET /api/v1/candidate-checks/{id}` and offers only the members found `ELIGIBLE`.
  - `GET`, `PUT` and `DELETE /api/v1/schedule-drafts/{week}` keep the supervisor's draft on the server, checked like a publication, so it can always be published as it is. Publishing the week from it removes it.
  - `POST /api/v1/schedule-publications` sends the whole week with who is on each shift. Nothing changes yet: each member is checked (purpose `ASSIGNMENT`) and the answer is `202` with the publication `CHECKING`. When every check is back the week is `PUBLISHED` (applied as checked, members notified) or `BLOCKED` with its conflicts (nothing changes), as `GET /api/v1/schedule-publications/{id}` shows. A newer publication of the same week makes one still `CHECKING` `SUPERSEDED`.
  - `POST /api/v1/assignments/{id}/confirm` (RF24) answers `409` while the check is pending, when it is `INELIGIBLE` (with the rule sentence), or when it is older than the last change to the slot or the member (outdated). Otherwise the assignment is confirmed, and `assignment_confirmation` keeps the evaluation's ID and engine version.
  - Why the rules refused (SCRUM-80, RF23): each check keeps the version of the rules that answered (`engineVersion`). A refusal gives the rule codes and that version in the publication's conflicts, in the `409` of the confirmation, and in `GET /api/v1/swaps/{id}/checks` and `GET /api/v1/cover-requests/{id}/checks` (supervisor only). An `AvaliacaoConcluida` without a version goes to the DLQ at once and its check stays `PENDING`.
- Presence before a shift (SCRUM-70, SCRUM-71): `POST /api/v1/slots/{id}/presence` with `COMING` or `CANNOT_COME`, by the member holding the slot or a supervisor for them; anyone else gets `403` (SCRUM-172).
  - The member is asked (`SHIFT_CONFIRMATION_REQUESTED`) 24 h before the shift (`SHIFT_CONFIRMATION_ADVANCE_HOURS`). With no answer 4 h before it (`SHIFT_CONFIRMATION_ANSWER_DEADLINE_HOURS`) the slot becomes `NO_ANSWER`, the member gets `SHIFT_CONFIRMATION_EXPIRED` and a cover request opens. Whoever gets the shift later, through a cover, a swap or a publication, is asked again, whatever the member before them answered; a member who stays on the shift keeps their answer (SCRUM-222).
  - The answer is kept on the slot (`presence_status`), not as a record of its own.
- Unavailability in the member's own words (SCRUM-75, RF13, RF31 to RF33; escala-api and PWA side): `POST /api/v1/unavailability-messages`, `GET` and `DELETE /api/v1/unavailability-messages/{id}`, `POST /api/v1/unavailability-messages/{id}/confirm`.
  - Every role sends its own text (at most 500 characters). `202` at once: the text and the reference date (today in Lisbon) go to the worker as `ExtracaoPedida` through the outbox, never the member. The message is `PENDING` until `ExtracaoConcluida` v2 arrives, then `PROPOSED` with the periods read (maybe none: the PWA then suggests the form and discards the message).
  - Nothing counts until the member confirms (AC1). The PWA shows the periods in editable fields labelled "Read automatically", as patterns (dates, optional weekdays, optional Lisbon times); escala-api expands them only on confirmation into continuous periods in UTC, in the SCRUM-64 table with `source = FREE_TEXT` and no new columns (decision D). Whole days in a row become one period; overlapping periods are joined. A period that has ended, or that starts or ends more than 6 months ahead, rejects the whole confirmation; a period running now keeps only what has not ended.
  - The free text is deleted, with its outbox row, in the same transaction as the confirmation (AC4), on discard, or by `UnavailabilityMessageRetention` 24 hours after the message (every 10 minutes, RNF09). The row stays without the text, so the method and the latency can be counted. The text is never logged and never returned by the API.
  - At most 10 messages per member in any hour (09 T-11): the 11th answers `429` with `Retry-After`. Another member's message answers `404` with the JSON error body (SCRUM-88, below); confirming one without a proposal, or one already closed, `409`.
  - `ExtracaoConcluidaListener` applies an answer once per `eventId` and only to a `PENDING` message with the same `requestEventId`; an answer that does not follow v2 goes to the DLQ. Migration V6 (`unavailability_message`). Tests: TC-SCRUM-75-01 to 20; the worker side is TC-SCRUM-75-21 to 29 (#77).
- Fallback to the form (SCRUM-89, RF35, ADR 0011): `GET /api/v1/unavailability-messages/settings` answers `{"aiEnabled": …}` to any signed-in role. The value comes from `AI_ENABLED`, the same flag as the worker's: Compose passes it to both services, off unless it is set; the Kubernetes ConfigMaps set it to `true` in dev and qa and to `false` in prod (ADR 0016). The flag must be the same in both services (SCRUM-90).
  - AI off: the PWA shows only the form. A text sent anyway answers `409` with `errors: [{field: text, code: ai_off}]`, and nothing is stored.
  - An answer with no periods (e.g. "bom dia a todos"): the PWA shows "No dates found in your message. Pick the dates below." and discards the message.
  - No answer within 10 s of sending (counted in the PWA from the moment the member sends, as on page 06): the PWA stops polling, then discards the message, so a late `ExtracaoConcluida` finds no `PENDING` message and is ignored. The text stays in the box, in the component's memory only (never in browser storage), with "This is taking too long. Your text is still here; pick the dates below."
  - A new text sent while another is being read: the PWA deletes the older message first, so its text does not wait 24 h as `PENDING` (page 09), then sends the new one, even if that DELETE fails (the 24 h cleanup is the safety net). The new text gets its own 10 s. Tests: TC-SCRUM-89-01 to 03.
- Cover requests (SCRUM-72, RF43; opened by SCRUM-71): no new endpoint. `POST /api/v1/slots/{id}/presence` with `CANNOT_COME` calls `CoverRequestService.open(slot, CANNOT_COME, now)` in the same transaction (SCRUM-71 AC1); the 4 h deadline of SCRUM-71 AC2 calls the same method with `NO_ANSWER`. Migration V12 (`cover_request`, `cover_offer`, and three columns and three types on `notification`).
  - `open()` cancels the member's `CONFIRMED` assignment on the slot, makes one `OPEN` cover request (at most one per slot, so a second "I can't come" asks nobody twice), tells every supervisor (`SLOT_OPENED`, with why it opened: `CANNOT_COME` or `NO_ANSWER`), and checks every other member with the slot's function: one `cover_offer` and one `AvaliacaoPedida` (purpose `COVER`, `assignmentId` the offer) each, through the outbox, with their unavailability and `CONFIRMED` shifts from a day before to a day after the shift.
  - "Free and qualified" is the slot's function plus what the worker's rules check (RN01, RN05 for "on duty", RN06 for "unavailable"; ADR 0007). No rule runs in `escala-api`; RN04 is the crew's minimum, not a member's qualification, and is not checked here.
  - On `ELIGIBLE` the offer is `OFFERED` and the member gets `COVER_REQUESTED`; `INELIGIBLE` or a failed check leaves it `NOT_OFFERED`, and the member is not told.
  - The supervisor gets `COVER_ESCALATED` once: `NO_CANDIDATES` as soon as nobody else has the function or the last answer is back with nobody asked (AC3); `NO_ACCEPTANCE` when nobody accepted 30 min after the request or 2 h before the shift, whichever comes first (AC4; `escala.cover.no-acceptance-after` and `escala.cover.alert-before-shift`, checked every minute). A request whose shift has started is `CLOSED`.
  - Notifications are in the app only (RF20); the PWA writes the text from the slot's function and shift. Tests: TC-SCRUM-71-01, TC-SCRUM-72-01 to 07.
- Accepting a cover (SCRUM-73, ADR 0021): `POST /api/v1/cover-requests/{id}/accept`, by the member asked (the member comes from the token; not asked answers `404`). Migration V16.
  - `200` at once: the request is `FILLED` by one conditional update (only the first stored answer wins), the offer is `ACCEPTED`, the slot is `FILLED` again with its presence back to `UNCONFIRMED`, and the member holds it through a `CONFIRMED` assignment with `cover_request_id` (no `publication_id`). The member who couldn't come, the others still asked and the supervisors get `COVER_FILLED`. Accepting again answers the same `200`.
  - `409` with `code`: `already_filled` (another answer was stored first; that member also gets `COVER_FILLED`), `closed` (the shift has started), `no_longer_eligible` with `reason` (`UNAVAILABLE`, `ON_DUTY`).
  - Offers are withdrawn (`NOT_OFFERED` with `withdrawn_reason`) when the member's facts change after they were asked: a declared unavailability (`UnavailabilityDeclared`, from the form or a free-text message) gives `UNAVAILABLE`; a `CONFIRMED` assignment at the same time (a published week or another accepted cover) gives `ON_DUTY`. No rule runs in `escala-api`. A request left with nobody asked nor being checked alerts the supervisor (`NO_CANDIDATES`).
  - `escala.cover.time_to_fill` (Micrometer timer, buckets at 5, 15, 30, 60 and 120 min) records the time from the slot opening to the acceptance (AC3); `cover_request.filled_at − opened_at` keeps it per request. `cover_request.version` makes a change from an older copy fail instead of undoing an acceptance.
  - The PWA shows "Yes, I can" under "Can you cover a shift?" in the bell, then the answer ("You are covering this shift.", "Someone else covered it first.", "You can no longer take it: …"). Tests: TC-SCRUM-73-01 to 07.
- Direct assignment (SCRUM-86, D-02, [ADR 0023](../adr/0023-let-the-supervisor-override-availability-and-weekly-hours-with-a-reason.md)): after `COVER_ESCALATED`, and while the request is `OPEN`, any supervisor may assign a member with a reason. Migration V34 (V8 in the worker).
  - The alert that nobody can cover (`NO_CANDIDATES`) waits `coverAlertWaitMinutes` of the corps settings (0 to 120, 0 by default) from the moment nobody is asked nor being checked (`cover_request.nobody_left_since`), and never past the time of `NO_ACCEPTANCE`. The job that runs every minute sends it. If someone can be asked again in the meantime, the wait starts over.
  - `POST /api/v1/cover-requests/{id}/direct-checks` checks every member with the slot's function, except the one who left it (a `direct_check` each, purpose `CANDIDATE`), and `GET` reads the answers. The ID of a check is made from the facts sent, as for a swap, so a check with the facts of now is not asked again.
  - The worker says in `overridableRules` which of the violated rules can be overridden: RN06, and RN12 while each week stays within the weekly limit plus the extra-hour limit less the extra hours already approved (`candidate.approvedExtraHours`). The list is empty when any other rule failed. A member is `OVERRIDABLE` when every violated rule is in it.
  - `POST /api/v1/cover-requests/{id}/assign` takes the member, their check, the reason and, for an override, `overrideConfirmed`. `409` with `code`: `already_filled`, `awaiting_approval`, `closed`, `not_alerted`, `not_checked`, `not_eligible`, or `check_outdated` when a fact changed since the check, which is then asked again. It holds the same rows and uses the same conditional update as an acceptance (ADR 0021).
  - The member gets `COVER_ASSIGNED` with the reason, and whoever a cover tells gets `COVER_FILLED`. It counts as a cover in the balance and in the overload warning, but not in `escala.cover.time_to_fill`, which measures acceptances.
  - `exceptional_assignment` keeps the member, the slot, the times, the rules overridden, the reason, who assigned and the engine version. It holds while that member is on that slot at those times, so it does not pass to another member in a swap.
  - Publishing the week again accepts a refusal when all its rules can be overridden and such a record covers each: RN06 on that shift, RN12 on every shift of the member that week. A member who stays on a shift keeps their slot.
  - `exceptionalReason` and `alertedCoverRequestId` are in the slots of `GET /api/v1/piquetes` only for whoever may read them: the reason for supervisors and that member, the request for supervisors. The reason is never logged. Tests: TC-SCRUM-86-01 to 06.
- Swaps (SCRUM-68, SCRUM-69, D-01): `GET /api/v1/swaps/options?slotId=` lists the colleague shifts a member may ask for, and `POST /api/v1/swaps` asks the colleague (`SWAP_REQUESTED`); the schedule does not change.
  - Each must have the function of the shift they would take (`wrong_function`). A shift that starts within the corps notice (`SWAP_MINIMUM_NOTICE`, 2 h) is refused (`too_soon`): the member uses "I can't come".
  - `GET /api/v1/swaps` and `GET /api/v1/swaps/{id}` answer either member; anyone else gets `404`. `POST /api/v1/swaps/{id}/decline` tells the member who asked (`SWAP_DECLINED`).
  - `POST /api/v1/swaps/{id}/accept` answers `202`: the worker checks each member for the shift they would take (a `swap_check` each, purpose `SWAP`), never for the one they leave (SCRUM-187). When both come back `ELIGIBLE` they exchange holders (`SWAP_APPLIED` to both members and the supervisors) or, when the corps requires approval (SCRUM-74), the swap waits for the supervisor. Otherwise both shifts stay, the request stays `PENDING` and `refusal` in `GET /api/v1/swaps/{id}` says why. The member who asked is told once (`SWAP_DECLINED`, with a note that says neither who was refused nor why, SCRUM-219). Each member reads only the reason of their own check; for the other's it says "Your colleague can't take this shift." (T-08).
  - Once one of the two shifts has started, the swap is no longer applied: accepting and approving answer `409` `already_closed`.
  - When the worker fails to check one of them, that is not a refusal: `checkFailed` is `true` and the colleague can accept again. Only then, or when the supervisor approves, is the failed check asked again, with the same ID and a new event; an answer from before the failure is ignored.
  - The ID of a `swap_check` is made from the facts sent to the worker (the shift, the hour limits, the minimum rest and the volunteer shift limit, and the member's unavailability, other shifts, certifications, licences and roster status). When one of them changed since, the check is dropped and asked again, before the swap is applied, when the colleague accepts again or when the supervisor approves; a late answer to the dropped one is ignored.
  - `POST /api/v1/swaps/{id}/approve` never applies a swap with an older check (SCRUM-229). When a check has to be asked again it answers `409` with the message "Check pending" and no `errors`, as for a cover, and the swap keeps waiting. The supervisor approves again when the answers are back: the swap is applied, or the `409` says which member the rules refuse and why. Tests: TC-SCRUM-229-01 to 06.
  - The PWA reads the request every second for up to 20 s after the `202` and shows "Swap done.", the reason, or "We couldn't check this swap. Try again."; after that, "Check pending. Your shift will update when the check completes." Tests: TC-SCRUM-187-01 to 07.
- The supervisor's approval (SCRUM-74, RN11, D-01): only when `approvalRequired` is on. Whoever may approve decides, but never on a swap or a cover of their own (`403`). Migrations V26 and V32_1.
  - A swap whose two checks came back `ELIGIBLE` becomes `AWAITING_APPROVAL`, and nothing changes in the schedule. `POST /api/v1/swaps/{id}/approve` applies it, as above; `POST /api/v1/swaps/{id}/reject` needs a reason (at most 500 characters), which both members see (`SWAP_REJECTED`).
  - Accepting a cover answers `202` instead of `200`: the request waits, and another member who accepts gets `409` `awaiting_approval`. `GET /api/v1/cover-requests/{id}` shows who leaves and who accepted.
  - `POST /api/v1/cover-requests/{id}/approve` gives the slot to the member (`COVER_APPROVED`). It answers `409` `no_longer_eligible` when they declared an unavailability or took another shift at that time since. When their other shifts near this one changed since the check, they are checked again first: `409` with the message "Check pending" (SCRUM-204).
  - `POST /api/v1/cover-requests/{id}/reject` needs a reason (`COVER_REJECTED`) and sends the request back to the other members asked.
  - Those who may approve are asked with `SWAP_APPROVAL_REQUESTED` and `COVER_APPROVAL_REQUESTED`. Deciding the same way twice has one effect (RNF05). Tests: TC-SCRUM-74-01 to 04.
- Cover balance (SCRUM-82, RF44): `GET` and `PUT /api/v1/members/{id}/cover-balance`, for the member themself only. Any other ID answers `404`, for the supervisor and the admin too.
  - `given` and `received` are counted from the `FILLED` cover requests of the last 12 months, on the Lisbon calendar. A cover counts from the moment the slot is filled; the presence answer does not change the count, and swaps never count.
  - `PUT` only hides or shows the card. The choice is kept on the server (`cover_balance_preference`, migration V27), so it is the same on every device, and the counting goes on. Tests: TC-SCRUM-82-01 to 04.
- Overload warning (SCRUM-83, RF45): no endpoint. When a cover is filled, `escala-api` counts the covers that the member took in that calendar month (Lisbon).
  - Above `overloadMultiple` times the corps' average, and with at least `overloadMinimum` covers, every other active supervisor gets `COVER_OVERLOAD`, which names only that member and their count. Exactly the multiple gives no warning. The average is over the active roster, without the admin accounts.
  - Once per member per month (`cover_overload_warning`, migration V30). Members never get it. Tests: TC-SCRUM-83-01 to 04.
- Notifications (SCRUM-66, RF20): `GET /api/v1/notifications` lists the signed-in member's own, newest first (at most 50); `POST /api/v1/notifications/{id}/read` and `POST /api/v1/notifications/read` mark one or all as read. In the app only; the PWA writes each text from the notification's type and context (the types are on the domain model).
  - Clearing (SCRUM-228): `POST /api/v1/notifications/{id}/clear` takes one off the member's list, and `POST /api/v1/notifications/clear` all of them up to `upTo`, the `createdAt` of the newest one they saw, so that one arriving meanwhile stays; the ones older than the 50 shown leave too. Both answer `clearedAt`, and `POST /api/v1/notifications/clear/undo` with it brings back what left at that moment, unread if it was unread. The row is only marked (`cleared_at`, V33), not deleted: it is the proof that the member was told.
  - One that still needs the member's answer (`needsAnswer` in the list) can't be cleared: alone it answers `409` `needs_answer`, and "all" leaves it there. They are a cover they were asked to take and have not read, a swap or an approval that still waits, and a shift confirmation without an answer; each stops needing it once it is answered elsewhere, closed, or too late. Extra hours are decided on their own page, so their notifications can be cleared. Tests: TC-SCRUM-228-01 to 08.
- Language of the app (SCRUM-199, ADR 0025): the PWA writes every sentence, in Portuguese or English; the API never knows the language. What the API refuses comes with a code and its values beside the English `message`: `refusalDetail` (`code`, `rules`, `weekday`, `minutes`) in the `409` of a cover or a swap and in `GET /api/v1/swaps/{id}`. `COVER_OVERLOAD` comes with `overload` (the member, their covers, the month, the average); it is kept as JSON in the `note` column, and warnings from before have only their English sentence. Tests: TC-SCRUM-199-01 to 05.
- Fire risk (SCRUM-76, ADR 0010, ADR 0013): `GET /api/v1/risk/today`, `SUPERVISOR` only, answers today's RCM for DICO 1312 from the `daily_risk` read model (`RiscoAtualizado`), its age, and `assumedHigher` when the value is at least 3 h old or the last poll was unusable. Display only.
- Errors (SCRUM-88): every error answers Spring Boot's JSON body (`timestamp`, `status`, `error`, `path`), and every `400` adds `errors: [{field, code}]`, never the rejected values. Always JSON, whatever the `Accept` header: `validation/JsonErrorController` replaces the Whitelabel page (`server.error.whitelabel.enabled=false`), and a `401`, `403` or `404` goes through `/error` so it has the same body.
- Header: `X-Trace-Id` (RF37)

Walking skeleton: `POST /api/v1/piquetes` (201 + `Location`, slot `PENDING`) · worker `SEMPRE_ELEGIVEL` · `ELIGIBLE` · today's piquete PWA (SCRUM-45/46/47). Health: `/actuator/health` with `liveness` and `readiness` groups (RF36).

## Deployment view

Source: [`c4-deployment.puml`](c4-deployment.puml). There are two ways to run Escala ([ADR 0018](../adr/0018-run-docker-compose-for-evaluation-and-kubernetes-with-argo-cd-for-team-environments.md)): Docker Compose for evaluation and local work, and Kubernetes with Argo CD for the team's environments.

### Docker Compose: evaluation and local work

![Escala — Deployment on Docker Compose](images/c4-deployment-compose.png)

- `docker compose up --build` starts six containers: `web`, `escala-api`, `elegibilidade-worker`, two PostgreSQL and RabbitMQ. PWA `http://localhost:8000` proxies `/api/` to the API; API `http://localhost:8080/actuator/health`; worker `:8081`.
- Profile `evaluation` adds `ipma-sim`: `IPMA_BASE_URL=http://ipma-sim:8090 docker compose --profile evaluation up --build` (SCRUM-76).
- Profile `observability` adds Tempo, Prometheus and Grafana (`http://localhost:3000`). Loki and Alloy run only on Kubernetes.
- Java images include the OpenTelemetry agent (`JAVA_TOOL_OPTIONS`); Compose sets `OTEL_JAVAAGENT_ENABLED=false` unless tracing is on. The AI is off unless `AI_ENABLED=true`.
- On some Windows hosts port 5672 is excluded by Hyper-V; map RabbitMQ to `RABBITMQ_PORT` in `.env` (container AMQP stays 5672).

### Kubernetes with Argo CD: the team's environments

![Escala — Deployment on Kubernetes, how a version reaches the environments](images/c4-deployment-kubernetes.png)

- One k3s cluster on one virtual machine has three environments, each in its own namespace with its own databases, broker and secrets: `https://escala-dev.duckdns.org`, `escala-qa.duckdns.org`, `escala-prod.duckdns.org`.
- GitHub Actions builds the images, pushes them to GHCR, renders `infra/k8s/<env>` with Kustomize and writes the result to the branch `deploy/<env>`: a merge to `main` for dev, a `release/X.Y.Z` branch for QA, a GitHub Release for prod.
- Argo CD compares the cluster with that branch. A person clicks **Sync** in every environment: automatic sync has been off since 2026-11-29 ([Deployment and Operations](../operations/deployment-and-operations.md)).
- Traefik ends TLS; cert-manager asks Let's Encrypt for the certificate of each host. Git holds the passwords only as Sealed Secrets.

![Escala — Deployment on Kubernetes, inside one environment](images/c4-deployment-environment.png)

- `web`, `escala-api` and `elegibilidade-worker` are Deployments (one pod in dev and QA, up to two in prod). The two PostgreSQL and RabbitMQ are StatefulSets with a volume; the databases have a backup every night, kept 7 days in the cluster and copied to Azure Blob Storage, also for 7 days (SCRUM-91).
- The AI is on in dev and QA and off in prod.
- One namespace, `observability`, watches the three environments.

**What each environment runs.** The pictures show `infra/k8s` on `main` at `a17f4983` (2026-12-28), the version published to dev. QA and prod are at 0.5.0 (2026-12-06) until the next release: there RabbitMQ is still a Deployment with no volume, and QA has no login for the Claude Code CLI yet.

Compose sets `SPRING_RABBITMQ_DYNAMIC=false`. Topology comes from `infra/rabbitmq/setup.sh` (the `escala-api` user cannot declare exchanges). Runbook: [Deployment and Operations](../operations/deployment-and-operations.md).

## Observability and SLIs

- Logs: timestamp + level + `trace_id` in the pattern; JSON logs are SCRUM-48; never contacts or free text. `DEBUG` only for `pt.isep.escala`; request bodies, message bodies, SQL values and exception messages never reach the logs (SCRUM-94, see Deployment and Operations)
- Health (RF36; through the web proxy `/api/actuator/...`), on both services (SCRUM-88):
  - `/actuator/health/liveness`: the process only (`livenessState`). The Kubernetes liveness probe, so a dependency that is down never restarts the pod.
  - `/actuator/health/readiness`: the Kubernetes readiness probe; with a dependency in it down, it answers `503` within seconds (connection timeouts of 3 s for Hikari and RabbitMQ) and the pod leaves the Service.
    - `elegibilidade-worker`: `readinessState`, the database (`db`), RabbitMQ (`rabbit`) and the listener containers (`listeners`, DOWN when one is not running).
    - `escala-api`: `readinessState` and the database (`db`) only. The outbox lets the API keep serving with the broker down (events wait in `outbox_event`), so RabbitMQ and the listeners stay out of readiness and a broker failure does not take every API pod out of the Service.
  - `/actuator/health`: all indicators (`db`, `rabbit`, `listeners` included); no probe uses it. On `escala-api` it is where a broker or listener failure shows (`503`).
  - Docker Compose: the `escala-api` healthcheck uses `/actuator/health/readiness`, like the Kubernetes probe, so the API does not turn unhealthy when only the broker is down. The `elegibilidade-worker` healthcheck only opens port 8081.

- Where it goes, in both ways to run Escala:

  | Signal | Path | Docker Compose, profile `observability` | Kubernetes, namespace `observability` |
  |---|---|---|---|
  | Traces | OpenTelemetry Java agent in both Java images → Tempo (OTLP) | Off unless `OTEL_JAVAAGENT_ENABLED=true`; kept 7 days | On, with 25 % of the traces in dev and QA and 10 % in prod; kept 3 days |
  | Metrics | Prometheus reads `/actuator/prometheus` of both services every 30 s | Kept 7 days, at most 2 GB | The same, for the three environments |
  | Logs | Alloy reads the logs of the pods → Loki | `docker compose logs` | Kept 90 days |
  | Dashboard | Grafana reads Tempo, Prometheus and, on Kubernetes, Loki | `http://localhost:3000` | `https://escala-grafana.duckdns.org` |

- One trace across the outbox (RF37, SCRUM-93): each `outbox_event` row stores the W3C `traceparent` of the span that wrote it (the HTTP request in `escala-api`, the consumed message in the worker). The relay opens `outbox publish <routingKey>` with that context as its parent and sends `traceparent` in the message headers, so `POST /api/v1/piquetes` → `AvaliacaoPedida` → worker → `AvaliacaoConcluida` → slot is one trace in Tempo with spans from both services. A row with no `traceparent` (written by a scheduled job, or before the change) is published as before, in a new trace. The application `traceId` in the payload is unchanged. Tests: TC-SCRUM-93-01/02/04 ([api](../../apps/escala-api/src/test/java/pt/isep/escala/escalaapi/outbox/OutboxTraceContextIT.java), [worker](../../apps/elegibilidade-worker/src/test/java/pt/isep/escala/elegibilidadeworker/outbox/OutboxTraceContextIT.java)); TC-SCRUM-93-03 is checked in Tempo. The `opentelemetry-api` version in the poms must not be newer than the one the agent bundles (agent 2.26.1, API 1.60.1).
- Metrics (RF38, SCRUM-97): `/actuator/prometheus` on both services, scraped by Prometheus every 30 s and not forwarded by the web proxy. Checks requested and completed, the latency of SLI 1, outbox rows not published, DLQ depth and dead-lettered messages, and the checks waiting for the worker (`escala_checks_waiting{purpose}`, counted in the `escala-api` database, SCRUM-98); tags only from closed lists (no IDs, no free text, T-07). The time to fill a cover is `escala_cover_time_to_fill_seconds` (SCRUM-73, ADR 0021). IPMA age and extraction fallbacks are not measured yet.
- Dashboard (RF39): *Escala - operations*, kept in Git in `infra/observability/dashboards/`
- SLI 1: function-check p95 < 5 s (RNF01), from `AvaliacaoPedida` outbox to applied `AvaliacaoConcluida`: `escala_evaluation_latency_seconds`, measured in `escala-api` from the `created_at` of the request's outbox row
- SLI 2: ≥ 95 % of checks without DLQ replay or exceptional assignment: dead-lettered messages of both services and members assigned directly (`escala_assignments_exceptional_total`, SCRUM-86) against `escala_evaluations_requested_total`

## Where each box comes from

A box or an arrow is in a C4 diagram only if a file of this repository proves it. **Declared** means that the file creates it; **referenced** means that files depend on it but its installation is not in the repository.

| Box | File | Proof |
|---|---|---|
| Member, Supervisor, Commander | `apps/escala-api/src/main/java/pt/isep/escala/escalaapi/auth/SecurityConfig.java`, `member/AccessRole.java` | Declared |
| Teaching staff or developer; one machine with Docker | `docs/operations/deployment-and-operations.md` ("Environments"), ADR 0018 | Referenced |
| Team | `docs/operations/deployment-and-operations.md` ("Deploy") | Referenced |
| Profiles `evaluation` and `observability` | `compose.yaml` | Declared |
| Dispatch and incident systems (no arrow) | `README.md`, "Out of scope" | Declared as out of scope |
| `web` | `apps/web/Dockerfile`, `compose.yaml`, `infra/k8s/*/web/deployment.yaml` | Declared |
| `escala-api` | `apps/escala-api/Dockerfile`, `compose.yaml`, `infra/k8s/*/escala-api/deployment.yaml` | Declared |
| `elegibilidade-worker`, with the Claude Code CLI | `apps/elegibilidade-worker/Dockerfile`, `compose.yaml`, `infra/k8s/*/elegibilidade-worker/deployment.yaml` | Declared |
| `escala-db`, `elegibilidade-db` | `compose.yaml` (`pg-escala-api`, `pg-elegibilidade-worker`), `infra/k8s/*/escala-api/postgres.yaml`, `infra/k8s/*/elegibilidade-worker/postgres.yaml` | Declared |
| RabbitMQ | `compose.yaml`, `infra/k8s/*/shared/rabbitmq.yaml`, `infra/rabbitmq/definitions.json` | Declared |
| `ipma-sim` | `tools/ipma-sim/Dockerfile`, `compose.yaml` (profile `evaluation`) | Declared |
| IPMA open data | `apps/elegibilidade-worker/src/main/java/pt/isep/escala/elegibilidadeworker/risk/IpmaClient.java` | External |
| Claude Haiku | `apps/elegibilidade-worker/src/main/java/pt/isep/escala/elegibilidadeworker/extracao/claude/ClaudeCliExtractor.java`, ADR 0016 | External |
| GitHub Actions, container registry | `.github/workflows/build-images.yml`, `deploy-dev.yml`, `deploy-qa.yml`, `deploy-prod.yml` | Declared |
| Branches `deploy/dev`, `deploy/qa`, `deploy/prod` | `.github/workflows/deploy.yml` | Declared |
| Environments dev, QA and prod | `infra/k8s/dev`, `infra/k8s/qa`, `infra/k8s/prod` | Declared |
| Nightly backup, with a copy in Azure Blob Storage (SCRUM-91) | `infra/k8s/*/escala-api/backup.yaml`, `infra/k8s/*/elegibilidade-worker/backup.yaml`, `infra/backup/` | Declared |
| Alloy, Loki, Tempo, Prometheus, Grafana (Kubernetes) | `infra/k8s/observability/` | Declared |
| Tempo, Prometheus, Grafana (Compose) | `compose.yaml` (profile `observability`), `infra/observability/` | Declared |
| Let's Encrypt | `infra/cluster/cluster-issuer.yaml` | External |
| k3s on one virtual machine | `README.md`, `docs/operations/deployment-and-operations.md` | Referenced |
| Argo CD | `infra/argocd/apps.yaml`, `infra/argocd/ingress.yaml` | Referenced; its applications are declared |
| Traefik | `ingressClassName` and annotations in `infra/k8s/*/web/ingress.yaml` | Referenced |
| cert-manager | `infra/cluster/cluster-issuer.yaml`, annotation in `infra/k8s/*/web/ingress.yaml` | Referenced; its issuer is declared |
| Sealed Secrets | `infra/k8s/*/*/sealed-secret*.yaml`, `infra/scripts/seal-secrets.sh` | Referenced; its secrets are declared |

| Arrow | File |
|---|---|
| Person → `web` | `infra/k8s/*/web/ingress.yaml` (HTTPS), `compose.yaml` (HTTP) |
| `web` → `escala-api` | `infra/compose/nginx.conf`, `infra/k8s/*/web/configmap.yaml` |
| Service → its own database | `SPRING_DATASOURCE_URL` in `compose.yaml` and in the `configmap.yaml` of each service in `infra/k8s/*` |
| Services ↔ RabbitMQ, the five events | `infra/rabbitmq/definitions.json`, `contracts/events/`, `outbox/` in both services |
| Worker → IPMA, every hour | `risk/IpmaClient.java`, `risk/IpmaPoller.java` |
| Worker → `ipma-sim` | `IPMA_BASE_URL` in `compose.yaml` |
| Worker → Claude Haiku | `extracao/claude/ClaudeCliExtractor.java`; `AI_ENABLED` in `compose.yaml` and in `infra/k8s/*/elegibilidade-worker/configmap.yaml` |
| GitHub Actions → registry and `deploy/*` | `.github/workflows/build-images.yml`, `.github/workflows/deploy.yml` |
| Argo CD → Git branches → environments, observability | `infra/argocd/apps.yaml` |
| Team → Argo CD, manual Sync | `docs/operations/deployment-and-operations.md` ("Deploy") |
| Cluster → registry | `image:` in `infra/k8s/*/*/deployment.yaml` |
| Traefik → `web` | `infra/k8s/*/web/ingress.yaml` |
| cert-manager → Let's Encrypt | `infra/cluster/cluster-issuer.yaml` |
| Services → Tempo | `OTEL_EXPORTER_OTLP_ENDPOINT` in `compose.yaml` and in the `configmap.yaml` of each service |
| Prometheus → services | `infra/observability/prometheus.yml`, `infra/k8s/observability/prometheus/configmap.yaml` |
| Alloy → pods, Loki | `infra/k8s/observability/alloy/configmap.yaml`, `infra/k8s/observability/alloy/rbac.yaml` |
| Grafana → Tempo, Prometheus, Loki | `infra/observability/grafana-datasources.yaml`, `infra/k8s/observability/grafana/configmap.yaml` |

To draw the pictures again, with PlantUML 1.2024.3 or later and Graphviz, from this folder:

```
java -jar plantuml.jar -charset UTF-8 -failfast2 -nometadata -tpng -o images c4-system-context.puml c4-containers.puml c4-deployment.puml domain_model.puml
```

## Done when

- [x] §7.1.2 #7 covered: system context, containers, data model, API, async workflow, IPMA, deployment
- [x] Content matches D-00 (UJ1 / UJ3 / UJ6); D-01 and D-02 decided (SCRUM-50, SCRUM-51)
- [x] This file pasted to Confluence **07 · Technical Design**
- [x] PlantUML exported on Confluence (system context, containers, deployment, domain model)
- [x] Reviewed by another team member
- [x] Status set to Done
