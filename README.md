# Escala

**Escala is a mobile roster for the members of a volunteer fire corps: they see their shifts, say when they cannot serve, swap shifts and confirm their presence, and when someone cannot come, only colleagues who are free and qualified are asked to cover.**

Escala is the product of LABDSOF 2026/27 (MSc in Computer Engineering, ISEP).

> **Status (31 December 2026).** Sprint 1 (discovery, design and walking skeleton) and Sprint 2 (the first usable product) are delivered. Sprint 3 is running and ends on 2 January 2027. dev gets the latest `main` at the next manual **Sync** in Argo CD.
>
> **What works on `main`:**
>
> - The admin registers members with their functions, driving licences and certifications, sees which certifications expire soon, and sets the hour limits, the minimum rest and the supervisor's approval in Settings.
> - Members say when they cannot serve, in a form or in their own words. When Escala reads the dates from their text, nothing is saved until they confirm.
> - The supervisor builds the week and publishes it. Each assignment is checked by the eligibility engine of `elegibilidade-worker` (see [Eligibility rules](#eligibility-rules)).
> - Members see their shifts on the phone, confirm that they are coming, ask to swap a shift and accept a swap. When someone cannot come, Escala asks the colleagues who are free and qualified to cover, and the first one who accepts gets the place. When nobody accepts, the supervisor can assign someone directly.
> - A corps can require the supervisor's approval. An accepted swap or cover then waits until the supervisor approves it, or rejects it with a reason.
> - Each member sees how many covers they gave and received in the last 12 months. Only they see it, and they can hide it. The supervisor is warned, with no ranking, when a member covers much more often than the corps' average.
> - Professionals register a shift extension or an off-hours call-out after it happened, and a supervisor approves or rejects it.
> - Members and supervisors get notifications in the app, and the supervisor sees the fire risk of the day (IPMA).
> - The app is in Portuguese or in English. It follows the language of the browser, and each person can change it.
>
> Production runs release [`v0.5.0`](https://github.com/DiogoC0307/LABDSOF_2627_1221137_1211439_1211514_1250505/releases/tag/v0.5.0), which is behind `main`; it gets everything listed here with the final release of Sprint 3, planned for 2 January 2027.
>
> **Planned, not on `main` yet:** the station chief's view.
>
> **Simulated or off:** the sign-in is simulated, with no password (ADR 0006), and all data is synthetic. The AI that reads free text is on in dev and qa and off in production and in Docker Compose, where the form is used (ADR 0011).

## The problem

The station's weekly schedule is built in Excel, printed and posted at the station, and some members share a photo of it in a WhatsApp group. Every change means editing and reprinting it.

- **Checking the schedule.** Members have to go to the station or wait for someone to post an update, so they often rely on an outdated schedule.
- **Keeping track of changes.** Shift extensions caused by emergencies and swaps between members are easily lost before they reach the supervisor.
- **Requesting swaps.** Volunteers and cadets fit their shifts around jobs, school and personal lives, and have no easy way to arrange a swap and know whether it was accepted.

## What Escala does

| User group | Main features |
|---|---|
| Members of the corps | See their shifts on the phone; say when they cannot serve, in their own words (AI reads the text and the member confirms it; a form is always available); swap shifts with each other; confirm their presence. A professional also registers a shift extension or an off-hours call-out, after it happened. When someone cannot come, only colleagues who are free and qualified are asked to cover |
| Supervisor | Build and publish the schedule; is informed of every swap and every cover; approving swaps is optional, per corps; approves or rejects the extra hours of professionals |
| Station chief | *Planned, not built yet:* see who is on shift and who is available, to plan training sessions |

Out of scope: dispatch (who is called to an emergency) and statutory hours. An on-shift board (a Could) is planned for later, not for the first version.

Escala complements the station's existing dispatch app and does not integrate with it: it shows who is on shift, never who was dispatched.

The user journeys, personas and the rest of the product documentation are in the team's Confluence space (see [Documentation](#documentation)).

## Architecture

The web client talks only to `escala-api`. The two backend services talk only through RabbitMQ events: `escala-api` asks for an evaluation or an extraction, and `elegibilidade-worker` answers.

![Escala high-level system architecture](docs/architecture/high_level_system_architecture.png)

| Component                   | Technology               | Responsibility                                                                   |
|-----------------------------|--------------------------|----------------------------------------------------------------------------------|
| `apps/web`                  | Angular PWA              | The client, on members' phones and on the station computers                      |
| `apps/escala-api`           | Spring Boot (Java)       | People, rosters, slots, unavailability, requests and audit                       |
| `apps/elegibilidade-worker` | Spring Boot (Java)       | Evaluations, extractions and observed risk; talks to IPMA and the language model |
| RabbitMQ                    | Message broker           | Asynchronous events between the two services                                     |
| PostgreSQL                  | One database per service | No service reads another service's database                                      |

The two backend services are deployed independently. The full design is in [docs/architecture/technical-design.md](docs/architecture/technical-design.md) and the decisions behind it are in [docs/adr/](docs/adr/README.md).

### Eligibility rules

Whether a member can take a shift is decided by fixed rules, never by AI (ADR 0007). The engine on `main` is version `REGRAS_V7`, and every evaluation stores the version that decided it. Production (`v0.5.0`) still runs an earlier version, `REGRAS_V1`.

| Rule | A member can take a shift only when they |
|---|---|
| RN01 | are on the active roster |
| RN02 | hold the certification the shift requires (TAS), valid on the day it starts |
| RN03 | hold the driving licence class the shift requires, valid on the day it starts |
| RN05 | are not on another shift at the same time |
| RN06 | did not say that they cannot serve then |
| RN07 | have enough rest between it and their other shifts: 11 h, and more after the long shifts of a professional |
| RN08 | are within the age limit of the active roster |
| RN12 | stay within the weekly hours of a professional or of a volunteer |
| RN13 | (volunteers) would not have night shifts on two nights in a row |
| RN14 | (volunteers) would serve under 12 h in it; the limit is configured |

The other rules, and what is tested for each one, are in the [test strategy](docs/testing/test-strategy.md).

## Repository layout

One monorepo, one folder per deployable component.

```
.
├── apps/
│   ├── escala-api/             Spring Boot 4 (Java 21, Maven), port 8080
│   ├── elegibilidade-worker/   Spring Boot 4 (Java 21, Maven), port 8081
│   └── web/                    Angular 22 PWA, port 4200 (8000 in Compose)
├── contracts/                  openapi.yaml and events/ (JSON Schema of the envelope and the five events)
├── tools/
│   ├── demo-data/              one command that fills an empty Escala with a synthetic fire corps
│   ├── ipma-sim/               simulator of the IPMA API, with its fixtures (Compose profile `evaluation`)
│   └── load/                   load test (k6) and its results
├── e2e/                        Playwright tests in a browser: the principal journey, the screens, accessibility
├── infra/
│   ├── compose/                nginx.conf of the web container in Compose
│   ├── rabbitmq/               setup.sh (users, permissions) and definitions.json (exchanges, queues, policies)
│   ├── observability/          Tempo, Prometheus and Grafana settings, and the dashboard, for the Compose profile `observability`
│   ├── k8s/                    Kustomize manifests: dev, qa, prod and observability
│   ├── argocd/                 Argo CD applications and ingress
│   ├── cluster/                cluster-wide settings (certificate issuer)
│   ├── backup/                 copy of the database backups outside the cluster, and its test
│   └── scripts/                seal-secrets, db-access, rabbitmq-ui (.sh and .ps1); seal-claude-token (.sh)
├── compose.yaml                one command to run everything locally
├── docs/                       ADRs, technical design, test strategy, AI evaluation, operations, security, releases, reports, deliveries
├── .github/                    CODEOWNERS, pull request template, workflows
└── README.md
```

## How to run

Prerequisites: Docker with Docker Compose v2, and Git to clone the repository. Nothing else: the images build with multi-stage Dockerfiles, so no JDK or Node.js is needed on your machine.

```bash
git clone https://github.com/DiogoC0307/LABDSOF_2627_1221137_1211439_1211514_1250505.git
cd LABDSOF_2627_1221137_1211439_1211514_1250505
docker compose up --build
```

If you received the code as a zip, you do not need Git: open the zip, and run only the last command, in the folder that has `compose.yaml`.

To see how it is going, run `docker compose ps` in another terminal, in the same folder. The list is empty while the images build; after that, every service should become `healthy`.

If it stops with the error `ports are not available` for the port 5672, Windows reserved that port or another program uses it. Write another port in `.env`, and run `docker compose up --build` again:

- in Git Bash: `echo "RABBITMQ_PORT=5673" >> .env`
- in PowerShell: `Add-Content .env "RABBITMQ_PORT=5673"`. Do not use `>>` there: Windows PowerShell 5.1 then writes a file that Docker Compose cannot read

The first build takes several minutes (Maven and npm downloads); later runs use the cache. The time, memory and disk that it took on one computer are in [Prerequisites](docs/operations/deployment-and-operations.md#prerequisites) and [Run locally](docs/operations/deployment-and-operations.md#run-locally). The stack starts the web app, both backend services, one PostgreSQL per service and RabbitMQ:

| What | Where | Credentials |
|---|---|---|
| Web (Angular, proxies `/api/` to `escala-api`) | http://localhost:8000 | none |
| `escala-api` | http://localhost:8080/actuator/health | none |
| `elegibilidade-worker` | http://localhost:8081/actuator/health | none |
| Database of `escala-api` (PostgreSQL) | `localhost:5432`, database `escala` | user `escala`, password `escala_local` |
| Database of `elegibilidade-worker` (PostgreSQL) | `localhost:5433`, database `elegibilidade` | user `elegibilidade`, password `elegibilidade_local` |
| RabbitMQ management UI | http://localhost:15672 | user `escala`, password `escala_local` |
| RabbitMQ (AMQP, for the services) | `localhost:5672` | same as above |

These are throwaway local values. To change them or the ports, copy `.env.example` to `.env` and edit it (`.env` is git-ignored). RabbitMQ creates its users, exchanges and queues right after it starts, from `infra/rabbitmq/setup.sh` and `infra/rabbitmq/definitions.json`; each backend service connects with its own RabbitMQ user (see [Security, backups and observability](#security-backups-and-observability)). The databases and RabbitMQ are published on `127.0.0.1` only, so they are not reachable from other machines.

The web page opens some seconds before the API. If it says "Escala is not answering. Try again in a moment.", wait and reload it.

In a browser in Portuguese, the app opens in Portuguese. These instructions quote it in English: to change it, sign in, open the circle with the initials and choose "English". The choice stays on that browser.

The stack starts empty. When http://localhost:8000 shows the synthetic users, `docker compose -f tools/demo-data/compose.yaml run --rm demo-data`, in another terminal, fills it with a synthetic fire corps, and [tools/demo-data](tools/demo-data/README.md) shows the principal journey step by step.

Open http://localhost:8000 and pick one of the synthetic users; there is no password. The AI is off unless `AI_ENABLED=true` is set, and the fire risk comes from the real IPMA API. To use the IPMA simulator instead, so that the result does not depend on the network (in PowerShell, set `$env:IPMA_BASE_URL = "http://ipma-sim:8090"` first and run only the `docker compose` part):

```bash
IPMA_BASE_URL=http://ipma-sim:8090 docker compose --profile evaluation up --build
```

The simulator answers with the file saved from IPMA on 21 November 2026, so on an empty stack the app shows that risk with its age and the warning that it may be out of date. If the stack already read the real IPMA, the app keeps that reading, because it is newer.

The simulator's stack also runs with no network at all, but prepare it while there is one. Run the demo data once, because it downloads the image `node:24-alpine`. Then build the simulator, because `docker compose up --build` alone does not (the same command in PowerShell):

```bash
docker compose --profile evaluation build
```

After that, with no network (in PowerShell, set the variable first, as above):

```bash
IPMA_BASE_URL=http://ipma-sim:8090 docker compose --profile evaluation up --no-build --pull never
```

What cannot run this way, and the evidence for it, is in [Known limitations in the evaluation environment](docs/operations/deployment-and-operations.md#known-limitations-in-the-evaluation-environment).

Other useful commands:

```bash
docker compose up --build -d            # start in the background
docker compose ps                       # every service should be running or healthy
docker compose logs -f escala-api       # follow one service's logs
docker compose up --build escala-api    # rebuild and restart one service after changing its code
docker compose down                     # stop, keep the data
docker compose down -v                  # stop and delete the databases and the broker's data
```

If you started it with a profile, name it when you stop it too, for example `docker compose --profile evaluation down`. Without it, the simulator keeps running.

To work on a service from your IDE, start only the infrastructure with `docker compose up -d pg-escala-api pg-elegibilidade-worker rabbitmq`, then run `./mvnw spring-boot:run` in the service folder (or the Spring Boot run configuration of your IDE) with no extra flags, or `npm start` for the web app as described below. When no Spring profile is active, a service uses the profile `ide` (`src/main/resources/application-ide.properties`), which points at the throwaway values of that infrastructure on `localhost` (the same as `.env.example`) and sets `spring.rabbitmq.dynamic=false`, because the per-service RabbitMQ logins may not declare exchanges or queues. Environment variables override it. If you changed a host port in `.env` (for example `ESCALA_DB_PORT=5434` because port 5432 is already used), pass the same port to the service, e.g. `SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5434/escala`; for RabbitMQ use `SPRING_RABBITMQ_PORT`.

Environments, configuration, deployment and rollback are described in [docs/operations/deployment-and-operations.md](docs/operations/deployment-and-operations.md).

## How to build and test

Prerequisites for development: JDK 21 and Node.js 22.22.3+ or 24.15+ (the minimum of Angular 22).

```bash
# Backend services (run in apps/escala-api or apps/elegibilidade-worker)
./mvnw verify            # build, tests and JaCoCo coverage report (target/site/jacoco)
./mvnw spring-boot:run   # escala-api on :8080, elegibilidade-worker on :8081 (health: /actuator/health)

# Frontend (run in apps/web)
npm ci
npm run build            # production build in dist/web
npm run test:ci          # unit tests (Vitest) with coverage in coverage/web
npm start                # dev server on :4200
```

The end-to-end test of the principal journey runs against a running stack; how to run it is in [e2e/README.md](e2e/README.md).

The continuous integration pipeline is [.github/workflows/build.yml](.github/workflows/build.yml): it builds, tests and analyses the three components with SonarQube on every pull request and push to `main`. It also lints the API contract and runs the end-to-end test. Its `security` job scans the history for secrets (gitleaks), checks the dependencies (`npm audit`, OSV-Scanner) and writes a CycloneDX SBOM; it does not fail the build yet. Its stages are described in [.github/workflows/README.md](.github/workflows/README.md). Test types, tools and the test-case convention are in [docs/testing/test-strategy.md](docs/testing/test-strategy.md).

## Environments and deployment

Escala runs in three environments on one Kubernetes cluster (k3s on a single VM). Each environment is its own namespace with its own databases, RabbitMQ and secrets; nothing is shared between them.

| Environment | Namespace | URL | Manifests published when | Image tag | Gate |
|---|---|---|---|---|---|
| dev  | `escala-dev`  | https://escala-dev.duckdns.org  | every merge to `main` | commit SHA | a manual **Sync** in Argo CD |
| qa   | `escala-qa`   | https://escala-qa.duckdns.org   | every push to a `release/X.Y.Z` branch | `X.Y.Z-rc.<run>` | a manual **Sync** in Argo CD |
| prod | `escala-prod` | https://escala-prod.duckdns.org | a GitHub Release `vX.Y.Z` is published | `X.Y.Z` | approval of the GitHub Environment `production` (if enabled) and a manual **Sync** in Argo CD |

The API is reachable under `/api/` of each URL, for example `https://escala-dev.duckdns.org/api/actuator/health`. The worker is internal and has no public URL. Each environment has one PostgreSQL per service (`escala-api` and `elegibilidade-worker`) and one RabbitMQ.

### Deployment process

```mermaid
flowchart LR
  PR["Pull request"] -->|"CI: build, test, Sonar"| MAIN["main"]
  MAIN -->|"build images, tag = SHA"| DEV["deploy/dev branch"]
  REL["release/X.Y.Z branch"] -->|"build images, tag = X.Y.Z-rc.N"| QA["deploy/qa branch"]
  TAG["Release vX.Y.Z"] -->|"retag the QA-tested images"| PROD["deploy/prod branch"]
  DEV --> ARGO["Argo CD in the cluster"]
  QA --> ARGO
  PROD --> ARGO
  ARGO -->|"applies the manifests"| K8S["Kubernetes"]
```

1. **Build.** GitHub Actions builds one image per component, each from the Dockerfile in its own `apps/` folder, and pushes it to GitHub Container Registry (`ghcr.io/diogoc0307/...`).
2. **Publish the manifests.** The pipeline takes the environment's folder `infra/k8s/<env>`, sets the new image tag, renders the final manifests and pushes them to the branch `deploy/<env>`. `git log deploy/prod` is the history of everything ever deployed to production.
3. **Apply.** Argo CD, running in the cluster, watches the `deploy/<env>` branch and applies it. The pipeline never holds cluster credentials. A person clicks **Sync** in Argo CD, one environment at a time: prod never syncs by itself, and automatic sync has been off in dev and qa since 29 November 2026 (see [Deployment and Operations](docs/operations/deployment-and-operations.md)).

The workflows are in `.github/workflows`: `build-images.yml` (build and push), `deploy.yml` (render and publish), and `deploy-dev.yml`, `deploy-qa.yml`, `deploy-prod.yml` (the triggers). The Kubernetes files are in `infra/k8s/<env>/`, with one folder per service (`escala-api`, `elegibilidade-worker`, `web`) and a `shared` folder (namespace, RabbitMQ).

### Releasing (git flow)

`main` is the integration branch and its manifests go to dev. Releases are cut from it.

1. **Cut a release (qa).** `git checkout main && git pull && git checkout -b release/1.2.0 && git push -u origin release/1.2.0`. The pipeline publishes the manifests of qa; click **Sync** on `escala-qa` in Argo CD and test there.
2. **Fix what qa finds.** Branch from `release/1.2.0` and open a pull request into `release/1.2.0`; each merge publishes a new candidate, which needs a **Sync** too. Fixes only, no new features.
3. **Release (prod).** On GitHub, Releases, Draft a new release: tag `v1.2.0`, target `release/1.2.0` (the last commit qa tested), Publish. The pipeline checks that the tag is on `release/1.2.0`, retags the exact images qa tested (nothing is rebuilt) and publishes `deploy/prod`. Approve the `production` environment if asked, then click **Sync** on `escala-prod` in Argo CD.
4. **Finish.** Open a pull request `release/1.2.0` into `main` so the fixes made during qa are not lost, then delete the release branch.
5. **Hotfix on prod.** Branch `release/1.2.1` from the tag `v1.2.0`, fix, let qa test it, publish `v1.2.1` and merge it back into `main`.
6. **Rollback (one command).** Run the `Rollback` workflow with the target environment and previous tag (check `git log -n 5 deploy/prod` for recent tags; omit a leading `v` for release tags such as `0.3.0`):
   ```bash
   gh workflow run rollback.yml -f environment=prod -f tag=0.3.0
   ```
   It verifies the images exist in GHCR and publishes that tag's rendered manifests to `deploy/prod` (then click **Sync** on that environment in Argo CD). Kubernetes keeps no old ReplicaSets (`revisionHistoryLimit: 0` on every Deployment), so `kubectl rollout undo` is not available. A rollback was rehearsed on qa on 2026-11-01 and took a little over a minute. Details in [Rollback](docs/operations/deployment-and-operations.md#rollback).

## Security, backups and observability

### Network exposure

The VM accepts connections only on port 22 (SSH) and ports 80 and 443 (HTTPS through the Traefik ingress); the setup guide opens nothing else in the Azure network security group. RabbitMQ (5672 and 15672), PostgreSQL (5432), Tempo and Loki are internal services of the cluster: they exist only on the cluster network and are **not published on the VM**. (The cluster runs on k3s, not on plain Docker, so the "internal network" is the Kubernetes cluster network.) Two NetworkPolicies, enforced by k3s, add a second lock:

- RabbitMQ accepts AMQP (5672) only from `escala-api` and `elegibilidade-worker`: `infra/k8s/<env>/shared/networkpolicy.yaml`.
- Each database accepts connections only from its own service and from its backup job: `infra/k8s/<env>/<service>/networkpolicy.yaml`.

Administrators reach a database or the RabbitMQ management UI only through `kubectl port-forward` (the scripts `infra/scripts/db-access` and `infra/scripts/rabbitmq-ui`), which needs the cluster's kubeconfig and the SSH tunnel to the VM. Today only Diogo Costa has both; personal SSH keys and read-only access for the other members are planned in SCRUM-92. With Docker Compose the databases and RabbitMQ are bound to `127.0.0.1`, so only your own machine reaches them.

### RabbitMQ: one user per service

Each service connects with its own RabbitMQ user and can only touch its own queues; the shared admin user is for people and is not used by the services.

| User | Used by | Can publish to | Can create and read queues | Management UI |
|---|---|---|---|---|
| `escala-api` | `escala-api` | exchanges `escala.events`, `escala.retry`, `escala.dlx` | `api.*` only | no |
| `elegibilidade-worker` | `elegibilidade-worker` | the same three exchanges | `worker.*` only | no |
| `escala` | people (operations) | everything | everything | yes |

- **Configuration file:** [`infra/rabbitmq/setup.sh`](infra/rabbitmq/setup.sh) holds the users and their permissions (`configure`, `write`, `read` patterns). It runs inside the broker right after it starts and is safe to run again. The queues and exchanges are in [`infra/rabbitmq/definitions.json`](infra/rabbitmq/definitions.json). In the cluster both files are embedded in `infra/k8s/<env>/shared/rabbitmq-config.yaml` and loaded by `shared/rabbitmq.yaml`; with Docker Compose `compose.yaml` mounts them. Keep the copies in the three `rabbitmq-config.yaml` files equal to the originals when you change either file.
- **Passwords** are random and different per environment: `rabbitmq-escala-api` and `rabbitmq-elegibilidade-worker` (one encrypted file in each service's folder, `sealed-secret-rabbitmq.yaml`) and `rabbitmq-credentials` for the admin (`shared/sealed-secret.yaml`).
- **Limit of the model:** permissions are by exchange and queue name, not by routing key, so both services can publish to the three exchanges. A service cannot read or create the other service's queues.
- **Check it:** `kubectl -n escala-dev exec rabbitmq-0 -- rabbitmqctl list_permissions -p /` shows what each user may do.

### Where the passwords are stored

| Where | What is there |
|---|---|
| Git | Only **encrypted** `sealed-secret*.yaml` files. They can be decrypted only by the Sealed Secrets controller in the cluster. |
| Cluster | Kubernetes Secrets in each namespace (`db-escala-api`, `db-elegibilidade`, `rabbitmq-credentials`, `rabbitmq-escala-api`, `rabbitmq-elegibilidade-worker`, `grafana-admin`, and `claude-code-auth` in dev and qa only), created by the controller from the sealed files. They live in k3s's datastore on the VM (`/var/lib/rancher/k3s/server/`, readable only by root). |
| Containers | Passed to the pods as environment variables from the Secrets. They are **not** in a `.env` file on the VM, not in Docker secrets, and not in the images. |
| Your machine (Docker Compose) | Throwaway defaults in `compose.yaml` or your git-ignored `.env`. |

k3s does not encrypt Secrets at rest by default. Enable it once on the VM. This follows the k3s documentation, "Enable Secrets Encryption on an Existing Cluster" (tested on k3s v1.36.5); the order matters, and `reencrypt` is not part of this procedure:

```bash
sudo k3s secrets-encrypt enable
echo 'secrets-encryption: true' | sudo tee -a /etc/rancher/k3s/config.yaml
sudo systemctl restart k3s
sudo k3s secrets-encrypt status        # expect: Disabled, stage start
sudo k3s secrets-encrypt rotate-keys   # expect: keys rotated, reencryption finished
sudo systemctl restart k3s
sudo k3s secrets-encrypt status        # expect: Enabled, reencrypt_finished
```

The encryption key lives on the VM in `/var/lib/rancher/k3s/server/cred/encryption-config.json`; do not delete it, because the Secrets stored in the datastore cannot be read without it.

`infra/scripts/seal-secrets` only creates files that do not exist yet, so running it again never changes the password of a database that is already running. To rotate, run it with `-Force` (`--force` in bash) for that environment, then change the password inside PostgreSQL to match (`ALTER USER ... PASSWORD '...'`), because PostgreSQL sets its password only when its volume is first created. Back up the Sealed Secrets key outside Git; without it the committed files cannot be decrypted on a rebuilt cluster.

The Claude Code CLI token of `elegibilidade-worker` (`claude-code-auth`, key `token`, dev and qa only) is not random, so `seal-secrets` does not create it. Seal it with `bash infra/scripts/seal-claude-token.sh` (`--force` to renew it, before it expires after one year): paste the token from `claude setup-token` at the hidden prompt, then commit `infra/k8s/dev/elegibilidade-worker/sealed-secret-claude.yaml` and `infra/k8s/qa/elegibilidade-worker/sealed-secret-claude.yaml`. The steps and the check are in [Secrets handling](docs/operations/deployment-and-operations.md#secrets-handling).

### Database backups

Every database is backed up every night at 03:00 (Europe/Lisbon) by a Kubernetes CronJob, in each environment. A backup contains **only the database** of that service (a `pg_dump` of that one database in PostgreSQL's custom format); it does not include the service itself, its code, its configuration, its Secrets or any other component. It is written to a 2 Gi volume (`backups-pg-<service>`), and **dumps older than 7 days are deleted** by the same job. The files are `infra/k8s/<env>/<service>/backup.yaml`.

```bash
kubectl -n escala-prod get cronjob                                   # schedule and last run
kubectl -n escala-prod create job --from=cronjob/backup-pg-escala-api backup-now   # run one now
kubectl -n escala-prod exec pg-escala-api-0 -- ls -lh /backups       # the available backups
kubectl -n escala-prod cp pg-escala-api-0:/backups/<file>.dump ./escala-prod.dump  # copy one to your computer
# restore (replaces the data of that database; stop the service's writes first):
kubectl -n escala-prod exec pg-escala-api-0 -- pg_restore -U escala -d escala --clean --if-exists --no-owner /backups/<file>.dump
```

After each dump, the same job copies it to Azure Blob Storage, outside the cluster, and keeps those copies 7 days too (SCRUM-91), so losing the VM does not lose the backups. Setup, cost and the restore from that copy: [Backups outside the cluster and restore](docs/operations/deployment-and-operations.md#backups-outside-the-cluster-and-restore-scrum-91). RabbitMQ is not backed up. On `main` its queues are on a volume, so they survive a restart of the pod (SCRUM-155); in `v0.5.0` they do not. What must not be lost is in the databases (see the outbox in ADR 0009).

### Container logs

There are two layers:

1. **On the VM**, Kubernetes rotates each container's log files by **size**, not by date (default 10 Mi, 5 files). Make it explicit in `/etc/rancher/k3s/config.yaml`, then restart k3s:
   ```yaml
   kubelet-arg:
     - "container-log-max-size=10Mi"
     - "container-log-max-files=5"
   ```
   This only bounds the disk used by the files on the node; it does not keep anything for 90 days.
2. **Centrally, kept for 90 days.** Grafana Alloy collects the logs of every pod in the `escala-*` namespaces and sends them to Loki, which **keeps them for 90 days and then deletes them automatically** (`retention_period: 2160h` in `infra/k8s/observability/loki/configmap.yaml`). Logs are searched in Grafana, Explore, Loki, for example `{namespace="escala-prod", app="escala-api"}`.

With Docker Compose the container logs rotate at 10 Mi and 5 files per container (`x-logging` in `compose.yaml`).

### Traces and logs in Grafana

Grafana (https://escala-grafana.duckdns.org) shows distributed traces, logs and metrics for all environments.

```mermaid
flowchart LR
  API["escala-api (OpenTelemetry Java agent)"] -->|"traces, OTLP"| TEMPO["Tempo (3 days)"]
  WORKER["elegibilidade-worker (OpenTelemetry Java agent)"] -->|"traces, OTLP"| TEMPO
  PODS["logs of the escala-* pods"] --> ALLOY["Alloy"] --> LOKI["Loki (90 days)"]
  TEMPO --> GRAFANA["Grafana"]
  LOKI --> GRAFANA
  PROM["Prometheus (7 days, 2GB)"] -->|"scrapes /actuator/prometheus every 30 s"| API
  PROM -->|"scrapes /actuator/prometheus every 30 s"| WORKER
  PROM --> GRAFANA
```

- **How tracing is added:** the Java images include the OpenTelemetry Java agent (`/otel/opentelemetry-javaagent.jar`, version set by `OTEL_AGENT_VERSION` in the Dockerfiles) and the ConfigMaps switch it on with `JAVA_TOOL_OPTIONS`. No application code is needed: the agent records HTTP requests, database queries and RabbitMQ publish and consume, and carries the trace across RabbitMQ from one service to the other. To turn it off, remove `JAVA_TOOL_OPTIONS` from the ConfigMap.
- **Logs and traces are linked:** log lines contain `[traceId,spanId]` (`LOGGING_PATTERN_LEVEL`), so Grafana can jump from a log line to its trace and from a span to the logs of that pod.
- **Use it:** log in as `admin`; the password is in the Secret `grafana-admin`:
  ```powershell
  [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String((kubectl -n observability get secret grafana-admin -o jsonpath="{.data.admin-password}")))
  ```
  Then Explore, Tempo, Search by service name (`escala-api` or `elegibilidade-worker`). Kubernetes health probes call `/actuator/health` every few seconds, so hide that noise with the TraceQL query `{ name !~ ".*actuator.*" }`. Environments are told apart by the resource attribute `deployment.environment`.
- **Files:** `infra/k8s/observability/` (one folder per component: `tempo`, `loki`, `alloy`, `prometheus`, `grafana`), deployed by the Argo CD application `escala-observability`, which follows `main`. Traces are kept 3 days (`block_retention` in `tempo/configmap.yaml`), and 7 days with Docker Compose.
- **One-time setup:** create the DuckDNS name `escala-grafana` (same IP as the others), run `infra/scripts/seal-secrets observability`, merge, then `kubectl apply -f infra/argocd/apps.yaml`. That file still has automatic sync on for dev and qa, so applying it again turns it back on.
- **Metrics:** one Prometheus for the three environments scrapes `/actuator/prometheus` of `escala-api` and `elegibilidade-worker` straight from their pods every 30 s (pod discovery in the `escala-*` namespaces, so the deployments need no annotation) and keeps 7 days, at most 2GB. The web proxy forwards only `/api/actuator/health`, so no other Actuator endpoint is reachable through the ingress (SCRUM-97).
- **Cost:** the five components add 1472Mi of memory limits to the VM, about 1.4 GiB (Prometheus: 256Mi, request 96Mi). Check `kubectl top nodes`; if the VM runs short, scale the dev or qa environment down first.

To try it on your machine (traces, metrics and the dashboard; the logs stay in `docker compose logs`):

```powershell
$env:JAVA_TOOL_OPTIONS = "-javaagent:/otel/opentelemetry-javaagent.jar"
$env:OTEL_JAVAAGENT_ENABLED = "true"
docker compose --profile observability up --build -d
```

Then open http://localhost:3000 (user `admin`, password `admin_local`), Explore, Tempo, and make a request to http://localhost:8000 or http://localhost:8080/actuator/health. The dashboard **Escala - operations** is in Dashboards, folder *Escala*.

## Documentation

| Where                                                                                                       | What                                                                                       |
|-------------------------------------------------------------------------------------------------------------|--------------------------------------------------------------------------------------------|
| [docs/README.md](docs/README.md)                                                                            | How the documentation is organised                                                         |
| [docs/architecture/](docs/architecture/)                                                                    | Technical design, domain model and architecture diagrams (PlantUML sources and images)     |
| [docs/adr/](docs/adr/README.md)                                                                             | Architecture decision records and their index                                              |
| [docs/testing/test-strategy.md](docs/testing/test-strategy.md)                                              | Test strategy                                                                              |
| [docs/operations/deployment-and-operations.md](docs/operations/deployment-and-operations.md)                | Deployment and operations                                                                  |
| [docs/ai/](docs/ai/) | Evaluation of the AI that reads free text, next to the rule-based baseline |
| [docs/security/](docs/security/README.md) | Threat model and data flow diagrams |
| [docs/releases/](docs/releases/) | Release notes |
| [docs/reports/](docs/reports/)                                                                              | Sprint reports                                                                             |
| [docs/deliveries/](docs/deliveries/README.md)                                                               | What was delivered on Moodle at the end of each sprint                                     |
| [Confluence space](https://isep-team-apn94608.atlassian.net/wiki/spaces/L) (team access)                    | Problem, research, vision, personas, user journeys, requirements, backlog and sprint pages |
| [Jira project `SCRUM`](https://isep-team-apn94608.atlassian.net/jira/software/projects/SCRUM) (team access) | Backlog, sprints, decisions and feedback                                                   |

## How we work

- **`main` is protected.** It changes only through a pull request approved by another member; nobody approves their own pull request.
- **Branches** are short-lived and named `<type>/SCRUM-<n>-<short-description>`, for example `docs/SCRUM-10-readme`.
- **Commits** follow [Conventional Commits](https://www.conventionalcommits.org/) and carry the Jira key: `<type>(<scope>): <summary> (SCRUM-<n>)`.
- **Pull requests** are one per Jira issue and use the [pull request template](.github/pull_request_template.md).

The complete rules are on the Confluence page *Git, Pull Request and Jira Rules*.

## Team

| Name          | Student no. | GitHub                                                           | Role                     |
|---------------|-------------|------------------------------------------------------------------|--------------------------|
| Diogo Pereira | 1221137     | [@DiogoPereira-1221137](https://github.com/DiogoPereira-1221137) | Product Owner, Developer |
| Diogo Sousa   | 1250505     | [@diogojms2](https://github.com/diogojms2)                       | Scrum Master, Developer  |
| Pedro Costa   | 1211439     | [@PPedroC](https://github.com/PPedroC)                           | Developer                |
| Diogo Costa   | 1211514     | [@DiogoC0307](https://github.com/DiogoC0307)                     | Developer                |

## AI usage and third-party material

Parts of the documentation were drafted with AI assistance (Claude) and reviewed by a team member before being merged. The prompt used to generate the documentation templates is kept in [docs/claude-code-docs-templates-prompt.md](docs/claude-code-docs-templates-prompt.md), and each pull request states which parts were AI-assisted. The full record of AI tools and third-party material is on the Confluence page *AI Usage and Third-Party Attribution*.

The Product Vision Board and the persona sheets in the reports are based on templates by Roman Pichler (romanpichler.com), licensed under CC BY-SA 4.0.