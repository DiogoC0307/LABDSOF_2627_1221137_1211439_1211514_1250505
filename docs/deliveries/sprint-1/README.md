# Sprint 1 delivery

Delivered on Moodle at the end of Sprint 1 (22 September to 1 November 2026).

| File | What it is |
|---|---|
| [project-solution-proposal.pptx](project-solution-proposal.pptx) | Project Solution Proposal (delivered 2026-11-01) |
| [use-of-ai/](use-of-ai/) | Use of AI report (delivered 2026-11-01): `use-of-ai.pdf`, its LaTeX source `use-of-ai.tex` and the logo in `images/` |
| [project-solution-tp-presentation.pptx](project-solution-tp-presentation.pptx) | Presentation for the PL class |
| [project-solution-t-presentation.pptx](project-solution-t-presentation.pptx) | Presentation for the T class |
| [Peer-and-self-assessment.xlsx](Peer-and-self-assessment.xlsx) | Peer and self assessment (delivered 2026-11-01) |
| [Progress status report](../../reports/sprint-1-progress-status/) | Report (`report.pdf`, `report.tex`) and its presentation |

## Use of AI: building the PDF

From `use-of-ai/`, run pdfLaTeX twice (the second run fills in the table numbers and links):

```bash
pdflatex use-of-ai.tex
pdflatex use-of-ai.tex
```

The committed `use-of-ai.pdf` is the file that was delivered. The `.tex` has the same text. It uses the Linux Libertine font and falls back to Times if `libertine.sty` is missing.

## Code

The repository was delivered as a zip of `main` at commit `06d2a3c` (merge of pull request #63, 2026-11-01). Rebuild the zip with:

```bash
git archive --format=zip --prefix=LABDSOF_2627_1221137_1211439_1211514_1250505-main/ 06d2a3c -o LABDSOF_2627_1221137_1211439_1211514_1250505-main.zip
```

The zip is not committed: it is a copy of the repository, and `*.zip` is in `.gitignore`.
