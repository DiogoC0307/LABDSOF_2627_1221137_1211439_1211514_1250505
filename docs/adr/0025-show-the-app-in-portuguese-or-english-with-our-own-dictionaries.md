# 0025 · Show the app in Portuguese or English, with our own dictionaries

| Field | Value |
|---|---|
| Date | 2026-12-30 |
| Status | Accepted |
| Deciders | Diogo Pereira, Diogo Sousa, Pedro Costa, Diogo Costa |

## Context

The firefighters who use Escala speak Portuguese, and every text of the app is in English. SCRUM-199 asks for both: the app follows the language of the phone, and the person can change it in the account menu, at once and without losing what they are writing.

There are about 700 texts, in the pages and in the code. Some are sentences that the API writes in English: why a cover or a swap is refused, and the warning that a member covers often. The first download is already above its warning limit (775 kB for a limit of 500 kB; the build fails at 1 MB).

## Decision

We will keep the texts in our own TypeScript dictionaries, in the PWA, and let the PWA write every sentence.

- **Dictionaries:** each feature has a `texts.ts` with the English and the Portuguese texts side by side. The Portuguese object has the type of the English one, so a missing text fails the build, which names it. A text with a value is a function, plurals included. A page loaded on demand brings its own texts.
- **The language** is a signal in `shared/language.ts`: the one chosen on this device (`localStorage`, `escala.language`), or else Portuguese for any `pt*` device and English for the others. It belongs to the device, so it stays after "Sign out". The `lang` of the page and the title of the tab follow it.
- **A sentence kept in a signal is kept as a function** (`Text`), so it changes with the language.
- **Dates** use `Intl`, with the short Portuguese dates put together by the app ("sáb, 26 dez"), as each browser writes them in its own way.
- **The API sends codes.** A refusal has `refusalDetail`, a code with its values, beside the English `message`, which stays for older clients. A code the app does not know gets a general sentence, never the code.
- **A check in CI** (`npm run check:texts`) reads the templates with the Angular compiler and fails on a text written directly in a page.

## Alternatives considered

| Alternative | Why rejected |
|---|---|
| `@angular/localize` | One build for each language: changing it reloads the app and loses what is being written |
| ngx-translate or Transloco | A new library, and files read while the app runs: a missing text is only seen on the screen, and offline needs both files kept |
| The API writes in the language of the request | A kept answer or an old notification would stay in the other language, and both sides would have texts to translate |

## Consequences

- **Positive:**
  - The change is immediate, works offline, and needs no new dependency.
  - A text cannot be forgotten in one language without the build saying so.
- **Negative:**
  - Both languages are downloaded, so the first download grows from 775 to 822 kB (179 to 191 kB compressed).
  - The compiler cannot see a text that is wrong, or a sentence written in the code outside a dictionary: reviews must.
  - The Portuguese terms are a proposal of the team. A firefighter has to check them.
- **Trade-offs:** we accept a larger download in exchange for an immediate change.
- **Limits:** the date and time boxes keep the format of the browser. Names and reasons written by people are not translated. Warnings of many covers from before this change stay in English.

## Assignment requirement served

§6.1 (client application: accessibility and usability); supports RNF11 (acceptance of the main journeys).

## Related

- Jira: SCRUM-199
- Requirements: RNF10, RNF11
- Supersedes: —
- Other ADRs or pages: 0011 (messages in the member's own words are read in Portuguese only), 0017 (the Angular PWA), 0020 (Angular Material and Tailwind)
- Date evidence: proposed on 2026-12-30 for SCRUM-199; accepted by the Product Owner on 2026-12-31.
