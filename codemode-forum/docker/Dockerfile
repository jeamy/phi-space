# Multi-stage Dockerfile for PHI-SPACES / CODEMODE FORUM (Next.js 16 + React 19 + phi-spaces), taken over from
# codemode-chat/docker/Dockerfile and cut down (plan: docs/gemeinsame-planung-plan-2026-11-22.en.md, phases 10 and 11);
# the sandbox and the pdf worker read PDFs (docs/forum-seite-plan-2026-11-26.en.md, phase 6).
# Build context: repository root.
# Targets:
#   - dev-test:   the test runner in Docker
#   - production-rust: the same with the Rust space server (rust/forum-space), which docker-compose.rust.yml runs
#   - python:     the Python worker alone (docs/forum-python-plan-2026-11-30.en.md, section 3.2), nothing else of the forum
#   - production: every role of the forum (space, sources, sandbox, pdf worker, checker, agents, model, web) from one image: by default all
#                 of them in one container (server/launch.ts); docker/docker-compose.yml runs one container per role

ARG NODE_IMAGE=node:22-trixie-slim
ARG RUST_IMAGE=rust:1.99-trixie

# ---- Stage 1: dependencies (phi-spaces in spaces/ + codemode-forum Next.js/React) ----
FROM ${NODE_IMAGE} AS deps
ENV NPM_CONFIG_UPDATE_NOTIFIER=false NPM_CONFIG_FUND=false NPM_CONFIG_AUDIT=false NEXT_TELEMETRY_DISABLED=1
WORKDIR /opt/phi-spaces
COPY spaces/package.json spaces/package-lock.json ./spaces/
RUN --mount=type=cache,target=/root/.npm npm --prefix spaces ci --no-audit --no-fund
COPY codemode-forum/package.json codemode-forum/package-lock.json ./codemode-forum/
RUN --mount=type=cache,target=/root/.npm npm --prefix codemode-forum ci --no-audit --no-fund \
    && rm -rf codemode-forum/node_modules/@napi-rs
# (pdfjs-dist names @napi-rs/canvas as optional, for rendering pages; the forum only reads text, so it is not shipped)
# spaces/agent/src/live-models.ts (model access of the model process) needs the agent package's pi-ai
COPY spaces/agent/package.json spaces/agent/package-lock.json ./spaces/agent/
RUN --mount=type=cache,target=/root/.npm npm --prefix spaces/agent ci --no-audit --no-fund

# ---- Stage 2: builder (typecheck + Next.js production build) ----
FROM deps AS builder
WORKDIR /opt/phi-spaces
COPY spaces/tsconfig.json spaces/tsconfig.build.json ./spaces/
COPY spaces/src ./spaces/src
COPY spaces/agent/src ./spaces/agent/src
COPY codemode-forum ./codemode-forum
RUN npm --prefix codemode-forum run typecheck && npm --prefix codemode-forum run build

