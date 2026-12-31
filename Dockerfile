# syntax=docker/dockerfile:1.7

# Stage 1: Build PWA + Server natively on $BUILDPLATFORM (never under QEMU for arm64)
FROM --platform=$BUILDPLATFORM node:22-slim AS builder

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

RUN corepack enable && corepack prepare pnpm@12.30.1 --activate

WORKDIR /app

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/game-sdk/package.json ./packages/game-sdk/
COPY packages/games/trivia/package.json ./packages/games/trivia/
COPY packages/games/charades/package.json ./packages/games/charades/
COPY packages/games/imposter/package.json ./packages/games/imposter/
COPY packages/games/debate/package.json ./packages/games/debate/
COPY packages/games/npat/package.json ./packages/games/npat/
COPY packages/games/taboo/package.json ./packages/games/taboo/
COPY packages/games/nawho/package.json ./packages/games/nawho/
COPY packages/games/banter/package.json ./packages/games/banter/
COPY packages/games/doordrink/package.json ./packages/games/doordrink/
COPY packages/games/wavelength/package.json ./packages/games/wavelength/
COPY packages/games/wordshake/package.json ./packages/games/wordshake/
COPY packages/games/riddles/package.json ./packages/games/riddles/
COPY packages/games/lastpeek/package.json ./packages/games/lastpeek/
COPY packages/games/doodledrift/package.json ./packages/games/doodledrift/
COPY apps/server/package.json ./apps/server/
COPY apps/web/package.json ./apps/web/
COPY apps/cloudflare/package.json ./apps/cloudflare/

RUN --mount=type=cache,id=pnpm-builder,target=/pnpm/store \
  pnpm config set store-dir /pnpm/store \
  && (pnpm install --frozen-lockfile || ( \
    apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/* \
    && pnpm install --frozen-lockfile \
  ))

COPY packages ./packages
COPY apps ./apps

RUN pnpm build

# Stage 2: Target-arch production node_modules (prebuilt better-sqlite3 with source fallback)
FROM node:22-slim AS prod-deps

ARG TARGETARCH
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

RUN corepack enable && corepack prepare pnpm@12.30.1 --activate

WORKDIR /app

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/game-sdk/package.json ./packages/game-sdk/
COPY packages/games/trivia/package.json ./packages/games/trivia/
COPY packages/games/charades/package.json ./packages/games/charades/
COPY packages/games/imposter/package.json ./packages/games/imposter/
COPY packages/games/debate/package.json ./packages/games/debate/
COPY packages/games/npat/package.json ./packages/games/npat/
COPY packages/games/taboo/package.json ./packages/games/taboo/
COPY packages/games/nawho/package.json ./packages/games/nawho/
COPY packages/games/banter/package.json ./packages/games/banter/
COPY packages/games/doordrink/package.json ./packages/games/doordrink/
COPY packages/games/wavelength/package.json ./packages/games/wavelength/
COPY packages/games/wordshake/package.json ./packages/games/wordshake/
COPY packages/games/riddles/package.json ./packages/games/riddles/
COPY packages/games/lastpeek/package.json ./packages/games/lastpeek/
COPY packages/games/doodledrift/package.json ./packages/games/doodledrift/
COPY apps/server/package.json ./apps/server/
COPY apps/web/package.json ./apps/web/
COPY apps/cloudflare/package.json ./apps/cloudflare/

RUN --mount=type=cache,id=pnpm-runner-${TARGETARCH},target=/pnpm/store \
  pnpm config set store-dir /pnpm/store \
  && (pnpm --filter @raucous/server... install --prod --frozen-lockfile || ( \
    apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/* \
    && pnpm --filter @raucous/server... install --prod --frozen-lockfile \
  ))

# Stage 3: Minimal production runtime (no build tools, no corepack, no pnpm, instant permissions)
FROM node:22-slim AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001
ENV HOST=0.0.0.0
ENV DB_PATH=/data/raucous.db
ENV STATIC_DIR=/app/apps/web/dist

COPY --from=prod-deps /app/package.json ./package.json
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=prod-deps /app/apps/server/package.json ./apps/server/package.json
COPY --from=prod-deps /app/apps/server/node_modules ./apps/server/node_modules
COPY --from=builder /app/apps/server/dist ./apps/server/dist
COPY --from=builder /app/apps/web/dist ./apps/web/dist

RUN mkdir -p /data && chown node:node /data
VOLUME ["/data"]

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3001) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

USER node

CMD ["node", "apps/server/dist/index.js"]
