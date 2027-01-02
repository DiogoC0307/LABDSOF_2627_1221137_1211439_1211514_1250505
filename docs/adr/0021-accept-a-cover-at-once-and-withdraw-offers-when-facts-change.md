# 0021 · Accept a cover at once, and withdraw offers when the member's facts change

| Field | Value |
|---|---|
| Date | 2026-11-28 |
| Status | Accepted |
| Deciders | Diogo Pereira, Diogo Sousa, Pedro Costa, Diogo Costa |

## Context

When a member can't come, their slot opens and every other member with the slot's function is checked by the eligibility rules in elegibilidade-worker (SCRUM-72, ADR 0007). Only those the rules accept are asked to cover (`COVER_REQUESTED`). SCRUM-73 lets them accept in one tap. The first to accept must take the slot, even when two accept in the same second (AC2). The time from "I can't come" to the acceptance is a success criterion: a median under 15 minutes (AC3).

Between being asked and accepting, the member's facts can change. They may declare an unavailability at that time, or be put on another shift at the same time. The check that asked them no longer holds. UC03 step 3b says the member is then refused with the reason. The rules live only in the worker (ADR 0007), and escala-api must not repeat them.

## Decision

We will answer the accept at once (200), from the state escala-api already holds, and keep that state true by withdrawing offers when the member's facts change.

- **Accept:** `POST /api/v1/cover-requests/{id}/accept` answers 200 and the member holds the slot. The request becomes `FILLED`, the member gets a `CONFIRMED` assignment of the request, and the member who couldn't come, the others asked and the supervisors get `COVER_FILLED`. No rule runs: the member was checked when they were asked.
- **First answer wins:** the request is filled by one conditional `UPDATE … SET status = 'FILLED' … WHERE id = ? AND status = 'OPEN'`. In PostgreSQL the second update waits for the first one's row lock, then finds the request no longer `OPEN` and changes nothing. That member gets 409 `already_filled`, and their `COVER_FILLED` tells them the slot is covered. `cover_request` also gets a `version` column (`@Version`), so a change made from an older copy (the deadline check, a late answer) fails instead of undoing an acceptance.
- **Withdrawing offers:** an offer stops being valid when its member's facts change:
  - **An unavailability:** declaring one, by the form or from a free-text message, publishes `UnavailabilityDeclared` in the same transaction. The member's offers for open requests whose shift overlaps it become `NOT_OFFERED` with the reason `UNAVAILABLE`.
  - **Another shift:** a `CONFIRMED` assignment at the same time, from a published week or another accepted cover, does the same with `ON_DUTY`.

  Accepting a withdrawn offer answers 409 `no_longer_eligible` with the reason, and the PWA says it. An offer still waiting for its check is withdrawn too, so a late "eligible" answer does not ask the member. A request left with nobody asked nor being checked alerts the supervisor (`NO_CANDIDATES`, SCRUM-72 AC3).
- **Time to cover:** the Micrometer timer `escala.cover.time_to_fill` records the time from the slot opening to the acceptance. It has buckets at 5, 15, 30, 60 and 120 minutes. The share of covers accepted within 15 minutes is the `le="900.0"` bucket over the count; the median is under 15 minutes when that share is at least a half. `cover_request.filled_at − opened_at` keeps the same value per request.

## Alternatives considered

| Alternative | Why rejected |
|---|---|
| 202 and a new evaluation on accept (the first plan in `openapi.yaml`) | The member would tap and wait for the worker, then get the answer as a notification. That adds seconds to the time to cover that AC3 measures, and a second state to explain ("checking your acceptance"). Two members could pass the new check together, so the race of AC2 would still need the same conditional update. The facts that can change between asking and accepting are known in escala-api (unavailability, shifts), so it can withdraw the offer itself without running a rule. |
| Answer 200 without withdrawing offers | A member who became unavailable, or took another shift at the same time, could still take the slot. That breaks RN05 and RN06, which the worker checked when they were asked, and UC03 step 3b. |
| Repeat RN05 and RN06 in escala-api at accept time | It duplicates rules that ADR 0007 keeps in the worker, and the two copies could drift. Withdrawing on the event that changes the facts needs no rule: the check simply no longer holds (RF24). |
| A partial unique index on `assignment (slot_id) WHERE status = 'CONFIRMED'` as well | A republished week cancels the previous assignments and confirms the new ones in one flush, in no set order, so the index could refuse a valid publication. Whether dev already holds two `CONFIRMED` assignments on one slot was not checked, and a migration that fails there stops the deploy. The conditional update already decides who wins. |

## Consequences

- **Positive:**
  - The member knows at once whether the slot is theirs, and the time to cover has no wait for the worker.
  - Exactly one member takes the slot, decided by the database, with no lock held across a request.
  - No eligibility rule runs in escala-api; RN02 and RN03 apply to covers when the worker gets them (SCRUM-168, SCRUM-161).
- **Negative:**
  - Every new way a member's facts can change must also withdraw offers. Today these are a declared unavailability and a confirmed assignment. A change to a member's functions, licences or certifications does not withdraw offers yet [TODO: whether it should, Diogo Pereira].
  - An assignment can now come from a cover request, so `assignment.publication_id` is nullable. A check keeps exactly one of `publication_id` and `cover_request_id`.
- **Trade-offs:** we accept keeping the offers up to date on each change of facts, in exchange for an immediate answer and no duplicated rules.

## Assignment requirement served

RF17, RF20 and RF24 (eligibility evaluated by the worker only); UC03 step 3b; the success criterion "median time to cover under 15 minutes".

## Related

- Jira: SCRUM-73 (and SCRUM-72, SCRUM-71)
- Requirements: RF17, RF20, RF24; UC03
- Supersedes: —
- Other ADRs or pages: 0007 (deterministic eligibility in the worker), 0009 (outbox), 0019 (Flyway); [Technical design](../architecture/technical-design.md)
- Added on 2026-12-29 (SCRUM-204), the decision does not change: a shift near the cover, not at the same time, does not withdraw the offer: the worker checks the member again with it. Until the answer is back, accepting or approving that cover answers 409 with "Check pending".
- Added on 2026-12-31 (SCRUM-238), the decision does not change: the check no longer holds either when anything else the worker was asked with changed, such as the hour limits, the minimum rest or the member's certifications. This is compared when the cover is accepted or approved, and the member is checked again in the same way. The offer is not withdrawn meanwhile.
- Date evidence: decided by Diogo Pereira on 2026-11-28 when the plan for SCRUM-72 and SCRUM-73 was approved; proposed in the pull request for SCRUM-73. Accepted when that pull request (#109) was approved and merged on 2026-11-29; the status was updated on 2026-12-06 (SCRUM-101).
