# Functional test: Escala in Portuguese or English (SCRUM-199)

- **Date:** 2026-12-30.
- **Version:** branch `feat/SCRUM-199-portuguese-english`, from `main` at `4cb0478`.
- **Who:** AI assistance (Claude), driving the PWA with Playwright. No person has checked the Portuguese words yet.
- **Where:** the Docker Compose stack, with its simulated sign-in; the weeks, shifts and notifications were made up in the browser.
- **Browser and device:** Chromium on Windows 11, headless, with windows of 360 x 740 and 1280 x 860 px. Not a real phone.
- **Data:** synthetic only. The people do not exist.

**Result:** the main pages of the three roles open in Portuguese at both widths, with no text cut or past its box. The language changes at once, and what was written in a form stays.

| What | Expected | Seen | Picture |
|---|---|---|---|
| Your account, in each language | "Português" and "English", each in its own language; the one in use is chosen | As expected | [01](01-menu-at-360.png) |
| Sign in, with Portuguese saved | The page in Portuguese before signing in | As expected | [01](01-menu-at-360.png) |
| "When I can't" with the first day and time filled in, then "Português" | The page in Portuguese, with the same day and time, and no reload | As expected | [02](02-switch-with-a-half-written-form-at-360.png) |
| Member: My Shifts, a shift, notifications, when I can't, extra hours | All in Portuguese; days as "Sábado, 26 de dezembro" and "sáb, 26 dez" | As expected | [03](03-member-at-360.png), [06](06-member-at-1280.png) |
| Supervisor: the week, a shift, edit times and places, notifications | All in Portuguese | As expected | [04](04-supervisor-at-360.png), [07](07-supervisor-at-1280.png) |
| Admin: members, register a member, settings | All in Portuguese | As expected | [05](05-admin-at-360.png), [08](08-admin-at-1280.png) |

## Again on top of SCRUM-86 and SCRUM-203

The same day at 20:30 UTC, with the branch on top of SCRUM-86 at `9ced439` (it includes SCRUM-203), at 360 x 780 and 1280 x 900 px, on real data of the stack. Pictures 05 and 08 show the Settings page as it was before SCRUM-203.

| What | Expected | Seen | Picture |
|---|---|---|---|
| Admin: the new Settings page, with a role added and the wait changed | All in Portuguese, the history of the changes too | As expected | [09](09-settings-in-portuguese-1280.png) |
| Admin: a wait of 121 minutes and a volunteer shift of 99 hours, saved | Each error in Portuguese under its field | As expected | [10](10-settings-errors-in-portuguese-360.png) |
| Supervisor: the alert that nobody can cover, then "Atribuir diretamente" | Who can be assigned and why the others can not, in Portuguese, with no code of a rule | As expected | [11](11-assign-directly-in-portuguese-360.png) |
| Supervisor: the shift after the assignment | "Excecional", with the reason as it was written | As expected | [12](12-exceptional-in-portuguese-1280.png) |
| Member: the notification of the assignment | In Portuguese, with the reason as it was written | As expected | [13](13-assigned-notification-in-portuguese-360.png) |

With SCRUM-228 merged too, at 21:45 UTC, on made-up notifications at 360 x 740 px: "Limpar todas" empties "Anteriores", and "Notificações limpas." and "Anular" are in Portuguese ([14](14-clear-all-in-portuguese-360.png)).

axe found nothing in Settings and in "Atribuir diretamente", no page scrolled sideways, and a search for common English words found none.

## Found and corrected

The two languages in the menu had their circle above the word and not beside it, because every label of the app is a column.

## Known limit

The date and time boxes of the browser keep the format of the browser ("mm/dd/yyyy" in the pictures), not the language chosen in Escala.

## To run it again

`tests/portuguese.spec.ts` in `e2e` opens the app in Portuguese, changes the language with a half-written form, and looks for cut text at 320, 360 and 1280 px. The pictures came from a script that was used once and is not in the branch.
