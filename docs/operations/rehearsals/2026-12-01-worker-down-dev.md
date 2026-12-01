# Rehearsal: worker down (SCRUM-98), dev on k3s, 2026-12-01

The runbook scenario [Worker down](../deployment-and-operations.md#worker-down) was run once on the cluster, in `escala-dev`. The first run was on Docker Compose on 2026-11-28 ([record](2026-11-28-worker-down.md)).

- **Who:** Diogo Pereira, by hand: the PWA in a browser and `sudo k3s kubectl` on the VM. Claude Code wrote the step-by-step from the runbook and this record.
- **Environment:** `escala-dev` on the k3s VM. The PWA was at https://escala-dev.duckdns.org and the dashboard in Grafana at https://escala-grafana.duckdns.org. Argo CD autosync was off on `escala-dev`, and there was no sync during the demo.
- **Data:** synthetic only. The users are the seeded *Synthetic Supervisor* and *Synthetic Member*. The week was 21 – 27 December 2026 ("In 3 weeks"), with a shift on Saturday 26 December, 08:00 – 20:00, needing a Crew chief, a Driver and a Crew member.
- **Evidence:** the SCRUM-98 Jira comment of 2026-12-01 and the screenshots below.

Times are UTC. "Gauge" is `escala_checks_waiting{purpose}` on `escala-api` (`ASSIGNMENT` / `CANDIDATE` / `EXTRACTION`), as shown by the panel *Checks waiting for the worker* of *Escala - operations*.

## Step log

| Time (UTC) | Step | Command or action | Result |
|---|---|---|---|
| 13:58 | Before | `sudo k3s kubectl -n argocd get application escala-dev -o jsonpath='{.spec.syncPolicy}'`; `… -n escala-dev get deployment elegibilidade-worker -o jsonpath='{.spec.replicas}'`; `… get pods -l app=elegibilidade-worker`; `… exec deploy/rabbitmq -- rabbitmqctl list_queues -q name messages consumers` | Autosync off on `escala-dev`. Worker 1 replica, pod 1/1. Worker queues empty, every DLQ 0. Gauge 0 / 0 / 0 |
| 14:02:07 | **Stop the worker** | `sudo k3s kubectl -n escala-dev scale deployment/elegibilidade-worker --replicas=0` | Scaled to 0 |
| ~14:03 | "Who can come" | Supervisor, week 21 – 27 December: the Saturday shift with Crew chief, Driver and Crew member; *Check again* on Crew chief | "Couldn't check who can come." with *Check again* ([01](2026-12-01-worker-down-dev/01-who-can-come-failed.png)). Gauge `CANDIDATE` 2 from 14:03 |
| ~14:05 | Publish the week | *Publish schedule*, then *Publish* | "Still checking the members on this week. It is published when the checks finish, unless one finds a conflict; nobody has been told yet. Reload the page in a moment to see it." ([02](2026-12-01-worker-down-dev/02-publish-still-checking.png)). Gauge `ASSIGNMENT` 1 at 14:05 |
| ~14:06 | Free text, and no notification | *Synthetic Member*, When I can't, In my own words: a synthetic text, *Send*; then the bell | "This is taking too long. Your text is still here; use the form above." The bell has no "Schedule published" for 21 – 27 December ([03](2026-12-01-worker-down-dev/03-free-text-fallback-no-notification.png)) |
| 14:02–14:08 | Nothing applied | `rabbitmqctl list_queues` as before | `worker.avaliacao-pedida` 3 messages, 0 consumers; `worker.extracao-pedida` 1 message, 0 consumers; every DLQ 0 |
| ~14:07 | Dashboard | Grafana, *Escala - operations*, panel *Checks waiting for the worker*, last 15 min | `CANDIDATE` at 2 since 14:03, `ASSIGNMENT` at 1 since 14:05, `EXTRACTION` 0 ([04](2026-12-01-worker-down-dev/04-grafana-waiting-grows.png)) |
| 14:08:01 | **Start the worker** | `sudo k3s kubectl -n escala-dev scale deployment/elegibilidade-worker --replicas=1` (the count saved before), then `… rollout status deployment/elegibilidade-worker` | Scaled back to 1 |
| 14:09:13 | Worker ready | `rollout status` | Pod ready 72 s after the scale-up |
| 14:09:52 | Recovered | `rabbitmqctl list_queues` as before | Both worker queues 0 messages, 1 consumer each; every DLQ 0 |
| ~14:10 | Dashboard | The same panel | Every line back to 0 ([05](2026-12-01-worker-down-dev/05-grafana-waiting-drains.png)) |
| ~14:13 | What the supervisor sees | Supervisor: reload, the week 21 – 27 December | The week shows **Published** ([06](2026-12-01-worker-down-dev/06-week-published.png)) |
| ~14:14 | Member notified | *Synthetic Member*: reload, the bell | "Schedule published · 21 – 27 December 2026 is ready. You are on 1 shift." ([07](2026-12-01-worker-down-dev/07-member-notified.png)) |
| After 14:08 | Argo CD | The Application `escala-dev` | *Degraded* for a few minutes after the scale-up, because of the HPA, then *Healthy*. No sync was run |

## Result

The rehearsal passed.

- **With the worker at 0 replicas (RNF04):**
  - The API kept answering, and nothing was applied or notified.
  - "Who can come" failed with *Check again*, the week stayed *still checking*, and the free text fell back to the form.
  - The requests waited in `worker.avaliacao-pedida` (3) and `worker.extracao-pedida` (1).
- **When the worker returned:**
  - The pod was ready 72 s after the scale-up.
  - The queues were drained 39 s after that (1 min 51 s after the scale-up).
  - The week was published, the member was notified, and no message went to a DLQ.
- **The dashboard:** the panel showed the waiting checks growing and draining.
- **Timings:**
  - The worker was at 0 replicas for 5 min 54 s (14:02:07 – 14:08:01), and unavailable for 7 min 6 s until the pod was ready.
  - On Compose, everything completed 9 s after the start. Here the JVM start of the worker added about a minute.

## Seen during the rehearsal

- **Argo CD:** it showed `escala-dev` *Degraded* for a few minutes after the scale-up, because of the HPA, then *Healthy* on its own. No sync was needed. Autosync was off, so the scale to 0 was not reverted.
- **Layout:** as on Compose, the start of the "Still checking…" note is cut off on the left edge of the supervisor's week view ([02](2026-12-01-worker-down-dev/02-publish-still-checking.png)). This is a layout matter for the design owner. It was not changed here.
- **`EXTRACTION` stayed at 0 on the panel:** most likely, the PWA discarded the free-text message after 10 s, before a scrape counted it. The request still waited in `worker.extracao-pedida` (1 message) until the worker returned.
- **The panel sums the three environments:** its query has no namespace filter. The values seen match the requests made in dev.
