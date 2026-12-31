# Functional test: a cover is checked again when an hour limit changes (SCRUM-238)

- **Date:** 2026-12-31.
- **Version:** before, `main` at `569da354`; after, the branch `fix/SCRUM-238-cover-new-limits`, which starts from it.
- **Who:** Claude Code, for Diogo Pereira, calling the API with a script. Nobody repeated it by hand.
- **Where:** Docker Compose on a laptop, with an empty database: API, worker, RabbitMQ and databases. The worker's checks were the real ones (`REGRAS_V7`).
- **Data:** synthetic only: a supervisor, an admin and invented professional drivers (Rui Almeida, Marta Silva).

Marta is on two shifts of 12 h that week. Rui is on a third one and says "I can't come", and Marta is asked to cover him: she would have 36 h, and the limit is 40 h. Each step has a week of its own.

## Steps and results

| # | TC | Step | Before (`main`) | After |
|---|---|---|---|---|
| 1 | TC-SCRUM-238-01 | The admin lowers the limit to 30 h. Marta accepts | `200`: she has the three shifts, 36 h | `409` "Check pending"; `409` "Over the weekly hours limit with this shift." The shift is still open |
| 2 | TC-SCRUM-238-02, with the weekly hours | Approval on: Marta accepts (`202`). The admin lowers the limit to 30 h. The supervisor approves | `200`: she has the three shifts, 36 h | `409` "Check pending"; `409` "Over the weekly hours limit with this shift." The shift is still open |
| 3 | Control | The limit is already 30 h when Rui says that he can't come | Marta is not asked (RN12) | Marta is not asked (RN12) |
| 4 | TC-SCRUM-238-03 | The admin lowers the limit to 36 h, which still fits. Marta accepts | Not run | `409` "Check pending"; `200`. She was asked once |
| 5 | TC-SCRUM-238-04 | The admin saves the same limits again. Marta accepts | Not run | `200` at once. She was asked once |
| 6 | TC-SCRUM-238-05 | Two covers are left open by `main`, one asked and one waiting for the supervisor. The API is replaced by this version, with the same database. Nothing else changes | Not applicable | Accepted and approved after one new check each: `409` "Check pending"; `200`. Marta was asked once for each |

## Not covered here

- The app in a browser: this change does not touch it. What it shows while a cover is checked again was tested with SCRUM-204 ([the member](../2026-12-29-scrum-204-covers/03-member-before-after-360.png), [the supervisor](../2026-12-29-scrum-204-covers/04-supervisor-before-after-360.png)).
- The minimum rest, a limit put back and the direct assignment: only in the automated test `CoverCheckedAgainIT`.
- dev, qa and prod.
