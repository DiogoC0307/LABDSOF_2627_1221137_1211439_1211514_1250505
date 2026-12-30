# Functional test: small corrections to the app in Portuguese on a phone (SCRUM-199)

- **Date:** 2026-12-30, 23:00 to 23:05 UTC; the two texts of Settings at 23:23.
- **Version:** "Before" is `main` at `3eec9081`. "Now" is commit `8300e932` of branch `fix/SCRUM-199-portuguese-details`, which starts from it, and commit `f474b40b` for the two texts of Settings.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** the built app on a small local server, with the answers of the API made up in the browser. The Docker Compose stack was not used here; the `e2e` job runs TC-SCRUM-199-06 and 07 on it.
- **Browser and device:** Chromium on Windows 11, headless, 320 x 740 and 360 x 740 px. Not a real phone.
- **Data:** synthetic only. The people do not exist.

**Result:** nothing sticks out of its card or of the bar any more, at both widths, and axe finds nothing on these screens. In English, the app now says that the message is written in Portuguese.

"Wide letters" are letters 0.08 em further apart, as wide as those of Verdana. They show what happens on a phone with another font.

| What | Before | Now | Picture |
|---|---|---|---|
| "Adicionar turno" with the three roles, 320 px | The number box is out of its card by 6 px ("Chefe de equipa"), 28 px ("Condutor") and 27 px ("Elemento da equipa") | Inside. "Necessários" and its box go under the name of the role | [01](01-add-shift-before-and-now-320.png) |
| The same with wide letters, 360 px | Out by 8 px ("Condutor") and 7 px ("Elemento da equipa") | Inside | [02](02-add-shift-wide-letters-before-and-now-360.png) |
| "Editar horas e vagas" with wide letters, 320 px | Out by 8 px ("Condutor", "Elemento da equipa") | Inside | [03](03-edit-places-wide-letters-before-and-now-320.png) |
| The bar of an admin who is a professional (five entries), with wide letters, 320 px | "Definições" is cut at the edge of the screen and touches "Membros" | Whole, still close to "Membros". Its part of the bar is 71 px, the others 62 or 63. With normal letters all are 64 px, as before | [04](04-admin-bar-wide-letters-before-and-now-320.png) |
| "When I can't", the message, 320 px | In English, only the grey example was in Portuguese | In English, "Write it in Portuguese." under the question, also read out with the name of the box. Not in Portuguese | [05](05-write-it-in-portuguese-320.png) |

Four texts in Portuguese, for the reasons in the pull request:

| Where | Before | Now | Fits | Picture |
|---|---|---|---|---|
| "Atribuir diretamente", a member who can only be assigned with a confirmation | "Exceção" | "Precisa de confirmação" | On one line at 360 px, on two at 320 px | [06](06-needs-confirmation-320-and-360.png) |
| The shift, a member who was assigned directly | "Excecional" | "Atribuição direta" | On one line at both | [07](07-direct-assignment-and-add-approver-320.png), left |
| Settings, the button that adds who can approve | "Adicionar função" | "Adicionar aprovador" | On one line at both, also with wide letters | [07](07-direct-assignment-and-add-approver-320.png), right |
| Settings, the sentence above that list | "As alterações esperam até alguém com uma destas funções as aprovar." | "As alterações esperam até alguém desta lista as aprovar." | On two lines at both, as before | [07](07-direct-assignment-and-add-approver-320.png), right |

## To run it again

`tests/portuguese.spec.ts` in `e2e` has the two cases of the layout (TC-SCRUM-199-06 and 07). Both fail with the code of `main` at `3eec9081`. The pictures came from a script that was used once and is not in the branch.
