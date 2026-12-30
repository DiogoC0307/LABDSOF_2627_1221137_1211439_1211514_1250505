# Rehearsal: Escala from a clean clone (SCRUM-197), Docker Compose, 2026-12-30

The [README](../../../README.md#how-to-run) and [Run locally](../deployment-and-operations.md#run-locally) were followed to the letter from a new clone, as someone who receives the repository would do: start the stack, fill it with the demo data and do the principal journey. Then the same with the IPMA simulator, and with no network.

- **Who:** Claude Code (an AI session), for Diogo Pereira, on their computer. **No person did it**, so it does not close the first box of [Done when](../deployment-and-operations.md#done-when).
- **Version:** `main` at `85b9370`, which is not v0.5.0. The texts were corrected on `main` at `3ae7055`: between the two, nothing changed in `compose.yaml`, the Dockerfiles, `infra/`, `tools/` or these texts.
- **Computer:** Windows 11, AMD Ryzen 5 5600GT, 30 GB of memory, of which Docker had 5.8 GiB. Docker 29.10.2, Docker Compose v5.8.1. Commands in Git Bash.
- **Data:** synthetic only, from [tools/demo-data](../../../tools/demo-data/README.md).

**What was not like a new computer:**

- Other stacks of Escala were on the same computer. So the project had another name (`COMPOSE_PROJECT_NAME`), and the demo data got `ESCALA_WEB_CONTAINER`, as its README says.
- The build used an empty builder of its own, with nothing in the cache. The images of PostgreSQL and RabbitMQ were already on the computer. Their download was timed apart, into that empty builder: 10 seconds for both.
- The network of the computer was not cut. For the runs with no network, the containers were put on an internal Docker network, with a file outside the repository. `web` had a second network, so that port 8000 opened. From `escala-api` and `elegibilidade-worker`, an address on the Internet answered `200` before and nothing after.

## Step log

| Step | Command | Time | Result |
|---|---|---|---|
| Clone | `git clone …` | 5.6 s | 132 MB |
| First start | `docker compose up --build` | 128 s until every service was healthy; 89 s of them to build | Passed |
| "It works when" | The commands of [Run locally](../deployment-and-operations.md#run-locally) | – | Both health checks `200` and `UP`. The shift is created (`201`), and the list shows its slot `ELIGIBLE`. `401` with no token, `403` as member and as admin. The shift was created again with the simulator and no network, where the health was read from inside the containers, because ports 8080 and 8081 do not open on an internal network |
| Demo data | `docker compose -f tools/demo-data/compose.yaml run --rm demo-data` | 5.4 s | 12 members, this week and the next one published, and the week after it prepared. The second time it adds nothing |
| Principal journey | The steps of [tools/demo-data](../../../tools/demo-data/README.md#the-principal-journey), in Chromium | 20 s | 9 of 9 at 360 px and 9 of 9 at 1280 px |
| Second start, data kept | `docker compose down`, then `docker compose up --build` | 43 s | The data is still there |
| IPMA simulator | `IPMA_BASE_URL=http://ipma-sim:8090 docker compose --profile evaluation up --build` | 47 s | Journey 9 of 9 at both widths. The fire risk is the one of 21 November, with the warning that it may be out of date |
| No network | The same, with `--no-build --pull never` | 44 s | Journey 9 of 9 at both widths. The browser asked nothing outside the computer |
| No network, without the simulator | `docker compose up --no-build --pull never` | 36 s | It starts. The line of the fire risk does not show |
| Dashboard | The profile [`observability`](../deployment-and-operations.md#profiles) | 60 s until Grafana and the API answered | *Escala - operations* opens, with metrics of both services and the traces of `escala-api` |

## Memory and disk

From `docker stats` and `docker system df`. Less memory was not tried.

| What | Memory | Disk |
|---|---|---|
| Build | Up to 2714 MiB | 6.2 GB of build cache |
| Stack, before the journey | 1.1 GiB | 2.1 GB of images, 0.1 GB of volumes |
| Stack, after the journey | 1.15 GiB | The same |
| With the profile `evaluation` | 1.05 GiB | 0.25 GB more (`node:24-alpine`, which the demo data also uses) |
| With the profile `observability` | 1.5 GiB | 1.6 GB more |

Images that share layers are counted once.

## Result

**Passed:** with only Git and Docker, the stack starts and the principal journey works with the commands of the README, also with no network. No error of the code stopped it.

What was wrong or missing was in the texts. They were corrected in the README and in [Deployment and Operations](../deployment-and-operations.md) with this record:

| Seen | Corrected |
|---|---|
| After the profile `evaluation`, `docker compose down` leaves the simulator running and does not remove the network | Both texts say to name the profile |
| The page opens 12 to 16 seconds before the API, and says "Escala is not answering. Try again in a moment." | Both texts say to wait and reload |
| The simulator has no health check, so "every service as healthy" is not true with it | Said in "It works when" |
| The shift of "It works when" has only a date, and the week in the app does not show it. The "form to create a piquete" is no longer there | Said in "It works when", with the link to the demo data |
| In Windows PowerShell 5.1, `&&`, `NAME=value docker …` and `TOKEN=$(…)` fail | The document says to use Git Bash |
| With no network, the demo data needs `node:24-alpine` already on the computer | Said in both texts |
| `.env.example` does not have 17 of the variables that `compose.yaml` reads | The configuration table has them |
| "The repository has no seed data yet", "every merge to `main` is deployed here", the profiles "are not built yet", the folder tree, 7 days of traces on the cluster | Corrected |
| The list of what cannot run in this environment was a TODO | [Known limitations in the evaluation environment](../deployment-and-operations.md#known-limitations-in-the-evaluation-environment) |

## From a zip, without Git

The code is also delivered as a zip, which has no `.git` folder. On the same day and computer, `main` at `3ae7055` was made into a zip, opened in an empty folder outside any repository, and run from there.

```bash
git -c core.autocrlf=false archive --format=zip --prefix=escala/ -o escala.zip 3ae7055
```

For another version, only the commit at the end changes. The zip ends with the full commit id: `tail -c 40 escala.zip` shows it. It has 1243 files and 60.8 MB.

`-c core.autocrlf=false` matters on Windows. Without it, a Git with `core.autocrlf=true` writes 938 of the files with Windows line endings, and the four scripts of `infra/scripts` do not run in bash on Linux.

| Step | Command | Time | Result |
|---|---|---|---|
| Open the zip | `Expand-Archive`, in PowerShell | 14 s | 1243 files. `git rev-parse` fails there, as it should |
| First start | `docker compose up --build`, with an empty builder | 153 s until every service was healthy | Passed |
| Demo data | The command of [tools/demo-data](../../../tools/demo-data/README.md) | 6 s | 12 members and the three weeks |
| Principal journey | As above | 19 s | 9 of 9 at 360 px and 9 of 9 at 1280 px |
| Only PowerShell 5.1, with Git taken out of the `PATH` | Start and stop. The demo data too, before Git was taken out | 37 s until every service was healthy, with the images already built | Passed |
| Browser test of the principal journey | `npm ci` and `npx playwright test principal`, in `e2e` | 10 s | 6 of 6 |
| Build and test `elegibilidade-worker` | `./mvnw verify` | 7 min 42 s | 388 of 388 |
| Build and test `escala-api` | `./mvnw verify` | 13 min 40 s | 612 of 612 |
| Build and test the web app | `npm ci`, `npm run build` and `npm run test:ci` | 62 s | 667 of 667 |

**Nothing in the zip needs Git, except the `git clone` of the instructions.** They now say what to do with a zip. The last three rows ran in Git Bash, with JDK 21 and Node.js 22.24. As above, the project had another name, because other stacks of Escala were on the computer.

## Not done

- A person following the README on another computer.
- macOS and Linux, and a computer with less memory or a slow network.
- The app on a real phone.
