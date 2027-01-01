# Documentation

What this folder holds, in the order to read it. It is kept next to the code, and changes with it.

| Topic | Document | What you find there |
|---|---|---|
| **Run the app** | [How to run](../README.md#how-to-run), in the repository README | The commands that start Escala with Docker Compose, and the [demo data](../tools/demo-data/README.md) that fills it with a synthetic fire corps |
| | [Run locally](operations/deployment-and-operations.md#run-locally) | The same in detail: what you need, and what must be true when it works |
| **Architecture** | [architecture/technical-design.md](architecture/technical-design.md) | The components and why they were chosen, the C4 views, the data model, the messages between the services and the degraded modes. The diagrams are in `architecture/`, as PlantUML and as images |
| | [adr/](adr/README.md) | The architecture decision records: each decision, what was rejected and why |
| | [contracts/](../contracts/README.md), next to this folder | The API (OpenAPI) and the schemas of the events |
| **Tests and evidence** | [testing/test-strategy.md](testing/test-strategy.md) | What is tested and where, the test cases with their Jira issues, and what is not tested |
| | [testing/functional/](testing/functional/) | The records of the tests done on the running app, by date and Jira issue, with screenshots |
| | [testing/performance/](testing/performance/) | The load test and the times measured |
| **Security** | [security/](security/README.md) | The threats (STRIDE), with the state and the proof of each one, the open risks and the last security scan |
| **AI** | [ai/](ai/) | How well the model reads a member's own words, measured on the evaluation dataset, next to a baseline without AI |
| **Operation** | [operations/deployment-and-operations.md](operations/deployment-and-operations.md) | Configuration, deployment, rollback, monitoring, and the runbook for when IPMA, the AI or the worker is down |
| | [operations/rehearsals/](operations/rehearsals/) | The records of the runbook's rehearsals, step by step |
| **Releases** | [releases/](releases/) | The notes of the final release, its test checklist and the script of the demonstration. The published versions are on [GitHub](https://github.com/DiogoC0307/LABDSOF_2627_1221137_1211439_1211514_1250505/releases) |
| **Design** | [design/DESIGN.md](design/DESIGN.md) | How the app looks: colours, sizes and the screens it was built from |
| **Handed in** | [deliveries/](deliveries/README.md) and [reports/](reports/) | What was delivered on Moodle at the end of each sprint, and the progress report of Sprint 1 |

## What is not here

- **[Confluence](https://isep-team-apn94608.atlassian.net/wiki/spaces/L)** (team access): the problem, the user research, the product vision, personas and user journeys, the requirements, the glossary, the assessment of where to use AI, the data inventory and retention periods, the team's rules, and the pages of each sprint.
- **[Jira, project `SCRUM`](https://isep-team-apn94608.atlassian.net/jira/software/projects/SCRUM)** (team access): the backlog and the sprints. The key in a commit, a pull request or a test case (`SCRUM-n`) is a Jira issue.

## Templates

The documents and the Confluence pages started from templates, made with [this prompt](claude-code-docs-templates-prompt.md), that the team then filled in.
Two are still used: [adr/0000-adr-template.md](adr/0000-adr-template.md) for a new decision, and the [pull request template](../.github/pull_request_template.md).
