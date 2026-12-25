# 0016 · Use Claude Haiku through the Claude Code CLI for free-text extraction

| Field | Value |
|---|---|
| Date | 2026-10-27 |
| Status | Accepted |
| Deciders | Diogo Pereira, Diogo Sousa, Pedro Costa, Diogo Costa |

## Context

ADR 0011 puts the extraction of free-text unavailability behind a feature flag with a form fallback, and leaves open which model is used and how it is reached. The member writes something like "não posso aos domingos de manhã até dezembro", the worker returns proposed periods, and the member confirms or edits them (RF31–RF33; **06 · Responsible AI Opportunity Assessment**).

- The AI never decides who fills a slot (ADR 0007).
- 06 sets the bar: periods exactly right ≥ 85 %, dates right ≥ 95 %, right number of periods ≥ 95 %, adverse cases handled 100 %, p95 latency < 4 s.

Escala is an academic project. It is used only for tests and for demonstrations with synthetic data, one person at a time, and it is not offered to the public. The team has no GPU server, and the deployed VM (managed by Diogo Costa) cannot run a language model. The team already has Claude subscriptions.

## Decision

We will call Claude Haiku from `elegibilidade-worker` by running the Claude Code CLI in non-interactive mode, authenticated with a team member's Claude subscription.

- **How the worker calls it:** the worker starts `claude -p --model haiku --output-format json --json-schema <schema>`. The free text and the reference date go in the prompt. The JSON schema forces the answer into the period list defined on 06: `startDate` and `endDate`, and optionally `weekdays`, `startTime` and `endTime`. An empty list means nothing usable was found.
- **Where it runs:** inside the worker's container. The image includes Claude Code 2.1.323 (the npm dist-tag `stable` on 2026-11-22), fixed in the `Dockerfile`; the build fails if the CLI does not start. The CLI is a native binary, so the final image has **no Node**: Node 24.22.3 is used only in a build stage, to install the CLI with npm, and one file is copied from there. The image is about 362 MB larger (layers 442 MB to 804 MB; compressed 194 MB to 363 MB), all of it the CLI. The same image goes to every environment, so prod carries it too, but with AI off the CLI never starts. The worker's memory limit (today 640Mi in dev and qa, 768Mi in prod) must be checked again with the CLI running (SCRUM-38 measures it).
- **What it can access:** each call runs in an empty working directory, with no tools allowed, no MCP servers and our own system prompt, so free text cannot make the model read files or run commands.
- **Credentials:** a long-lived OAuth token of Diogo Pereira's or Diogo Sousa's Claude subscription, created with `claude setup-token` (valid for one year). It is sealed as the Secret `claude-code-auth` in the worker's folder (`infra/k8s/<env>/elegibilidade-worker/`) and read with `secretKeyRef` into the environment variable `CLAUDE_CODE_OAUTH_TOKEN`; never in the image or in the repository in clear (RNF07). `ANTHROPIC_API_KEY` is never set in the worker, because it takes precedence over the token. Work item: SCRUM-90.
- **Where AI is on:** dev and qa. AI stays off in prod (the feature flag of ADR 0011).
- **Timeout:** 7 s (10 s until 2026-12-01). The PWA gives up 10 s after Send (SCRUM-89), and the rest of the path (POST, the two outboxes, RabbitMQ, polling) takes about 0.6 to 2.5 s, so a CLI limit of 10 s left no time for the answer to reach the screen; on dev every call hit it (SCRUM-89). When the CLI does not answer in time, or returns no valid structured output, the worker returns "no proposal" and the member uses the form (RF35, ADR 0011).
- **Rate limit:** at most 10 requests per member per hour, configurable (09, T-11).
- **Replaceable client:** the call sits behind the extractor interface, `UnavailabilityExtractor` (the same one the rule-based baseline of SCRUM-99 implements, so both are scored by the same evaluator). `ClaudeCliExtractor` is the one in use. `AnthropicApiExtractor` (Anthropic Messages API with an API key) is written later, when it is needed, so moving to the API is a configuration change.

## Alternatives considered

