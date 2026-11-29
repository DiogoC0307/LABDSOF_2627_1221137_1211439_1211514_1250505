#!/usr/bin/env bash
# Usage: infra/scripts/seal-claude-token.sh [--force]
# Seals the Claude Code CLI login token of elegibilidade-worker (SCRUM-90, ADR 0016) as the Secret claude-code-auth,
# key token, and writes ENCRYPTED SealedSecrets (safe to commit) for dev and qa only:
#   dev/elegibilidade-worker/sealed-secret-claude.yaml
#   qa/elegibilidade-worker/sealed-secret-claude.yaml
# prod gets none: AI is off there (AI_ENABLED=false) and its Deployment has no token.
# The token comes from `claude setup-token` (valid for one year); paste it at the prompt. It is read with `read -rs`,
# given to kubectl on stdin (never as an argument, so it is not in the process list), and never written to a file, a
# log or the screen: the unencrypted Secret exists only in the pipe from kubectl to kubeseal.
# Files that already exist are KEPT; use --force to reseal both with a new token (renewal or leak).
# Needs: kubectl pointed at the cluster, kubeseal, and the sealed-secrets controller installed (as seal-secrets.sh).
# On the k3s VM kubeseal does not find /etc/rancher/k3s/k3s.yaml by itself, and only root can read it:
#   sudo KUBECONFIG=/etc/rancher/k3s/k3s.yaml infra/scripts/seal-claude-token.sh
set -euo pipefail
set +x   # never trace this script: a trace would print the token
FORCE=${1:-}
BASE="$(cd "$(dirname "$0")/.." && pwd)/k8s"
seal() { kubeseal --controller-name sealed-secrets --controller-namespace kube-system --format yaml; }

TOKEN=''
tmp=''
trap 'unset TOKEN; [ -n "$tmp" ] && rm -f "$tmp"' EXIT

envs=()
for env in dev qa; do
  path="$env/elegibilidade-worker/sealed-secret-claude.yaml"
  if [ -f "$BASE/$path" ] && [ "$FORCE" != "--force" ]; then echo "kept    $path"; else envs+=("$env"); fi
done
if [ "${#envs[@]}" -eq 0 ]; then echo "Nothing to seal. Use --force to reseal with a new token."; exit 0; fi

read -rs -p "Claude Code OAuth token for ${envs[*]} (input hidden): " TOKEN
echo
if [ -z "$TOKEN" ]; then echo "No token given; nothing sealed." >&2; exit 1; fi

for env in "${envs[@]}"; do
  path="$env/elegibilidade-worker/sealed-secret-claude.yaml"
  tmp="$BASE/$path.tmp"
  printf '%s' "$TOKEN" \
    | kubectl create secret generic claude-code-auth -n "escala-$env" --from-file=token=/dev/stdin \
        --dry-run=client -o yaml \
    | seal > "$tmp"
  mv "$tmp" "$BASE/$path"
  tmp=''
  echo "sealed  $path"
done

unset TOKEN
echo "Done. Commit the new sealed-secret-claude.yaml files."
