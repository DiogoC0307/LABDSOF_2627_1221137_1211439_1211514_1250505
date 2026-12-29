# Functional test: the demo data, with names that differ and this week published (SCRUM-217)

- **Date:** 2026-12-29, a Tuesday, from 13:15.
- **Version:** the command of branch `feat/SCRUM-217-demo-data`. It filled two versions of the PWA, each from an empty database: `main` at `3fbc95fc`, and the last one of the redesign, PR #186 at `ed991380`, which is not on `main` yet. The API and the worker are the same in both.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** the Docker Compose stack on a laptop, with the command run as [its README](../../../../tools/demo-data/README.md) says.
- **Browser and device:** Chromium on Windows 11, headless, with windows of 320, 360 and 1280 px. Not a real phone.
- **Data:** synthetic only. The people do not exist.

**Result:** the data serve a demonstration or a test session with nothing prepared by hand.

| Checked | Seen |
|---|---|
| One run on an empty database | In 4 seconds: 12 members, 8 shifts from today on this week with 20 of 20 places taken, 9 next week with 23 of 23, and the week after it prepared with 3 |
| A second run | It added nothing. Everything the API answers about members, weeks, drafts, dates away and the notifications of the 15 people was the same before and after |
| A run after the journey, with the prepared week published | It prepared the next week, and wrote nothing else |
| The initials | AD, BD, CD, DD, ED, FD, GD, HD, ID, KD, ND and TD. Before there were only 7 for the 12 members, and three of them were DA |
| Who is asked if they are coming | *Hotel Demo*, *Kilo Demo* and *Delta Demo*, as the command said, for Wednesday at 08:00. The question was in their bell when looked at, 75 seconds later |
| The nine steps of the README | All done on both versions: the supervisor at 1280 px, the members at 320 and 360 px. Nothing scrolls sideways |

The two versions differ in some words: the redesign asks "Tell them you can't come?" first, and has "Yes, I can" where `main` has "Accept". The README fits both.

## Pictures

With the redesign (PR #186):

- [A member who works tomorrow, at 360 px](01-asked-if-they-come-360.png), and [the question in the bell](02-question-in-the-bell-360.png)
- [This week in "Weekly Schedule", at 360 px](03-this-week-360.png)
- [This week and a shift with its names, for the supervisor, at 1280 px](04-this-week-1280.png)
