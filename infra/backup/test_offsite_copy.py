#!/usr/bin/env python3
"""SCRUM-91 (T-14): tests of infra/backup/offsite-copy.sh against Azurite, the Azure Storage emulator.

Needs Docker and Python 3 (standard library only). Run: python3 infra/backup/test_offsite_copy.py

TC-SCRUM-91-01  the newest dump is copied off the cluster, with the same bytes
TC-SCRUM-91-02  of 8 earlier nights, the copy 7 days old is kept and the one 8 days old is deleted
TC-SCRUM-91-03  the script only sees a container-scoped SAS, never prints it, and deletes nothing when the copy fails;
                the three ConfigMaps hold the same script as this folder (no stale copy in a cluster)
TC-SCRUM-91-04  the latest off-cluster copy restores into a scratch database (rows compared, time printed)
"""
import base64
import datetime as dt
import hashlib
import hmac
import os
import pathlib
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "infra/backup/offsite-copy.sh"
AZURITE = "mcr.microsoft.com/azure-storage/azurite:3.34.0"
CURL = "curlimages/curl:8.11.1"
POSTGRES = "postgres:17-alpine"
ACCOUNT = "scrum91"
# A random key for this run only, given to Azurite (AZURITE_ACCOUNTS); no storage key is written in the repository.
ACCOUNT_KEY = base64.b64encode(os.urandom(64)).decode()
VERSION = "2021-12-02"
TODAY = dt.date(2026, 12, 29)
RUN = uuid.uuid4().hex[:8]
NET = f"scrum91-{RUN}"

passed = []


def sh(*args, check=True, **kw):
    return subprocess.run(args, check=check, text=True, capture_output=True, **kw)


def sign(string_to_sign):
    key = base64.b64decode(ACCOUNT_KEY)
    return base64.b64encode(hmac.new(key, string_to_sign.encode(), hashlib.sha256).digest()).decode()