| Alternative | Why rejected |
|---|---|
| Anthropic Messages API with an API key | The right option for a product used by the public: faster, no limit on parallel use, and a clear data policy for commercial use. For a demonstration with one user at a time it adds a cost and a billing account the team does not need. It is the next implementation, `AnthropicApiExtractor`. |
| Local open model (e.g. Ollama on the VM) | The VM cannot run a model large enough to read Portuguese dates well, and the team has no GPU; a smaller model is unlikely to reach dates right ≥ 95 %. It would also add a heavy container to run and monitor. |
| Mount the CLI's stored login from the VM into the worker (Secret volume or `hostPath`) | The stored login is a short-lived token that the CLI rewrites when it refreshes it. A Secret volume is read-only, so the refresh fails; a `hostPath` mount would work around that, but it ties the pod to the VM's disk and bypasses the Sealed Secrets handling of every other secret. |
| Another hosted provider (e.g. OpenAI, Google) | The team already works with Claude and has subscriptions; one provider keeps the AI evaluation and the AI usage declaration simple. |
| No language model: rules and date parsing only | Kept as the non-AI baseline of the AI evaluation, not as the product: members' text mixes dates, relative days ("sexta", "fim de semana") and reasons, which rules handle poorly (06). [TODO: Java baseline, pending (SCRUM-54)] |

## Consequences

- **Positive:**
  - No cost and no billing account for the project.
  - No model to host, so the worker and the VM stay small.
  - `--json-schema` returns periods that already match the schema on 06 (RF32).
- **Negative:**
  - **Only for demonstration.** Anthropic's terms for Claude Code ask products used by other people to authenticate with an API key, not with a subscription. Before any real use by a corps, the worker must switch to `AnthropicApiClient`. This is also recorded on **AI Usage and Third-Party Attribution** and as an open risk on **09 · Security and Privacy Assessment**.
  - **Latency.** The CLI's fast mode (`--bare`) does not accept a subscription login, so each call starts the full CLI. The p95 < 4 s target of 06 is at risk. SCRUM-38 measures it with the evaluation dataset; if it fails, we propose p95 < 10 s, with the reason written on 06 before the target changes, because the member can always use the form.
  - **One user at a time.** Subscription limits are meant for individual use, so parallel calls may be refused.
  - **Data leaves Escala.** The free text goes to Anthropic and may contain sensitive reasons such as health. The UI says so next to the text box and offers the form; only the text and the reference date are sent; Escala deletes the free text after confirmation (RNF09); demonstrations use synthetic text only; the account owner turns off the use of chats to improve the models [TODO: confirm].
  - **The token is a secret.** Anyone with access to the worker container or to the Secret `claude-code-auth` can use that member's Claude account until the token expires or is revoked.
  - **The token expires after one year.** It must be created again with `claude setup-token` and resealed before then.
  - **A bigger worker image.** The CLI adds about 362 MB to the image (no Node in the final image) and to the memory the worker needs while a call runs.
- **Trade-offs:** we accept a slower, single-user setup valid only for demonstration, in exchange for the AI capability working end to end at no cost, with the move to an API key ready as a configuration change.

## Assignment requirement served

§5.6.2 and §5.6.3 (the AI capability, its human review and the switch that turns AI off); §12, since the `evaluation` profile runs with AI off (ADR 0011).

## Result of the measurement (SCRUM-38)

Accepted on 2026-11-22 by the PO, with the results of SCRUM-38 in [`docs/ai/haiku-results-2026-11-22.md`](../ai/haiku-results-2026-11-22.md): Claude Haiku (the CLI reported `claude-haiku-5-5`) through the Claude Code CLI 2.1.323, prompt v0, 3 runs on the 60-case evaluation dataset, run 1 as the headline.

