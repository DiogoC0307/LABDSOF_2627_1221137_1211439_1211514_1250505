#!/bin/sh
# SCRUM-91 (T-14): copy the newest nightly dump to Azure Blob Storage, outside the cluster, then delete the
# off-cluster copies older than 7 days. Runs in the backup CronJob, after pg_dump (image curlimages/curl).
#
# Environment:
#   CONTAINER_URL  https://<account>.blob.core.windows.net/<container>   (Secret backup-offsite, key container-url)
#   SAS            SAS token of that container, without the leading '?'  (Secret backup-offsite, key sas)
#   PREFIX         escala | elegibilidade: the dumps of this database are <PREFIX>-YYYY-MM-DD_HHMM.dump
#   BACKUP_DIR     where pg_dump wrote them (default /backups)
#   TODAY          YYYY-MM-DD, for the tests only (default: today, UTC, like the names of the dumps)
#
# Retention (TC-SCRUM-91-02): a copy dated 7 days before TODAY is kept; 8 days or more is deleted. Old copies are
# deleted only after today's copy is stored and checked, so a failing night never erases the last good copies; and
# the storage has no lifecycle rule, so nothing is deleted while the job is not running.
# The SAS token is never printed: curl reads the URL from a private temporary file, not from its arguments.
set -eu

: "${CONTAINER_URL:?CONTAINER_URL is not set: the Secret backup-offsite is missing (see docs/operations)}"
: "${SAS:?SAS is not set: the Secret backup-offsite is missing (see docs/operations)}"
: "${PREFIX:?PREFIX is not set}"
BACKUP_DIR=${BACKUP_DIR:-/backups}
TODAY=${TODAY:-$(date -u +%Y-%m-%d)}
KEEP_DAYS=7
API_VERSION=2021-12-02

umask 077
CONFIG=$(mktemp)
trap 'rm -f "$CONFIG"' EXIT

# storage <method> <blob name, or empty for the container> <query, or empty> [curl options...]
storage() {
	method=$1 blob=$2 query=$3
	shift 3
	printf 'url = "%s"\n' "$CONTAINER_URL${blob:+/$blob}?${query:+$query&}$SAS" > "$CONFIG"
	if [ "$method" = HEAD ]; then set -- -I "$@"; else set -- -X "$method" "$@"; fi
	curl --config "$CONFIG" -fsS --retry 3 --retry-all-errors -H "x-ms-version: $API_VERSION" "$@"
}

list() {
	storage GET "" "restype=container&comp=list&prefix=$PREFIX-" | grep -o '<Name>[^<]*</Name>' | sed 's/<Name>\(.*\)<\/Name>/\1/'
}

FILE=$(ls -1t "$BACKUP_DIR"/"$PREFIX"-*.dump 2>/dev/null | head -n 1 || true)
[ -n "$FILE" ] || { echo "no $PREFIX-*.dump in $BACKUP_DIR" >&2; exit 1; }
NAME=$(basename "$FILE")
SIZE=$(wc -c < "$FILE" | tr -d ' ')

storage PUT "$NAME" "" -H "x-ms-blob-type: BlockBlob" -H "Content-Type: application/octet-stream" -T "$FILE" -o /dev/null
STORED=$(storage HEAD "$NAME" "" | tr -d '\r' | awk -F': ' 'tolower($1)=="content-length" {print $2}')
[ "$STORED" = "$SIZE" ] || { echo "the copy of $NAME has ${STORED:-no} bytes, expected $SIZE" >&2; exit 1; }
echo "off-cluster copy stored: $NAME ($SIZE bytes)"

CUTOFF=$(date -u -d "@$(( $(date -u -d "$TODAY" +%s) - KEEP_DAYS * 86400 ))" +%Y%m%d)
for blob in $(list); do
	day=$(echo "$blob" | sed -n "s/^$PREFIX-\([0-9]\{4\}\)-\([0-9][0-9]\)-\([0-9][0-9]\)_[0-9]\{4\}\.dump$/\1\2\3/p")
	if [ -n "$day" ] && [ "$day" -lt "$CUTOFF" ]; then
		storage DELETE "$blob" "" -o /dev/null
		echo "off-cluster copy deleted (older than $KEEP_DAYS days): $blob"
	fi
done

echo "off-cluster copies of $PREFIX:"
list | sed 's/^/  /'
