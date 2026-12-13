# Multi-Stage Dockerfile for PHI-SPACES / HELP (Next.js 16.4 + React 19.3 + phi-spaces)
# Build context: repository root (/media/data/programming/phi-spaces)
# Targets:
#   - dev-test:   Local development & automated test runner in Docker
#   - production: Hardened production server for https://spaces.eibrain.org
#   - nano:       the shard engine and the swarm Space process of nano
#   - production-rust: production with the Rust help-space (the swarm Space containers, docker-compose.rust.yml)

ARG NODE_IMAGE=node:22-trixie-slim
ARG RUST_IMAGE=rust:1.99-trixie

# ---- Stage 1: Base dependencies (phi-spaces in spaces/ + help-site Next.js/React) ----
FROM ${NODE_IMAGE} AS deps
# nanoi is IPv6-only: never prefer IPv4 for DNS/npm (causes "Exit handler never called!")
ENV NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_AUDIT=false \
    NODE_OPTIONS=--dns-result-order=ipv6first \
    NPM_CONFIG_FETCH_RETRIES=5 \
    NPM_CONFIG_FETCH_RETRY_MINTIMEOUT=20000 \
    NPM_CONFIG_FETCH_RETRY_MAXTIMEOUT=120000 \
    NPM_CONFIG_MAXSOCKETS=3 \
    npm_config_fetch_retries=5 \
    npm_config_fetch_retry_mintimeout=20000 \
    npm_config_fetch_retry_maxtimeout=120000 \
    npm_config_maxsockets=3
WORKDIR /opt/phi-spaces

# Prefer IPv6 globally inside the build container
RUN set -eux; \
    printf '\nlabel ::/0          1\nprecedence ::/0   100\nprecedence ::ffff:0:0/96  10\n' >> /etc/gai.conf; \
    node -e "const dns=require('dns'); dns.setDefaultResultOrder('ipv6first'); console.log('dns', dns.getDefaultResultOrder())"

COPY spaces/package.json spaces/package-lock.json ./spaces/
RUN --mount=type=cache,target=/root/.npm \
    set -eux; \
    for i in 1 2 3 4 5; do \
      echo "npm ci attempt $i"; \
      npm --prefix spaces ci --no-audit --no-fund && exit 0; \
      echo "npm ci failed on attempt $i"; \
      rm -rf spaces/node_modules; \
      sleep $((i * 3)); \
    done; \
    echo "npm ci failed after retries"; exit 1

# the agent package's dependencies: live-models.ts (model access) and the documentation snippet check use them
COPY spaces/agent/package.json spaces/agent/package-lock.json ./spaces/agent/
RUN --mount=type=cache,target=/root/.npm npm --prefix spaces/agent ci --no-audit --no-fund

COPY help-site/package.json help-site/package-lock.json ./help-site/
RUN --mount=type=cache,target=/root/.npm \
    set -eux; \
    for i in 1 2 3 4 5; do \
      echo "help-site npm ci attempt $i"; \
      npm --prefix help-site ci --no-audit --no-fund && exit 0; \
      echo "help-site npm ci failed on attempt $i"; \
      rm -rf help-site/node_modules; \
      sleep $((i * 3)); \
    done; \
    echo "help-site npm ci failed after retries"; exit 1

# ---- Stage 2: Builder (Corpus generation + Next.js 16 Production Build + esbuild bundle) ----
FROM deps AS builder
WORKDIR /opt/phi-spaces

COPY spaces/tsconfig.json spaces/tsconfig.build.json ./spaces/
COPY spaces/src ./spaces/src
COPY spaces/examples ./spaces/examples
# live-models.ts (the help server's model access) lives in the agent package
COPY spaces/agent/src ./spaces/agent/src
COPY help-site ./help-site

# Generate bilingual Help corpus (DE/EN), standalone React bundle, and Next.js 16 production build
RUN npm --prefix help-site run build

# ---- Stage 3: Local Dev & Test Docker Environment (`dev-test`) ----
FROM builder AS dev-test
ENV NODE_ENV=test \
    PHI_SPACES_LLM=0 \
    PHI_SPACES_TEST_NEXT=1 \
    HELP_BIND=0.0.0.0 \
    PORT=3500 \
    HELP_PORT=3500
RUN mkdir -p /data /opt/phi-spaces/help-site/.local && \
    chown -R node:node /data /opt/phi-spaces
USER node
WORKDIR /opt/phi-spaces
CMD ["npm", "--prefix", "help-site", "test"]

# ---- the core package's node_modules for production: phi-spaces has only devDependencies (esbuild,
# typescript, pi-codemode, @types/node: build and tests); none is loaded at runtime, and esbuild/tsc are Go
# binaries with their own CVEs (vuln-scan big 2026-12-10). dev-test keeps the full builder. ----
FROM builder AS spaces-prod-deps
RUN npm --prefix spaces prune --omit=dev --no-audit --no-fund && mkdir -p spaces/node_modules

