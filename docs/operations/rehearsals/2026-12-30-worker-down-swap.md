# Rehearsal: worker down during a swap (SCRUM-198), Docker Compose, 2026-12-30

The runbook scenario [Worker down](../deployment-and-operations.md#worker-down) was run once more, on Docker Compose, for what did not exist in the [rehearsal of 2026-11-28](2026-11-28-worker-down.md): swaps and covers. In the same session IPMA was turned off, and the AI was on without a login, to see the sentences of the current app.

- **Who:** Claude Code, for Diogo Pereira, driving the browser (Playwright, Chromium) and the shell. No person did these steps by hand.
- **Version:** the code of `main` at `3eec908`.
- **Stack:** Compose project `worker25`, profile `evaluation`, `AI_ENABLED=true` with no model login, `IPMA_BASE_URL=http://ipma-sim:8090`, `IPMA_SIM_RCM=4`. The images were built from that code. The stack was removed afterwards (`down -v`).
- **Data:** synthetic only, made by `tools/demo-data`. The members are *Alfa*, *Bravo*, *Charlie* and *Golf Demo*. The simulator's file is the saved IPMA file with other dates: forecast of the day before, published at 19:24:55. The risk level 4 is not a real forecast.
- **Screens:** members at 360 px, supervisor at 1280 px. The sentences "Check pending…", "This is taking too long…" and "Escala could not read your message…", and the IPMA warning, were also opened at 320 and 1280 px. Nothing scrolled sideways.

Times are UTC, which is also Lisbon time on this date. "Queue" is the number of messages and of consumers in `worker.avaliacao-pedida`.

## Step log

| Time (UTC) | Step | Command or action | Result |
|---|---|---|---|
| 22:20:33 | Before | *Synthetic Supervisor* opens Schedule | "Fire risk today: very high (4)", IPMA, 19:24, no warning. `dataAgeHours` 2.927 |
| 22:20:33 | **IPMA down** | `IPMA_SIM_MODE=unavailable`, `up -d ipma-sim`, `restart elegibilidade-worker` | 22:20:48: `rcm=4 outcome=UNAVAILABLE`. 22:20:49: the same level and time, no warning |
| 22:24:59 | **Past 3 h** | The supervisor opens Schedule | `dataAgeHours` 3.001: "IPMA last updated this 3 h ago, so it may be out of date and the risk may be higher now. The schedule is unchanged." ([01](2026-12-30-worker-down-swap/01-ipma-past-3h-1280.png)) |
| 22:24:59 | **IPMA back** | `IPMA_SIM_MODE=ok` with a file of the day, `restart elegibilidade-worker` | 22:25:17: `outcome=OK`. 22:25:19: 22:25 as the time, no warning |
| 22:25:28–22:25:37 | Set-up, worker up | The supervisor publishes 11–17 January. *Alfa* asks *Bravo* to swap Tuesday 12 for Friday 15, and says "I can't come" for Sunday 17 | *Bravo* gets "Can you swap shifts?" and *Charlie* gets "Can you cover a shift?" |
| 22:25:39 | **AI on, no login** | *Golf* writes "Synthetic test: I can't come on Saturday 23 January.", *Send* | After 1.4 s: "Escala could not read your message this time. Your text is still here. Pick the dates below." The text is still in the box ([02](2026-12-30-worker-down-swap/02-ai-could-not-read-360.png)) |
| 22:25:42 | **Stop the worker** | `docker stop` of `elegibilidade-worker` | Queue: 0 messages, 0 consumers |
| 22:25:44 | Swap | *Bravo* answers *Accept* | "Checking both shifts…" ([03](2026-12-30-worker-down-swap/03-checking-both-shifts-360.png)) |
| 22:26:04 | Swap, no answer | *Bravo* waits | After 20.6 s: "Check pending. Your shift will update when the check completes." (at [320](2026-12-30-worker-down-swap/04-check-pending-320.png), [360](2026-12-30-worker-down-swap/04-check-pending-360.png) and [1280 px](2026-12-30-worker-down-swap/04-check-pending-1280.png)). Queue: 2 messages, 0 consumers. The swap is `PENDING`, and so are its two checks |
| 22:26:06 | Cover | *Charlie* answers *Yes, I can* | At once: "You are covering this shift." ([05](2026-12-30-worker-down-swap/05-cover-accepted-360.png)). *Charlie* was checked before the worker stopped ([ADR 0021](../../adr/0021-accept-a-cover-at-once-and-withdraw-offers-when-facts-change.md)) |
| 22:26:18 | Free text | *Golf* writes "Synthetic test: I can't come on Sunday 24 January.", *Send* | After 10.5 s: "This is taking too long. Your text is still here; pick the dates below." The text is still in the box ([06](2026-12-30-worker-down-swap/06-taking-too-long-360.png)) |
| 22:26:20 | Nothing applied | *Bravo* opens the app again: the week, then the bell | *Bravo* still has Friday 15, and not Tuesday 12. The bell asks the question again, without "Check pending" ([07](2026-12-30-worker-down-swap/07-bell-opened-again-360.png)) |
| 22:26:22 | **Start the worker** | `docker start` of `elegibilidade-worker` | Started |
| 22:26:30 | Recovered | Nobody presses anything | 7.9 s after the start: both checks `ELIGIBLE`, the swap `ACCEPTED` |
| 22:28:36–22:28:41 | What the user sees | *Bravo*, *Alfa*, *Charlie* and the supervisor open the week and the bell | *Bravo* has Tuesday 12 and *Alfa* has Friday 15. Both get "Swap done" ([08](2026-12-30-worker-down-swap/08-swap-done-360.png)). *Charlie* has Sunday 17, and the supervisor gets "Shift covered". Queue: 0 messages, 1 consumer. Every DLQ 0 |

## Result

The rehearsal passed.

- **With the worker stopped (RNF04):** the swap was not applied and nobody was told that it was done. The two shifts stayed with their members, and the request waited in the queue.
- **When the worker returned:** the swap was applied in 7.9 s, with no new action from anyone, and both members were told.
- **A cover does not wait for the worker.** The colleague was checked when the question was sent, so the answer counts at once.
- **The IPMA and AI sentences** are the ones in [Degraded modes](../../architecture/technical-design.md#degraded-modes).

## Seen during the rehearsal

- **"Check pending" is only on the screen where the member accepted.** Whoever opens the bell again before the worker returns sees the same question, with *Accept* and *Decline*, as if there were no answer yet ([07](2026-12-30-worker-down-swap/07-bell-opened-again-360.png)). Pressing *Accept* a second time was not tried.
- **The screen left open keeps the sentence after the swap is done.** Two minutes later it still said "Check pending", without the buttons. The new "Swap done" notification and the shifts were right after opening the app again.
- **The dashboard does not count a waiting swap.** `escala_checks_waiting` stayed at 0 for `ASSIGNMENT` and `CANDIDATE` with two checks of the swap waiting. Look at the queue.
- Not tried: the RabbitMQ broker down, a swap that also waits for the supervisor's approval, and a person on a real phone.
