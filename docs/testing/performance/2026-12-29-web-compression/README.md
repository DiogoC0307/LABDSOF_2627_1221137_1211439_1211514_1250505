# Performance: the app sent compressed (SCRUM-190)

- **Date:** 2026-12-29.
- **Version:** "Before" is `main` (`a17f4983`); "After" is branch `perf/SCRUM-190-compress-web`, which starts from it and changes only the nginx configuration. Measured also with the app of pull request #171 (`28b8844c`, pages that come on demand), which has that `main` in it.
- **Who:** Diogo Pereira, with AI assistance (Claude), driving the PWA with Playwright.
- **Where:** Docker Compose on a laptop, image `nginx:1.27-alpine` (nginx 1.27.5), with the memory limit of the pod (64 MiB). The old and the new configuration ran side by side, with the same API and the same data.
- **Browser and device:** Chromium on Windows 11, headless, 360 x 740 px. Not a real phone.
- **Network:** "Slow 4G" of Chrome's DevTools: 1.44 Mb/s down, 0.675 Mb/s up, 562.5 ms of latency. Nothing kept from an earlier visit, and no service worker.
- **Data:** synthetic only.

## Until the week is on the screen

A member who is signed in opens the app for the first time. Seconds until the week that the API sent is on the screen:

| App | Configuration | 1 | 2 | 3 | Middle | Received |
|---|---|---|---|---|---|---|
| `main` | Before | 7.17 | 7.16 | 7.14 | **7.16** | 959 kB |
| `main` | After | 3.28 | 3.28 | 3.28 | **3.28** | 261 kB |
| With #171 | Before | 6.14 | 6.16 | 6.12 | **6.14** | 775 kB |
| With #171 | After | 3.06 | 3.08 | 3.06 | **3.06** | 221 kB |

Until the sign-in page, for who is not signed in:

| App | Configuration | 1 | 2 | 3 | Middle |
|---|---|---|---|---|---|
| `main` | Before | 7.59 | 7.57 | 7.60 | **7.59** |
| `main` | After | 3.49 | 3.49 | 3.48 | **3.49** |
| With #171 | Before | 6.57 | 6.58 | 6.57 | **6.57** |
| With #171 | After | 3.46 | 3.48 | 3.49 | **3.48** |

`main` at 2, 4 and 8 seconds, as today and compressed:

![The first visit at 360 px: as today the page is empty at 2 and 4 s and has the week at 8 s; compressed it has the week at 4 s](01-first-visit-slow-4g-360.png)

## What goes compressed

| File | Before | After |
|---|---|---|
| `main-*.js` | 902 kB | 243 kB |
| `ngsw-worker.js` | 85 kB | 19 kB |
| `styles-*.css` | 35 kB | 8 kB |
| `index.html` | 15.5 kB | 3.5 kB |
| `ngsw.json` | 2.9 kB | 1.1 kB |
| `manifest.webmanifest` | 381 B | 253 B |
| `icons/icon.svg` | 271 B | 223 B |

- Only for a request with `Accept-Encoding: gzip`. Without it the files come as before. Both answers have `Vary: Accept-Encoding`.
- PNG, ICO and WOFF2 come as before: they are compressed already.
- This nginx has no type for `.webmanifest`, so the manifest goes out as `application/octet-stream`, as before. That is why this type is in `gzip_types`; no other file of the app has it.
- **Level 5.** All the text files of the app are 320 kB at level 1, 275 kB at level 5 and 273 kB at level 9, which takes 1.7 times as long as level 5.
- **`gzip_proxied any`.** Without it, nginx does not compress for a request with a `Via` header, which a proxy may add. Seen here with a made-up header; whether the cluster's Traefik adds it was not checked.
- **The API is not compressed.** Its answers have personal data, and compressing them needs a look at BREACH first. The directives are inside `location /`, so they do not reach `/api/`.

## What it costs the pod

Measured in the container with 64 MiB, on a laptop, which is faster than the VM. One first visit (7 files) takes 24 ms of CPU, and took 5 ms.

**The memory gets better.** `main-*.js` asked for by many at the same time, each at 20 kB/s, from another container on the same network. What was not read yet waits in the memory of the pod, and compressed it is about a quarter:

| Downloads at the same time | Before: memory at its highest | After: memory at its highest |
|---|---|---|
| 50 | 48 MiB | 22 MiB |
| 60 | 56 MiB | |
| 80 | Out of memory: the container was killed | |
| 100 | Out of memory: the container was killed (3 of 3 times) | 30 MiB |
| 200 | | 41 MiB |
| 300 | | 51 MiB |

