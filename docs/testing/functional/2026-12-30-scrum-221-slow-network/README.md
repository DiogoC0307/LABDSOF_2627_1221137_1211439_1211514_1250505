# Functional test: what each page says on a slow network (SCRUM-221)

- **Date:** 2026-12-30.
- **Version:** "Before" is `main` at `3ae70551`. "Now" is branch `fix/SCRUM-221-while-it-loads`, which starts from it.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** the Docker Compose stack on a laptop, with the demo data of SCRUM-217 (`tools/demo-data`), for what is read and pressed in the tables. The pictures and the browser tests are on a week and notifications made up in the browser, except the first of picture 04.
- **Network:** slow 3G (400 ms, 400 kbit/s), and every answer of the API 3 seconds late. Where it is said, one answer was later than the others.
- **Browser and device:** Chromium on Windows 11, headless, with windows of 320, 360 and 1280 px. Not a real phone, not a real 3G network and not a real screen reader.
- **Data:** synthetic only. The people do not exist.

**Result:** a week opened for the first time in a visit says "Loading…" until it is here. One that was seen before said what it had then, "No shifts yet" too, for 3.5 s: corrected. Three things on other pages were false or led to an error, and are corrected too. What is left is [below](#left).

## The week

| Case | What the status says while the week is on its way | "Add shift" |
|---|---|---|
| Opened for the first time in this visit, on a phone and on a computer, for a member and a supervisor, also when the draft comes long before the shifts or long after | "Loading…" | Not on the page |
| Seen before in this visit, with no shifts, and published since then on another device | Before: "No shifts yet". Now: "Loading…" | On the page, and it works |
| On the screen with nothing for the member, when they press the notification that says that it changed | Before: "You have no shifts this week." Now: "Loading…" | A member has none |

A shift added before the week is here is not lost, and hides nothing. With the week 12 s late, a supervisor added a shift at the same day and hours of one published meanwhile on another device: both were on the page when the week came, with "1 change not published", and both after a reload. So "Add shift" stays.

## What changed

| Point | Before | Now | Test | Picture |
|---|---|---|---|---|
| A week seen before, published since then | "No shifts yet" for 3.5 s | "Loading…" | TC-SCRUM-221-22, 23 | [04](04-week-before-after-360.png), [05](05-the-same-at-320.png), [06](06-the-same-at-1280.png) |
| A swap declined on another device, a cover already theirs, or an approval already decided, when the notifications open | For 3.3 to 3.7 s the list asked for an answer it had: "Accept", "Yes, I can", "Approve". "Accept" was refused ("This request is already closed."). Then the notification moved, and **"I'm coming" was at the point where "Accept" had been**: one touch there sends it | The list shows that it is loading until it knows. No button takes the place of another | TC-SCRUM-221-16, 19 | [01](01-notifications-before-after-360.png), [05](05-the-same-at-320.png), [06](06-the-same-at-1280.png) |
| "Remove" pressed twice in When I can't | The dates were removed, and the page said "Could not remove the dates. Try again." | It removes once. The button is grey until the API answers, and then the dates go | TC-SCRUM-221-17, 20 | [02](02-remove-before-after-360.png), [05](05-the-same-at-320.png), [06](06-the-same-at-1280.png) |
| A shift of a week being prepared, opened before the members are here | "Unknown member" | "Loading…", then the name | TC-SCRUM-221-18, 21 | [03](03-name-before-after-360.png), [05](05-the-same-at-320.png), [06](06-the-same-at-1280.png) |

The list waits only when it has something to answer that it does not know yet, and once per visit. If it can not be read, or takes more than 10 seconds, the list comes with its answers, and the API still refuses what is too late. From the press on the bell to the list, with a swap to answer: 25 ms on this computer, 140 ms with 100 ms of delay, 3.4 s on the slow network.

"Remove" pressed twice at the same point of the screen, 0.3, 1.2 and 2.5 s apart, on the real API: one request each time, and the other dates stay.

## What each page says while it waits

| Page | What is read | Is it true? | Does the page jump? | An early touch |
|---|---|---|---|---|
| My Shifts | "Loading…" | Now yes: "No shifts yet" is corrected | Yes: the cards push "My covers" down | "Hide" of "My covers" becomes a shift |
| A shift | It opens at once, with what the week has | Now yes: "Unknown member" is corrected | No | Its actions wait for what they need |
| Notifications | Grey lines, "Loading notifications" for a screen reader | Now yes | Not any more | Now nothing to press but Back |
| A swap | "Loading…", and only "Close" | Yes | No | Asking a second colleague does nothing: one request is sent |
| When I can't | "Dates I can't serve", "Loading…" | Yes | Yes: the form comes later, over the dates | "Remove" twice: corrected |
| Extra hours | "Loading…" in each list | Yes | A little | "Register call-out" opens its form, with no error |
| Members | "Loading…" | Yes | Only for an admin, if the box of what expires comes after the list | None |
| Settings | "Loading…" | Yes | A little: 37 px | "Save changes" with only the limits there saves only them |

## Left

By importance. Numbers 1 and 3 can put another button under the finger. They need a choice that is not of this correction, so they are not changed here.

| # | Problem | Proposal |
|---|---|---|
| 1 | For a professional, the bar at the bottom has two entries for 3.5 s and then three: "Extra hours" comes to where "When I can't" was | Keep on the device whether the member is a professional |
| 2 | A past week says "Past week · can't be changed" over an empty week while it loads | Say "Loading…" until it is here, as in the other weeks. Today a test keeps it as it is |
| 3 | A week seen before keeps its shifts on the page until it is read again, now under "Loading…". One that is no longer theirs still has "I'm coming" for 3.5 s, and then the next shift takes its place | To decide: with little network, seeing the last known week at once is worth more than an empty page |
| 4 | In My Shifts, "Hide" of "My covers" is where the first shift comes | Show "My covers" only with the week |
| 5 | When the notifications open again, a request known as open is shown at once, and read again: if it was answered meanwhile on another device, its buttons stay for 3 s | Accept: to wait each time would be worse |
| 6 | In When I can't, the form comes after the dates and pushes them 314 px down | Keep its place |
| 7 | On a phone, the cards of the week jump when the week comes, and again with the fire risk | Keep their place |
| 8 | "Ask" in a swap says nothing for the 3 s that it takes | "Asking…" |
| 9 | In Settings, "Loading…" goes and the page moves 37 px. In Members, the box of what expires can come over the list | Accept |
| 10 | The first visit ever, before the app is on the device: 5 s with nothing | To decide with SCRUM-190 |

## Tests

| What | Result |
|---|---|
| `npx ng test --watch=false` | 680 of 680, in 34 files |
| `npx playwright test`, on the Compose stack | 173 of 173 |
| The new tests on the version from before | The 15 browser tests fail, and 10 of the 13 unit tests. The other three keep what did not change: an open list never goes back to loading, dates that could not be removed stay, and "Unknown member" is still said when the members can not be loaded |
