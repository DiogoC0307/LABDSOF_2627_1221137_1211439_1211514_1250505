# End-to-end test (SCRUM-100)

The principal journey runs in a browser (Playwright, Chromium) against the Docker Compose stack, with synthetic data only. The test cases are in [`docs/testing/test-strategy.md`](../docs/testing/test-strategy.md) (`TC-SCRUM-100-nn`).

| Test case | What it checks | State |
|---|---|---|
| TC-SCRUM-100-01 | The supervisor takes the first week from next week with no shifts and adds a Saturday shift for a crew member. They assign the member that "who can come" offers (checked by `elegibilidade-worker`) and publish. The week becomes *Published* | Runs |
| TC-SCRUM-100-02 | The member is told "Schedule published", "You are on 1 shift" | Runs |
| TC-SCRUM-100-03 | The member opens the published week and their Saturday shift: it is in the column of the right Saturday (worked out in Lisbon time by the test), and the panel shows that day and the role *Crew member*, with the member's own "I'm coming" and "I can't come". The member's name is not checked, since the PWA loads the names for supervisors only | Runs |
| TC-SCRUM-100-04 | The member opens their shift and taps "I can't come": the answer is `202`, the slot is open again, and the shift shows 0 of 1 | Runs |
| TC-SCRUM-100-05 | The colleague of this run, free and qualified (checked by `elegibilidade-worker`), is asked "Can you cover a shift?" and taps Accept: "You are covering this shift." | Runs |
| TC-SCRUM-100-06 | The supervisor opens the shift: the colleague is on it, the member is not | Runs |

## Run it locally

```bash
docker compose up -d --build --wait          # from the repository root: the stack with its seeded users, AI off
cd e2e
npm ci
npx playwright install chromium              # once; in CI with --with-deps
npx playwright test                          # E2E_BASE_URL defaults to http://localhost:8000
npx playwright show-report                   # the HTML report; the trace of a failed test is in it
```

## Rules the test keeps

- **Lisbon time:** the browser uses `timezoneId: 'Europe/Lisbon'` and `locale: 'pt-PT'`, and the CI job sets `TZ=Europe/Lisbon`. "Next week", Saturday and night shifts must not change with the zone of the machine, and the CI runner is in UTC.
- **No fixed waits:** the worker's answers are awaited with `expect.poll` or `toPass` and an explicit timeout (60 s, as long as the PWA itself follows a publication). `waitForTimeout` is not used.
- **Isolated data:** each run registers its own member and colleague, `E2E Member <GITHUB_RUN_ID>` and `E2E Colleague <GITHUB_RUN_ID>` (`local-<time>` outside CI), and publishes the first week from next week that has no shifts and no draft saved on the server (SCRUM-170). On a new database this is next week. A run stopped halfway, or a second run on the same database, therefore does not reuse the first run's data. The colleague is new, so the only request to cover they get is this run's.
- **Under 5 minutes:** `globalTimeout` is 5 minutes. On Compose the run takes about 9 s with the worker up.
- **In CI:** the `e2e` job of `build.yml` runs `npx playwright test` with no `continue-on-error`, so a failed test fails the job and the Build. The HTML report, with the trace and a screenshot of a failed test, is uploaded as the artefact `e2e-report` on every run (`if: always()`); when the job fails, the Compose logs too (`e2e-compose-logs`).
- **No retries**, and the service worker is blocked, so the PWA's cache never serves an app from an earlier stack.
- **It fails when the worker is down:** with `elegibilidade-worker` stopped, "who can come" never offers the member, and TC-SCRUM-100-01 fails after 60 s; the report keeps the trace and a screenshot ("Couldn't check who can come."). With the worker stopped after the member says they can't come, nobody is checked for the cover, the colleague is never asked, and TC-SCRUM-100-05 fails after 60 s.
