# Functional test: the whole test checklist on dev (SCRUM-198)

- **Date:** 2026-12-30, 00:02 to 00:09 UTC.
- **Version:** dev running `main` at `85b93706` (`deploy/dev` at `c097db13`). Synced on 2026-12-29 at 23:38 UTC. The version was the same at the end of the test.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** dev (`https://escala-dev.duckdns.org`), with AI on.
- **Browser and device:** Chromium on Windows 11, headless. Members at 360 px, supervisor and admin at 1280 px. Not a real phone.
- **Data:** synthetic only. *Accept Crew A*, *B* and *C*, already on dev, take the place of *Test Member A*, *B* and *C*. The week of the test is 8 to 14 March 2027 (2027-W10).
- **Checklist:** `docs/releases/qa-checklist.md` with the texts of #198.

> **ℹ️ The steps that changed after this version were repeated on `main` at `3ae7055`:** [see below](#repeated-on-main-at-3ae7055).

## Result

**The five principal journeys pass. No step failed.** The queues and Grafana (0.3, 7.1, 7.2) were not checked, so a fault that the screen does not show is not ruled out.

| Part | Steps | Pass | Fail | Not done |
|---|---|---|---|---|
| Before you start (0.1 to 0.7) | 7 | 6 | 0 | 0.3 |
| 1. Publish a week | 6 | 6 | 0 | |
| 2. See the week on the phone | 6 | 6 | 0 | |
| 3. Swap a shift | 6 | 6 | 0 | |
| 4. Cover a shift | 8 | 8 | 0 | |
| 5. Say when I can't | 5 | 5 | 0 | |
| Other checks (6.1 to 6.9) | 9 | 8 | 0 | 6.9 |
| At the end (7.1 to 7.4) | 4 | 2 | 0 | 7.1, 7.2 |
| **Total** | **51** | **47** | **0** | **4** |

Every text of the checklist that the test looked for was on the screen as written. No page scrolled sideways. During the steps the API answered no error, except the known `404` of `GET /api/v1/schedule-drafts/{week}` when a week has no draft.

Of the 47, two were not done as written: 0.6 and 0.7, below.

## How some steps were done

| # | How |
|---|---|
| 0.6, 0.7 | No new member was registered, because the app cannot delete one. The three members were in the list, and *Accept Crew A* was opened and saved again with no change |
| 1.6 | "Published" 2.5 s after the tap ([01](01-week-published-1280.png)) |
| 2.3 | With a tap on the notification, which opens that week ([02](02-my-shifts-360.png)) |
| 3.4 | "Checking both shifts…", then "Swap done." ([03](03-swap-done-360.png)) |
| 4.3, 4.4 | The question was in the bell less than 10 s after "I can't come". "You are covering this shift." 0.4 s after the tap ([04](04-cover-accepted-360.png)) |
| 5.2, 5.3 | The AI read the date, and it was saved ([05](05-ai-proposal-360.png)) |
| 6.3, 6.4 | *Accept Crew C* waited for the supervisor, who approved ([06](06-cover-approved-1280.png)) |
| 6.6, 6.7 | A call-out of 1 h, approved ([08](08-extra-hours-approved-360.png)) |
| 6.8 | "Covers given" went from 3 to 5, with the two covers of this test |
| 7.3 | Read in Argo CD, not with `kubectl`: no container restarted since the Sync. The two databases restarted once, on 2026-12-17 |

## Three messages to the AI

"Time" is from *Send* to the answer on the screen. The three answers came from the model.

| Sent (UTC) | Message | Answer | Time | Right? |
|---|---|---|---|---|
| 00:06:44 | "Não posso na quinta-feira, dia 18 de março de 2027" | Thursday 18 March, all day | 5.4 s | Yes |
| 00:07:09 | "quinta à noite não posso" | Friday 1 January, 20:00 to 08:00 the next day | 3.3 s | **No.** It is Thursday 31 December |
| 00:07:14 | "Não consigo ir no fim de semana de 13 e 14 de março" | 13 to 14 March, all day | 4.3 s | Yes |

Only the first was saved. The second was sent once and not repeated. Neither a capture nor the body of its answer was kept.

## What was found

| Severity | What | To repeat |
|---|---|---|
| Medium with AI on, none with AI off (prod) | "quinta" (Thursday) came back as a Friday. The answer was marked as the model's, and in the code neither the worker nor the page changes the date, so the model is the likely cause. The app shows the date and asks "Is this right?", and nothing is saved before "Yes, save it". A member who confirms without reading marks the wrong night | On Wednesday 30 December, send "quinta à noite não posso". It may not happen every time |
| Low, already known, corrected in #195 | Who accepted a cover still sees "Yes, I can" on that request after the page is loaded again ([07](07-left-yes-i-can-after-reload-360.png), the request of Sunday 14 March). According to the code, a second tap changes nothing | Accept a cover with the approval off, load the page again and open the bell |

## Repeated on `main` at `3ae7055`

#190, #192, #195 and #197 entered `main` after the test above. On the same day, from 07:03 to 07:05 UTC, journeys 1 to 5 were done again from the start, with the steps that those pull requests changed or added. 1.6 and 6.1 were then done on a phone too, and 5.2 with a message discarded while it was being read, from 07:25 to 07:30. dev was at `3ae70551` (`deploy/dev` at `026b31f5`), synced at 07:00 UTC and *Healthy* at 07:01. The browser, the widths and the members were the same. The week was 15 to 21 March 2027 (2027-W11).

**All passed.** The only error on the screens was the same `404` of a week with no draft. Two steps of 6.1 on a phone failed at first because of the script: it looked for "Discard changes", and on a phone the button says "Discard". They passed at 07:28.

| Steps | What was seen |
|---|---|
| 1.1 to 1.6 (#190 changed 1.6) | "Published" 1.4 s after the tap. The button said "Publishing…" meanwhile, seen in the second publication of the week. On a phone too, with one more shift on Wednesday ([11](11-publishing-360.png)). That shift was deleted and the week published again |
| 2.1 to 2.6 (#195 changed the code of the notifications, which 2.3 opens) | The notification opened that week, with the two shifts of the member ([12](12-week-from-the-notification-360.png)). What #197 corrects in that week is only seen on a wide screen in Safari (6.10, below) |
| 3.1 to 3.6 | "Checking both shifts…", then "Swap done." |
| 4.1 to 4.8 (#195 changed 4.4) | "You are covering this shift.", and the same after the page was loaded again, with no "Yes, I can" ([09](09-cover-after-reload-360.png)). This corrects the low problem above |
| 5.1 to 5.5 (#192 changed 5.2 and 5.3) | The AI read "Não posso na quinta-feira, dia 25 de março de 2027" as Thursday 25 March in 3.2 s, and it was saved. It was the only message sent, so the wrong day above was not tried again |
| 5.2 with a message discarded while it says "Reading…" (#192) | The page has no button for that: the app discards the first message when another one is sent over it. "Monday 22 March" was sent, and "Friday 26 March" while it said "Reading…" ([13](13-reading-360.png)). Only Friday was shown ([14](14-second-message-360.png)). After 25 s the first message was still `DISCARDED`, with no dates, and the API refused to confirm it (`409`). The second one, discarded after its proposal, keeps its date in the API and not its text, as intended. After "Write again" and a reload there was no text, no proposal and no date |
| 6.1 (#195) | The member on Tuesday was not offered for Wednesday. "Discard 2 changes?", *Keep editing* kept them and *Discard* left the week empty. The same on a phone ([15](15-discard-asks-first-360.png)) |
| 6.9 (#197), in part | The icon for the iPhone is served (`apple-touch-icon.png`, `200`). No phone was used |
| 6.10 (#197), without a Mac or an iPad | In WebKit 27.2, the engine of Safari, as Playwright brings it for Windows, at 1280 and 1180 px and at 07:34: a member who opens the week for the first time sees their two shifts, 266 px and 226 px high, and one opens ([16](16-webkit-first-time-1280.png)) |
| 6.11 (new, #195) | A member asked to cover a shift, whom the supervisor then put on it, reads "You are on this shift." ([10](10-you-are-on-this-shift-360.png)) |

0.1 (`UP`, `200`) and 0.2 (`deploy/dev` and dev name the same commit) passed too. Not repeated: 0.3 to 0.7, 6.2 to 6.8, 7.1 and 7.2. The text that the database keeps of a discarded message cannot be seen from outside: TC-SCRUM-75-30 covers it. A real Mac or iPad (6.10) was not used. For 7.3, no container restarted between the Sync and the end of these steps.

## Not covered here

- **The queues of RabbitMQ** (0.3, 7.1) and **Grafana** (7.2): they need the access of the platform owner.
- **The installed app on a real phone** (6.9). The browser reads the manifest (*Escala*, `standalone`) and the service worker is active.

## What stays on dev

- The week 2027-W10, published, with three shifts: *Accept Crew B* on Tuesday, and *Accept Crew C* on Friday and Sunday.
- The week 2027-W11, published, with three shifts: *Accept Crew A* on Tuesday and Friday, and *Accept Crew C* on Sunday.
- The approved call-out of *Accept Crew B*, two lines in the history of the hour limits, and the notifications. One tells the supervisor that *Accept Crew C* is covering often.

Put back or removed, and read again through the API: approval off, limits at 40, 24, 10 and 8 hours, no drafts in the weeks of the test, and the dates of *Accept Crew C* deleted. It was read again after the steps on `3ae7055`, at 07:30 UTC, with the same result.
