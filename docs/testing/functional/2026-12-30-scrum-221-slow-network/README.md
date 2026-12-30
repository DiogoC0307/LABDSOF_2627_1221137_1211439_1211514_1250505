# Functional test: what each page says on a slow network (SCRUM-221)

- **Date:** 2026-12-30.
- **Version:** "Before" is `main` at `3ae70551`. "Now" is branch `fix/SCRUM-221-while-it-loads`, which starts from it.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** the Docker Compose stack on a laptop, with the demo data of SCRUM-217 (`tools/demo-data`), for what is read and pressed in the tables. The pictures and the browser tests are on a week and notifications made up in the browser, except the first of picture 04. The pictures 07 and 08 are of the built app with a made-up sign-in, without the stack.
- **Network:** slow 3G (400 ms, 400 kbit/s), and every answer of the API 3 seconds late. Where it is said, one answer was later than the others.
- **Browser and device:** Chromium on Windows 11, headless, with windows of 320, 360 and 1280 px. Not a real phone, not a real 3G network and not a real screen reader.
- **Data:** synthetic only. The people do not exist.

**Result:** a week opened for the first time in a visit says "Loading…" until it is here. One that was seen before said what it had then, "No shifts yet" too, for 3.5 s: corrected. **There, a shift can be added before the week arrives.** Nothing is lost when it is: [the steps are below](#a-shift-added-before-the-week-arrives). Three things on other pages were false or led to an error, and are corrected too. So is [the bar](#the-bar), where "Extra hours" came to where "When I can't" was. What is left is [below](#left).

## The week

| Case | What the status says while the week is on its way | "Add shift" |
|---|---|---|
| Opened for the first time in this visit, on a phone and on a computer, for a member and a supervisor, also when the draft comes long before the shifts or long after | "Loading…" | Not on the page |
| Seen before in this visit, with no shifts, and published since then on another device | Before: "No shifts yet". Now: "Loading…" | On the page, and it works |
| On the screen with nothing for the member, when they press the notification that says that it changed | Before: "You have no shifts this week." Now: "Loading…" | A member has none |

If nothing changed after all, the page does not jump: the note says "Loading…" in the same place. If the week can not be read again, the status says "Not loaded", beside the error; it said "No shifts yet". A past week does the same: "Loading…", and "Past week · can't be changed" once it is here. No button moves then; at 320 px, with wide letters, that sentence has two lines in the same bar.

### A shift added before the week arrives

It can be done only in a week that was seen before in the same visit, with no shifts. The steps, with that week 15 s late and the rest at once:

1. On the computer, the supervisor opens a week with no shifts, and goes to the next one.
2. On another device, a shift is published in the first week.
3. On the computer, they go back to it, press "Add shift", create one and press "Publish", all before the week arrives.

| Shift added | What the API did | What the supervisor sees |
|---|---|---|
| On another day | Refused all of it (`BLOCKED`, `SHIFT_CHANGED`). The shift of the other device stays as it was | "The schedule has conflicts. Nothing was published, and your changes are still here." It names the other shift, and says that it stays if they publish again |
| On the same day and hours | The same | The same. When the week arrives, both shifts are on the page, with "1 change not published" |

So nobody loses a shift. It is what happens when two people edit the same week (SCRUM-202), and "Add shift" was left as it is.

## What changed

| Point | Before | Now | Test | Picture |
|---|---|---|---|---|
| A week seen before, published since then | "No shifts yet" for 3.5 s | "Loading…" | TC-SCRUM-221-22, 23 | [04](04-week-before-after-360.png), [05](05-the-same-at-320.png), [06](06-the-same-at-1280.png) |
| A week on the screen with nothing for the member, when a notification says that it changed | "You have no shifts this week." and "No shifts yet" until it was read again, also if it could not be | "Loading…" in the same place, and "Not loaded" if it can not be read | TC-SCRUM-221-22 | 07 at [320](07-note-before-after-320.png), [360](07-note-before-after-360.png) and [1280](07-note-before-after-1280.png) px |
| A swap declined on another device, a cover already theirs, or an approval already decided, when the notifications open | For 3.3 to 3.7 s the list asked for an answer it had: "Accept", "Yes, I can", "Approve". "Accept" was refused ("This request is already closed."). Then the notification moved, and **"I'm coming" was at the point where "Accept" had been**: one touch there sends it | The list shows that it is loading until it knows, 6 seconds at most. In that time no button takes the place of another | TC-SCRUM-221-16, 19 | [01](01-notifications-before-after-360.png), [05](05-the-same-at-320.png), [06](06-the-same-at-1280.png) |
| "Remove" pressed twice in When I can't | The dates were removed, and the page said "Could not remove the dates. Try again." | It removes once. The button is grey until the API answers, and then the dates go | TC-SCRUM-221-17, 20 | [02](02-remove-before-after-360.png), [05](05-the-same-at-320.png), [06](06-the-same-at-1280.png) |
| A shift of a week being prepared, opened before the members are here | "Unknown member" | "Loading…", then the name | TC-SCRUM-221-18, 21 | [03](03-name-before-after-360.png), [05](05-the-same-at-320.png), [06](06-the-same-at-1280.png) |
| The bar of a professional | Two entries for 3.5 s, then three: "Extra hours" was where "When I can't" had been | Three from the first moment, or an empty place for the third one the first time | TC-SCRUM-221-24 to 27 | 08 at [320](08-bar-before-after-320.png) and [360](08-bar-before-after-360.png) px |
| A past week while it loads | "Past week · can't be changed" over a week with nothing in it yet | "Loading…", or "Not loaded" | TC-SCRUM-221-28 | |

The list waits only when it has something to answer that it does not know yet, and once per visit. If it can not be read, or takes more than 6 seconds, the list comes with its answers, and the API still refuses what is too late. What arrives after that still corrects it, and then the list can move ([number 3](#left)). From the press on the bell to the list, with a swap to answer: 25 ms on this computer, 140 ms with 100 ms of delay, 3.4 s on the slow network.

"Remove" pressed twice at the same point of the screen, 0.3, 1.2 and 2.5 s apart, on the real API: one request each time, and the other dates stay.

## The bar

Only professionals, and supervisors, have "Extra hours". The session does not say who is a professional: their own record does, and it is read each time that the app opens.

- **What it said is now kept on the device, in the session**, so it leaves with it: on "Sign out", and when the API answers `401`. It is used only by the bar, until the record is read again. Then what the server says is what is shown and kept. The page of the extra hours still waits for the server before it says that someone is not a professional.
- **The first time nobody knows.** It is so at each sign-in, as nothing stays after signing out. The bar keeps the place of "Extra hours", with nothing to see or to press in it.

Why an empty place, and not two entries or three: this is what was under a finger on "When I can't" when the record came, measured at 320 and 360 px, with the same result.

| The first time | Without its place (before) | With the empty place (now) |
|---|---|---|
| Member, a professional | "Extra hours" in 67% of it | "When I can't" in all of it: nothing moves |
| Member, a volunteer | "When I can't" in all of it | "Schedule" in 50% of it: the page where they already are after signing in |
| Admin, a professional | "Extra hours" in 40% of it | "When I can't" in all of it: nothing moves |
| Admin, a volunteer | "When I can't" in all of it | "Schedule" in 25% of it, and "Settings" in 25% of "Members" |

Three entries would say to a volunteer that they have a page that is not theirs. With the empty place, nobody is told something false, nobody ends in "Extra hours" by accident, and it happens once for each sign-in.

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

By importance. Numbers 1, 2 and 3 can put another button under the finger, and so can [the bar](#the-bar) of a volunteer the first time.

| # | Problem | Proposal |
|---|---|---|
| 1 | A week seen before keeps its shifts on the page until it is read again, now under "Loading…". One that is no longer theirs still has "I'm coming" for 3.5 s, and then the next shift takes its place | Accepted: with little network, seeing the last known week at once is worth more than an empty page |
| 2 | In My Shifts, "Hide" of "My covers" is where the first shift comes | Show "My covers" only with the week |
| 3 | The notifications can still move in two cases. When they open again, a request known as open is shown at once, and read again: if it was answered meanwhile on another device, its buttons stay for 3 s. And when an answer takes more than 6 s, the list is already there when it comes | Accept: to wait each time, or with no limit, would be worse |
| 4 | In When I can't, the form comes after the dates and pushes them 314 px down | Keep its place |
| 5 | On a phone, the cards of the week jump when the week comes, and again with the fire risk | Keep their place |
| 6 | "Ask" in a swap says nothing for the 3 s that it takes | "Asking…" |
| 7 | In Settings, "Loading…" goes and the page moves 37 px. In Members, the box of what expires can come over the list | Accept |
| 8 | The first visit ever, before the app is on the device: 5 s with nothing | To decide with SCRUM-190 |

## Tests

| What | Result |
|---|---|
| `npx ng test --watch=false` | 691 of 691, in 34 files |
| `npx playwright test`, on the Compose stack | Before the bar, the 6 seconds and the past week: 173 of 173, in parts, as the laptop ran out of memory after 158. After them, the 27 of `tests/slow-network.spec.ts` pass on the built app; the whole suite runs in the CI |
| The new tests on the version from before | The 15 browser tests fail, and 11 of the 14 unit tests. The other three keep what did not change: an open list never goes back to loading, dates that could not be removed stay, and "Unknown member" is still said when the members can not be loaded |
| The bar, the 6 seconds and the past week, on this branch as it was before them (`a77cf224`) | 9 of the 12 browser tests fail, and 12 of the 13 unit tests that are new or changed. The others keep what was right: the bar of a volunteer who opens the app again, and nothing kept for a member who is not the one signed in |
