# Project State: Milestone A10 Complete

**Date:** 2026-07-14  
**Status:** COMPLETE

---

## Summary

ACP now ships **production container images**, a **Docker Compose full stack**, and a **Helm chart** so the A9 Kubernetes manifests are deployable end-to-end.

---

## Key deliverables

| Area | Detail |
|------|--------|
| Images | Multi-target `Dockerfile` → `acp/control-plane`, `acp/worker` |
| Build | `node scripts/build-images.mjs` |
| Compose | `docker compose --profile full up` |
| Helm | `deploy/helm/acp/` with optional ServiceMonitor |
| K8s | `kubectl apply -k deploy/kubernetes/` |

---

## Validation

```powershell
node scripts/resolve-pnpm.mjs test
# CI also builds both images on Ubuntu runners
```

---

## Human-only

Push images to your registry and set secrets before live deploy — see [A10_PLANNING.md](A10_PLANNING.md) and [DEPLOYMENT.md](../../DEPLOYMENT.md).