- **Two targets of 06 are not met.** On the headline run, for the normal cases, periods exactly right are **82.9% against a target of 85%**, and dates right are **82.9% against a target of 95%**. On dates right the model only ties the rule-based baseline (82.9%, SCRUM-99). Runs 2 and 3 reached 91.4% on both, which is still below the 95% for dates right.
- **The other targets are met** on the headline run: right number of periods 96.7% (≥ 95%), adverse cases handled 100%, p95 latency 3.12 s (< 4 s). No call gave invalid structured output, timed out or failed; none took longer than 10 s; the CLI estimated about 0.0002 USD per call.
- **The targets do not change.** They stay as fixed on 2026-10-25 on 06, and these results are reported against them as they are.
- **Why Accepted:** this ADR decides how the model is reached: the CLI, Haiku, the 10 s timeout, behind the flag of ADR 0011, with AI on in dev and QA only. The risk it named, latency, did not happen. The accuracy gap comes from the prompt, and every proposal is confirmed or corrected by the member in editable fields before it counts.
- **Follow-up: SCRUM-157.** (Measured on 2026-12-24, see the next section.) Most failures are one convention: a night on one day ("quinta à noite") comes back with `endDate` on the next day, where the convention keeps it on that day with the window 20:00 to 08:00. Prompt v1 states that convention. It is measured as v1 on new cases, with v0 and v1 side by side, so the prompt is not tuned to the 60 cases it is judged on.

## Result of the measurement of prompt v1 (SCRUM-157)

**History:** prompt v2 replaced v1 in the product on the same day, 2026-12-24 (see the next section).

Measured on 2026-12-24 by the PO, with the results in [`docs/ai/haiku-results-2026-12-24.md`](../ai/haiku-results-2026-12-24.md): the same model (`claude-haiku-5-5`) and CLI (2.1.323), prompts v0 and v1, 3 runs each on the 60 cases of SCRUM-38 and on 20 new cases, run 1 as the headline. **Prompt v1 was written after the results of v0 on the 60 cases were known**, so the 20 new cases are the ones that count for it.

| Headline run | Target (06) | v0, 20 new cases | v1, 20 new cases | v0, 60 cases | v1, 60 cases |
|---|---|---|---|---|---|
| Periods exactly right (normal) | ≥ 85% | 56.3% | 81.3% | 94.3% | 100% |
| Dates right (normal) | ≥ 95% | 68.8% | 93.8% | 94.3% | 100% |
| Right number of periods (all) | ≥ 95% | 90.0% | 95.0% | 100% | 100% |
| Adverse handled | 100% | 100% | 100% | 100% | 100% |
| p95 latency | < 4 s | 3.82 s | 3.40 s | 3.56 s | 3.30 s |

- **On new cases, two targets of 06 are still not met by v1**: periods exactly right and dates right, on normal cases. Both are closer than with v0.
- **The night convention holds.** "quinta à noite" comes back with both dates on that Thursday, 20:00 to 08:00, in the three runs of v1 and in none of v0. No single night fails with v1 in any run, on either dataset.
- **Six of the 20 cases use conventions written together with v1**, so they are reported apart: periods exactly right in 3 of 6 with v0 and 5 of 6 with v1. In the other 14: 8 with v0 and 11 with v1.
- **What v1 does not fix:** an evening with an open end ("depois das 18h") comes back ending at 00:00 instead of 23:59, and "qualquer dia menos domingo" gives no period.
- **No extra cost, and no latency difference that can be put down to the prompt.** The p95 went over 4 s in two runs of v0 and one of v1, all on the 20 cases; no call took longer than 10 s.
- **The targets do not change.**
- **The product uses prompt v1: decided by the PO on 2026-12-24**, with these results. In every run on both datasets v1 has fewer failures than v0, a night on one day no longer marks the following night as unavailable, and cost and latency are the same. The two targets above stay not met, and `D-06` ("a partir das 18h") is worse with v1 in these runs. Every proposal is still confirmed or corrected by the member before it counts.

## Result of the measurement of prompt v2 (SCRUM-201)

Measured on 2026-12-24 by the PO, with the results in [`docs/ai/haiku-results-2026-12-24-prompt-v2.md`](../ai/haiku-results-2026-12-24-prompt-v2.md): the same model (`claude-haiku-5-5`) and CLI (2.1.323), prompts v1 and v2, 3 runs each on 52 new cases, and v2 also on the 20 cases of SCRUM-157 and the 60 of SCRUM-38, run 1 as the headline. v2 is v1 plus the conventions for three points: an hour with no end, a weekday in the next month or in a named month, and "any day except". **It was written after the results of v1 on the 60 and on the 20 cases were known**, so the 52 new cases, added after v2 was committed, are the ones that count for it.

