# Load test

How fast Escala answers when many people use it at once (SCRUM-190), measured against RNF01 (eligibility check, p95 under 5 s) and RNF02 (saving an unavailability, under 500 ms). The results are in [docs/testing/performance](../../docs/testing/performance/2026-12-29-scrum-190-load-test.md).

It runs only on a Docker Compose stack that it starts itself. Never point it at dev, QA or prod: the team's machine is short of memory (SCRUM-174).

## Run it

You need Docker and Node.js 22 or newer. Nothing is installed in the project: [k6](https://k6.io) runs from its Docker image, `grafana/k6:1.8.3`. From the root of the repository:

```
node tools/load/run.mjs
```

It takes about 45 minutes. At the end it prints the table of the report, writes everything it measured to `tools/load/results/latest.json` (not in Git), and removes its containers and data (`docker compose down -v` of its own stack). Ctrl+C removes them too.

Close what you can before you start. Do not start another Escala stack, a build or a scan while it runs: the test waits while another Escala stack is up or the processor is busy, and repeats a run if something else worked during it. If you have to stop, `--continue` keeps the rounds that were complete.

A short try, about 4 minutes:

```
node tools/load/run.mjs --rounds 1 --seconds 20 --levels 25
```

| Option | Default | What it is |
| --- | --- | --- |
| `--levels` | `100,300,600` | People who arrive per second, one run for each |
| `--scenarios` | `week,unavailability,publish` | Which scenarios |
| `--rounds` | `3` | How many times each scenario runs at each level |
| `--seconds` | `60` | How long each run lasts |
| `--max-people` | `2000` | The most people of one kind who wait for an answer at the same time. Those who arrive above it are not started, and are counted |
| `--out` | `tools/load/results/latest.json` | Where the measurements go |
| `--continue` | off | Keeps the complete rounds of `--out` and does the others |

## What it does

1. **A stack of its own.** Compose project `escala-load`, on ports 18000 to 18673, so it does not touch a stack you already have. The settings are those of `compose.yaml`. The fire risk comes from `tools/ipma-sim`, so the real IPMA is never called, and AI is off.
2. **Synthetic people.** 225 members made through the API, "Load Member 001" to "Load Member 225": 105 are on the shifts, and 120 only say when they can't come. A full week is published for everyone to open: 21 shifts of 8 hours with 5 people each, so 105 places.
3. **A warm-up** of 40 seconds, not measured, since Java is slow in its first requests.
4. **The runs**, one scenario and one level at a time.
5. **Clean up.** Each round starts again from step 1 with an empty database.

| Scenario | Test case | What happens |
| --- | --- | --- |
| `week` | TC-SCRUM-190-21 | Members open the app: the week and the notifications are asked for together, as the PWA does |
| `unavailability` | TC-SCRUM-190-22 | Members say when they can't come (`POST /api/v1/unavailabilities`) |
| `publish` | TC-SCRUM-190-23 | Both of the above at the same time, each at the full level, while a supervisor publishes a full week every 10 seconds. Each week asks for 105 eligibility checks |

People arrive at a fixed rate, whether or not the answers are quick. So when Escala slows down, they pile up, as they would in real life.

## Where the numbers come from

- **Opening the week and saving an unavailability:** measured by k6, from sending the request to the end of the answer, through the nginx of the `web` container.
- **Eligibility check:** `escala_evaluation_latency_seconds` of `escala-api`, the metric of the Grafana dashboard. It is read before and after each run, once every check that was asked for has been answered. The metric only keeps counts by range, so the percentiles are estimated inside a range, as Grafana does.
- **Processor and memory:** the computer's just before and during each run, and `docker stats` of every container about every 5 seconds.
