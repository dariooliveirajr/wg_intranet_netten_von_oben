#!/usr/bin/env bash
# Rendert deploy/k8s per Kustomize und prüft das Ergebnis mit kubeconform.
# Braucht kubectl (oder kustomize) und docker. Aufruf aus dem Repo-Wurzelverzeichnis.
set -euo pipefail
cd "$(dirname "$0")/.."

if command -v kubectl >/dev/null; then
  kubectl kustomize deploy/k8s > /tmp/wg-rendered.yaml
else
  kustomize build deploy/k8s > /tmp/wg-rendered.yaml
fi
# Ingress ist in der Kustomization optional, trotzdem mitprüfen:
{ cat /tmp/wg-rendered.yaml; echo '---'; cat deploy/k8s/ingress.yaml; } > /tmp/wg-all.yaml

docker run --rm -v /tmp/wg-all.yaml:/m.yaml:ro ghcr.io/yannh/kubeconform:v0.6.7 \
  -strict -summary -kubernetes-version 1.31.0 /m.yaml
