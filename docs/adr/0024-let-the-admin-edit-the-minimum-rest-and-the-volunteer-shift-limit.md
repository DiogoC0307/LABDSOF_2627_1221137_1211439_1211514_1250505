# 0024 · Let the admin edit the minimum rest and the volunteer shift limit

| Field | Value |
|---|---|
| Date | 2026-12-30 |
| Status | Accepted |
| Deciders | Diogo Pereira, Diogo Sousa, Pedro Costa, Diogo Costa |

## Context

Two rules use values of the corps' regulation: the minimum rest after a shift (RN07, SCRUM-160) and the limit on a volunteer's shift (RN14, SCRUM-179). Under ADR 0014 these five values are configuration of `elegibilidade-worker`: `MIN_REST_AFTER_SHORT_SHIFT` (11), `MIN_REST_AFTER_DAY_SHIFT` (24), `MIN_REST_AFTER_NIGHT_SHIFT` (48), `MIN_REST_AFTER_FULL_DAY_SHIFT` (72) and `VOLUNTEER_SHIFT_LIMIT` (12). A corps with other values needs a redeploy.

ADR 0022 moved the four hour limits from configuration to the app, with an audit, and said that ADR 0014 "still holds for every other operational rule". SCRUM-203 asks for the same for these five values. The reasons of ADR 0022 are the same here: the engine uses only the facts it receives (ADR 0007), and consumers never call the producer (ADR 0008).

## Decision

We will store the minimum rests and the volunteer shift limit in `escala-api`, beside the hour limits, let only the admin change them, keep every change, and send them to the worker with each check.

- **Who:** only the `ADMIN` role, as in ADR 0022. The admin is taken from the token.
- **Values:** whole hours. Each rest is from 1 to 72, because a check carries the member's shifts within 3 days of the slot, and a longer rest could not be checked. The volunteer shift limit is from 1 to 24. An invalid value is refused with 400, naming the field and a code, and nothing is saved. No order is imposed between the rests.
- **Same resource:** `GET` and `PUT /api/v1/hour-limits` get two groups, `minimumRest` and `volunteerShift`. A group that is not sent stays as it is, so a page that was already open keeps working. A group that is sent must be complete. The history is one for all the values.
- **Contract:** `AvaliacaoPedida` gets two optional fields, `minimumRest` and `volunteerShiftLimit`, and `schemaVersion` stays 1, by the precedent that ADR 0022 explains.
- **Defaults:** the worker's current values, written by the migration in `escala-api`. The worker keeps its environment variables and uses them only for an event without the new fields. A configured rest is now also a whole number of hours from 1 to 72 (0 was allowed), so that the evaluation can keep it exactly.
- **Volunteers and professionals apart:** until now one value, 11 h, was the rest of a volunteer after any shift and of a professional after a shift under 12 h. They are now two values, with the same default, so the worker also gets `MIN_REST_AFTER_VOLUNTEER_SHIFT` (11). There are five rests: one for volunteers and four for professionals.
- **Evidence:** each evaluation also records these six values (RF23).
- **When it applies:** from the next check. A swap still being checked is checked again. A published week does not change; publishing it again checks it with the new values and shows the conflicts.
- **What does not change:** the rules themselves, so the engine stays `REGRAS_V6`. A volunteer has one rest after any shift, and the other four are for professionals only. A rest for volunteers that depends on how long the shift was is a separate story (SCRUM-227).

This replaces ADR 0014 for these values, and narrows the sentence of ADR 0022 quoted above: ADR 0014 now holds for the operational rules other than the hour limits, the minimum rest and the volunteer shift limit.

## Alternatives considered

| Alternative | Why rejected |
|---|---|
| Keep the five values as worker configuration (ADR 0014) | Every change needs a redeploy, which SCRUM-203 removes |
| A new resource and new tables for the minimum rest | The Settings page has one "Save changes". Two requests could save one part and refuse the other, and the audit would be in two places |
| Make the two new groups required in the request | A Settings page opened before the deploy could no longer save |
| Require each rest to be at least as long as the one before it | SCRUM-203 does not ask for it, and it would refuse values that a corps may have |

## Consequences

- **Positive:**
  - The corps changes these values without a redeploy, and every change says who made it and when.
  - A refusal under RN07 or RN14 can be explained after a value changes.
- **Negative:**
  - A rest or a limit that is too weak lets tired members on a shift. The bounds and the audit limit that risk, but they do not prevent it.
  - Stricter values can block an old week when it is published again. The conflicts are shown.
  - A cover that was already offered was not checked again when a value changed. Since SCRUM-238 (2026-12-31), it is, when it is accepted or approved.
  - After a rollback, the previous version cannot read the new names in the history, and the worker uses its environment variables again ([Rollback](../operations/deployment-and-operations.md#rolling-back-to-a-version-without-the-minimum-rest-in-settings)).
- **Trade-offs:** as in ADR 0022, we let the admin change a safety value without a release, in exchange for keeping every change and bounding the values.

## Assignment requirement served

RF21 and RF23 (function checks, and evidence of the values each evaluation used); RN07 and RN14; RNF10.

## Related

- Jira: SCRUM-203 (and SCRUM-160, SCRUM-177, SCRUM-179, SCRUM-227)
- Requirements: RF21, RF23, RN07, RN14, RNF10
- Supersedes: 0014 in part (the minimum rest and the volunteer shift limit only)
- Other ADRs or pages: 0006 (roles), 0007 (deterministic eligibility in the worker), 0008 (events carry the state the consumer needs), 0014 (operational rules as configuration), 0019 (Flyway), 0022 (hour limits; one sentence narrowed)
- Date evidence: proposed on 2026-12-30 in the pull request for SCRUM-203; accepted by the Product Owner on 2026-12-31.
