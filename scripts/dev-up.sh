#!/usr/bin/env bash
set -euo pipefail

pnpm install
docker-compose up -d redis
pnpm -w run typecheck
