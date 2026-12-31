# Functional test: the supervisor waits for a slow answer (SCRUM-230)

- **Date:** 2026-12-30, 12:16 to 12:25 UTC.
- **Version:** "Before" is `main` at `3ae70551`. "Now" is branch `fix/SCRUM-230-wait-for-the-answer` at `47790d7c`, which starts from it.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** the Docker Compose stack on a laptop, from an empty database for each version, with the demo data of SCRUM-217 (`tools/demo-data`).
- **Steps:** 1.1 (open the Sunday shift, and see who can come) and 1.2 (publish the week) of the [demo script](../../../releases/demo-script.md), as *Synthetic Supervisor*.
- **Network:** every request reaches the API at once, and every answer arrives 3 seconds late. Not a real slow network.
- **Browser and device:** Chromium on Windows 11, headless, 1280 px.
- **Data:** synthetic only. The people do not exist.

**Result:** the four acceptance criteria pass. With answers 3 s late, step 1.1 works after 7 s, and step 1.2 says "Published" after 13 s. Before, neither worked.

| Case | Step | Before | Now |
|---|---|---|---|
| Every answer 3 s late (AC1, AC2) | 1.1 | "Couldn't check who can come." after 23.4 s. 40 reads, all cancelled ([01](01-before-who-can-come-1280.png)) | "3 can come" after 7.0 s, with 1 read ([02](02-now-who-can-come-1280.png)) |
| | 1.2 | "Still checking the members on this week. … nobody has been told yet." after 63.1 s. 60 reads, all cancelled. The week was already published: a reload says "Published" | "Published" after 13.3 s, with 1 read |
| Fast answers (AC3) | 1.1 | "3 can come" after 1.4 s, with 2 reads | After 0.9 s, with 1 read |
| | 1.2 | "Published" after 1.4 s, with 1 read | After 1.2 s, with 1 read |
| Worker paused, every answer 3 s late (AC4) | 1.1 | "Couldn't check who can come." after 23.4 s | The same, after 23.5 s |
| | 1.2 | "Still checking the members on this week. …" after 63.2 s | The same, after 63.2 s |
| One read fails in the middle | 1.1 | "Couldn't check who can come." at once | "3 can come" after 1.4 s, with 2 reads |
| | 1.2 | "Could not publish the week. Nothing was published; try again." **It was published:** a reload says so ([03](03-before-one-failed-read-1280.png)) | "Published" after 2.3 s, with 2 reads |

The limits are still 20 s and 60 s. They count from the first answer, which was 3 s late here.

The number of reads with fast answers depends on when the worker finishes: the page still asks every 0.5 s and every second (TC-SCRUM-230-03, and the tests that were already there).

With the correction, the logs of the API and of the worker have no `ERROR`.

## "Assign directly" (SCRUM-86)

The dialog that assigns someone to a place nobody took came later, and asked in the old way. On 2026-12-30, 20:35 to 21:00 UTC, on the same laptop at 360 px, with nine synthetic drivers. "Before" is the branch of SCRUM-86 at `9ced4395`. "Now" is the same commit with this correction.

| Case | Before | Now |
|---|---|---|
| Every answer 0.7 s late | "Could not check who can be assigned. Try again." after 20.8 s. 40 reads, all cancelled | The nine drivers after 2.1 s, with 1 read |
| Every answer 3 s late | The same, after 23.2 s | The nine drivers after 6.6 s, with 1 read |
| Fast answers | The nine drivers after 0.6 s, with 1 read | After 1.1 s, with 2 reads |
| One read fails | "Could not check who can be assigned. There is no network. Check it, then try again." at once | The nine drivers after 1.1 s, with 2 reads |

"Before", "Try again" then showed the list, because the check was already done. The limit is still 20 s (TC-SCRUM-230-08).

What went wrong was also out of sight, as the list is longer than the screen. On 2026-12-30, 22:15 to 22:19 UTC, with nineteen synthetic drivers and the API's answers made up, in Portuguese, at 320 and 1280 px, in Chromium, WebKit and Firefox. "Assign" was pressed from the top and from the end of the list. "Before" is `main` at `3eec9081` with the correction above.

| What went wrong | Seen before | Seen now |
|---|---|---|
| No member chosen: "Choose a member." was under the whole list, and is now above the first member | 0 of 12 | 12 of 12 |
| The API does not answer: "Could not assign…" was at the top of the dialog, and is now under the reason, next to the button | 6 of 12, only from the top | 12 of 12 |
| Something changed since the check: at the top, as everyone is checked again | 11 of 12, not in WebKit from the end | 12 of 12 |

## Not covered here

- **A read that never ends**, such as a connection that hangs: the page waits for it until the limit, and then "Check again" asks again. Accepting a swap does the same.
- **A real slow network** and **prod**.
- **Conflicts with slow answers:** only in the unit test (TC-SCRUM-230-02).
