#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
NAMESPACE="scamradar"
SECRET_DIR="${SECRET_DIR:-$HOME/.config/scamradar}"

command -v kubectl >/dev/null || { echo "kubectl is required" >&2; exit 1; }
for service in analysis reports tracking; do
  file="$SECRET_DIR/$service.secret.env"
  [[ -r "$file" ]] || { echo "Missing readable secret file: $file" >&2; exit 1; }
done

kubectl create namespace "$NAMESPACE" --dry-run=client -o yaml | kubectl apply -f -
for service in analysis reports tracking; do
  kubectl -n "$NAMESPACE" create secret generic "scamradar-$service-secrets" \
    --from-env-file="$SECRET_DIR/$service.secret.env" --dry-run=client -o yaml | kubectl apply -f -
done
kubectl apply -f "$ROOT_DIR/deploy/analysis/configmap.example.yaml"
kubectl apply -f "$ROOT_DIR/deploy/reports/configmap.example.yaml"

for service in analysis reports tracking; do
  kubectl apply -f "$ROOT_DIR/deploy/postgres/postgres-$service.yaml"
done
for service in analysis reports tracking; do
  kubectl -n "$NAMESPACE" rollout status "statefulset/postgres-$service" --timeout=180s
done

for job in analysis-migrate reports-migrate tracking-migrate; do
  kubectl delete job -n "$NAMESPACE" "$job" --ignore-not-found
  kubectl apply -f "$ROOT_DIR/deploy/migrations/$job.yaml"
  kubectl -n "$NAMESPACE" wait --for=condition=complete "job/$job" --timeout=300s
done

for service in analysis reports tracking; do
  pod="postgres-$service-0"
  table="${service}_persistence_probe"
  kubectl -n "$NAMESPACE" exec "$pod" -- sh -ec \
    "psql -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -v ON_ERROR_STOP=1 -c \"CREATE TABLE IF NOT EXISTS $table (value text PRIMARY KEY); INSERT INTO $table VALUES ('persist-$service') ON CONFLICT DO NOTHING\""
  for other in analysis reports tracking; do
    if [[ "$other" != "$service" ]]; then
      result="$(kubectl -n "$NAMESPACE" exec "postgres-$other-0" -- sh -ec \
        "psql -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -Atqc \"SELECT to_regclass('public.${table}') IS NOT NULL\"")"
      [[ "$result" == "f" ]] || { echo "$service data leaked into $other" >&2; exit 1; }
    fi
  done
done

for service in analysis reports tracking; do
  kubectl -n "$NAMESPACE" rollout restart "statefulset/postgres-$service"
  kubectl -n "$NAMESPACE" rollout status "statefulset/postgres-$service" --timeout=180s
  result="$(kubectl -n "$NAMESPACE" exec "postgres-$service-0" -- sh -ec \
    "psql -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -Atqc \"SELECT value FROM ${service}_persistence_probe\"")"
  [[ "$result" == "persist-$service" ]] || { echo "Persistence check failed: $service" >&2; exit 1; }
done
echo "Persistence and database isolation checks passed."
