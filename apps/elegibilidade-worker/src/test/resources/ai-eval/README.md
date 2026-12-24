# Evaluation dataset: unavailability in the member's own words
 
Used by **06 · Responsible AI Opportunity Assessment** (Escala). Two sets, in the same format:

| File | Cases | Use |
|---|---|---|
| `unavailability.jsonl` | 60: 35 normal, 15 difficult, 10 adverse | The baseline (SCRUM-99) and prompt v0 (SCRUM-38). **Frozen** since commit `70e2005`: it never changes, so results stay comparable |
| `unavailability-v1.jsonl` | 20 (`V-01` to `V-20`): 16 normal, 3 difficult, 1 adverse | New cases to measure prompt v1 next to v0 (SCRUM-157): v1 is written after the results of v0 on the 60 cases were known. No message is in both sets |
 
- **Origin of the 60 cases:** Drafted with Claude (Anthropic, claude.ai) on 2026-10-25 from the patterns in the team's research (F4, F5; notes B-01 to B-04) and the conventions below; the team owns it and reviews changes. **No real messages were collected or copied.**
- **Origin of the 20 new cases (SCRUM-157):** The messages were written by the PO; five of them were adjusted with the help of AI. The expected dates were calculated from the conventions below and accepted by the PO on 2026-12-24. They are synthetic too. The notes that say "proposed rule" (`V-07` to `V-10`) are conventions marked SCRUM-157 below, accepted with the cases.
- **Fields:** `id`, `category` (normal / difficult / adverse), `input` (European Portuguese), `referenceDate` ("today" for the message), `expected.periods`, optional `note`.
- **A period:** `startDate`, `endDate` (inclusive). Optional `weekdays` (MON…SUN) for repeating patterns within the range. Optional `startTime`/`endTime`, applied to every day in the range. A window that ends before it starts crosses midnight. Without times, the whole day is unavailable.
- **Empty `periods`:** nothing usable was found, so the form is shown. This covers vague messages, messages about when the member CAN serve, messages about someone else, prompt injection, dates in the past or more than 6 months ahead, empty input and input longer than 500 characters.
## Conventions (configurable per corps in the product; fixed here)
 
| Expression | Reading |
|---|---|
| "manhã" (morning) | 08:00–14:00 |
| "tarde" (afternoon) | 14:00–20:00 |
| "noite" (night) | 20:00–08:00 |
| "fds" / "fim de semana" (weekend) | the coming Saturday and Sunday |
| "esta semana" (this week) | from the reference date to Sunday |
| "próxima semana" (next week) | Monday to Sunday of the following week |
| A weekday alone ("sexta") | its next occurrence after the reference date |
| "até dezembro" (until December) | until 30 November |
| "nos próximos N dias" (in the next N days) | starting tomorrow |
| "próximas N semanas" (the next N weeks), SCRUM-157 | starting tomorrow, N × 7 days, also when it comes with a weekday |
| "próximos N meses" (the next N months), SCRUM-157 | starting tomorrow, until the same day of the month as the reference date, N months later, also when it comes with a weekday |
| "próximos N fins de semana" (the next N weekends), SCRUM-157 | one period per weekend, Saturday to Sunday |
| A weekly pattern without one of these limits | starting on the reference date, as before |
| "próximo mês" (next month), SCRUM-157 | the next calendar month, from its first day to its last |
| "até às HH" (until HH) with no start time, SCRUM-157 | from 00:00 of that day |
 
Reference dates: 2026-10-26 (Monday), 2026-11-12 (Thursday), 2026-12-28 (Monday, for the change of year).
 
## Limitations
 
The dataset is synthetic and small. It was written by four students with AI assistance, not by firefighters, and it is in Portuguese only. Real accuracy may be lower. The 20 new cases come from one person, and only one of them is adverse.

The conventions marked SCRUM-157 were written at the same time as the 20 new cases and before any run. The cases that use them show whether the model follows the convention, not whether it generalises: `V-03` (next month), `V-07`, `V-09` and `V-10` (the next N weeks or months), `V-08` (the next N weekends) and `V-16` (until an hour). The report of the runs shows these six cases apart from the other 14.
 