# ---- Stage 3: tests (`dev-test`); the sources tests build git repositories of their own ----
FROM builder AS dev-test
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=test FORUM_LLM=0 PORT=4100 FORUM_BIND=0.0.0.0
RUN mkdir -p /data /opt/phi-spaces/codemode-forum/.local && chown -R node:node /data /opt/phi-spaces
USER node
WORKDIR /opt/phi-spaces
CMD ["npm", "--prefix", "codemode-forum", "test"]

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
# the sources process reads repositories with git (objects of a commit, never a working tree). The repositories are
# mounted read-only and belong to another user, which git refuses by default: they are declared safe here, where
# nothing is ever executed from them.
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/* \
    && git config --system --add safe.directory '*'
ENV NODE_ENV=production \
    NPM_CONFIG_UPDATE_NOTIFIER=false NPM_CONFIG_FUND=false NPM_CONFIG_AUDIT=false NEXT_TELEMETRY_DISABLED=1 \
    FORUM_BIND=0.0.0.0 \
    PORT=4100 \
    FORUM_SQLITE=/data/forum-space.sqlite
WORKDIR /opt/phi-spaces
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces/package.json /opt/phi-spaces/spaces/package-lock.json ./spaces/
COPY --from=spaces-prod-deps --chown=node:node /opt/phi-spaces/spaces/node_modules ./spaces/node_modules
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces/src ./spaces/src
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces/agent/package.json /opt/phi-spaces/spaces/agent/package-lock.json ./spaces/agent/
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces/agent/node_modules ./spaces/agent/node_modules
COPY --from=builder --chown=node:node /opt/phi-spaces/spaces/agent/src ./spaces/agent/src
COPY --from=builder --chown=node:node /opt/phi-spaces/codemode-forum/package.json /opt/phi-spaces/codemode-forum/package-lock.json ./codemode-forum/
COPY --from=builder --chown=node:node /opt/phi-spaces/codemode-forum/node_modules ./codemode-forum/node_modules
COPY --from=builder --chown=node:node /opt/phi-spaces/codemode-forum/next.config.mjs /opt/phi-spaces/codemode-forum/tsconfig.json ./codemode-forum/
COPY --from=builder --chown=node:node /opt/phi-spaces/codemode-forum/.next ./codemode-forum/.next
COPY --from=builder --chown=node:node /opt/phi-spaces/codemode-forum/app ./codemode-forum/app
COPY --from=builder --chown=node:node /opt/phi-spaces/codemode-forum/client ./codemode-forum/client
COPY --from=builder --chown=node:node /opt/phi-spaces/codemode-forum/server ./codemode-forum/server
COPY --from=builder --chown=node:node /opt/phi-spaces/codemode-forum/public ./codemode-forum/public
# /auth: the model process's credential file (FORUM_AUTH_FILE), a volume of its own; mode 700, the node user's alone
# /run/pdf: the pdf worker's socket, a volume the sandbox and the pdf container share (server/pdf-worker.ts)
# /run/python: the Python worker's socket, a volume the sandbox and the python container share (server/python-worker.ts)
# /keys: the sources process's host key for spaces-files over TLS and the certificate it trusts (server/files-net.ts)
# /github: the persons' GitHub tokens, the sources process's alone (server/github-host.ts)
# /blobs: the tasks' pictures (server/blobs.ts), web and model, a volume of their own; mode 700
RUN mkdir -p /data /repos /cache /auth /run/pdf /run/python /keys /github /blobs && chown -R node:node /data /cache /auth /run/pdf /run/python /keys /github /blobs && chmod 700 /auth /run/pdf /run/python /keys /github /blobs
USER node
EXPOSE 4100 4180
WORKDIR /opt/phi-spaces/codemode-forum
# all roles in this one container; a role container runs its own server/<role>-host.ts (health checks: per service in
# docker-compose.yml, since a role container has no web page)
CMD ["node", "--no-warnings", "--experimental-strip-types", "server/launch.ts"]

# ---- Stage 5: production-rust: the production image with the Rust space server (phase 11) ----
# docker-compose.rust.yml gives it to the space container; the other roles and every other command stay as they are.
# The builder is Debian trixie like the Node image, so the binary finds the same libc.
FROM ${RUST_IMAGE} AS rust-builder
# The application's own workspace (codemode-forum/rust) takes the core crates as path dependencies from spaces/rust:
# both are copied with the layout of the checkout (docs/umstellung-verzeichnisse.en.md, D1).
WORKDIR /opt/phi-spaces
COPY spaces/rust ./spaces/rust
COPY codemode-forum/rust ./codemode-forum/rust
WORKDIR /opt/phi-spaces/codemode-forum/rust
RUN cargo build --release --locked -p forum-space

FROM production AS production-rust
COPY --from=rust-builder /opt/phi-spaces/codemode-forum/rust/target/release/forum-space /usr/local/bin/forum-space

# ---- python: the Python worker (server/python-worker.ts), which runs programs in Pyodide ----
# From the bare Node image, not from a stage above: it holds Node, five files of Pyodide and the worker's own, and
# nothing else of the forum. Pyodide comes from a lock file of its own (codemode-forum/python) and is in no other image.
FROM ${NODE_IMAGE} AS python-deps
WORKDIR /opt/python
COPY codemode-forum/python/package.json codemode-forum/python/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund \
    && mkdir /pyodide && cd node_modules/pyodide \
    && cp pyodide.mjs pyodide.asm.mjs pyodide.asm.wasm python_stdlib.zip pyodide-lock.json /pyodide/ \
    && chmod -R a+rX,go-w /pyodide

FROM ${NODE_IMAGE} AS python
# OS updates; npm/corepack/yarn are not needed at runtime (every role starts with node), they only bring
# their own CVEs into the image (vuln-scan big 2026-12-10)
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/* \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx \
    /usr/local/bin/corepack /opt/yarn-* /usr/local/bin/yarn /usr/local/bin/yarnpkg /root/.npm
ENV NODE_ENV=production
WORKDIR /opt/forum-python
COPY --from=python-deps /pyodide ./pyodide
COPY codemode-forum/python/package.json codemode-forum/server/python-worker.ts codemode-forum/server/python-child.mjs codemode-forum/server/python-limits.ts codemode-forum/server/job-users.ts codemode-forum/server/lines.ts ./
# the worker's socket, a volume it shares with the sandbox process alone; the user node's, mode 700
RUN chmod -R a+rX,go-w /opt/forum-python && mkdir /run/python && chown node:node /run/python && chmod 700 /run/python
# (docker-compose.yml starts it as the container's root with three capabilities; started otherwise it refuses to run)
USER node
CMD ["node", "--no-warnings", "--experimental-strip-types", "python-worker.ts"]

# ---- link: the tunnel of the roles on big (docker-compose.big.yml, docker/link.sh) ----
# From the bare Node image (no Node is used): an SSH client and the script, nothing of the forum. It runs as the
# container's root, which under rootless Docker is the account Docker runs as; the key in /keys must be that account's.
FROM ${NODE_IMAGE} AS link
# OS updates; npm/corepack/yarn are not needed at runtime (every role starts with node), they only bring
# their own CVEs into the image (vuln-scan big 2026-12-10)
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/* \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx \
    /usr/local/bin/corepack /opt/yarn-* /usr/local/bin/yarn /usr/local/bin/yarnpkg /root/.npm
RUN apt-get update && apt-get install -y --no-install-recommends openssh-client && rm -rf /var/lib/apt/lists/*
COPY --chmod=755 codemode-forum/docker/link.sh /usr/local/bin/forum-link
ENTRYPOINT ["/usr/local/bin/forum-link"]