| Headline run | Target (06) | v1, 52 new cases | v2, 52 new cases | v2, 20 cases | v2, 60 cases |
|---|---|---|---|---|---|
| Periods exactly right (normal) | ≥ 85% | 87.5% | 97.5% | 100% | 97.1% |
| Dates right (normal) | ≥ 95% | 90.0% | 97.5% | 100% | 97.1% |
| Right number of periods (all) | ≥ 95% | 98.1% | 98.1% | 100% | 98.3% |
| Adverse handled | 100% | 100% | 100% | 100% | 100% |
| p95 latency | < 4 s | 3.69 s | 3.01 s | 3.29 s | 2.98 s |

- **On the 52 new cases, v2 meets the five targets of 06 in the three runs.** v1 misses dates right in the headline run and the p95 latency in run 2 (4.52 s).
- **An hour with no end is fixed.** "a partir das 17h" ends at 23:59 of the same day in the three runs of v2. A night still keeps its window of 20:00 to 08:00.
- **Nine of the 52 cases use the rules that v2 states**, so they are reported apart: periods exactly right in 6 of 9 with v1 and 9 of 9 with v2. In the other 43: 41 with v1 and 42 with v2.
- **What v2 does not fix:** two weekdays in one message. "Segunda à noite e quarta à noite não posso" (`W-08`) comes back as every Monday and Wednesday night until 31 December in two of the three runs, with both prompts.
- **Two of the 60 cases are worse with v2:** `N-28` comes back as two periods of one day instead of one of two days, in the three runs, and `N-11` ends two days earlier in run 3. The days marked are the same. With `N-11` wrong, run 3 on the 60 cases misses dates right (94.3%).
- **Same cost, and no latency difference that can be put down to the prompt.** No call took longer than 10 s.
- **The targets do not change.** The cases are synthetic and few: one normal case is worth 2.5 points in the 52.
- **The product uses prompt v2: decided by the PO on 2026-12-24**, after these results. Every run of v2 on the 52 cases has fewer failures than every run of v1. Every proposal is still confirmed or corrected by the member before it counts, which is what covers `W-08`.

## Related

- Jira: SCRUM-38 (measure the CLI on the evaluation dataset), SCRUM-157 (prompt v1), SCRUM-201 (prompt v2), SCRUM-90 (the token as a Sealed Secret), SCRUM-75, SCRUM-40
- Requirements: RF31–RF33, RF35, RNF07, RNF09
- Supersedes: —
- Other ADRs or pages: 0007, 0011, 0015; **06 · Responsible AI Opportunity Assessment**; **09 · Security and Privacy Assessment**; **AI Usage and Third-Party Attribution**
- Date evidence: decided by the PO on 2026-10-27 after a draft of 2026-10-26; stays Proposed until SCRUM-38 measures it. Credentials changed on 2026-11-07 (Diogo Costa): a `setup-token` in a Sealed Secret instead of the CLI login mounted from the VM. Updated on 2026-11-22 (SCRUM-90): the CLI version and the image size are filled in, and Node is left in the build stage only (SCRUM-90 decision of 2026-11-22: the CLI is a native binary), and the client is named `ClaudeCliExtractor` behind `UnavailabilityExtractor` instead of `LlmClient` (the page 06 already said "one extractor interface with two implementations"). Still Proposed. Updated on 2026-12-01 (SCRUM-89): the timeout goes from 10 s to 7 s, after the AI test on dev, so the answer can reach the PWA within its 10 s. Note of 2026-12-06 (SCRUM-101): the CLI token (a `setup-token` sealed as `claude-code-auth` and read as `CLAUDE_CODE_OAUTH_TOKEN`, SCRUM-90) is decided in this ADR, under *Credentials*; it has no ADR of its own.
- Source: Claude Code documentation, "Run Claude Code programmatically" (`-p`, `--bare`, `--output-format json`, `--json-schema`), https://code.claude.com/docs/en/headless
