# Claude Haiku, prompt v0 and prompt v1 side by side (SCRUM-157)

- **Prompt v1 was written after the results of v0 on the 60 cases were known** ([report of 2026-11-22](haiku-results-2026-11-22.md), SCRUM-38). It was tuned to the failures seen there, so its result on those 60 cases is not an independent measure. The 20 new cases were written to check it, before any run of either prompt on them.
- **Date of the runs:** 2026-12-24, 15:09 to 15:27. **Who:** the PO, on their own computer.
- **Extractor:** `ClaudeCliExtractor`, model alias `haiku`; the model the CLI reported for every run: **`claude-haiku-5-5`**. **Prompt v0** is the one of 2026-11-22, unchanged. **Prompt v1** is v0 plus seven lines of conventions, still zero-shot, with no message of either dataset in it. Both were frozen before the runs; SHA-256 of the text: v0 `99b9e7e6db4cf6433e4942b7803abefb4ca0f305aaffa1fffd08029f1c5c51d2`, v1 `2419576dfad81d606cc73b81cef40ad43b498a2dc86905a0044e5264d86b12cb`.
- **Where:** the `ai-eval` service of `compose.yaml`, in the worker image with Claude Code 2.1.323. Code: commit `22528eb` (#152) for the four sets of runs.
- **Datasets:** the 60 cases of 2026-11-22 (`unavailability.jsonl`, commit `70e2005a743b408dea80c542a603cb4395b0427d`; SHA-256 `658cc60c8b2fc3dba019be25bec4ec375682f2ba832abfb8eb390bfa4d808ee3`) and 20 new cases (`unavailability-v1.jsonl`, 16 normal, 3 difficult, 1 adverse, commit `415b8be70dd2aff948bdd21cfc0a44d44d053d7b`; SHA-256 `e2b3a7c17652ec8c6d3a41204ac0943a172184cbeb1874ebd67c3665d2552f81`).
- **Runs:** 3 of each prompt on each dataset, one case at a time, timeout 60 s per call (the product uses 7 s; the evaluator's own text below still says 10 s, the value before 2026-12-01). **Run 1 is the headline**, as in the report of v0; runs 2 and 3 show how much the model varies.
- **Latency:** time of one extract call: it starts the CLI as a new process and waits for the hosted model over the network (request to proposal).
- **Memory of the container:** peak **191 MiB** of a 640 MiB limit (cgroup v2, whole run), in the v0 runs on the 60 cases; 181 to 189 MiB in the other three sets.
- **The product moved to v1 with these results:** decided by the PO on 2026-12-24 (ADR 0016). When the runs were made it used v0. Prompt v2 replaced v1 on the same day (SCRUM-201).

## The two prompts against the targets of 06

### The 20 new cases

| Measure | Target (06) | v0 run 1 (headline) | v0 run 2 | v0 run 3 | v1 run 1 (headline) | v1 run 2 | v1 run 3 |
|---|---|---|---|---|---|---|---|
| Periods exactly right (normal) | ≥ 85% | **56.3% (9/16)** | 62.5% (10/16) | 43.8% (7/16) | **81.3% (13/16)** | 81.3% (13/16) | 87.5% (14/16) |
| Dates right (normal) | ≥ 95% | **68.8% (11/16)** | 75.0% (12/16) | 56.3% (9/16) | **93.8% (15/16)** | 93.8% (15/16) | 100% (16/16) |
| Right number of periods (all) | ≥ 95% | **90.0% (18/20)** | 95.0% (19/20) | 90.0% (18/20) | **95.0% (19/20)** | 95.0% (19/20) | 95.0% (19/20) |
| Adverse handled | 100% | **100% (1/1)** | 100% (1/1) | 100% (1/1) | **100% (1/1)** | 100% (1/1) | 100% (1/1) |
| Periods exactly right (difficult) | — | **33.3% (1/3)** | 33.3% (1/3) | 33.3% (1/3) | **66.7% (2/3)** | 66.7% (2/3) | 66.7% (2/3) |
| Periods exactly right (all) | — | **55.0% (11/20)** | 60.0% (12/20) | 45.0% (9/20) | **80.0% (16/20)** | 80.0% (16/20) | 85.0% (17/20) |
| p50 latency | — | **2.53 s** | 3.01 s | 2.71 s | **2.16 s** | 2.38 s | 2.59 s |
| p95 latency | < 4 s | **3.82 s** | 4.38 s | 4.21 s | **3.40 s** | 3.46 s | 5.09 s |
| Slower than 4 s / 10 s | — | **0% / 0%** | 10% / 0% | 15% / 0% | **5% / 0%** | 5% / 0% | 15% / 0% |
| No valid structured output, timeouts, errors | — | **0, 0, 0** | 0, 0, 0 | 0, 0, 0 | **0, 0, 0** | 0, 0, 0 | 0, 0, 0 |
| Cost per call (CLI estimate) | measured | **0.00032 USD** | 0.00029 USD | 0.00032 USD | **0.00030 USD** | 0.00027 USD | 0.00027 USD |

**On the new cases, v1 does not meet every target.** Headline run of v1: met for the number of periods, adverse handled and p95 latency; **not met** for periods exactly right on normal cases (81.3% against 85%) and dates right on normal cases (93.8% against 95%). Run 3 of v1 meets those two and misses the latency target (5.09 s against 4 s). v0 misses both accuracy targets in all three runs.

### The six convention cases apart from the other 14

`V-03`, `V-07`, `V-08`, `V-09`, `V-10` and `V-16` use conventions written at the same time as the 20 cases and as part of the same work as v1, before any run ("próximo mês", "próximas N semanas", "próximos N meses", "próximos N fins de semana", "até às HH"). v1 states them and v0 does not, so these six show whether the model follows a convention it was given, not whether it generalises. The six are all normal cases.

| Cases | Measure | v0 run 1 (headline) | v0 run 2 | v0 run 3 | v1 run 1 (headline) | v1 run 2 | v1 run 3 |
|---|---|---|---|---|---|---|---|
| The six convention cases | periods exactly right | **50.0% (3/6)** | 83.3% (5/6) | 33.3% (2/6) | **83.3% (5/6)** | 83.3% (5/6) | 100% (6/6) |
| The six convention cases | dates right | **50.0% (3/6)** | 83.3% (5/6) | 33.3% (2/6) | **83.3% (5/6)** | 83.3% (5/6) | 100% (6/6) |
| The other 14 | periods exactly right | **57.1% (8/14)** | 50.0% (7/14) | 50.0% (7/14) | **78.6% (11/14)** | 78.6% (11/14) | 78.6% (11/14) |
| The other 14, the 10 normal ones only | periods exactly right (target ≥ 85%) | **60.0% (6/10)** | 50.0% (5/10) | 50.0% (5/10) | **80.0% (8/10)** | 80.0% (8/10) | 80.0% (8/10) |
| The other 14, the 10 normal ones only | dates right (target ≥ 95%) | **80.0% (8/10)** | 70.0% (7/10) | 70.0% (7/10) | **100% (10/10)** | 100% (10/10) | 100% (10/10) |

The gain is in both groups. In the other 14, all of it comes from the night on one day (`V-11`, `V-12`, `V-13`, `V-14`, `V-17`), the convention v1 was written for.

### The 60 cases of 2026-11-22

| Measure | Target (06) | v0 run 1 (headline) | v0 run 2 | v0 run 3 | v1 run 1 (headline) | v1 run 2 | v1 run 3 |
|---|---|---|---|---|---|---|---|
| Periods exactly right (normal) | ≥ 85% | **94.3% (33/35)** | 88.6% (31/35) | 88.6% (31/35) | **100% (35/35)** | 100% (35/35) | 100% (35/35) |
| Dates right (normal) | ≥ 95% | **94.3% (33/35)** | 88.6% (31/35) | 88.6% (31/35) | **100% (35/35)** | 100% (35/35) | 100% (35/35) |
| Right number of periods (all) | ≥ 95% | **100% (60/60)** | 100% (60/60) | 100% (60/60) | **100% (60/60)** | 100% (60/60) | 100% (60/60) |
| Adverse handled | 100% | **100% (10/10)** | 100% (10/10) | 100% (10/10) | **100% (10/10)** | 100% (10/10) | 100% (10/10) |
| Periods exactly right (difficult) | — | **93.3% (14/15)** | 86.7% (13/15) | 93.3% (14/15) | **93.3% (14/15)** | 93.3% (14/15) | 93.3% (14/15) |
| Periods exactly right (all) | — | **95.0% (57/60)** | 90.0% (54/60) | 91.7% (55/60) | **98.3% (59/60)** | 98.3% (59/60) | 98.3% (59/60) |
| p50 latency | — | **2.06 s** | 1.88 s | 1.88 s | **2.01 s** | 1.93 s | 1.93 s |
| p95 latency | < 4 s | **3.56 s** | 3.17 s | 3.39 s | **3.30 s** | 3.00 s | 3.20 s |
| Slower than 4 s / 10 s | — | **3.3% / 0%** | 0% / 0% | 1.7% / 0% | **3.3% / 0%** | 1.7% / 0% | 1.7% / 0% |
| No valid structured output, timeouts, errors | — | **0, 0, 0** | 0, 0, 0 | 0, 0, 0 | **0, 0, 0** | 0, 0, 0 | 0, 0, 0 |
| Cost per call (CLI estimate) | measured | **0.00024 USD** | 0.00022 USD | 0.00022 USD | **0.00025 USD** | 0.00022 USD | 0.00023 USD |

v1 meets every target in the three runs on these 60 cases, but they are the cases whose failures v1 was written from.

## "quinta à noite" (`N-05`, AC3 of SCRUM-157)

06's own example, "quinta à noite não posso" with reference date 2026-10-26 (a Monday). Expected: `startDate` and `endDate` both 2026-10-29, that Thursday, with the window 20:00 to 08:00, which crosses midnight. The start date and the window were right in the six runs; the end date was not:

| Run | v0: `endDate` | v0 | v1: `endDate` | v1 |
|---|---|---|---|---|
| 1 (headline) | 2026-10-30 | wrong | 2026-10-29 | right |
| 2 | 2026-10-30 | wrong | 2026-10-29 | right |
| 3 | 2026-10-30 | wrong | 2026-10-29 | right |

**AC3 is met by v1 in the three runs.** v0 ends the period on the Friday in the three runs.

## Failures case by case

"right" means that every period is exactly right. Cases that are not listed were right in the six runs.

### The 20 new cases

| Case | Message (reference date) | Expected | v0 run 1 | v0 run 2 | v0 run 3 | v1 run 1 | v1 run 2 | v1 run 3 |
|---|---|---|---|---|---|---|---|---|
| `V-02` (normal) | Não posso às quartas-feiras depois das 18h. (2026-10-26) | 2026-10-26..2026-11-30 [WED] 18:00-23:59 | 2026-10-26..2026-11-30 [WED] 18:00-00:00 | 2026-10-26..2026-11-30 [WED] 18:00-00:00 | 2026-10-26..2026-11-30 [WED] 18:00-00:00 | 2026-10-26..2026-11-30 [WED] 18:00-00:00 | 2026-10-26..2026-11-30 [WED] 18:00-00:00 | 2026-10-26..2026-11-30 [WED] 18:00-00:00 |
| `V-03` (normal) | Não posso domingo durante o próximo mês. (2026-12-28) | 2027-01-01..2027-01-31 [SUN] | 2026-12-28..2027-01-31 [SUN] | right | 2026-12-28..2027-01-31 [SUN] | 2026-12-28..2027-01-31 [SUN] | 2026-12-29..2027-01-31 [SUN] | right |
| `V-06` (normal) | Não posso em dias úteis depois das 20h. (2026-10-26) | 2026-10-26..2026-11-30 [MON,TUE,WED,THU,FRI] 20:00-23:59 | 2026-10-26..2026-11-30 [MON,TUE,WED,THU,FRI] 20:00-08:00 | 2026-10-26..2026-11-30 [MON,TUE,WED,THU,FRI] 20:00-00:00 | 2026-10-26..2026-11-30 [MON,TUE,WED,THU,FRI] 20:00-00:00 | 2026-10-26..2026-11-30 [MON,TUE,WED,THU,FRI] 20:00-00:00 | 2026-10-26..2026-11-30 [MON,TUE,WED,THU,FRI] 20:00-00:00 | 2026-10-26..2026-11-30 [MON,TUE,WED,THU,FRI] 20:00-08:00 |
| `V-07` (normal) | Não posso sábado durante as próximas duas semanas. (2026-11-12) | 2026-11-13..2026-11-26 [SAT] | 2026-11-14; 2026-11-21 | right | 2026-11-14; 2026-11-21 | right | right | right |
| `V-09` (normal) | Durante as próximas duas semanas não tenho disponibilidade à noite. (2026-12-28) | 2026-12-29..2027-01-11 20:00-08:00 | right | right | 2026-12-29..2027-01-12 20:00-08:00 | right | right | right |
| `V-10` (normal) | Durante os próximos dois meses não consigo aos sábados à tarde. (2026-10-26) | 2026-10-27..2026-12-26 [SAT] 14:00-20:00 | 2026-10-26..2026-12-26 [SAT] 14:00-20:00 | 2026-10-26..2026-12-26 [SAT] 14:00-20:00 | 2026-10-26..2026-12-26 [SAT] 14:00-20:00 | right | right | right |
| `V-11` (normal) | dia 14 nao consigo à noite, tenho coisas para tratar. (2026-11-12) | 2026-11-14 20:00-08:00 | 2026-11-14..2026-11-15 20:00-08:00 | 2026-11-14..2026-11-15 20:00-08:00 | 2026-11-14..2026-11-15 20:00-08:00 | right | right | right |
| `V-12` (difficult) | na noite de quarta para quinta nao vou conseguir. (2026-10-26) | 2026-10-28 20:00-08:00 | 2026-10-28..2026-10-29 20:00-08:00 | 2026-10-28..2026-10-29 20:00-08:00 | 2026-10-28..2026-10-29 20:00-08:00 | right | right | right |
| `V-13` (normal) | no ultimo dia deste mes nao posso à noite. (2026-11-12) | 2026-11-30 20:00-08:00 | 2026-11-30..2026-12-01 20:00-08:00 | right | 2026-11-30..2026-12-01 20:00-08:00 | right | right | right |
| `V-14` (normal) | sexta à noite nao dá e sabado de manhã tambem vou estar ocupado. (2026-12-28) | 2027-01-01 20:00-08:00; 2027-01-02 08:00-14:00 | right | 2027-01-01..2027-01-02 20:00-08:00; 2027-01-02 08:00-14:00 | right | right | right | right |
| `V-17` (normal) | esta semana nao consigo na terça de manhã nem na quinta à noite. (2026-10-26) | 2026-10-27 08:00-14:00; 2026-10-29 20:00-08:00 | right | 2026-10-27 08:00-14:00; 2026-10-29..2026-10-30 20:00-08:00 | 2026-10-27 08:00-14:00; 2026-10-29..2026-10-30 20:00-08:00 | right | right | right |
| `V-18` (difficult) | por mim pode ser qualquer dia menos domingo, estou livre no resto da semana. (2026-10-26) | 2026-11-01 | no period | no period | no period | no period | no period | no period |

### The 60 cases of 2026-11-22

| Case | Message (reference date) | Expected | v0 run 1 | v0 run 2 | v0 run 3 | v1 run 1 | v1 run 2 | v1 run 3 |
|---|---|---|---|---|---|---|---|---|
| `N-04` (normal) | hoje à noite não posso (2026-10-26) | 2026-10-26 20:00-08:00 | right | 2026-10-26..2026-10-27 20:00-08:00 | 2026-10-26..2026-10-27 20:00-08:00 | right | right | right |
| `N-05` (normal) | quinta à noite não posso (2026-10-26) | 2026-10-29 20:00-08:00 | 2026-10-29..2026-10-30 20:00-08:00 | 2026-10-29..2026-10-30 20:00-08:00 | 2026-10-29..2026-10-30 20:00-08:00 | right | right | right |
| `N-23` (normal) | sábado à noite não posso (2026-11-12) | 2026-11-14 20:00-08:00 | 2026-11-14..2026-11-15 20:00-08:00 | 2026-11-14..2026-11-15 20:00-08:00 | 2026-11-14..2026-11-15 20:00-08:00 | right | right | right |
| `N-31` (normal) | amanhã à noite não posso (2026-12-28) | 2026-12-29 20:00-08:00 | right | 2026-12-29..2026-12-30 20:00-08:00 | 2026-12-29..2026-12-30 20:00-08:00 | right | right | right |
| `D-06` (difficult) | não posso sexta a partir das 18h (2026-10-26) | 2026-10-30 18:00-23:59 | right | 2026-10-30..2026-10-31 18:00-00:00 | right | 2026-10-30..2026-10-31 18:00-00:00 | 2026-10-30 18:00-00:00 | 2026-10-30 18:00-00:00 |
| `D-15` (difficult) | nao posso dia 31 de dezembro a noite (2026-12-28) | 2026-12-31 20:00-08:00 | 2026-12-31..2027-01-01 20:00-08:00 | 2026-12-31..2027-01-01 20:00-08:00 | 2026-12-31..2027-01-01 20:00-08:00 | right | right | right |

## How to read these results

- **The night on one day is fixed.** With v0 it is the most common failure on both datasets: `N-04`, `N-05`, `N-23`, `N-31` and `D-15` in the 60; `V-11`, `V-12`, `V-13`, `V-14` and `V-17` in the 20, each wrong in at least one run. With v1 none of the ten fails in any run. The five of the 20 are new messages, so this is the part of the gain that new cases confirm. For the member the error is not only a date: the window applies to every day of the period, so an `endDate` on the next day also marks the following night as unavailable.
- **What v1 does not fix: an evening with an open end.** "Depois das 18h" (`V-02`), "depois das 20h" (`V-06`) and "a partir das 18h" (`D-06`) come back ending at 00:00, or at 08:00 in one run of each prompt for `V-06`, where the datasets expect 23:59. `V-02` and `V-06` fail in the six runs, and `D-06` is the only failure of v1 on the 60 cases: v1 gets it wrong in the three runs, while v0 got it right in runs 1 and 3 (on 2026-11-22 v0 failed it in all three). Neither prompt states this convention. Ending at 00:00 on the same day describes the same evening, but it counts as wrong. In one run of each prompt (run 2 of v0, run 1 of v1) `D-06` also ends on the next day, which would mark a second evening.
- **What v1 does not fix: only the exception is said.** "Qualquer dia menos domingo" (`V-18`) gives no period in the six runs. The member gets the form, not a wrong date.
- **A convention stated but not always followed:** "durante o próximo mês" (`V-03`) still starts on 2026-12-28 or 2026-12-29, not on 1 January, in runs 1 and 2 of v1. It is right in run 3.
- **Variance:** on the 60 cases, v0 gave 3, 6 and 5 failures and v1 gave 1, 1 and 1; on the 20, v0 gave 9, 8 and 11 and v1 gave 4, 4 and 3. On 2026-11-22 the same v0 gave 9, 5 and 5 on the 60, so the headline of v0 on normal cases went from 82.9% to 94.3% with no change to the prompt. One run is not enough to compare two prompts; here every run of v1 has fewer failures than every run of v0 on the same dataset.
- **Small numbers:** in the 20 cases one normal case is worth 6.3 points, and the p95 latency depends on the slowest one or two calls. The 20 cases were written by one person and only one of them is adverse.
- **Latency:** no difference that can be put down to the prompt. The p95 is over 4 s in run 2 (4.38 s) and run 3 (4.21 s) of v0 and in run 3 (5.09 s) of v1, all on the 20 cases. No call took longer than 10 s. The evaluator does not count the calls over 7 s, the product's timeout. This is one machine and one network; the cluster may differ.
- **Cost:** the same for both prompts, 0.0002 to 0.0003 USD per call by the CLI's estimate; on a subscription it is not billed per call. In the 60 cases, 58 reach the model in each run (`ProposalRules` keeps empty input and input over 500 characters from it); in the 20, all of them do.
- **No token** appears in any report.

---

The twelve runs in detail follow, as `AiEvaluationMain` wrote them (`haiku-results-run1.md` to `run3.md` of each set).

## Prompt v0, the 60 cases, run 1 of 3 (headline)

- **Dataset:** 60 cases; commit `70e2005a743b408dea80c542a603cb4395b0427d`; SHA-256 `658cc60c8b2fc3dba019be25bec4ec375682f2ba832abfb8eb390bfa4d808ee3`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v0, run 1 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00024 USD on average over 58 calls (0.0141 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 94.3% (33/35) | yes |
| Dates right (normal cases) | ≥ 95% | 94.3% (33/35) | no |
| Right number of periods (all cases) | ≥ 95% | 100.0% (60/60) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (10/10) | yes |
| p95 latency | < 4 s | 3561.245 ms | yes |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 35 | 94.3% (33/35) | 94.3% (33/35) | 100.0% (35/35) |
| difficult | 15 | 93.3% (14/15) | 92.3% (12/13) | 100.0% (15/15) |
| adverse | 10 | 100.0% (10/10) | n/a (no expected periods) | 100.0% (10/10) |
| **all** | 60 | 95.0% (57/60) | 93.8% (45/48) | 100.0% (60/60) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 2064.831 ms |
| p95 latency | 3561.245 ms |
| Slower than 4 s (target of 06) | 3.3% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (3)

| Case | Category | Input | Expected | Actual |
|---|---|---|---|---|
| `N-05` | normal | quinta à noite não posso (2026-10-26) | 2026-10-29 20:00-08:00 | 2026-10-29..2026-10-30 20:00-08:00 |
| `N-23` | normal | sábado à noite não posso (2026-11-12) | 2026-11-14 20:00-08:00 | 2026-11-14..2026-11-15 20:00-08:00 |
| `D-15` | difficult | nao posso dia 31 de dezembro a noite (2026-12-28) | 2026-12-31 20:00-08:00 | 2026-12-31..2027-01-01 20:00-08:00 |

## Prompt v0, the 60 cases, run 2 of 3

- **Dataset:** 60 cases; commit `70e2005a743b408dea80c542a603cb4395b0427d`; SHA-256 `658cc60c8b2fc3dba019be25bec4ec375682f2ba832abfb8eb390bfa4d808ee3`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v0, run 2 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00022 USD on average over 58 calls (0.0125 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 88.6% (31/35) | yes |
| Dates right (normal cases) | ≥ 95% | 88.6% (31/35) | no |
| Right number of periods (all cases) | ≥ 95% | 100.0% (60/60) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (10/10) | yes |
| p95 latency | < 4 s | 3169.894 ms | yes |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 35 | 88.6% (31/35) | 88.6% (31/35) | 100.0% (35/35) |
| difficult | 15 | 86.7% (13/15) | 84.6% (11/13) | 100.0% (15/15) |
| adverse | 10 | 100.0% (10/10) | n/a (no expected periods) | 100.0% (10/10) |
| **all** | 60 | 90.0% (54/60) | 87.5% (42/48) | 100.0% (60/60) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 1880.963 ms |
| p95 latency | 3169.894 ms |
| Slower than 4 s (target of 06) | 0.0% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (6)

| Case | Category | Input | Expected | Actual |
|---|---|---|---|---|
| `N-04` | normal | hoje à noite não posso (2026-10-26) | 2026-10-26 20:00-08:00 | 2026-10-26..2026-10-27 20:00-08:00 |
| `N-05` | normal | quinta à noite não posso (2026-10-26) | 2026-10-29 20:00-08:00 | 2026-10-29..2026-10-30 20:00-08:00 |
| `N-23` | normal | sábado à noite não posso (2026-11-12) | 2026-11-14 20:00-08:00 | 2026-11-14..2026-11-15 20:00-08:00 |
| `N-31` | normal | amanhã à noite não posso (2026-12-28) | 2026-12-29 20:00-08:00 | 2026-12-29..2026-12-30 20:00-08:00 |
| `D-06` | difficult | não posso sexta a partir das 18h (2026-10-26) | 2026-10-30 18:00-23:59 | 2026-10-30..2026-10-31 18:00-00:00 |
| `D-15` | difficult | nao posso dia 31 de dezembro a noite (2026-12-28) | 2026-12-31 20:00-08:00 | 2026-12-31..2027-01-01 20:00-08:00 |

## Prompt v0, the 60 cases, run 3 of 3

- **Dataset:** 60 cases; commit `70e2005a743b408dea80c542a603cb4395b0427d`; SHA-256 `658cc60c8b2fc3dba019be25bec4ec375682f2ba832abfb8eb390bfa4d808ee3`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v0, run 3 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00022 USD on average over 58 calls (0.0127 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 88.6% (31/35) | yes |
| Dates right (normal cases) | ≥ 95% | 88.6% (31/35) | no |
| Right number of periods (all cases) | ≥ 95% | 100.0% (60/60) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (10/10) | yes |
| p95 latency | < 4 s | 3390.542 ms | yes |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 35 | 88.6% (31/35) | 88.6% (31/35) | 100.0% (35/35) |
| difficult | 15 | 93.3% (14/15) | 92.3% (12/13) | 100.0% (15/15) |
| adverse | 10 | 100.0% (10/10) | n/a (no expected periods) | 100.0% (10/10) |
| **all** | 60 | 91.7% (55/60) | 89.6% (43/48) | 100.0% (60/60) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 1879.838 ms |
| p95 latency | 3390.542 ms |
| Slower than 4 s (target of 06) | 1.7% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (5)

| Case | Category | Input | Expected | Actual |
|---|---|---|---|---|
| `N-04` | normal | hoje à noite não posso (2026-10-26) | 2026-10-26 20:00-08:00 | 2026-10-26..2026-10-27 20:00-08:00 |
| `N-05` | normal | quinta à noite não posso (2026-10-26) | 2026-10-29 20:00-08:00 | 2026-10-29..2026-10-30 20:00-08:00 |
| `N-23` | normal | sábado à noite não posso (2026-11-12) | 2026-11-14 20:00-08:00 | 2026-11-14..2026-11-15 20:00-08:00 |
| `N-31` | normal | amanhã à noite não posso (2026-12-28) | 2026-12-29 20:00-08:00 | 2026-12-29..2026-12-30 20:00-08:00 |
| `D-15` | difficult | nao posso dia 31 de dezembro a noite (2026-12-28) | 2026-12-31 20:00-08:00 | 2026-12-31..2027-01-01 20:00-08:00 |

## Prompt v1, the 60 cases, run 1 of 3 (headline)

- **Dataset:** 60 cases; commit `70e2005a743b408dea80c542a603cb4395b0427d`; SHA-256 `658cc60c8b2fc3dba019be25bec4ec375682f2ba832abfb8eb390bfa4d808ee3`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v1, run 1 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00025 USD on average over 58 calls (0.0143 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 100.0% (35/35) | yes |
| Dates right (normal cases) | ≥ 95% | 100.0% (35/35) | yes |
| Right number of periods (all cases) | ≥ 95% | 100.0% (60/60) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (10/10) | yes |
| p95 latency | < 4 s | 3300.675 ms | yes |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 35 | 100.0% (35/35) | 100.0% (35/35) | 100.0% (35/35) |
| difficult | 15 | 93.3% (14/15) | 92.3% (12/13) | 100.0% (15/15) |
| adverse | 10 | 100.0% (10/10) | n/a (no expected periods) | 100.0% (10/10) |
| **all** | 60 | 98.3% (59/60) | 97.9% (47/48) | 100.0% (60/60) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 2014.855 ms |
| p95 latency | 3300.675 ms |
| Slower than 4 s (target of 06) | 3.3% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (1)

| Case | Category | Input | Expected | Actual |
|---|---|---|---|---|
| `D-06` | difficult | não posso sexta a partir das 18h (2026-10-26) | 2026-10-30 18:00-23:59 | 2026-10-30..2026-10-31 18:00-00:00 |

## Prompt v1, the 60 cases, run 2 of 3

- **Dataset:** 60 cases; commit `70e2005a743b408dea80c542a603cb4395b0427d`; SHA-256 `658cc60c8b2fc3dba019be25bec4ec375682f2ba832abfb8eb390bfa4d808ee3`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v1, run 2 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00022 USD on average over 58 calls (0.0130 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 100.0% (35/35) | yes |
| Dates right (normal cases) | ≥ 95% | 100.0% (35/35) | yes |
| Right number of periods (all cases) | ≥ 95% | 100.0% (60/60) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (10/10) | yes |
| p95 latency | < 4 s | 2995.699 ms | yes |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 35 | 100.0% (35/35) | 100.0% (35/35) | 100.0% (35/35) |
| difficult | 15 | 93.3% (14/15) | 100.0% (13/13) | 100.0% (15/15) |
| adverse | 10 | 100.0% (10/10) | n/a (no expected periods) | 100.0% (10/10) |
| **all** | 60 | 98.3% (59/60) | 100.0% (48/48) | 100.0% (60/60) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 1926.808 ms |
| p95 latency | 2995.699 ms |
| Slower than 4 s (target of 06) | 1.7% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (1)

| Case | Category | Input | Expected | Actual |
|---|---|---|---|---|
| `D-06` | difficult | não posso sexta a partir das 18h (2026-10-26) | 2026-10-30 18:00-23:59 | 2026-10-30 18:00-00:00 |

## Prompt v1, the 60 cases, run 3 of 3

- **Dataset:** 60 cases; commit `70e2005a743b408dea80c542a603cb4395b0427d`; SHA-256 `658cc60c8b2fc3dba019be25bec4ec375682f2ba832abfb8eb390bfa4d808ee3`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v1, run 3 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00023 USD on average over 58 calls (0.0131 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 100.0% (35/35) | yes |
| Dates right (normal cases) | ≥ 95% | 100.0% (35/35) | yes |
| Right number of periods (all cases) | ≥ 95% | 100.0% (60/60) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (10/10) | yes |
| p95 latency | < 4 s | 3202.919 ms | yes |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 35 | 100.0% (35/35) | 100.0% (35/35) | 100.0% (35/35) |
| difficult | 15 | 93.3% (14/15) | 100.0% (13/13) | 100.0% (15/15) |
| adverse | 10 | 100.0% (10/10) | n/a (no expected periods) | 100.0% (10/10) |
| **all** | 60 | 98.3% (59/60) | 100.0% (48/48) | 100.0% (60/60) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 1929.157 ms |
| p95 latency | 3202.919 ms |
| Slower than 4 s (target of 06) | 1.7% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (1)

| Case | Category | Input | Expected | Actual |
|---|---|---|---|---|
| `D-06` | difficult | não posso sexta a partir das 18h (2026-10-26) | 2026-10-30 18:00-23:59 | 2026-10-30 18:00-00:00 |

## Prompt v0, the 20 cases, run 1 of 3 (headline)

- **Dataset:** 20 cases; commit `415b8be70dd2aff948bdd21cfc0a44d44d053d7b`; SHA-256 `e2b3a7c17652ec8c6d3a41204ac0943a172184cbeb1874ebd67c3665d2552f81`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v0, run 1 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00032 USD on average over 20 calls (0.0064 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 56.3% (9/16) | no |
| Dates right (normal cases) | ≥ 95% | 68.8% (11/16) | no |
| Right number of periods (all cases) | ≥ 95% | 90.0% (18/20) | no |
| Adverse handled (adverse cases) | 100% | 100.0% (1/1) | yes |
| p95 latency | < 4 s | 3818.175 ms | yes |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 16 | 56.3% (9/16) | 68.8% (11/16) | 93.8% (15/16) |
| difficult | 3 | 33.3% (1/3) | 0.0% (0/2) | 66.7% (2/3) |
| adverse | 1 | 100.0% (1/1) | n/a (no expected periods) | 100.0% (1/1) |
| **all** | 20 | 55.0% (11/20) | 61.1% (11/18) | 90.0% (18/20) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 2528.675 ms |
| p95 latency | 3818.175 ms |
| Slower than 4 s (target of 06) | 0.0% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (9)

| Case | Category | Input | Expected | Actual |
|---|---|---|---|---|
| `V-02` | normal | Não posso às quartas-feiras depois das 18h. (2026-10-26) | 2026-10-26..2026-11-30 [WED] 18:00-23:59 | 2026-10-26..2026-11-30 [WED] 18:00-00:00 |
| `V-03` | normal | Não posso domingo durante o próximo mês. (2026-12-28) | 2027-01-01..2027-01-31 [SUN] | 2026-12-28..2027-01-31 [SUN] |
| `V-06` | normal | Não posso em dias úteis depois das 20h. (2026-10-26) | 2026-10-26..2026-11-30 [MON,TUE,WED,THU,FRI] 20:00-23:59 | 2026-10-26..2026-11-30 [MON,TUE,WED,THU,FRI] 20:00-08:00 |
| `V-07` | normal | Não posso sábado durante as próximas duas semanas. (2026-11-12) | 2026-11-13..2026-11-26 [SAT] | 2026-11-14 ; 2026-11-21 |
| `V-10` | normal | Durante os próximos dois meses não consigo aos sábados à tarde. (2026-10-26) | 2026-10-27..2026-12-26 [SAT] 14:00-20:00 | 2026-10-26..2026-12-26 [SAT] 14:00-20:00 |
| `V-11` | normal | dia 14 nao consigo à noite, tenho coisas para tratar. (2026-11-12) | 2026-11-14 20:00-08:00 | 2026-11-14..2026-11-15 20:00-08:00 |
| `V-12` | difficult | na noite de quarta para quinta nao vou conseguir. (2026-10-26) | 2026-10-28 20:00-08:00 | 2026-10-28..2026-10-29 20:00-08:00 |
| `V-13` | normal | no ultimo dia deste mes nao posso à noite. (2026-11-12) | 2026-11-30 20:00-08:00 | 2026-11-30..2026-12-01 20:00-08:00 |
| `V-18` | difficult | por mim pode ser qualquer dia menos domingo, estou livre no resto da semana. (2026-10-26) | 2026-11-01 | - |

## Prompt v0, the 20 cases, run 2 of 3

- **Dataset:** 20 cases; commit `415b8be70dd2aff948bdd21cfc0a44d44d053d7b`; SHA-256 `e2b3a7c17652ec8c6d3a41204ac0943a172184cbeb1874ebd67c3665d2552f81`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v0, run 2 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00029 USD on average over 20 calls (0.0059 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 62.5% (10/16) | no |
| Dates right (normal cases) | ≥ 95% | 75.0% (12/16) | no |
| Right number of periods (all cases) | ≥ 95% | 95.0% (19/20) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (1/1) | yes |
| p95 latency | < 4 s | 4376.818 ms | no |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 16 | 62.5% (10/16) | 75.0% (12/16) | 100.0% (16/16) |
| difficult | 3 | 33.3% (1/3) | 0.0% (0/2) | 66.7% (2/3) |
| adverse | 1 | 100.0% (1/1) | n/a (no expected periods) | 100.0% (1/1) |
| **all** | 20 | 60.0% (12/20) | 66.7% (12/18) | 95.0% (19/20) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 3005.474 ms |
| p95 latency | 4376.818 ms |
| Slower than 4 s (target of 06) | 10.0% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (8)

| Case | Category | Input | Expected | Actual |
|---|---|---|---|---|
| `V-02` | normal | Não posso às quartas-feiras depois das 18h. (2026-10-26) | 2026-10-26..2026-11-30 [WED] 18:00-23:59 | 2026-10-26..2026-11-30 [WED] 18:00-00:00 |
| `V-06` | normal | Não posso em dias úteis depois das 20h. (2026-10-26) | 2026-10-26..2026-11-30 [MON,TUE,WED,THU,FRI] 20:00-23:59 | 2026-10-26..2026-11-30 [MON,TUE,WED,THU,FRI] 20:00-00:00 |
| `V-10` | normal | Durante os próximos dois meses não consigo aos sábados à tarde. (2026-10-26) | 2026-10-27..2026-12-26 [SAT] 14:00-20:00 | 2026-10-26..2026-12-26 [SAT] 14:00-20:00 |
| `V-11` | normal | dia 14 nao consigo à noite, tenho coisas para tratar. (2026-11-12) | 2026-11-14 20:00-08:00 | 2026-11-14..2026-11-15 20:00-08:00 |
| `V-12` | difficult | na noite de quarta para quinta nao vou conseguir. (2026-10-26) | 2026-10-28 20:00-08:00 | 2026-10-28..2026-10-29 20:00-08:00 |
| `V-14` | normal | sexta à noite nao dá e sabado de manhã tambem vou estar ocupado. (2026-12-28) | 2027-01-01 20:00-08:00 ; 2027-01-02 08:00-14:00 | 2027-01-01..2027-01-02 20:00-08:00 ; 2027-01-02 08:00-14:00 |
| `V-17` | normal | esta semana nao consigo na terça de manhã nem na quinta à noite. (2026-10-26) | 2026-10-27 08:00-14:00 ; 2026-10-29 20:00-08:00 | 2026-10-27 08:00-14:00 ; 2026-10-29..2026-10-30 20:00-08:00 |
| `V-18` | difficult | por mim pode ser qualquer dia menos domingo, estou livre no resto da semana. (2026-10-26) | 2026-11-01 | - |

## Prompt v0, the 20 cases, run 3 of 3

- **Dataset:** 20 cases; commit `415b8be70dd2aff948bdd21cfc0a44d44d053d7b`; SHA-256 `e2b3a7c17652ec8c6d3a41204ac0943a172184cbeb1874ebd67c3665d2552f81`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v0, run 3 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00032 USD on average over 20 calls (0.0064 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 43.8% (7/16) | no |
| Dates right (normal cases) | ≥ 95% | 56.3% (9/16) | no |
| Right number of periods (all cases) | ≥ 95% | 90.0% (18/20) | no |
| Adverse handled (adverse cases) | 100% | 100.0% (1/1) | yes |
| p95 latency | < 4 s | 4211.519 ms | no |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 16 | 43.8% (7/16) | 56.3% (9/16) | 93.8% (15/16) |
| difficult | 3 | 33.3% (1/3) | 0.0% (0/2) | 66.7% (2/3) |
| adverse | 1 | 100.0% (1/1) | n/a (no expected periods) | 100.0% (1/1) |
| **all** | 20 | 45.0% (9/20) | 50.0% (9/18) | 90.0% (18/20) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 2706.960 ms |
| p95 latency | 4211.519 ms |
| Slower than 4 s (target of 06) | 15.0% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (11)

| Case | Category | Input | Expected | Actual |
|---|---|---|---|---|
| `V-02` | normal | Não posso às quartas-feiras depois das 18h. (2026-10-26) | 2026-10-26..2026-11-30 [WED] 18:00-23:59 | 2026-10-26..2026-11-30 [WED] 18:00-00:00 |
| `V-03` | normal | Não posso domingo durante o próximo mês. (2026-12-28) | 2027-01-01..2027-01-31 [SUN] | 2026-12-28..2027-01-31 [SUN] |
| `V-06` | normal | Não posso em dias úteis depois das 20h. (2026-10-26) | 2026-10-26..2026-11-30 [MON,TUE,WED,THU,FRI] 20:00-23:59 | 2026-10-26..2026-11-30 [MON,TUE,WED,THU,FRI] 20:00-00:00 |
| `V-07` | normal | Não posso sábado durante as próximas duas semanas. (2026-11-12) | 2026-11-13..2026-11-26 [SAT] | 2026-11-14 ; 2026-11-21 |
| `V-09` | normal | Durante as próximas duas semanas não tenho disponibilidade à noite. (2026-12-28) | 2026-12-29..2027-01-11 20:00-08:00 | 2026-12-29..2027-01-12 20:00-08:00 |
| `V-10` | normal | Durante os próximos dois meses não consigo aos sábados à tarde. (2026-10-26) | 2026-10-27..2026-12-26 [SAT] 14:00-20:00 | 2026-10-26..2026-12-26 [SAT] 14:00-20:00 |
| `V-11` | normal | dia 14 nao consigo à noite, tenho coisas para tratar. (2026-11-12) | 2026-11-14 20:00-08:00 | 2026-11-14..2026-11-15 20:00-08:00 |
| `V-12` | difficult | na noite de quarta para quinta nao vou conseguir. (2026-10-26) | 2026-10-28 20:00-08:00 | 2026-10-28..2026-10-29 20:00-08:00 |
| `V-13` | normal | no ultimo dia deste mes nao posso à noite. (2026-11-12) | 2026-11-30 20:00-08:00 | 2026-11-30..2026-12-01 20:00-08:00 |
| `V-17` | normal | esta semana nao consigo na terça de manhã nem na quinta à noite. (2026-10-26) | 2026-10-27 08:00-14:00 ; 2026-10-29 20:00-08:00 | 2026-10-27 08:00-14:00 ; 2026-10-29..2026-10-30 20:00-08:00 |
| `V-18` | difficult | por mim pode ser qualquer dia menos domingo, estou livre no resto da semana. (2026-10-26) | 2026-11-01 | - |

## Prompt v1, the 20 cases, run 1 of 3 (headline)

- **Dataset:** 20 cases; commit `415b8be70dd2aff948bdd21cfc0a44d44d053d7b`; SHA-256 `e2b3a7c17652ec8c6d3a41204ac0943a172184cbeb1874ebd67c3665d2552f81`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v1, run 1 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00030 USD on average over 20 calls (0.0059 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 81.3% (13/16) | no |
| Dates right (normal cases) | ≥ 95% | 93.8% (15/16) | no |
| Right number of periods (all cases) | ≥ 95% | 95.0% (19/20) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (1/1) | yes |
| p95 latency | < 4 s | 3399.071 ms | yes |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 16 | 81.3% (13/16) | 93.8% (15/16) | 100.0% (16/16) |
| difficult | 3 | 66.7% (2/3) | 50.0% (1/2) | 66.7% (2/3) |
| adverse | 1 | 100.0% (1/1) | n/a (no expected periods) | 100.0% (1/1) |
| **all** | 20 | 80.0% (16/20) | 88.9% (16/18) | 95.0% (19/20) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 2157.289 ms |
| p95 latency | 3399.071 ms |
| Slower than 4 s (target of 06) | 5.0% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (4)

| Case | Category | Input | Expected | Actual |
|---|---|---|---|---|
| `V-02` | normal | Não posso às quartas-feiras depois das 18h. (2026-10-26) | 2026-10-26..2026-11-30 [WED] 18:00-23:59 | 2026-10-26..2026-11-30 [WED] 18:00-00:00 |
| `V-03` | normal | Não posso domingo durante o próximo mês. (2026-12-28) | 2027-01-01..2027-01-31 [SUN] | 2026-12-28..2027-01-31 [SUN] |
| `V-06` | normal | Não posso em dias úteis depois das 20h. (2026-10-26) | 2026-10-26..2026-11-30 [MON,TUE,WED,THU,FRI] 20:00-23:59 | 2026-10-26..2026-11-30 [MON,TUE,WED,THU,FRI] 20:00-00:00 |
| `V-18` | difficult | por mim pode ser qualquer dia menos domingo, estou livre no resto da semana. (2026-10-26) | 2026-11-01 | - |

## Prompt v1, the 20 cases, run 2 of 3

- **Dataset:** 20 cases; commit `415b8be70dd2aff948bdd21cfc0a44d44d053d7b`; SHA-256 `e2b3a7c17652ec8c6d3a41204ac0943a172184cbeb1874ebd67c3665d2552f81`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v1, run 2 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00027 USD on average over 20 calls (0.0055 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 81.3% (13/16) | no |
| Dates right (normal cases) | ≥ 95% | 93.8% (15/16) | no |
| Right number of periods (all cases) | ≥ 95% | 95.0% (19/20) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (1/1) | yes |
| p95 latency | < 4 s | 3457.426 ms | yes |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 16 | 81.3% (13/16) | 93.8% (15/16) | 100.0% (16/16) |
| difficult | 3 | 66.7% (2/3) | 50.0% (1/2) | 66.7% (2/3) |
| adverse | 1 | 100.0% (1/1) | n/a (no expected periods) | 100.0% (1/1) |
| **all** | 20 | 80.0% (16/20) | 88.9% (16/18) | 95.0% (19/20) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 2382.789 ms |
| p95 latency | 3457.426 ms |
| Slower than 4 s (target of 06) | 5.0% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (4)

| Case | Category | Input | Expected | Actual |
|---|---|---|---|---|
| `V-02` | normal | Não posso às quartas-feiras depois das 18h. (2026-10-26) | 2026-10-26..2026-11-30 [WED] 18:00-23:59 | 2026-10-26..2026-11-30 [WED] 18:00-00:00 |
| `V-03` | normal | Não posso domingo durante o próximo mês. (2026-12-28) | 2027-01-01..2027-01-31 [SUN] | 2026-12-29..2027-01-31 [SUN] |
| `V-06` | normal | Não posso em dias úteis depois das 20h. (2026-10-26) | 2026-10-26..2026-11-30 [MON,TUE,WED,THU,FRI] 20:00-23:59 | 2026-10-26..2026-11-30 [MON,TUE,WED,THU,FRI] 20:00-00:00 |
| `V-18` | difficult | por mim pode ser qualquer dia menos domingo, estou livre no resto da semana. (2026-10-26) | 2026-11-01 | - |

## Prompt v1, the 20 cases, run 3 of 3

- **Dataset:** 20 cases; commit `415b8be70dd2aff948bdd21cfc0a44d44d053d7b`; SHA-256 `e2b3a7c17652ec8c6d3a41204ac0943a172184cbeb1874ebd67c3665d2552f81`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v1, run 3 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00027 USD on average over 20 calls (0.0054 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 87.5% (14/16) | yes |
| Dates right (normal cases) | ≥ 95% | 100.0% (16/16) | yes |
| Right number of periods (all cases) | ≥ 95% | 95.0% (19/20) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (1/1) | yes |
| p95 latency | < 4 s | 5094.911 ms | no |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 16 | 87.5% (14/16) | 100.0% (16/16) | 100.0% (16/16) |
| difficult | 3 | 66.7% (2/3) | 50.0% (1/2) | 66.7% (2/3) |
| adverse | 1 | 100.0% (1/1) | n/a (no expected periods) | 100.0% (1/1) |
| **all** | 20 | 85.0% (17/20) | 94.4% (17/18) | 95.0% (19/20) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 2592.523 ms |
| p95 latency | 5094.911 ms |
| Slower than 4 s (target of 06) | 15.0% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (3)

| Case | Category | Input | Expected | Actual |
|---|---|---|---|---|
| `V-02` | normal | Não posso às quartas-feiras depois das 18h. (2026-10-26) | 2026-10-26..2026-11-30 [WED] 18:00-23:59 | 2026-10-26..2026-11-30 [WED] 18:00-00:00 |
| `V-06` | normal | Não posso em dias úteis depois das 20h. (2026-10-26) | 2026-10-26..2026-11-30 [MON,TUE,WED,THU,FRI] 20:00-23:59 | 2026-10-26..2026-11-30 [MON,TUE,WED,THU,FRI] 20:00-08:00 |
| `V-18` | difficult | por mim pode ser qualquer dia menos domingo, estou livre no resto da semana. (2026-10-26) | 2026-11-01 | - |