# ---- Stage 4: Hardened Production Image (`production`) for https://spaces.eibrain.org ----
FROM ${NODE_IMAGE} AS production
# OS updates; npm/corepack/yarn are not needed at runtime (every role starts with node), they only bring
# their own CVEs into the image (vuln-scan big 2026-12-10)
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/* \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx \
    /usr/local/bin/corepack /opt/yarn-* /usr/local/bin/yarn /usr/local/bin/yarnpkg /root/.npm
ENV NODE_ENV=production \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_AUDIT=false \
    HELP_BIND=0.0.0.0 \
    PORT=3500 \
    HELP_PORT=3500 \
    HELP_SQLITE=/data/spaces-eibrain.sqlite

WORKDIR /opt/phi-spaces

# Copy production runtime dependencies and built artifacts
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces/package.json /opt/phi-spaces/spaces/package-lock.json ./spaces/
COPY --from=spaces-prod-deps --chown=node:node /opt/phi-spaces/spaces/node_modules ./spaces/node_modules
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces/src ./spaces/src
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces/examples ./spaces/examples
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces/agent/package.json /opt/phi-spaces/spaces/agent/package-lock.json ./spaces/agent/
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces/agent/node_modules ./spaces/agent/node_modules
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces/agent/src ./spaces/agent/src
COPY --from=builder --chown=node:node /opt/phi-spaces/help-site/package.json /opt/phi-spaces/help-site/package-lock.json ./help-site/
COPY --from=builder --chown=node:node /opt/phi-spaces/help-site/node_modules ./help-site/node_modules
COPY --from=builder --chown=node:node /opt/phi-spaces/help-site/next.config.mjs /opt/phi-spaces/help-site/tsconfig.json ./help-site/
COPY --from=builder --chown=node:node /opt/phi-spaces/help-site/.next ./help-site/.next
COPY --from=builder --chown=node:node /opt/phi-spaces/help-site/public ./help-site/public
COPY --from=builder --chown=node:node /opt/phi-spaces/help-site/dist ./help-site/dist
COPY --from=builder --chown=node:node /opt/phi-spaces/help-site/corpus ./help-site/corpus
COPY --from=builder --chown=node:node /opt/phi-spaces/help-site/app ./help-site/app
COPY --from=builder --chown=node:node /opt/phi-spaces/help-site/client ./help-site/client
COPY --from=builder --chown=node:node /opt/phi-spaces/help-site/examples ./help-site/examples
COPY --from=builder --chown=node:node /opt/phi-spaces/help-site/server ./help-site/server
# the one-time move of the swarm Space into a store of its own, and the removal of the old copy (run with the hub stopped)
COPY --from=builder --chown=node:node /opt/phi-spaces/help-site/scripts/split-swarm.ts ./help-site/scripts/split-swarm.ts
COPY --from=builder --chown=node:node /opt/phi-spaces/help-site/scripts/drop-moved-swarm.ts ./help-site/scripts/drop-moved-swarm.ts

RUN mkdir -p /data && chown -R node:node /data
USER node
EXPOSE 3500

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3500) + '/help/index.json').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "--no-warnings", "--experimental-strip-types", "help-site/server/index.ts"]

# ---- Stage 5: Headless Swarm Shard (`nano`) for the big/nano two-host setup ----
# Same sources + node_modules as production, but runs only the shard engine (its workers over the
# phi-spaces socket) or the shard's Space process (docker-compose.yml) — no Next.js, no HTTP layer.
FROM production AS nano
ENV SWARM_LISTEN=tcp:0.0.0.0:3600 \
    SWARM_DB=/data/swarm-b.sqlite \
    SWARM_TAG=b-
EXPOSE 3600

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "const s=require('net').connect(3600,'127.0.0.1');s.once('connect',()=>{s.end();process.exit(0)});s.once('error',()=>process.exit(1));setTimeout(()=>process.exit(1),4000)"]

CMD ["node", "--no-warnings", "--experimental-strip-types", "help-site/server/nano-host.ts"]

# ---- Stage 6: production-rust: the production image with the Rust space server (docs/rust-portierung.en.md) ----
# docker-compose.rust.yml gives it to the swarm Space containers; the hub and the shard engine stay as they are.
# The builder is Debian trixie like the Node image, so the binary finds the same libc.
FROM ${RUST_IMAGE} AS rust-builder
# The application's own workspace (help-site/rust) takes the core crates as path dependencies from spaces/rust: both are
# copied with the layout of the checkout (docs/umstellung-verzeichnisse.en.md, D1).
WORKDIR /opt/phi-spaces
COPY spaces/rust ./spaces/rust
COPY help-site/rust ./help-site/rust
WORKDIR /opt/phi-spaces/help-site/rust
RUN cargo build --release --locked -p help-space

FROM production AS production-rust
COPY --from=rust-builder /opt/phi-spaces/help-site/rust/target/release/help-space /usr/local/bin/help-space