- In the first two rounds with the new configuration, 4 of 300 downloads were closed before the end. The cause was not found: nginx was not short of memory and none of its processes was killed. It did not happen again in 2,800 more, also with the log of nginx at `info`.
- In the cluster Traefik is between the phones and nginx, so the numbers there can be different.
- An app that is already installed takes the files from the phone and asks only for `ngsw.json`, once a minute while it is open. The 24 ms are for a first visit, or for a new version.
- **Autoscaler.** The pod requests 10m of CPU and the autoscaler aims at 70% of it, 7 ms of CPU a second. On this laptop, one first visit every 3.4 s without a stop reaches it; before it was one every 0.8 s. In dev and qa there is never a second pod (`maxReplicas: 1`). In prod there can be two, so many first visits together, as right after a new version, may start the second one for some minutes.
- If that is ever a problem, the files can be compressed when the image is built (`gzip_static`, which this nginx has), at no cost for the pod. It changes `apps/web/Dockerfile`, so it is not in this change.

## The service worker and a new version

By hand, with the new configuration, on one address, with the app of `main` first and the app of #171 put in its place:

| Step | Result |
|---|---|
| First visit | The service worker installs and keeps the app |
| No network, page loaded again | The app opens |
| The files of the other version put on the server, with the app open | "Reload" appears after 36 s (the app asks every minute) |
| "Reload" | The other version opens, and also with no network |

A file that did not change answers `304` to its `ETag`, which is a weak one (`W/"…"`) when compressed.

## In the cluster

**Changing the ConfigMap does not restart nginx by itself.** nginx reads its configuration only when it starts. The new file reaches the pod's folder after a while, and nginx does not look at it.

**A deploy does swap the pod**, as the repository is today:

- Each merge to `main` builds the three images with the commit's SHA as the tag, also when only `infra/` changed. `deploy.yml` writes that tag in the manifests, so the `web` Deployment changes, and Kubernetes starts a new pod, which reads the new ConfigMap. Seen on the branch `deploy/dev`: the last deploy changed `escala-web:52438cb3…` to `escala-web:a17f4983…`.
- qa and prod do the same with the tags `X.Y.Z-rc.<run>` and `X.Y.Z`.
- Argo CD waits for a click on **Sync** in every environment, so nothing changes before that.

**What does not swap it:** a ConfigMap changed by hand, or a deploy with the tag that is already there. Then nginx keeps the old configuration until `kubectl -n <namespace> rollout restart deployment/web`. RabbitMQ has a checksum of its configuration on its pod for this (SCRUM-195); `web` does not.

On 2026-12-29, before this change, dev answered `index.html` with 15,489 bytes and no `Content-Encoding`, to a request that accepted gzip: the ingress does not compress either. After the Sync, this shows `Content-Encoding: gzip`:

```bash
curl -s -o /dev/null -D - -H 'Accept-Encoding: gzip' https://escala-dev.duckdns.org/index.html
```

## Automated

[`e2e/tests/compression.spec.ts`](../../../../e2e/tests/compression.spec.ts), in the `e2e` job of the CI:

| Test | What it checks | Seen to fail with |
|---|---|---|
| TC-SCRUM-190-11 | Every file that the service worker keeps, its own two and a page: compressed or not, as above, the same file once opened, and also with a `Via` header | The configuration of `main` |
| TC-SCRUM-190-12 | A list of the API, signed in, is not compressed | `gzip on` for the whole server |
| TC-SCRUM-190-13 | `location /` is the same in Compose, dev, qa and prod, and nothing else compresses | Another level in qa |

No CI job looks at `infra/k8s` by itself, so TC-SCRUM-190-13 is in this file too. `nginx -t` passed, with no warnings, with each of the four configurations in `nginx:1.27-alpine` (by hand; the three of the cluster with a made-up address for `escala-api`).

TC-SCRUM-183-03 installs the service worker and opens the app with no network, on this configuration, at every run.

The whole browser suite passed on the Docker stack (34 tests). With #171 joined on the laptop only, its tests of the pages on demand, of the shell and of the app with no network passed too, with these three (29 tests).

## Not covered here

- The cluster, after the change: nothing was applied there.
- A real phone and other browsers.
- The memory with more than 300 slow downloads at the same time.
- Brotli: the image does not have it.
