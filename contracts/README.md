# Contracts

Source of truth for the REST API and the RabbitMQ events.

| File | Used by |
|---|---|
| [`openapi.yaml`](openapi.yaml) | `apps/web`, `apps/escala-api`, contract tests |
| [`events/`](events/) | `escala-api` and `elegibilidade-worker` |

Change a contract in the same pull request as the producer and the consumer. Envelope fields are defined in [`events/envelope.schema.json`](events/envelope.schema.json).

## Version of the eligibility rules (SCRUM-80, RF23)

`elegibilidade-worker` sends the version of its rules (`engineVersion`, `EligibilityRules.ENGINE_VERSION`) in every `AvaliacaoConcluida`, and `escala-api` stores it with the check. An answer without it goes to the dead-letter queue and nothing is confirmed.

A pull request that adds, removes or changes an eligibility rule:

1. Changes `ENGINE_VERSION` to the next version (`REGRAS_V6` to `REGRAS_V7`). Checks already made keep the version they had.
2. Adds the version and its rules to `EngineVersionTest`, without changing the older lines. The test fails when a rule is added or removed under the same version.
3. For a new rule, adds its code to the `rules` lists of [`openapi.yaml`](openapi.yaml).

`overridableRules` (SCRUM-86, [ADR 0023](../docs/adr/0023-let-the-supervisor-override-availability-and-weekly-hours-with-a-reason.md)) is the part of `violatedRules` that a supervisor may override. It is optional, and an answer without it allows none. A change of what can be overridden, or of the limit on the hours, also needs a new `ENGINE_VERSION`.

A rule that keeps its code and only behaves differently (another boundary, for example) is not seen by the test: the reviewer checks the version.
