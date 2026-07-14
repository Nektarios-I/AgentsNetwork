# Milestone A10 Planning: Container Images & Helm

**Date:** 2026-07-14  
**Status:** COMPLETE  
**Prerequisite:** [PROJECT_STATE_A9_COMPLETE.md](PROJECT_STATE_A9_COMPLETE.md)

---

## Mission

Make A9 Kubernetes manifests deployable by shipping container images, a compose-based full stack, and a Helm chart.

---

## Delivered

### A10.1 — Multi-target Dockerfile
- Root `Dockerfile` with `control-plane` and `worker` targets
- Node 22 + pnpm workspace install, runtime via `--experimental-strip-types`
- Built-in container healthchecks

### A10.2 — Image build + compose full profile
- `node scripts/build-images.mjs` builds `acp/control-plane:latest` and `acp/worker:latest`
- `docker compose --profile full up` runs Redis + both apps

### A10.3 — Helm chart
- `deploy/helm/acp/` — namespace, configmap, optional secret, redis, apps, ingress
- `serviceMonitor.enabled` for Prometheus Operator

### A10.4 — Kustomize + ServiceMonitor
- `deploy/kubernetes/kustomization.yaml` one-command apply
- `deploy/kubernetes/servicemonitor.yaml` for Prometheus scraping

### A10.5 — CI docker build validation
- `docker-build` job in `.github/workflows/ci.yml` (Ubuntu)

---

## Usage

```bash
# Build images
node scripts/build-images.mjs

# Local container stack
docker compose --profile full up --build

# Helm (after images are pushed to your registry)
helm upgrade --install acp deploy/helm/acp \
  --set images.controlPlane=your-registry/acp-control-plane:tag \
  --set images.worker=your-registry/acp-worker:tag \
  --set serviceMonitor.enabled=true

# Raw kustomize
kubectl apply -k deploy/kubernetes/
```

---

## Human-only

- Push images to your container registry
- Set live secrets via `kubectl` or `helm --set secrets.*`
- Install Prometheus Operator CRDs before enabling ServiceMonitor

---

## Next (A11+)

- Full OpenTelemetry SDK instrumentation in apps
- Helm values for external Redis / managed secrets
- Image signing and release automation
