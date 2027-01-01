# Rehearsal: Escala from a clean clone (SCRUM-197), Docker Compose, 2026-12-30

The [README](../../../README.md#how-to-run) and [Run locally](../deployment-and-operations.md#run-locally) were followed to the letter from a new clone, as someone who receives the repository would do: start the stack, fill it with the demo data and do the principal journey. Then the same with the IPMA simulator, and with no network.

- **Who:** Claude Code, for Diogo Pereira, on his computer.
- **Version:** `main` at `85b9370`, of 2026-12-29. The corrected texts are those of `main` at `3ae7055`, where the commands and the files they use are the same.
- **Computer:** Windows 11, AMD Ryzen 5 5600GT, 30 GB of memory, of which Docker had 5.8 GiB. Docker 29.10.2, Docker Compose v5.8.1. Commands in Git Bash.
- **Data:** synthetic only, from [tools/demo-data](../../../tools/demo-data/README.md).

**What was not like a new computer:**

- Other copies of Escala were on it, so this one had a project name of its own (`COMPOSE_PROJECT_NAME`).
- The build started with an empty cache, but the images of PostgreSQL and RabbitMQ were already there. Downloading them takes 10 seconds more.
- The network of the computer was not cut. For the runs with no network, the containers were on a Docker network with no way out. Only `web` also had a normal one, so that the page opened. From `escala-api` and `elegibilidade-worker`, an address on the Internet answered `200` before and nothing after.

## Step log

| Step | Command | Time | Result |
|---|---|---|---|
| Clone | `git clone …` | 5.6 s | 132 MB |
| First start | `docker compose up --build` | 128 s until every service was healthy; 89 s of them to build | Passed |
| "It works when" | The commands of [Run locally](../deployment-and-operations.md#run-locally) | – | Both health checks `200` and `UP`. The shift is created (`201`), and the list shows its slot `ELIGIBLE`. `401` with no token, `403` as member and as admin. The same with the simulator and no network, with the health read from inside the containers |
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
| `docker compose up --build` does not build the IPMA simulator, so on a clean computer the command without network stops with `No such image: escala-ipma-sim:latest` ([found by Pedro Costa](#by-a-person-on-31-december)) | Both texts say to build it while there is a network, and give the command |
| When the port 5672 is reserved, the start fails with `ports are not available`. The warning was only in Prerequisites, and was read after the error (Pedro Costa) | Both texts have the error and what to do, for Git Bash and for PowerShell, right after the command |
| Nothing said how to see whether `docker compose up --build` is going well (Pedro Costa) | Both texts say to run `docker compose ps` in another terminal |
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

**Nothing in the zip needs Git, except the `git clone` of the instructions.** They now say what to do with a zip. The last three rows ran in Git Bash, with JDK 21 and Node.js 22.24.

## Again on 31 December

`main` had received the Portuguese texts (SCRUM-199), the direct assignment (SCRUM-86) and the minimum rest in Settings (SCRUM-203), so the steps were run again, by Claude Code on the same computer. A new clone of the branch of this record, with `main` at `3eec908`, was used. The images were built with the build cache of the computer.

| Step | Command | Time until healthy | Result |
|---|---|---|---|
| First start, empty volumes | `docker compose up --build` | 58 s | Every point of "It works when" passed |
| Demo data, twice | As above | – | 12 members and the three weeks. The second time it adds nothing |
| Principal journey | As above, with the browser in English | – | 9 of 9 at 360 px and 9 of 9 at 1280 px |
| Second start, data kept | `docker compose down`, then `docker compose up --build` | 26 s | Passed |
| IPMA simulator, data kept | The profile `evaluation` | 26 s | Journey 9 of 9 at 360 px. The app kept the reading of the real IPMA from the start above, because it is newer than the file of the simulator; the README now says it. `docker compose --profile evaluation down` left no container |
| No network, data kept | The same, with `--no-build --pull never`, and the containers with no way out | 35 s | Journey 9 of 9 at 1280 px |
| Dashboard | The profile `observability` | – | *Escala - operations* is there, and Tempo has traces |

**The language is new.** In a browser in Portuguese, the app opens in Portuguese, and the steps quote it in English. The README, Run locally and the demo data now say it. "English", in the menu of the account, stays after "Sign out" and a reload.

**It uses more memory than on 30 December:**

| When | Memory | Of which `escala-api` |
|---|---|---|
| After the start | 1.35 GiB | 0.8 GiB |
| After one principal journey | 1.4 GiB | 0.85 GiB |
| After two, one after the other | 1.8 GiB | 1.2 GiB |
| Profile `evaluation`, after a journey | 1.7 GiB | 1.1 GiB |
| Profile `observability`, before a journey | 1.7 GiB | 0.9 GiB |

`compose.yaml` sets no memory limit for the two Java services. Each heap may take up to 70% of the memory of Docker, here 4 GiB, so it grows before it is cleaned. On the cluster each service has a limit.

## By a person, on 31 December

- **Who:** Pedro Costa, with help from Claude.
- **Computer:** Windows 11 Home, i9-12900H, 16 GB of memory. Docker 28.4.0, Docker Compose v2.39.4.
- **Version:** a new clone of `main`. The computer already had older images of Escala.

| Step | Result |
|---|---|
| With the network, `docker compose up --build`, without the profile `evaluation` | Passed, after one error: it failed on the port 5672 with `ports are not available`. Then the 6 services were healthy, the piquete reached `ELIGIBLE`, and the 9 steps of the principal journey were right |
| Without network, with the Wi-Fi and the cable disconnected | Passed, but only because the computer had an image of the IPMA simulator, of 5 December. The services were healthy, the piquete reached `ELIGIBLE`, and the 9 steps were right again |
| Without network, after deleting that image | Failed: `No such image: escala-ipma-sim:latest` |
| With the network, `IPMA_BASE_URL=http://ipma-sim:8090 docker compose --profile evaluation up --build`, and then the command without network again | It started, and every service was healthy |

Pedro Costa also reported that nothing showed whether `docker compose up --build` was going well, and that the app opened in Portuguese and had to be changed to English, as the page warns. The answers of the health addresses, and the `401` and `403` of "It works when", were not noted; the rehearsals above have them.

**The rehearsals above did not see the missing image**, because the simulator had been built in the step before the one without network.

### The corrected steps, on the same day

By Claude Code, for Diogo Pereira, on the first computer of this record: a new clone of the corrected branch, with `main` at `569da354`, a project name of its own and no image of the simulator. The images were built with the build cache of the computer. As before, "without network" is the containers with no way out.

| Step | Git Bash | Windows PowerShell 5.1 |
|---|---|---|
| The port, with one that Windows had reserved on this computer in place of 5672 | `ports are not available` | The same error |
| The line of the text, and `docker compose up --build` again | Every service healthy, RabbitMQ on 5673 | The same |
| `docker compose ps` while the images build | An empty list | Not seen |
| The steps as they were, without network | `No such image: semrede-ipma-sim:latest`, the error that Pedro Costa had | Not run |
| `docker compose --profile evaluation build`, with the network | Passed | Passed |
| The command without network | Every service healthy, and the journey 9 of 9 at 360 px | Every service healthy, and the journey 9 of 9 at 1280 px, twice |

In PowerShell 5.1, `echo "RABBITMQ_PORT=5673" >> .env` writes UTF-16, and Docker Compose does not start: `unexpected character`. `Add-Content` works, with and without a `.env` already there.

## Not done

- macOS and Linux, and a computer with less memory or a slow network.
- The app on a real phone.
