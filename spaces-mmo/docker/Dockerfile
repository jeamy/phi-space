# Multi-stage Dockerfile for spaces-mmo (Next.js 16 + React 19 + PixiJS + phi-spaces), like codemode-chat/docker/Dockerfile.
# Build context: repository root.
# Targets:
#   - dev-test:   the test suite in Docker
#   - production: every role (space, world, npc, web) from one image: by default all of them in one container
#                 (server/launch.ts); docker/docker-compose.yml runs one container per role instead
# server/llm.ts (model NPCs, off unless SPACES_MMO_LLM is on) loads agent/src/live-models.ts, which needs the agent
# package's pi-ai: the image carries both, as the codemode-chat image does.

ARG NODE_IMAGE=node:22-trixie-slim
ARG RUST_IMAGE=rust:1.99-trixie

# ---- Stage 1: dependencies (phi-spaces in spaces/ + spaces-mmo Next.js/React/PixiJS) ----
FROM ${NODE_IMAGE} AS deps
ENV NPM_CONFIG_UPDATE_NOTIFIER=false NPM_CONFIG_FUND=false NPM_CONFIG_AUDIT=false NEXT_TELEMETRY_DISABLED=1
WORKDIR /opt/phi-spaces
COPY spaces/package.json spaces/package-lock.json ./spaces/
RUN --mount=type=cache,target=/root/.npm npm --prefix spaces ci --no-audit --no-fund
COPY spaces-mmo/package.json spaces-mmo/package-lock.json ./spaces-mmo/
RUN --mount=type=cache,target=/root/.npm npm --prefix spaces-mmo ci --no-audit --no-fund
COPY spaces/agent/package.json spaces/agent/package-lock.json ./spaces/agent/
RUN --mount=type=cache,target=/root/.npm npm --prefix spaces/agent ci --no-audit --no-fund

# ---- Stage 2: builder (typecheck + Next.js production build) ----
FROM deps AS builder
WORKDIR /opt/phi-spaces
COPY spaces/tsconfig.json spaces/tsconfig.build.json ./spaces/
COPY spaces/src ./spaces/src
COPY spaces/agent/src ./spaces/agent/src
COPY spaces/agent/test/durable-npc-models.ts ./spaces/agent/test/
COPY spaces-mmo ./spaces-mmo
RUN npm --prefix spaces-mmo run typecheck && npm --prefix spaces-mmo run build

# ---- Stage 3: tests (`dev-test`) ----
FROM builder AS dev-test
ENV NODE_ENV=test PORT=3900 SPACES_MMO_BIND=0.0.0.0
RUN mkdir -p /data /opt/phi-spaces/spaces-mmo/.local && chown -R node:node /data /opt/phi-spaces
USER node
WORKDIR /opt/phi-spaces
CMD ["npm", "--prefix", "spaces-mmo", "test"]

# ---- the core package's node_modules for production: phi-spaces has only devDependencies (esbuild,
# typescript, pi-codemode, @types/node: build and tests); none is loaded at runtime, and esbuild/tsc are Go
# binaries with their own CVEs (vuln-scan big 2026-12-10). dev-test keeps the full builder. ----
FROM builder AS spaces-prod-deps
RUN npm --prefix spaces prune --omit=dev --no-audit --no-fund && mkdir -p spaces/node_modules

# ---- Stage 4: production (`production`): every role; the command picks one ----
FROM ${NODE_IMAGE} AS production
# OS updates; npm/corepack/yarn are not needed at runtime (every role starts with node), they only bring
# their own CVEs into the image (vuln-scan big 2026-12-10)
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/* \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx \
    /usr/local/bin/corepack /opt/yarn-* /usr/local/bin/yarn /usr/local/bin/yarnpkg /root/.npm
ENV NODE_ENV=production \
    NPM_CONFIG_UPDATE_NOTIFIER=false NPM_CONFIG_FUND=false NPM_CONFIG_AUDIT=false NEXT_TELEMETRY_DISABLED=1 \
    SPACES_MMO_BIND=0.0.0.0 \
    PORT=3900 \
    SPACES_MMO_DATA=/data
WORKDIR /opt/phi-spaces
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces/package.json /opt/phi-spaces/spaces/package-lock.json ./spaces/
COPY --from=spaces-prod-deps --chown=node:node /opt/phi-spaces/spaces/node_modules ./spaces/node_modules
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces/src ./spaces/src
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces/agent/package.json /opt/phi-spaces/spaces/agent/package-lock.json ./spaces/agent/
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces/agent/node_modules ./spaces/agent/node_modules
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces/agent/src ./spaces/agent/src
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces-mmo/package.json /opt/phi-spaces/spaces-mmo/package-lock.json ./spaces-mmo/
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces-mmo/node_modules ./spaces-mmo/node_modules
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces-mmo/tsconfig.json ./spaces-mmo/
# the page as static files with its BUILD_ID (server/pages.ts; no Next server runs in production)
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces-mmo/out ./spaces-mmo/out
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces-mmo/public ./spaces-mmo/public
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces-mmo/client ./spaces-mmo/client
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces-mmo/server ./spaces-mmo/server
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces-mmo/shared ./spaces-mmo/shared
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces-mmo/worlds ./spaces-mmo/worlds
RUN mkdir -p /data && chown -R node:node /data
USER node
EXPOSE 3900 3950 3951
WORKDIR /opt/phi-spaces/spaces-mmo
# all roles in this one container; a role container runs its own server/<role>-host.ts (health checks: per service in
# docker-compose.yml)
CMD ["node", "--no-warnings", "--experimental-strip-types", "server/launch.ts"]

# ---- Stage 5: production-rust: the production image with the Rust space server (docs/rust-portierung.en.md, R4) and the
# Rust game processes (R8.6) ----
# docker-compose.rust.yml gives it to the space containers; the other roles and every other command stay as they are.
# The builder is Debian trixie like the Node image, so the binary finds the same libc.
FROM ${RUST_IMAGE} AS rust-builder
# The application's own workspace (spaces-mmo/rust) takes the core crates as path dependencies from spaces/rust: both are
# copied with the layout of the checkout (docs/umstellung-verzeichnisse.en.md, D1).
WORKDIR /opt/phi-spaces
COPY spaces/rust ./spaces/rust
COPY spaces-mmo/rust ./spaces-mmo/rust
WORKDIR /opt/phi-spaces/spaces-mmo/rust
RUN cargo build --release --locked -p mmo-space -p mmo-engine -p mmo-web --bins

FROM production AS production-rust
COPY --from=rust-builder /opt/phi-spaces/spaces-mmo/rust/target/release/mmo-space /usr/local/bin/mmo-space
# the game processes in Rust (R8.3-R8.5; docker-compose.rust-game.yml gives them to the world, npc and web containers):
# they run from spaces-mmo/ like the TypeScript ones (worlds/, out/), the model process stays Node
COPY --from=rust-builder /opt/phi-spaces/spaces-mmo/rust/target/release/mmo-world /opt/phi-spaces/spaces-mmo/rust/target/release/mmo-npc /opt/phi-spaces/spaces-mmo/rust/target/release/mmo-web /opt/phi-spaces/spaces-mmo/rust/target/release/mmo-stacks /usr/local/bin/
