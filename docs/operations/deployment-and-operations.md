# Deployment and Operations

| Field | Value |
|---|---|
| Status | Draft |
| Owner | Diogo Costa |
| Contributors | Diogo Pereira, Pedro Costa (from the git history of `infra/`, `.github/` and the Dockerfiles) |
| Deliverable | Sprint 1 · #10 Walking Skeleton (Containerized deployment); Sprint 2 · #11 CI/CD pipeline; Final submission · #3 Deployment instructions |
| Sources | Assignment §6.7, §6.8, §8.4, §8.5, §9, §11, §12 |
| Confluence page | **10 · Walking Skeleton**, **07 · Technical Design** |
| Last updated | 2026-12-31 |

> **ℹ️ About this document.** How to run, configure, deploy, roll back and operate Escala, plus the runbook for its degraded modes. It is the "Deployment and operation guide" of assignment §9 and the "Deployment instructions" of §12: the teaching staff follow it to run the product, and the team follows it on demo day. The architecture behind it is in the [Technical Design](../architecture/technical-design.md); the tests that prove the runbook are in the [Test Strategy](../testing/test-strategy.md). Keep the quick start in the [repository README](../../README.md) identical to [Run locally](#run-locally).

## Environments

Every environment uses synthetic data only (§11); no real corps member appears in any of them. A database starts empty. On Docker Compose, one command fills it with a synthetic fire corps, through the API: see [Demo data](../../tools/demo-data/README.md) (SCRUM-217).

| Environment | Where it runs | Spring profile | Used by | URL |
|---|---|---|---|---|
| Local | Developer laptop, Docker Compose (`compose.yaml`) | `local` (set by Compose); `ide` when a service is run from the IDE | Developers | http://localhost:8000 |
| CI | GitHub Actions runners | none: nothing is deployed; the integration tests start their own PostgreSQL and RabbitMQ with Testcontainers | Pipeline | — |
| dev | Kubernetes (k3s, one VM), namespace `escala-dev` | `dev` | The team; every merge to `main` publishes its manifests, and a manual **Sync** in Argo CD deploys them | https://escala-dev.duckdns.org |
| qa | same cluster, namespace `escala-qa` | `qa` | Release candidates, tested before the Sprint Review (Definition of Done) | https://escala-qa.duckdns.org |
| prod | same cluster, namespace `escala-prod` | `prod` | Published releases | https://escala-prod.duckdns.org |
| Evaluation | Teaching staff machine, Docker Compose | `local`, plus the Compose profile `evaluation` (`IPMA_BASE_URL=http://ipma-sim:8090`, SCRUM-76) | Teaching staff (§12) | http://localhost:8000 |

Each environment has its own databases, RabbitMQ and secrets; nothing is shared between them. The worker is internal and has no public URL. Argo CD is at https://escala-argocd.duckdns.org and Grafana at https://escala-grafana.duckdns.org.

Only Diogo Costa has the cluster's kubeconfig and access to the VM. Personal SSH keys and read-only access for the other members are planned in SCRUM-92.

Diogo Pereira uses the Argo CD site, and [rolled qa back there](#rollback) on 2026-11-01. Whether that account may use *Scale* and *Create Job* on `escala-prod` is only proved in the [installation of v0.6.0](../releases/v0.6.0.md#4-install-on-prod). The terminal of Argo CD is off (read on 2027-01-01), so SQL in a database still needs `kubectl`.

## Prerequisites

A clean machine needs only Docker, and Git to clone the repository: every image is built with a multi-stage Dockerfile (JDK 21 for the Java services, Node.js 24 for the web app), so no JDK or Node.js is needed on the host.

- Docker with Docker Compose v2. Tested on 2026-11-01 with Docker 29.9.2 and Docker Compose v5.6.1, on 2026-12-30 with Docker 29.10.2 and Docker Compose v5.8.1, and on 2026-12-31 with Docker 28.4.0 and Docker Compose v2.39.4, all on Windows 11. Older versions were not tried
- Git, to clone. A zip of the code runs without it
- Free ports (all of them can be changed in `.env`, see [Configuration](#configuration)): 8000 (web), 8080 (`escala-api`), 8081 (`elegibilidade-worker`), 5432 and 5433 (PostgreSQL), 5672 and 15672 (RabbitMQ). With the Compose profile `evaluation`, also 8090 (the IPMA simulator). With `observability`, also 3000 (Grafana), 3200 (Tempo) and 9090 (Prometheus), which are fixed in `compose.yaml`. On Windows, Hyper-V can reserve 5672: [Run locally](#run-locally) says what to do.
- Memory and disk for the whole stack, measured on 2026-12-30 and 2026-12-31 with `docker stats` and `docker system df` on one desktop computer, with 5.8 GiB given to Docker. Less was not tried ([record](rehearsals/2026-12-30-clean-clone.md#again-on-31-december)). In Compose the Java services have no memory limit, and each may use up to 70% of the memory of Docker for its heap, so the numbers grow with use:

  | What | Memory | Disk |
  |---|---|---|
  | First build | up to 2.7 GiB | 6.2 GB of build cache |
  | The stack, after the principal journey | 1.4 GiB, and 1.8 GiB after doing it twice | 2.1 GB of images and 0.1 GB of volumes |
  | With the profile `evaluation`, after the principal journey | 1.7 GiB | 0.25 GB more |
  | With the profile `observability` | 1.7 GiB | 1.6 GB more |

- Development only: JDK 21 (`escala-api`, `elegibilidade-worker`), Node.js 22.22.3+ or 24.15+ (`apps/web`, the minimum of Angular 22)

## Run locally

One command, from a clean clone or from an opened zip of the code, starts the web app, both backend services, both databases and RabbitMQ:

```bash
git clone https://github.com/DiogoC0307/LABDSOF_2627_1221137_1211439_1211514_1250505.git
cd LABDSOF_2627_1221137_1211439_1211514_1250505
docker compose up --build
```

From a zip, run only the last command, in the folder that has `compose.yaml` ([record](rehearsals/2026-12-30-clean-clone.md#from-a-zip-without-git)).

To see how it is going, run `docker compose ps` in another terminal, in the same folder. The list is empty while the images build; after that, every service should become `healthy`.

If it stops with the error `ports are not available` for the port 5672, Windows reserved that port or another program uses it. Write another port in `.env`, and run `docker compose up --build` again:

- in Git Bash: `echo "RABBITMQ_PORT=5673" >> .env`
- in PowerShell: `Add-Content .env "RABBITMQ_PORT=5673"`. Do not use `>>` there: Windows PowerShell 5.1 writes UTF-16, and Docker Compose then refuses the file with `unexpected character`

The commands of this section are for bash. On Windows, use Git Bash, which is installed with Git: some of them do not work in PowerShell. Without Git, PowerShell is enough to start Escala, to fill it with the demo data and to stop it. The checks with `curl` below need bash.

The first build takes several minutes. On 2026-12-30, on a fast computer that already had the images of PostgreSQL and RabbitMQ, it was 2 minutes from this command to every service healthy, and 43 seconds the second time ([record](rehearsals/2026-12-30-clean-clone.md)). The web page opens 12 to 16 seconds before the API; until then it says "Escala is not answering. Try again in a moment." In a browser in Portuguese the app opens in Portuguese, and this document quotes it in English: to change it, sign in, open the circle with the initials and choose "English". It works when:

- `docker compose ps` shows every service as healthy. The IPMA simulator (profile `evaluation`) has no health check, so it only shows `Up`
- `GET http://localhost:8080/actuator/health` and `GET http://localhost:8081/actuator/health` answer `{"status":"UP", …}` with the groups `liveness` and `readiness`; `/actuator/health/liveness` and `/actuator/health/readiness` also answer `{"status":"UP"}` on both services (RF36). Readiness answers `503` when the database is down, and on `elegibilidade-worker` also when RabbitMQ or a listener is down; on `escala-api` those two make only `/actuator/health` answer `503`. Liveness never does (SCRUM-88).
- `GET http://localhost:8000/api/actuator/health` answers the same through the web nginx; it is the same path as on Kubernetes (`https://escala-<env>.duckdns.org/api/actuator/health`)
- the walking skeleton works. Sign in as the synthetic supervisor (mocked sign-in, ADR 0006), create a piquete and look at its slot a few seconds later:

  ```bash
  TOKEN=$(curl -s -X POST http://localhost:8000/api/v1/auth/mock-sign-in -H 'Content-Type: application/json' \
    -d '{"memberId":"00000000-0000-4000-8000-000000000002"}' | sed 's/.*"token":"\([^"]*\)".*/\1/')
  curl -X POST http://localhost:8000/api/v1/piquetes -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"dutyDate":"2026-11-01"}'   # slot status: PENDING
  curl -H "Authorization: Bearer $TOKEN" http://localhost:8000/api/v1/piquetes                                                                               # a few seconds later: ELIGIBLE
  ```

  Without the `Authorization` header both calls answer `401`; with the token of the synthetic member (`…0001`) or admin (`…0003`), the `POST` answers `403`. The PWA at http://localhost:8000 opens on the sign-in screen. This shift has only a date, and the week of the PWA does not show it: look at the answer of the last command. Keep the date of the example, because the demo data does not fill a week that already has a shift.
- optional, Grafana at http://localhost:3000 (user `admin`) with the Compose profile `observability`, see [Observability](#observability); the dashboard **Escala - operations** (RF39) is in the folder *Escala*

- to see the product with something in it, run the [demo data](../../tools/demo-data/README.md) and follow its principal journey, step by step

Stop: `docker compose down`. Stop and delete all local data: `docker compose down -v`. If you started it with a profile, name it here too (`docker compose --profile evaluation down`): without it, the containers of that profile keep running.

**With no network.** The stack starts and the principal journey works with no network, if this was done while there was one:

1. `docker compose up --build`, as above.
2. The [demo data](../../tools/demo-data/README.md), once. It downloads `node:24-alpine`.
3. The image of the IPMA simulator. The first step does not build it, because it belongs to the profile `evaluation`. In bash and in PowerShell:

   ```bash
   docker compose --profile evaluation build
   ```

Then, with no network (in PowerShell, run `$env:IPMA_BASE_URL = "http://ipma-sim:8090"` first, and only the `docker compose` part):

```bash
IPMA_BASE_URL=http://ipma-sim:8090 docker compose --profile evaluation up --no-build --pull never
```

**Old RabbitMQ data folders.** Until SCRUM-95, the RabbitMQ container had no fixed hostname, and RabbitMQ names its data folder after it (`rabbit@<container ID>`), so each recreated container started with an empty broker and left its old folder in the volume `rabbitmq-data`. The container is now `hostname: rabbitmq` and keeps `rabbit@rabbitmq`. The old folders hold nothing the current broker uses and can be deleted. List them, then delete them (this cannot be undone):

```bash
docker compose exec rabbitmq sh -c 'ls -d /var/lib/rabbitmq/mnesia/rabbit@* | grep -v "/rabbit@rabbitmq"'
docker compose exec rabbitmq sh -c 'ls -d /var/lib/rabbitmq/mnesia/rabbit@* | grep -v "/rabbit@rabbitmq" | xargs rm -rf'
```

## Configuration

The names, ports and logins are in `.env.example`; copy it to `.env` to change them (`.env` is git-ignored). `compose.yaml` also reads the variables of the last rows, which are not in `.env.example`: add them to `.env`, or set them in your shell. All of them are optional: `compose.yaml` has the defaults. A password's default is "— (secret)": the throwaway local value is in `.env.example`, and it must never be used outside your machine. The handling of real secrets is in [Secrets handling](#secrets-handling).

| Variable | Purpose | Required | Default |
|---|---|---|---|
| `ESCALA_DB_NAME`, `ESCALA_DB_USER` | Database name and user of `escala-api` | No | `escala`, `escala` |
| `ESCALA_DB_PASSWORD` | Password of the `escala-api` database | No | — (secret) |
| `ESCALA_DB_PORT` | Host port of that database | No | `5432` |
| `ELEGIBILIDADE_DB_NAME`, `ELEGIBILIDADE_DB_USER` | Database name and user of `elegibilidade-worker` | No | `elegibilidade`, `elegibilidade` |
| `ELEGIBILIDADE_DB_PASSWORD` | Password of the `elegibilidade-worker` database | No | — (secret) |
| `ELEGIBILIDADE_DB_PORT` | Host port of that database | No | `5433` |
| `RABBITMQ_USER` | RabbitMQ admin login, for people and the management UI | No | `escala` |
| `RABBITMQ_PASSWORD` | Password of the RabbitMQ admin login | No | — (secret) |
| `RABBITMQ_ESCALA_API_USER`, `RABBITMQ_WORKER_USER` | One RabbitMQ login per service (it may only touch that service's queues) | No | `escala-api`, `elegibilidade-worker` |
| `RABBITMQ_ESCALA_API_PASSWORD`, `RABBITMQ_WORKER_PASSWORD` | Passwords of those logins | No | — (secret) |
| `RABBITMQ_PORT`, `RABBITMQ_UI_PORT` | Host ports of AMQP and of the management UI | No | `5672`, `15672` |
| `WEB_PORT`, `ESCALA_API_PORT`, `ELEGIBILIDADE_WORKER_PORT` | Host ports of the web app and of the two services | No | `8000`, `8080`, `8081` |
| `OTEL_JAVAAGENT_ENABLED` | Switches the OpenTelemetry Java agent on (profile `observability`) | No | `false` |
| `JAVA_TOOL_OPTIONS` | Must carry `-javaagent:/otel/opentelemetry-javaagent.jar` to load the agent; empty otherwise | No | empty |
| `GRAFANA_PASSWORD` | Password of the Grafana `admin` user (profile `observability`) | No | — (secret) |
| `AI_ENABLED` | `true` reads a member's own words with the model (ADR 0011), in both services. It also needs the model's login, see [Secrets handling](#secrets-handling); when the model does not answer, the member gets the form | No | `false` |
| `IPMA_BASE_URL` | Where the fire risk comes from; `http://ipma-sim:8090` is the simulator (profile `evaluation`) | No | `https://api.ipma.pt` |
| `ESCALA_RISK_STALENESS` | The age from which the supervisor is warned that the fire risk may be out of date (ADR 0013) | No | `3h` |
| `IPMA_SIM_MODE`, `IPMA_SIM_RCM`, `IPMA_SIM_DICO`, `IPMA_SIM_PORT` | The simulator: how it answers, the risk it gives, the municipality that gets that risk, and its host port (see [Profiles](#profiles)) | No | `ok`, empty, `1312`, `8090` |
| `MAX_*`, `MIN_REST_*`, `VOLUNTEER_SHIFT_LIMIT` | The limits of the eligibility rules, described in the next table | No | in the next table |
| `AI_EVAL_DATASET_COMMIT` | The commit that the report of the AI evaluation names (profile `ai-eval`) | No | `not recorded` |

Compose and the Kubernetes ConfigMaps (`infra/k8s/<env>/<service>/configmap.yaml`) configure the services with Spring Boot environment variables:

| Variable | Purpose | Compose | Kubernetes |
|---|---|---|---|
| `SPRING_PROFILES_ACTIVE` | Spring profile | `local` | `dev`, `qa` or `prod` |
| `LOGGING_LEVEL_ROOT` | Log level of the libraries | `INFO` | `INFO` in dev and qa, `WARN` in prod |
| `LOGGING_LEVEL_PT_ISEP_ESCALA` | Log level of the team's own code | `DEBUG` | `DEBUG` in dev, `INFO` in qa and prod |
| `SPRING_DATASOURCE_URL` | JDBC URL of the service's own database | set | set in the ConfigMap |
| `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD` | Database login | from `.env` | from the Secret `db-escala-api` or `db-elegibilidade` |
| `SPRING_RABBITMQ_HOST`, `SPRING_RABBITMQ_PORT` | Broker address | `rabbitmq`, `5672` | `rabbitmq` (host) |
| `SPRING_RABBITMQ_USERNAME`, `SPRING_RABBITMQ_PASSWORD` | The service's own RabbitMQ login | from `.env` | from the Secret `rabbitmq-escala-api` or `rabbitmq-elegibilidade-worker` |
| `SPRING_RABBITMQ_DYNAMIC` | `false`: the service does not declare exchanges or queues; they come from `infra/rabbitmq/definitions.json` | `false` | — |
| `OTEL_*`, `LOGGING_PATTERN_LEVEL` | OpenTelemetry agent settings and the `[trace_id,span_id]` log pattern | see `compose.yaml` | see the ConfigMaps |
| `ESCALA_UNAVAILABILITY_RETENTION_DAYS`, `ESCALA_UNAVAILABILITY_RETENTION_CRON` | `escala-api` only: unavailability periods are deleted this many days after they end, by a job at this cron time, in UTC (09; SCRUM-64) | not set: `30`, `0 30 3 * * *` | not set: the same defaults |
| `MAX_WEEKLY_HOURS_PROFESSIONAL`, `MAX_WEEKLY_HOURS_VOLUNTEER` | `elegibilidade-worker` only: the most hours a professional or a volunteer may have in an ISO week in Lisbon, the new shift included; above it the assignment is refused with RN12 (SCRUM-169). The admin sets the limits in `escala-api` and they come with each check; these values are used only for a check that arrives without them (ADR 0022; SCRUM-177) | `40`, `24` | not set: the same defaults |
| `MAX_EXTRA_HOURS_PROFESSIONAL`, `MAX_EXTRA_HOURS_VOLUNTEER` | `elegibilidade-worker` only: the most extra hours of a professional or a volunteer. Used, as the weekly ones, only for a check that arrives without limits (ADR 0022; SCRUM-177); RN12 does not use the extra limits. `escala-api` compares the professional one, from the corps settings, with the extra hours a supervisor is asked to approve, as a warning (SCRUM-84). In a direct assignment, the worker takes both as the most that a supervisor can add to the weekly limit (SCRUM-86) | `10`, `8` | not set: the same defaults |
| `MIN_REST_AFTER_VOLUNTEER_SHIFT`, `MIN_REST_AFTER_SHORT_SHIFT`, `MIN_REST_AFTER_DAY_SHIFT`, `MIN_REST_AFTER_NIGHT_SHIFT`, `MIN_REST_AFTER_FULL_DAY_SHIFT` | `elegibilidade-worker` only: the hours of rest a volunteer needs after any shift, and a professional after a shift under 12 h, a day shift of 12 h or more, a night shift of 12 h or more and a 24 h shift; with less, the assignment is refused with RN07 (SCRUM-160). The admin sets the rests in `escala-api` and they come with each check; these values are used only for a check that arrives without them (ADR 0024; SCRUM-203). Whole hours from 1 to 72: the worker does not start with another value | `11`, `11`, `24`, `48`, `72` | not set: the same defaults |
| `VOLUNTEER_SHIFT_LIMIT` | `elegibilidade-worker` only: a volunteer's shift must be shorter than this many hours; one that lasts as long or longer is refused with RN14 (SCRUM-179). The admin sets the limit in `escala-api` and it comes with each check; this value is used only for a check that arrives without it (ADR 0024; SCRUM-203). A whole number from 1 to 24: the worker does not start with another value | `12` | not set: the same default |
| `ESCALA_UNAVAILABILITY_MESSAGES_PER_HOUR`, `ESCALA_UNAVAILABILITY_MESSAGES_TEXT_HOURS`, `ESCALA_UNAVAILABILITY_MESSAGES_EXPIRY_CRON` | `escala-api` only: free-text messages a member may send in any hour (09 T-11), and the hours after which the free text of a message that was not confirmed is deleted, by a job at this cron time, in UTC (RNF09; SCRUM-75) | not set: `10`, `24`, `0 */10 * * * *` | not set: the same defaults |

The database schema is created and changed by the Flyway migrations of each service (`src/main/resources/db/migration`), which run when the service starts; Hibernate only checks that the entities match it (`spring.jpa.hibernate.ddl-auto=validate`, ADR 0019). Each service touches only its own database. The hour limits (RN12), the minimum rest (RN07) and the limit on a volunteer's shift (RN14) are changed by the admin in Settings (ADR 0022, ADR 0024). Operational rules such as crew composition (RN04) and risk-based composition (RN10) are configuration (ADR 0014) [TODO: path of the file that holds them; it does not exist yet, Diogo Costa].

## Secrets handling

Policy and threat analysis are on **09 · Security and Privacy Assessment**; this section is the deploy-time part.

- **Local and evaluation:** `.env` is git-ignored; `.env.example` is committed with throwaway local values only. Copy it to `.env` if you need to change a value.
- **Kubernetes:** passwords are random and different per environment. Git holds only **encrypted** Sealed Secrets files (`sealed-secret*.yaml`), created by `infra/scripts/seal-secrets` (`.sh` and `.ps1`); the Sealed Secrets controller in the cluster turns them into Kubernetes Secrets, which reach the pods as environment variables. They are not in a `.env` file on the VM, not in Docker secrets and not in the images.
- **GitHub Actions:** the SonarQube analysis uses the repository secrets `SONAR_TOKEN` and `SONAR_HOST_URL`; pushing images to GHCR uses the workflow's `GITHUB_TOKEN`. The pipeline holds no cluster credentials (Argo CD pulls from Git).
- **Repository check:** the `security` job of `build.yml` runs gitleaks over the history. It only reports for now and does not fail the build [TODO: make it fail the build on a real finding (RNF07, SCRUM-20), Diogo Costa].
- **Separation:** each component has its own database login and its own RabbitMQ login.
- **Claude Code CLI in the worker (SCRUM-90, ADR 0016), dev and qa only:** the login is a long-lived OAuth token created with `claude setup-token` (valid for one year). It is the Secret `claude-code-auth`, key `token`, sealed in `infra/k8s/{dev,qa}/elegibilidade-worker/sealed-secret-claude.yaml` and passed to the container as `CLAUDE_CODE_OAUTH_TOKEN` with `secretKeyRef`. The reference is not optional: without the Secret the worker pod does not start. prod has neither the Secret nor the variable, and AI stays off there (`AI_ENABLED=false`). `ANTHROPIC_API_KEY` must never be set in the worker, because it takes precedence over the token; the worker refuses to start with it. To seal the token, or renew it:
  1. On a machine with `kubectl` pointed at the cluster and `kubeseal` (the VM), run `claude setup-token` and copy the token.
  2. Run `bash infra/scripts/seal-claude-token.sh` (`--force` to replace existing files) and paste the token at the hidden prompt. The script reads it with `read -rs`, gives it to `kubectl` on stdin (never as an argument), seals it with the controller `sealed-secrets` in `kube-system` for `escala-dev` and `escala-qa`, and unsets it at the end. The token is never written to a file, a log or the screen; only the encrypted files are.
  3. Commit the two `sealed-secret-claude.yaml` files in a pull request. After the merge, Argo CD applies them to dev; qa gets them with the next `release/X.Y.Z` branch.
  4. A pod reads the token when it starts, so after a renewal restart the worker: `kubectl -n escala-<env> rollout restart deploy/elegibilidade-worker`.
  5. Check: an unavailability in the member's own words is read and shown to confirm, instead of the form.
- **Argo CD:** the initial `admin` password was changed (confirmed by Diogo Costa on 2026-11-07).
- **Encryption at rest:** k3s does not encrypt Secrets at rest by default; the procedure to enable it is in the [README](../../README.md#where-the-passwords-are-stored). [TODO: has it been enabled on the VM, Diogo Costa]
- **Leak:** rotate the secret at once, redeploy, and record a Jira issue labelled `risk`.

| Secret | Used by | Stored in | Rotation |
|---|---|---|---|
| `db-escala-api` | `escala-api` and its PostgreSQL | Sealed Secret in git; Secret in the environment's namespace | `seal-secrets -Force`, then `ALTER USER … PASSWORD …` in PostgreSQL ([README](../../README.md#where-the-passwords-are-stored)) |
| `db-elegibilidade` | `elegibilidade-worker` and its PostgreSQL | same | same |
| `rabbitmq-escala-api`, `rabbitmq-elegibilidade-worker` | the matching service and the broker | same | [TODO: when and how, Diogo Costa] |
| `rabbitmq-credentials` | RabbitMQ admin login | same | [TODO: when and how, Diogo Costa] |
| `grafana-admin` | Grafana `admin` | same, in the namespace `observability` | [TODO: when and how, Diogo Costa] |
| `SONAR_TOKEN`, `SONAR_HOST_URL` | `build.yml` | GitHub Actions secrets | [TODO: when and how, Diogo Costa] |
| `backup-offsite` (SCRUM-91) | the `offsite-copy` step of the backup CronJobs (`CONTAINER_URL`, `SAS`) | Sealed Secret in git (`infra/k8s/<env>/shared/sealed-secret-backup-offsite.yaml`, made by `infra/backup/provision-azure.sh`); Secret in each environment's namespace | Before the SAS expires (one year): `provision-azure.sh <account> --force`, commit. On a leak: `az storage account keys renew` first, then the same ([Backups outside the cluster](#backups-outside-the-cluster-and-restore-scrum-91)) |
| `claude-code-auth` (SCRUM-90; dev and qa only) | `elegibilidade-worker` (`CLAUDE_CODE_OAUTH_TOKEN`, key `token`) | Sealed Secret in git (`sealed-secret-claude.yaml`, made by `infra/scripts/seal-claude-token.sh`); Secret in `escala-dev` and `escala-qa` | Before the token expires (one year), or at once on a leak: `claude setup-token`, `seal-claude-token.sh --force`, commit, then restart the worker [TODO: who renews it and how the expiry is tracked, Diogo Pereira or Diogo Sousa (account owner)] |

## Profiles

Spring profiles select the settings of a service:

| Profile | Used when | Source |
|---|---|---|
| `ide` | A service is started from the IDE or with `./mvnw spring-boot:run` and no other profile is active | `application-ide.properties` in each service: localhost defaults and `spring.rabbitmq.dynamic=false` |
| `local` | Docker Compose | `SPRING_PROFILES_ACTIVE` in `compose.yaml` |
| `dev`, `qa`, `prod` | Kubernetes | the ConfigMap of each service |

Compose has three profiles: `observability` adds Tempo, Prometheus and Grafana; `evaluation` adds the IPMA simulator (`ipma-sim`); `ai-eval` adds the runner of the AI evaluation (SCRUM-38). To try tracing on your machine:

```powershell
$env:JAVA_TOOL_OPTIONS = "-javaagent:/otel/opentelemetry-javaagent.jar"
$env:OTEL_JAVAAGENT_ENABLED = "true"
docker compose --profile observability up --build -d
```

The two product-level profiles of §12 are the stack without a Compose profile (`default`) and with the profile `evaluation`:

| Profile | IPMA source | AI | Network needed | Used for |
|---|---|---|---|---|
| `default` | Live IPMA open data, polled hourly with cache (ADR 0010) | Claude Haiku through the Claude Code CLI (ADR 0016) on dev and qa; off on prod and in Compose. Form fallback when down or off | For the fire risk and the AI. Without it the stack starts, and the line of the fire risk does not show | Deployed environment, sprint reviews |
| `evaluation` | `tools/ipma-sim` (SCRUM-76). `IPMA_BASE_URL=http://ipma-sim:8090 docker compose --profile evaluation up --build`. Mode: `IPMA_SIM_MODE=ok|unavailable|delayed|incomplete|invalid` | Off: form and template text (RF35) | No | Teaching staff (§12), CI resilience tests, demo plan B |

- How to select the evaluation profile: `IPMA_BASE_URL=http://ipma-sim:8090 docker compose --profile evaluation up --build` (SCRUM-76).
- How to switch the IPMA simulator mode: set `IPMA_SIM_MODE` to `ok`, `unavailable`, `delayed`, `incomplete` or `invalid` before that command. `IPMA_SIM_RCM` (1–5) rewrites DICO 1312.

## CI/CD pipeline

```mermaid
flowchart LR
  subgraph PR["Every pull request and push to main (build.yml)"]
    B["build"] --> T["tests"] --> S["static analysis"]
    SEC["security job: secrets, dependencies, SBOM (reports only)"]
  end
  subgraph DEPLOY["Deploy workflows"]
    I["image (GHCR)"] --> P["manifests on deploy/env"] --> A["Argo CD applies"]
  end
  PR -.-> I
```

| Stage | What it does | Tool | Report |
|---|---|---|---|
| build | Compiles and packages `escala-api`, `elegibilidade-worker` and `apps/web` | Maven wrapper (Java 21); npm (Node.js 24) | Build log |
| tests | Unit and integration tests ([Test Strategy](../testing/test-strategy.md)) | JUnit with Testcontainers, JaCoCo; Vitest with coverage | Artefacts `escala-api-reports`, `elegibilidade-worker-reports`, `web-reports` on each run |
| static analysis | Code quality and coverage | SonarQube | SonarCloud, one project for each component: [`escala-escala-api`](https://sonarcloud.io/project/overview?id=escala-escala-api), [`escala-elegibilidade-worker`](https://sonarcloud.io/project/overview?id=escala-elegibilidade-worker), [`escala-web`](https://sonarcloud.io/project/overview?id=escala-web) |
| dependency check and secret scan | `npm audit`, OSV-Scanner on the lockfile and on the Maven SBOMs, gitleaks; CycloneDX SBOMs; reports only | `security` job of `build.yml` | Job summary and artefacts `security-reports` and `sbom` |
| end-to-end | The principal journey in a browser against the Compose stack, synthetic data only (SCRUM-100) | `e2e` job of `build.yml`, Playwright | Artefact `e2e-report`; `e2e-compose-logs` when it fails |
| image | Builds and pushes one image per component to GHCR, tagged with the commit SHA | `build-images.yml` (Docker Buildx) | Image tags in GHCR |
| deploy | Renders the manifests of the environment and publishes them to the branch `deploy/<env>`, which Argo CD applies | `deploy.yml`, Kustomize, Argo CD | The commit on `deploy/<env>`: `deploy(<env>): <tag> (source <sha>)` |

- Workflow files and their triggers: [`.github/workflows/README.md`](../../.github/workflows/README.md)
- The *Build* workflow is a required status check on `main`: its jobs `escala-api`, `elegibilidade-worker` and `web` (build, test, sonarqube) must pass before a pull request is merged.
- The end-to-end test runs in the job `e2e (Playwright on Docker Compose)` of *Build*. A failure fails the workflow run, but it does not block a merge until the job is a required status check [TODO: add `e2e (Playwright on Docker Compose)` to the required checks of the `main` ruleset, Diogo Costa].

## Deploy

The automatic path:

1. Merge to `main`. The workflow *Deploy DEV* builds the three images and tags them with the commit SHA (and `latest`). A `release/X.Y.Z` branch deploys to qa with the tag `X.Y.Z-rc.<run number>`; publishing a GitHub Release `vX.Y.Z` deploys to prod with the images that qa tested, retagged `X.Y.Z`.
2. The pipeline renders `infra/k8s/<env>` with the new tag and pushes `manifests.yaml` to the branch `deploy/<env>`. Argo CD, in the cluster, watches that branch and applies it. In every environment it waits for a click on **Sync** in Argo CD, one environment at a time: automatic sync has been off in dev and qa since 2026-11-29, and prod never had it (prod also waits for the approval of the GitHub Environment `production`, if enabled).
   - **The nginx of `web`** reads its ConfigMap (`infra/k8s/<env>/web/configmap.yaml`) only when it starts. A deploy brings a new tag, so the pod is swapped and reads it. A ConfigMap changed without a new tag needs `kubectl -n <namespace> rollout restart deployment/web`. nginx sends the app compressed, and never the answers of the API ([measures](../testing/performance/2026-12-29-web-compression/README.md), SCRUM-190).
3. Database changes are Flyway migrations (ADR 0019), applied by each service to its own database when it starts. A database created before Flyway (by `ddl-auto=update`, up to 0.3.0) is recorded as version 1 the first time (baseline) and keeps its data. Rules for a migration:
   - **It works with the previous version of the service**, so a rollback of the image never needs a database restore. Add first, remove later: a new column is nullable or has a default; a column or value is dropped only in a later release, after no deployed version uses it; a rename is a new column, a copy, and a later drop.
   - **A changed enum, column or constraint is a migration.** Hibernate never changes the database (`validate`): this is what broke `POST /api/v1/piquetes` on dev on 2026-11-01, when `ddl-auto=update` did not change `slot_status_check` (see the [Runbook](#runbook--degraded-modes)). When an enum gets a new value, the migration drops and recreates its check constraint with the new list, and the previous version still works because it never writes the new value.
   - **A new enum value is a breaking change for rollback; document the revert step in the same PR.** The migration is compatible, but the rows the new version writes are not: the previous version cannot read the new value. The revert step (usually an `UPDATE` back to a value the previous version knows) goes in [Rollback](#rollback). Example: `EVALUATION_FAILED` (SCRUM-95).
   - **A merged migration is never edited.** A fix is a new migration with the next number.
4. Smoke check: `https://escala-<env>.duckdns.org/api/actuator/health` returns `{"status":"UP"}` without a token; `GET /api/v1/piquetes` without a token answers `401`; then sign in as "Synthetic Supervisor" (in the PWA, or with the commands in [Run locally](#run-locally) on the environment's URL), create a piquete and see its slot go from `PENDING` to `ELIGIBLE`.
5. The deployed tag is recorded in the commit message on the branch `deploy/<env>`; `git log deploy/prod` is the history of everything deployed to production.

There is no one-command manual deploy of an arbitrary tag. The workflows can be started by hand only for dev (*Deploy DEV* has `workflow_dispatch`); to put an older version back, use [Rollback](#rollback). The release steps (cutting a release, fixing what qa finds, hotfixes) are in the [README](../../README.md#releasing-git-flow).

## Rollback

A rollback redeploys a previous version; it does not undo database changes. That is safe because every migration works with the previous version of the service (see [Deploy](#deploy)); the `flyway_schema_history` table stays, and the previous version ignores it. Tested on Docker Compose on 2026-11-09: images of 0.3.0, then of the Flyway branch, then of 0.3.0 again; the piquetes created before were kept and a new one went from `PENDING` to `ELIGIBLE` each time.

The nightly database backups ([README](../../README.md#database-backups)) are also copied outside the cluster, to Azure Blob Storage; how to restore one is in [Backups outside the cluster and restore](#backups-outside-the-cluster-and-restore-scrum-91).

### Broker volume (SCRUM-155)

- **What:** in dev, qa and prod `rabbitmq` is a StatefulSet (`infra/k8s/*/shared/rabbitmq.yaml`) with a 512Mi `ReadWriteOnce` volume, `data-rabbitmq-0`, mounted at `/var/lib/rabbitmq` (the default storage class, local-path on k3s, like the PostgreSQL volumes). The pod is always `rabbitmq-0`, so its hostname, and the folder `mnesia/rabbit@rabbitmq-0` where RabbitMQ keeps its queues, stay the same across restarts. Queues are durable and the outbox sends persistent messages, so an `AvaliacaoPedida` not yet consumed is still there after a restart and is delivered when the worker runs.
- **Size:** the queues are normally empty or a few messages of under 1 KB; 512Mi leaves room for a long worker outage and for the DLQs without weighing on the VM's disk (SCRUM-174). RabbitMQ blocks publishers when free disk drops under its limit (50 MB by default); the outbox then keeps the rows in PostgreSQL and the relay sends them later.
- **No backup:** the volume is not in the nightly backups, on purpose. Messages are transient: every event starts as an `outbox_event` row in PostgreSQL, which is backed up, and is marked published only once the broker has confirmed it. Restoring an old copy of the broker would replay events that were already handled (harmless, by `eventId`, but useless). If the volume is lost, queues and users are recreated from the definitions at start-up; an event lost with it can be sent again by setting `published_at = null` on its row (the consumer ignores it if it was already applied).
- **First sync (Deployment → StatefulSet):** with *Prune* ticked, Argo CD deletes the old Deployment, which had no volume, and creates `rabbitmq-0` with an empty one, so any message still queued at that moment is lost once. Sync when the queues are empty (`kubectl -n <namespace> exec deploy/rabbitmq -- rabbitmqctl list_queues -q name messages` before; `rabbitmq-0` after), one environment at a time. Then `kubectl -n <namespace> get pvc data-rabbitmq-0` shows `Bound`.
- **Check it:** with the worker scaled to 0, create a piquete, `kubectl -n <namespace> delete pod rabbitmq-0`, wait for it to be Ready, scale the worker back: the slot becomes `ELIGIBLE` (TC-SCRUM-155-01).

- **prod:** run the *Rollback* workflow with the older tag ([README](../../README.md#releasing-git-flow)), then click **Sync** on `escala-prod`. Old images stay in the registry. Kubernetes keeps no old ReplicaSets (`revisionHistoryLimit: 0` on every Deployment), so `kubectl rollout undo` is not available.
- **History and rollback, in Argo CD,** is only for two versions with the same Kubernetes objects, when the older one needs no SQL. It deletes nothing ([source of Argo CD v3.5.6](https://github.com/argoproj/argo-cd/blob/v3.5.6/ui/src/app/applications/components/application-details/application-details.tsx#L293)). **Do not use it on prod to go from v0.6.0 to v0.5.0:** the broker is a StatefulSet in one and a Deployment in the other, so both would be on at the same address. The SQL that 0.5.0 needs would also be missing. The steps are in the [release notes](../releases/v0.6.0.md#rollback).
- **dev:** `git revert` the merge commit in a new pull request; after the merge to `main` and the *Deploy DEV* run, click **Sync** on `escala-dev`.
- **qa:** push the revert or the fix to the `release/X.Y.Z` branch, then click **Sync** on `escala-qa`. Argo CD can also roll qa back with *History and rollback*, with the same limits. Auto-sync and `selfHeal` have been off in `escala-qa` since 2026-11-29. `infra/argocd/apps.yaml` still has them on, so if it was applied again, turn them off first.
- Roll back when: `/api/actuator/health` fails after a deploy, or the walking skeleton check in [Deploy](#deploy) fails.
- After a rollback: check the health endpoint, check the dead-letter queue is empty, and open a Jira Bug.
- **Rehearsed on qa on 2026-11-01** (Diogo Pereira, in Argo CD): auto-sync and `selfHeal` off, History and rollback to the previous revision (`0.2.0-rc.2`), then back to `0.3.0-rc.3` with auto-sync and `selfHeal` on again. Rolling back took a little over a minute and less than a minute and a half (timed by hand). While rolled back, `/api/actuator/health` answered `200`, `GET /api/v1/piquetes` answered `404` (the nginx of the old version) and the PWA bundle was not the one of `0.3.0`. After rolling forward, `GET /api/v1/piquetes` answered `200` and a new piquete went from `PENDING` to `ELIGIBLE` in 3 seconds. The image tags of the pods were not captured.
- Not rehearsed on prod. One command starts a rollback (RNF08): the *Rollback* workflow, in the [README](../../README.md#releasing-git-flow). It has not been run yet; the rehearsal on qa was done in Argo CD.

### Rolling back to a version without `EVALUATION_FAILED`

Versions before SCRUM-95 do not know the slot status `EVALUATION_FAILED`: Hibernate cannot map the value to their `SlotStatus`, so reading a piquete with such a slot fails. The V2 migration itself needs no undo. Before rolling back past SCRUM-95, in this order:

1. **Put those slots back to `PENDING`**, in the database of `escala-api`:

   ```sql
   UPDATE slot SET status = 'PENDING' WHERE status = 'EVALUATION_FAILED';
   ```

   Compose: `docker compose exec pg-escala-api psql -U "${ESCALA_DB_USER:-escala}" -d "${ESCALA_DB_NAME:-escala}" -c "…"`. dev, qa, prod: `kubectl exec` into the `escala-api` database pod, so only Diogo Costa today (SCRUM-92).
2. **Roll back** as above.
3. **Check again**: `SELECT count(*) FROM slot WHERE status = 'EVALUATION_FAILED';` must be `0`. A slot can be marked between step 1 and the moment the new version stops; if so, run step 1 again. The previous version never writes this value, so the count stays `0`.
4. **Replay the DLQs** (see [Dead-letter queues](#dead-letter-queues)): `worker.avaliacao-pedida.dlq` first, then `api.avaliacao-concluida.dlq`. The requests the worker answered `FAILED` are evaluated again and their slots become `ELIGIBLE`; the previous version of `escala-api` ignores a `FAILED` result. Versions before SCRUM-95 requeue a message that fails, without retries or DLQ, so replay only once the cause of the failures is fixed.

Not rehearsed: the SQL and the order come from the code of both versions, not from a rollback on Compose or qa.

### Rolling back to a version without the minimum rest in Settings

Versions before SCRUM-203 do not know the names of the minimum rests and of the volunteer shift limit in `hour_limit_change`. The V32 to V32_3 and V6 and V7 migrations need no undo. The previous version has one rest for volunteers and for professionals after a shift under 12 h, `MIN_REST_AFTER_SHORT_SHIFT`: set it to the longer of the two. It does not know who else may approve swaps and covers: it uses the lowest rank that was set before, in `approving_rank`.

- **If one of these six values was changed**, "History" in Settings fails in the previous version, for every limit. The hour limits themselves can still be read and saved. Do not delete the rows: they are the record of who changed what, and the history works again after rolling forward.
- **The worker uses its environment variables again** for RN07 and RN14. To keep the values the admin had set, read them first and set `MIN_REST_*` and `VOLUNTEER_SHIFT_LIMIT` to them:

  ```sql
  SELECT rest_after_volunteer_shift, rest_after_short_shift, rest_after_day_shift, rest_after_night_shift, rest_after_full_day_shift, volunteer_shift_limit FROM hour_limits;
  ```

Not rehearsed: this comes from the code of both versions.

### Rolling back to a version without direct assignments

Versions before SCRUM-86 do not know the notification type `COVER_ASSIGNED`: Hibernate cannot map it, so the bell of a member who was assigned directly does not load. The V34 and V8 migrations need no undo.

1. **Roll back** as above.
2. **Give those notifications a type the previous version knows**, in the database of `escala-api`:

   ```sql
   UPDATE notification SET type = 'ADDED_TO_SHIFT' WHERE type = 'COVER_ASSIGNED';
   ```

   They then say "You were assigned to a shift", without the reason.
3. **The members assigned directly stay on their shifts**, and the records stay in `exceptional_assignment`. The previous version does not read them, so publishing such a week again is blocked by RN06 or RN12 until the shift changes or the services are rolled forward.

The two services can be rolled back one at a time: the new fields of both events are optional. With the previous worker, no rule can be overridden.

Rehearsed on Docker Compose on 2026-12-30, with synthetic data, from the same code as `main` at `209414b` to the version before it and forward again. Before step 2, the notifications of the two members who had been assigned directly answered `500`; after it, they opened. Publishing that week again was blocked by RN06. With only the previous worker, a member who breaks a rule was refused (`409`), and one who breaks none could still be assigned. With only the previous API, after step 2, the week and every notification opened, and a new week was checked and published. After rolling forward, a member could be assigned directly again. Not rehearsed on a cluster.

## Backups outside the cluster and restore (SCRUM-91)

Threat T-14: the databases and their nightly dumps were on the same VM disk, so losing the VM lost both. Each backup job now also keeps a copy in Azure Blob Storage.

- **How:** the CronJob `backup-pg-<service>` (`infra/k8s/<env>/<service>/backup.yaml`) runs `pg_dump` as an init container, as before (2 Gi volume, 7 days). Then the container `offsite-copy` (`curlimages/curl`, non-root, read-only file system) runs [`infra/backup/offsite-copy.sh`](../../infra/backup/offsite-copy.sh), mounted from the ConfigMap `backup-offsite-script`. It uploads the newest dump of that database, checks the size stored, and only then deletes the copies whose date is more than 7 days before today. A copy 7 days old is kept, one 8 days old is removed (TC-SCRUM-91-02). If the upload fails, the job fails and nothing is deleted, so a broken job never erases the last good copies; that is also why there is no lifecycle rule or soft delete on the account.
- **Where:** one storage account (Standard LRS, StorageV2, Hot, West Europe, resource group `escala-backups`), with one private container per environment: `escala-dev`, `escala-qa`, `escala-prod`. Blobs are named like the dumps: `escala-<date>.dump` and `elegibilidade-<date>.dump`.
- **Security (AC3):** Azure encrypts every blob at rest (AES-256, Microsoft-managed keys); HTTPS and TLS 1.2 only; anonymous access is off. Each environment holds only a SAS for its own container (read, create, write, delete, list; HTTPS; valid one year), so dev cannot read or delete prod's copies. The SAS is the Sealed Secret `backup-offsite` (keys `container-url` and `sas`) in `infra/k8s/<env>/shared/sealed-secret-backup-offsite.yaml`; the script passes it to curl in a file, never in the command line or the logs. Only the team's Azure for Students subscription can reach the account key.
- **Setting it up (once, Diogo Costa):** from a laptop with `az` (logged in to the Azure for Students subscription), `kubectl` and `kubeseal`: fetch the controller's public certificate on the VM (`ssh <vm> 'sudo kubeseal --kubeconfig /etc/rancher/k3s/k3s.yaml --controller-name sealed-secrets --controller-namespace kube-system --fetch-cert' > /tmp/sealed-secrets.pem`), then run `SEALED_SECRETS_CERT=/tmp/sealed-secrets.pem infra/backup/provision-azure.sh <storage-account>`, or on Windows `powershell -ExecutionPolicy Bypass -File infra\backup\provision-azure.ps1 <storage-account> -Cert sealed-secrets.pem` (the account name: 3 to 24 lowercase letters and digits, unique in Azure). It creates the account and the three containers, seals one Secret per environment and adds it to each `kustomization.yaml`; commit those files. Until then the copy step fails with `CONTAINER_URL is not set: the Secret backup-offsite is missing`, and the local dump is still taken.
- **Cost:** about 0.02 €/GB per month for Hot LRS. The dumps are a few MB each; 2 databases × 3 environments × 8 days stay well under 1 GB, so under 0.05 € per month; the few hundred operations a month cost under 0.01 €. Within the Azure for Students credit. [TODO: check the real figure in Cost Management after the first month, Diogo Costa]
- **Check it:** `kubectl -n escala-<env> create job --from=cronjob/backup-pg-escala-api backup-now`, then `kubectl -n escala-<env> logs job/backup-now -c offsite-copy` shows `off-cluster copy stored: …`, any copy deleted and the list of copies. `az storage blob list --account-name <account> -c escala-<env> --auth-mode key -o table` lists them.
- **Tests:** [`infra/backup/test_offsite_copy.py`](../../infra/backup/test_offsite_copy.py) runs the real script in the same curl image against Azurite (the Azure Storage emulator) and restores the latest copy into a scratch PostgreSQL. CI runs it in the `backups` job. TC-SCRUM-91-01 (copy stored, same bytes), TC-SCRUM-91-02 (8 nights: day 7 kept, day 8 removed, other files untouched), TC-SCRUM-91-03 (a wrong or another environment's SAS is refused and deletes nothing; the SAS is not in the output), TC-SCRUM-91-04 (restore).
- **Rotation:** before the SAS expires (one year), run `provision-azure.sh <storage-account> --force` (`provision-azure.ps1 <storage-account> -Cert <file> -Force` on Windows) and commit. On a leak, first `az storage account keys renew --account-name <account> -g escala-backups --key primary` (this revokes every SAS signed with it), then the same `--force`.

### Restore from the copy outside the cluster

Into a scratch database first, to check the copy; only then into the real one.

1. Find the latest copy: `az storage blob list --account-name <account> -c escala-prod --prefix escala- --auth-mode key --query "[].name" -o tsv | sort | tail -1` (`elegibilidade-` for the worker's database).
2. Download it: `az storage blob download --account-name <account> -c escala-prod -n <blob> -f ./restore.dump --auth-mode key`.
3. Restore it into a scratch database (a local `docker run -d --name scratch -e POSTGRES_PASSWORD=<any> postgres:17-alpine`, the version of the cluster):
   `docker cp restore.dump scratch:/tmp/ && docker exec scratch createdb -U postgres restore_check && docker exec scratch pg_restore -U postgres -d restore_check --no-owner --exit-on-error /tmp/restore.dump`
4. Check it: `docker exec scratch psql -U postgres -d restore_check -c "SELECT count(*) FROM slot"` (`evaluation` for the worker), and compare with the source if it still exists.
5. To replace the real database (the VM is back or new): stop the service's writes (`kubectl -n escala-prod scale deploy/escala-api --replicas=0`), copy the file into the database pod with `kubectl cp`, run the `pg_restore … --clean --if-exists --no-owner` of the [README](../../README.md#database-backups), then scale the service back.

Time taken: on 2026-12-29, download and steps 3 and 4 with a 130 KB dump took 1.4 s, in the rehearsal of `test_offsite_copy.py` (Azurite and PostgreSQL 17 in Docker on a laptop). [TODO: time the whole procedure from the real storage account into a scratch database, and record the date and the size, Diogo Costa]

## Observability

- **Dashboard:** Grafana at https://escala-grafana.duckdns.org shows traces and logs for all environments (log in as `admin`; the password is in the Secret `grafana-admin`). The dashboard **Escala - operations** (folder *Escala*, RF39, SCRUM-97) shows SLI 1 and SLI 2, evaluations requested and completed, outbox rows not published, the dead-letter queues, the checks waiting for the worker (SCRUM-98), HTTP requests and 5xx of `escala-api`, and JVM heap. It is kept in Git, `infra/observability/dashboards/escala-operations.json`, and is read-only in Grafana.
- **Metrics:** Prometheus (namespace `observability`, one for dev, QA and prod; Compose: profile `observability`, http://localhost:9090) scrapes `/actuator/prometheus` of both services every 30 s and keeps 7 days, at most 2GB. Only `/api/actuator/health` is forwarded by the web proxy: every other Actuator endpoint answers 404 from outside (SCRUM-97).
- **Traces:** the OpenTelemetry Java agent in both Java images records HTTP requests, database queries and RabbitMQ publish and consume. Tempo keeps them 3 days on Kubernetes and 7 days with Docker Compose. The trace continues across the outbox (SCRUM-93): each outbox row stores the `traceparent` of the request or message that wrote it, and the relay publishes it in that trace, so a request and its evaluation are one trace with spans from both services. Rows written outside a span (the IPMA poller) start a new trace. When bumping `OTEL_AGENT_VERSION` in the Dockerfiles, bump `opentelemetry.version` in both poms to the API version the agent bundles. In Grafana: Explore, Tempo, Search by service name (`escala-api` or `elegibilidade-worker`).
- **Logs:** Grafana Alloy collects the logs of every pod in the `escala-*` namespaces and sends them to Loki, which keeps them 90 days. Log lines carry `[trace_id,span_id]`, so Grafana jumps from a log line to its trace. With Docker Compose, read them with `docker compose logs -f escala-api` (or any other service name); they rotate at 10 Mi and 5 files per container.
- **Log levels:** the libraries (root) log at `INFO` in dev and qa and `WARN` in prod; the team's own code (`pt.isep.escala`) at `DEBUG` in dev and Compose and `INFO` in qa and prod, so the lines with the event type, IDs and trace ID stay in prod. Both are in each ConfigMap (`LOGGING_LEVEL_ROOT`, `LOGGING_LEVEL_PT_ISEP_ESCALA`) and in `compose.yaml` (SCRUM-94).
- **What never reaches the logs:** request bodies, message bodies, SQL values and the free text or contacts they may carry (threat model T-07: free text is never logged; Loki keeps logs 90 days). Our own log lines carry only the event type, IDs and trace ID. Three things in the code enforce it, and the tests TC-SCRUM-94-01 to 06 check them:
  - `LibraryLogFilter` (in `logback-spring.xml` of each service) writes `DEBUG` and `TRACE` only for `pt.isep.escala`. At those levels Spring MVC prints request bodies, Spring AMQP prints message bodies and Hibernate prints SQL bind values. It also never writes `org.hibernate.orm.jdbc.error`, which prints the rejected row of a failed SQL statement.
  - When a listener fails, `SafeListenerErrorHandler` logs the queue, the event type, the IDs and the exception classes, without the exception messages, which often carry the value that failed. Each retry is logged the same way (`listener failed, retry 1 of 3 …`).
  - In `escala-api`, an unreadable request body (`400`) or a database failure (`500`, with the constraint name) is logged the same way; the response body is unchanged.
- **Do not turn on `DEBUG` for a library with an environment variable** (for example `LOGGING_LEVEL_ORG_SPRINGFRAMEWORK_AMQP=DEBUG` in a ConfigMap). `LibraryLogFilter` drops those lines anyway, because at `DEBUG` libraries write request and message bodies and SQL values, which can hold free text or a contact (T-07). If a library's debug output is really needed, change `LibraryLogFilter` in a pull request, use synthetic data only, and revert it in the same sprint.
- **An error that no handler expects** is also logged without its message (SCRUM-208): the exception classes, the place in the code (`at=…`) and, for a request, the trace ID. In `escala-api`, `UnexpectedErrorFilter` does it for a request and `RequestErrorLogging` for an answer that cannot be written; in both services, `ScheduledJobErrorLogging` does it for a scheduled job. The full stack trace is not in the log. New handlers follow the same rule.
- **Not covered:** the traces. The OpenTelemetry agent records the exception of a failed span with its message, so the message of a failed SQL statement, with the rejected row, can be in Tempo.
- **Health:** `/actuator/health` on both services, with the groups `liveness` (the process) and `readiness`. On `elegibilidade-worker`, readiness is the process, the database, RabbitMQ and the listeners. On `escala-api` it is the process and the database only: the outbox lets the API keep serving with the broker down, so a broker failure does not take every API pod out of the Service; RabbitMQ and the listeners still make `/actuator/health` answer `503`, which is where that failure shows. The Kubernetes liveness probe uses `/actuator/health/liveness` and the readiness probe `/actuator/health/readiness` (SCRUM-88): a dependency in readiness that is down takes the pod out of the Service without restarting it. In Docker Compose, the `escala-api` healthcheck uses `/actuator/health/readiness` as well, so the API stays healthy when only RabbitMQ is down; the `elegibilidade-worker` healthcheck only opens port 8081. `web` waits for `escala-api` to start (`service_started`), not to be healthy.
- **Metrics:** both services expose `/actuator/prometheus` (`management.endpoints.web.exposure.include=health,prometheus`, RF38, SCRUM-97). It needs no token and is not forwarded by the web proxy. Besides the Spring Boot metrics (HTTP by URI template, JVM, database pool), the Escala metrics are:
  - `escala_evaluations_requested_total{purpose}` and `escala_evaluations_completed_total{result, applied}` (`escala-api`);
  - `escala_evaluations_completed_total{result, source}` and `escala_evaluation_processing_seconds` (`elegibilidade-worker`);
  - `escala_evaluation_latency_seconds{result}`: SLI 1, from the request in the outbox to the answer applied, with a bucket at 5 s;
  - `escala_outbox_pending`, `escala_dlq_messages{queue}` and `escala_messages_dead_lettered_total{queue}` (both services);
  - `escala_checks_waiting{purpose}` (`escala-api`, SCRUM-98): the requests sent to the worker that still wait for an answer, by `purpose` (`ASSIGNMENT`: slots and week assignments; `CANDIDATE`: "who can come"; `EXTRACTION`: free text), counted every 15 s in the `escala-api` database from an index on (state, date) per table (migration V11). It is not the size of the worker queues: a request the worker is retrying counts too. `escala-api` cannot read the `worker.*` queues, on purpose: its broker user may only touch `api.*` (least privilege), and even a passive declare needs the *configure* permission. Covers and swaps get their own value when they exist.

  Every metric carries `application`; tag values come from closed lists, so no ID nor free text reaches a label (threat model T-07).
- **Error reporting:** [TODO: how errors reach the team, e.g. an error-rate panel and alerts, Diogo Costa]
- **SLI 1:** eligibility evaluation p95 latency; target < 5 s (RNF01). Measured by `escala_evaluation_latency_seconds` and shown on the dashboard, with the share of evaluations within 5 s.
- **SLI 2:** % of requests evaluated without manual intervention; target ≥ 95 % (07 · Technical Design). On the dashboard: 1 − (messages dead-lettered by either service + exceptional assignments) / evaluations requested. An exceptional assignment is a member that a supervisor assigned directly (`escala_assignments_exceptional_total`, SCRUM-86).

| Alert | Condition | Notified | First action |
|---|---|---|---|
| [TODO: define the alerts, their conditions, who is notified and the first action of each, Diogo Costa] | — | — | — |

No alerts exist yet. They should at least cover: worker not ready, stale fire risk, dead letters and slow evaluations (see the runbook below).

## Dead-letter queues

A message that a service cannot process is retried through the broker after 5 s, 30 s and 2 min, then moved to `<queue>.dlq`; a malformed message (not JSON, or an ID that is not a UUID) goes there at once. Each attempt writes a `WARN` line with the queue, the event type, `eventId` and `traceId`. The mechanism and its tests are in **07 · Technical Design**, "Reliability of messaging" (SCRUM-95).

**What a message in a DLQ means for the user.** A request the worker could not evaluate is answered `FAILED`, and the slot shows `EVALUATION_FAILED` on `GET /api/v1/piquetes`. If the worker's database was down, that answer could not be written either and the slot stays `PENDING`. A failed evaluation is resolved by replaying the DLQ (operator) until the product offers a retry (SCRUM-65, SCRUM-79).

**Where.**

- **Compose:** the management UI at http://localhost:15672 and `docker compose exec rabbitmq rabbitmqctl …`; the admin login is `RABBITMQ_USER` (see [Configuration](#configuration)).
- **dev, qa, prod:** the same commands through `infra/scripts/rabbitmq-ui` (port-forward to the management UI) or `kubectl exec`, which need the cluster's kubeconfig: only Diogo Costa has it today (SCRUM-92).

**Count.**

```bash
docker compose exec rabbitmq rabbitmqctl list_queues name messages | grep '\.dlq'
```

**Inspect headers and IDs only, never bodies.** A body can hold free text or a contact (threat model T-07), so do not open messages with "Get messages" in the UI. Ask the management API for the messages with their body cut to 0 bytes; `reject_requeue_true` leaves them in the DLQ:

```bash
curl -s -u "${RABBITMQ_USER:-escala}" -H 'content-type: application/json' -X POST   http://localhost:15672/api/queues/%2F/api.avaliacao-concluida.dlq/get   -d '{"count":10,"ackmode":"reject_requeue_true","encoding":"auto","truncate":0}'
```

`curl` asks for the password. Each message shows its headers: `escala-retry-count` (3 after the retries, absent for a malformed message) and `x-death` (the queue and the reason, `rejected`). The `eventId` and `traceId` of each message are in the `WARN` lines of the service that rejected it (Grafana, Loki; or `docker compose logs`).

**Free text is deleted after 7 days (SCRUM-195).** The messages of `worker.extracao-pedida.dlq` hold what a member wrote, so the policy `free-text-dlq-7-days` in `infra/rabbitmq/definitions.json` gives each one 7 days and then the broker deletes it. After that it cannot be replayed; the member already had the form as the answer. A message that is replayed and fails again starts a new 7 days. The other DLQs hold no free text of a member and have no limit.

- **When it starts to apply:** the broker imports the file each time it starts. In Compose: `docker compose restart rabbitmq`. In the clusters the pod restarts by itself when the ConfigMap changes, because the checksum in `infra/k8s/<env>/shared/rabbitmq.yaml` changes with it; queued messages survive the restart (SCRUM-155).
- **Once per environment, when the policy arrives:** RabbitMQ gives the 7 days to a message when it enters the queue. The ones already there never expire, and they also hold back the newer ones behind them. Check the count, and if it is not 0, purge that queue (or replay it, see below):

```bash
docker compose exec rabbitmq rabbitmqctl list_queues name messages policy | grep extracao-pedida.dlq
docker compose exec rabbitmq rabbitmqctl purge_queue worker.extracao-pedida.dlq
```

**Replay** once the cause is fixed (the database is back, the bug is deployed), with the shovel plugin, which moves the messages that are in the DLQ back to their queue and then deletes itself:

```bash
docker compose exec rabbitmq rabbitmqctl set_parameter shovel replay-worker-avaliacao-pedida   '{"src-protocol":"amqp091","src-uri":"amqp://","src-queue":"worker.avaliacao-pedida.dlq","src-delete-after":"queue-length","dest-protocol":"amqp091","dest-uri":"amqp://","dest-queue":"worker.avaliacao-pedida"}'
```

In the UI: Queues, the `.dlq` queue, "Move messages", destination the queue without `.dlq`.

- A replayed message keeps `escala-retry-count`: if it fails again, it goes back to the DLQ at once, without new retries. A malformed message always goes back to the DLQ; it is never dropped.
- Replaying is safe to repeat: consumers ignore an `eventId` they have already processed (RNF05). A request the worker answered `FAILED` is not marked as processed, so replaying it evaluates it again, and an `ELIGIBLE` result turns `EVALUATION_FAILED` into `ELIGIBLE`.
- Tried on Compose on 2026-11-12:
  1. `pg-elegibilidade-worker` was stopped and a piquete created; its slot stayed `PENDING`.
  2. The worker retried after 5 s, 30 s and 2 min (plus 30 s each time, waiting for a database connection), then the request was in `worker.avaliacao-pedida.dlq`.
  3. The inspect command above showed `escala-retry-count` 3 and no body.
  4. The `rabbitmq` container was recreated: both DLQ messages were still there.
  5. The database was started again and the replay command run: the slot was `ELIGIBLE` 2 seconds later, the DLQ was empty and the shovel had deleted itself.
  6. A malformed message replayed the same way went back to `api.avaliacao-concluida.dlq` with one delivery.

**Limitations.**

- The worker's database down: the worker cannot write the `FAILED` answer, so the slot stays `PENDING` (not `EVALUATION_FAILED`) until the DLQ is replayed.
- In dev, qa and prod the broker keeps its messages across a restart of its pod (SCRUM-155): `rabbitmq` is a StatefulSet with a volume, see [Broker volume](#broker-volume-scrum-155). Before SCRUM-155 a restart lost every queued message, the DLQs included.
- A listener that stops (SCRUM-88): on `elegibilidade-worker` readiness answers `503`, the pod leaves the Service, and `kubectl get pods` shows it not Ready. On `escala-api` the pod stays Ready and keeps serving; only `/actuator/health` answers `503`, so the stopped listener shows there and not in the pod status.
- In Compose, before SCRUM-95 the broker's data folder was named after the container ID, so a recreated container started empty. The container now has `hostname: rabbitmq`; the old folders `rabbit@<container ID>` stay in the volume and can be deleted (see [Run locally](#run-locally)).

## Runbook — degraded modes

Each row can be shown on purpose. If Escala itself is down, the corps goes back to the phone.

| Scenario | How to trigger (for the demo) | Expected behaviour | Recovery |
|---|---|---|---|
| IPMA down | Point the worker at the simulator (`IPMA_BASE_URL=http://ipma-sim:8090`, profile `evaluation`) and start with `IPMA_SIM_MODE=ok`, so that there is a value to keep. Then set `IPMA_SIM_MODE=unavailable`, recreate `ipma-sim` and restart `elegibilidade-worker` | The last RCM value is shown with its age (RF29); at or after the staleness threshold (3 h, `ESCALA_RISK_STALENESS`), the supervisor sees a warning that it may be out of date (ADR 0013). The schedule is unchanged | Set `IPMA_SIM_MODE=ok`, or point `IPMA_BASE_URL` back at `https://api.ipma.pt`, and wait for the next hourly poll, or restart `elegibilidade-worker` to poll at once. Rehearsed on Compose on 2026-12-26 and 2026-12-30 |
| AI down | **Off:** `AI_ENABLED=false` (the default in Compose) on `escala-api` and `elegibilidade-worker`, then recreate both. **No answer:** with `AI_ENABLED=true`, `docker compose pause elegibilidade-worker` (see [AI down](#ai-down)) | **Off:** *When I can't* shows only the form (RF35). **No answer:** after 10 s "This is taking too long. Your text is still here; pick the dates below.", with the form open and the text still in the box. A model slower than 7 s is stopped by the worker and the form opens too. Rehearsed on Compose on 2026-12-26 | `AI_ENABLED=true` on both services and recreate them, or `docker compose unpause elegibilidade-worker`: the late answer is ignored; check the queues and the DLQs |
| Worker down | `docker compose stop elegibilidade-worker`; in the cluster, scale the Deployment to 0 (see [Worker down](#worker-down)) | The API keeps answering; the week stays `CHECKING`, "who can come" fails after 20 s with *Check again*, free text falls back to the form after 10 s, a swap says "Check pending. Your shift will update when the check completes." after 20 s; nothing of these is applied or notified (RNF04). A cover already offered can still be accepted (ADR 0021). Rehearsed on Compose on 2026-11-28 and 2026-12-30 | `docker compose start elegibilidade-worker` (or scale to 1): the waiting checks complete, the week is published, the swap is applied and the members are notified; check the queues and the DLQs |

- The other §6.5 cases are `IPMA_SIM_MODE=delayed`, `incomplete` and `invalid` (SCRUM-76). An invalid or incomplete body keeps the last valid RCM and raises the warning. A delayed body keeps the newer of the cache and the old file.
- The "worker down" scenario was run on Compose (2026-11-28) and on dev in k3s (2026-12-01): the worker was scaled to 0 for 5 min 54 s, the pod was ready 72 s after the scale-up and the queues drained 39 s later, with nothing in a DLQ; see the [dev record](rehearsals/2026-12-01-worker-down-dev.md). Swaps and covers were run on Compose on 2026-12-30: the swap was applied 7.9 s after the worker started ([record](rehearsals/2026-12-30-worker-down-swap.md)).
- **Argo CD autosync has been off since 2026-11-29:** syncs are manual, one environment at a time, so a `kubectl scale` is not reverted. `infra/argocd/apps.yaml` still has `automated` (prune, self-heal) for `escala-dev`, and re-applying it would turn autosync back on. **For Diogo Costa** (platform owner): align `apps.yaml` with the manual syncs.
- **Seen on dev, 2026-11-01: `POST /api/v1/piquetes` answers `500` while `GET` and the health check answer `200`.** The log of `escala-api` (Grafana, Loki) showed `new row for relation "slot" violates check constraint "slot_status_check"`: the dev database was created when a slot status had three values (`OPEN`, `PROPOSED`, `FILLED`) and `ddl-auto=update` did not change the constraint when `PENDING` and `ELIGIBLE` were added. Fixed in Argo CD, not in Git: delete the PVC `data-pg-escala-api-0` and the pod `pg-escala-api-0` of `escala-dev` (the data of dev was test data only), then delete the pod of `escala-api` so it creates the tables again. Afterwards `POST` answered `201` and the slot went from `PENDING` to `ELIGIBLE` in 3 seconds. qa and prod were not affected: version `0.2.0` had no `slot` table. Since SCRUM-87, Flyway migrations change the schema ([ADR 0019](../adr/0019-version-the-database-schema-with-flyway-migrations.md)).
- Demo recordings: worker down, the [step log and screenshots](rehearsals/2026-11-28-worker-down.md) of 2026-11-28 and the [one with a swap and a cover](rehearsals/2026-12-30-worker-down-swap.md) of 2026-12-30; [IPMA down](rehearsals/2026-12-26-ipma-down.md) and [AI down](rehearsals/2026-12-26-ai-down.md) of 2026-12-26.

### AI down

`AI_ENABLED` (ADR 0011) goes to `escala-api` and `elegibilidade-worker`, and both must have the same value. It is off in Compose unless it is set, on in dev and qa, and off in prod. Neither case below needs a model login.

**AI off.** Start with the default, sign in as *Synthetic Member* and open *When I can't*: there is only the form.

```bash
docker compose up -d --build
```

**No answer.** Turn AI on and stop the worker from answering. Write a text and *Send*: after 10 s the form opens and the text is still in the box.

```bash
AI_ENABLED=true docker compose up -d
docker compose pause elegibilidade-worker
docker compose unpause elegibilidade-worker   # recovery
```

In PowerShell, set `$env:AI_ENABLED = "true"` first and run only the `docker compose` part. To turn AI off again, set it to `false` and run `docker compose up -d`. In the cluster, `AI_ENABLED` is in the ConfigMap of each service (`infra/k8s/<env>`); both pods must restart.

Known limit: a member who is writing when AI is turned off gets the form, but loses the text on *Send* (`409 ai_off`; [record](rehearsals/2026-12-26-ai-down.md)).

### Worker down

The scripted failure demo of SCRUM-98 (§6.8, §7.2.2 row 13; RNF04). Everything that needs a decision from the eligibility rules or from the extraction goes through `elegibilidade-worker`. With the worker stopped, `escala-api` keeps serving: it writes each request to its outbox and publishes it to RabbitMQ, where it waits in `worker.avaliacao-pedida` or `worker.extracao-pedida`. These queues have no message TTL, so nothing is lost. Nothing is applied and nobody is notified until the answer arrives.

**1. Before.** The worker queues have 1 consumer and 0 messages, and every DLQ is empty:

```bash
docker compose exec rabbitmq rabbitmqctl list_queues -q name messages consumers | grep -E '^(worker|api)\.'
```

**2. Stop the worker.**

- **Compose:** `docker compose stop elegibilidade-worker`
- **Cluster** (dev; written for Diogo Pereira or Diogo Costa, who has the kubeconfig, and run on dev on 2026-12-01, see the [dev record](rehearsals/2026-12-01-worker-down-dev.md)):

  ```bash
  kubectl -n escala-dev scale deployment/elegibilidade-worker --replicas=0
  kubectl -n escala-dev get pods -l app=elegibilidade-worker      # no pod left
  ```

  - The Deployment has no `replicas` field (the HPA sets it), so Argo CD's self-heal has no drift to revert.
  - With 0 replicas, the HPA stops scaling (`ScalingActive=False`) until the Deployment is scaled up again.
  - When you run it the first time, check both and note them here.

**3. What the user sees.** The texts are the ones in the app:

| Flow | With the worker stopped | On the server |
|---|---|---|
| **Publish the week** (supervisor) | *Publish* answers at once. After 60 s the page says: "Still checking the members on this week. It is published when the checks finish, unless one finds a conflict; nobody has been told yet. Reload the page in a moment to see it." | The publication stays `CHECKING` and its assignments `PROPOSED`, with evaluation `PENDING`. No notification is sent |
| **"Who can come"** (supervisor, shift panel) | "Checking who can come…", then after 20 s "Couldn't check who can come." with *Check again* | The `candidate_check` rows stay `PENDING`; each *Check again* adds a request |
| **Free text** (member, "Say it in your own words") | "Reading…", then after 10 s: "This is taking too long. Your text is still here; pick the dates below." The member uses the form, which needs no worker | The PWA discards the message after 10 s (SCRUM-89). The `ExtracaoPedida` stays in `worker.extracao-pedida` |
| **Swap** (member, *Accept* in the bell) | "Checking both shifts…", then after 20 s: "Check pending. Your shift will update when the check completes." The sentence is only on that screen: opening the bell again shows the question as before | The `swap_request` stays `PENDING` and its two checks wait in `worker.avaliacao-pedida`. Both members keep their shifts. The gauge `escala_checks_waiting` does not count them |
| **Cover** (member, *Yes, I can* in the bell) | "You are covering this shift." at once: the colleague was checked when the question was sent (ADR 0021). It waits only when the shifts of the colleague changed after that check (SCRUM-204) | The cover is accepted. After a new "I can't come" the supervisor is told, and the colleagues are asked only when the worker answers |

**4. Show it.**

- **Queues:** the `messages` column of `worker.avaliacao-pedida` and `worker.extracao-pedida` grows, with 0 consumers (`rabbitmqctl list_queues` as in step 1; in the cluster: `kubectl -n escala-dev exec rabbitmq-0 -- rabbitmqctl list_queues -q name messages consumers`).
- **Dashboard:** *Escala - operations*, panel **Checks waiting for the worker** (`escala_checks_waiting{purpose}`). It grows by purpose.
  - It counts the requests that still wait for an answer, retries included, in the `escala-api` database. It is **not** the size of the queues.
  - `escala-api` has no permission on the `worker.*` queues, on purpose (least privilege).
  - `EXTRACTION` drops back to 0 once the PWA has discarded the message, although the request is still in the queue.

**5. Bring it back.**

- **Compose:** `docker compose start elegibilidade-worker`
- **Cluster:**

  ```bash
  kubectl -n escala-dev scale deployment/elegibilidade-worker --replicas=1
  kubectl -n escala-dev rollout status deployment/elegibilidade-worker
  ```

The waiting requests are processed:

- the week becomes `PUBLISHED`, or `BLOCKED` if a check finds a conflict;
- the members are notified;
- *Check again* shows who can come;
- the panel drains to 0.

**A late free-text result is ignored on purpose.** By then the message was discarded and the member has used the form. `escala-api` logs `ExtracaoConcluida ignored, no message waits for it` and saves nothing (TC-SCRUM-89-03).

**6. Check.**

- Both worker queues are at 0 messages with 1 consumer.
- Every DLQ is empty. If not, see [Dead-letter queues](#dead-letter-queues).
- The panel is at 0.

**Rehearsed** on Compose on 2026-11-28 ([step log and screenshots](rehearsals/2026-11-28-worker-down.md)), on dev on 2026-12-01 ([record](rehearsals/2026-12-01-worker-down-dev.md)) and on Compose on 2026-12-30, with a swap and a cover ([record](rehearsals/2026-12-30-worker-down-swap.md)). On 2026-11-28:

- The worker was down for 4 min 14 s.
- 4 evaluation requests and 1 extraction request were waiting.
- Everything completed 9 s after the start, and the week was published.
- Nothing went to a DLQ.

## Known limitations in the evaluation environment

| Functionality | Why it cannot run there | Evidence provided |
|---|---|---|
| Unavailability in the member's own words, read by the AI (SCRUM-75), and the evaluation of the AI (profile `ai-eval`, SCRUM-38) | It needs the login token of a team member, which is not shipped, and the network. The form is shown instead (SCRUM-89) | [The real model on dev](../testing/functional/2026-12-04-ai-on-dev.md), with screenshots; [how often it is right](../ai/haiku-results-2026-12-24-prompt-v2.md), with the prompt that the product uses |
| Live fire risk from IPMA (SCRUM-76) | The profile uses the simulator, so that it works offline and can show an IPMA that fails | The simulator answers with a file saved from IPMA on 2026-11-21. With a network, the same stack without the profile reads the live service |
| Deployment by GitOps (Argo CD), rollback and automatic scaling | They belong to the Kubernetes cluster of the team, not to Compose ([ADR 0018](../adr/0018-run-docker-compose-for-evaluation-and-kubernetes-with-argo-cd-for-team-environments.md)) | [Rollback](#rollback) rehearsed on qa on 2026-11-01; the worker stopped and started on dev, [record](rehearsals/2026-12-01-worker-down-dev.md). Each service has an autoscaler (`infra/k8s/<env>/<service>/hpa.yaml`), which can add a second pod only on prod. No record shows one adding a pod |
| Grafana with the data of dev, qa and prod, and the logs of every service in one place (Loki) | Loki and the collector of the logs run only in the cluster. The profile `observability` has the same dashboard, with the metrics and traces of your own stack, and `docker compose logs` has the logs | Two screenshots of the dashboard of the cluster, in the [record of dev](rehearsals/2026-12-01-worker-down-dev.md). None of the logs |
| Nightly backups, their copy outside the cluster and their restore (SCRUM-91) | They are jobs of the Kubernetes cluster (`infra/k8s/<env>/<service>/backup.yaml`), and the copy goes to Azure | On each pull request, [a test](../../infra/backup/test_offsite_copy.py) runs the script of the copy against an emulator of the Azure storage and restores the latest copy into an empty database (TC-SCRUM-91-01 to 04). No restore of a backup of the cluster was recorded yet |
| The app installed on a phone, and opened there with no network | A browser installs an app only from HTTPS or from `localhost`. A phone reaches this stack by the address of the computer, without HTTPS: the page opens, but without the service worker that the app needs. On the computer itself, `localhost` is accepted | dev, qa and prod have HTTPS. The app opening with no network is tested in a browser on each pull request (TC-SCRUM-183-03 and TC-SCRUM-184-08, in [`e2e`](../../e2e/README.md)). Not tried on a real phone yet |

Checked on 2026-12-30 on the stack of the [record](rehearsals/2026-12-30-clean-clone.md). The simulated sign-in (ADR 0006) is not in the list, because it is the same in every environment.

## Done when
- [x] Someone who did not write it ran the *Run locally* command from a clean clone with the `evaluation` profile, then ran it again with the network disconnected once the images were built, and every check under *It works when* passed both times. Pedro Costa, 2026-12-31, with help from Claude: the services healthy, the slot `ELIGIBLE` and the principal journey, with and without network. The first run with the network was `docker compose up --build`, without the profile `evaluation`; the profile ran with the network only later, to build the simulator. The first run without network passed only because an older image of the simulator was there. The health addresses, the `401` and the `403` were not noted ([record](rehearsals/2026-12-30-clean-clone.md#by-a-person-on-31-december))
- [x] The *Configuration* table matches `.env.example` (the 22 variables of the file, with the same defaults, 2026-12-30), and no secret value appears in this document or the repository
- [x] The rollback was rehearsed on a deployed environment (qa, 2026-11-01) and restored the previous version; prod was not rehearsed
- [x] Each runbook scenario was triggered and recovered at least once, with the behaviour and messages on **07 · Technical Design**: IPMA down ([2026-12-26](rehearsals/2026-12-26-ipma-down.md), Claude Code for Pedro Costa), AI down ([2026-12-26](rehearsals/2026-12-26-ai-down.md), the same) and worker down ([2026-11-28](rehearsals/2026-11-28-worker-down.md), Diogo Pereira with Claude Code; [2026-12-01, on dev](rehearsals/2026-12-01-worker-down-dev.md), Diogo Pereira). With the sentences of the current app, all three again on [2026-12-30](rehearsals/2026-12-30-worker-down-swap.md) (the AI on and not answering, but not off), Claude Code for Diogo Pereira
- [ ] Reviewed by another team member
- [x] Guidance and example blocks removed
- [ ] Status set to Done

## Running dev, qa and prod on one VM (escala-vm, 7.7 GiB)

The three environments and the observability stack share one k3s node. What keeps it stable:

- **One replica per service in dev and qa.** The HPAs have `maxReplicas: 1` there. With a CPU request of 50m, a JVM start-up alone is above 70% of the request, so a higher maximum scaled every service to 2 pods and doubled the JVMs. Prod keeps `maxReplicas: 2`, with a 150m request, a target of 80% and a 5-minute scale-up window.
- **Small JVMs.** The image reads `JAVA_OPTS` (default `-XX:MaxRAMPercentage=70`, for Compose). Each ConfigMap sets `-XX:+UseSerialGC -XX:TieredStopAtLevel=1 -Xss512k -XX:+ExitOnOutOfMemoryError` and the share of the limit that the heap may take: `-XX:MaxRAMPercentage=40` for `escala-api` (limit 576Mi) and `25` for `elegibilidade-worker` (limit 512Mi). The rest of `escala-api` takes about 270Mi in use; the rest of the worker takes about 220Mi, and the Claude Code CLI about 115Mi more while it reads a message. A bigger share, or a smaller limit, stops them with `OOMKilled` (SCRUM-232). A flag written in the `ENTRYPOINT` would win over `JAVA_TOOL_OPTIONS`, so none is hardcoded there.
- **No second pod during a rollout in dev and qa** (`maxSurge: 0`). Prod keeps `maxSurge: 1, maxUnavailable: 0`.
- **Trace sampling** `parentbased_traceidratio`: 0.25 in dev and qa, 0.1 in prod (`OTEL_TRACES_SAMPLER_ARG`). Probes from three environments no longer fill Tempo. The `trace_id` in the logs is still there. Raise it while debugging.
- **Tempo:** `GOMEMLIMIT` must stay below the container limit (400MiB under 512Mi), and retention is 3 days.
- **RabbitMQ:** one Erlang scheduler without busy-waiting, and a readiness probe every 30 s (each run starts an Erlang VM).
- **Start the environments one at a time** (dev, then qa, then prod) after a VM restart, and wait for `kubectl get pods -A` to settle. Argo CD autosync and self-heal have been off since 2026-11-29: syncs are manual, one environment at a time, so a `kubectl scale` is not reverted. Even with self-heal on, a `kubectl scale` of `escala-api`, `elegibilidade-worker` or `web` would not be reverted, because their Deployments do not set `replicas` in Git (their HPAs do). The `rabbitmq` and PostgreSQL StatefulSets do set `replicas: 1`, so self-heal would revert a scale of those. `infra/argocd/apps.yaml` still has `automated` for `escala-dev`; see the note for Diogo Costa in [Runbook — degraded modes](#runbook--degraded-modes).