def expiry():
    return (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M:%SZ")


def account_sas():
    """For the test's own setup and checks: every permission on the account."""
    sp, ss, srt, se = "racwdl", "b", "sco", expiry()
    sig = sign("\n".join([ACCOUNT, sp, ss, srt, "", se, "", "", VERSION, ""]) + "\n")
    return urllib.parse.urlencode({"sv": VERSION, "ss": ss, "srt": srt, "sp": sp, "se": se, "sig": sig})


def container_sas(container, sp="rcwdl"):
    """What infra/backup/provision-azure.sh gives the cluster: one container, these permissions only."""
    se = expiry()
    resource = f"/blob/{ACCOUNT}/{container}"
    sig = sign("\n".join([sp, "", se, resource, "", "", "", VERSION, "c", "", "", "", "", "", "", ""]))
    return urllib.parse.urlencode({"sv": VERSION, "sr": "c", "sp": sp, "se": se, "sig": sig})


class Blob:
    def __init__(self, port):
        self.base = f"http://127.0.0.1:{port}/{ACCOUNT}"
        self.sas = account_sas()

    def call(self, method, path, query="", data=None, headers=None):
        url = f"{self.base}/{path}?{query + '&' if query else ''}{self.sas}"
        req = urllib.request.Request(url, data=data, method=method, headers={"x-ms-version": VERSION, **(headers or {})})
        with urllib.request.urlopen(req) as resp:
            return resp.read()

    def create_container(self, name):
        self.call("PUT", name, "restype=container")

    def put(self, container, name, data):
        self.call("PUT", f"{container}/{name}", data=data, headers={"x-ms-blob-type": "BlockBlob"})

    def get(self, container, name):
        return self.call("GET", f"{container}/{name}")

    def names(self, container):
        xml = self.call("GET", container, "restype=container&comp=list").decode()
        return sorted(part.split("</Name>")[0] for part in xml.split("<Name>")[1:])


def dump_name(prefix, day):
    return f"{prefix}-{day:%Y-%m-%d}_0300.dump"


def run_script(backups, container, sas, prefix="escala", extra=()):
    # as in the CronJob: user 100, read-only root filesystem, a small writable /tmp
    return sh("docker", "run", "--rm", "--network", NET, "--user", "100", "--read-only", "--tmpfs", "/tmp:size=1m",
              "-v", f"{backups}:/backups:ro",
              "-v", f"{SCRIPT}:/offsite-copy.sh:ro",
              "-e", f"CONTAINER_URL=http://azurite:10000/{ACCOUNT}/{container}", "-e", f"SAS={sas}",
              "-e", f"PREFIX={prefix}", "-e", f"TODAY={TODAY:%Y-%m-%d}", *extra,
              CURL, "sh", "/offsite-copy.sh", check=False)


def check(name, condition, detail=""):
    if not condition:
        raise AssertionError(f"{name} failed. {detail}")
    passed.append(name)
    print(f"ok  {name}")


def postgres_ready(container, db):
    # Over TCP, not the Unix socket: on first start the image runs a temporary server on the socket only, to create
    # the database, then stops it and starts the real one. A check on the socket can pass on the temporary server and
    # the next command then finds no server (seen in CI). The real server is the only one listening on TCP.
    return sh("docker", "exec", container, "psql", "-h", "127.0.0.1", "-U", "postgres", "-d", db, "-c", "select 1",
              check=False).returncode == 0


def wait_for(fn, what, seconds=60):
    end = time.time() + seconds
    while time.time() < end:
        try:
            if fn():
                return
        except Exception:
            pass
        time.sleep(1)
    raise TimeoutError(what)


def configmaps_in_sync():
    rendered = sh("sh", str(ROOT / "infra/backup/render-configmaps.sh"), "--stdout").stdout
    for env in ("dev", "qa", "prod"):
        committed = (ROOT / f"infra/k8s/{env}/shared/backup-offsite-script.yaml").read_text()
        expected = rendered.split(f"# env: {env}\n", 1)[1].split("# env: ", 1)[0]
        check(f"TC-SCRUM-91-03 the {env} ConfigMap holds infra/backup/offsite-copy.sh", committed == expected,
              "run: sh infra/backup/render-configmaps.sh")


def main():
    configmaps_in_sync()
    sh("docker", "network", "create", NET)
    containers = []
    try:
        azurite = f"scrum91-azurite-{RUN}"
        sh("docker", "run", "-d", "--name", azurite, "--network", NET, "--network-alias", "azurite", "-p", "127.0.0.1::10000",
           "-e", f"AZURITE_ACCOUNTS={ACCOUNT}:{ACCOUNT_KEY}", AZURITE, "azurite-blob", "--blobHost", "0.0.0.0", "--skipApiVersionCheck")
        containers.append(azurite)
        port = sh("docker", "port", azurite, "10000").stdout.strip().split(":")[-1]
        blob = Blob(port)
        wait_for(lambda: blob.create_container("escala-test") is None, "Azurite did not start")

        with tempfile.TemporaryDirectory() as tmp:
            backups = pathlib.Path(tmp) / "backups"
            backups.mkdir()
            os.chmod(backups, 0o777)

            # A real pg_dump, made as the CronJob makes it, of a database with some rows.
            pg = f"scrum91-pg-{RUN}"
            sh("docker", "run", "-d", "--name", pg, "-e", "POSTGRES_PASSWORD=test", "-e", "POSTGRES_DB=escala",
               "-v", f"{backups}:/backups", POSTGRES)
            containers.append(pg)
            wait_for(lambda: postgres_ready(pg, "escala"), "PostgreSQL did not start")
            sh("docker", "exec", pg, "psql", "-U", "postgres", "-d", "escala", "-v", "ON_ERROR_STOP=1", "-c",
               "create table piquete (id uuid primary key, starts_at timestamptz not null);"
               "insert into piquete select gen_random_uuid(), now() + (n || ' hours')::interval from generate_series(1, 5000) n;")
            today_dump = dump_name("escala", TODAY)
            sh("docker", "exec", pg, "pg_dump", "-U", "postgres", "-d", "escala", "-Fc", "-f", f"/backups/{today_dump}")
            local = (backups / today_dump).read_bytes()

            # 8 earlier nights already off the cluster, plus copies that are not this database's dumps
            for days in range(1, 9):
                blob.put("escala-test", dump_name("escala", TODAY - dt.timedelta(days=days)), b"old")
            blob.put("escala-test", dump_name("elegibilidade", TODAY - dt.timedelta(days=30)), b"other db")
            blob.put("escala-test", "escala-notes.txt", b"not a dump")

            # TC-SCRUM-91-03: a wrong SAS stores nothing and deletes nothing
            before = blob.names("escala-test")
            bad = container_sas("escala-test").replace("sig=", "sig=AAAA")
            result = run_script(backups, "escala-test", bad)
            check("TC-SCRUM-91-03 a refused copy fails the job", result.returncode != 0, result.stdout + result.stderr)
            check("TC-SCRUM-91-03 a refused copy deletes no older copy", blob.names("escala-test") == before)

            # A SAS of another container (another environment) cannot write here
            blob.create_container("other-env")
            result = run_script(backups, "escala-test", container_sas("other-env"))
            check("TC-SCRUM-91-03 the SAS of another environment's container is refused", result.returncode != 0)

            # Missing Secret: the job fails and says why
            result = run_script(backups, "escala-test", "")
            check("TC-SCRUM-91-03 no Secret: the job fails and says so",
                  result.returncode != 0 and "backup-offsite" in result.stderr, result.stderr)

            sas = container_sas("escala-test")
            result = run_script(backups, "escala-test", sas)
            print(result.stdout, result.stderr, sep="")
            check("the job succeeds", result.returncode == 0, result.stderr)
            signature = urllib.parse.parse_qs(sas)["sig"][0]
            check("TC-SCRUM-91-03 the SAS token is not in the job's output",
                  signature not in result.stdout + result.stderr and "sig=" not in result.stdout + result.stderr)

            names = blob.names("escala-test")
            check("TC-SCRUM-91-01 the newest dump is stored off the cluster, with the same bytes",
                  today_dump in names and blob.get("escala-test", today_dump) == local)
            check("TC-SCRUM-91-02 the copy 7 days old is kept",
                  dump_name("escala", TODAY - dt.timedelta(days=7)) in names, names)
            check("TC-SCRUM-91-02 the copy 8 days old is deleted",
                  dump_name("escala", TODAY - dt.timedelta(days=8)) not in names, names)
            check("TC-SCRUM-91-02 the copies 1 to 6 days old are kept",
                  all(dump_name("escala", TODAY - dt.timedelta(days=d)) in names for d in range(1, 7)), names)
            check("TC-SCRUM-91-02 other databases' copies and other files are not touched",
                  dump_name("elegibilidade", TODAY - dt.timedelta(days=30)) in names and "escala-notes.txt" in names, names)

            # TC-SCRUM-91-04: the restore of the runbook, from the latest off-cluster copy into a scratch database
            started = time.monotonic()
            latest = sorted(n for n in blob.names("escala-test") if n.startswith("escala-") and n.endswith(".dump"))[-1]
            restore_dir = pathlib.Path(tmp) / "restore"
            restore_dir.mkdir()
            (restore_dir / "latest.dump").write_bytes(blob.get("escala-test", latest))
            os.chmod(restore_dir / "latest.dump", 0o644)
            scratch = f"scrum91-scratch-{RUN}"
            sh("docker", "run", "-d", "--name", scratch, "-e", "POSTGRES_PASSWORD=test", "-v", f"{restore_dir}:/restore:ro", POSTGRES)
            containers.append(scratch)
            wait_for(lambda: postgres_ready(scratch, "postgres"), "scratch PostgreSQL did not start")
            sh("docker", "exec", scratch, "createdb", "-U", "postgres", "restore_check")
            sh("docker", "exec", scratch, "pg_restore", "-U", "postgres", "-d", "restore_check", "--no-owner", "--exit-on-error",
               "/restore/latest.dump")
            elapsed = time.monotonic() - started
            count = lambda c, db: sh("docker", "exec", c, "psql", "-U", "postgres", "-d", db, "-tAc",
                                     "select count(*), max(starts_at) from piquete").stdout.strip()
            check("TC-SCRUM-91-04 the latest off-cluster copy restores into a scratch database with the same rows",
                  latest == today_dump and count(scratch, "restore_check") == count(pg, "escala"))
            print(f"restore of {latest} ({len(local)} bytes): {elapsed:.1f} s (download, scratch database, pg_restore)")
    finally:
        for c in containers:
            sh("docker", "rm", "-f", "-v", c, check=False)
        sh("docker", "network", "rm", NET, check=False)

    print(f"\n{len(passed)} checks passed")


if __name__ == "__main__":
    try:
        main()
    except (AssertionError, TimeoutError, subprocess.CalledProcessError, urllib.error.HTTPError) as e:
        detail = getattr(e, "stderr", "") or ""
        print(f"FAILED: {e} {detail}", file=sys.stderr)
        sys.exit(1)
