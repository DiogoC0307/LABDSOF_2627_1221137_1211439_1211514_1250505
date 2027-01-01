# 0022 · Let the admin edit the hour limits with an audit

| Field | Value |
|---|---|
| Date | 2026-12-15 |
| Status | Accepted |
| Deciders | Diogo Pereira, Diogo Sousa, Pedro Costa, Diogo Costa |

## Context

The corps limits how many hours a member may serve: a weekly limit and an extra-hours limit, one value for professionals and one for volunteers. Today the four limits are configuration of `elegibilidade-worker`: `MAX_WEEKLY_HOURS_PROFESSIONAL` (40), `MAX_WEEKLY_HOURS_VOLUNTEER` (24), `MAX_EXTRA_HOURS_PROFESSIONAL` (10) and `MAX_EXTRA_HOURS_VOLUNTEER` (8). SCRUM-169 added them under ADR 0014, and RN12 refuses a slot that takes a member's week over the weekly limit. Changing a limit therefore needs a redeploy. SCRUM-177 asks that the admin can change them in Escala instead.

ADR 0014 rejected "Let duty chiefs edit rules in the UI in Sprint 1", because it was out of the MVP and made it "too easy to weaken safety rules without audit". Its consequences already said that configuration changes need audit. The worker's engine uses only the facts it receives with each request (ADR 0007), and consumers never call the producer to complete an event (ADR 0008). The worker therefore cannot read a value that the admin edits somewhere else.

An extra hour was defined on 2026-12-06. It is time served outside the scheduled shifts, registered with SCRUM-84 and approved by a supervisor, or hours above the weekly limit from a supervisor's direct assignment (SCRUM-86). Scheduled shifts count toward the weekly limit and extra hours toward the extra limit, per week (Monday to Sunday, Lisbon time, as in RN12).

## Decision

We will store the four hour limits in `escala-api`, let only the admin change them, keep every change, and send the limits to the worker with each check.

- **Who:** only the `ADMIN` role changes the limits (ADR 0006). The API answers 403 to a member or a supervisor, and nothing changes. The admin is taken from the token.
- **Values:** each of the four limits is a whole number of hours from 1 to 168, because all four are per week and a week has 168 hours. An invalid value is refused with 400, naming the field and a code, and nothing is saved.
- **Scope:** the limits belong to the corps, one value per service type (professional, volunteer). They are not set per member.
- **Audit:** every change keeps the old value, the new value, who changed it and when. The admin sees this history.
- **Contract:** the limits travel in each `AvaliacaoPedida` as an additional field, and `schemaVersion` stays 1 (ADR 0008). The worker uses only the limits it receives (ADR 0007).
- **Defaults:** the worker's current values (40 and 24 weekly, 10 and 8 extra) become the defaults, in two places:
  - `escala-api` starts with them, because the migration that creates the limits writes these values.
  - The worker keeps its environment variables and uses them when an event arrives without limits, such as a message that was already in the queue during the deploy.
- **Evidence:** each evaluation records the limits it used (RF23).
- **What this ADR does not decide:** this ADR covers only storing and editing the limits. The rules that use the extra limits come with SCRUM-84 and SCRUM-86.

ADR 0014 still holds for every other operational rule.

## Alternatives considered

| Alternative | Why rejected |
|---|---|
| Keep the four limits as worker configuration (ADR 0014) | Every change of a limit needs a redeploy, which SCRUM-177 removes |
| Edit the limits in the UI without an audit | ADR 0014's reason still applies: a safety rule could be weakened without a trace of who did it, or when |
| Let the worker read the limits from a database, or call `escala-api` for them | The engine uses only the facts it receives (ADR 0007), and consumers never call the producer to complete an event (ADR 0008) |
| Set limits per member | The limits belong to the corps, by service type, not to a member |

## Consequences

- **Positive:**
  - The corps changes a limit without a redeploy.
  - Every change is traceable: what it was, what it became, who changed it and when.
  - Each evaluation says which limits it used, so a refusal under RN12 can be explained after a limit changes.
- **Negative:**
  - `escala-api` gets a new table and a Flyway migration (ADR 0019) for the limits and their history.
  - `AvaliacaoPedida` changes. Its schema forbids unknown fields (`additionalProperties: false`), so the schema, the producer and the consumer change in the same pull request, with contract tests. ADR 0008 says a schema change needs a `schemaVersion` and dual-read during rollout, but here `schemaVersion` stays 1. We follow the precedent of the three earlier contract changes to `AvaliacaoPedida` that stayed at `schemaVersion` 1: SCRUM-171 added the purpose `CANDIDATE`, SCRUM-159 added `serviceType` and SCRUM-161 added the optional `licences`, each with the schema, the producer and the consumer in the same pull request. The worker's fallback to its environment variables plays the part of the dual-read: an event without limits is still evaluated.
  - A limit set too high weakens RN12. The bounds and the audit limit that risk, but they do not prevent it.
  - The admin's Settings page (SCRUM-74) gets an "Hour limits" section, which must meet WCAG 2.1 AA (RNF10).
  - Sending the limits with each check must not make the check slower than 5 s at the 95th percentile (RNF01).
- **Trade-offs:** we let the admin change a safety limit without a release, in exchange for keeping every change and bounding the values. The audit answers the objection in ADR 0014: no change can be made without a trace of who made it and when.

## Assignment requirement served

RF21 and RF23 (function checks, and evidence of the limits each evaluation used); RN12 (weekly hours limit); RNF01 and RNF10.

## Related

- Jira: SCRUM-177, SCRUM-180 (and SCRUM-169, SCRUM-84, SCRUM-86)
- Requirements: RF21, RF23, RN12, RNF01, RNF10
- Supersedes: 0014 in part (the four hour limits only)
- Other ADRs or pages: 0003 (one database per component), 0006 (roles), 0007 (deterministic eligibility in the worker), 0008 (events carry the state the consumer needs), 0014 (operational rules as configuration), 0019 (Flyway)
- Date evidence: proposed on 2026-12-15 in the pull request for SCRUM-180; accepted by the Product Owner on 2026-12-31. What counts as an extra hour was decided on 2026-12-06 (SCRUM-177).
