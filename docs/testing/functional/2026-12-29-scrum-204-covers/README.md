# Functional test: a member who gets a shift is checked again for their other covers (SCRUM-204)

- **Date:** 2026-12-29.
- **Version:** branch `fix/SCRUM-204-recheck-cover-offers` at `9c249d0c`, which starts from `fix/SCRUM-202-publish-keeps-acceptances` at `e33d5041` (#168).
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright and calling the API.
- **Where:** Docker Compose on a laptop, with an empty database: web app, API, worker, RabbitMQ and databases. The worker's checks were the real ones (`REGRAS_V6`), with the default limits: 11 h of rest after a short shift and 40 h a week.
- **Browser and device:** Chromium 159 on Windows 11, headless, with a window of 360 px. Not a real phone.
- **Data:** synthetic only: a supervisor and three invented professional drivers (Rui Almeida, Diana Lopes and Marta Silva).

In each step, Rui and Diana are on published shifts and say "I can't come". Marta is asked to cover both. Each step has a week of its own.

## Steps and results

| # | TC | Step | Expected | Result |
|---|---|---|---|---|
| 1 | TC-SCRUM-204-01 | In the app, with the worker stopped: Marta accepts Saturday 08:00 to 16:00, then Saturday 20:00 to Sunday 04:00. The worker is started and she tries the night again | The day is hers at once. The night is not: first the check is pending, then the rest is too short | Pass: `200`; `409` "Check pending"; `409` "Not enough rest between this shift and another one." ([01](01-member-refused-360.png)) |
| 2 | TC-SCRUM-204-02 | Marta is on two shifts of 12 h that week, and is asked for two more, on Friday and on Sunday | Friday is accepted (36 h). Sunday is refused (48 h) | Pass: `200`; `409` "Check pending"; `409` "Over the weekly hours limit with this shift." |
| 3 | TC-SCRUM-204-03 | Two covers of 8 h, on Tuesday and on Thursday | Both are accepted | Pass: `200` in 63 ms; the second `200`, 665 ms after the first, with the new check in between. Marta was asked for Thursday once |
| 4 | TC-SCRUM-204-04 | With approval on, Marta accepts the two covers of step 1. In the app, the supervisor approves the day, then the night | The day is approved. The night is not, and can be rejected | Pass: `200`; `409` "Check pending"; `409` "Not enough rest between this shift and another one." ([02](02-supervisor-refused-360.png)). The request still waited, and the rejection, sent to the API, opened it again |
| 5 | TC-SCRUM-204-05 | Marta is asked for Monday 08:00 to 16:00. Then the week before is published with her on Sunday 20:00 to Monday 04:00 | Monday is refused | Pass: `409` "Check pending"; `409` "Not enough rest between this shift and another one." |
| 6 | TC-SCRUM-204-05 | Marta is asked for Saturday 20:00 to Sunday 04:00. Then she swaps her Wednesday shift for Saturday 08:00 to 16:00 | She is checked again without tapping Accept | Pass: 22 s after the swap her check went from `ELIGIBLE` to `INELIGIBLE` (RN07), read on `GET /api/v1/cover-requests/{id}/checks`. Accepting answered `409` with the reason |
| 7 | TC-SCRUM-204-06 | As step 1, with everyone else away that night | The supervisor is alerted once the new check refuses Marta | Pass: `COVER_ESCALATED` with `NO_CANDIDATES`, after she accepted the day and not before |
| 8 | TC-SCRUM-204-07 | Marta accepts both covers of step 1 in the same instant, in two weeks | One is accepted and the other is not | Pass both times: one `200` and one `409` "Check pending", each in under 50 ms |

The API and the worker logged no error in the whole run.

## What the app says

- **The member:** the app shows "Could not accept. Try again." and keeps the Accept button, both while the check is pending and after the refusal. The two screens are the same, so only one is here. The API sends the reason in `message`, which the app does not read on this answer.
- **The supervisor:** the app shows the reason. The line above it still says "Check: eligible.", which is a fixed text, and the Approve and Reject buttons are gone until the list is read again.

This branch does not change the app.

## Not covered here

- Two covers at the same time accepted in the same instant, and a shift that nothing announced: only in the automated test `CoverCheckedAgainIT`.
- A real phone, other widths and other browsers.
- dev, qa and prod.
