# syntax=docker/dockerfile:1

# Keep the Node major in step with .node-version and pnpm with package.json.
FROM node:25-alpine AS base
RUN npm install --global pnpm@10.12.4
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY packages ./packages
COPY apps ./apps
COPY config ./config
RUN pnpm install --frozen-lockfile

FROM deps AS control-plane
ENV NODE_ENV=production \
    ACP_HTTP_HOST=0.0.0.0 \
    ACP_HTTP_PORT=3000 \
    ACP_CONFIG_PATH=/app/config/app.config.yaml
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--experimental-strip-types", "apps/control-plane/src/main.ts"]

FROM deps AS worker
ENV NODE_ENV=production \
    ACP_CONFIG_PATH=/app/config/app.config.yaml \
    ACP_METRICS_PORT=9100 \
    ACP_METRICS_HOST=0.0.0.0
EXPOSE 9100
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:9100/metrics').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--experimental-strip-types", "apps/worker/src/main.ts"]
