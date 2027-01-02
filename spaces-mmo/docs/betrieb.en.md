# Operation with Docker

Built like `codemode-chat/docker/` (see `codemode-chat/docs/codemode-space-architektur.en.md`): one image, one container per
role, all talk only via the Space and TCP. Files: `spaces-mmo/docker/Dockerfile`, `docker-compose.yml`,
`docker-compose.hostnet.yml`; the scripts are in `spaces-mmo/package.json` (`docker:*`).

## Profiles

| Profile | Containers | Where |
| --- | --- | --- |
| `nano` | `space`: the accounts Space (credentials, web sessions) as SQLite in the volume `mmo-space-data` | nano |
| `big` | the world in its four regions ([Regionen](#regions)): per region `space-<region>`, `world-<region>` (executes the commands), `npc-<region>`, `model-<region>` (translates free sentences into commands); plus `web` | big |
| `dev` | `mmo-dev` (all roles in one container, sources mounted) | local |
| `test` | `mmo-test` (the test suite) | anywhere |
| nano + big | both on one machine | local test setup |

Until 2026-10-28 the world ran as one Space (profiles `nano` with `world-nano`, `big` with `world-big`, `npc`, `model`,
plus `single`, `regions` and `accounts` as scripts); these containers no longer exist. `docker:nano:up` and
`docker:big:up` remove left-over containers of the old split (`--remove-orphans`).

**Model access:** Like codemode-chat and the help system, `model` reads the login of the pi CLI of the host (since 2026-11-08 only `model`: the npc process asks it, and the NPC dialogues' agent store `mmo-agent-data` moved to the model containers with it):
`${PI_AUTH_DIR:-$HOME/.pi/agent}` is mounted read-only to `/home/node/.pi/agent` (alternatively API keys such as
`ANTHROPIC_API_KEY` in `.env`). Model calls cost tokens and run only with `SPACES_MMO_LLM=1` in `.env`; without it the
model NPCs stay with their scripts and free sentences with the free rules. The message `[llm] no models` means: neither
key nor pi login in the container.

On big, Docker runs rootless: there the mounted `~/.pi/agent` belongs to root in the container, and the user `node`
cannot read `auth.json` (likewise `[llm] no models`). Like codemode-chat and the help system, spaces-mmo uses a copy there
that the container user `node` owns (on the host uid 100999), and sets `PI_AUTH_DIR=/home/mux/.pi/agent-node` in
`spaces-mmo/.env`. The copy is made (and again after a new pi login) with

```sh
mkdir -p -m 755 ~/.pi/agent-node && cp ~/.pi/agent/auth.json ~/.pi/agent-node/
docker run --rm -v ~/.pi/agent-node:/d node:22-trixie-slim sh -c 'chown 1000:1000 /d/auth.json && chmod 400 /d/auth.json'
```

Afterwards `npm --prefix spaces-mmo run docker:big:rust:up`; `docker exec phi-spaces-mmo-npc-west-1 cat /home/node/.pi/agent/auth.json
>/dev/null` checks whether `node` can read the file.

## Ports

| Port | Service | Published on |
| --- | --- | --- |
| 3900 | web (browser, WebSocket, `/healthz`) | `HOST_BIND` (default 127.0.0.1), the reverse proxy in front |
| 3950, 3952, 3953, 3954 | the Spaces of the regions West, Nord, Ost, Süd | 127.0.0.1 |
| 3951 | accounts store (credentials, sessions) | `SPACES_MMO_SPACE_BIND` (default 127.0.0.1) |

The Space ports have **no TLS** and treat every connection as a process of the game; the accounts store holds the
credentials. They never belong on a public interface, only on the internal address (LAN/NetBird) or on the loopback
address behind an SSH tunnel. Codemode-chat uses 3700/3800, the help system 3500/3600.

## Testing locally (both roles on this machine)

```
npm --prefix spaces-mmo run docker:local:up     # startet den Konten-Space, die vier Regionen und web (Image vorher: docker:image)
npm --prefix spaces-mmo run docker:local:logs
npm --prefix spaces-mmo run docker:local:down
```

The game is then reachable at <http://127.0.0.1:3910> (web 3910, regions 3960/3962/3963/3964, accounts 3961, so that a
running development instance on 3900 does not interfere; web reaches the Spaces in the Docker network). `NANO_CPUS`
(default 2) limits nano like the smaller machine. The tests in Docker: `npm --prefix spaces-mmo run docker:test`.

The same with the Rust Space server (`mmo-space`, `rust/mmo-space`) in the Space containers, as a project of its own
with volumes of its own (`docker/docker-compose.rust.yml`, [rust-portierung.md](../../docs/rust-portierung.en.md)):
`npm --prefix spaces-mmo run docker:image:rust`, then `docker:rust:up|down|logs`.

The game processes in Rust as well (R8.6: `mmo-world`, `mmo-npc` and `mmo-web` of the same image in the world, npc
and web containers, `docker/docker-compose.rust-game.yml`; the model process stays Node): `docker:rust:up` lays that file
over its project too, and `docker:local:rust:up|down|logs` runs the local test bed (project `phi-spaces-mmo-local`, the
volumes and ports of `docker:local:up`) that way; `docker:local:up` brings TypeScript back on the same files. On big
`docker:big:rust:up` reads it too (since 2026-11-11): world, npc and web there are the Rust processes, the model process
stays Node; nano runs only the accounts space.

On the machines the same file swaps the Space containers of the running project for the Rust server, on the same
volumes and ports: `docker:nano:rust:up|down|logs` on nano, `docker:big:rust:up|down|logs` on big (with the host network
override). `up` builds both images on the machine (the Rust server is compiled there, as `docker build --network host`)
and recreates what changed; on big world, NPCs and web are the Rust processes too (above), the models stay Node. Every web build gets a new Next build id, so `up` also restarts world, NPCs, models and web; to swap only the Space containers, start them by name with the same files (`docker compose … -f docker/docker-compose.rust.yml --profile big up -d --no-build --no-deps space-west space-nord space-ost space-sued`). There is no way back to the
TypeScript server on the machines since 2026-11-12 (R-D12); locally `docker:local:up` still runs TypeScript on its own files.

## Development (recompiles on every change)

```
npm --prefix spaces-mmo run docker:dev:up       # baut das Dev-Image, startet einen Container mit allen Rollen
npm --prefix spaces-mmo run docker:dev:logs
npm --prefix spaces-mmo run docker:dev:down
```

One container (`mmo-dev`), the sources of the working directory are mounted (`app/`, `client/`, `server/`, `worlds/` and
`src/` of the phi-spaces core). The page is reachable at <http://127.0.0.1:3920> (`SPACES_MMO_DEV_PORT`; 3900 and the 3910
of the local test setup stay free). `app/` and `client/` are recompiled by Next.js in dev mode (Fast Refresh, the page
reloads by itself), and every server process (space, world, npc, web) restarts as soon as `server/`, `worlds/` or the core
changes. The store lies in the volume `mmo-dev-data` and is kept across restarts; `docker volume rm
phi-spaces-mmo_mmo-dev-data` resets the world.

Model calls (model NPCs, translating sentences into commands) cost tokens and are off in the dev container unless it is
started with `SPACES_MMO_LLM=1` (`SPACES_MMO_LLM=1 npm --prefix spaces-mmo run docker:dev:up`, or in the `.env`). The
credentials come from the pi CLI login of the machine (`~/.pi/agent`, mounted read-only; `PI_AUTH_DIR=` switches that
off). The newest available model whose ID contains `SPACES_MMO_LLM_MODEL` is chosen (default `haiku`); the limits are in
`.env.example`.

## Production: nano and big

One machine runs exactly one profile. On both: `git pull --ff-only`, then the script of the machine. Each script has a
variant with the Rust Space server, `docker:nano:rust:up|down|logs` and `docker:big:rust:up|down|logs` (same project,
same volumes, only the Space containers change; see [Testing locally](#testing-locally-both-roles-on-this-machine) above). Since 2026-11-12 only the
Rust variants run there: the plain `docker:nano:up` / `docker:big:up` refuse (below).

**Since 2026-11-07 both machines run the Rust Space server** (nano's accounts Space, big's four regions), **and since
2026-11-11 big runs world, NPCs and web in Rust as well** (`docker-compose.rust-game.yml`, R8.6; only the model
processes are Node; volumes from before in `~/phi-backup/2026-11-11-mmo-big-r8/`). A deploy of new game code is therefore `docker:big:rust:up` on big (and `docker:nano:rust:up` on
nano). **Since 2026-11-12 the way back is closed** (decision R-D12 in [rust-portierung](../../docs/rust-portierung.en.md)):
big and nano run only the Rust implementation, and the plain `docker:big:up` / `docker:nano:up` refuse with a pointer
to the Rust script. Store files and entries may from now on take forms the TypeScript processes of before do not read.
The TypeScript volumes from before the switch are kept on each machine in `~/phi-backup/2026-11-07-mmo-<machine>-rust/mmo-space-data-ts.tgz`.

| Machine | Processes | Script | `.env` |
| --- | --- | --- | --- |
| nano | accounts Space (credentials, web sessions) | `docker:nano:rust:up` | `SPACES_MMO_SPACE_BIND=<internal address of nano>` |
| big | the four regions (Space, world worker, NPCs, model per region) and web | `docker:big:rust:up` | `SPACES_MMO_ACCOUNTS=tcp:127.0.0.1:3951`, `SPACES_MMO_WEB_REGIONS` (below), `PI_AUTH_DIR` |
| big | the arena for the codemode chat's bot tasks (`server/arena.ts`; a compose project of its own, `phi-spaces-mmo-arena`, so the world's up/down leaves it alone) | `docker:arena:up` | none: it reads no `.env` (its worlds must not see the game's spaces); loopback port 3990, `SPACES_MMO_ARENA_WORLDS` (default 2); a durable run's world waits for the next judge as long as the dead one's lease (about 11 min with `CODEMODE_MAX_TIMEOUT_S=600`) and holds a slot meanwhile |

Every region Space needs a fast core; on nano (small VM) one core computed about three times as long as on big
([lasttest-2026-10-28.en.md](lasttest-2026-10-28.en.md)). Therefore the world lies on big and only the accounts Space on nano.
vpsc is similarly slow ([messung-vpsc-2026-10-29.en.md](messung-vpsc-2026-10-29.en.md)).
The web on big reaches it via the user unit `mmo-accounts-tunnel` (`deploy/`, only port 3951); login, registration and the
check of a web session go over the network, every command stays next to the Space of its region.
`web` runs in the host network (`docker-compose.hostnet.yml`, only on the loopback address, nginx in front).
`docker:prod:up` is deliberately blocked.

The image is built on the machine itself (`docker build --network host`: on the rootless Docker of nano a build in the
default network does not reach the npm registry). The store is kept in the volume when the containers restart.

## Settings

The `.env` (template `spaces-mmo/.env.example`) is given to all containers as `env_file`; `environment:` in the compose
overrides it for addresses and ports. The first admin account arises with `SPACES_MMO_SETUP_TOKEN` (on registering under
"Einrichtungstoken"). An already existing account becomes admin when it logs in with the token ("Anmelden",
"Einrichtungstoken (macht dieses Konto zum Admin)"). Whoever wants no further admins removes the token afterwards.

**Subadmins.** The first admin makes other registered players subadmins in the window ("Admins", chosen from a list of the
registered players) and takes it back there. A subadmin has every right of an admin, on the page and in the world, but does not appoint
or dismiss admins. The first admin always stays one: nobody can take that away. A right taken back ends at once, also in an
open page. On the account a subadmin is `admin` with `adminBy` (the first admin's account); the first admin has no `adminBy`. Where there is a
first admin already, the token makes a subadmin. `GET`/`POST /api/admin/admins` (`{name, admin}`).

The
button "Admin" (at the top next to "Abmelden", on the phone in the menu ⋯) opens the window for models and limits. The
image file contains no `.env` (`.dockerignore`).

## When "the generation exceeds maxClaimBytes" appears

Every call of every process leaves a request claim whose result the Space keeps for `claimResultMs` (default of the core:
24 hours). The processes ask several times per second; after about a day `maxClaimBytes` is full, and the Space refuses
new requests (web and model process report the error, the world stands). `server/space-host.ts` therefore sets
`claimResultMs` to **10 minutes** (`SPACES_MMO_CLAIM_RESULT_MS`); a repeated call comes within its retry window (30 s
time limit, three attempts), the exactly-once guarantee stays. An already full volume cleans itself up after the restart
of the Space (about 250 claims per second); the file `world.sqlite` does not shrink in the process. The help system has
the same value (`claimResultMs` 15 minutes).

Related is `generationAdmitMs` (core default 1 hour): The Space keeps the hash of a claim until its generation accepts no
new requests. With results kept for only ten minutes, thousands of expired but still held claims would sit in the Space,
and the sweep of every commit would read them again (measured: 53 % of the CPU of the Space process in the database query
`due`). Both values are therefore equal; the help system also sets them equal.

## Load and latency

Measured with `tests/perf/load.test.ts` (`npm run test:perf`): the Space on SQLite, all NPC roles, several players who run
at the pace of the page (one step per 150 ms, at most eight ahead of the answer), and a proxy that delays the connection
between big and nano (`LOAD_PLAYERS`, `LOAD_SECONDS`, `LOAD_DELAY_MS` per direction, `LOAD_WORLDS=near|far|both` for the
place of the world workers). Measured is the time from the step to its confirmation at the own figure.

Status 2026-10-27, on the development machine (Docker, all players in the same room):

| Case | before | after |
| --- | --- | --- |
| 5 players, no NPCs | median 65 ms, p99 110 ms | median 21 ms, p99 52 ms (3 players) |
| 10 players, all NPCs | 0.3 steps/s answered, median 5–10 s | median 19 ms, p99 206 ms |
| 20 players, all NPCs, ping 10 ms | – | median 38 ms, p99 112 ms |
| 20 players, all NPCs, ping 20 ms | – | median 55 ms, p99 119 ms |
| 20 players, ping 20 ms, world workers on big | – | median 3.2 s |
| 30 players, all NPCs | – | saturated at about 135 steps/s (median 1.8 s) |

What made it slow, and what has changed:

- **Lost room tokens.** A step against an occupied tile was rejected but still confirmed; the token of the room stayed
  taken in the process and was lost with the commit. Every further movement in the room then waited 5 s for it. Occupancy
  now runs via `Spot` entries with `unique` ([evennia-abbildung.en.md](evennia-abbildung.en.md#collision)), without a lock per
  room.
- **Queries every 50 ms.** The Space service looked only every 50 ms at waiting calls (blocking read, `changes`); this
  cost every step twice up to 50 ms. It is now woken at commit (`src/service.ts`, `commitSignal`).
- **One command after the other.** The world worker now serves up to `SPACES_MMO_WORLD_LANES` (16) figures at the same
  time, each in turn, and takes the figures in the order of their oldest command: Whoever types a lot holds one lane.
- **Reading with commit.** `readIfExists(…, NO_WAIT)` is a call with a claim that the Space commits; checks without
  waiting now read as a snapshot (`peek`, `readAll`). A step reads neither account nor command sets nor (for the rooms of
  the world) the room.
- **The change history.** The Space copied and walked the whole history of the change stream at every commit (4 MiB,
  thousands of batches). The core no longer walks it (`src/store/draft.ts`), and spaces-mmo keeps 512 KiB
  (`SPACES_MMO_LOG_BYTES`): at full load a few seconds; a web process that falls further behind reads the world again
  (`[gateway] change stream: …; reading the world again`).
- **The counting of the history.** The core counted one byte too many per operation (the comma before the first of a
  batch); the excess stayed in the counter, after 2.6 million revisions about 2.6 MB. With 512 KiB the counter of the
  production Space lay permanently above the limit, and every commit discarded the whole history; the gateway then read
  the world again in a loop. The counting is now exact, and a counter that has run ahead is recalculated as soon as only
  one batch would be left.
- **Limits of the service.** All processes are one participant towards the Space; its limits (1024 calls per second, 128
  waiting calls, 32 calls per connection) were sized for the whole game.

**Where the world workers run:** One command makes about a dozen calls in a row to the Space. Next to the Space that costs
milliseconds, over the connection between two machines a multiple of the ping per call. Therefore every world worker runs
on the machine of its region Space.

**Limit:** The Space process is one thread. At about 135 steps per second (about 20 players who run without pause) it is
full on the development machine; above that it jams. Further steps would be in the core: an index of entries by type
(every `readAll` walks all entries today) and several operations in one call.

**Status 2026-10-28 (after the load test).** Measured with `tests/perf/space-cost.ts`: the CPU time of the Space process
per player command (50 figures from `live-load.ts`, 45 s, SQLite, all NPCs, development machine). It says how many commands
one core carries; the response time on a fast, non-saturated machine does not say that.

| State | CPU per command | Median |
| --- | --- | --- |
| before | 26.2 ms | 31 ms |
| index by type in the core | 24.3 ms | 31 ms |
| plus `batch` in the world worker | 18.7 ms | 21 ms |
| plus transient messages | 16.0 ms | 21 ms |
| plus less work per commit | 15.0 ms | 20 ms |

- **Index by type.** A read with a type (`readAll`, `count`, pages) goes over the entries of this type, not over all; the
  core holds the list per type for a committed state until a commit changes it.
- **One command, two calls.** The world worker opens the transaction and takes token and command in one `batch`, and at the
  end sends all writes of the command with the commit in a second one (`bufferedTxn` in `server/space.ts`). Only a `write`
  with `unique` (occupying a cell) goes immediately, so that "occupied" comes back right away. `SPACES_MMO_BATCH=0`
  switches it off.
- **Reading from the mirror.** The command worker holds a copy of the world (`Mirror` in `server/space.ts`, from the change
  stream like the web process) and answers the reads of a command without a transaction itself, on its own core; per
  command it asks the Space only for the revision. With 200 figures locally: 1,043 instead of 1,818 calls per second,
  median 125 instead of 445 ms ([lasttest-2026-10-28.en.md](lasttest-2026-10-28.en.md), third run). `SPACES_MMO_MIRROR=0`
  switches it off.
- **Messages without an entry.** What appears only on screens goes as a transient write into the change stream and is
  never stored (`msgOptions` in `engine/context.ts`). Entries remain what someone reads later: speech in the room (the NPC
  scripts listen), channels, everything to an NPC. A newly started web process has no look back at other messages for
  that. `SPACES_MMO_MSG_TRANSIENT=0` keeps every one.
- **Less work per commit.** An answer is converted to JSON once (before twice), the size of all entries is counted once per
  committed state (before at every write), the end of a transaction goes over a copy of the list instead of over the draft.
  Waiting commits were already bundled by the store before.

**Keeping the file small.** The Space process gives back the free pages of its files (`OwnStoreHost.compact`): once at the
start before it serves (the first time a `VACUUM` rewrites the file once and switches it to incremental auto-vacuum, at 350
MB a few seconds), afterwards every `SPACES_MMO_COMPACT_MS` (10 minutes, 0 off) between two write batches. Commits in this
time wait briefly. The log says how many pages went back.

**Against floods:** The gateway limits per account (across all open pages together) steps to 8 at once and 10 per second
and typed commands to `SPACES_MMO_CMD_BURST` (20) at once and `SPACES_MMO_CMD_PER_SEC` (5) per second; an account has at
most four pages open, a fifth closes the oldest.

**Diagnosis:** `SPACES_MMO_TRACE=1` (calls per process and method every 10 s), `SPACES_MMO_SLOW_MS=200` (the world worker
reports every command that was answered later than that after typing, with its own run time).

The NPC scripts look at their own pace: merchants and workers every 8 s, a wanderer in absence every 10 s, Ines and awake
wanderers every 3 s. In the dev container NPCs can be selected: `SPACES_MMO_DEV_NPCS=ines,bo npm --prefix spaces-mmo run
docker:dev:up`.

## Regions

The world runs as four Spaces, one per region ([welt-aufteilen.en.md](welt-aufteilen.en.md)): compose profile `big`. Per region
a Space process (`world-<region>.sqlite` in the volume `mmo-space-data`, port on the loopback: West 3950, Nord 3952, Ost
3953, Süd 3954), a world worker, an NPC and a model process; plus the web process in the host network. The accounts Space
stays where it is (nano, via the tunnel on 3951).

`.env` on big for this:

```sh
SPACES_MMO_WEB_REGIONS=west=tcp:127.0.0.1:3950,nord=tcp:127.0.0.1:3952,ost=tcp:127.0.0.1:3953,sued=tcp:127.0.0.1:3954
```

Moving a world that ran as one Space (once, done on big on 2026-10-28; the old file stays). Stop the old world beforehand
(the containers of the old split):

```sh
cp …/world.sqlite …/world.sqlite.before-regions                     # Sicherung im Volume
docker compose … --profile big up -d space-west space-nord space-ost space-sued
# das Volume mit world.sqlite einhängen: ohne verweigert das Skript (die Datei fehlt), statt nichts zu verschieben
docker compose … --profile big run --rm --no-deps -v mmo-space-data:/data -e SPACES_MMO_DATA=/data \
  -e SPACES_MMO_REGIONS=west=tcp:space-west:3950,nord=tcp:space-nord:3950,ost=tcp:space-ost:3950,sued=tcp:space-sued:3950 \
  world-west node --experimental-strip-types server/migrate-regions.ts
npm --prefix spaces-mmo run docker:big:rust:up                     # Welt-Worker, NPCs, Modelle, Web
```

The script names beforehand what the old world holds, and afterwards per region what it has written. Afterwards count
again across all four regions together: figures and coins as before plus those of the NPCs that the new world version
brings along; any other number means that something is missing or doubled.

`world.sqlite.before-regions` stays in the volume as the state before the move; a way back to one Space no longer exists
in the scripts.

## Load test against the running world

`tests/perf/live-load.ts` lets `LOAD_BOTS` guest figures (default 100) play for `LOAD_SECONDS` (default 600) through the
web process, as pages do: guest login via HTTP, commands via the game socket. They pick up driftwood and shells, carry the
wood to the fire and add wood, sell shells to Kalle, look at the market and go through the exits, with 1 to 3 s pause
between two commands. Each command is measured from sending to the first answer for the figure (own position, own
output, error, next room), in `LOAD_OUT/commands.jsonl`. The figures never speak freely (no sentence for the model); model
NPCs can however wake up when they enter a room (daily budget). Every figure sends its own `x-forwarded-for` from
198.18.0.0/15, otherwise the guest quota per address stops it; this works only via the loopback port (peer 127.0.0.1), not
from outside.

```sh
# auf big, neben dem Web-Prozess (Node ohne node_modules genügt)
cd /media/docker/spaces/spaces-mmo && LOAD_OUT=/tmp/mmo-load node tests/perf/live-load.ts
# danach: die Figuren entfernen (Münzen zurück an Kalle, Gastkonten weg, den Rest räumt die Welt selbst)
docker cp tests/perf/live-load-cleanup.ts phi-spaces-mmo-web-1:/opt/phi-spaces/spaces-mmo/live-load-cleanup.ts
# (nicht nach /tmp im Container: das ist ein tmpfs, docker cp landet darunter)
docker cp /tmp/mmo-load/bots.json phi-spaces-mmo-web-1:/opt/phi-spaces/spaces-mmo/load-bots.json
docker exec -w /opt/phi-spaces/spaces-mmo phi-spaces-mmo-web-1 node --experimental-strip-types live-load-cleanup.ts load-bots.json
docker exec phi-spaces-mmo-web-1 rm -f /opt/phi-spaces/spaces-mmo/live-load-cleanup.ts /opt/phi-spaces/spaces-mmo/load-bots.json
```

Results: 100 figures on one world Space on nano, [lasttest-2026-10-28.en.md](lasttest-2026-10-28.en.md); 50 and 100 figures on the four region Spaces on the Rust server, 15 minutes each, [lasttest-2026-11-08.en.md](lasttest-2026-11-08.en.md); 200 registered players of `play-load.ts` (below) on big and locally under a profiler, [lasttest-2026-11-13.en.md](lasttest-2026-11-13.en.md). The cost per command without a server:
`LOAD_BOTS=50 LOAD_SECONDS=60 node --no-warnings --experimental-strip-types --import ./tests/test-env.ts
tests/perf/space-cost.ts` (a stack as on the servers, one JSON line with CPU ms of the Space process per command).
`SPACE_COST_SEED=<dir>` starts that stack from the `world.sqlite` in that directory (copied), to measure a world that
already holds much.

### Players who play everything

`tests/perf/play-load.ts` lets `LOAD_BOTS` players register (each with its own `x-forwarded-for`, `LOAD_NET` names the
second octet) and play for `LOAD_SECONDS` activities of all four epochs picked at random, with 1 to 3 s between two
commands: gathering, fire, trading with each other, market board, a hut built the whole way, chest, rain barrel, bed,
jetty, smokehouse, food, crafts, coop and pen, workshop, warehouse, mill, bakery, loom, quarry, clay pit, brickworks,
chapel, field, department store, counting house, park, brewery, sand and glassworks, shipyard, hatch, railway, signal
fires, ship, beaming, looking around and the exits. Like the play-through it sets the world up through the region spaces
(`LOAD_SPACES`): things into the pack, a building placed beside the player (`load-…`, taken away), `epoch.force` set to
`LOAD_EPOCH` and `llm.perMin` to 0 while it plays (a line the rules do not read would go to the model), both put back at
the end. `commands.jsonl` times every command (`ok`, `refused`, `timeout`, `model`), `activities.jsonl` says per activity
whether it worked. It changes the world for good (accounts, figures, what they made, the things it gave): on a server only
with a backup that is put back afterwards (the Backups section; on big the driver runs in a container of the game image
with `--network host`, the image has the modules it imports).

## Soak on this machine

`tests/perf/soak.sh start|status|stop` runs the Rust space servers for days (docs/rust-portierung.en.md, R4): the
`docker:rust` stack with `docker/docker-compose.soak.yml` as the compose project `phi-soak-rust` (port 3910), 20
`live-load.ts` figures in rounds of an hour without end, and a monitor that writes every 10 minutes the memory and CPU
of each container, restarts and error lines, and every hour the entry, shell and character counts of each region.
The override switches model calls off whatever `.env` says and lets guests lapse after 2 h (`SOAK_GUEST_TTL_MS`), so the
world's cleanup runs during the soak; with the default 7 days every round's guests stay with what they gathered and the
data only grows. Logs and rounds go to `SOAK_DIR` (default `~/phi-soak/<date>-rust`), never to `/tmp`; `stop` ends load
and monitor by the PIDs in `SOAK_DIR/pids` and takes the stack down, its volumes stay. The image comes from
`npm run docker:image:rust` beforehand.

## Play-through of epochs 1 to 4

`npm --prefix spaces-mmo run test:play` (`tests/play/epochs.ts`) plays every function of the four epochs once, as players do: two
registered players send their commands over the game socket and wait for the answer the page would show. The world is set up
through its region spaces, so each check tests its command and not the long way there: the operator's settings (no rest after
work, `epoch.force` per epoch), things put into a pack or a chest, a building placed beside a player. One hut is built the whole
way (stake out, deliver, work). The checks: in the fishing village the hut, chest, fire, exchange, market board, rain barrel,
bed, jetty and net, smokehouse, food, craft, chicken coop and the wild; in the village workshop and cart, warehouse, mill,
bakery, loom, quarry, clay pit, brickworks, chapel, pen, field, settlement, road and cart ride; in the town the town hall's
motion and vote, department store, counting house (credit, repayment, a bill of exchange passed on and cashed), lighthouse,
park, brewery, sand and glassworks, shipyard, hatch and rowing; in the network the island railway (timetable, ride, freight),
a cart on a standing route, a signal fire chain, the large ship (timetable, boarding and landing in another region) and beaming. A report names
each function with ok or the answer that was missing; the exit code is 1 when one failed.

Without variables it starts a world of its own (in memory, the four regions, a web process; a world hour is 36 s) and takes
about half an hour, most of it waiting for the train and the ship. Against a running world it changes that world: it
puts back the settings it changed and takes the buildings it placed, but its players (two registered accounts each time,
and the newcomers that started in another region) stay. Its waits follow that world's clock. Where the bay is full it plays
in the cliff path next door, it uses stations that stand, and a check that cannot run there (a settlement in both rooms, a
station still staked out) is reported as skipped, not as failed:

```sh
PLAY_URL=http://192.168.8.28:3910 \
PLAY_SPACES=west=tcp:127.0.0.1:3960,nord=tcp:127.0.0.1:3962,ost=tcp:127.0.0.1:3963,sued=tcp:127.0.0.1:3964 \
npm --prefix spaces-mmo run test:play
```

A fire whose light is used up by what stands in its light (a store played in for months) refuses every new building, bed
and field there: such a check is skipped as well, and the chest check with the hut it needs. `PLAY_DATA=<dir>` plays in a
world of its own on the store files in `<dir>` (`world-<region>.sqlite`, a copy: it is played in and not tidied), for
instance a migrated copy of the servers' stores; `SPACES_MMO_GRID_SCALE=2` plays at the finer grid.

`PLAY_ONLY=kontor,karren` runs only the checks whose name contains one of the words (a check that builds on an earlier one says
so), `PLAY_OUT=<file>` writes the report as JSON. It is not part of `npm test`: it takes too long for every change.

## Backups

The user timer `mmo-backup.timer` (`deploy/mmo-backup.{sh,mjs,service,timer}`) copies the game's SQLite files once an hour
while the game runs, on big and on nano: a container of the game image opens each file read-only and copies it with
SQLite's backup API (`node:sqlite`; one consistent state, the WAL included), checks the copy with `quick_check` and packs
it. What a host holds is named in `~/.config/mmo-backup.env` (`MMO_BACKUP_VOLUMES`, `volume=regex` pairs; `MMO_BACKUP_HOME`
the checkout):

| Host | Volume | Files |
| --- | --- | --- |
| big | `phi-spaces-mmo_mmo-space-data` | `world-<region>.sqlite`, the four world Spaces |
| big | `phi-spaces-mmo_mmo-agent-data` | `npc-agents/leuchtfeuer/<region>.sqlite`, the NPCs' memory |
| nano | `phi-spaces-mmo_mmo-space-data` | `accounts.sqlite`, the accounts Space (`MMO_BACKUP_HOME=/home/mux/spaces`) |

The runs lie in `~/phi-backup/mmo-hourly/<UTC time>/<volume>/<path>.gz` with a `backup.log` per volume; the newest 72 are
kept (`MMO_BACKUP_KEEP`), a failed run as `…-failed` until removed by hand. Measured on 2026-11-11: on big about 610 MB of
world files and 24 MB of memory, a run 15–22 s and 78 MB packed, so three days take about 5.5 GB; on nano 1 MB, one second.
`journalctl --user -u mmo-backup` shows each run's lines.

Install (once per host): `cp spaces-mmo/deploy/mmo-backup.{service,timer} ~/.config/systemd/user/`, write
`~/.config/mmo-backup.env`, `systemctl --user daemon-reload && systemctl --user enable --now mmo-backup.timer`. Restore one
file: stop the container that holds it, unpack the copy over the file in the volume, delete its `-wal` and `-shm`, start it
again.

## What everyone owns, before and after

A new version must take nothing from anybody. `npm run belongings -- <before> <after>` (`scripts/belongings.ts`) compares two
copies of the stores account by account and names what is gone: things and coins wherever they lie for someone, animals,
buildings, beds, fields, trees, reputation, open deals, rights and logins. It only reads. A side is a folder (one run of the
hourly backup, packed as it is) or files separated by commas, always with all regions.

1. Copy the stores as they are (a backup run, or the files of a stopped world) into two folders, `before` and `after`.
2. On `after`, start only the new version's space and world processes, one pair a region, without the NPCs and the web:
   nobody plays, so whatever is missing is the new version's doing. The log says `[world] ready`; let it run a minute, stop it.
3. `npm run belongings -- before after`. Exit code 0: nothing lost. 1: something is, each line says what, whose, where it lay and
   where it is now; or the stores hold a kind of entry the script does not know yet. 2: a file or the call is unusable.

What went by its own date is listed with a dot and is no loss: food past its time, a listing, a bed or a house past its
term. An old copy has many of those, since the clock goes on by the real time that passed. `--all` compares guests and the
game's figures too, `--json` gives the result to a program. A new kind of entry that belongs to someone goes into `survey` of
the script; until then the script names it and ends with 1.

## The rehearsal before a deploy

`npm run rehearse` (`scripts/rehearse.ts`) starts this checkout's world servers on a copy of the game as it stands, before they go live. It builds `mmo-space`
and `mmo-world`, copies the four region files from big with SQLite's backup (read only there; the copies on big go at once), and starts the four regions
twice: the new version's first start, and a restart after it. It passes (exit code 0) when every region is ready on this version, no process ends or says an
error, every fire that still has fuel burns on, and nobody has lost anything (`scripts/belongings.ts`). Exit code 1: this version must not go live; 2: the
rehearsal could not be made.

It starts no npc, model or web process and has no connection to the running game. The copies hold the players' data: they lie in a folder in `~/.cache` only
the user can read, and are deleted at the end. Options: `--from <folder>` takes a backup instead of big (an old one says nothing about the fires, which have
burned down by the clock since), `--bin <folder>` finished binaries, `--keep` leaves the copies, `--host`, `--stacks`.

On 2 January 2027 two errors went live that no test on a fresh world had shown, and the rehearsal shows both: twelve grown rooms in one transaction of the
loader, so that West and Ost did not start, and a start that put out nearly all fires.

## Not included

- No backup of the help site's and the chat's Spaces here (their own projects).
