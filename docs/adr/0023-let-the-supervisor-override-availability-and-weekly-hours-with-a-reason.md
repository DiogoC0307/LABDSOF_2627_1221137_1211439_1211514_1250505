# 0023 · Let the supervisor override availability and weekly hours in a direct assignment, with a reason

| Field | Value |
|---|---|
| Date | 2026-12-24 |
| Status | Accepted |
| Deciders | Diogo Pereira, Diogo Sousa, Pedro Costa, Diogo Costa |

## Context

When nobody free and qualified takes a cover, the supervisor is alerted and may make an exceptional assignment with a reason (D-02, decided by the PO on 2026-10-31). Today the alert exists (`COVER_ESCALATED`) but the assignment does not. In an emergency the only option may be a member who marked the whole week unavailable (RN06), or one near the weekly limit (RN12). The rules refuse both.

Only the worker's engine applies the rules (ADR 0007), and nothing is confirmed without a valid stored check (RNF04). The exception must respect both, and survive a new publication of the week: that checks every member on its shifts again, and one refusal blocks it.

## Decision

We will let a supervisor assign a member directly to a slot nobody covered, and override RN06 and RN12 only, with a reason.

- **When:** only after the alert that nobody took the cover, and while the request is still open. It is filled with the conditional update of ADR 0021, so a member who accepts first keeps the slot. A reason is always required. Supervisors cannot assign themselves; another supervisor must do it.
- **Which rules:** only availability (RN06) and weekly hours (RN12), and only when no other rule failed. RN01, RN02, RN03, RN05, RN07, RN08, RN13 and RN14 are never overridden (RN07, RN13 and RN14 join the engine with SCRUM-160 and SCRUM-179). A check that failed to run or is still pending can't be overridden either.
- **Cap on hours:** the member's week, this shift included, may reach the weekly limit plus the extra-hour limit of their service type. Both limits are the admin's (ADR 0022). With the defaults, a professional may reach exactly 50 h (40 + 10) but not 50 h 01 min, and a volunteer 32 h (24 + 8). The hours above the weekly limit count as extra hours. They share that one weekly limit with the extra hours registered by the member and already approved (SCRUM-84): with 4 h approved that week, a professional may only reach 46 h.
- **Who decides:** the worker. `AvaliacaoPedida` gets the member's approved extra hours of each week the check counts, as an optional fact, and `AvaliacaoConcluida` an optional list of the failed rules that can be overridden. Above the cap, RN12 is in `violatedRules` but not in that list. `escala-api` only checks that every failed rule is in the list. An answer without the list allows none.
- **A new check:** the check stored with the cover offer may be out of date, so a new one runs when the dialog opens. If the member's shifts or unavailability changed before "Assign", they are checked again and nothing is assigned until the answer arrives.
- **Record (RF23):** the assignment is saved as exceptional, with the overridden rules, the reason, who assigned it, when, and the engine version.
- **Publishing the week again:** every shift is still checked. A refusal does not block the week when the worker says all the failed rules can be overridden and a recorded override covers each of them. The override counts while the member, the slot and the times are the same.
  - **RN06** is covered for the overridden shift only.
  - **RN12** counts the whole week, so above the limit every shift of the member that week fails it. An RN12 override therefore covers RN12 on all of them, up to the cap, with no new reason.
- **Swaps:** the member who takes the shift must pass every rule. The override does not pass to them, and its record stays with the first member.
- **Who sees it:** only supervisors and the assigned member see the "Exceptional" label and the reason, because they can reveal an unavailability.

## Alternatives considered

| Alternative | Why rejected |
|---|---|
| No override | The slot stays empty although someone could come, which D-02 was decided to avoid |
| Let any rule be overridden | It could put an unqualified, unrested or already assigned member on a crew |
| Let `escala-api` compute the cap or keep the list of rules | It repeats rules that ADR 0007 keeps in the worker, and the two copies could drift |
| Reuse the check stored with the cover offer | It may be out of date, so the supervisor could override the wrong rules (RNF04) |
| Block publishing the week again after an override | One emergency would stop every later correction of that week |
| Publish an overridden shift without checking it | A failed rule that can't be overridden, such as an expired certification, would go unseen |

## Consequences

- **Positive:**
  - The supervisor can fill a slot in an emergency, and the record explains why.
  - The rules and the cap stay in one place.
- **Negative:**
  - A new way to confirm an assignment, the only one that accepts a refused check, needs its own tests: each rule that cannot be overridden, the cap to the minute, an outdated check, and publishing again.
  - `AvaliacaoConcluida` forbids unknown fields (`additionalProperties: false`), so both schemas, the worker and `escala-api` change in the same pull request, with contract tests. The new fields are optional, so `schemaVersion` stays 1, by the precedent ADR 0022 explains for the rule of ADR 0008. The engine gets a new version.
  - After an RN12 override, another shift added to the same member that week passes without a new reason, up to the cap.
  - Extra hours approved after an override lower the cap. If the week is then above it, publishing it again is blocked until a shift changes.
  - Publishing filled the slots of a role in the order the members are sent, so a member could move to another slot of the same shift and lose the override. Since SCRUM-86 a member who stays on the shift keeps their slot.
  - A swap changes the member on the assignment, so the record must name its own member.
  - Every role reads the schedule, so the API must hide the label and the reason from everyone else, and never log the reason.
  - Two notes on Assignment in `domain_model.puml` ("never inside a declared unavailability", "confirm only when ELIGIBLE and newer than the last change") stopped being true; they changed with the SCRUM-86 code.
- **Trade-offs:** we accept a member working while unavailable, or above the weekly limit, in exchange for a crew in an emergency. The cap, the reason and the record limit that risk.

## Assignment requirement served

RF23 and RF24 (evidence of each evaluation, and no confirmation without a valid one); RNF04; RN06 and RN12.

## Related

- Jira: SCRUM-181, SCRUM-86 (and SCRUM-72, SCRUM-84, SCRUM-177)
- Requirements: RF23, RF24, RNF04, RN06, RN12
- Supersedes: —
- Other ADRs or pages: 0007 (deterministic eligibility in the worker), 0008 (events carry the state the consumer needs), 0021 (accepting a cover), 0022 (hour limits); **Investor Decision Log** entry D-02
- Date evidence: proposed on 2026-12-24 for SCRUM-181; accepted by the four deciders on 2026-12-30. The exceptional assignment with a reason was decided by the PO on 2026-10-31 (D-02, SCRUM-51).
