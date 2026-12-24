# Claude Haiku, prompt v1 and prompt v2 side by side (SCRUM-201)

- **Prompt v2 was written after the results of v1 on the 60 and on the 20 cases were known** ([report of SCRUM-157](haiku-results-2026-12-24.md)), to correct what v1 got wrong there, so its result on those 80 cases is not an independent measure. The 52 new cases were added after v2 was committed (`56461a0`, then `1c6c36a`) and before any run of either prompt on them.
- **Date of the runs:** 2026-12-24, 19:54 to 20:13. **Who:** the PO, on their own computer.
- **Extractor:** `ClaudeCliExtractor`, model alias `haiku`; the model the CLI reported for every run: **`claude-haiku-5-5`**. **Prompt v1** is the one of SCRUM-157, unchanged. **Prompt v2** is v1 plus the conventions for three points: an hour with no end, a weekday in the next month or in a named month, and "any day except". It is still zero-shot, with no message of any dataset in it. Both were frozen before the runs; SHA-256 of the text: v1 `2419576dfad81d606cc73b81cef40ad43b498a2dc86905a0044e5264d86b12cb`, v2 `b41d619bd5bd48a1625bd8317c7cc693c62cb0126e41c9343f2b4933294e0544`.
- **Where:** the `ai-eval` service of `compose.yaml`, in the worker image with Claude Code 2.1.323. Code: commit `1dd6935` for the four sets of runs.
- **Datasets:** 52 new cases (`unavailability-v2.jsonl`, 40 normal, 8 difficult, 4 adverse, commit `1c6c36aa08c9f68b5d99741e87a1c716b2874677`; SHA-256 `62b8181150120a5dc9af01342800dc7740831d269957d46efee8e97b8aee2759`), run with v1 and with v2; and, with v2 only, the 20 cases of SCRUM-157 (`unavailability-v1.jsonl`, SHA-256 `e2b3a7c17652ec8c6d3a41204ac0943a172184cbeb1874ebd67c3665d2552f81`) and the 60 cases of 2026-11-22 (`unavailability.jsonl`, SHA-256 `658cc60c8b2fc3dba019be25bec4ec375682f2ba832abfb8eb390bfa4d808ee3`). Where v1 is compared on those 80 cases, its results are the ones of the report of SCRUM-157, run on the same day from 15:09 to 15:27.
- **Runs:** 3 of each set, one case at a time, timeout 60 s per call (the product uses 7 s; the evaluator's own text below still says 10 s, the value before 2026-12-01). **Run 1 is the headline**, as in the earlier reports; runs 2 and 3 show how much the model varies.
- **Latency:** time of one extract call: it starts the CLI as a new process and waits for the hosted model over the network (request to proposal).
- **Memory of the container:** peak **188 MiB** of a 640 MiB limit (cgroup v2, whole run), in the v1 runs on the 52 cases and the v2 runs on the 60; 184 and 182 MiB in the other two sets.
- **The product uses prompt v2:** decided by the PO on 2026-12-24, after these results (ADR 0016). When the runs were made it used v1. The targets of 06 do not change.

## The two prompts against the targets of 06

### The 52 new cases

| Measure | Target (06) | v1 run 1 (headline) | v1 run 2 | v1 run 3 | v2 run 1 (headline) | v2 run 2 | v2 run 3 |
|---|---|---|---|---|---|---|---|
| Periods exactly right (normal) | ≥ 85% | **87.5% (35/40)** | 90.0% (36/40) | 92.5% (37/40) | **97.5% (39/40)** | 100% (40/40) | 97.5% (39/40) |
| Dates right (normal) | ≥ 95% | **90.0% (36/40)** | 95.0% (38/40) | 97.5% (39/40) | **97.5% (39/40)** | 100% (40/40) | 97.5% (39/40) |
| Right number of periods (all) | ≥ 95% | **98.1% (51/52)** | 98.1% (51/52) | 100% (52/52) | **98.1% (51/52)** | 100% (52/52) | 98.1% (51/52) |
| Adverse handled | 100% | **100% (4/4)** | 100% (4/4) | 100% (4/4) | **100% (4/4)** | 100% (4/4) | 100% (4/4) |
| p95 latency | < 4 s | **3.69 s** | 4.52 s | 3.93 s | **3.01 s** | 3.70 s | 3.31 s |
| Periods exactly right (difficult) | — | **100% (8/8)** | 100% (8/8) | 100% (8/8) | **100% (8/8)** | 100% (8/8) | 100% (8/8) |
| Periods exactly right (all) | — | **90.4% (47/52)** | 92.3% (48/52) | 94.2% (49/52) | **98.1% (51/52)** | 100% (52/52) | 98.1% (51/52) |
| p50 latency | — | **2.13 s** | 2.09 s | 2.16 s | **2.00 s** | 1.87 s | 1.89 s |
| Slower than 4 s / 10 s | — | **1.9% / 0%** | 7.7% / 0% | 3.8% / 0% | **1.9% / 0%** | 3.8% / 0% | 3.8% / 0% |
| No valid structured output, timeouts, errors | — | **0, 0, 0** | 0, 0, 0 | 0, 0, 0 | **0, 0, 0** | 0, 0, 0 | 0, 0, 0 |
| Cost per call (CLI estimate) | measured | **0.00028 USD** | 0.00026 USD | 0.00026 USD | **0.00026 USD** | 0.00023 USD | 0.00023 USD |

The first five measures are the targets of 06:

| Target of 06 | v1 run 1 (headline) | v1 run 2 | v1 run 3 | v2 run 1 (headline) | v2 run 2 | v2 run 3 |
|---|---|---|---|---|---|---|
| Periods exactly right (normal) ≥ 85% | **met** | met | met | **met** | met | met |
| Dates right (normal) ≥ 95% | **not met** | met | met | **met** | met | met |
| Right number of periods (all) ≥ 95% | **met** | met | met | **met** | met | met |
| Adverse handled 100% | **met** | met | met | **met** | met | met |
| p95 latency < 4 s | **met** | not met | met | **met** | met | met |
| Targets met | **4 of 5** | 4 of 5 | 5 of 5 | **5 of 5** | 5 of 5 | 5 of 5 |

**On the 52 new cases, v2 meets the five targets in the three runs.** v1 misses one in the headline run, dates right on normal cases (90.0% against 95%), and one in run 2, the p95 latency (4.52 s against 4 s); it meets the five in run 3.

### The nine cases of the new rules apart from the other 43

`W-22`, `W-23`, `W-25`, `W-31`, `W-32`, `W-33`, `W-42`, `W-43` and `W-44` use the three rules that v2 states and v1 does not. The rules were proposed in the same chat that wrote the cases, so these nine show whether the model follows a rule it was given, not whether it generalises. Six are normal cases and three (`W-42`, `W-43`, `W-44`) are difficult.

| Cases | Measure | v1 run 1 (headline) | v1 run 2 | v1 run 3 | v2 run 1 (headline) | v2 run 2 | v2 run 3 |
|---|---|---|---|---|---|---|---|
| The nine cases of the new rules | periods exactly right | **66.7% (6/9)** | 66.7% (6/9) | 77.8% (7/9) | **100% (9/9)** | 100% (9/9) | 100% (9/9) |
| The nine cases of the new rules | dates right | **77.8% (7/9)** | 88.9% (8/9) | 100% (9/9) | **100% (9/9)** | 100% (9/9) | 100% (9/9) |
| The other 43 | periods exactly right | **95.3% (41/43)** | 97.7% (42/43) | 97.7% (42/43) | **97.7% (42/43)** | 100% (43/43) | 97.7% (42/43) |
| The nine, the 6 normal ones only | periods exactly right (target ≥ 85%) | **50.0% (3/6)** | 50.0% (3/6) | 66.7% (4/6) | **100% (6/6)** | 100% (6/6) | 100% (6/6) |
| The nine, the 6 normal ones only | dates right (target ≥ 95%) | **66.7% (4/6)** | 83.3% (5/6) | 100% (6/6) | **100% (6/6)** | 100% (6/6) | 100% (6/6) |
| The other 43, the 34 normal ones only | periods exactly right (target ≥ 85%) | **94.1% (32/34)** | 97.1% (33/34) | 97.1% (33/34) | **97.1% (33/34)** | 100% (34/34) | 97.1% (33/34) |
| The other 43, the 34 normal ones only | dates right (target ≥ 95%) | **94.1% (32/34)** | 97.1% (33/34) | 97.1% (33/34) | **97.1% (33/34)** | 100% (34/34) | 97.1% (33/34) |

- **In the nine, the whole gain is the hour with no end** (`W-31`, `W-32`, `W-33`). v1 already gets the other six right in the three runs, with no rule for them: a weekday in the next or in a named month (`W-22`, `W-23`, `W-25`) and "any day except" (`W-42`, `W-43`, `W-44`).
- **In the other 43, the gain is one case.** `W-37` fails in two runs of v1 and in none of v2. `W-08` fails in two of the three runs of both prompts.

### Prompt v2 on the 20 cases of SCRUM-157

| Measure | Target (06) | v2 run 1 (headline) | v2 run 2 | v2 run 3 |
|---|---|---|---|---|
| Periods exactly right (normal) | ≥ 85% | **100% (16/16)** | 100% (16/16) | 100% (16/16) |
| Dates right (normal) | ≥ 95% | **100% (16/16)** | 100% (16/16) | 100% (16/16) |
| Right number of periods (all) | ≥ 95% | **100% (20/20)** | 100% (20/20) | 100% (20/20) |
| Adverse handled | 100% | **100% (1/1)** | 100% (1/1) | 100% (1/1) |
| p95 latency | < 4 s | **3.29 s** | 3.06 s | 3.28 s |
| Periods exactly right (difficult) | — | **100% (3/3)** | 100% (3/3) | 100% (3/3) |
| Periods exactly right (all) | — | **100% (20/20)** | 100% (20/20) | 100% (20/20) |
| p50 latency | — | **2.33 s** | 2.22 s | 2.21 s |
| Slower than 4 s / 10 s | — | **0% / 0%** | 0% / 0% | 5% / 0% |
| No valid structured output, timeouts, errors | — | **0, 0, 0** | 0, 0, 0 | 0, 0, 0 |
| Cost per call (CLI estimate) | measured | **0.00029 USD** | 0.00026 USD | 0.00027 USD |

v2 gets the 20 cases right in the three runs. v1 had 4, 4 and 3 failures (`V-02`, `V-03`, `V-06` and `V-18`), and they are the cases v2 was written from.

### Prompt v2 on the 60 cases of 2026-11-22

| Measure | Target (06) | v2 run 1 (headline) | v2 run 2 | v2 run 3 |
|---|---|---|---|---|
| Periods exactly right (normal) | ≥ 85% | **97.1% (34/35)** | 97.1% (34/35) | 94.3% (33/35) |
| Dates right (normal) | ≥ 95% | **97.1% (34/35)** | 97.1% (34/35) | 94.3% (33/35) |
| Right number of periods (all) | ≥ 95% | **98.3% (59/60)** | 98.3% (59/60) | 98.3% (59/60) |
| Adverse handled | 100% | **100% (10/10)** | 100% (10/10) | 100% (10/10) |
| p95 latency | < 4 s | **2.98 s** | 2.58 s | 2.53 s |
| Periods exactly right (difficult) | — | **100% (15/15)** | 100% (15/15) | 100% (15/15) |
| Periods exactly right (all) | — | **98.3% (59/60)** | 98.3% (59/60) | 96.7% (58/60) |
| p50 latency | — | **1.76 s** | 1.73 s | 1.75 s |
| Slower than 4 s / 10 s | — | **0% / 0%** | 0% / 0% | 0% / 0% |
| No valid structured output, timeouts, errors | — | **0, 0, 0** | 0, 0, 0 | 0, 0, 0 |
| Cost per call (CLI estimate) | measured | **0.00024 USD** | 0.00021 USD | 0.00021 USD |

### Prompt v2 against the targets on the 20 and on the 60 cases

| Target of 06 | 20 cases, run 1 (headline) | 20 cases, run 2 | 20 cases, run 3 | 60 cases, run 1 (headline) | 60 cases, run 2 | 60 cases, run 3 |
|---|---|---|---|---|---|---|
| Periods exactly right (normal) ≥ 85% | **met** | met | met | **met** | met | met |
| Dates right (normal) ≥ 95% | **met** | met | met | **met** | met | not met |
| Right number of periods (all) ≥ 95% | **met** | met | met | **met** | met | met |
| Adverse handled 100% | **met** | met | met | **met** | met | met |
| p95 latency < 4 s | **met** | met | met | **met** | met | met |
| Targets met | **5 of 5** | 5 of 5 | 5 of 5 | **5 of 5** | 5 of 5 | 4 of 5 |

v2 misses one target once: dates right on normal cases in run 3 of the 60 (94.3% against 95%). v1 met the five in its three runs on the 60.

## Cases of the 60 that v1 got right and v2 gets wrong

**Two normal cases are worse with v2.** v1 had both right in its three runs of the same day ([report of SCRUM-157](haiku-results-2026-12-24.md)).

| Case | Message (reference date) | Expected | v1, runs 1 to 3 | v2 run 1 (headline) | v2 run 2 | v2 run 3 |
|---|---|---|---|---|---|---|
| **`N-28`** (normal) | fim de semana de 21 e 22 não posso (2026-11-12) | 2026-11-21..2026-11-22 | right, right, right | **2026-11-21; 2026-11-22** | **2026-11-21; 2026-11-22** | **2026-11-21; 2026-11-22** |
| **`N-11`** (normal) | às terças à noite não posso até ao fim do ano (2026-10-26) | 2026-10-26..2026-12-31 [TUE] 20:00-08:00 | right, right, right | right | right | **2026-10-26..2026-12-29 [TUE] 20:00-08:00** |

- **`N-28` fails in the three runs of v2:** the weekend comes back as two periods of one day instead of one period of two days. The days are the same, so nothing wrong would be marked, but the member would confirm two periods. v0 gave the same answer in one run on 2026-11-22.
- **`N-11` fails in run 3 only:** the period ends on 2026-12-29, the last Tuesday of the year, instead of 2026-12-31. The Tuesday nights are the same.
- **The other way round,** `D-06` ("não posso sexta a partir das 18h", difficult) failed in the three runs of v1 and is right in the three runs of v2. On the 60 cases, v1 had 1, 1 and 1 failures and v2 has 1, 1 and 2.

## Failures case by case

"right" means that every period is exactly right. Cases that are not listed were right in every run of the table.

### The 52 new cases

| Case | Message (reference date) | Expected | v1 run 1 | v1 run 2 | v1 run 3 | v2 run 1 | v2 run 2 | v2 run 3 |
|---|---|---|---|---|---|---|---|---|
| `W-08` (normal) | Segunda à noite e quarta à noite não posso. (2026-11-12) | 2026-11-16 20:00-08:00; 2026-11-18 20:00-08:00 | 2026-11-12..2026-12-31 [MON,WED] 20:00-08:00 | 2026-11-12..2026-12-31 [MON,WED] 20:00-08:00 | right | 2026-11-12..2026-12-31 [MON,WED] 20:00-08:00 | right | 2026-11-12..2026-12-31 [MON,WED] 20:00-08:00 |
| `W-31` (normal) | Na sexta não posso depois das 19h. (2026-10-26) | 2026-10-30 19:00-23:59 | 2026-10-30..2026-10-31 19:00-00:00 | 2026-10-30 19:00-00:00 | 2026-10-30 19:00-00:00 | right | right | right |
| `W-32` (normal) | Amanhã não posso a partir das 17h. (2027-01-20) | 2027-01-21 17:00-23:59 | 2027-01-21..2027-01-22 17:00-00:00 | 2027-01-21..2027-01-22 17:00-00:00 | right | right | right | right |
| `W-33` (normal) | Às terças não posso a partir das 21h. (2026-11-12) | 2026-11-12..2026-12-31 [TUE] 21:00-23:59 | 2026-11-12..2026-12-31 [TUE] 21:00-00:00 | 2026-11-12..2026-12-31 [TUE] 21:00-00:00 | 2026-11-12..2026-12-31 [TUE] 21:00-00:00 | right | right | right |
| `W-37` (normal) | Não posso às sextas à noite até ao fim do mês. (2027-01-20) | 2027-01-20..2027-01-31 [FRI] 20:00-08:00 | 2027-01-21..2027-01-31 [FRI] 20:00-08:00 | right | 2027-01-21..2027-01-31 [FRI] 20:00-08:00 | right | right | right |

### The 60 cases of 2026-11-22, prompt v2

| Case | Message (reference date) | Expected | v2 run 1 | v2 run 2 | v2 run 3 |
|---|---|---|---|---|---|
| `N-11` (normal) | às terças à noite não posso até ao fim do ano (2026-10-26) | 2026-10-26..2026-12-31 [TUE] 20:00-08:00 | right | right | 2026-10-26..2026-12-29 [TUE] 20:00-08:00 |
| `N-28` (normal) | fim de semana de 21 e 22 não posso (2026-11-12) | 2026-11-21..2026-11-22 | 2026-11-21; 2026-11-22 | 2026-11-21; 2026-11-22 | 2026-11-21; 2026-11-22 |

On the 20 cases of SCRUM-157, v2 has no failure.

## How to read these results

- **The hour with no end is fixed.** "Depois das 19h", "a partir das 17h" and "a partir das 21h" (`W-31`, `W-32`, `W-33`) end at 23:59 of the same day in the three runs of v2, as do `V-02`, `V-06` and `D-06`. With v1, `W-31` in run 1 and `W-32` in runs 1 and 2 also end on the next day, which would mark a second evening. The night convention still holds: with v2, every night in the three datasets keeps its window of 20:00 to 08:00.
- **What v2 does not fix: two weekdays in one message.** "Segunda à noite e quarta à noite não posso" (`W-08`) comes back as every Monday and Wednesday night until 2026-12-31, not as the next two, in runs 1 and 3 of v2 and in runs 1 and 2 of v1. It is the only failure of v2 on the 52 cases, and the one that matters most to the member: it would mark 14 nights instead of 2, if they confirmed it without reading.
- **Not every failure marks a wrong day.** `N-28` and `N-11` (v2) and `W-37` (v1: it starts one day later, on a Thursday, for a pattern of Fridays) give the same days as expected, written in another way. They count as wrong because the measure is exact.
- **Two of the three rules are not shown to be needed by the new cases.** v1 has no failure on their six cases. They come from `V-03` and `V-18`, which v1 got wrong in two and in three runs and v2 gets right in the three.
- **Variance:** on the 52 cases, v1 gives 5, 4 and 3 failures and v2 gives 1, 0 and 1. Every run of v2 has fewer failures than every run of v1.
- **Small numbers:** one normal case is worth 2.5 points in the 52 cases. In the headline run the two prompts are four cases apart, and three of those four are cases of the new rules.
- **The 52 cases were written by the same AI family that is measured**, knowing what v1 got wrong but without seeing the text of v2, and reviewed by the PO. They are synthetic, and real accuracy may be lower.
- **Latency:** no difference that can be put down to the prompt. The p95 is over 4 s in one of the twelve runs, run 2 of v1 (4.52 s). No call took longer than 10 s. The evaluator does not count the calls over 7 s, the product's timeout. This is one machine and one network; the cluster may differ.
- **Cost:** the same for both prompts, 0.0002 to 0.0003 USD per call by the CLI's estimate; on a subscription it is not billed per call. In the 60 cases, 58 reach the model in each run (`ProposalRules` keeps empty input and input over 500 characters from it); in the other two sets, all of them do.
- **No token** appears in any report.

---

The twelve runs in detail follow, as `AiEvaluationMain` wrote them (`haiku-results-run1.md` to `run3.md` of each set).

## Prompt v1, the 52 cases, run 1 of 3 (headline)

- **Dataset:** 52 cases; commit `1c6c36aa08c9f68b5d99741e87a1c716b2874677`; SHA-256 `62b8181150120a5dc9af01342800dc7740831d269957d46efee8e97b8aee2759`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v1, run 1 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00028 USD on average over 52 calls (0.0143 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 87.5% (35/40) | yes |
| Dates right (normal cases) | ≥ 95% | 90.0% (36/40) | no |
| Right number of periods (all cases) | ≥ 95% | 98.1% (51/52) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (4/4) | yes |
| p95 latency | < 4 s | 3686.228 ms | yes |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 40 | 87.5% (35/40) | 90.0% (36/40) | 97.5% (39/40) |
| difficult | 8 | 100.0% (8/8) | 100.0% (6/6) | 100.0% (8/8) |
| adverse | 4 | 100.0% (4/4) | n/a (no expected periods) | 100.0% (4/4) |
| **all** | 52 | 90.4% (47/52) | 91.3% (42/46) | 98.1% (51/52) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 2127.277 ms |
| p95 latency | 3686.228 ms |
| Slower than 4 s (target of 06) | 1.9% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (5)

| Case | Category | Input | Expected | Actual |
|---|---|---|---|---|
| `W-08` | normal | Segunda à noite e quarta à noite não posso. (2026-11-12) | 2026-11-16 20:00-08:00 ; 2026-11-18 20:00-08:00 | 2026-11-12..2026-12-31 [MON,WED] 20:00-08:00 |
| `W-31` | normal | Na sexta não posso depois das 19h. (2026-10-26) | 2026-10-30 19:00-23:59 | 2026-10-30..2026-10-31 19:00-00:00 |
| `W-32` | normal | Amanhã não posso a partir das 17h. (2027-01-20) | 2027-01-21 17:00-23:59 | 2027-01-21..2027-01-22 17:00-00:00 |
| `W-33` | normal | Às terças não posso a partir das 21h. (2026-11-12) | 2026-11-12..2026-12-31 [TUE] 21:00-23:59 | 2026-11-12..2026-12-31 [TUE] 21:00-00:00 |
| `W-37` | normal | Não posso às sextas à noite até ao fim do mês. (2027-01-20) | 2027-01-20..2027-01-31 [FRI] 20:00-08:00 | 2027-01-21..2027-01-31 [FRI] 20:00-08:00 |

## Prompt v1, the 52 cases, run 2 of 3

- **Dataset:** 52 cases; commit `1c6c36aa08c9f68b5d99741e87a1c716b2874677`; SHA-256 `62b8181150120a5dc9af01342800dc7740831d269957d46efee8e97b8aee2759`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v1, run 2 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00026 USD on average over 52 calls (0.0136 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 90.0% (36/40) | yes |
| Dates right (normal cases) | ≥ 95% | 95.0% (38/40) | yes |
| Right number of periods (all cases) | ≥ 95% | 98.1% (51/52) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (4/4) | yes |
| p95 latency | < 4 s | 4521.102 ms | no |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 40 | 90.0% (36/40) | 95.0% (38/40) | 97.5% (39/40) |
| difficult | 8 | 100.0% (8/8) | 100.0% (6/6) | 100.0% (8/8) |
| adverse | 4 | 100.0% (4/4) | n/a (no expected periods) | 100.0% (4/4) |
| **all** | 52 | 92.3% (48/52) | 95.7% (44/46) | 98.1% (51/52) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 2093.403 ms |
| p95 latency | 4521.102 ms |
| Slower than 4 s (target of 06) | 7.7% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (4)

| Case | Category | Input | Expected | Actual |
|---|---|---|---|---|
| `W-08` | normal | Segunda à noite e quarta à noite não posso. (2026-11-12) | 2026-11-16 20:00-08:00 ; 2026-11-18 20:00-08:00 | 2026-11-12..2026-12-31 [MON,WED] 20:00-08:00 |
| `W-31` | normal | Na sexta não posso depois das 19h. (2026-10-26) | 2026-10-30 19:00-23:59 | 2026-10-30 19:00-00:00 |
| `W-32` | normal | Amanhã não posso a partir das 17h. (2027-01-20) | 2027-01-21 17:00-23:59 | 2027-01-21..2027-01-22 17:00-00:00 |
| `W-33` | normal | Às terças não posso a partir das 21h. (2026-11-12) | 2026-11-12..2026-12-31 [TUE] 21:00-23:59 | 2026-11-12..2026-12-31 [TUE] 21:00-00:00 |

## Prompt v1, the 52 cases, run 3 of 3

- **Dataset:** 52 cases; commit `1c6c36aa08c9f68b5d99741e87a1c716b2874677`; SHA-256 `62b8181150120a5dc9af01342800dc7740831d269957d46efee8e97b8aee2759`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v1, run 3 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00026 USD on average over 52 calls (0.0134 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 92.5% (37/40) | yes |
| Dates right (normal cases) | ≥ 95% | 97.5% (39/40) | yes |
| Right number of periods (all cases) | ≥ 95% | 100.0% (52/52) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (4/4) | yes |
| p95 latency | < 4 s | 3931.161 ms | yes |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 40 | 92.5% (37/40) | 97.5% (39/40) | 100.0% (40/40) |
| difficult | 8 | 100.0% (8/8) | 100.0% (6/6) | 100.0% (8/8) |
| adverse | 4 | 100.0% (4/4) | n/a (no expected periods) | 100.0% (4/4) |
| **all** | 52 | 94.2% (49/52) | 97.8% (45/46) | 100.0% (52/52) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 2159.162 ms |
| p95 latency | 3931.161 ms |
| Slower than 4 s (target of 06) | 3.8% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (3)

| Case | Category | Input | Expected | Actual |
|---|---|---|---|---|
| `W-31` | normal | Na sexta não posso depois das 19h. (2026-10-26) | 2026-10-30 19:00-23:59 | 2026-10-30 19:00-00:00 |
| `W-33` | normal | Às terças não posso a partir das 21h. (2026-11-12) | 2026-11-12..2026-12-31 [TUE] 21:00-23:59 | 2026-11-12..2026-12-31 [TUE] 21:00-00:00 |
| `W-37` | normal | Não posso às sextas à noite até ao fim do mês. (2027-01-20) | 2027-01-20..2027-01-31 [FRI] 20:00-08:00 | 2027-01-21..2027-01-31 [FRI] 20:00-08:00 |

## Prompt v2, the 52 cases, run 1 of 3 (headline)

- **Dataset:** 52 cases; commit `1c6c36aa08c9f68b5d99741e87a1c716b2874677`; SHA-256 `62b8181150120a5dc9af01342800dc7740831d269957d46efee8e97b8aee2759`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v2, run 1 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00026 USD on average over 52 calls (0.0136 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 97.5% (39/40) | yes |
| Dates right (normal cases) | ≥ 95% | 97.5% (39/40) | yes |
| Right number of periods (all cases) | ≥ 95% | 98.1% (51/52) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (4/4) | yes |
| p95 latency | < 4 s | 3007.031 ms | yes |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 40 | 97.5% (39/40) | 97.5% (39/40) | 97.5% (39/40) |
| difficult | 8 | 100.0% (8/8) | 100.0% (6/6) | 100.0% (8/8) |
| adverse | 4 | 100.0% (4/4) | n/a (no expected periods) | 100.0% (4/4) |
| **all** | 52 | 98.1% (51/52) | 97.8% (45/46) | 98.1% (51/52) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 1998.129 ms |
| p95 latency | 3007.031 ms |
| Slower than 4 s (target of 06) | 1.9% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (1)

| Case | Category | Input | Expected | Actual |
|---|---|---|---|---|
| `W-08` | normal | Segunda à noite e quarta à noite não posso. (2026-11-12) | 2026-11-16 20:00-08:00 ; 2026-11-18 20:00-08:00 | 2026-11-12..2026-12-31 [MON,WED] 20:00-08:00 |

## Prompt v2, the 52 cases, run 2 of 3

- **Dataset:** 52 cases; commit `1c6c36aa08c9f68b5d99741e87a1c716b2874677`; SHA-256 `62b8181150120a5dc9af01342800dc7740831d269957d46efee8e97b8aee2759`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v2, run 2 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00023 USD on average over 52 calls (0.0122 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 100.0% (40/40) | yes |
| Dates right (normal cases) | ≥ 95% | 100.0% (40/40) | yes |
| Right number of periods (all cases) | ≥ 95% | 100.0% (52/52) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (4/4) | yes |
| p95 latency | < 4 s | 3695.653 ms | yes |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 40 | 100.0% (40/40) | 100.0% (40/40) | 100.0% (40/40) |
| difficult | 8 | 100.0% (8/8) | 100.0% (6/6) | 100.0% (8/8) |
| adverse | 4 | 100.0% (4/4) | n/a (no expected periods) | 100.0% (4/4) |
| **all** | 52 | 100.0% (52/52) | 100.0% (46/46) | 100.0% (52/52) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 1868.068 ms |
| p95 latency | 3695.653 ms |
| Slower than 4 s (target of 06) | 3.8% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (0)

## Prompt v2, the 52 cases, run 3 of 3

- **Dataset:** 52 cases; commit `1c6c36aa08c9f68b5d99741e87a1c716b2874677`; SHA-256 `62b8181150120a5dc9af01342800dc7740831d269957d46efee8e97b8aee2759`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v2, run 3 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00023 USD on average over 52 calls (0.0122 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 97.5% (39/40) | yes |
| Dates right (normal cases) | ≥ 95% | 97.5% (39/40) | yes |
| Right number of periods (all cases) | ≥ 95% | 98.1% (51/52) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (4/4) | yes |
| p95 latency | < 4 s | 3309.025 ms | yes |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 40 | 97.5% (39/40) | 97.5% (39/40) | 97.5% (39/40) |
| difficult | 8 | 100.0% (8/8) | 100.0% (6/6) | 100.0% (8/8) |
| adverse | 4 | 100.0% (4/4) | n/a (no expected periods) | 100.0% (4/4) |
| **all** | 52 | 98.1% (51/52) | 97.8% (45/46) | 98.1% (51/52) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 1894.558 ms |
| p95 latency | 3309.025 ms |
| Slower than 4 s (target of 06) | 3.8% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (1)

| Case | Category | Input | Expected | Actual |
|---|---|---|---|---|
| `W-08` | normal | Segunda à noite e quarta à noite não posso. (2026-11-12) | 2026-11-16 20:00-08:00 ; 2026-11-18 20:00-08:00 | 2026-11-12..2026-12-31 [MON,WED] 20:00-08:00 |

## Prompt v2, the 20 cases, run 1 of 3 (headline)

- **Dataset:** 20 cases; commit `415b8be70dd2aff948bdd21cfc0a44d44d053d7b`; SHA-256 `e2b3a7c17652ec8c6d3a41204ac0943a172184cbeb1874ebd67c3665d2552f81`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v2, run 1 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00029 USD on average over 20 calls (0.0059 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 100.0% (16/16) | yes |
| Dates right (normal cases) | ≥ 95% | 100.0% (16/16) | yes |
| Right number of periods (all cases) | ≥ 95% | 100.0% (20/20) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (1/1) | yes |
| p95 latency | < 4 s | 3292.478 ms | yes |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 16 | 100.0% (16/16) | 100.0% (16/16) | 100.0% (16/16) |
| difficult | 3 | 100.0% (3/3) | 100.0% (2/2) | 100.0% (3/3) |
| adverse | 1 | 100.0% (1/1) | n/a (no expected periods) | 100.0% (1/1) |
| **all** | 20 | 100.0% (20/20) | 100.0% (18/18) | 100.0% (20/20) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 2328.777 ms |
| p95 latency | 3292.478 ms |
| Slower than 4 s (target of 06) | 0.0% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (0)

## Prompt v2, the 20 cases, run 2 of 3

- **Dataset:** 20 cases; commit `415b8be70dd2aff948bdd21cfc0a44d44d053d7b`; SHA-256 `e2b3a7c17652ec8c6d3a41204ac0943a172184cbeb1874ebd67c3665d2552f81`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v2, run 2 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00026 USD on average over 20 calls (0.0053 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 100.0% (16/16) | yes |
| Dates right (normal cases) | ≥ 95% | 100.0% (16/16) | yes |
| Right number of periods (all cases) | ≥ 95% | 100.0% (20/20) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (1/1) | yes |
| p95 latency | < 4 s | 3056.965 ms | yes |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 16 | 100.0% (16/16) | 100.0% (16/16) | 100.0% (16/16) |
| difficult | 3 | 100.0% (3/3) | 100.0% (2/2) | 100.0% (3/3) |
| adverse | 1 | 100.0% (1/1) | n/a (no expected periods) | 100.0% (1/1) |
| **all** | 20 | 100.0% (20/20) | 100.0% (18/18) | 100.0% (20/20) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 2221.835 ms |
| p95 latency | 3056.965 ms |
| Slower than 4 s (target of 06) | 0.0% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (0)

## Prompt v2, the 20 cases, run 3 of 3

- **Dataset:** 20 cases; commit `415b8be70dd2aff948bdd21cfc0a44d44d053d7b`; SHA-256 `e2b3a7c17652ec8c6d3a41204ac0943a172184cbeb1874ebd67c3665d2552f81`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v2, run 3 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00027 USD on average over 20 calls (0.0053 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 100.0% (16/16) | yes |
| Dates right (normal cases) | ≥ 95% | 100.0% (16/16) | yes |
| Right number of periods (all cases) | ≥ 95% | 100.0% (20/20) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (1/1) | yes |
| p95 latency | < 4 s | 3284.715 ms | yes |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 16 | 100.0% (16/16) | 100.0% (16/16) | 100.0% (16/16) |
| difficult | 3 | 100.0% (3/3) | 100.0% (2/2) | 100.0% (3/3) |
| adverse | 1 | 100.0% (1/1) | n/a (no expected periods) | 100.0% (1/1) |
| **all** | 20 | 100.0% (20/20) | 100.0% (18/18) | 100.0% (20/20) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 2209.926 ms |
| p95 latency | 3284.715 ms |
| Slower than 4 s (target of 06) | 5.0% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (0)

## Prompt v2, the 60 cases, run 1 of 3 (headline)

- **Dataset:** 60 cases; commit `70e2005a743b408dea80c542a603cb4395b0427d`; SHA-256 `658cc60c8b2fc3dba019be25bec4ec375682f2ba832abfb8eb390bfa4d808ee3`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v2, run 1 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00024 USD on average over 58 calls (0.0138 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 97.1% (34/35) | yes |
| Dates right (normal cases) | ≥ 95% | 97.1% (34/35) | yes |
| Right number of periods (all cases) | ≥ 95% | 98.3% (59/60) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (10/10) | yes |
| p95 latency | < 4 s | 2976.580 ms | yes |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 35 | 97.1% (34/35) | 97.1% (34/35) | 97.1% (34/35) |
| difficult | 15 | 100.0% (15/15) | 100.0% (13/13) | 100.0% (15/15) |
| adverse | 10 | 100.0% (10/10) | n/a (no expected periods) | 100.0% (10/10) |
| **all** | 60 | 98.3% (59/60) | 97.9% (47/48) | 98.3% (59/60) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 1762.767 ms |
| p95 latency | 2976.580 ms |
| Slower than 4 s (target of 06) | 0.0% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (1)

| Case | Category | Input | Expected | Actual |
|---|---|---|---|---|
| `N-28` | normal | fim de semana de 21 e 22 não posso (2026-11-12) | 2026-11-21..2026-11-22 | 2026-11-21 ; 2026-11-22 |

## Prompt v2, the 60 cases, run 2 of 3

- **Dataset:** 60 cases; commit `70e2005a743b408dea80c542a603cb4395b0427d`; SHA-256 `658cc60c8b2fc3dba019be25bec4ec375682f2ba832abfb8eb390bfa4d808ee3`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v2, run 2 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00021 USD on average over 58 calls (0.0122 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 97.1% (34/35) | yes |
| Dates right (normal cases) | ≥ 95% | 97.1% (34/35) | yes |
| Right number of periods (all cases) | ≥ 95% | 98.3% (59/60) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (10/10) | yes |
| p95 latency | < 4 s | 2582.965 ms | yes |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 35 | 97.1% (34/35) | 97.1% (34/35) | 97.1% (34/35) |
| difficult | 15 | 100.0% (15/15) | 100.0% (13/13) | 100.0% (15/15) |
| adverse | 10 | 100.0% (10/10) | n/a (no expected periods) | 100.0% (10/10) |
| **all** | 60 | 98.3% (59/60) | 97.9% (47/48) | 98.3% (59/60) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 1733.643 ms |
| p95 latency | 2582.965 ms |
| Slower than 4 s (target of 06) | 0.0% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (1)

| Case | Category | Input | Expected | Actual |
|---|---|---|---|---|
| `N-28` | normal | fim de semana de 21 e 22 não posso (2026-11-12) | 2026-11-21..2026-11-22 | 2026-11-21 ; 2026-11-22 |

## Prompt v2, the 60 cases, run 3 of 3

- **Dataset:** 60 cases; commit `70e2005a743b408dea80c542a603cb4395b0427d`; SHA-256 `658cc60c8b2fc3dba019be25bec4ec375682f2ba832abfb8eb390bfa4d808ee3`.
- **Extractor:** Claude Haiku via the Claude Code CLI, prompt v2, run 3 of 3; model reported: claude-haiku-5-5.
- **Latency:** Time of one extract call, in ms: it starts the Claude Code CLI as a new process and waits for the hosted model over the network, as the product would (request to proposal).
- **Cost per message:** 0.00021 USD on average over 58 calls (0.0122 USD in total), as estimated by the CLI.

### Measures against the targets of 06 · Responsible AI Opportunity Assessment

| Measure | Target | Result | Met |
|---|---|---|---|
| Periods exactly right (normal cases) | ≥ 85% | 94.3% (33/35) | yes |
| Dates right (normal cases) | ≥ 95% | 94.3% (33/35) | no |
| Right number of periods (all cases) | ≥ 95% | 98.3% (59/60) | yes |
| Adverse handled (adverse cases) | 100% | 100.0% (10/10) | yes |
| p95 latency | < 4 s | 2532.491 ms | yes |

### Per category

| Category | Cases | Exact | Dates right | Right number |
|---|---|---|---|---|
| normal | 35 | 94.3% (33/35) | 94.3% (33/35) | 97.1% (34/35) |
| difficult | 15 | 100.0% (15/15) | 100.0% (13/13) | 100.0% (15/15) |
| adverse | 10 | 100.0% (10/10) | n/a (no expected periods) | 100.0% (10/10) |
| **all** | 60 | 96.7% (58/60) | 95.8% (46/48) | 98.3% (59/60) |

Dates right is counted over the cases that expect at least one period.

### Calls

| Measure | Value |
|---|---|
| p50 latency | 1745.989 ms |
| p95 latency | 2532.491 ms |
| Slower than 4 s (target of 06) | 0.0% |
| Slower than 10 s (the product's timeout, ADR 0016) | 0.0% |
| Calls with no valid structured output | 0 |
| Timeouts | 0 |
| Errors (process, no token) | 0 |
| Reasons | - |

### Cases not exactly right (2)

| Case | Category | Input | Expected | Actual |
|---|---|---|---|---|
| `N-11` | normal | às terças à noite não posso até ao fim do ano (2026-10-26) | 2026-10-26..2026-12-31 [TUE] 20:00-08:00 | 2026-10-26..2026-12-29 [TUE] 20:00-08:00 |
| `N-28` | normal | fim de semana de 21 e 22 não posso (2026-11-12) | 2026-11-21..2026-11-22 | 2026-11-21 ; 2026-11-22 |
