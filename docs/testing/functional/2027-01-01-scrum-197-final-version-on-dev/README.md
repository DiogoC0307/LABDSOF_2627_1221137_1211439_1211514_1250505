# The version of the release on dev: journeys 1 to 5, step 6.21 and the app in Portuguese (SCRUM-197)

- **Date:** 2027-01-01, 10:40 to 11:23 UTC.
- **Version:** `main` at `569da354`, on dev since 10:40:41 UTC of the same day.
- **Who:** Claude Code, for Diogo Pereira, driving the app with Playwright. No person did these steps by hand.
- **Where:** `https://escala-dev.duckdns.org`, with the model of dev turned on.
- **Browser and device:** Chromium on Windows 11, headless. Members at 360 px, supervisor and admin at 1280 px. The pages in Portuguese at 320 and 360 px. No real phone was used.
- **Data:** synthetic only. The week of 17 to 23 May 2027, which had never been published, and the week after it for journey 5.

## Result

**All passed. dev runs the code of the release, and the two changes that entered last, #211 and #213, work on it.**

| Part | Result |
|---|---|
| Sync of `escala-dev` | Synced, and Healthy 90 s after it |
| `/api/actuator/health/readiness` for five minutes | `200` in 58 readings out of 58, no restarts |
| Journeys 1 to 5 of the [checklist](../../../releases/qa-checklist.md) | Pass, 34 of 34 steps of the script |
| 6.21 Assign someone directly, with a slow network | Pass, 8 of 8 steps, after the real 30 minutes |
| The pages that #213 changed, in Portuguese | Pass, 7 of 7 steps, nothing cut at 320 and 360 px |

## The Sync

- It started at 10:40:36 and the API answered `502` until it came back, between 10:41:08 and 10:41:24. So it was away for less than 50 s. dev has one copy of each service.
- Only the web changed since `0851499`, which dev ran before: #211 and #213. The three services got new images all the same.

## Journeys 1 to 5

- **The journey of the cover:** the question was in the bell of a colleague 3 s after "I can't come", and one tap accepted it.
- **The free text:** "Não posso na quinta-feira, dia 27 de maio de 2027" was read as Thursday 27 May, all day, in 4.3 s ([01](01-free-text-360.png)). It was saved after "Yes, save it", and both dates were removed at the end.
- **The first try stopped at 2.2, because of the week that was chosen.** The week of 26 April to 2 May had been published and emptied on 2026-12-30. The app says "Schedule published" only the first time that a week is published. After that it tells each member about the shifts they were added to, and it did. The five journeys were done again from the start in a week that had never been published.

## 6.21 with a slow network

The browser held every answer of the API for 3 s. The supervisor was at 360 px.

| Step | What was seen |
|---|---|
| The bell, 30.9 minutes after "I can't come" | "Nobody has covered yet", with "Assign directly" |
| The list of members | There after 7.2 s, with 18 members. It was asked for once |
| "Assign" with nobody chosen | The error is in sight, and not above the top of the window |
| A member, and no reason | "Write a reason." Nothing is assigned |
| The network goes away on "Assign" | "Could not assign. There is no network. Check it, then try again." The member and the reason are still there ([02](02-no-network-360.png) shows the reason) |
| "Assign" again | After 3.4 s: "Accept Crew B was assigned, and was told with your reason." |
| The shift, and the bell of the member | "Exceptional" with the reason, and "You were assigned to a shift" with the same reason |

## In Portuguese

Nothing is cut at 320 or 360 px, and the page never moves sideways:

- The bar of the admin, with its five words: "Escala", "Quando não posso", "Horas extra", "Membros" and "Definições".
- "Definições", with the approval turned on and not saved ([04](04-settings-in-portuguese-360.png)). The settings were the same before and after.
- "When I can't" in English says "Write it in Portuguese." In Portuguese that line is not there.
- The shift that was assigned directly says "Atribuição direta" and the reason ([03](03-assigned-directly-in-portuguese-360.png)).
- "Editar horas e vagas" and "Adicionar turno" with the three roles, both closed with no change.

This step failed once, at 10:50, because the script looked for the shift of 6.21 before it existed. It passed at 11:21.

## What this does not prove

- No person and no real phone.
- The rest of the checklist was not repeated on dev with this commit. It was last done on 2026-12-30, before #211 and #213: 47 of its 51 steps [on dev](../2026-12-30-scrum-198-checklist-on-dev/README.md), and [on Docker Compose](../2026-12-30-scrum-198-final-main/README.md) with the newer steps.
- It is the last commit of `main` with code. #200 and #198 enter after it, so the five journeys are done once more on the last commit before the cut.
- The fire risk had a warning during the test ("IPMA last updated this 22 h ago"), because IPMA had published no file on 1 January by then. The app did what ADR 0013 says.
