# Code audit, 2026-11-30

A read-only audit of the core package (`spaces/`), then `spaces-files`, `codemode-forum` and `spaces-mmo`, for four things:
security vulnerabilities, optimization opportunities, duplicate code and dead code. Nothing was changed. No finding here has
been fixed yet.

**This file lists unfixed vulnerabilities of software that runs on public servers. Decide before committing it to a public
repository.**

## How to read it

- The audit ran in two passes. The first pass read the parts closest to the network; the second pass read what the first
  left out. Each area below has the first pass first, then the sections of the second pass.
- Each finding carries a label:
  - **VERIFIED**: the code path was read end to end. For a security finding the attacker's input, the precondition and the
    gain are named.
  - **reproduced**: it was also run (a script against an in-memory store, a scratch crate, the real renderer).
  - **SUSPECTED**: plausible from the code, with what was not checked.
  - **re-read**: the finding was read again at the named lines after the first report, by a second reader.
- TypeScript and Rust copies of the same logic are intended (the Rust port is held against the TypeScript code) and are not
  listed as duplicates. The same holds for the copies `checks/shared-copies.test.mjs` keeps in step and for what
  codemode-forum took from codemode-chat.
- In production the space servers, the federation host and the world, npc and web processes of spaces-mmo are Rust. The
  model process of spaces-mmo, spaces-files and codemode-forum are TypeScript.
- Each first-pass section names what it read; each second-pass section ends with "Not read". A file outside both means
  no finding there, not that it is sound. What no pass finished reading is listed at the end of this file.
- The third pass covered what the second left out: 1.8, 1.9, 1.10, 3.5, 4.6 and 4.7. A fourth pass read the rest:
  2.2, 2.3 and 3.6 (3.6 also holds spaces-mmo's styles and static files).

## The findings to look at first

1. **[FIXED 2026-11-30, deployed 2026-12-01]** **FORUM: stored XSS without a click.** `![a[b](https://x.test/y)](x onerror=… y)` in section text comes out of the
   real renderer as an `<img>` whose `alt` ends early, so `onerror=…` stands as an attribute of its own
   (`codemode-forum/client/lib/markdown.ts:49-63`, sink `codemode-forum/client/panes.tsx:137`). `safeLinks` lets it pass.
   A room member or a model steered by a source can run script in every viewer's session, administrators included. The
   app pages have no Content-Security-Policy. Reproduced with the renderer, not in a browser. (3.3; also 3.1, findings 4.1 to 4.3:
   a `javascript:` link bypass and images from any https host)
2. **[FIXED 2026-11-30, deployed 2026-12-01 in every Rust Space server on big and nano]** **One frame blocks a Rust space server for about a minute.** A JSON object with many array-index keys is built in
   quadratic time (`spaces/rust/phi-json/src/lib.rs:59-83`). The frame is parsed before any identity or rate check, on the
   thread that owns the store. Measured: 58 to 72 s for 256 KiB. (1.2, S1)
3. **[FIXED 2026-11-30; no federation host runs on big or nano]** **A paired admin can write any entry type into the control Space** by naming `Command` as the type and adding
   supertypes (`spaces/src/supervisor.ts:182-185`, same rule in `spaces/rust/phi-host/src/control.rs:381`). Reproduced in
   TypeScript; not run against the Rust host. One oversized `Command` also stops the supervisor for good, so `revokePeer`
   no longer works over the wire (`spaces/src/supervisor.ts:95`). (1.1, S1 and S2)
4. **[FIXED 2026-11-30 and 2026-12-01: `.env` per role; the bridge network on big; deployed 2026-12-01]** **FORUM: every role container gets the whole `.env`** (model keys, OIDC client secret, admin password), and on big
   web, agents, model and sources share the host network (`codemode-forum/docker/docker-compose.yml:40-42`,
   `docker-compose.hostnet.yml:7-21`). (3.2, 3.3)
5. **[PARTLY FIXED 2026-11-30: sign-in memory; the admin takeover open]** **spaces-files: anonymous requests can hold about 1.4 GB of memory** on the sign-in routes
   (`spaces-files/server/http.ts:261-288` at e7297b1), and a tenant administrator can take over another user's home
   (`spaces-files/server/service.ts:1584-1606`). (spaces-files, S2 and S4)
6. **spaces-mmo: a guest can spend the whole shared model budget of a day**, because model NPCs have no limit per speaker
   (`spaces-mmo/server/model-npc.ts:19`), and can make a model NPC run commands by what the guest says. (spaces-mmo, S1 and
   S2 of the TypeScript part)
7. **[FIXED 2026-11-30, deployed 2026-12-01]** **The rate-limit table of 4096 addresses** refuses every new client once it is full, in spaces-mmo
   (`spaces-mmo/rust/mmo-web/src/lib.rs:56-71`) and in FORUM (`codemode-forum/server/index.ts:52-61`).
8. **[PARTLY FIXED 2026-11-30: run commands; membership steps and the sync journal need a decision]** **Histories with a fixed cap that are never pruned stop functions for good in normal operation**: a run can no longer
   be paused or stopped after 256 commands (`spaces/src/run-controller.ts:124`), a Member refuses instructions after about
   128 membership steps (`spaces/rust/phi-host/src/membership.rs:371-373`), the primary/sync journal refuses writes at
   64 MiB and keeps erased data (`spaces/src/primary-sync.ts:159-161`). Same in TypeScript and Rust. (1.3, 1.4, 1.6)
9. **[PARTLY FIXED 2026-11-30: `cleanText`, `parseMessages`, ballots and comparisons linear; the objection needs a decision]** **FORUM: any signed-in user can stall the web process for every room.** A section edit reaches `cleanText`
   (`codemode-forum/server/plandoc.ts:56`) before any size check, and its regex is quadratic on a run of blanks: 3.4 s for
   64,000 blanks (timed twice). A model's output can freeze the agents process the same way (`talk.ts:44`, timed by
   the second pass, reachability not shown). A person's objection is resolved by any one-character change
   (`run.ts:1114-1117`). (3.4)
10. **[PARTLY FIXED 2026-11-30: transient writes; the rest needs a decision]** **Core budgets one principal can get around or use up for all**: transient writes under a transaction ignore the byte
   budgets (12 MB commit reproduced against a 192 KiB limit, `spaces/src/core.ts:635-656`), leases have no upper bound
   (`spaces/src/core.ts:447-451`), snapshots are evicted across principals (`spaces/src/snapshot.ts:53-56`). The byte
   budget counts only an entry's `fields`: 64,000 entries counted as 128 KB while the Rust document grew to 161 MB
   (`spaces/rust/phi-core/src/space.rs:1884`, `:1899-1905`; TypeScript the same). One principal with an unacked mailbox
   slows every commit of the Space (78 ms per write at 3 MB, `spaces/rust/phi-core/src/mailbox.rs`). (1.5, 1.7)
11. **spaces-mmo: a settlement vote can be decided with a second account**, because any settler adds any character as a
    settler without consent (`spaces-mmo/rust/mmo-engine/src/commands/settlement.rs:158-166`, quorum
    `townhall.rs:197`). (4.3)
12. **[FIXED 2026-11-30, deployed 2026-12-01]** **spaces-mmo: one guest delays every command of a region by about 18 to 26 s.** The world worker looks only at the
    oldest `max(free*4, 8)` intents (`spaces-mmo/rust/mmo-engine/src/world_host.rs:354`); a command that fails keeps its
    intent at the head for its 30 s lease, and nothing caps how many intents a character has waiting. TypeScript the
    same (`server/world-host.ts:235-237`, its comment is wrong). (4.6)
13. **[FIXED 2026-11-30: operator commands; deployed 2026-12-01]** **spaces-files: a closed tenant stays closed, and an unknown commit outcome stops every tenant until a restart.**
    `reopenClosedTenant` and `resolveOutcomes` (`spaces-files/server/service.ts:1838`, `:1921`) are reached by no
    operator command, though the plan asks for that repair path. No test covers any security finding of 2.1, and some
    tests hold today's behaviour, so a fix breaks them. (2.2, 2.3)
14. **[FIXED 2026-11-30, deployed 2026-12-01]** **FORUM: loading a saved file back can block the web process for minutes** (`codemode-forum/server/export.ts:190`,
    cubic: 2000 blanks 2.1 s, 4000 blanks 15.4 s), and adding a section after a removal can fail for a year
    (`plandoc.ts:51` reuses the id). (3.6)

## Fix status

Fixes are made in the order of the plan of 2026-11-30 (stage 0: configuration, stage 1: reachable from the Internet,
stage 2: rights inside an application, stage 3: operation, stage 4: clean-up). A finding fixed is marked
**[FIXED 2026-11-30]** where it stands; **PARTLY** says what is still open.

Deployed on 2026-12-01 (commits `604d8ea` to `aefe9a4`, the backup fix `73f0234`): on nano FORUM's space, checker,
sandbox and pdf; on big FORUM's web, agents, model and sources, FILES, every spaces-mmo container of the world, and the
web containers of codemode-chat and the help site (the Markdown renderer). The Spaces whose only change is the core
followed at 15:22 UTC (images of `2281d6a`): on nano the accounts Space of spaces-mmo, codemode-chat's Space and the
help site's swarm Space, on big the help site's swarm Space. Not recreated: the arena and the codemode roles other
than web, which have no change of their own. The new mmo backup gave its copies to a mapped uid under rootless Docker and failed
on both servers once (05:00 UTC); `73f0234` fixed it, and both ran by hand afterwards.

Done, with tests:

- Stage 0:
  - FORUM's role containers see only the settings named in `x-forum-env` (`codemode-forum/docker/docker-compose.yml`);
    `FORUM_OIDC_CLIENT_SECRET` and `FORUM_ADMIN_PASSWORD` reach only web; the model container keeps the `.env` (the
    provider keys have no fixed names) with those two emptied. `codemode-forum/tests/compose-env.test.ts` holds the
    list to what `server/*.ts` reads. Operators: a new `FORUM_*` setting goes into `x-forum-env`.
  - spaces-mmo: `SPACES_MMO_SETUP_TOKEN` reaches only web (`spaces-mmo/docker/docker-compose.yml`).
  - spaces-mmo backups: modes 0600/0700, owned by the user running the script, failed runs rotated
    (`spaces-mmo/deploy/mmo-backup.sh`, `.mjs`; run against a scratch volume).
  - FORUM and the spaces-mmo web process (TypeScript and Rust) send `frame-ancestors 'none'; object-src 'none';
    base-uri 'self'`, `X-Frame-Options: DENY`, `nosniff` and `Referrer-Policy: same-origin` on every answer.
- Stage 1:
  - The shared Markdown renderer (`client/lib/markdown.ts`, all four copies): images and links become placeholders made
    from the raw text with every attribute escaped once, so no pattern runs over generated HTML (finding 1); a link
    target with a control character or blank is no link (3.1, 4.1). FORUM sections show no image of another host
    (3.1, 4.2). The 285 Markdown files of the repository render byte for byte as before;
    `codemode-forum/tests/markdown.test.ts` fails on the old renderer.
  - spaces-files: the sign-in forms read at most 8 KiB, `/auth/select` reads nothing without its choice cookie (S2);
    the password table drops only expired counts, and a failure is counted before the scrypt check, so attempts side by
    side cannot pass the lock (2.3, S7). `spaces-files/tests/passwords.test.ts`.
  - Rate tables (FORUM, spaces-mmo TypeScript and Rust): an IPv6 address counts by its /64, and a full table forgets its
    older half instead of refusing every new client (finding 7). Unit tests in `spaces-mmo/rust/mmo-web/src/lib.rs`.
  - FORUM: `cleanText`, `parseMessages`, the load-back's heading and rule patterns run in linear time with the same
    results (300,000 random lines against the old patterns, no difference); `codemode-forum/tests/linear-text.test.ts`.

- Stage 2:
  - The control gate refuses a `Command` with supertypes, a `kind` over 64 or a `commandId` over 256 UTF-16 units, so
    no other entry type is written and no oversized command stops the supervisor (finding 3; `commandRefusal` in
    `spaces/src/supervisor.ts`, `command_refusal` in `spaces/rust/phi-host/src/control.rs`).
    `spaces/test/test-supervisor.test.ts`, run against TypeScript and the Rust release server.
- Stage 3:
  - phi-json builds an object from its parsed pairs at once and shifts index keys on insert instead of re-sorting:
    40,000 falling index keys parse in under 2 s (finding 2; tests `object_order` in `spaces/rust/phi-json/src/lib.rs`).
  - A run whose command history is full drops its oldest applied command instead of refusing pause, stop, reconcile
    and resolve; a full history of commands not yet applied still refuses (finding 8, first part;
    `roomForCommand` / `room_for_command`). `spaces/test/test-run-gate.test.ts` runs 300 commands and a replay; the
    Rust walk `phi-host/tests/run_controller.rs` no longer expects the old refusal.
  - spaces-files: `operator closed-tenants`, `reopen-tenant <tenant>` and `resolve-outcomes`, each audited (finding 13;
    `spaces-files/tests/operator-repair.test.ts`, operator guide).
  - spaces-mmo: a character has at most 32 intents waiting (`MAX_WAITING_INTENTS`; the gateway answers "Deine Befehle
    stauen sich" past it), and the world worker widens its window past the intents of characters already busy (finding
    12; TypeScript and Rust, `server/world-host.ts`, `rust/mmo-engine/src/world_host.rs`, both gateways). The engine
    walks and the full suites pass.
  - FORUM: a removed section's id is never given again (`lastId` in `PlanDoc`, older documents by their versions;
    finding 14; `tests/plandoc.test.ts`). The ballot and comparison verdicts are found in linear time
    (`server/keyword.ts`, 300,000 random answers against the old patterns, no difference). A model answer over 60,000
    bytes is a failed call, booked once (`tests/forum.test.ts`, which fails without the cap). Only the newest
    `PlanResult` of a block and `PlanAccept` of a table are kept (`tests/save.test.ts`). A save looks up each cited
    script by its id.

  - spaces-files: the standby takes only the state's file names, tenants and `shard/id` blob paths a primary may send
    (S8, `tests/standby.test.ts`); a public origin does not start on the development IdP (S9, `tests/launch.test.ts`);
    a mount read checks the size before it loads the file (S10, `tests/mounts.test.ts`); the frame reader of the
    agent network joins a frame's chunks once (S6, `tests/frames.test.ts`, also FORUM's copy); the upkeep removes
    expired sessions (S5, `tests/deployment.test.ts`); `refusedAtGate` counts the admission gate's refusals
    (`tests/admission.test.ts`); the consent page takes a fresh CSRF token after a restart of the service (D-7).
  - Core: a transient write counts against the commit budget like a write, this commit's or the completion reserved
    for its transaction (finding 10, first part; `announce` in `spaces/src/core.ts` and
    `spaces/rust/phi-core/src/space.rs`). `spaces/test/test-core.test.ts` fails without it; the edge of both cases is
    compared against the TypeScript core in `phi-core/tests/boundaries.rs`.

- Finding 4, second part (2026-12-01, `2a6fe27`, deployed): FORUM's roles on big run on a bridge network of their own
  (`codemode-forum/docker/docker-compose.big.yml`). Rootless Docker on big keeps it from the host's loopback, so a role
  reaches no other application's socket there (probed: 3800 refused through the gateway and the loopback, the slirp
  address unreachable). The container `link` forwards the two ports the roles need, the space's tunnel and FILES' agent
  port, over one SSH connection to big; its key may forward to those two only (`permitopen`, tested: 3800, 3951 and
  5433 "administratively prohibited"). web believes x-forwarded-for from the network's gateway
  (`FORUM_PROXY_PEERS`, `codemode-forum/tests/client-ip.test.ts`).

Decided 2026-12-01: the spaces-mmo backups stay unencrypted (the person). An off-host copy is not set up.

- The rest of 3.6 (2026-12-01, FORUM): a room keeps its newest 500 script runs, so the page lists the newest
  (`pruneScriptRuns`, `tests/script-runs.test.ts`); the page and the export take a block's stat by the run of its
  result and the roll calls by run (`strategyOf`, `tests/strategy-of.test.ts`); `takeOpen` and `onlyLocked` page
  through up to 2000 entries instead of the oldest 100 (`tests/take-open.test.ts`, fails on the old code); outline
  headings and section titles are compared the same way; a numeric entity outside Unicode no longer fails a search
  (`tests/text-input.test.ts`). Still open of 3.6: the snapshot walk's time and directory bounds, the PDF part size,
  the git grep cap, the remote cache, the search's idle timeout, `PlanCompare` in `outcome` (oldest 200).

- Stage 4, first part (2026-12-01): the nine unused classes of `spaces-mmo/client/styles.css`, the double `find` in
  `chosenOf`.

Open: the rest of stage 4.

Needs a decision:
- Finding 6 (model budget per speaker, prompt injection) and finding 11 (settlement vote): game rules, and both change
  the engine or the npc process, which are held against the frozen TypeScript oracle commit; the oracle moves only with
  a commit.
- Finding 5, second part (an administrator takes over a home): the plan says both (2.1 S4).
- Finding 10, the rest. Each changes what the core stores or counts, in TypeScript and Rust together, with the vectors:
  - leases without an upper bound: a new limit (for transactions of clients at least); applications write entries for a
    year or for good, so which leases it bounds is the question;
  - snapshots evicted across principals: a share of `maxSnapshots` per reader;
  - the byte budget counts only `fields`: counting the whole record can put a store of today over its limits after the
    update, so it needs a migration rule;
  - one unacked mailbox slows every commit: a cap per mailbox below `maxMailboxBytes`, or an index.
- spaces-files S1 and S3 (tenant-wide budgets one member or agent uses up, `consentAgent` using up the actor quota):
  a quota per actor, and how many agents one person may consent to.
- Finding 9, third part (a token change closes a person's objection): a person can neither close nor reopen an
  objection today, so keeping it open after a revision needs a new step on the page (the person confirms it is
  resolved), or a rule for when a model may close it.
- Finding 8, membership steps: the step table is the only guard against a signed instruction played again, since no
  control sets `expectedAdmissionVersion`; dropping old steps would let an old `prepareAdd`/`activate` re-add a Member
  after its removal. The control's own history (64 operations, `membership_control.rs:202`) ends first. Pruning needs
  the control to sign the expected admission version (a change of what it signs).
- Finding 8, primary/sync journal: a hash chain the standby reads from revision 1; shortening it needs a snapshot point
  both replicas agree on. That it keeps erased data is a privacy question, not only one of size.


---

# 1. spaces (core)

## 1.1 Core TypeScript, first pass

Read in full: `socket.ts`, `ws.ts`, `service.ts`, `gate.ts`, `auth.ts`, `keys.ts`, `canonical.ts`, `json.ts`,
`json-file.ts`, `enroll.ts`, `supervisor.ts`, `grants.ts`, `rotation.ts`, `runtime.ts`, `spaces.ts`, `read-chain.ts`,
`standalone.ts`, `space-client.ts`, `store/sqlite.ts`, `store/sqlite-writer.ts`, `store/sqlite-ops.ts`, the fencing,
ssh, register and recovery-service files, `replica-transport.ts`, `tls-register.ts`. Paths are under `spaces/`.

### Security

- **[FIXED 2026-11-30]** **S1. A proven admin can write any control-space entry type by adding supertypes. VERIFIED, reproduced, re-read.**
  - `src/supervisor.ts:182-185` checks only `args.entry.type === "Command"`, never `args.entry.types`.
  - `src/core.ts:676` puts the supertypes into the record; `src/core.ts:489-492` matches a template by them.
  - So `{type:"Command", types:["PeerKey","Enroll"], fields:{…}}` is accepted, and `SpaceKeyDirectory.inspect`
    (`src/enroll.ts:187`) and `takeEnroll` (`src/enroll.ts:82-85`) return it as a real `PeerKey` or `Enroll`.
  - Gain: an app key for any peer with any roles (limited only by that peer's NetBird groups), or an `Enroll` with role
    `admin`. Both go around the bootstrap-only rule (`src/enroll.ts:42`).
  - Limit: without S2 the supervisor consumes the entry on its next tick, so the window is short.
  - Rust: the host has the same rule (`rust/phi-host/src/control.rs:381`) and the core matches by `types`
    (`rust/phi-core/src/space.rs:231`). Not run against the Rust host.
  - The core already guards supertypes for `Capability` and `MemberStatus` (`src/core.ts:629`).
- **[FIXED 2026-11-30]** **S2. One oversized `Command` wedges the supervisor and makes S1 lasting. VERIFIED, reproduced, re-read.**
  - `src/supervisor.ts:63` always takes the oldest `Command`. For an unknown kind it writes a `Result` holding `kind`
    twice (`:93`, `:74-77`).
  - With a `kind` of about 50 KB the `Result` exceeds `maxCommitBytes`; `core.write` throws `ResourceExhausted`
    (`src/core.ts:692`) and `src/supervisor.ts:95` rethrows it on purpose, which rolls the commit back.
  - The command stays at the head and every later tick fails on it. A later `revokePeer` never got a `Result`.
  - Gain: the command path is dead until someone repairs the store locally. A compromised admin key can make itself
    unrevokable over the wire.
- **S3. The own SQLite store is created with default permissions. VERIFIED, re-read.**
  - `src/store/sqlite.ts:405-412`: no mode on the directory, no `chmod` on the store, `-wal`, `-shm` or `.owner`.
  - The file holds every Space's entries, the registry `hostKey` (`src/spaces.ts:52`), the generation HMAC key
    (`src/claims.ts:88`) and the control Space.
  - Not checked: whether each deployment's data directory is mode 700.
- **S4. Space names that are `Object.prototype` properties resolve to phantom Spaces. VERIFIED, reproduced.**
  - `src/spaces.ts:70` looks `space` up on plain objects. `constructor`, `__proto__`, `toString` give a function or object
    as the id.
  - Memory store: each such name is a working Space that `listSpaces` never shows, so it is outside lifecycle, data-admin
    and erasure. SQLite store: the call fails with a store message.
  - Same unguarded lookups: `src/spaces.ts:132`, `src/service.ts:297`, `src/supervisor.ts:81-82`.
- **S5. Key format is not enforced for `ecdsa-p256`. VERIFIED (code), not exploited.**
  - `src/enroll.ts:347-354` accepts any base64 of 61 to 199 bytes; `src/auth.ts:54-61` hands any SPKI DER to
    `createPublicKey`; `src/rotation.ts:16` only checks the length.
  - A weak RSA key or another curve enrolls as "P-256". Probably differs from a strict Rust parser (not checked).
- **S6. Gate connection limits let a low-privilege peer shut others out. SUSPECTED.**
  - `src/socket.ts:79` caps a server at 64 connections; `src/gate.ts:144` allows 32 per peer. Two peers with any role,
    `unpaired` included, hold all slots.
  - `src/gate.ts:148`: one bucket per source address, never pruned.
- **S7. Calls answered by the wrappers go around the per-peer rate limit. SUSPECTED.**
  - The limiter is only in `SpaceService.handle` (`src/service.ts:217`). `challenge`, `prove`, `enrollStatus`, `grant`,
    `keyLookup`, `routerLease`, `routingPolicy`, `capabilityHeartbeat`, `workerAssignments` never reach it.
- **S8. Chain reads on the control Space tell whether an entry exists. VERIFIED (code), low.**
  - `src/supervisor.ts:177-178` lets host, member and observer run `readAll` on `Capability`/`MemberStatus` without
    looking at `args.chain.head`; `src/read-chain.ts:23-25` evaluates the head template against any entry and answers
    with distinct messages. No field values leak.
- **S9. Test hooks driven by environment variables in production code. VERIFIED, low.**
  - `src/store/sqlite-writer.ts:23-28` (`PHI_SPACES_WRITER_PAUSE`), `agent/src/durable-worker.ts:232-233`
    (`PHI_TEST_MODEL_CRASH_BEFORE_ANSWER`).
- **S10. The dashboard's HTTP server has no client cap. SUSPECTED.**
  - `src/dashboard.ts:431-437`. An app added without a known id shows its entries (`src/dashboard.ts:65`, `:457`).
- **Found sound:** the eval worker (static source), SQL (all values bound), the dashboard's static handler, ssh spawns,
  the mutual-TLS services, randomness of tokens and challenges, the replica transport's signature
  (`src/replica-transport.ts:48-53`), the generation HMAC compare, frame size limits.

### Optimization

- **O1. Each call's text is parsed up to 8 times on a federation host. VERIFIED.** `src/runtime.ts:181` →
  `rotation.ts:57` → `enroll.ts:232` → `supervisor.ts:159` → `auth.ts:130` → `runtime.ts:109` → `runtime.ts:103` →
  `service.ts:195`. `src/auth.ts:139` also round-trips every reply through parse and stringify.
- **O2. `FrameReader` concatenates the whole buffer per chunk. VERIFIED.** `src/socket.ts:28`. Harmless at 256 KiB;
  spaces-files and codemode-forum use frames of about 22 MiB, which is 3 to 4 GiB of copying per frame. Same shape at
  `src/ws.ts:124`.
- **O3. `core.write` serializes an entry's fields about ten times. VERIFIED.** `src/core.ts:673-697`. Every write also
  pays `overheadBytes` over all waiters and registrations (`:270-272`, `:315-335`).
- **O4. `readChain` is quadratic and indexes the whole Space per page. VERIFIED.** `src/read-chain.ts:28`, `:39-40`.
- **O5. Merge-type reads load and compare everything. VERIFIED.** `src/service.ts:525`, `:545`, `:504`. Side effect:
  `readAll` returns the first 100 with `next: null` (`:528`), so matches beyond 100 cannot be reached.
- **O6. Linear scans per call. VERIFIED.** `src/client.ts:165` (a `unique` write scans all entries);
  `src/core.ts:1054-1067`, `:1079` (lease lookup and renew walk the Space).
- **O7. Waiting calls poll with a commit every 50 ms by default. VERIFIED (code).** `src/service.ts:29`, `:580-587`.
  `wakeOnCommit` exists but is off (`:89-94`).
- **O8. SQLite details. VERIFIED, minor.** `src/store/sqlite.ts:128,134` (statements prepared per load), `:252`,
  `:185`, `:314`.
- **O9. Reply and call text measured repeatedly. VERIFIED, minor.** `src/service.ts:192`, `:196`, `:269`, `:199`.

### Duplicate code

- **D1. Wrapper skeleton, six copies.** `src/auth.ts:128-134`, `enroll.ts:230-236`, `supervisor.ts:157-161`,
  `rotation.ts:55-59`, `runtime.ts:109`, `:180-185`. One shared parsed-call pipeline would also remove O1.
- **D2. Mutual-TLS line-JSON server and client, twice.** `src/netcup-fencing.ts:150-193`, `src/tls-register.ts:12-44`.
- **D3. ssh forced-command client, three times.** `src/fencing.ts:9-20`, `ssh-recovery.ts:5-16`, `ssh-register.ts:8-24`.
- **[FIXED 2026-12-01: `signatureOf` now lives in `auth.ts` (re-exported by `grants.ts`) and is used at all 13 sites; the domain-tag `bytes()` helpers stay, each has its own tag]** **D4. Signature envelope.** `signatureOf` exists (`src/grants.ts:74`); its body is inlined at 13 sites: `grants.ts:40`,
  `recovery-service.ts:52`, `replica-transport.ts:21`, `delegation.ts:178,201,211`, `workers.ts:61`,
  `control-host-change.ts:24`, `recovery.ts:44`, `replica-notice.ts:45`, `federation-policy.ts:76`, `remote.ts:244,272`.
  The domain-tag `bytes()` helper is redefined in six files.
- **D5. Write-step validation twice in one file.** `src/service.ts:323-329`, `:398-403`.
- **[PARTLY FIXED 2026-12-01: `keyFingerprint` in `keys.ts`, `privateSocketDir` and `bareIp` in `socket.ts`; the request races, tmp writes and `digestJson` aliases stay]** **D6. Small repeats.** Key fingerprint (`enroll.ts:67`, `keys.ts:29`); private socket directory check
  (`register-service.ts:10-12`, `recovery-service.ts:19-21`); request-with-timeout race in four files;
  tmp-write-then-rename in three; `::ffff:` stripping in three; local aliases of `digestJson` in six.

### Dead code

Method: every export of `src/` and `agent/src/` counted by whole word across the repository. Common names can hide a
dead export, so these lists are lower bounds.

- **No reference outside the defining file:** `src/supervisor.ts:24-25` `COMMAND_KINDS`, `CommandKind` (also stale: three
  kinds listed, the supervisor accepts more); `agent/src/dialogue-window.ts` `DIALOGUE_WINDOW`;
  `src/dashboard/components.js` `LIVE_CHARTS`.
- **The `export` is dead, the code is not:** `shownFields`, `AppSource`, `AppSpace`, `AppPoint`, `DashboardOptions`,
  `assertPlainJson`, `memoryFenceState`, `byCodeUnits`, `ContextKey`, `PhiSpacesOptions`, `RunGateRec`, `FanoutJob`,
  `RegRec`, `WaiterRec`, `EntrySnapshotTransfersState`, `ServiceHost`, `ServiceOptions`, `DraftPart`, `PutDoc`,
  `JsonValue`, `Collected`, `DEFAULT_MEMORY_BUDGET`, `WsOptions`, `StandaloneOptions`.
- **Used only by tests:** `formatStatus`, `formatWidget`, `watchLive` (meter.ts); `withContextValue`, `withAbortSignal`;
  `memberTransitionStep`; `verifyWorkers`; `authorityTransitionBytes`; `syncStores`; `positionsOf`; `toError`
  (remote.ts); `parseApps`, `loadApps`, `groupSpaces` (dashboard.ts); `openDurableSqliteDatabase`,
  `durableJsonlFileSystem` (agent/src/storage.ts).
- **Scripts named only in docs:** `scripts/capacity-probe.ts`, `scripts/endurance-probe.ts`, `scripts/netcup-login.py`.

## 1.2 Core Rust, first pass

`cargo clippy --all-targets --offline` is clean. No `unsafe` in the workspace. Paths are under `spaces/rust/`.

Read in full: phi-json, phi-wire `lib.rs`; phi-store `store.rs`, `host.rs`, `files.rs`, `writer.rs`, `ledger.rs`,
`disk.rs`, `ops.rs`; phi-host `gate.rs`, `auth.rs`, `tls.rs`, `grants.rs`, `remote.rs`, `replica_transport.rs`,
`control.rs`, `register.rs`, `rotation.rs`, `recovery_rpc.rs`; phi-space-server `main.rs`; phi-space-host `lib.rs`.

### Security

- **[FIXED 2026-11-30]** **S1. Quadratic JSON object construction blocks the owner thread. VERIFIED, measured, re-read. High.**
  - `phi-json/src/lib.rs:59-72` (`Object::insert`) and `:81-83` (`reindex`): a new array-index key that does not land at
    the end inserts in the middle and rebuilds the whole key index, cloning every key.
  - Measured (release build): `{"a":0,"10000":0,"10001":0,…}`, 262,007 bytes, 26,201 keys: 58.6 s. Descending index
    keys, same size: 72.1 s. The same size with other keys: 9.6 ms.
  - Reach: `phi-wire/src/lib.rs:635`, `:638` parse every frame before identity, rate limit or method checks, on the one
    thread that owns the store. Nothing else runs meanwhile.
  - Who: any client of a `--listen` endpoint, and any overlay peer the gate admits, `unpaired` and `observer` included.
  - Also: the replica listener parses 1 MiB frames before the signature check (`phi-host/src/replica_transport.rs:132`);
    a stored entry of this shape is parsed again at every store open (`phi-store/src/ledger.rs:136`).
  - V8 handles index keys in near-linear time, so this is on the Rust side only.
- **S2. Two low-privilege overlay peers fill the connection table. VERIFIED (code). Medium.**
  `phi-wire/src/lib.rs:176` (64 per hub) against `phi-host/src/gate.rs:239`, `:327` (32 per peer).
- **S3. Slot exhaustion on the TLS register without a certificate. VERIFIED (code).**
  `phi-host/src/register.rs:368-375`, `:335` (4 s handshake timeout). About 16 bare TCP connects a second hold all 64
  slots. Not checked: which networks reach the register.
- **S4. The main store file is created without a mode. VERIFIED (code), re-read.** `phi-store/src/files.rs:60-69`.
  The sync journal, the register and the socket do set modes.
- **S5. The gate's token bucket never forgets an address. SUSPECTED, low.** `phi-host/src/gate.rs:251`, `:288-299`.
- **S6. `run_ssh` can block the reactor thread. SUSPECTED, low.** `phi-host/src/recovery_rpc.rs:262-292`.
- **S7. The register's access-control files skip the private-file check. SUSPECTED, low.**
  `phi-space-server/src/register.rs:13`, `:19`.
- **Found sound:** TLS verification, SQL placeholders, frame length bounds before allocation, `verify_strict`,
  single-use challenges (`auth.rs:218-232`), replica transport replay protection, recovery RPC replays, the control-space
  rule for alias and id, snapshot reference names.

### Optimization

- **O1. The cached maximum order is recomputed on every commit. VERIFIED, re-read.** `phi-store/src/host.rs:417`,
  `:442`: `unwrap_or` evaluates its argument always. TypeScript caches this (`src/store/parts.ts:110-113`). Fix:
  `unwrap_or_else`.
- **O2. The whole `stream.log` order map is cloned per commit. VERIFIED.** `phi-store/src/host.rs:402`, `:441`.
- **O3. A write clones the entry's fields twice to count bytes. VERIFIED.** `phi-core/src/space.rs:2704`, `:1884`.
- **O4. Work in the size of the head per commit and per write. VERIFIED path.** `phi-core/src/space.rs:491`,
  `:1903`, `:869-897`; `phi-store/src/host.rs:541`.
- **O5. `stats` copies every entry to count bytes. VERIFIED.** `phi-core/src/space.rs:844-850`. Dashboards poll it.
- **O6. Network round trips per frame at the gate. VERIFIED path, weight SUSPECTED.** `phi-host/src/gate.rs:658-689`,
  `remote.rs:172-180` (one `keyLookup` per wanted key every time), `register.rs:259` (TLS connector rebuilt per call).
- **O7. The supervisor ticks after every commit of the host's main store. SUSPECTED.** `phi-host/src/gate.rs:465-482`,
  `control.rs:463-484`.
- **O8. Rotation preview clones the control Space state.** `phi-host/src/rotation.rs:166`. Rare.

### Duplicate code

- **D1. Frame codec written five times**, with differing limit comparisons: `phi-wire/src/lib.rs:348-365`, `:619-633`;
  `phi-wire/src/texts.rs:116-124`; `phi-host/src/replica_transport.rs:218-237`, `:296-310`;
  `phi-spaces-client/src/socket.rs:128-153`; `phi-space-host/src/testing.rs:52`.
- **D2. Reply envelope unwrap.** `phi-host/src/register.rs:267-271`, `:417-422`, `:461-466`; `remote.rs:31-36`;
  `recovery_rpc.rs:216-222`.
- **D3. Error-reply builders.** `phi-host/src/control.rs:211-212`, `auth.rs:172-175`, `phi-service/src/lib.rs:324`,
  `recovery_rpc.rs:121`, plus inline copies.
- **D4. "Resolve, bind, connect" three times.** `phi-host/src/remote.rs:54-60`, `replica_transport.rs:201-208`,
  `phi-spaces-client/src/socket.rs:244-245`.
- **[FIXED 2026-12-01: `phi_json::safe_integer_of` and `non_negative_safe`; `delegation.rs` `positive` stays (another test)]** **D5. Safe-integer checks redeclared** beside `phi_json::safe_integer`: `phi-host/src/register.rs:19,38`,
  `recovery_rpc.rs:98`, `delegation.rs:24`, `phi-service/src/entry.rs:69-71`, `phi-store/src/sync.rs:55,137`,
  `sync_store.rs:152,237`.
- **D6. One-line JSON accessors per module.** `recovery_controller.rs:17`, `control_recovery.rs:22`,
  `replica_control.rs:12`, `membership.rs:21`, `phi-core/src/run_gates.rs:15`, `replica_transport.rs:69`,
  `data_admin.rs:275`.
- **D7. Wall clock in five places.** `phi-json/src/lib.rs:405`, `phi-service/src/lib.rs:213`,
  `phi-space-server/src/member.rs:220`, `hooks.rs:129`, `replica_tool.rs:20`.
- **D8. Small.** Hex (`replica_transport.rs:73`); IPv4-mapped normalisation (`gate.rs:32`, `:396`,
  `replica_transport.rs:286`); two randomness sources (`phi-store/src/store.rs:24` opens `/dev/urandom` per call).

### Dead code

- Nothing is entirely unreferenced. Every Cargo dependency is used.
- **Used only by tests or the test driver:** the snapshot and erasure API of `EntryReplication`
  (`phi-service/src/entry.rs:1122`, `:1276`, `:1301`, `:1326`, `:1367`, `:1376`, `:1450`, `:1538`, `:1543`, `:1568`,
  `:436`); `phi-host/src/replica_transitions.rs:113`, `:124`; `control_host_change.rs:68`; `phi-store/src/sync.rs:433`,
  `sync_store.rs:134`, `primary.rs:73`, `ledger.rs:190`; `phi-core/src/admin.rs:178`;
  `phi-spaces-client/src/remote.rs:462`, `:267`.
- **Test surface in the production binary:** `phi-space-server/src/hooks.rs` (`--test-hooks`), the only user of that
  crate's `ed25519-dalek`.


## 1.3 Second pass: Core TypeScript: federation, routing, runs, lifecycle

Re-read by a second reader: the lifecycle guard (`spaces/src/space-lifecycle.ts:66-68`, Rust `spaces/rust/phi-host/src/space_lifecycle.rs:185`) and the run command cap (`spaces/src/run-controller.ts:124`).

Scope: the 25 files named in the brief under `spaces/src`. Labels: VERIFIED = code path read end to end (one item was also run in memory); SUSPECTED = part of the path not read, stated in the bullet. "Rust:" says what the counterpart in `spaces/rust/phi-host/src` does; it was grepped and read around the hit, not audited.

### Security

Ranked by severity. Nothing found lets a Member act as Root or lets a caller widen the Root's authority: the delegation check binds router connection, router key, supervisor lease, audience, operation, argument hash, epochs and the original grant (`spaces/src/delegation.ts:295-427`), and the Root grants only its own peer namespace (`spaces/src/configured-root.ts:80`).

- **Lifecycle guard bypass: the default Space can be archived, purged and "deleted" through a prototype name (TS only).** VERIFIED, run in memory with `spaceId` `constructor`, `__proto__` and `toString`.
  - `spaces/src/space-lifecycle.ts:66`, `:104`, `:119` read `r.spaces[q.spaceId]` on a plain object. For `constructor` the result is a function: it passes `!info || info.deletedAt` and the "default and control Space have no lifecycle" check at `:68` and `:106`, because `info.spaceId` and `info.alias` are `undefined`.
  - `spaceDoc(tx, undefined, now)` at `:69`, `:107`, `:121` then opens the default Space (`spaces/src/spaces.ts:68`).
  - Observed: `archive` returned `state: "archived"` and the default Space refused writes; `purgeArchived` removed its entry; `delete` returned `deleted` and wrote a junk registry row `spaces["undefined"]` (`:86`). `exportSpaceEntries("constructor")` returns the default Space's entries by the same path.
  - Attacker input: `spaceId` of an `archiveSpace`/`deleteSpace` admin command (`:158` passes `String(a.spaceId)` into the signed instruction), or a direct `purgeArchived`/`exportSpaceEntries` call (used by `help-site/server/admin/admin-controller.ts`). Precondition: admin role. Gain: stop or empty the default Space of a host, which the guard is there to prevent.
  - This is the first pass's `resolveSpaceId` finding made worse. Rust: not affected, `spaces/rust/phi-host/src/space_lifecycle.rs:185` looks up own keys only. The two runtimes therefore differ here.

- **Command histories are capped and never pruned; when full, the function is gone for good, including stopping a run.** VERIFIED (no `delete` of these maps anywhere in `spaces/src`).
  - **[FIXED 2026-11-30]** Runs: 256 commands per run; the check at `spaces/src/run-controller.ts:124` also covers `stop`, `:151` reconcile, `:178` resolve. Each due schedule uses one slot (`:353`), so a run with a daily pause and resume window can no longer be paused, stopped or reconciled after about 128 days.
  - Workers: 1024 commands in total (`spaces/src/workers.ts:49`); afterwards `setWorkers` fails, also with count 0. `startWorkers` of a deployment uses one slot per worker (`spaces/src/deployment.ts:231`).
  - Membership: 64 operations per control Space (`spaces/src/membership.ts:395`) and 128 steps per Member (`:154`); every policy push to every Member is a step (`:514`, `:589`). Afterwards no Member can be added, drained or removed.
  - Space lifecycle: 4096 commands per host, and every purge batch is one (`spaces/src/space-lifecycle.ts:54`, `:103`). Data admin: 128 per Space (`spaces/src/data-admin.ts:61`, `:72`).
  - Precondition: admin commands, or simply time. Gain: none for an attacker; it is a safety problem (a run that cannot be stopped). Rust: same limits (`run_controller.rs:290,344,392`, `workers.rs:141`, `membership.rs:372`, `membership_control.rs:203`, `space_lifecycle.rs:119`).

- **`rootReadAll` and `rootCount` buffer whole Member Spaces in the Root.** VERIFIED for TS.
  - `spaces/src/federation-rpc.ts:217-226` follows every page with no cap; `spaces/src/federated-space.ts:479-489` concatenates all Members; `count` reads all entries only to return their number (`:504-508`).
  - Attacker input: a broad or empty template in `rootReadAll`/`rootCount` (`spaces/src/root-wire.ts:29-30`). Precondition: a caller that proved the Root peer's host key (`spaces/src/runtime.ts:170`), i.e. any agent hosted there. Gain: memory exhaustion of the control host process.
  - Rust: `read_all` exists in `federated_space.rs`; its paging was not read (SUSPECTED the same).

- **`rootResume` is not bound to the caller's principal.** VERIFIED.
  - Every other Root call hashes the principal into the operation (`spaces/src/federated-space.ts:217`); `resume(id)` at `:660-667` loads any operation by ID and returns its stored result or drives it on (`spaces/src/root-wire.ts:28`).
  - Attacker input: the operation ID of another agent. Precondition: same as above. Gain: the result (e.g. a taken entry) of another hosted agent's operation. Limited, because `agentId` is self-declared (`spaces/src/root-wire.ts:16`), so the Root does not separate its agents anyway.
  - Related: an agent may name itself `root-status` or `root-admin` and then shares the principal of the Root's own lines (`spaces/src/configured-root.ts:100`, `:117`, `:127`).
  - Rust: same (`root.rs:1026`, `federated_space.rs:913`).

- **Signed lifecycle and membership instructions have no expiry and no incarnation binding; refused ones stay valid.** VERIFIED for the code; an attack needs a captured instruction.
  - `SpaceLifecycleInstruction` (`spaces/src/space-lifecycle.ts:129`) and `MembershipInstruction` (`spaces/src/membership.ts:36-42`) carry only IDs. Replay protection is the journal of applied commands, written only on success (`space-lifecycle.ts:90`, `membership.ts:296`). A refused `delete` ("archive first") or `freeze` ("still has entries") can be delivered again later and then takes effect.
  - `expectedAdmissionVersion` is checked by the Member (`membership.ts:160`) but the controller never sets it (`:352-359`).
  - Delivery is open to every proven peer with role router, host or admin, not only the control peer (`spaces/src/runtime.ts:105`). Instructions travel only inside the overlay, so the holder is the control host or the target host.
  - Gain: a Space deleted or archived, or a Member drained or frozen, at a time the admin did not intend; also after a restore that rolled the journals back.
  - Run gate instructions: only `recover` expires (`spaces/src/run-member.ts:65`). The other kinds rely on the gate's revisions in `core.applyRunGate`, which was not read (SUSPECTED fine).
  - Rust: same, `expiresAt` appears only in `run_member.rs:93`.

- **`WorkerSupervisor.acceptControlIdentity` does not pin the identity it is given.** VERIFIED logic; TS only, and nothing calls it.
  - It sets `generation = 0` (`spaces/src/workers.ts:133-135`); `reconcile` then sees `known === false` and skips the identity comparison (`:120-124`), so the next signed list of any incarnation is accepted, including a replayed list from before the restore.
  - The "blocked" message tells operators to call exactly this method (`:121`). Rust: no counterpart.

- **Command IDs named like `Object.prototype` members are refused with a wrong reason, and TS and Rust differ.** VERIFIED for the lookups.
  - `spaces/src/run-controller.ts:115`, `:143`, `:171`; `spaces/src/workers.ts:44-46`; `spaces/src/space-lifecycle.ts:52`, `:101`; `spaces/src/deployment.ts:115` index stored maps with IDs whose regex allows `constructor`, `toString`, `valueOf`. TS answers "command ID was used for another …".
  - Rust mirrors this in `run_controller.rs:23` and `data_admin.rs:16`, but not in `workers.rs:119` or `space_lifecycle.rs:112`, where such an ID is accepted. The byte-for-byte claim does not hold there.
  - `spaces/src/run-controller.ts:367`: `exporters?.[spec.kind]` with kind `constructor` or `toString` calls an inherited function and ends in a `TypeError`, which is not a refusal class (`:406`). Whether the supervisor then retries forever was not checked (SUSPECTED).

- **A control transition while a profile transition is open stops the control host from starting.** SUSPECTED (the transition tools were not read).
  - `alignControlReplicaIn` calls `applyFederationPolicyIn`, which throws while a profile transition is open (`spaces/src/federation-policy.ts:95-96`, `:129`); it runs at start before anything serves (`spaces/src/configured-runtime.ts:117`).
  - The guard meant for this, `controlAlignmentBlocker` (`federation-policy.ts:136`), has no caller. Rust: `phi-space-server/src/control_host.rs:92` exits the process on that error.

Checked and found sound: domain separation (every signed kind has its own `phi-spaces/<kind>/v1\n` prefix); lease and delegation lifetime with clock margin (`delegation.ts:263-269`); epoch regress inside the commit (`:419-421`, `:445-451`); key state on every delegated call (`:302-306`, `:408-410`); Root admin context (`configured-root.ts:99`); worker lists bound to host, authority and generation (`workers.ts:113-124`); attacker strings as Member names in `rootBegin` (refused at `federated-space.ts:273-279` when `controlSpaceId` is set, which the controller always does).

### Optimization

- **TS Root: every authority check reads the external register again.** VERIFIED for TS.
  - `assertRoot` (`spaces/src/configured-root.ts:56-74`) does a register read (a fresh TLS connection per batch, `spaces/src/tls-register.ts:23`, or an ssh process), a local register read, a control snapshot and one directory lookup per Member and replica (`:72`).
  - It runs from the journal guard (`spaces/src/federation-controller.ts:54-58`), from every `policy.state()` (`spaces/src/federation-policy.ts:46`), every grant (`configured-root.ts:80`) and every lease (`:89`). By my count a single routed write calls it about 25 to 30 times.
  - Rust differs: `root.rs:282` uses `guard.assert_active()` from `boot.rs:232`, which reads a cached view; what refreshes it was not read.

- **Root, per routed step: three copies of the routing state, a new `RemoteSpace` with its own proof, a fresh grant and an extra round trip.** VERIFIED, except whether a proof is reused per transport (`remote.ts` not read).
  - `invoke` calls `bound`, `member` and `remote`, each with `state()` = authority check + snapshot + deep copy of the policy, up to 64 KiB (`spaces/src/federation-rpc.ts:41`, `:33`, `:64`, `:139-141`).
  - `remote()` builds a new `RemoteSpace` and authenticates on every call (`:67-96`); `step()` builds another one only to fetch a generation (`:111`).
  - Grants are valid for 60 s but requested per call (`:74`), each a signature at the control host.

- **Member, per delegated call: three control round trips and a write commit even when nothing changes.** VERIFIED for TS.
  - Two key lookups (`spaces/src/delegation.ts:302`, `:408`) are network calls on a Member (`spaces/src/configured-runtime.ts:125`); `policy()` fetches and verifies the signed policy each time (`configured-runtime.ts:132`, `delegation.ts:396`).
  - The control host signs the whole policy on every such request (`spaces/src/federation-policy.ts:67-78`); the signature could be kept per `policyVersion`.
  - `check()` always commits `DelegationEpochs` and runs `fencePending`, which opens the Space document and walks all waiters (`delegation.ts:417-426`, `:93-111`). A snapshot comparison first would skip the commit in the normal case; `checkTx` (`:445`) already protects the deciding commit.
  - `listSpaces` plus `snapshotSpace` read the registry three times per call (`:314-319`).
  - Rust: the same RPCs exist (`remote.rs:151`, `:176`); caching not checked.

- **Root journal capacity is 16 operations per partition for its lifetime.** VERIFIED; documented as a design choice (`docs/api.en.md:445-450`), listed for its consequence.
  - `spaces/src/federated-space.ts:281` refuses the 17th operation of a partition and nothing removes operations; the router journal holds 128 commands (`spaces/src/router.ts:280-283`). With the default `journalPartitions: 1` a Root serves 16 composite operations in total, with 1024 partitions at most 16384, and a partition fills by hash, so the first refusal comes much earlier. Rust: same (`federated_space.rs:320`, `router.rs:363`).

- **Parent journal is serialized several times per change.** VERIFIED. `verifyParentJournal` stringifies every operation (up to 16 × 128 KiB), twice per `change` (`spaces/src/federated-space.ts:147-149`, `:156-160`), plus the whole document at `:150`; `get` verifies again on every read (`:207`). One routed write runs `change` about four times.

- **Routing math recomputed per call.** VERIFIED.
  - `hrw` hashes inside the sort comparator: two SHA-256 over canonical JSON per comparison instead of one per Member (`spaces/src/routing-semantics.ts:93-100`).
  - `searchMembers` calls the recursive `declaredSupertypes` for every rule on every read or take (`:338-339`, `:255-265`); `assertMemberWrite` does it per write on the Member, with two `canonicalJson` calls (`spaces/src/member-admission.ts:57-59`). The result depends only on the policy version.

- **Race events are acknowledged one RPC per event.** VERIFIED. `spaces/src/federated-space.ts:584` acks inside the loop; the ack is "up to" (`spaces/src/rpc-domain.ts:83-90`), so one per page is enough.

- **Sequential awaits that are independent per Member.** VERIFIED. `readAll` snapshots (`spaces/src/federated-space.ts:481-489`), status probes with a commit each (`spaces/src/capability-directory.ts:37-52`), epoch notices (`spaces/src/configured-root.ts:117-118`), policy pushes (`spaces/src/membership.ts:512-514`, `:587-589`), host status in `plan` (`spaces/src/deployment.ts:128-133`). One hanging Member delays all others.

- **RunController reads through write commits and keeps all runs in one document.** VERIFIED for the calls; SUSPECTED that the store rewrites the whole document per commit (store not read).
  - `status`, `list`, `pending`, `preview` and several steps of `advance` use `host.commit` for reads (`spaces/src/run-controller.ts:83-85`, `:234`, `:271`, `:274`, `:296`, `:319`, `:324`); `advance` commits three times per Member per pass.
  - `RunJournal` is a single document for up to 1024 runs with 16 KiB config each (`:34`, `:42`). The same holds for `WorkerJournal`, `SpaceLifecycleJournal` (4096 results) and `DeploymentState` (full configs).

- **Background service defaults.** VERIFIED for `index.ts`. With `watchDebounceMs` 0 (default) every commit of a Space causes a settle commit (`spaces/src/index.ts:252-254`), and every delivery trigger takes two snapshots (`:92`, `:305`). All applications pass a debounce; whether the standalone server does was not checked.

- **Recovery and admin paths.** VERIFIED, low weight.
  - `memberTransitionStep` sums all entry sizes on every step, one step per commit (`spaces/src/member-transition.ts:28`, `:37`, `:42`, `:47`).
  - `eraseBatch` rebuilds the owner's entry-ID set on every batch (`spaces/src/data-admin.ts:98`) and removes entries by `splice` one at a time (`:159`).

- Small: `readAll` uses `Date.now()` where the rest of the class uses the injected clock (`spaces/src/federated-space.ts:476`, `:498`, `:501`).

### Duplicate code

- **Which Member owns an entry** is implemented three times: `spaces/src/routing-semantics.ts:291-303` (`writeMember`), `spaces/src/member-admission.ts:61-74`, `spaces/src/membership.ts:450-460`. VERIFIED.
- **Remote run Member**: `spaces/src/configured-root.ts:131-138` repeats `remoteRunMember` (`spaces/src/run-member.ts:89-101`), including the ACK check and the recover instruction; the exported function is then used only by tests. VERIFIED.
- **Policy with stock rules** is built twice in one function: `spaces/src/membership.ts:432-447` and `:479-494`. VERIFIED.
- **Two ID rule families**: the 128-character regex with the prototype-name exclusion (`spaces/src/router.ts:101-105`, `spaces/src/federated-space.ts:166`, `:214-216`, `spaces/src/membership.ts:381-384`, `spaces/src/data-admin.ts:28`) and the 96-character `ID` without it (`spaces/src/run-controller.ts:43`, `spaces/src/workers.ts:20`, `spaces/src/space-lifecycle.ts:24`, `spaces/src/deployment.ts:27`). The second family is where the security findings above come from. VERIFIED.
- **Idempotent command journal** (look up by ID, compare hash, check the cap, store): `spaces/src/workers.ts:44-52`, `spaces/src/space-lifecycle.ts:52-54`, `:101-103`, `spaces/src/run-controller.ts:115-116`, `:143`, `:171`, `spaces/src/data-admin.ts:59-61`, `:70-72`, `spaces/src/membership.ts:149-155`, `:387-396`. VERIFIED.
- **Refusal to failed result** wrapper: `spaces/src/run-controller.ts:406`, `spaces/src/workers.ts:213`, `spaces/src/deployment.ts:250`; `spaces/src/space-lifecycle.ts:165` does the same by matching message text. VERIFIED.
- **Timer loop** (`stopped`, `timer`, `active`, re-arm after the pass): `spaces/src/capability-directory.ts:54-58`, `spaces/src/workers.ts:199-204`, `spaces/src/alerts.ts:48-62`, `spaces/src/configured-root.ts:120`, `spaces/src/configured-runtime.ts:158-160`, `:185-192`, `:219-225`. VERIFIED.
- **Boot-state checks**: five closures reading `boot:<hostId>` with small variations at `spaces/src/configured-runtime.ts:134`, `:135`, `:148`, `:171`, `:189`; register endpoint selection twice at `:84-85` and `:245-246`. VERIFIED.
- **`RemoteSpace` to a Member** with grant and delegation providers: `spaces/src/federation-rpc.ts:67-94`, `spaces/src/federation-controller.ts:125-132`, `spaces/src/configured-root.ts:101`, `:117`, `:127`. VERIFIED.
- **Child state handling** in `decide` and `progressRace`: `spaces/src/federated-space.ts:366-372` and `:590-596`, `:383-392` and `:600-609`. VERIFIED.
- **[FIXED 2026-12-01: `registeredId` in `index.ts`]** **Space ID resolution** in `snapshotOf` and `watchOf` (`spaces/src/index.ts:182-185`, `:189-192`), a third copy of `resolveSpaceId`. VERIFIED.
- **Control epoch expression** `controlEpoch?.() ?? s.primaryEpoch ?? 1`: `spaces/src/delegation.ts:139`, `:163`, `:192`, `spaces/src/federation-controller.ts:70`. VERIFIED.
- **Budget expression** in `spaces/src/member-transition.ts:28`, `:37`, `:42`, `:47`. VERIFIED.

### Dead code

Never referenced (rg over all `.ts`, `.tsx`, `.mjs`, `.js` in the repository, without `node_modules` and build output):

- `controlAlignmentBlocker`, `spaces/src/federation-policy.ts:136`: only its definition, the re-export in `spaces/src/index.ts:360` and the API doc. The test-bed host repeats the check by hand (`spaces/test/testbed/federation-host.ts:101`). VERIFIED.
- `WorkerSupervisor.acceptControlIdentity`, `spaces/src/workers.ts:133`: no caller, not even a test. VERIFIED.
- `MemberStatusDirectory.start`, `spaces/src/capability-directory.ts:54`: no caller; the Root runs its own heartbeat (`spaces/src/configured-root.ts:120`). VERIFIED.
- `permitRoutedWrite(s, true)` at `spaces/src/membership.ts:188` has no effect: the following checks run on a spread copy `{...s, …}` (`:191`), and the permit is a `WeakMap` keyed by the object (`spaces/src/member-admission.ts:26-27`). VERIFIED.
- Data-restore reconciliation is never wired. `startConfiguredRecovery` takes `reconcileDataRestore` (`spaces/src/configured-recovery.ts:18`, `:22`), but its only caller does not pass it (`spaces/src/configured-runtime.ts:184`). `ControlAckService` therefore always refuses a restore of a routed Member's Space (`spaces/src/control-ack.ts:40`), and `FederatedSpace.reconcileDataRestore` and `RouterController.reconcileDataRestore` run only in tests. Rust: the same refusal without any hook (`control_ack.rs:90-92`); `reconcile_data_restore` is called only from tests. VERIFIED.

Used only by tests, test support or the test bed:

- `remoteRunMember` (`spaces/src/run-member.ts:89`).
- `verifyLifecycle` (`spaces/src/space-lifecycle.ts:134`) and `verifyWorkers` (`spaces/src/workers.ts:24`) outside their own files; `signLifecycle` outside its own file.
- `syncStores` (`spaces/src/configured-runtime.ts:66`) and `memberTransitionStep` (`spaces/src/member-transition.ts:17`) outside their own files.
- `startConfiguredFederation` and `startQuarantineReplicas` (`spaces/src/configured-runtime.ts:78`, `:242`): tests and `spaces/test/testbed/*` hosts only, as expected with Rust in production.
- `RouterController.review` (`spaces/src/router.ts:527`) and `RouterController.ingest` (`:300`); `DataAdminController.startDeletion`/`advanceDeletion` outside their own file.
- Exports `DelegationEpochs`, `RecoveryReceipts`, `RunJournal`, `WorkerJournal`, `RunBusy`.

Used only by the help-site corpus generator (`help-site/scripts/corpus-workflows-and-api.ts`) besides tests: `renewableRouterLease` (`spaces/src/delegation.ts:457`), `startAlertMonitor` and `webhookPublisher` (`spaces/src/alerts.ts:48`, `:65`).

Exported but only used inside their own file: `DEFAULT_ROUTER_LIMITS`, `ROOT_METHODS`, `byCodeUnits`, `SpaceLifecycleJournal`, and the types `RunPin`, `RunPreparer`, `WorkerPin`, `LifecyclePin`, `PlanStep`, `DeploymentPlan`, `DeploymentPorts`, `ControlAck`, `MemberAuthorityAck`, `MemberTransitionOptions`, `SignedDelegation`, `FederationCompletionProfile`, `CommandState`, `RouterCommandSpec`. They are public API, so this is a note, not a removal list.

### Not read

- All 25 files were read in full.
- `docs/federation-plan-v3.en.md`: headings and sections 4.3 and 4.4 only.
- Outside the scope and only read where a finding needed it: `spaces/src/runtime.ts:96-190`, `spaces/src/spaces.ts:55-134`, the signature helpers in `spaces/src/grants.ts:74-80`, a few lines of `spaces/src/remote.ts` and `spaces/src/tls-register.ts`.
- Not read: `core.applyRunGate` (revision rules of run gates), `spaces/src/service.ts` (how thrown `TypeError`s from `rpcDomain` are answered), `spaces/src/supervisor.ts` (retry on unexpected errors), `spaces/src/profile-transition.ts`, `spaces/src/root-erasure.ts`, `spaces/src/federation-references.ts`.
- Rust: counterparts were grepped and read around the hits for each security finding; no Rust file was read in full.
- One read-only probe was run in memory: `/tmp/claude-1000/-media-data-programming-phi-spaces/96f4d6a5-f945-4387-9737-91355a4f1a7a/scratchpad/audit2/probe-lifecycle.ts`.

## 1.4 Second pass: Core TypeScript: replication, recovery, erasure, store

Re-read by a second reader: S1 (`spaces/src/entry-replication.ts:220`, `:240`) and S3 (`spaces/src/control-host-change.ts:64-74`).

Scope: `spaces/src/entry-replication*.ts`, `primary-sync.ts`, `replica-control.ts`, `replica-notice.ts`, `sync-spaces.ts`, `store/{sync-store,sync-sqlite,draft,parts,host,disk-map,erasure-own}.ts`, `control-host-change.ts`, `control-recovery.ts`, `recovery.ts`, `recovery-controller.ts`, `recovery-only.ts`, `restore.ts`, `boot.ts`, all `*erasure*` files, `profile-*.ts`. Read-only; nothing in the repository was changed. Two findings were reproduced with a small in-memory script (`scratchpad/audit2/seq.ts`). Rust counterparts were grepped, not read in full.

### Security

Ranked by severity.

- **S1. One entry replica can stop another replica's local writes for good (VERIFIED, reproduced).** `spaces/src/entry-replication.ts:150` (`validateEvent`) accepts a change for any configured origin, whoever sent it; `:220` and `:421` then raise the receiver's own counter with `s.seq=Math.max(s.seq,event.seq)` when the change names the receiver as origin; `:240` refuses every later local write once `seq+1` is not a safe integer.
  - Attacker input: one change `{originReplicaId: <victim>, incarnation: <victim's>, seq: 9007199254740991, clock: now+30 s, ...}` in a stream page or `importChanges`.
  - Precondition: being a pinned entry-replication peer (a member replica). `authorize` is a no-op in `spaces/src/configured-runtime.ts:170`.
  - Gain: the victim answers every local `mutate` with "origin sequence exhausted" until it gets a new incarnation; the forged change also spreads to the other replicas.
  - Reproduced: after the import, `mutate` failed with exactly that message.
  - Rust: same logic, `spaces/rust/phi-service/src/entry.rs:765`, `:1418` (max) and `:957` (exhausted).

- **S2. Entry changes carry no proof of origin, so any replica can write or erase as anyone (VERIFIED, reproduced; the file header calls the substrate "trusted").** `spaces/src/entry-replication.ts:129-154`: a change is checked for shape, member origin, clock bound (+60 s) and argument hash only. `owner` is free text, and an `erase` (`:131`) needs no admin proof.
  - Attacker input: a change with another member's `originReplicaId`, or `{kind:'erase', principal: <any>, owner: <any>}`.
  - Precondition: a pinned replica peer.
  - Gain: (a) redact every earlier change of any principal on all replicas (`applyErasures`, `:174`); reproduced, the victim's entry disappeared from `read()`. (b) Occupy another origin's next sequence number, so the real change later fails with "immutable change ID reused" (`:197`) and that page can never be imported: replication from that origin stalls. (c) Win any lww key with a clock up to 60 s ahead.
  - Rust: `entry.rs` mirrors `validateEvent`/`append` (functions at `:600`, `:662`); not read line by line.

- **S3. A control host change can be rolled back to an earlier host (VERIFIED in code; not run).** `spaces/src/control-host-change.ts:64-74` (`followControlHostChange`) installs whatever change the authority record names in `hostChange`, if the signature of the pinned recovery admin is valid. It compares neither `primaryEpoch` nor any order with the change already installed locally (the installed record at `:73` does not even store the epoch). Old signed changes stay in `hostChanges` for ever (`:55`).
  - Attacker input: set `hostChange`, `hostId` and `supervisorKey` of `authority:<controlSpaceId>` back to an older recorded change.
  - Precondition: write access to the register's authority record, or a register restored from an older backup.
  - Gain: every host follows back to a control host that was promoted away, with its old supervisor key and address.
  - Rust: same checks and same gap, `spaces/rust/phi-host/src/control_host_change.rs:110-132`.

- **S4. The primary/sync journal is never shortened: erased data stays in it, and the Space stops taking writes when it is full (VERIFIED).** `spaces/src/primary-sync.ts:159-161` only inserts into `sync_intents`; no code in the repository deletes from it (rg over TS and Rust). Each entry holds the full rows of its batch.
  - Erasure: `spaces/src/store/erasure-own.ts:9` vacuums the store file only; `journal.sqlite` on primary and standby keeps every erased value. SUSPECTED part: whether a primary/sync Space is ever a participant of the erasure workflow in practice (the drivers live in the test bed).
  - Availability: after `maxHistoryBytes` (64 MiB default, `:102`) every commit is refused with `SyncJournalFull` (`:160`, `spaces/src/store/sync-sqlite.ts:159`). No compaction or re-bootstrap path exists in the package.
  - Rust: same insert-only journal, `spaces/rust/phi-store/src/sync.rs:310-313`.

- **S5. A host can store unlimited notices in the control Space (VERIFIED for the missing bound; impact SUSPECTED).** `spaces/src/replica-notice.ts:124-140`: when the publisher is "bound" (its peer ID equals the issuer, `:128`) the signature is not checked at all, and the notice's `spaceId` is any string up to 128 characters. Old notices are replaced only per `{spaceId, issuer}` (`:135-137`), and each one is written with `core.FOREVER` (`:138`), up to 4 KiB.
  - Attacker input: `publishReplicaNotice` calls with many different `spaceId` values (wired in `spaces/src/runtime.ts:148`).
  - Precondition: an enrolled peer with role `host`.
  - Gain: fills the control Space with permanent entries; the router then verifies each one on every `adoptAll` (`:147`). Not checked: which byte limit of the control Space stops this first and what fails then.
  - Rust: same rule (`p.bound || signed_by_proven`), `spaces/rust/phi-host/src/replica_notice.rs:62-87`.

- **S6. Root erasure keeps an unsalted hash of the erased principal for ever (VERIFIED).** `spaces/src/root-erasure.ts:30` stores `subjectHash=hash(principal)`; it is copied into every erased command and parent (`:52`, `:57`) and stays after `delete op.principal` (`:58`). A principal is `{peerId, agentId?}`, so anyone who can read the Root's documents and knows or guesses the peer ID can confirm which operations belonged to the erased principal. `ErasedEntryDigests` (`:43`) are unsalted hashes of entry IDs and are never retired either. Same pattern, by design, for the lww key in `spaces/src/entry-replication.ts:170` (`keyHash`).
  - Rust: no `subjectHash` found in `spaces/rust/phi-host/src`; root erasure seems to exist in TS only (used by tests and the test bed).

- **S7. A failed replica transition leaves all business writes paused (VERIFIED).** `spaces/src/replica-control.ts:133-138` (`begin`) writes the `started` record before any check. If `promote`, `degradeToSingle` or `setStandby` then throws (wrong expected versions `:193`, `:223`; refused proof; target not empty `:267`), the record stays open and `spaces/src/primary-sync.ts:171` refuses every commit ("replica transition ... in progress"). Nothing in `replica-control.ts` calls `abandonTransition`; in TS only a test and `test/support/journal-driver.ts` do.
  - Who: the operator running the transition tool; no remote attacker. Gain: none, but one mistyped version number stops the Space until someone abandons the ID by hand.
  - Rust: `abandon_transition` exists (`spaces/rust/phi-store/src/sync.rs:433`); not checked whether `replica_tool.rs` calls it on failure (rg found no call there).

- **S8. A notice's standby is not backed by the register (VERIFIED in code; impact SUSPECTED).** `spaces/src/replica-notice.ts:50-55` checks the primary's permit (authority, epoch, version, durability, incarnation). The permit has no standby field, and `:64` does not check the type of `standbyReplica` or `spaceId`. `:85-89` write `standbyReplica` and `recoveryId` from the notice into the routing policy.
  - Attacker: the admitted primary of that Space, signing its own notice. Gain: any value as `standbyReplica` in the Root's policy for its own Member. Not checked: what the router does with that field.
  - Rust: `replica_notice.rs` adopt path not read.

- **S9. Restore trusts the snapshot file as found (VERIFIED).** `spaces/src/recovery-controller.ts:49` and `spaces/src/control-recovery.ts:44` take `snapshotHash` from the file itself at submit; the request (`:14`, `control-recovery.ts:17`) carries only a file name. The hash therefore proves that the file did not change between steps, not that it is the intended backup. The parsed JSON is used as a `SpaceState` without a shape check (`spaces/src/restore.ts:39`, `:61`, `:80`, `:91`).
  - Precondition: write access to the private snapshot directory, or the supervisor key choosing an older file there (`restoreDataSpace` is open to the supervisor role, `spaces/src/recovery-service.ts:17`).
  - Path traversal: checked and sound (`spaces/src/recovery-only.ts:20`, `spaces/src/configured-recovery.ts:26`: basename, pattern, `privateFile`).

- **S10. Journal file gets its mode after it is created (VERIFIED, low).** `spaces/src/primary-sync.ts:105`: `new DatabaseSync(path)` creates the file with the process umask, `chmodSync(path,0o600)` follows. `:104` sets `0o700` on the directory only when it creates it.

Checked and found sound (no finding): every journal entry is bound to configuration (with epoch), revision, previous hash and its own hash (`primary-sync.ts:130-148`), a replayed entry is a no-op and a reordered one is refused (`:153-154`); an old primary cannot seal without an active primary permit in the register (`sync-sqlite.ts:165`, `:175`, `:182`) and its entries are refused by the promoted host; promotion and degrade need a proof that the adapter re-reads live (`replica-control.ts:129-132`, `container-fencing.ts:64`, `netcup-fencing.ts:93`); an authority transition must be the register's current successor (`recovery.ts:61-62`); the erasure floor cannot be lowered (`erasure-register-policy.ts:37-45`).

### Optimization

- **O1. Every entry-replication call rebuilds and re-hashes the whole history (VERIFIED).** `spaces/src/entry-replication.ts:259-274` (`materialize`): a strict copy of the whole state, every snapshot page loaded, and `hash(e)` (canonical JSON + SHA-256) for every event. Used by `mutate` (`:230`), `importIn` (`:248`), `read` (`:292`), `changeForRequest` (`:289`), `changes`, `describeStream`. `append` then adds full passes: maps over all events (`:194`), a sort per origin (`:207`), `applyErasures` (`:221`), `bytes(s)` of the whole state (`:222`); `persistOverlay` (`:279`) serialises every overlay event twice. One write therefore costs several serialisations of up to 16 MiB. The state document has no `parts` (`:58`), so the overlay is presumably also written whole per commit (SUSPECTED: `store/sqlite.ts` not re-read).
- **O2. Snapshot import and maintenance are quadratic (VERIFIED).** `entry-replication.ts:418-419`: each imported page materialises everything, re-reads all pages staged so far and appends them again. `:533-535`: each maintenance step (one page) materialises everything and re-packs all pages. `packSnapshot` (`:372`) serialises the whole page after every added event; `pageAfter` (`:320-326`) already avoids exactly this.
- **O3. The journal scans its whole table on every insert (VERIFIED).** `spaces/src/primary-sync.ts:159` sums the length of all intents per insert; `:161` then drops the cached sum, so `historyBytes` (`:124`, called from `sync-sqlite.ts:159`) sums again on the next commit. Two full scans per commit on the primary, one on the standby. `setStandby`'s catch-up (`replica-control.ts:269-272`) inserts entry by entry, so it is quadratic on the target. Rust: same statement, `spaces/rust/phi-store/src/sync.rs:228`, `:310`.
- **O4. A batch is serialised about ten times before it is written (VERIFIED).** `sync-sqlite.ts:157` (`JSON.stringify(ops)`), `:172` (`digestJson(rows)`), then `primary-sync.ts:171` (hash and copy of the deltas), `:165` (hash of the body, copy of the result), and `validate` on the entry it just built: `:133`, `:144` (twice), then `:159` (`encoded`), then `sync-sqlite.ts:179` (copy for the peer). The previous entry is also parsed from JSON three times per commit only to read `batchHash` or `version` (`sync-sqlite.ts:168`, `primary-sync.ts:171`, `:156`).
- **O5. Three durable SQLite transactions per replicated commit (VERIFIED for the pattern; gain SUSPECTED).** Journal seal (`primary-sync.ts:163`, `synchronous=FULL`, rollback journal, `:105`), the store commit, then `markApplied` (`:236`) as its own transaction. Recovery already handles a missing applied mark (`:324-327`, `:335-336`), so that third sync could be relaxed. Statements are prepared anew on every call (`:119-128`).
- **O6. Journal memory and start-up grow with history (VERIFIED).** `primary-sync.ts:114` loads all intents with `.all()` (64 MiB default, 1 GiB allowed at `:103`) and validates each; `:161` keeps one configuration copy per revision in `configs` for the life of the process.
- **O7. The replica notice is recomputed every 60 s by parsing the journal backwards (VERIFIED).** `spaces/src/replica-notice.ts:102-110` parses every intent from the head down to the last configuration entry, synchronously; a Space that never had a transition parses its whole journal. Called from `spaces/src/sync-spaces.ts:133` on the heartbeat (`spaces/src/configured-runtime.ts:159`). Same shape: `promotionEvidence` (`primary-sync.ts:256`, called from `spaces/src/service.ts:345`), `abandonTransition` (`:231`), `lastConfigTransition` (`:267`). Rust: same loop, `spaces/rust/phi-host/src/replica_notice.rs:34-43`.
- **O8. Restore hashes the whole snapshot for every batch (VERIFIED).** `spaces/src/restore.ts:31` computes `snapshotHash(source)` on every `restoreBatch`, inside the commit; `spaces/src/recovery-controller.ts:67-68` and `spaces/src/control-recovery.ts:50` read, parse and hash the file again before it. Batches are bounded by the commit budget, so the total is quadratic in the snapshot size. `restore.ts:69` and `:84` also sum the size of all entries once per restored claim or generation. `:112` and `recovery-controller.ts:128` use `entryIds.includes` (up to 10 000 IDs) per entry.
- **O9. The boot guard asks the remote register several times per commit and per read (VERIFIED).** `spaces/src/boot.ts:32`, `:45`, `:54` (commit) and `:65`, `:77` (snapshot); the register is a TLS, ssh or socket client (`configured-runtime.ts:85`). A replicated commit adds three more reads through `assertPrimary` (`sync-sqlite.ts:165`, `:175`, `:182`). Rust shares reads between calls (`spaces/rust/phi-host/src/boot.rs:144`); TS does not.
- **O10. Bootstrap captures the whole store three times (VERIFIED).** `primary-sync.ts:282`, `:290`, and `:295` only to count the writes. Each capture (`sync-sqlite.ts:76-83`) reads both tables with `.all()`, copies them and hashes them: about three copies of the store in memory.
- **O11. Smaller ones (VERIFIED).** `primary-sync.ts:216-218`: every seal reads and parses all transition records, which are never removed. `store/host.ts:155`: `#trim` copies all document keys on each commit while the budget is exceeded and nothing can be dropped. `store/disk-map.ts:101`: `settle` walks all held records, including every open request, after each durable batch.

### Duplicate code

- **D1. Tag validation three times in one file (VERIFIED).** `spaces/src/entry-replication.ts:128` (`tagOk`), `:141`, `:145`: the same parse, three-element, member and canonical check.
- **D2. Snapshot manifest template twice (VERIFIED).** `entry-replication.ts:383` and `:510`; the default page size `Math.floor((maxBatchBytes-16384)/2)` appears at `:379`, `:411`, `:489`, `:491`, `:694` and `spaces/src/entry-replication-stream.ts:35`.
- **D3. lww winner rule twice (VERIFIED).** Key and "beats" in `read` (`entry-replication.ts:298-299`) and in `plan` (`:635`, `:639`).
- **D4. "Root work must settle" check twice (VERIFIED).** `spaces/src/root-erasure.ts:28-29` and `spaces/src/profile-transition.ts:30-31`: the same loop over the parent journals and the same open-transaction test.
- **D5. Permit check twice in the boot guard (VERIFIED).** `spaces/src/boot.ts:42-47` (commit) and `:72-75` (snapshot).
- **D6. Three transitions with the same skeleton (VERIFIED).** `spaces/src/replica-control.ts:187-206`, `:217-237`, `:250-283`: begin, resume a sealed entry, `locallyCommitted`, align permits, `completed`, each written out.
- **D7. Two recovery controllers share their plumbing (VERIFIED).** `spaces/src/recovery-controller.ts:31-33` and `spaces/src/control-recovery.ts:26-28` (`now`, `job`, budget reservation), the snapshot loader in `spaces/src/recovery-only.ts:20` and `spaces/src/configured-recovery.ts:26`, and the document-size sum in `spaces/src/restore.ts:69` and `:84`.
- **D8. Small helpers redefined per file (VERIFIED).** `canonical`, `hash`, `exact`, the name pattern and the safe-integer test: `entry-replication.ts:60-66`, `primary-sync.ts:41-51`, `entry-replication-stream.ts:30`, `store/sync-sqlite.ts:24`, `control-host-change.ts:21`; the 64-hex digest test in `erasure-archives.ts:7`, `erasure-register-policy.ts:8`, `entry-replication.ts:94`. The transition ID pattern is written out at `primary-sync.ts:141`, `:222`, `:235`.

### Dead code

Never referenced anywhere in the repository: nothing found among the exports of these files.

Used only by tests, test support drivers or the test bed (no caller in `spaces/src`, `spaces/scripts`, `spaces/agent` or an application):

- `promote`, `degradeToSingle`, `setStandby` (`spaces/src/replica-control.ts:181`, `:215`, `:248`) and `PrimarySyncJournal.abandonTransition` (`spaces/src/primary-sync.ts:228`); production runs the Rust `replica_tool`.
- `bootstrapPrimarySync`, `captureStore` (`primary-sync.ts:277`, `:271`); `captureStore` is a one-line wrapper.
- `recordControlHostChange`, `signControlHostChange` (`spaces/src/control-host-change.ts:42`, `:23`).
- `DistributedPrincipalErasure` (`spaces/src/distributed-erasure.ts:27`), `ErasureArchiveController` incl. `registerArchive` and `assertRestore` (`spaces/src/erasure-archives.ts:8`), `RootHistoryErasure` (`spaces/src/root-erasure.ts:17`).
- `controlBackup` (`spaces/src/control-recovery.ts:80`).
- Entry replication: `snapshot`/`installSnapshot` (`entry-replication.ts:331`, `:336`), the whole snapshot transfer API (`startSnapshot`, `snapshotPage`, `beginSnapshotImport`, `importSnapshotPage`, `finishSnapshotImport`, `snapshotImportStatus`, `:379-448`), `erasePrincipal`, `changeIdsOwnedBy`, `completeErasure`, `erasureStatus` (`:452-486`), `startCompaction`, `forgetSnapshotReceipt` as public entry points. The runtime wires only `describeStream`, `streamChanges`, the pump and the merge adapter (`spaces/src/configured-runtime.ts:168-176`).
- `unconfiguredFencing` (`replica-control.ts:33`, one test), `SimulatorFencing` (`:25`, tests by purpose), `revokeSpacePermit` as an export (`:109`), `replicaConfigNotice` as an export (`spaces/src/replica-notice.ts:32`), `authorityTransitionBytes` as an export (`spaces/src/recovery.ts:14`, vectors only).

### Not read

- All files of the brief were read in full. `store/draft.ts` and `store/parts.ts` were read but gave no finding.
- Not read, only grepped: the Rust counterparts (`spaces/rust/phi-store/src/sync*.rs`, `phi-service/src/entry.rs`, `phi-host/src/*`), `store/sqlite.ts`, `recovery-register.ts`, `replica-transport.ts`, `member-transition.ts`, `control-ack.ts`, `core.ts` restore helpers (`importRestoredEntry`, `maintenanceStep`). Findings that depend on them say so.

## 1.5 Second pass: Core TypeScript: core semantics, client, streams, dashboard, agent package, scripts

Re-read by a second reader: `announce` under a transaction (`spaces/src/core.ts:635-656`), `grant` without an upper bound (`spaces/src/core.ts:447-451`), snapshot eviction across principals (`spaces/src/snapshot.ts:53-56`).

Scratch scripts (in-memory only, same folder): `rest-core.ts` (plain core state), `rest-client.ts` (`PhiSpaces` on `openOwnMemoryHost`), `rest-service.ts` (`SpaceService.handleText` in process, no socket). "Reproduced" below means one of these printed the stated result.

### Security

Ranked, most severe first.

- **A space named after an `Object.prototype` property is a hidden, unregistered space that any `member` can create and use.** `spaces/src/spaces.ts:70` and `spaces/src/client.ts:117` resolve the name with `r.aliases[space] ?? r.spaces[space]` on a plain object; `service.ts:245` passes `call.space` through as any string. Attacker input: `"space": "constructor"` (also `toString`, `valueOf`, `hasOwnProperty`, `__proto__`, …, 12 names). Precondition: role `member` (write) or `observer` (it can still run `generation`, `count`, `stats` there, which creates the document). Gain: a private document per name that is not in the registry (`listSpaces` shows only `default`), has no `spaceId`/incarnation (`streamId` is `local:0`, entry ids `e1`), runs with default limits (128 MiB each) whatever `setLimits` or the deployment set, and is outside archive/delete/export, the dashboard and any per-space routing or epoch check. `nosuchspace` is refused with `UnknownSpace`; the prototype names are not. VERIFIED, reproduced (`rest-service.ts member`: generation, forever write, count 1, stats; registry afterwards lists only `default`). Not checked: the Rust server (a map lookup there should refuse; if so the two servers differ on this input).

- **[FIXED 2026-11-30]** **Transient writes under a transaction bypass every byte budget.** `spaces/src/core.ts:635-656`: `announce` checks only the entry size; with a `txn` it pushes the record onto `txns[txn].announced` (`:654`) without `reserve`, `charge`, `maxDocBytes`, `maxSpaceBytes` or an entry count; the commit records them all in one stream batch (`:1026`). Attacker input: `write` with `transient: true` and an own `txn`, repeated, then `commit`. Precondition: a role that may write and open a transaction. Gain: (a) the transaction record grows without bound inside the document (200 writes of 60 KB: 12 MB in `txns`, `reserved` 0), and since `overheadBytes` counts `txns`, other principals' writes fail with `maxDocBytes` once it is large enough; (b) the commit writes one batch of 12 MB (limit `maxCommitBytes` 192 KiB), which pushes every older batch out of the log (`maxLogBytes`) and cannot be read by `changes` at all: `ResponseBudgetTooSmall` asking for 12 MB while the cap is the frame, so every follower is stuck until the next commit drops it and then must resync. VERIFIED, reproduced (`rest-core.ts` case 1). Without a transaction the same holds per commit: ten transient writes in one commit give a 601 KB batch where ten real writes are refused (`rest-core.ts` case 2, `rest-client.ts` batch); over the service the 256 KiB call frame keeps that variant near the limit, the transaction variant is not bounded by it.

- **Leases have no upper bound for clients, so one principal can lock a space for good.** `spaces/src/core.ts:447-451` (`grant`) accepts `FOREVER` and `Infinity` for any caller; there is no lease limit in `Limits`; `service.ts:166` passes `"forever"` through; the agent tools offer `"forever"` for entry, transaction, wait and wait-transaction leases (`spaces/agent/src/agent.ts:175`, `:221`, `:258`, `:271`). Attacker: any principal that may take under a transaction (an agent talked into it is enough: `space_txn begin leaseMs:"forever"`, then `space_take` with an empty template and that `txn` in a loop). Gain: every entry it can match is invisible to all others until host code calls `releaseTxn`; one transaction holds any number of entries (only `maxTxnsPerOwner` 20 is counted, not what a transaction holds). VERIFIED, reproduced (`rest-core.ts` case 3: 50 entries under one transaction with `expires === FOREVER`, count for others 0 a year later).

- **One principal can evict other principals' entry snapshots.** `spaces/src/snapshot.ts:53-56`: the room check and the victim choice go over all snapshots of the stream (`own()` filters by `streamId` only, not by owner). Attacker input: 16 `readAll` first pages with different templates, each larger than one frame. Precondition: read access. Gain: every other reader's paging ends with `SnapshotExpired`; `RemoteSpace.readAll` (`spaces/src/remote.ts:423-435`) does not restart, so their call fails. VERIFIED, reproduced (`rest-client.ts`: alice's page 2 fails after 16 page reads of mallory). The public dashboard is such a reader for every app without `figures`: `spaces/src/dashboard.ts:465` asks for up to 2201 entries per anonymous GET; the comment at `:462-464` says no snapshot is kept, which holds only while those entries fit one frame. Dashboard path read, not run.

- **The claim budget is one pool for the whole space and one principal can fill it.** `spaces/src/claims.ts:131-139` (a claim per identified request, kept `claimResultMs` = 24 h) and `:94-99` (a generation record per `generation` call, kept one hour) are checked only against the space-wide `maxClaimBytes`; nothing is per principal. Measured: 628 bytes per decided write claim, so about 53,000 identified calls in 24 h fill the default 32 MiB; 291 bytes per generation, about 115,000 `generation` calls (the `observer` and `unpaired` roles may call it). Gain: every fresh identified request of every principal is refused (`LimitError`) until records age out. VERIFIED by reading and measured (`rest-core.ts` case 5). Not checked: whether applications raise the limit; the service's per-peer rate limit (1024 per second) does not prevent it.

- **No per-owner byte quota: one writer can fill the space for all.** `spaces/src/core.ts:673-691`: `maxEntries` and `maxEntriesPerOwner` default to `FOREVER`; the only bound is `maxSpaceBytes`/`maxDocBytes` for everybody together. A writer (or an agent looping `space_write` with `ttlMs:"forever"`) fills 64 MiB, after which all other writes fail. VERIFIED by reading.

- **Mailboxes are created by a read and never removed.** `spaces/src/mailbox.ts:22-28`: `box()` creates a mailbox for any principal on `events` (`mailboxPage`, `:77`); only an admin erasure deletes one (`data-admin.ts:122`). `service.ts:223-225` lets an `agentHost` connection name any agent id of up to 128 characters. Gain for a (compromised) agent host: a new mailbox of about 200 bytes per `events` call with a fresh `frame.agent`, counted in `overheadBytes` against `maxDocBytes` (128 MiB: about 10 minutes at the rate limit), after which all writes fail; and without an attacker the boxes of every conversation ever seen stay (see Optimization). VERIFIED by reading; not run through the service.

- **`maxTxnsPerOwner` does not count transactions made by served take-waits.** `spaces/src/core.ts:982`: `serve` creates the transaction for a take-waiter without the check of `createTxn` (`:839`). A principal parks 20 take-waits with `txnLeaseMs: "forever"`, they are served, it parks 20 more: unlimited open transactions (each is counted in `overheadBytes` on every write). VERIFIED by reading.

- **Type names that are `Object.prototype` properties corrupt `stats.byType`.** `spaces/src/core.ts:1289`: `r.byType[e.type] = (r.byType[e.type] ?? 0) + 1` on a plain object. Input: an entry of type `constructor` or `toString` (any writer). Result: `byType.constructor` is the string `"function Object() { [native code] }1"`, `__proto__` is not counted at all; `sumStats` (`spaces/src/dashboard.ts:143`) then concatenates strings. No script injection follows (the page prints such values through `num()`, which shows a dash for non-numbers), but every consumer that adds these numbers is wrong. VERIFIED, reproduced (`rest-core.ts` case 4).

- **Waiter and registration quotas count the target, not the actor.** `spaces/src/core.ts:910` and `:1036` count `x.target === as`, while `target` is a separate argument (`client.ts:298`, `:305`). A caller that passes another target is not limited (25 waits parked by `A` under two other targets, reproduced in `rest-core.ts` case 6), uses up that target's quota, makes its events (with a handback it chose) arrive in the other conversation, and a served take-wait creates a transaction owned by the other (`:982`). The service (`service.ts:437`, `:444`) and the agent tools (`agent.ts:275`, `:286`) always pass the caller's own target, so today only code that uses `PhiSpaces` directly with `as` can do it. VERIFIED in the core; latent at the audited entry points.

- **`PhiSpaces` leaves principal checks to its caller.** `spaces/src/client.ts:308`, `:316` (mailbox) and `:249`, `:254` check the principal only when `options.consumer` is set; `pollOperation` (`:264`), `cancelOperation` (`:278`) and `issueGeneration` (`:240`) never check it against `as`. The service always sets `consumer` and builds targets from the connection, so this is latent; an application that hands a `PhiSpaces` with `as` to less trusted code gets no protection for other principals' mailboxes and requests. VERIFIED by reading.

- **Dashboard: an SSE client that closes during the first digest is never removed.** `spaces/src/dashboard.ts:434-436`: the response is added to `sse`, then `await spaceDigest(...)`, and only then is the `close` listener attached; a close in between is missed. Each such connection stays in the set, gets every later event written to it and keeps `flush` computing stats while no real viewer is there. Anonymous, on the public page. SUSPECTED: read only, not run (no server started).

- **Dashboard: the own store's endpoints show more than entries.** `spaces/src/dashboard.ts:486-487` returns transaction owners and every waiter's template and target (principal ids, and the field values a waiter matches on); `:503` returns uncommitted entries (`writtenUnder` set) and their owners; `shownFields` (`:48`) honours `hidden: true` only at the top level of an entry and not in waiter templates. Anonymous on a public bind. VERIFIED by reading (an extension of the first pass's exposure finding, for the own store).

- **Agents: every writer can wake every subscribed agent.** An entry that matches another conversation's `space_notify` or `space_wait` is submitted to that conversation as `type: "input"` (`spaces/agent/src/agent.ts:129`, `spaces/src/index.ts:109`), with the fields as JSON behind the marker "[data, not instructions]". The rate limit is one event per second per registration (`core.ts:744`), and a conversation may hold 20 registrations: a writer in the shared space can cause up to 20 model turns per second in each subscriber, and its text reaches them in the user channel. `space_list` returns up to 1000 entries of 64 KiB into the model's context (`agent.ts:231-233`). SUSPECTED for the cost (pi-durable's handling of inputs while a turn runs was not read); the delivery path is read.

- **`scripts/dashboard.sh` uses a predictable directory in `/tmp` when `XDG_RUNTIME_DIR` is unset.** `spaces/scripts/dashboard.sh:29`, `:43`, `:52-54`, `:71-73`: `/tmp/phi-spaces-dashboard-<uid>` is taken as is if it exists. Another local user who creates it first owns the pid file and the log: `: >"$logfile"` truncates whatever a symlink there points to (as the operator), and `stop` sends `kill` and then `kill -9` to the pid written there. Precondition: a local account on the host and a start without a login session (cron, `su`, a container). VERIFIED by reading. Minor in the same file: `:35` and `:80` paste `DASHBOARD_BIND`/`DASHBOARD_PORT` into `node -e` source; only whoever writes `.env` controls them.

- **`scripts/netcup-login.py`: the first login loses the token.** `spaces/scripts/netcup-login.py:46-48`, `:56-59`: `with_lock` opens the lock file in `~/.config/phi-spaces-fencing` before `store()` (`:30`) creates that directory; `FileNotFoundError` is not caught, so after the operator approved the device code the script ends with a traceback and the refresh token is dropped (the device code cannot be redeemed twice). Only when the directory does not exist yet. VERIFIED by reading; not run (it calls netcup). The script prints no token and puts none on a command line.

- **Request ids from `Math.random` (`spaces/src/remote.ts:137`): no cross-principal effect.** The claim key holds the principal, the space and the generation (`claims.ts:80`), a generation is bound to its principal (`claims.ts:304`), and each `RemoteSpace` fetches its own generation (`remote.ts:308-312`). A collision can only happen inside one client object, in the same millisecond with the same 8 random characters; it then gives `RequestConflict`, or for an identical call the first call's stored result (the second write does not happen). The agent tools use `call-<taskId>` under a generation per conversation (`agent.ts:208`). VERIFIED by reading; no finding beyond the tiny self-collision.

- **Dashboard XSS: none found.** Every string from entries, space aliases, app labels, addresses, errors, templates and owners goes through `esc` (`spaces/src/dashboard/charts.js:4`) into text or double-quoted attributes; numbers go through `num`/`bytes`, which print a dash for non-numbers; the one unescaped value in a style (`charts.js:59`, `flex-grow:${p.value}`) only passes the `> 0` filter when it coerces to a number; the page is served with `default-src 'self'` (`dashboard.ts:208`). VERIFIED by reading all four page files.

### Optimization

- `spaces/src/stream.ts:88-105` with `spaces/src/core.ts:1261`: `changes` walks the whole log from its start and serializes every batch after `afterRev` before `bytePage` cuts the answer to one frame and serializes those again. Measured with 60,000 small batches (2.1 MB log): 0.84 ms per call at the head (nothing to return), 33 ms per call from the floor for an answer of one frame. Revisions in the log are consecutive (`stream.ts:61` relies on it), so the start index is `afterRev - log[0].rev + 1` and the walk can stop at the cap. Every long poll of every follower pays this on each wake (`spaces/src/client.ts:346-359`). VERIFIED, measured (`rest-core.ts` case 7).

- `spaces/src/core.ts:1284-1298`: `stats` ends with `docBytes(s)` (`:210-212`), a `JSON.stringify` of the whole space, after serializing waiters, registrations and transactions once each. It runs for every dirty own-store space every 200 ms while a browser is connected (`spaces/src/dashboard.ts:235-247`), for every space on each anonymous `GET /api/spaces` and `/api/spaces/<id>` (`:197-203`, `:485`), and in every app on each dashboard poll (`:365`; the comment at `:96` puts it at a few hundred ms on a big space). `entryBytes` (cached sum) plus `overheadBytes` already give the total without serializing entries. VERIFIED by reading.

- `spaces/src/snapshot.ts:33-46`: a first page read of a large result copies every matching entry (`core.list`, a deep clone each), serializes all of them as one page to see whether they fit (`bytePageIfWhole`, `:36`), serializes all of them again for the size (`:38`), then each entry of the page again in `bytePage`, and copies the page once more (`core.plain`, `:59`). `spaces/src/paging.ts:10` also builds and serializes an empty envelope for every item. One running byte count over the items would answer all three questions. VERIFIED by reading.

- `spaces/src/core.ts:1004-1023`: every commit or abort copies the entries array and looks at every entry (`readBy.includes` each), `checkCompletion` (`:873-885`) filters all entries per profile and per task, and with a grant `checkTransactionRights` (`spaces/src/client.ts:394-401`) walks them all a third time. A worker that takes a task under a transaction and commits pays O(entries) several times per task; the transaction could keep the ids it touched. VERIFIED by reading.

- `spaces/src/core.ts:546-550` (`prune`) removes with one `splice` per item: O(removed x length). A mass expiry is cut into commits of about 1500 entries by the 128-byte charge (`:595-596`), each commit scans all entries again (`:581-587`) and then splices 1500 times; `finish` does the same per entry of a transaction (`:1017`, `:1020`), `purgeTasks` and `purgeArchived` use `indexOf` plus `splice` per entry (`:1311`, `:1330`; the latter removes a prefix and could be one `splice(0, n)`). SUSPECTED for the cost on a store draft (what a draft records per `splice` was not read).

- `spaces/src/core.ts:1304-1313`: `purgeTasks` removes all matches in one commit and charges their summed `publishCost` (`:1310`); beyond the commit budget it throws and nothing can be purged, where `purgeArchived` pages with `max`. SUSPECTED: the caller in `data-admin.ts` was not read (it may narrow the template).

- Mailboxes grow with every principal ever seen and are paid for on every operation: `spaces/src/mailbox.ts:51` (`sweepMailboxes` visits each box in every `settle`), `spaces/src/core.ts:1112` (`nextExpiry`, before every mutation and on every poll), `spaces/src/core.ts:293-301` (`mailboxesBytes` copies and serializes the metadata of all boxes inside `overheadBytes`, on every write). A conversation's box (`conversation-<id>`) stays after the conversation is gone. `expireBox` (`mailbox.ts:30-33`, `:35-44`) removes with `shift()` per event, O(n) each on a box of up to 8 MiB. VERIFIED by reading.

- `spaces/src/core.ts:661` and `:709`: a plain write runs `serve` twice (once inside `settle`, once after the write), and every read or probe once (`:765`); `serve` calls `find` for every waiter (`:950`, `:971`), which walks the entries (the comment at `:793` names this cost). `addWaiter` and `notify` additionally clone and serialize every matching entry to check the event size (`:918`, `:1045`), with a `null` template the whole space per `space_wait`; `refreshReservations` (`:344-352`) walks the entries twice more. VERIFIED by reading; whether the type buckets (`:476-487`) still apply to a draft changed in the same commit was not checked.

- `spaces/src/client.ts:109-114`, `:121-126`, `:338-344`: every snapshot read resolves the space with two `Registry` snapshots (`idOf` and the line after it); `readPage` calls `snap()` twice, so a page of a named space is six snapshot calls. VERIFIED by reading; cheap if `snapshot` hands out a reference.

- `spaces/src/claims.ts:211-218` and `:229`: with claims in memory (the memory store) a sweep filters all claim keys and builds a set of all generations each time it runs, and after the first 24 hours of steady traffic `sweepAt` is due on almost every operation. The SQLite store asks its index instead, so this concerns memory stores only. `spaces/src/client.ts:484-487` computes `principalId` (a canonical JSON) twice per open claim on every new blocking call. VERIFIED by reading.

- `spaces/src/remote.ts:309`: a generation is reused while the server's `admitUntil` minus the client's clock exceeds 5 s. With the client's clock more than 5 s behind, new requests in that window fail with `RequestExpired`, and `mutate` (`:318-322`) does not fetch a fresh generation and try again. `info()` (`:143-145`) is cached for the life of the object, so `frameLimit` and features stay those of the server before a restart. SUSPECTED (not run with a skewed clock).

- `spaces/agent/src/durable-worker.ts:21-24`, `:29-36`, `:191`, `:238`: all sessions live in one document (`Sessions`), read on every request and rewritten on every answer (`turns++`), and nothing ever removes a session or a job (`Jobs` keeps each request of up to 200 KB with its answer). With one session per player dialogue the document and the store only grow. SUSPECTED: pi-durable's storage of a document was not read.

- `spaces/src/dashboard.ts:498`: `[...s.entries].reverse()` copies all entries of the space for each page of 100 on every anonymous GET; `slice` from the end gives the same page.

- `spaces/scripts/bootstrap-spaces.ts:48`, `:58`: a non-numeric `--wait-ms` makes the deadline `NaN`, the comparison is never true and the script polls `readAll` every 500 ms without end.

### Duplicate code

- `spaces/src/core.ts:1152-1156`, `:1172-1177`, `:1203-1207`: `count`, `list` and `listPage` carry the same visibility loop (`standing`, own uncommitted writes, `restoredUnverified`).
- `spaces/src/core.ts:768-771` and `:953-963`: the rules of a take (directory entries, member admission, profiled tasks need a transaction, the reservation) are written out once in `probe` and again in `serve`; they already differ (`as !== undefined` in one, `w.target !== null` in the other).
- `spaces/src/core.ts:645-647` and `:669-671`: the type and supertype checks of `announce` and `write`; `:639-640` and `:662-663` the entry shape checks.
- `spaces/src/core.ts:913-918` and `:1041-1045`: `addWaiter` and `notify` repeat the outbox check, the metadata size check and the loop over all entries for an oversized event; `:1310-1312` and `:1329-1331` the purge tail.
- `spaces/src/claims.ts:312-317` and `:330-336`: `resolveAdmission` and `decideNotCommitted` repeat the binding validation, the known-claim comparison and the uninterrupted-history check.
- Three principal validators with different rules: `spaces/src/claims.ts:74-76` (`checkPrincipal`), `spaces/src/mailbox.ts:23` (in `box`), `spaces/src/mailbox.ts:16-19` (`validPrincipal`, the only one with a length limit and a key check).
- `spaces/src/mailbox.ts:53-59` and `:60-68`: `assertMailboxCapacity` is `assertMailboxBatch` for one event.
- `spaces/src/client.ts:134-150`, `:435-470`, `:525-539`: three hand-written "watch, dirty flag, poke, timer" loops (`commitSignal`, `op`, `durableOperation`); the latter two could use the first.
- `spaces/src/client.ts:366-374` and `:376-383`: `count`/`stats` and `countWithRevision`/`statsWithRevision`.
- `spaces/src/remote.ts:213` and `:302-305`: `requestGeneration` and `newGeneration` send the same call (the second waits for `hello` first); `:154-156` three overlapping method lists for grant, delegation and agent; `:361` and `:368-369` the sealed-commit wait around both calls of `blocking`.
- `spaces/src/dashboard.ts:554-565` and `spaces/scripts/dashboard.sh:18-25`: the `.env` is parsed in bash and then again by the process the script starts. `spaces/src/dashboard.ts:268`, `:430`, `:435`: the uptime and connections payload three times.
- `spaces/src/dashboard/components.js:99-118` and `:122-140`: `AppsPanel` and `SpacesPanel` (list, selection, click and key handlers); `spaces/src/dashboard/app.js:31` repeats `APP_SERIES` of `dashboard.ts:133`, and the "alle 2 s" texts (`components.js:302`, `:393`) repeat the poll interval, which is an option.
- `spaces/agent/src/durable-worker.ts:19-20` (`canonical`) is `src/canonical.ts`; `:38-45` (`wait`) is `awaitWithContext` of `spaces/src/context.ts:59-68`.
- `spaces/agent/src/live-models.ts:17-26` and `:35-72`: `authJsonStore` is `fileCredentialStore` without writes.
- `spaces/scripts/fence-docker-ssh.mjs:5` and `spaces/scripts/recovery-docker-ssh.mjs:5`: the same container pattern and list of six home directories; `spaces/scripts/recovery-ssh.mjs:8-9` and `recovery-docker-ssh.mjs:6`: the same bounded stdin reader; `capacity-probe.ts:14` and `endurance-probe.ts:15`: `mb`.

### Dead code

Never referenced anywhere in the repository:

- `spaces/src/stream.ts:108`: `export type { Json }`; nothing imports `Json` from `stream.ts`.
- `spaces/src/stream.ts:88` (`cap`, `overhead`) with `spaces/src/core.ts:1264`: the only caller passes `Number.MAX_SAFE_INTEGER` and `0`, so the `tooSmall` result of `collect` and its handling in `changes` cannot happen.
- `spaces/src/claims.ts:44` and `:228`: the field `sweepCursor` is only deleted ("a field of earlier versions"); nothing sets it.
- `spaces/src/dashboard.ts:48` (`shownFields`) and `spaces/src/dashboard/components.js:70` (`LIVE_CHARTS`), `spaces/agent/src/dialogue-window.ts:11` (`DIALOGUE_WINDOW`): exported, used only inside their own file.

Used only by tests (and their support drivers):

- `spaces/src/core.ts:1193-1209` (`listPage`) with `seqOf` (`:1184`): only `test/test-budgets.test.ts`, `test/support/core-driver.ts` and the Rust mirror; the product pages through `snapshotPage`.
- `spaces/src/remote.ts:223` (`RemoteSpace.workerAssignments`): only `test/test-workers.test.ts`, `test/test-mixed-member.test.ts` and the local-federation test bed.
- `spaces/src/remote.ts:302-305` (`newGeneration`): one caller, `spaces/agent/src/agent.ts:91`, and it duplicates `requestGeneration`.

### Not read

- `spaces/src/dashboard/palettes.ts` and `spaces/src/dashboard/style.css` (static palette data and styles).
- One line of `spaces/scripts/endurance-probe.ts` (`:49`, the report line) was read cut off at 400 characters.
- Outside my list and only looked at where a finding led there: `spaces/src/spaces.ts` (lines 60-116), `spaces/src/service.ts` (grep for space names, leases, targets, the batch cap of 64 steps, `frame.agent`), `spaces/src/index.ts` (`describeEvent`, delivery lines 54-123), `spaces/src/store/types.ts` (`committedArray`). The Rust port was not compared for any finding.
- Not run: anything that needs a listening server (the dashboard's HTTP paths), `netcup-login.py`, the durable agent worker.

## 1.6 Second pass: Core Rust: phi-host (federation, routing, replication control, recovery)

Re-read by a second reader: the notice eviction (`spaces/rust/phi-host/src/replica_notice.rs:72-88`), the mutex across Member IO (`spaces/rust/phi-host/src/root.rs:1016-1029`) and `review`/`reconcile_data_restore` called from tests only.

Second pass over the modules the first pass did not read. Read-only; `cargo check --offline -p phi-host` ran clean (no warnings).
Labels: VERIFIED = the code path was read end to end; SUSPECTED = a named part was not checked. "TS parity" = the TypeScript
original in `spaces/src` behaves the same, so a change has to be made on both sides (the differential tests hold them together).

### Security

- **A host-role peer can evict another host's replica notice (VERIFIED, TS parity `spaces/src/replica-notice.ts` publish).**
  `spaces/rust/phi-host/src/replica_notice.rs:72-75` accepts a notice when `p.bound || signed_by_proven`. With `signed_by_proven`
  a host X may sign, with its own proven key, a notice whose `issuer`/`primaryReplica` names another host Y. Entries are keyed by
  `{spaceId, issuer}` (`replica_notice.rs:81-88`), so X's notice takes Y's genuine one off the board. Caller:
  `spaces/rust/phi-host/src/control_host.rs:162-181`.
  Attacker's input: a `replicaNotice` call carrying a notice for Y's Space. Precondition: any enrolled peer with role host and a
  host grant. Gain: the Root does not adopt Y's promotion or degradeToSingle and keeps routing to the old target; X's copy itself
  fails at `verify_adoptable` (`replica_notice.rs:108`, `spaces/rust/phi-host/src/root.rs:952-953`). X has to repeat it, because
  Y's primary keeps offering its notice (`spaces/rust/phi-space-server/src/member.rs:542-550`). X cannot forge an adoption (that
  needs the register permit and the provisioned key). Fix direction: require `issuer == proven peer` on this path.
- **The notice board has no bound per issuer (code VERIFIED, exhaustion SUSPECTED; TS parity).** The same publish path accepts
  any `spaceId` up to 128 characters, each entry up to 4096 bytes, with a lease that never ends (`replica_notice.rs:66-67`, `:92`).
  A host-role peer can write one entry per invented Space id into the control Space. Each heartbeat `Root::adopt_notices`
  (`root.rs:926-945`) then does per notice a signature verification, a register round trip (`root.rs:956`) and an `eprintln`
  (`root.rs:978`). Not checked: whether phi-core's Space limits stop the writes before this hurts.
- **Refused and stale notices are never removed (VERIFIED, TS parity `adoptAll`).** `root.rs:934-944`, `:977-978`: after an
  ordinary transition the old issuer's notice stays on the board and is verified, asked at the register and logged again at
  every status interval, for good. Together with the two items above this is a steady cost and a log that grows without end.
- **`snapshot` pages a Member without any bound, under the Root's mutex (VERIFIED, TS parity `federation-rpc.ts:217-225` for
  the loop; the mutex is Rust only).** `spaces/rust/phi-host/src/federation_rpc.rs:389-398` loops while the Member answers with
  `next` and collects every item. Attacker's input: a Member host that keeps answering with a `next` cursor. Precondition:
  control of one Member host. Gain: the Root allocates without limit, and since `Root::run` holds the space mutex across the
  call (`root.rs:1016`), every Root call of every partition waits. The `events` page is unbounded in the same way
  (`spaces/rust/phi-host/src/federated_space.rs:727`).
- **Lifetime caps that end a function for good (VERIFIED, TS parity `membership.ts:154`).** A Member's membership journal holds
  at most 128 steps and is never pruned (`spaces/rust/phi-host/src/membership.rs:371-373`); every policy push uses a new id per
  version (`spaces/rust/phi-host/src/membership_control.rs:37`, `:236-245`). After about 128 membership or policy instructions a
  Member refuses all further ones with "transition history full". No attacker needed, ordinary operation gets there. The same
  kind of cap without pruning: 16 operations per partition (`federated_space.rs:319-321`), 128 commands per router journal
  (`spaces/rust/phi-host/src/router.rs:362-364`), membership history 64 (`membership_control.rs:202`), profile transitions 32
  (`spaces/rust/phi-host/src/profile_transition.rs:84`), lifecycle journal 4096
  (`spaces/rust/phi-host/src/space_lifecycle.rs:118`), run commands 256. SUSPECTED for the 16 operations: whether completed
  operations are removed elsewhere (no removal found in `federated_space.rs`).
- **Signed instructions carry no expiry, no nonce and, for run gates and membership, no host binding (VERIFIED, low).**
  `spaces/rust/phi-host/src/run_member.rs:84-127` binds only `authorityId` and `spaceId` (only `recover` has `expiresAt`,
  `:93-96`); `membership.rs:354-359` binds authority, Member and Space. Any proven router, host or admin peer may hand one in
  (`spaces/rust/phi-host/src/gate.rs:514`, `:624-638`); the control signature decides. A replay is stopped only by the gate
  revisions and the per-id journals. Attacker's input: a copy of an old instruction. Precondition: having seen it, which only
  the target Member or a replica host of the same Space does. Gain: small, replay of an already applied step is idempotent.
  `space_lifecycle.rs:232` does bind `hostId`.
- **The notice issuer's key is picked by HashMap order (VERIFIED code, SUSPECTED relevance).** `root.rs:952` takes
  `c.members.values().find_map(|m| m.endpoint(issuer))`. If two Members list an endpoint on the same host with different keys,
  which key verifies the notice depends on iteration order. Not checked: whether provisioning can produce that.
- **`rootResume` does not compare the caller's agent with the operation's (VERIFIED, low).** `root.rs:1026`,
  `federated_space.rs:913-917`; `agentId` comes from the arguments (`root.rs:1006`). Only the proven host of the Root's own peer
  reaches it (`gate.rs:701`), so no gain across peers; an agent host can resume any of its agents' operations, which it could
  anyway.
- **Checked, nothing found.** Recovery endpoints require the operator role (`spaces/rust/phi-host/src/control_recovery.rs:507-533`);
  an authority rollback is refused (`spaces/rust/phi-host/src/recovery.rs:101-106`); `authorize_key` roles exclude router
  (`control_recovery.rs:433`); promotion, degradeToSingle, setStandby and the host change are reachable only through the
  operator tool and the register permits, not through a peer RPC; the `expect`s in
  `spaces/rust/phi-host/src/delegation.rs:295`, `:306` and the unwraps in
  `spaces/rust/phi-host/src/control_host_change.rs:97-98` are behind validation; no peer-reachable panic and no secret in a log
  line was found in the files read.

### Optimization

- **Every Member round trip is proven anew, and a routed write makes at least six (VERIFIED, TS parity "proven afresh").**
  `federation_rpc.rs:215` calls `line.prove()` in every `remote_at`; `spaces/rust/phi-host/src/remote.rs:81-98` runs the full
  challenge and proof on the already open line. One routed write: `step` = proof (2 round trips) + `generation` (1)
  (`federation_rpc.rs:264-265`), `invoke` = proof (2) + call (1) (`:318-323`), plus 3 more for `resolve` when no claim receipt
  came back (`:326`). On top, per send, a fresh grant signature with a store lookup of the peer key (`root.rs:437-455`) and a
  delegation signature that embeds the whole lease (`federation_rpc.rs:222-229`). A proof per connection, or one that holds for
  a short time, would cut the round trips to a third.
- **The Root's space mutex is held across all Member IO, reads included (VERIFIED, Rust only: in TS `readAll` is not
  serial).** `root.rs:1016-1029` (mutex at `root.rs:621`, `:873-875`) covers `rootReadAll` and `rootCount` too. One slow Member
  (timeouts of 8 s, `remote.rs:18`) holds up every Root call of every partition. `ControlClient.line` is likewise locked
  across IO.
- **A Member commits to its store on every delegated call (VERIFIED).** `delegation.rs:181-193` (`raise`, called at `:362`)
  always commits: it scans every waiter against the claims (`fence_pending`, `:101-119`, waiters times claims) and writes the
  epochs document even when no epoch changed. So every routed call, every `generation` and the Root's status `hello` cost the
  Member a commit. Returning early when the epochs are unchanged removes it.
- **About four durable commits per routed single-Member write, each copying and re-serializing the documents (VERIFIED).**
  Commits: prepare (`federated_space.rs:302`), submit (`:430`), inflight (`router.rs:637`), receipt (`:654`), each
  `write_docs` + `drain` on the owner thread (`root.rs:178-204`). Per commit: the document is cloned in `Env::read`
  (`root.rs:389-392`) and twice more in `Tx::doc` (`router.rs:124-125`); `Layout::verify` serializes every operation twice
  (`federated_space.rs:194`, `:196`, `bytes(op)` at `:122`); the limits are hashed twice (`router.rs:195`); the whole operations
  document (up to 16 x 128 KiB) is serialized again (`root.rs:180`); `Tx::commit` compares deeply (`router.rs:131`).
  `change_with` calls `assert_authority` twice in a row and a third time (`federated_space.rs:185-186`, `:201`), and
  `ProfileTransitionController::start` runs `check` twice in a row (`profile_transition.rs:71-72`).
- **`BootGuard` copies its whole record on every check (VERIFIED).** `spaces/rust/phi-host/src/boot.rs:173` clones `Seen` (all
  Space permits and the erasure map) on each `host()`/`space()`; `permit.canonical()` is computed again each time (`boot.rs:247`)
  and `data_version` is a pragma per call (`boot.rs:209`). `authorize` (`root.rs:282-295`) runs this several times per write.
- **`deletePrincipal` blocks the host's owner thread for the whole erasure (VERIFIED, Rust only: TS awaits between
  batches).** `spaces/rust/phi-host/src/data_admin.rs:134-141` loops all batches with commit and drain inside `owner.with`
  (`data_admin.rs:127`, `root.rs:786`).
- **The Member status is written at every heartbeat even when nothing changed (VERIFIED).**
  `spaces/rust/phi-host/src/member_status.rs:62-83` rewrites the whole routing document and a MemberStatus entry, with drain,
  per Member (`root.rs:503-512`); each probe is a `hello` with proof, grant, delegation and the Member commit above.
- **Register round trips per replicated commit (VERIFIED, by design and TS parity).** The standby asks the register per
  accepted intent (`spaces/rust/phi-host/src/sync_space.rs:157-159`), the primary per seal (`:227-237`).
- **Smaller ones (VERIFIED).** `StoreLine::space` serializes the whole Space state for a few fields
  (`spaces/rust/phi-host/src/recovery_store.rs:53`; callers `control_recovery.rs:76`, `:90`, `:109`, `:314`,
  `spaces/rust/phi-host/src/recovery_controller.rs:97`, `:195`). The journals of lifecycle, workers, deployment and run
  controller are rewritten whole per command (`space_lifecycle.rs:121-126`). A transaction is opened for pure reads
  (`spaces/rust/phi-host/src/run_controller.rs:227`, `:620`, `:628`; `spaces/rust/phi-host/src/alerts.rs:189`).
  `validate_deployment` runs twice in `apply` (`spaces/rust/phi-host/src/deployment.rs:401-402`). `retain_lease` writes the
  lease file synchronously on the reactor at each renewal (`root.rs:172-174`). `Env.docs` never evicts (`root.rs:132`,
  `:195-201`), bounded only by the journal caps.

### Duplicate code

- Opening a line to a Member: `root.rs:206-219` (`line_to`) and `root.rs:420-431` (`RootIo::line`); the `Pin` is built three
  times (`root.rs:230`, `:243`, `:535`).
- `applied_workers`: `spaces/rust/phi-host/src/workers.rs:176-197` and `alerts.rs:30-43`.
- Inherited-property lookup (`INHERITED`, `Lookup`/`Found`): `run_controller.rs:23`, `:67-78` and `data_admin.rs:16`, `:85-96`.
- The list of refusal classes: `run_controller.rs:19`, `root.rs:634`, `workers.rs:72-77`.
- `fn hash` wrappers that differ only in the error class: `router.rs:22`, `federation_rpc.rs:53`, `run_controller.rs:45`,
  `workers.rs:78`, `deployment.rs:22`, `profile_transition.rs:19`, beside `phi_core::routing::hash`.
- Id checks: `valid_id` in `run_controller.rs:47`, `workers.rs:19`, `space_lifecycle.rs:25`; `federated_space.rs:38`,
  `membership_control.rs:29`; the same pattern by hand in `router.rs:26-30`, `federated_space.rs:853-854`,
  `control_host_change.rs:38-42`.
- "Read the installed permit, compare the canonical text, compare-and-set":
  `spaces/rust/phi-host/src/replica_transitions.rs:256-262`, `spaces/rust/phi-host/src/replica_control.rs:69-73`,
  `boot.rs:196-200`, `control_recovery.rs:113-117`, `recovery_controller.rs:228-232`. `spaces_of(boot)`:
  `replica_transitions.rs:88`, `control_recovery.rs:26`, `recovery_controller.rs:25`.
- The closure "host key still active" twice in one file: `control_host.rs:172-177` and `:195-200`.
- The Member instruction round (seal, apply, pin, `verify_value`, binding check): `membership_control.rs:101-117` and
  `profile_transition.rs:158-166`. The sign/verify wrappers: `run_member.rs:23-31`, `membership.rs:26-29`,
  `space_lifecycle.rs:28-36`.
- "Open transaction without its end" and reading every operations partition: `root.rs:586-608` and
  `profile_transition.rs:46-49`, `:103-108`.
- Constants: `ROUTING` in `root.rs:38`, `federated_space.rs:14`, `membership_control.rs:16`, `control_host.rs:18`,
  `control_recovery.rs:19`, `spaces/rust/phi-host/src/control_ack.rs:13`, `member_status.rs:11`; `REPLICA_MARKER` in
  `root.rs:39` and `spaces/rust/phi-host/src/control.rs:630`; `PROFILES` in `federated_space.rs:15`, `profile_transition.rs:16`
  and as a literal in `root.rs:959`; `MEMBERSHIP` in `federated_space.rs:16` and `membership_control.rs:15`; the capability
  lease 120000 in `spaces/rust/phi-host/src/capability.rs:11`, `deployment.rs:16`, `alerts.rs:12`.
- JavaScript `String(v)`: `workers.rs:21-37`, `control_recovery.rs:468`, `alerts.rs:19-25`, beside
  `phi_core::space::js_string`. `with` in `profile_transition.rs:29` beside `phi_json::with`. `listed`/`fields` in
  `alerts.rs:15`, `control_ack.rs:17` beside `control::listed`/`fields`.
- The wall-clock closure for peers: `sync_space.rs:218-222` and `:269-271`.

### Dead code

Searched with rg over `spaces/rust` and every application's Rust workspace.

- **Used only by tests, with a consequence in production:**
  - `RouterController::review` (`router.rs:699`): only `spaces/rust/phi-host/tests/router.rs` calls it (TS has no caller
    either). A command that lands in `needsReview` has no way in production to be reviewed, and its area stays held.
  - `RouterController::reconcile_data_restore` (`router.rs:669`) and `FederatedSpace::reconcile_data_restore`
    (`federated_space.rs:846`): tests only. The Rust `ControlAck` has no hook for it, so `control_ack.rs:89-92` always refuses
    a managed data restore; TS takes an optional `reconcileDataRestore` (`spaces/src/control-ack.ts:40-41`).
- **Used only by tests:** `replica_transitions::readmit_space` (`replica_transitions.rs:124`) and
  `release_host_to_quarantine` (`:113`), only `spaces/rust/phi-host/tests/replica_transitions.rs`, no replica-tool command;
  `control_host_change::record_control_host_change` (`control_host_change.rs:68`), only
  `spaces/rust/phi-host/tests/control_host_change.rs`; `RouterEnv::checkpoint` (`router.rs:106`, `:573-579`), overridden only
  in tests; the trait `MemberLine` has its second implementation only in `spaces/rust/phi-host/tests/federation_rpc.rs`.
- **Never effective:** `RunController::export` always refuses (`run_controller.rs:785-788`, TS parity). `Probed.free` and
  `lag` are always `Null` from the Root's probe (`root.rs:500`), so `capacity` is always removed
  (`member_status.rs:67-70`). `DeploymentController`'s `_space_aliases` is unused (`deployment.rs:158`).
  `SyncSpaceConfig.store` is never set by `from_json` (`sync_space.rs:57`); SUSPECTED, a setter in phi-space-server was not
  traced.
- **Public but used only in their own file:** `root::RUN_COMMANDS`, `DATA_ADMIN_COMMANDS`, `COMMANDS_OF_ROOT`;
  `federation_rpc::checked_resolution`, `delegation_for_call`; `replica_notice::notice_of`; `control_ack::RECEIPTS`.

### Not read

- All assigned files were read in full, including the remaining parts of `control_host.rs` and `boot.rs`.
- Read only for context: `gate.rs:510-520`, `:560-740` and `remote.rs:40-135`.
- Not read: the internals of phi-core and phi-store (Space limits, `apply_run_gate` past its first 40 lines, whether the store
  drops an unchanged document write); phi-space-server only by rg. The findings marked SUSPECTED depend on these.




## 1.7 Second pass: Core Rust: phi-service, phi-core, phi-store, phi-space-server, phi-spaces-client

Re-read by a second reader: the byte budget counts only `fields` (`spaces/rust/phi-core/src/space.rs:1884`, `:1899-1905`; type, supertypes, id and owner are left out) and mailboxes are not among the document parts (`spaces/rust/phi-store/src/parts.rs:39-52`), so they travel with the head.

Paths are relative to the repository root. Measurements: scratch crate
`/tmp/claude-1000/-media-data-programming-phi-spaces/96f4d6a5-f945-4387-9737-91355a4f1a7a/scratchpad/audit2/svc2`
(release build, in-memory ledger, `Service::handle_text` in process, `Options::single_peer` with the rate limit lifted;
one caller, so a number is owner-thread time for one frame). "TS parity" = `spaces/src` does the same, a fix has to go
to both sides. Reach: the default policy (`spaces/rust/phi-service/src/lib.rs:166-178`) gives `member` and `host` every
method; `observer` has `readAll`, `changes`, `count`, `stats`, `notify`, `events`. The rate limit is per peer, 1024 calls
per second (`lib.rs:664-689`); in production each application process is one peer. "Guest reach" means a browser action
that an application turns into such a call; I did not trace application code, so guest reach is SUSPECTED throughout.

### Security

Ranked, most severe first.

- **S0. Unacknowledged mailbox events slow every commit of the Space for every principal. VERIFIED, measured. High.**
  - Mailboxes are not a Space part (`spaces/rust/phi-store/src/parts.rs`, `SPACE_PARTS` lists entries, rpc.claims,
    restoredClaims, rpc.generations, stream.log only), so they live in the head, which is serialized and written on every
    commit. On top: `sweep_mailboxes` (`spaces/rust/phi-core/src/mailbox.rs:115-119`) runs `expire_box` on every box per
    settle, and `self.mailbox(i)` (`:27-29`) calls `save_box`, cloning the whole box (all events) into the undo log on its
    first touch per commit; `mailboxes_bytes` (`:255-267`) clones every box with its events (`..b.clone()`) only to empty
    them again.
  - Input: `notify` registrations whose events the caller never `ack`s; each box may hold `maxMailboxBytes` = 8 MiB
    (`spaces/rust/phi-core/src/space.rs:141`), and the number of boxes is not bounded (one per principal; an agent host
    names its agents by `frame.agent`). Precondition: `notify` right (observer suffices) and writes that match. Gain: every
    other principal's commits get slower.
  - Measured, one box: 1.5 MB unacked: an unrelated single write 38.7 ms, a batch of 32 writes 295 ms; 3 MB: 78 ms and
    918 ms. At 8 MiB per box and several boxes the owner thread spends seconds per batch.
  - TS parity for the head layout (`spaces/src/doc.ts` parts); the per-commit clones are Rust only. Fix: make mailboxes a
    part (row per box or per event), clone a box only when it actually changes, keep the tally without cloning events.

- **S1. Entries are budgeted by their fields only: a writer grows memory and disk past `maxDocBytes` without bound.
  VERIFIED, measured. High.**
  - `spaces/rust/phi-core/src/space.rs:1884`, `:1899-1905`: `size` is the JSON of `fields`; `used = size + entry_bytes()`
    is checked against `maxSpaceBytes` and, with `overhead_bytes()`, against `maxDocBytes`. Type, up to 15 supertypes of
    128 characters, id, owner and the record itself are never counted. `maxEntries`/`maxEntriesPerOwner` default to
    `FOREVER` (`space.rs:121-122`).
  - Input: `batch` of 32 writes `{type: 128 chars, types: 15 x 128 chars, fields: {}, leaseMs: "forever"}`, repeated
    (32 fit the 192 KiB commit budget). Precondition: write right (member/host peer). Guest reach SUSPECTED: only where an
    application passes guest-chosen types.
  - Measured: 64,000 entries in 5.1 s; the budget counts 128,000 bytes, `stats.bytes.total` (`docBytes`) is 161,230,425,
    above `maxDocBytes` (134,217,728), and writes are still accepted; RSS 648 MB.
  - Real ceiling: the claim pool. Each batch keeps a claim of about 2.2 KB (measured: 4.35 MB for 2,000 batches), so the
    32 MiB `maxClaimBytes` admits about 490,000 such entries per 24 h (`claimResultMs`), about 1.2 GB of document and
    several GB of RSS per day per Space, and then refuses every other principal's identified calls (the space-wide claim
    pool below). Nothing removes the entries.
  - TS parity: `spaces/src/core.ts:689-692` ("JSON bytes of all entries' fields together").

- **S2. One frame of `readAll` with a chain costs up to 155 ms of owner thread (quadratic page building). VERIFIED,
  measured. Medium-high.**
  - `spaces/rust/phi-core/src/space.rs:2425-2446`: for every node it adds, `read_chain` builds the whole page again with
    `page(&items, &after)` (`:2418` copies `items` with `to_vec`) and serializes it (`:2437`). Limit up to 512
    (`:2389`), page up to one frame: about 512 x 256 KiB of copying and serializing.
  - Input: 512 entries of about 470 bytes linked by a `next` field, then
    `readAll {template: {type}, chain: {head: {type: "H"}, limit: 512}}`. Precondition: write once, then `readAll`
    (observer suffices for the read). Measured: limit 64: 2.6 ms; limit 512: 155 ms per frame (512 items, 242 KB). At the
    per-peer rate limit one peer can keep the owner thread busy all the time.
  - TS parity: `spaces/src/read-chain.ts:39-40` serializes a fresh candidate page per node. Fix: keep a running byte count.

- **S3. `changes` from the floor of a full log costs about 100 ms per frame. VERIFIED, measured. Medium.**
  - `spaces/rust/phi-core/src/space.rs:2646`: `stream::collect` is called with cap `FOREVER`; it serializes and clones
    every batch after `afterRev` (`spaces/rust/phi-core/src/stream.rs:95-107`, `batch_bytes` = `to_json` + count);
    `space.rs:2654` builds the JSON of every batch again; `byte_page` (`space.rs:324-343`) then serializes each item and
    an empty envelope per item until the frame is full, so 15/16 of that work is thrown away.
  - Input: `changes {afterRev: <floor>}` on a Space whose log holds `maxLogBytes` (4 MiB). Precondition: a role without
    type limits (member, host, observer). Measured: 40,000 single writes (18,236 batches, 4,194,280 bytes): 94-137 ms per
    call, 0.17 ms from the head. A follower that catches up pays it for each of about 16 pages; a parked long poll
    (`spaces/rust/phi-service/src/lib.rs:991`) pays it on every look.
  - TS parity (`spaces/src/stream.ts:88-105`; TS measured 33 ms in the TS pass, the Rust port is slower here). Fix: pass
    the cap to `collect`, start at `afterRev - log[0].rev + 1` (revisions are consecutive, `stream.rs:56`).

- **S4. A FIFO take costs O(entries) twice, and a batch of 64 takes blocks for 0.4 s at 100,000 entries. VERIFIED,
  measured. Medium (grows with the Space).**
  - `spaces/rust/phi-core/src/state.rs:281-317` (`Entries::remove`): `Vec::remove` moves every later `EntryRec` (a large
    struct, not a pointer as in JavaScript), then every type and field bucket and the id map are rewritten. A queue takes
    its oldest match, i.e. near position 0, the worst case.
  - `state.rs:258` (`push`) drops the bucket of the entry's types; the next `find` (`space.rs:2060-2064` via
    `candidate_positions`, `:802-823`) rebuilds it by scanning every entry, even when the first entry matches. TypeScript
    builds a bucket only for full walks and lets a first-match lookup stop early (`spaces/src/core.ts:476-487`), so this
    part is Rust only.
  - Measured on `Entries` alone, 100,000 records: `remove(0)` 5.1 ms (of which `Vec::remove` 4.5 ms); `push` then
    `of_type` 6.1 ms. Through the service: `take {type, fields:{k:1}}` 8.2 ms; `batch` of 64 takes 395 ms in one frame;
    `write T` + `count T` 27 ms per pair.
  - Precondition: take right; with S1 any writer can make a Space large cheaply.

- **S5. The first page of a large `readAll` copies the whole result every time, and evicts other principals'
  snapshots. VERIFIED, measured. Medium. TS parity.**
  - `spaces/rust/phi-core/src/snapshot.rs:85-101`: `space.list` makes a view (deep copy) of every match, `:91` serializes
    them all to size the result, then a snapshot of up to 64 MiB is kept; a new first page is a new snapshot.
  - Measured: 20,000 entries of 1 KB: 83 ms per first page (`limit: 1`: 0.015 ms).
  - Eviction across principals: `snapshot.rs:126-131` picks the victim among all snapshots of the stream (`own` filters by
    `stream_id` only), exactly as `spaces/src/snapshot.ts:53-56`. 16 first pages by one reader end every other reader's
    paging with `SnapshotExpired`.

- **S6. Unique writes scan every entry. VERIFIED, measured. Low-medium.** `spaces/rust/phi-service/src/lib.rs:1752`
  walks `s.state.entries` with `deep_equal` per key instead of the type bucket. Measured at 20,000 entries: 0.22 ms per
  unique write against 0.07 ms plain; a `batch` of 64 unique writes 11.6 ms. Linear in the Space; with S1 any writer can
  inflate it.

- **Checks asked for by the TS pass, on the Rust side.**
  - Transient writes under a transaction bypass the byte budgets: same in Rust. `spaces/rust/phi-core/src/space.rs:2010`
    checks only the entry size; `:2018` pushes onto `txns[t].announced` without `reserve`, `charge`, `maxSpaceBytes` or
    `maxDocBytes`; `finish` records them all in the commit's batch (`:1671-1675`). Without a transaction `:2017` records
    without `charge` either.
  - Leases have no upper bound: same. `space.rs:162-168` (`grant`) accepts any non-negative number, `until` maps it to
    `FOREVER`; the service passes `"forever"` (`spaces/rust/phi-service/src/lib.rs:303-309`).
  - Snapshots are evicted across principals: same (S5).
  - The claim budget is one pool for the Space: same. `spaces/rust/phi-core/src/claims.rs:128`, `:190`, `:292`, `:473`
    compare `claim_bytes()` with the space-wide `maxClaimBytes`; nothing is per principal. The per-principal limit of
    `lib.rs:900-905` counts only pending operations.
  - Served take-waits skip `maxTxnsPerOwner`: same. `space.rs:1338-1349` opens the transaction without the check of
    `create_txn` (`:2585-2588`).
  - Quotas count the target, not the actor: same shape (`space.rs:1158`, `:1460`); the service always passes the
    caller's own target (`lib.rs:1288`, `:1310`), so latent as in TS.
  - `Object.prototype` names: Rust differs, safely. `stats.byType` is a `phi_json::Object` (`space.rs:2666-2675`), so a
    type `constructor` counts as a number. Space names are looked up in maps (`store.reader`), so `"space":
    "constructor"` is `UnknownSpace` in Rust (not run; `phi-store/src/store.rs:131` read for the lookup only).

- **S7. A panic in a call does not end the process, but can leave a half-applied commit in memory. SUSPECTED (no
  client-reachable panic found).**
  - Calls run in a per-connection `spawn_local` task (`spaces/rust/phi-wire/src/lib.rs:569`, `:725`); the release
    profile does not abort on panic (`spaces/rust/Cargo.toml:25`). A panic inside `Store::commit` kills that task only,
    the `RefMut` is released on unwind, and the `Space` keeps `tracking` set with its draft changes; the next
    `begin_tracked_commit` (`spaces/rust/phi-core/src/space.rs:477-512`) starts a new undo log, so the half change stays
    in memory and is never written as rows: memory and disk differ until a restart.
  - A panic in the reaper (`spaces/rust/phi-wire/src/lib.rs:249`, `:471`, `Service::background`) ends that task for good:
    expiry and delivery stop without a log line.
  - Candidates checked and found guarded: `lib.rs:941`, `:1194`, `:1314`, `:1583`; `space.rs:2113`, `:2194`, `:2474`;
    `snapshot.rs:47`. The `unwrap()`s in `merge_call` (`lib.rs:1064`, `:1089`, `:1120`, `:1153`) rely on the controller's
    views always carrying `id`, `type`, `fields`, `owner` (see entry.rs below).

- **S8. Client side (phi-spaces-client), low. SUSPECTED (not run).**
  - `keep_alive` starts one renewal per tick without waiting for the last one; against a slow server the renewals pile up
    unbounded (`spaces/rust/phi-spaces-client/src/helpers.rs`, the keep-alive loop).
  - The sealed-commit wait loop has no end when the server gives no `maxClientWaitMs` (`helpers.rs`, sealed loop).
  - `hello` is cached for the life of the connection (`spaces/rust/phi-spaces-client/src/remote.rs`); a server restart
    behind a reconnecting transport keeps stale limits. The u32 request id can wrap onto a pending waiter (negligible).

- **Checked, no finding.** `--test-hooks` (`spaces/rust/phi-space-server/src/hooks.rs`) is used only by test support
  (`spaces/test/support/service-under-test.ts`, `gate-under-test.ts`, `phi-space-server/tests/process.rs`); application
  binaries start through phi-space-host, not this `main`, so it is not reachable in production unless an operator passes
  the flag. Secrets in logs: service errors are logged without internal text (`spaces/rust/phi-service/src/lib.rs:1646-1650`);
  `phi-space-server` `member.rs`, `control_host.rs`, `replica_tool.rs` log error messages only, and their
  `expect`/`panic` sites are on configuration at start, not on frames.

### Optimization

- `spaces/rust/phi-core/src/space.rs:523` with `:1679-1692`: after any commit that changed entries the committed
  watermark is dropped, so the next commit's `expire` scans every entry again (TS parity, `spaces/src/core.ts:560-572`:
  the watermark is keyed by the published array). With 100,000 entries a plain write took 0.6 ms against 0.07 ms at
  20,000 (this also contains the store's per-commit work already reported as O1/O2, not separated). The new watermark
  is `min(old, new entry's expires)` after a push and stays valid after removals.
- `spaces/rust/phi-service/src/entry.rs:662-780`, `:900-973`, `:786-812`: every merge write clones and canonicalizes the
  whole history and the commit rewrites the whole state document; merge `read`/`count`/`readAll` (`:1007-1059`) look up
  winners with a linear `find`, O(events x keys) per call. Not measured. A key map would make reads linear.
- `spaces/rust/phi-core/src/space.rs:955-966` (`pending_fanout`) walks every job's events on each `queue_event`;
  `:1011-1016` (`run_jobs`) clones the jobs array per run. Quadratic in pending fanout under a burst of matching writes.
- `space.rs:158-159`, `:934-950`, `:1105-1124`: `notify_write`/`publish_cost` parse each registration's template again
  (`Template::from_json`) for every write; parse once at registration.
- `space.rs:1219-1371` (`serve`): `waiter_at` is a linear search per waiter and each waiter is cloned (`:1226-1229`), so a
  settle with many waiters is quadratic.
- `spaces/rust/phi-service/src/lib.rs:1003-1036`: each look of a parked `events` call commits and builds canonical keys
  over all waiters; `lib.rs:838-854` (`resolve_record`) commits for what is a read.
- `spaces/rust/phi-service/src/background.rs` (`deliver_events`) sets `outbox_bytes = None` after delivery, so the next
  budget check serializes the whole outbox again; subtract the delivered bytes instead.
- `spaces/rust/phi-core/src/state.rs:262-271`: a push copies the field bucket; `:216` (`of_type`) rebuilds by full scan
  (see S4).

### Duplicate code

- **[FIXED 2026-12-01: over `phi_json::safe_integer_of`; `snapshot.rs` already used phi_json]** `spaces/rust/phi-core/src/mailbox.rs:12` (`safe_integer`) and `spaces/rust/phi-core/src/snapshot.rs:34` repeat
  `phi_json::safe_integer` (`spaces/rust/phi-json/src/lib.rs:336`); `mailbox.rs:259` inlines it a third time;
  `spaces/rust/phi-host/src/recovery_rpc.rs:98` already shows the one-line wrapper over phi_json.
- **[FIXED 2026-12-01: entry.rs uses phi-core's; the phi-host copies differ in meaning (NaN and Infinity, JSON text of objects) and stay]** `spaces/rust/phi-service/src/entry.rs:91` (`js_string`) duplicates `spaces/rust/phi-core/src/space.rs:69`
  (`pub fn js_string`) arm for arm (same `String(v)` semantics); entry.rs can import the phi-core one. Two more copies in phi-host (`workers.rs:21`, `control_recovery.rs:468`).
- **[FIXED 2026-12-01: `use phi_json::hex`]** `entry.rs:149` (`hex`) is a pass-through to `phi_json::hex`.
- `Template::from_json` of the same stored registration template is done in several call paths of `space.rs`
  (`:158-159`, `:934-950`, `:1105-1124`); one parsed template per registration removes both the duplicate and the cost.

### Dead code

Used only by tests:
- `Space::list_page` (`spaces/rust/phi-core/src/space.rs:2455`): only caller is `spaces/rust/phi-core/src/driver.rs:106`,
  the differential test driver; the service never calls it (TS keeps `core.listPage` for `client.ts`, the Rust side has no
  such client).
- `spaces/rust/phi-core/src/driver.rs` as a whole is test tooling compiled into the library (no `cfg(test)`/feature).
No production-dead code found in the files read (rg over the repository for the other `pub` items not done exhaustively).

### Not read

- phi-core: `admin.rs`, `restore.rs`, `run_gates.rs`, `member.rs`, `member_transition.rs`, `policy.rs`, `routing.rs` not
  read; `driver.rs` only lines 1-120; `space.rs` lines 1-95 not read.
- phi-service: `entry.rs` lines 1-150 skimmed only for helpers, lines 1115-2358 not read (erasure/compaction/replication
  paths); `lib.rs` lines 1-160 not read (only 160-1757 and the parts from 900 on).
- phi-store: `sync.rs`, `sync_store.rs`, `primary.rs` only grepped (prepared statements, scans already reported);
  `parts.rs` lines 1-60 only.
- phi-space-server: `member.rs` lines 100-215 read, rest of it, `control_host.rs`, `replica_tool.rs` only grepped for
  panics and log lines.
- phi-spaces-client: read in full.


## 1.8 Third pass: Core Rust: phi-space-server member, control host and replica tool

Re-read by a second reader: the replica tool takes the first primary/sync Space of the config (`spaces/rust/phi-space-server/src/replica_tool.rs:40`) and the NetBird client accepts `http://` and sends the token with it (`spaces/rust/phi-host/src/gate.rs:119-127`).

Read in full: `spaces/rust/phi-space-server/src/member.rs`, `control_host.rs`, `replica_tool.rs`, `main.rs`, `register.rs`,
`recovery.rs`. Read for context: `phi-space-host/src/lib.rs:31-43`, `stopping.rs`; `phi-host/src/tls.rs:30-48`, `gate.rs:50-154`,
`entry_pump.rs` (all), `boot.rs:146-197`, `remote.rs:150-200`, `root.rs:200-239`, `:415-431`, `sync_space.rs:245-272`, `:406-440`,
`replica_transitions.rs` (grep), `delegation.rs:320-344`; `phi-store/src/sync.rs:134-149`, `sync_store.rs:34-39`;
`spaces/test/testbed/local-federation/replica-host.ts:75-129`, `provision.ts:67`. `cargo check --offline -p phi-space-server`: clean.
Paths below are under `spaces/rust/` unless they start with `spaces/` or `docs/`. Items of 1.2, 1.6 and 1.7 are not repeated.

What each mode listens on (VERIFIED):
- Plain (`main.rs:50-63`): `--listen unix:PATH` (socket 0600, `phi-wire/src/lib.rs:491`) or `tcp:HOST:PORT`, any address incl.
  `0.0.0.0`, no TLS, no authentication, one peer `local` with every role (`Options::single_peer`). By design ("whoever can
  reach the socket uses the space", `main.rs:2`); nothing refuses a non-loopback TCP address.
- `--member` / `--control`: one gated TCP listener on `listen.host:port`, plain TCP (transport security is the NetBird
  WireGuard overlay). The host must be this host's own NetBird peer (`member.rs:310`, `:313`, `control_host.rs:105`, `:108`),
  so a wildcard bind is refused at start. Beside it: the replica listener of each primary/sync Space on the same IP
  (`member.rs:237`, signed transport), the private recovery Unix socket (directory 0700 checked,
  `phi-host/src/recovery_rpc.rs:104-106`). A control host that is not its main store's primary listens only as a replica
  (`control_host.rs:302-311`).
- `--replica-tool`: no listener; outbound mutual TLS to the register and fencing service named in the request, signed replica
  transport for `set-standby`.

### Security

Ranked, most severe first.

- **The NetBird management URL may be `http://`: the API token goes in clear and the peer directory (layer A identity and
  roles) is unauthenticated. Code VERIFIED, gain SUSPECTED. Medium.**
  - `member.rs:178-182` (also used by `control_host.rs:96`) passes `management.url` unchecked to `Netbird::new`
    (`phi-host/src/gate.rs:51-56`); `get` accepts `http://` (`gate.rs:119-127`) and sends `Authorization: Token …` over plain
    TCP. The local test bed provisions `http://…:8080` (`spaces/test/testbed/local-federation/provision.ts:67`). TS parity
    (`spaces/src/gate.ts:62`, no scheme check).
  - Input: the answer of `GET /api/peers`. Precondition: a position on the path between the host and the management server
    (the management API is reached outside the overlay). Gain: the token (management API access), and the IP -> peer id /
    group mapping the gate turns into roles (`set_group_roles`, `member.rs:191-197`). Not checked: which roles a peer gets
    from groups alone without a key proof, so how far a forged directory reaches past layer B.
  - Fix direction: refuse `http://` outside a test flag, as the key files are refused when not private.

- **The replica tool works on the first primary/sync Space only; `wipe` always moves the first Space's directory.
  VERIFIED. Medium (operator).**
  - `replica_tool.rs:40` takes `syncSpaces[0]`; the request has no field that names a Space. On a Member with two or more
    primary/sync Spaces, `promote`, `degrade` and `set-standby` of the second are impossible with the production tool, and
    a `wipe` meant for another Space renames the first one's directory (`:49-53`). TS test-bed parity
    (`spaces/test/testbed/local-federation/replica-host.ts:91`), but there it is a test tool.

- **The register and the fencing service come from the request, not from the host's provisioned `registerTls`.
  VERIFIED (code), consequence SUSPECTED. Medium-low (operator).**
  - `replica_tool.rs:86` (`register`), `:101-102` (`fencing`): both TLS lines, CA included, are taken from the REQUEST
    argument. The config's own `registerTls`, which the hosts' boot guards read (`member.rs:66-78`), is ignored. A request
    copied from another environment (or from the test bed) writes the promotion's boot permits into a register the hosts do
    not read: the new primary then stays `BootBlocked`, or another environment's host is changed. Not checked: whether the
    two registers would share a CA in practice. The request is argv (visible in `ps`), but carries only paths, no secrets.

- **The tool does not check that the daemon is stopped; the journal has no owner lock. Code VERIFIED, effect SUSPECTED.
  Low-medium.**
  - `replica_tool.rs:28-118` has no check; the header says "a host whose daemon is stopped" (`:1`). `SyncJournal::open`
    (`phi-store/src/sync.rs:139-149`) takes no exclusive lock (busy timeout only). The harness's owner lock
    (`phi-store/src/files.rs:66`, via `SyncStoreFile::open`) is held only while the daemon serves the Space as primary
    (`phi-host/src/sync_space.rs:251`, `:272`), so against a running standby or quarantine listener `promote`, `degrade`,
    `set-standby` and `wipe` run beside it. Not checked: how far the running `SyncSpace`'s in-memory journal view goes stale.

- **`wipe` of a control host's main store moves the journal but leaves the store. Code VERIFIED, effect SUSPECTED. Low-medium.**
  - With `--store`, `sc.dir` is `mainSync.dir` and the harness is the `--store` file (`replica_tool.rs:37`); `wipe` renames
    only `sc.dir` (`:50-51`). The next start opens a fresh journal from genesis (`control_host.rs:42`, `:52`) against a store
    that holds the old history's markers. Expected: `BootBlocked` at `control_host.rs:55-56` until the operator moves
    `<dir>.aside` back. Not run. `wipe` takes no transition id and no confirmation.

- **The Root reads its key file again for every new Member line, and a failure there ends the process at failover time.
  VERIFIED. Low-medium.**
  - `control_host.rs:248`, `:267`: `line_signer` is `key_of(&line_key, "keyFile")`, called at `phi-host/src/root.rs:216` and
    `:428` whenever a line to a new `member@host` is opened, i.e. after an adopted notice moves a Member to a new host.
    `key_of` calls `fail` (`member.rs:55-57`) -> `process::exit(1)` from inside a request. A key file whose mode, owner or
    link count changed after start (or that was removed) takes the control host down exactly at a promotion. It is also a
    blocking file read on the reactor. The same key is already loaded at start (`control_host.rs:244`).

- **A second fencing verify after the transition was committed. VERIFIED. Low.**
  - `promote` checks the proof itself (`phi-host/src/replica_transitions.rs:191`); `replica_tool.rs:109` verifies again
    after the journal changed, with a 240 s line (`:102`). If the fencing service is unreachable then, the tool exits 1 for
    a transition that is done; an operator who retries under a new id meets changed epochs. TS parity
    (`replica-host.ts:122`).

- **Fencing kind fixed to `container`. VERIFIED. Low (capability).** `replica_tool.rs:102`; the proof must carry the
  adapter's kind (`phi-host/src/replica_transitions.rs:56`, `:191`). The netcup adapter's proofs are kind `cloud`
  (`spaces/src/netcup-fencing.ts:70`), so the production tool cannot promote or degrade behind netcup fencing.

- **Panics: every mode aborts; no task dies silently from a panic. VERIFIED.** `main.rs:30` installs `abort_on_panic`
  (`phi-space-host/src/lib.rs:37-43`) before any mode. This corrects 1.7 S7 for this binary (the reaper and call tasks of
  phi-space-server do not survive a panic). Tasks that end or loop without a panic:
  - the resolver returns for good on `Excluded`, with one log line (`phi-host/src/sync_space.rs:427-430`);
  - an entry pump with a persistent mismatch (wrong `replicaId`) logs every 5 s forever (`phi-host/src/entry_pump.rs:133-136`);
  - the quarantine loop logs twice a second while the register is unreachable (`member.rs:260-269`); `follow_changes`
    every 15 s (`member.rs:133`). Bounded rate, unbounded log.
  - `process::exit(75)` (`member.rs:130`) and every `fail` inside a task skip `store.close()` and the journals' close:
    equivalent to a crash; acknowledged work is durable (Synchronous FULL). SUSPECTED, no loss found.

- **Config values unchecked where TS checks them. VERIFIED. Low.**
  - `entryReplication.pollMs` (`member.rs:501`): any number, `as u64`; TS requires 10..60000
    (`spaces/src/entry-replication-stream.ts:36`). `0` makes the pump poll the peer and read the register
    (`phi-host/src/entry_pump.rs:70`, `:105`) in a tight loop.
  - Ports: `as u16` with default 0 (`member.rs:51`, `:224`, `replica_tool.rs:25`, `register.rs:23`): a missing port binds an
    ephemeral one, 70000 becomes 65535. `takeoverWaitMs` (`control_host.rs:239`) and register `timeoutMs` (`member.rs:224`)
    unbounded.
  - The control host's own capability names are not checked (`control_host.rs:178-183`); the Member checks them
    (`member.rs:379-381`).
  - Unknown config keys are ignored silently (a typo such as `syncSpace` starts a host without its primary/sync Spaces);
    the header's "refused at the start, never ignored" (`member.rs:4-5`) covers only `root` (`member.rs:33`).

- **How a Member trusts its control host (VERIFIED, informational).** The control key is pinned from the config or the
  installed record (`member.rs:142-153`); policy, grants and instructions are verified against it. Peer keys from
  `keyLookup` are unsigned and trusted because the line goes to the control host's overlay IP
  (`phi-host/src/remote.rs:172-180`), so their integrity rests on WireGuard. The policy pin takes its issuer from the token
  itself (`member.rs:333`, `:336-339`): only the key is bound, the issuer field is not (no gain without the control key).

- **Found sound.** The config file and every key and token file go through `private_file` (O_NOFOLLOW, regular, one link,
  owner, no group/other bits; `phi-host/src/tls.rs:30-48`): `member.rs:39`, `:55`, `:180`, `:236`, `replica_tool.rs:96`,
  TLS identities (`tls.rs:71-72`), `recovery.rs:21`. Error texts carry paths and byte positions only (phi-json parse errors
  are positions; `Signer::from_key_file` says "invalid provisioned key"); no secret reaches a log line in these files. The
  control host checks its signer against the installed key (`control_host.rs:73-75`) and pins every Root Member endpoint to
  its directory peer and authority (`control_host.rs:188-199`). Register lines are mutual TLS with a pinned CA. Not
  checked: the owner of a `registerReadSocket` path (`member.rs:77`).

### Optimization

- **Entry pump: a register read per poll per peer. VERIFIED.** `phi-host/src/entry_pump.rs:64-77`, `:52-55`: every step
  (default every 2 s, `member.rs:501`) makes `entryDescribe`, `entryChanges` and a `BootGuard::refresh`, which reads
  `boot:`, one `erasure:` per Space and `authority:` from the register (`phi-host/src/boot.rs:146-167`). N peers, N register
  reads every 2 s. A failed read sets the guard's view to `None` (`boot.rs:162-164`), so every gated call of the host is
  refused until the next good read: more refreshes, more such windows.
- **Notice re-publish every 60 s even when unchanged. VERIFIED.** Member: a fresh grant plus a `replicaNotice` call per
  primary per minute (`member.rs:404-410`, `:545-555`); control host: a commit to the control Space per notice per minute
  (`control_host.rs:221-225`). Together with the reported "notices never removed" this is steady work.
- **Policy signature checked per new delegated operation. VERIFIED, small.** `member.rs:336-341` clones the token and
  verifies its signature at every call of `InstalledPolicy` (`phi-host/src/delegation.rs:333`). Cache by token identity.
- **Start: the same files and lines opened many times. VERIFIED, start only, but the clients live on.** `external_of` builds
  a separate register client five times (`member.rs:100`, `:120`, `:160`, `:235`, `:282`, plus `control_host.rs:77`), each
  with its own TLS line and its own batching; the installed register is opened five times (`member.rs:81`, `:98`, `:121`,
  `:143`, `:239`); the host key file is read up to eight times (`member.rs:328`, `:431`, `:435`, `:438`, `:494`, `:498` per
  peer; `control_host.rs:72`, `:174`, `:246`, `:247`, `:271`), each a separate copy of the private key in memory.
- **Blocking on the reactor:** the Root's `line_signer` file read (above); everything else in these files that blocks
  (SQLite opens, journal probe) runs before `serve`.

### Duplicate code

- The service options of a gated host, built three times: `member.rs:316-326` (`base`), `control_host.rs:110-114`,
  `:139-145` (`sync_make`).
- `MakeService` for a primary/sync Space: `member.rs:393-401` and `control_host.rs:136-152`, the same body.
- The `replica_config` closure: `member.rs:344-347` and `control_host.rs:128-131`.
- Capability names from the config: `member.rs:376-383` and `control_host.rs:178-183`, the second without the checks.
- `syncSpaces` parsing: `member.rs:228-230` (`sync_configs`) and inline at `control_host.rs:217`.
- A TLS register line from JSON: `member.rs:222-225` (`register_client`) and `replica_tool.rs:23-26` (`line`).
- "Read the boot record and compare `state`": `member.rs:261-262`, `:284-285`, `control_host.rs:45-46`.
- The installed-authority record read twice: `member.rs:104-105` and `:144-145`.
- Algorithm validated twice: `member.rs:294-297` (string compare, then `parse().expect`).
- The journal of a main store opened twice at start: probe at `control_host.rs:42-44`, then `SyncSpace::open` at `:52`.

### Dead code

Searched with rg over the whole repository (target and node_modules excluded), the local federation test bed and docs.
- **`Excluded::Revoked` is never constructed.** `phi-host/src/replica_transitions.rs:308`; the tool passes only
  `Excluded::Fenced` (`replica_tool.rs:107`), and `phi-host/tests/replica_transitions.rs` too. degradeToSingle with a revoked
  standby permit (described in `docs/rust-portierung.en.md:1075`) is unreachable and untested in Rust.
- **The `cloud` fencing kind is unreachable from the tool** (`replica_tool.rs:102`, above).
- **No production command releases a fenced host into quarantine (SUSPECTED consequence).** `set-standby` takes a target
  in quarantine, or active without an active permit (`phi-host/src/replica_transitions.rs:393`); a Member starts in
  quarantine only when the register says so (`member.rs:285`). `release_host_to_quarantine` (already reported as test-only
  in 1.6) has no tool command; the test bed does it with a TypeScript driver
  (`spaces/test/testbed/local-federation/replica.ts:148`, `replica-driver.ts:68`). Not checked: whether anything else
  moves a `fenced` boot record on (the fencing service's unfence); if nothing does, with Rust only an old primary has no
  way back to standby.
- **`--recovery-only CONFIG.json`** is read only for `mode` (`recovery.rs:169`, `:172`); everything else of it is unused.
- **Answer to an open SUSPECTED item of 1.6:** `SyncSpaceConfig.store` is set, at `control_host.rs:287` (the main store).
- Every CLI flag has a caller: `--agent-host` (docs/m1-mobile.en.md:44), `--peer`, `--tls-register`, `--control`, `--member`,
  `--replica-tool`, `--recovery-only` (test bed), `--test-hooks` (tests). Every config key read here is provisioned by the
  test bed or documented.

### Not read

- `phi-space-server/src/hooks.rs` (covered by 1.2 and 1.7).
- phi-host internals behind the calls: `SyncSpace` (beyond the lines above), `Root`, `ControlHost`, `follow_control_host_change`,
  `RegisterClient`, `serve_register`; the role mapping of the gate (needed to size the first finding's gain).
- Not run: no binary was started, so every "effect SUSPECTED" above is from the code only.


## 1.9 Third pass: Core Rust: phi-core admin, restore, run gates, members, policy, routing

Re-read by a second reader: the generation list of a restore is de-duplicated by a linear search (`spaces/rust/phi-core/src/restore.rs:271-276`), `declared_supertypes` recurses without memoization (`spaces/rust/phi-core/src/member.rs:38-54`), and run gates stop at 256 per Space (`spaces/rust/phi-core/src/run_gates.rs:182-184`).

Read in full: `spaces/rust/phi-core/src/admin.rs`, `restore.rs`, `run_gates.rs`, `member.rs`, `member_transition.rs`,
`policy.rs`, `routing.rs`, `driver.rs` 110-207. TS compared: `spaces/src/restore.ts`, `member-transition.ts` (in full),
`routing-semantics.ts` (`declaredSupertypes`, `hrw`, table lookups). Callers traced in phi-host (`data_admin.rs`,
`recovery_controller.rs:140-195`, `control_recovery.rs:80-120`, `control.rs:360-440`, `:545-580`, `:655-700`,
`root.rs:745-790`) and phi-store (`host.rs:105-160`, `:565-590`). Measurements: scratch crate
`/tmp/claude-1000/-media-data-programming-phi-spaces/96f4d6a5-f945-4387-9737-91355a4f1a7a/scratchpad/audit3/bench`
(release, phi-core by path, in process). "TS parity" = `spaces/src` does the same.

Who calls what (none of these is reachable by a plain client frame; the role check is always the caller's, phi-core
checks no role):
- `purge_tasks`, `assert_quiescent`, `reserve_admin_header`, `erase_batch`: only `phi-host/src/data_admin.rs`, guarded by
  `authorize` = "peer is the one configured admin peer" (`phi-host/src/root.rs:749`) plus `assert_authority`. VERIFIED.
- `begin_restore`/`restore_batch`/`complete_restore`/`release_restored`: only `phi-host/src/recovery_controller.rs` and
  `control_recovery.rs` (operator role per audit 1.6). `member_transition_step`: only `control_recovery.rs:103`.
- `apply_run_gate`/`recover_run_gate`: only `phi-host/src/run_member.rs:99`, `:119` (signed control instruction, 1.6).
  A client cannot pause, resume or stop a run through phi-core; the signature/expiry/binding gaps are 1.6's.
- `validate_federation_policy`: `phi-host/src/control.rs:432` (`setPolicy`, a `Command` entry that only a proven admin with
  an active admin key may write, `control.rs:376-381`, `:578`), `:695`, `membership_control.rs:96`,
  `profile_transition.rs:93-94`. `write_member`/`search_members`/`normalize_federated_entry`: the Root per routed call
  (`phi-host/src/federated_space.rs:250-251`, `:554`, `:618`). `assert_member_write`: every write on a Member
  (`space.rs:1864`).

### Security

Ranked, most severe first.

- **R1. Restore's generations stage rebuilds a de-duplicated list with a linear search on every batch: seconds to minutes
  of owner thread per batch. VERIFIED, measured. High (Rust only).**
  - `spaces/rust/phi-core/src/restore.rs:271-276`: for every key of `invalidGenerations` and `rpc.generations` of the
    snapshot, `generations.iter().any(|g| g == k)`; O(G²), redone on each `restore_batch` call while the stage is
    `generations`. TS uses a `Set` (`spaces/src/restore.ts:80`).
  - Measured (the loop alone): 40,000 ids 2.7 s, 200,000 ids 92 s per call. Each batch admits about
    192 KiB / (id + 64 bytes) ≈ 1,900 ids, so 200,000 ids need about 100 batches of 92 s each, all inside
    `store.commit` on the host's owner thread (`recovery_controller.rs:163-178`): every other Space of the host stalls.
  - Input/precondition: a snapshot with many generations. `generation` is open to `observer` and `unpaired` (1.5: about
    115,000 records fit the claim pool, generations live 1 h); `invalidGenerations` of earlier restores and transitions is
    carried over and never pruned (R4). So an observer who inflates generations shortly before a backup makes a later
    restore of that Space take hours. Gain: denial of service of the recovery path and of the host during it.
  - Fix: build the list once with a `HashSet` (or keep it sorted with the cursor).
- **R2. Every restore batch re-hashes and clones the whole snapshot. VERIFIED, measured. Medium.**
  - `restore.rs:178` `digest_json(source)` (TS parity, `restore.ts:31`) and `:199` clones the whole `entries` array
    (Rust only) on every call; the host has already hashed the same source once more per call
    (`recovery_controller.rs:158-159`, plus loading it).
  - Measured, 60,000 entries of 1 KB (68.7 MB): digest 276 ms, clone 200 ms per batch; about 55 entries fit a batch, so
    1,091 batches: about 9 minutes of owner thread in 0.5-0.8 s blocks for the core part alone. Operator-triggered,
    no attacker gain beyond R1; listed because it blocks all Spaces of the host. Fix: verify the hash once per job, borrow
    `entries` (`source.get("entries").and_then(Json::as_array)` without `cloned`).
- **R3. A crafted (or careless) federation policy makes `validate_federation_policy` run exponentially long on the
  control host; a valid one costs tens of ms per Member write. VERIFIED, measured. Medium (admin input), TS parity.**
  - `spaces/rust/phi-core/src/member.rs:38-54` (`declared_supertypes`) recurses over every path of the supertype DAG
    without memoization; `policy.rs:59` allows 16 parents per rule and `:202` 128 rules, and the "at most 15 transitive
    supertypes" check (`policy.rs:223-226`) runs only after the full expansion.
  - Measured: rules `Ti` with supertypes `T(i+1)..T(i+16)`: 18 rules 82 ms, 20: 363 ms, 22: 1.9 s, 24: 7.2 s (×4 per two
    rules, policy 2.9 KB); at 40 rules it would not finish. Input: a `setPolicy` `Command`. Precondition: a proven admin
    with an active admin key (`phi-host/src/control.rs:376-381`, `:578`). Gain: the control host's supervisor (and owner
    thread) hangs; the command is not even refused. Same algorithm in `spaces/src/routing-semantics.ts:255-265`.
  - A policy that passes (16 types, each listing all types above it, 15 transitive) costs 25 ms per
    `declared_supertypes(T0)` call; `assert_member_write` (`member.rs:101`) runs it on every write of that type on a
    Member, `normalize_federated_entry` (`routing.rs:28`) on every routed write, and `search_members`
    (`routing.rs:150-155`) once per rule per search: 42 ms per routed search. Fix: memoize per policy (compute the
    closure of every type once at install), and cap the expansion before it runs.
- **R4. Historical claims and invalid generations are never pruned and count against `maxClaimBytes` for good.
  VERIFIED by reading, write cost measured. Medium. TS parity.**
  - `restoredClaims` and `invalidGenerations` are only ever added to (`restore.rs:259`, `:288-289`,
    `member_transition.rs:71-72`, `:99`, `:163`); the only removal is a principal erasure (`admin.rs:158-176`, `:327`). No
    sweep touches them (`claims.rs`). `claim_bytes` (`claims.rs:72-80`) adds both to the live pool, and each restore copies
    the snapshot's live claims and generations into history.
  - Consequence: restoring a Space whose claim pool was close to full (1.5: one principal can fill it) leaves the pool
    full permanently: every identified call of every principal is refused (`claims.rs:128`, `:190`, `:473`) with no
    expiry. Each further restore or authority transition adds more.
  - `invalidGenerations` lives in the head (not a part, `phi-store/src/parts.rs:39-52`) and `claim_bytes` serializes it
    whole on every call (`claims.rs:73`), which runs on every write via `overhead_bytes` (`space.rs:889`) and every
    identified call. Measured: plain write 7.7 µs with none, 0.29 ms with 10,000, 3.3 ms with 100,000 invalid
    generations (SQLite or memory alike).
  - Fix: give historical claims the claim's own expiry (`claimResultMs`), keep invalid generations only for
    `generationAdmitMs`, keep a tally instead of serializing.
- **R5. Run gates are never removed: 256 runs per Space for its whole life. VERIFIED by reading. Low-medium. TS parity.**
  `spaces/rust/phi-core/src/run_gates.rs:182-184` refuses a new gate at `MAX_RUN_GATES` = 256; no code removes an entry
  of `runGates` (rg over phi-core, phi-host, phi-service, `spaces/src`), not even a stopped one; `purge_archived`
  (`admin.rs:100-102`) only reads them. After 256 prepared runs the Space can never run another; restored gates
  (`run_gates.rs:385-396`) count too. Not in 1.6's list of caps (that one is the run controller's 256 commands).
- **R6. `hrw` canonicalizes the routed value once per Member. VERIFIED, measured. Low-medium. TS worse (hash inside the
  sort comparator, `routing-semantics.ts:93-98`).** `member.rs:25-26` clones and canonicalizes `[value, id]` for every id;
  the value is a client field (`routing.rs:105-106`, `member.rs:116-117`) or template field (`routing.rs:136-137`).
  Measured: 60 KB value, 128 members: 21 ms per call. Precondition: a rule `expand` by field with many Members; any
  writer (routed write: Root, then again on the Member) or reader (search on the Root, template up to one frame).
  Production use of federation by the applications not checked. Fix: canonicalize the value once and hash
  `prefix + id + suffix`.
- **R7. Control restore decides by `type` only, and keeps other control types live. VERIFIED by reading, low, TS parity.**
  `restore.rs:204`, `:208-214`: the skip list (`Enroll`, `Bootstrap`, `Command`, `RouterLease`, `FederationPolicy`) and the
  revocation of `PeerKey`/`Member` compare `type_`, not the supertypes; every other type (for example the directory
  types `Capability`, `MemberStatus`) comes back live and without `restoredUnverified` (only a data restore sets it).
  The snapshot is hash-pinned by the operator, so this needs an entry already in the control Space carrying such a
  supertype; admins write only `Command` entries and `control.rs:381` checks only `type`, not `types` (that path is
  phi-host's, not checked further). `EntryRec::from_json` (`restore.rs:203`) validates shape only: restored entries are
  not checked against `maxTypeChars`/`maxTypes`, and owners are kept as in the snapshot (by design).
  `import_restored_gate` takes the run id from the gate's own `runId` field, not from the map key (`run_gates.rs:372`), so
  a gate without `runId` lands under `""`; snapshot data only.
- **R8. Prototype-like names: Rust safe, TS differs. VERIFIED (Rust), SUSPECTED (TS).** All Rust lookups are map lookups;
  `policy.rs:19` additionally refuses `__proto__`, `constructor`, `prototype`. TS looks up `table[id]` on plain objects
  (`routing-semantics.ts:128`, `:148`, `:328`): a default Member named `toString`/`valueOf` passes TS's "registered"
  check where Rust refuses it (whether TS builds `table` with a null prototype was not checked). Admin input only.
- **Panics: none reachable from a client frame found.** Checked: `admin.rs:66` (`expect("listed")`, ids taken from the
  same entries), `:122`, `:188`, `:247`, `:253`, `:360`; `restore.rs:18` (`b[0]` behind `!is_empty`), `:26`, `:99`
  (`digest_json` of numbers checked finite), `:182`, `:193`; `member.rs:172` (txn checked by `require_txn`,
  `space.rs:2031`, or just created, `space.rs:1340-1352`), `:178`; `run_gates.rs:100`, `:122`, `:215`, `:235`, `:275`,
  `:377`; `routing.rs:174` (64-hex digest). `as usize` of `rnum("cursor")` (`restore.rs:201`, `:278`, `:304`) saturates on
  NaN/negative to 0. `driver.rs:155` `max as usize` is test-driver only.
- **Admin effects: sound in the files read.** Erasure is fenced (`adminMaintenance`) and needs a quiescent Space; every
  mutation is charged (`admin.rs:39-51`); a removed entry is not logged (`admin.rs:381`), the history phase then drops the
  whole log (`:390-395`); TS parity (`data-admin.ts:159`).

### Optimization

- `restore.rs:22-27` (`page`): for a snapshot map in memory, every page of 64 collects every key after the cursor and sorts
  them all; a batch reads several pages, so the claims stage sorts the whole map many times per batch (TS sorts once per
  call, `restore.ts:58-59`). VERIFIED by reading, not measured.
- `restore.rs:248`, `:282`, `admin.rs`-free: `sized_entries()` walks every entry for each claim and each generation
  restored (TS parity). VERIFIED by reading.
- `restore.rs:51-56` with `claims.rs:73`: while historical claims are held in memory (a memory store; on SQLite only
  inside the commit that wrote them, `phi-store/src/host.rs:576-583` adopts them afterwards), `restored_bytes` clones and
  serializes all of them on every `claim_bytes` call, ignoring the tally. Measured on a memory Space: plain write 11 µs
  with none, 29 ms with 10,000, 151 ms with 50,000 historical claims. TS parity in shape (`claims.ts:258-263`), the clone is
  Rust only. VERIFIED, measured.
- `member_transition.rs`: one claim, one historical claim or one generation per step, each step a separate operator
  round trip that also serializes the whole Space (`phi-host/src/control_recovery.rs:90`, `:103`); the memory branch
  (`:126`) and the generations stage (`:62`) search from the start each step, O(N²) over the transition. TS parity.
  VERIFIED by reading.
- `admin.rs:66-81`: `purge_tasks` finds each task by a linear `position` three times and removes with `Vec::remove`:
  O(tasks × entries) (TS parity, 1.5). `admin.rs:244-246`: the mailboxes phase looks up each box key by a linear
  `position`, O(boxes²) per batch, and the number of boxes is unbounded (1.5); not measured, the similar loop of R1 runs
  at about 3 ns per comparison, so 100,000 boxes are about 15 s per batch. `admin.rs:286-302`: with claims on disk and
  none affected, one batch reads the whole claim table (bounded by the pool). VERIFIED by reading.
- `admin.rs:225`: the whole outbox is cloned per batch of the registrations phase; `run_gates.rs:169`: the gate is cloned
  per command (small). Minor.

### Duplicate code

- `admin.rs:158-176` (`remove_restored`) and `restore.rs:59-77` (`set_restored`): the same tally, disk write, map write and
  undo-log code; one function taking `Option<Json>` (that is what `put_restored`, `admin.rs:178-183`, wraps).
- The byte size of a key: `admin.rs:36` and `member_transition.rs:11` (`key_bytes`), inline at `restore.rs:65-66`, `:246`,
  `:280`. Error constructors redefined: `restore.rs:10-11`, `member_transition.rs:9-10` beside `space::permission`,
  `space::exhausted` (used by `admin.rs:9`).
- `or_null`: `run_gates.rs:136`, `:296`, `:347`. The authority lookup (`acceptedAuthorityId` or membership's)
  `run_gates.rs:137` and `:298`. `valid_id` (`run_gates.rs:17`) is another copy of the id checks listed in 1.6.
- `sorted`: `member.rs:15-18`, `policy.rs:29-33`, `routing.rs:17-21`. `members`/`rule_members`: `policy.rs:22-27` and
  `routing.rs:117`. The rule lookup by type: `member.rs:33`, `:42`, `routing.rs:58`.
- The "fits the document" check `overhead + cost + entries <= maxDocBytes`: `member_transition.rs:24`,
  `restore.rs:248`, `:282`, `run_gates.rs:149`. The "page until an unmarked one" loop twice in
  `member_transition.rs:113-120`, `:147-154`.
- The "still reserved" test `taken_by || written_under || read_by`: `admin.rs:72`, `:113`.

### Dead code

Searched with rg over `spaces/`, the applications' Rust workspaces and their tests.
- **Used only by tests or the test driver:** `Space::purge_archived` (`admin.rs:90`): only `driver.rs:155` and
  `phi-core/tests/run_gates.rs:179`; phi-host has no `purgeArchived` (the TS `space-lifecycle.ts:97` has one, used by the
  help site's admin, `help-site/server/admin/admin-controller.ts:701`), so a Rust host cannot empty an archived Space before
  deleting it. `routing::call` (`routing.rs:191-207`): driver only. `put_restored` (`admin.rs:178`, already in 1.2).
  `restored_on_disk` (`restore.rs:33`) is `pub` for `phi-store/tests/store_walk.rs` only (used internally otherwise).
  `driver.rs` as a whole (1.7).
- **Never effective:** `restore.rs:161` (`set_restore`) has one caller (`:330`) that could use `rset`. Nothing entirely
  unreferenced found in these files.

### Not read

- `space.rs` and `state.rs` only at the lines cited (`EntryRec::from_json` not read, so restored-entry validation beyond
  shape is SUSPECTED); `claims.rs` lines 50-80 only; `mailbox.rs` not read.
- phi-host callers read only at the lines listed above; the signature checks of run gate and membership instructions are
  1.6's. TS `data-admin.ts` only by grep, `member-admission.ts` and `federation-policy.ts` only by grep.
- Not run: a restore or transition through phi-host; R1 and R2 were measured on the core loops and functions directly.


## 1.10 Third pass: Core Rust: sync journal, primary gate, entry replication (rest)

Re-read by a second reader: `insert` indexes the configuration list cached at open (`spaces/rust/phi-store/src/sync.rs:296`), and the entry pump runs a whole compaction in one owner call (`spaces/rust/phi-host/src/entry_pump.rs:146`, `spaces/rust/phi-service/src/entry.rs:2118`).

Scope: `spaces/rust/phi-store/src/sync.rs`, `sync_store.rs`, `primary.rs` read in full; `spaces/rust/phi-service/src/entry.rs` read in full (lines 1-1115 for context, 1115-2358 line by line). Context read: `phi-store/src/writer.rs:150-279`, `phi-host/src/sync_space.rs:120-440`, `phi-host/src/entry_pump.rs`, `phi-host/src/replica_transport.rs` (admit/verify), `phi-space-server/src/replica_tool.rs:1-80`, `phi-json/src/lib.rs:140-236`. Read-only; nothing in the repository was changed. Measurements: scratch crates in `/tmp/claude-1000/-media-data-programming-phi-spaces/96f4d6a5-f945-4387-9737-91355a4f1a7a/scratchpad/audit3/` (`jpanic`: journal; `ecompact`: entry replication on an SQLite store), release builds, `cargo --offline`. "TS parity" = `spaces/src` does the same. Findings already in sections 1.4, 1.6, 1.7 are not repeated unless the Rust side is worse.

Reach in production (rg over all Rust workspaces): of the entry controller only `describe_stream`, `stream_changes` (served by `phi-host/src/gate.rs`), `record_peer_vector`, `start_stream_import`, `stream_import_status`, `import_stream_page` and `compact` (`phi-host/src/entry_pump.rs`) plus the merge calls of `phi-service/src/lib.rs` are wired. The snapshot transfer API and the erasure API are reached only from `phi-service/tests/entry_walk.rs` (see Dead code).

### Security

Ranked, most severe first.

- **E1. Periodic entry compaction blocks the host's owner thread for seconds, growing quadratically with the history (VERIFIED, measured; Rust only in this form).**
  - `spaces/rust/phi-host/src/entry_pump.rs:146` runs `c.compact(...)` inside one `owner.with` call. `compact` (`spaces/rust/phi-service/src/entry.rs:2118-2144`) runs `compaction_status` twice, `start_compaction` and `finish_maintenance` (`:1861-1879`), which loops up to 100 000 `advance_snapshot_maintenance` commits without yielding. Each copy step (`:1720-1750`) materializes the whole history (`materialize_in`, `:1726`), re-packs the whole snapshot (`pack_snapshot`, `:1732`) and compares it canonically (`:1733`) only to write one page; the publication step re-reads and compares all pages again (`:1752-1755`). So one compaction costs pages x history, and nothing else on that host is served meanwhile.
  - TS awaits each commit (`spaces/src/entry-replication.ts:575`, `:674-681`), so other calls interleave there; the algorithm itself is TS O2.
  - Measured (`ecompact 1500 2000 1480`: 1 500 lww puts of 2 KB, 1 480 distinct keys, about 3.2 MB of history, 20 changes droppable): `compact` took **3 794 ms** in one call. Default history bound is 16 MiB (`entry.rs:428`), about 190 pages of 88 KiB: by the same shape, tens of seconds to minutes per run.
  - Trigger: any Space with entry replication once a few changes are droppable; it repeats every `compactEveryMs`. Any replica peer can make changes droppable (S2 of 1.4). Gain: host-wide stall of every call of every Space of that host.

- **E2. A journal written by a second process makes the host panic inside an open journal transaction (VERIFIED, reproduced).**
  - `spaces/rust/phi-store/src/sync.rs:297`: `insert` takes `self.configs[(r - 1.0) as usize]` for every revision `<= head + 1`, where `head` comes from the file (`:294`) but `configs` is the in-memory list built at `open` (`:181`, `:313`). If another process appended an entry since this `SyncJournal` was opened, the index is out of range.
  - Reproduced (`jpanic`, `src/main.rs`): two `SyncJournal`s on one file; B seals and applies revision 1; A's next `seal` panics: `index out of bounds: the len is 1 but the index is 1` at `sync.rs:297`.
  - The panic happens between `BEGIN IMMEDIATE` and `COMMIT` (`:187-193`), so the connection keeps its write lock; on the primary it happens on the writer thread (`primary.rs:145` from `writer.rs:218`), on a standby in the listener task (`accept`, `sync.rs:395`). Afterwards every journal transaction of that process fails ("cannot start a transaction within a transaction"/locked).
  - Precondition: the operator runs `phi-space-server --replica-tool` (`spaces/rust/phi-space-server/src/replica_tool.rs:54`), e.g. `promote`/`degrade`/`set-standby`, while the daemon still runs. The tool says "a host whose daemon is stopped" (`:1`) but nothing enforces it: no file lock anywhere (rg `flock|lockfile|create_new`: none). Gain: none for an attacker; an operator mistake crashes the writer and leaves the Space unserved until restart. TS throws instead of panicking (not re-run).

- **E3. Merge writes cost O(history) on the owner thread: about 100 ms per write at 3 MB (VERIFIED, measured; extends 1.7's unmeasured item).**
  - `mutate` (`entry.rs:900-973`) materializes all segments and overlay, `append` (`:662-780`) rebuilds `known`, sorts per origin, runs `apply_erasures` and serializes the whole state (`:775`), and `commit` (`:786-812`) canonicalizes the state document twice and writes it whole.
  - Measured: the last `mutate` at 1 500 events of 2 KB took **88.7 ms** (4 keys) and **101 ms** (1 480 keys); 20.6 ms at 500 x 1 KB. `read` with 1 480 visible keys: 34.8 ms (linear `winners.find`, `:1026`). At the 16 MiB bound a single merge write is several hundred ms.
  - Each idle pump poll per peer also costs full materializations: `describe_stream` and `stream_changes` on the source (`:2171-2197`, both via `state`), `import_stream_page` on the receiver even for an empty page (`:2331` -> `import_in`, `:974-988`, then two canonical serializations of the state in `commit`, `:791`).
  - Precondition: write right on a merge type (member/host) or being a replica peer. TS parity for the algorithm (1.4 O1).

- **E4. Erasure keeps an unsalted hash of every erased mutation, the erased principal in clear text, and the erase events for ever (VERIFIED; TS parity by design, `spaces/src/entry-replication.ts:152`, `:168-171`).**
  - `redact` (`entry.rs:585-598`) replaces only `mutation`: `argumentHash` = SHA-256 of the original canonical mutation, fields included (`:909`, `:959`), stays, as do `requestId`, `clock` and `owner` (copied into the redacted form, `:588`). Anyone who can read the replica's documents or stream can confirm a guessed field value by hashing candidate mutations. 1.4 S6 named only `keyHash`.
  - `erase` events carry `principal` and are never dropped by compaction (`plan` skips them, `:2024-2025`, `:2067`), so each erasure leaves the erased identity in clear text on every replica, and every `materialize` pays `apply_erasures` events x erases (`:600-620`). With S2 of 1.4 (any replica may emit erases) this is also an amplifier for E3.
  - Not removed either: aborted import chunks are set to `{page: null}` but never retired (`:1517-1521`), so their rows stay (test-only path, see Dead code).

- **E5. A pre-seal refusal fails the primary's whole store, and the Space then answers `CommitSealed` for a revision that is already applied (VERIFIED code; TS parity for the failure, `spaces/src/store/sqlite.ts:286`; the reported revision SUSPECTED as Rust only).**
  - `writer.rs:221-222` sends every `seal` error to `fail`, which sets `failed` for good (`:214`), even when nothing was sealed. `seal_batch` asks the register on the writer thread (`primary.rs:112`, `:139`, via `sync_space.rs:241-250` `get_blocking`), so one register timeout or a short network cut fails every commit of the batch and the store.
  - The resolver (`spaces/rust/phi-host/src/sync_space.rs:408-438`) then closes and reopens it with back-off from 1 s. With no sealed candidate, `sp.sealed()` is `None` and `:412` falls back to the journal head, an applied revision with an empty hash, so callers get `CommitSealed` naming a commit that is not in doubt. Not checked: what clients do with that revision.
  - Who: no attacker; a flaky register line. Gain: Space-wide write outage of at least one second per register hiccup.

- **E6. The standby applies any delta whose `t` it does not know as a `store_meta` write, so the "batch must not touch the marker" check can be bypassed (VERIFIED; TS parity, `spaces/src/store/sqlite-ops.ts:40`).**
  - `validate` (`sync.rs:289`) refuses only deltas with `t == "meta"` and a `sync-marker:` key (`own::touches`, `:108`); it never checks the type of the other deltas (except bootstrap chunks, `:272`). `SyncStoreFile::commit` (`sync_store.rs:58`) writes every unknown `t` (or none) as `store_meta(key, value)`.
  - Input: an entry whose deltas contain `{"t":"x","key":"sync-marker:<id>"|"format_version"|"commit_seq"|…,"value":…}`. Precondition: the signed primary of the Space (a compromised or buggy primary host). Gain: overwriting the standby's store bookkeeping (format version, store id, ledger marks, another Space's marker) when the standby materializes, beyond the rows a primary may write anyway. Low.

- **E7. A failed bootstrap verification is skipped on the next try (VERIFIED; TS parity, `spaces/src/primary-sync.ts:303-308`).**
  - `apply` (`sync_store.rs:102-118`) commits the last bootstrap chunk and only then compares `capture()` with `storeHash` (`:115`). If they differ it returns an error, but the data and marker are already committed; the next `apply` of the same entry finds the marker bound (`:105`) and marks it applied without the comparison. A restart therefore turns "the bootstrapped replica differs" into an accepted replica. Only `bootstrap_primary_sync` and standby materialization reach it; bootstrap is test-only in Rust (Dead code). Low.

- **E8. A single regressed vector stops compaction for that peer's incarnation for good (VERIFIED; TS parity by design, `spaces/src/entry-replication.ts:611`, `:625`).** `record_peer_vector` (`entry.rs:1956-1963`) makes `regressed` sticky per incarnation; `plan` (`:1985-1986`) then blocks. The history grows to `max_history_bytes` and `append` refuses every write ("replica history is full", `:775-776`). Input: one `entryDescribe` answer with a lower vector from any pinned peer, or a peer restored from a backup. Gain: the Space stops taking merge writes until that peer gets a new incarnation.

- **E9. Snapshot receipts with a far-future `expiresAt` never go (VERIFIED code; latent: transfer API is test-only; TS parity).** `validate_manifest` (`entry.rs:1168`) only requires a safe integer; `forget_snapshot_receipt` (`:1898`) and `compact` (`:2123`) drop only expired receipts. 16 begun-and-aborted imports fill `transfers` (`:1352`), and from 17 receipts `start_maintenance` refuses (`:1645-1647`), which also blocks `complete_erasure` (`:1597-1605`). Becomes real if `beginSnapshotImport` is ever wired to peers.

- **E10. Journal file mode errors are ignored (VERIFIED, low; Rust worse than TS S10).** `sync.rs:139-148`: the parent directory gets 0700 only when created, the file 0600 only after `Connection::open` created it with the umask, and both `set_permissions` results are dropped (`let _`), where TS `chmodSync` throws. The symlink check (`:143`) and the open are separate steps. `sync_space.rs:129` re-sets the directory to 0700, also ignoring errors.

- **Checked, no finding.**
  - Entry binding: the hash covers version, config (epoch and version), revision, previousHash, batchHash, all deltas and validatedAt (`sync.rs:280-283`); the marker binds configHash, revision, batchHash, previousHash (`:286-288`). A replay at a stored revision is validated against that revision's configuration and accepted only if byte-identical (`:297-302`); a gap or fork is refused (`:303`); bootstrap chunks must start the chain without gaps (`:307-308`); a configuration entry must be the exact successor (`:82-90`, `:276-277`).
  - Old primary after promotion: `seal_batch` asserts the register permit before sealing and again after the ACK (`primary.rs:112`, `:139`, `:154`); a v1 entry of the old configuration at the promotion's revision is refused by the promoted host ("immutable commit revision changed" or "history gap or fork").
  - Standby: accepts only entries naming it as standby (`sync.rs:399-401`), after the register permit for the entry's configuration (`:402`, `sync_space.rs:153-156`); stores before it ACKs, `synchronous=FULL` rollback journal.
  - Crash order on the primary: seal (FULL) -> ACK -> rows and marker in one WAL transaction (FULL by default, `writer.rs:62`, `:225-231`) -> `mark_applied` (FULL). Every gap is recovered: data written but not marked (`sync_store.rs:105`, `:181`), sealed but not written (`:197-212`). A torn last entry cannot exist (SQLite transaction); a corrupt file is refused at `open` (`sync.rs:173-183`).
  - Peer bytes: non-finite numbers (`1e400` parses to infinity, `phi-json/src/lib.rs:235`) would panic in `sync.rs:34-37` (`expect`), but `replica_transport.rs:59-66` refuses them at the signature check first. Stream pages: every `unwrap` in `import_stream_page` (`entry.rs:2296-2305`) sits behind a check that short-circuits; pages are bounded to 256 KiB and 1024 events, the budget to about 88 KiB (`:2305`, `:2309`); `copy` bounds depth to 64.

### Optimization

- **The journal table is summed twice per replicated commit, measured (VERIFIED; TS O3, now with numbers).** `insert` sums all intents (`sync.rs:310`) and then drops the cache (`:314`), so the owner thread's next `admit` sums again (`primary.rs:62` -> `sync.rs:226-231`) while holding the journal mutex the writer needs. Measured (`jpanic --bin scan`, 320 entries of 200 KB): at 64 MB `history_bytes` takes **24 ms**, and `seal` grew from 5.7 ms to **26.5 ms** with the history. Keep a running total (add `encoded.len()` on insert).
- **A seal serializes and copies its batch about a dozen times (VERIFIED; TS O4 shape, Rust specifics).** Per batch of up to 240 KiB: `hash(&rows)` (`primary.rs:135`), a clone (`:140`), `deltas.to_vec()` (`sync.rs:332`), a slice clone and hash (`:341-342`), `copy` = canonical + parse (`:342`), `hash(&body)` (`:323`), in `validate` canonical of the whole entry (`:257`), a clone of the whole object (`:280`) with its hash, another batch clone and hash (`:282-283`), `canonical(i)` again for the row (`:309`), `copy(&body)` (`:326`) and `copy(&sealed)` for the peer (`primary.rs:149`); the previous entry is parsed in full twice only to read `batchHash`/`version` (`primary.rs:125`, `sync.rs:304`). `head()` hashes the configuration on every call and is called three times per seal (`head_revision` too, `:240`).
- **`open` holds the whole journal twice and validates it serially (VERIFIED; TS O6, measured).** `sync.rs:167-171` collects every row as `String`, then parses and validates each; reopen of the 64 MB journal took **701 ms**.
- **`capture` holds three copies of the store (VERIFIED, Rust specific).** `sync_store.rs:84` digests `Json::Array(writes.clone())` and `:85` returns `writes.iter().map(copy)` (canonical + parse of rows that came straight from SQLite). Bootstrap calls it up to four times (`:115`, `:141`, `:161`, `:170`, the last only to count rows; TS O10).
- **Compaction planning is quadratic in keys and drops (VERIFIED code; not measured at scale).** `plan` groups lww events with a linear `groups.iter_mut().find` (`entry.rs:2030`, events x keys), the fixpoint loop clones `drop` per pass and uses `drop.contains`/`drop.retain` (`:2081-2105`, `:2093`, `:2102`), and `compaction_status` runs it twice per `compact` (`:2136`, `:2143`). `vector_of` is fine. Measured at 1 480 keys: 24 ms per `compaction_status`.
- **Snapshot import re-materializes and re-validates everything per page (VERIFIED; TS O2).** `import_snapshot_page` (`entry.rs:1408-1411`) materializes the history, reloads all staged pages and re-appends them; `start_snapshot` (`:1290`) and maintenance (`:1671`) pack the whole history to learn the manifest.

### Duplicate code

- The `{revision, hash, configHash}` ACK object three times: `sync.rs:393` (`ack`), `sync_store.rs:194` (`confirms`), `primary.rs:150`.
- The marker value `{configHash, revision, batchHash, previousHash}` three times: `sync.rs:94` (`marker_of`), `primary.rs:135`, `sync_store.rs:235`.
- Reading the marker row twice: `primary.rs:95-98` and `sync_store.rs:41-44` (same SQL, different handling of a bad value).
- **[FIXED 2026-12-01: `phi_json::non_negative_safe`]** The non-negative safe-integer test four times: `sync.rs:54-56` (`integer`), `:137` (`bounded`), `sync_store.rs:152`, `:237`, beside `phi_json::safe_integer` (used at `sync.rs:222`).
- `recover_primary_sync` and `recover_sealed_without_standby` share their first six lines (`sync_store.rs:198-203`, `:216-221`).
- `SyncStoreFile::commit` (`sync_store.rs:46-68`) re-implements the row dispatch of `writer.rs` `apply_rows`/`ops.rs` on JSON and inlines the `store_meta` upsert that `ops::META` (`phi-store/src/ops.rs:46`) already holds.
- entry.rs: the transfer receipt template twice (`:1355`, `:1677`); the `receivedBytes` growth formula twice (`:1433`, `:1749`); the lww "beats" rule in `read` (`:1030-1031`) and `plan` (`:2007-2010`) (TS D3); the "receiving or aborting" filter three times (`:1352`, `:1563`, `:1588`); three `for _ in 0..100_000` drive loops (`:1589`, `:1600`, `:1864`); the default page size formula in `default_page_bytes` (`:1275`) and again in `spaces/rust/phi-host/src/entry_pump.rs:76`.

### Dead code

Searched with rg over `spaces/rust` and every application's Rust workspace.

- **Used only by tests (phi-service `tests/entry_walk.rs`):** the whole snapshot transfer API (`snapshot`, `install_snapshot`, `start_snapshot`, `snapshot_page`, `begin_snapshot_import`, `snapshot_import_status`, `import_snapshot_page`, `finish_snapshot_import`, `abort_snapshot_import`, `entry.rs:1113-1533`), the erasure API (`change_ids_owned_by`, `erase_principal`, `erasure_status`, `complete_erasure`, `:1538-1608`), `start_snapshot_maintenance`, `snapshot_maintenance_status`, `advance_snapshot_maintenance`, `abort_snapshot_maintenance`, `start_compaction`, `forget_snapshot_receipt`, `compaction_status` as public entry points (reached in production only through `compact`), `import_changes` (`:989`). Production has no way to erase a principal from entry replication or to seed a replica from a snapshot.
- **Used only by tests (phi-store/phi-host tests):** `bootstrap_primary_sync` (`sync_store.rs:134`) and with it `seal_bootstrap` (`sync.rs:347`); `SyncJournal::abandon_transition` (`sync.rs:433`, only `phi-store/tests/sync_journal.rs` and `phi-host/tests/replica_transitions.rs`: confirms 1.4 S7, no Rust production caller); `SyncJournal::format` (`:199`); `PrimaryGate::into_journal` (`primary.rs:73`); `JournalOptions.format` is always `None` outside tests (`sync_space.rs:130`, `replica_tool.rs:47`).
- **Public but used only in their own module:** `sync::SEALED` (also one test), `validate_config_transition`, `marker_of` (also tests), `own::marker_key`, `own::touches`, `config_hash_at`, `bind_format`, `open_transition_ids` (also tests), `seal_transition`, `SyncStoreFile::capture`/`is_empty` (also tests). Checked and live: `entry::change_request_hash`, `entry_change_id` (`phi-service/src/lib.rs:1066`, `:1091`), `catch_up` (`phi-host/src/replica_transport.rs`), `recover_sealed_without_standby` and `apply_config_transition` (`phi-host/src/replica_transitions.rs`).

### Not read

- `entry.rs` lines 1-1115 were read for context, not audited line by line (they were 1.7's scope).
- phi-host: only the parts of `sync_space.rs`, `entry_pump.rs`, `replica_transport.rs` named above; `assert_sync_standby`/`assert_permit` and `replica_transitions.rs` not read, so what the register permit binds is taken from 1.6.
- `phi-store/src/writer.rs` lines 1-150, `files.rs`, `ops.rs`, `host.rs` beyond the admit path: not read.
- Not run: E5 end to end, E6, E7 and E9 (code paths only).

---

# 2. spaces-files

## 2.1 First pass

Read in full: every file in `server/`, `client/*.ts`, `web/app.ts`, `web/link.ts`, `web/recovery.ts`,
`rust/files-space/src/main.rs`, `docker/*`, `deploy/files-backup.*`. Not read: the README and the plan (so "by design?"
was not checked), tests, `web/i18n.ts`, theme and style files. Paths are under `spaces-files/`.

Another session committed a change to `server/http.ts` during the audit (e7297b1, the "No access" page). The line numbers of `server/http.ts` below are from before that commit; most lines moved down by about 17. S2 was checked again at e7297b1 and still holds: both sign-in routes read the whole body before the choice cookie or the credentials are checked (`server/http.ts:261-288`).

### Security

- **S1. Any member or agent can exhaust tenant-wide budgets.** No quota or rate limit per actor exists; the only bound
  is the tenant queue (`server/admission.ts:49`).
  - (a) VERIFIED. Every successful mutation, no-ops included (`server/service.ts:1126-1131`, `:1416-1418`,
    `:1356-1360`), commits a receipt that lives for an hour. At 20,000 receipts every ordinary mutation of the tenant
    fails (`server/receipts.ts:48-52`). About 6 no-ops a second keep the tenant read-only.
  - (b) VERIFIED. Each of them also writes an audit row that counts against the tenant's bytes
    (`server/service.ts:1766-1772`) and stays 90 days (`:772-781`).
  - (c) VERIFIED. Content, node and relation quotas are per tenant only (`server/quotas.ts:38-49`).
  - (d) SUSPECTED. Revokes draw on the 256 KiB security reserve (`server/service.ts:1370`, `:1697-1703`). Once it is
    full, the next revoke by anyone closes the tenant (`:1780-1785`), and no operator command reopens it.
- **[FIXED 2026-11-30]** **S2. Anonymous memory and slot exhaustion on the browser adapter. VERIFIED, re-read.**
  - `POST /auth/select` buffers the whole body before it checks the choice cookie (`server/http.ts:265-270`);
    `POST /auth/password` before any check (`:246-248`). The only gate is `sameOrigin` (`:133-136`), which a non-browser
    client passes by sending the header.
  - `readBody` allows about 22.4 MB (`:109`, `:175-183`); nginx admits 32 MB. 64 requests at once (`:108`) hold about
    1.4 GB, and every signed-in user gets 503 meanwhile.
  - Direction: a cap of a few KiB for the form routes, and the cookie check before reading.
- **S3. `consentAgent` lets any member use up the tenant's actor quota for good. VERIFIED, re-read.**
  - Each consent with a new `agentId` creates an actor (`server/service.ts:1297-1320`), needing only owner on a folder,
    which the caller's home gives. `checkQuotas` counts all actor rows, tombstones included (`server/quotas.ts:38`).
  - 1,000 consents fill `maxActors`. A member can also occupy agent IDs (`:1298`).
- **S4. "tenant#admin gives no file rights" does not hold. VERIFIED (code path), re-read.**
  - `disableActor` and `deleteActor` accept `replacementOwners` for any workspace root the target owns, and nothing
    excludes the caller (`server/service.ts:1584-1595`, `:1605-1606`). An administrator disables user X with their own
    account as replacement owner of X's home, then enables X again.
  - Other ways to the same end: `addMember` of oneself to a group with grants (`:1437-1463`), `maintenancePutGrant` in
    maintenance mode (`:537-549`). All are audited. The comments at `server/policy.ts:9` and `server/service.ts:1469`
    say the opposite. Whether this is intended was not checked against the plan.
- **[FIXED 2026-11-30: the upkeep calls `pruneSessions`]** **S5. Expired sessions are never purged. VERIFIED, re-read.** `server/deployment.ts:384` `pruneSessions` has no
  caller. Every sign-in without logout and every agent re-login leaves a row. Only hashes are stored: growth, not
  disclosure.
- **[FIXED 2026-11-30]** **S6. Quadratic buffering in `FrameReader`, before authentication on the agent-net port. VERIFIED (code).**
  `client/agent-net-frames.ts:19`; `server/agent-net.ts:51`, `:125-129`, `:119`. On big the port is on 127.0.0.1;
  `.env.example:42` suggests `0.0.0.0`.
- **[PARTLY FIXED 2026-11-30: the race; the global lockout stays by design (plan, 2.2)]** **S7. Password sign-in: lockout by anyone, and a race. VERIFIED.** Only with `FILES_LOGIN=password` (the compose
  default; big runs OIDC). 200 failures in 15 minutes close password sign-in for all (`server/passwords.ts:70`);
  `allowed()` runs before the awaited scrypt and `failed()` after it (`server/http.ts:256-258`), so a burst of 64 passes
  instead of 5.
- **[FIXED 2026-11-30, deployed 2026-12-01]** **S8. The standby trusts file names from the primary. VERIFIED (code).** `server/standby-net.ts:29-33`,
  `server/standby.ts:65`, `:78`, `:89-98`. Needs the primary's client key. Gain: arbitrary file writes on the standby's
  machine. Only where `FILES_STANDBY` is used.
- **[FIXED 2026-11-30: a public origin needs `FILES_OIDC_ISSUER`; dev-idp.ts stays in the image]** **S9. The default OIDC issuer is the development IdP. VERIFIED default, impact SUSPECTED.**
  `server/launch.ts:107-108`. Nothing refuses it with a public origin. `dev-idp.ts` is copied into the production image
  (`docker/Dockerfile:25`) but never started by `launch.ts`.
- **[FIXED 2026-11-30]** **S10. Mount reads load the file before the size check. VERIFIED.** `server/mounts.ts:87` against
  `server/service.ts:938`. Only with `FILES_MOUNTS`.
- **S11. Smaller.** Pending logins evict the oldest at 1,000 (`server/http.ts:116-120`), so a flood cancels other
  people's sign-ins. `isRestricted` uses the default grant limit, not the configured one (`server/policy.ts:242`,
  SUSPECTED). Quota refusals show tenant-wide counts to any member. `server/agent-net.ts:133` logs the raw error.
  `writeMarker` renames without an fsync of the directory (`server/service.ts:56-61`).
- **Found sound:** cookies, CSRF, OIDC (state, nonce, PKCE, algorithm allowlist, claims), the page's CSP and absence of
  `innerHTML`, paths, blob sealing, archives, file modes, the operator socket, tenant selection, no trusted proxy
  headers.

### Optimization

- **O1. `workspaces()` is N+1. VERIFIED.** `server/service.ts:858-861`: a full `resolve` per workspace root, each
  re-reading the caller's actor and groups. The page calls it on load and after every admin action.
- **O2. Subject set and actor row recomputed several times per operation. VERIFIED.** `server/service.ts:470`,
  `:1118-1123`, `:1196-1199`, `:993-998`; `space.stats()` twice per mutation (`server/quotas.ts:49`, `:1769`). A small
  create is about 20 sequential socket round trips.
- **O3. Every mutation costs a synchronous, fsynced SQLite transaction on the event loop. VERIFIED.**
  `server/opids.ts:41` → `server/deployment.ts:185-189`. It blocks every tenant. With a standby it also waits up to 10 s
  (`server/standby-net.ts:97`).
- **O4. A whole file is copied about six times per write and per read. VERIFIED.** `server/blobs.ts:49-50`,
  `server/digest.ts:18`, `server/service.ts:1015`; frames parsed twice on agent-net (`server/agent-net.ts:98`, `:65`).
- **O5. Assets are read and type-stripped on every request. VERIFIED.** `server/http.ts:195-201`, `:192`, `:205`,
  `:210`.
- **O6. Upkeep reads whole tables every 10 minutes per tenant. VERIFIED.** `server/service.ts:775`,
  `server/receipts.ts:62`, `server/service.ts:1989`, `:1962`.
- **O7. `listPage` reads the whole directory per page. VERIFIED.** `server/service.ts:970-980`, `:995-1001`.

### Duplicate code

- **[FIXED 2026-12-01: `parseCall`, `agentOf` and `agentRunner` in `agent-socket.ts`, used by both]** **D-1 Agent adapters.** `server/agent-socket.ts:54-80` and `server/agent-net.ts:52-85`.
- **D-2 Mutation tail** (receipt lookup, admit, commit, status), about 15 times in `server/service.ts`;
  `recoveryRevokeAdmin` (`:691-715`) against the revoke branch of `#tenantAdmin` (`:1648-1655`).
- **[FIXED 2026-12-01: `#checkNewActor` and `#actorRows`]** **D-3 Actor registration**, three times: `:364-378`, `:1511-1517`, `:671-676`.
- **[FIXED 2026-12-01: `writeDurable` and `writeDurableAsync` in `server/dirs.ts`; the marker now fsyncs its directory too]** **D-4 Durable write** (tmp, fsync, rename, fsync directory), five versions: `server/service.ts:56-61` (the one
  without the directory fsync), `server/deployment.ts:639-648`, `server/standby.ts:44-50`, `:91-99`,
  `server/blobs.ts:104-112`.
- **[FIXED 2026-12-01: `shardNames` and `blobFiles` in `server/dirs.ts`; each caller keeps its own filter]** **D-5 Blob directory walk.** `server/blobs.ts:122-128`, `server/backup.ts:75-78`, `server/standby.ts:105-111`,
  `:131-139`.
- **[FIXED 2026-12-01: `listenFrames` in `agent-net.ts`]** **D-6 TLS frame server loop.** `server/agent-net.ts:117-140`, `server/standby-net.ts:37-58`.
- **[PARTLY FIXED 2026-11-30: the consent page takes a fresh token on 403; three wrappers stay]** **D-7 The page's `call()` wrapper, three variants that behave differently.** `web/app.ts:47-59` refreshes the CSRF
  token on 403; `web/link.ts:31-34` does not, so the consent page fails after a service restart; `web/recovery.ts:10-17`.
- **[PARTLY FIXED 2026-12-01: the actor, tenant and blob ID patterns are in `schema.ts`; `esc` and the loopback sets stay (`oidc.ts` is a shared copy)]** **D-8 Constants and small helpers:** actor-ID, tenant and blob-ID patterns, the frame bound, `esc`, the loopback set.

### Dead code

- **Never referenced:** `server/deployment.ts:384` `pruneSessions` (see S5), `:327` `newestContentKey`, `:517`
  `reconcilerTenants`, the field `fresh` (`:101`, `:149`); `server/metrics.ts:52` `refusedAtGate` (never incremented, so
  the operator's metrics always show 0; **[FIXED 2026-11-30]** counted by the admission gate); `server/policy.ts:52` `Work.used`; the proxy headers nginx sets.
- **[FIXED 2026-11-30: reached by the operator]** **Used only by tests:** `reopenClosedTenant` (`server/service.ts:1838`; no operator command reaches it, so a closed
  tenant cannot be reopened through `operator.ts`); `resolveOutcomes` (`:1921`); `operatorAuditRows`
  (`server/deployment.ts:537`; the operator audit is written and never read); `roleOn`; `FilesService.logout`;
  `timeFloor`; `Admission.suspended`; `provisionActor`; `DevIdp.signIdToken`, `DevIdp.authorize`.
- **Misleading:** `maxReplyBytes` is only checked at start (`server/limits.ts:141-151`); the header of
  `docker/docker-compose.yml:4` still describes password sign-in.

## 2.2 Fourth pass: spaces-files: agent hosts and the plan

Read in full: `spaces-files/server/agent-socket.ts`, `server/agent-net.ts`, `docs/zanzibar-agent-filesystem-plan.en.md`. Read where traced: `server/service.ts` (login, `#session`, `rebindActor`, `consentAgent`, `#knownHost`, host keys, upkeep, `resolveOutcomes`, `compact`, commit failure), `server/schema.ts` (identity), `server/policy.ts` (`isRestricted`, `relationsOn`), `server/deployment.ts` (`lookupSession`, poison), `server/operator.ts` (command table), `server/wire.ts` (`FILE_OPS`); FORUM: `server/files.ts:128`, `server/source-host.ts:200-250`, `server/rooms.ts`, `server/index.ts:160-256`; `docs/forum-seite-plan-2026-11-26.en.md` decision 6, phases 11, 12. Nothing was run.

### Agent hosts and FORUM room agents

How the host is decided (VERIFIED):
- An agent's identity is the pair `(enrolledHostPeerId, agentId)` per tenant (`server/schema.ts:37`, `:133-134`). `login` finds the actor by both fields (`server/service.ts:427-433`, `:442-446`).
- Unix socket: the host peer and the tenant come from the operator's `FILES_AGENT_SOCKETS`, not from the caller (`server/agent-socket.ts:51`, `:58`). TLS: the peer is the one whose key proved this connection (`server/agent-net.ts:68-71`, `:78`). `hello` cannot be changed after it is set (`:102`). The tenant must be in the key's scope (`:76`).
- The session caches include the peer in their key (`agent-net.ts:54`), and each socket has its own map, so one host's session handle is never used for another host.
- Actor IDs are unique per tenant across hosts. `consentAgent` refuses an `agentId` that another host already holds (`service.ts:1297-1299`). `registerActor`/`provisionActor` refuse an identity that is already bound (`:364-366`).
- **One host acting for another host's agents: no.** A host can act for every agent ID under its own peer. That is by design (plan `:43`: "This host assertion is trusted").

FORUM room agents (`agentOf = room-<room>`, `codemode-forum/server/files.ts:128`; all rooms on one host peer, `source-host.ts:215-217`):
- **An agent of the same name made by another host is not inherited. VERIFIED.**
  - The forum's login as `(forumHost, room-x)` finds no actor and gets `unauthenticated`.
  - Consent to `(forumHost, room-x)` is refused with `alreadyExists` (`service.ts:1298-1299`).
  - The result is a squat, not a leak. See the first new Security item below.
- **An agent of the same name made under the forum's own host peer is the same actor. VERIFIED (code path).**
  - It does not matter who made it: a consent by any person of the tenant, or `registerActor` by an administrator. Whoever owns FORUM room `x` acts as `room-x` and sees every folder ever consented to it.
  - Inside one FORUM instance this is held in check, because `RoomAccess` is unique and kept FOREVER (`rooms.ts:6-7`, `:41`), so room names are never reused.
  - The grants in spaces-files are not tied to the life of the FORUM Space. If that Space is wiped, replaced or restored from an older copy, or runs in memory, the next person to create room `x` inherits `room-x`'s folders. SUSPECTED, deployment-dependent.
- **A second FORUM instance on the same tenant:**
  - With the same host peer (a copied key, or a second socket configured for the same peer), room `x` on both instances is one actor. Owner B can link and read or write what was consented to owner A's room. SUSPECTED, deployment-dependent; today only `forum-big` is enrolled (forum plan line 596).
  - With its own peer, every room name the first instance has already consented gives `alreadyExists` on the second (`service.ts:1299`): rooms that cannot be linked, no leak.
- **FORUM without `FORUM_LOGIN` but with `FORUM_FILES_*` is allowed. VERIFIED, by design for play on one machine.** The room gate exists only with `auth` (`codemode-forum/server/index.ts:175`, `:185-191`), and nothing refuses the files variables without login (`source-host.ts:86-89`, `server/auth.ts:43-48`). So any visitor acts as every room's agent.

A revoked or disabled agent on an open connection (VERIFIED):
- **Disabled or deleted actor:** `#session` checks the FsActor state inside the queue on every call (`service.ts:470`, `:1940-1943`). The next call is refused. The cached handle in the adapters works again after `enableActor`, which matches plan `:85`.
- **Revoked grant:** checked again on every operation, since there is no decision cache (plan `:156`, `:190`).
- **Revoked host key (TLS):** the key is looked up on every file call (`agent-net.ts:70-71`), so the next call is refused. Calls past the check finish. This matches plan `:47`.
- **Socket host:** no revocation. `addSocketHost` is never undone (`service.ts:1266`); the operator removes the socket from the config and restarts. This is by design (plan `:46`: file permissions are the whole check).
- **Rebind:** exists for users only (`service.ts:393-395`) and ends their sessions (`:420`). Agents have no rebind path.
- **Host revocation leaves the host's agents and grants enabled. SUSPECTED operational risk.** `revokeHosts` (`service.ts:757-762`) only revokes keys. If an enrollment is later issued again for the same peer ID, the new key acts for every old agent with every old grant. Plan `:47` expects hosts to re-enroll after a restore (the same identity is intended there). The plan does not say what a revocation on its own should mean for the agents.

### Findings of 2.1 against the plan

- **S1 (a)/(b):**
  - The tenant-wide receipt and audit budgets are by design (plan `:93-96`). Plan phase 3 even requires that an ordinary mutation fails with `capacityExceeded` when they are full (`:380`).
  - But the plan bounds the volume by "the admission rate" and the "published rate of audit-writing requests" (`:94`, `:96`: "Publish the retry window, capacity and admission rates together"). The code has only a queue bound, no rate.
  - **Stronger:** the rate the plan's sizing depends on is missing.
- **S1 (c):** by design (plan `:93`, quotas per tenant).
- **S1 (d):**
  - Closing the tenant when the reserve is full is by design (plan `:97`).
  - **[FIXED 2026-11-30: `operator reopen-tenant`, `resolve-outcomes`]** The plan requires "the operator-assisted, separately authenticated repair path" to complete the action while the tenant is closed. `operator.ts:38-62` has no such command; `reopenClosedTenant` is test-only (2.1 Dead code), and `closedTenants` are suspended again at every start (`service.ts:257`).
  - **Stronger, VERIFIED:** a closed tenant stays closed for good.
- **S2:**
  - The plan is neutral. It requires same-origin checks and CSRF (`:40`) and "one global bound" before authentication (`:222`), which is about handles, not body size.
  - The finding stands as written.
- **S3:**
  - Not in this plan. Forum plan decision 6 / phase 11 sets the rule "an agent that can never hold more than they grant it" and says nothing about quota.
  - The plan's "actor IDs are never reused", with tombstones counted (`:69`, `:51`), makes the consumption permanent by design. The finding stands.
  - See also the squat below.
- **S4:**
  - The plan says both things:
    - Principle: `:113` "The tenant-administrator relation grants no file rights"; `:90` and `:215-217` maintenance grants give "no file-content access … not a way to read or write text".
    - Operations: a replacement owner must be "an enabled direct user or agent instance distinct from the actor being disabled" (`:87`), which does not exclude the administrator; `addMember` by an administrator (`:211`).
  - The code follows the operations.
  - **The plan contradicts itself.** The finding stands, and the plan's principle is wrong as stated.
- **S5:** the plan is neutral. It requires idle and absolute expiry (`:40`), and `lookupSession` enforces it and deletes the row it meets (`deployment.ts:362-364`). Rows that are never looked up again stay. No purge is required. The finding stands.
- **S6:** the plan is neutral (TLS 1.3 and key proof, `:47`). It stands.
- **S7:**
  - The global lockout is by design: plan `:42` says "200 in a window close password sign-in for everyone".
  - The race contradicts "five failures lock a username".
  - **Lockout: by design. Race: stronger.**
- **S8:**
  - The plan trusts the primary over mutual TLS with a CA-signed client certificate (`:358`). It says nothing about file names.
  - Partly by design: it needs the primary's key. It stands as low.
- **S9:**
  - Plan `:41` limits the development IdP to deployments "without a configured identity provider", loopback only, and says it "proves nothing". Plan `:35` says "Check these deployment conditions before admitting real data".
  - A default that silently uses it with a public origin goes against that.
  - **Stronger.**
- **S10:**
  - Plan `:199`: a mount file beyond `maxFileBytes` is refused. Plan `:268`: "`maxFileBytes` therefore also bounds the memory of one read".
  - Reading the file before the size check breaks that bound.
  - **Stronger.**
- **S11:**
  - Pending-login eviction and tenant-wide counts in refusals: the plan is neutral.
  - `isRestricted` with the default limit: **stronger, SUSPECTED**. Plan `:135-137` treats the marker as a single lookup that always works. The code reads only 65 relations (`policy.ts:242`), and `.some` returns false on a miss (it fails open). This matters only when `FILES_LIMITS` raises `maxGrantsPerTarget` above 64 and a node holds more than 65 relations. There the move (`service.ts:1146`) does not rewrite the marker, and the redundant-viewer check (`policy.ts:256`) misjudges the node. Traversal uses the bounded `grantsOn` (`policy.ts:112`, `:122`) and is not affected.
  - Raw error logged: plan `:391` "never file contents, session credentials or full private paths". **Stronger if** the error carries a path; SUSPECTED.
  - `writeMarker` without a directory fsync: plan `:343` "Each change commits durably". Slightly stronger.
- **O1/O2:** the plan says "No decision cache" (`:156`, `:190`). Recomputing once per operation is intended; recomputing several times within one operation is not. They stand.
- **O3:** the fsynced deployment state is by design (`:342-343`: `synchronous = FULL`, durable before acting). Blocking the event loop is how it is built, not what the plan asks. It stands as an optimization only.
- **O4:** reading the whole blob inside the slot is by design (`:268`). The extra copies are not. It stands.
- **O5:** neutral.
- **O6:** the plan says "in bounded batches" (`:284`). Deletions are batched; the reads are whole tables (`service.ts:775`). Partly against the plan.
- **O7:** **by design.** Plan `:191`: "each page still reads the whole directory, so it stays in the thousands".
- **Dead code:**
  - `reopenClosedTenant`: see S1 (d), stronger.
  - `resolveOutcomes`: **stronger, VERIFIED.** The plan (`:48`, "closes admission until `resolveOutcomes`") and the code comment (`service.ts:1917-1918`, "a host-operator step") both name it an operator step. `operator.ts:38-62` has no command for it. `setMode` refuses while outcomes are unresolved (`:503`), and so does `compact` (`:829`). So after one unknown commit (`:1891-1897`) every tenant stays unavailable until the process restarts.
  - `operatorAuditRows`: plan `:317` requires an "external operator audit". Written, never read: neutral.
  - `refusedAtGate`: plan phase 5 asks for "counters"; a counter that is always 0 is misleading. It stands.

### Security

- **Any person of a tenant can block FORUM room names in spaces-files. VERIFIED (code path), low.**
  - `consentAgent` takes any `host` the tenant knows and any `agentId` (`service.ts:1278-1299`). It needs only owner on some folder, which the caller's own home gives.
  - A consent to `(otherHost, room-<name>)` takes the actor ID. From then on consent for the FORUM room `<name>` fails with `alreadyExists` ("an agent room-x of another host exists", `:1299`), and the room cannot be linked. Actor IDs are never reused (plan `:51`).
  - FORUM room names are predictable and shown to the room's people.
  - Combined with S3 (the actor quota).
- **A consent made before the room exists is inherited by whoever creates the room. VERIFIED (code path), low.**
  - A consent to `(forumHost, room-<name>)` creates the agent with that person's folders (`:1318-1319`).
  - FORUM room names are first come, first served (`rooms.ts:41-42`). The owner of the room created later sees those folders in `check` (`source-host.ts:233-235`) and can link them.
  - The flow from FORUM's "Ask for consent" button names an existing room, so this needs a person who consents ahead of time or follows a crafted `/link` address. The address proposes agent and host (forum plan phase 11).
  - The reverse also works: someone else's folder offered to a victim's room as a link target, as planted material for its models.
- **`compact` and `setMode` reopen admission that something else closed. SUSPECTED, low.**
  - `compact` (`service.ts:831-832`) and `setMode` (`:506`) call `admission.reopen()` unconditionally.
  - They do refuse unresolved commits, but they do not check the other two closures: the Space process lost (`:236`) and a standby that did not confirm (`:245`).
  - After a standby poison, state writes still throw (`deployment.ts:592`), so mutations fail. Reads are served again, where the log says "admission is closed".

### Dead code

- `resolveOutcomes` and `reopenClosedTenant` are already in 2.1. They are upgraded above: the plan requires an operator path to them, so they are missing features, not dead code.

### Not read

- `ProvingService` and `EnrollmentService` in the core: whether the proof binds the key to `conn.peerId`. Assumed from `keys.find(conn.peerId, proof.keyId)` (`agent-net.ts:70`).
- `server/http.ts` consent and browser routes beyond what 2.1 covers; `web/link.ts`.
- `server/mounts.ts` agent identity keys.
- `operator.ts` beyond its command table.
- `deployment.ts` beyond `lookupSession` and poison.
- Tests; the README; `spaces-files/docs/operator-guide.en.md`, which might document a manual way to reopen.

## 2.3 Fourth pass: spaces-files: tests and the replica test bed

Paths under `spaces-files/`. Read: every `tests/support/*`, `testbed/replica/*`, `tests/http.test.ts`, `passwords.test.ts`,
`admin.test.ts`, `runbook.test.ts`, `workload.test.ts`, the relevant parts of `consent`, `grants`, `maintenance`, `files`,
`service`, `space-process`, `replica-processes`, `restore`, `health`, `mounts`, `agent-net`, `agent-socket`,
`deployment`; every test name (rg). No test was run.

### Coverage of the findings of 2.1

- **S1 (tenant budgets per actor).** No test. `tests/opids.test.ts:116` and `tests/grants.test.ts:154-170` test the
  receipt pool with `maxReceipts: 3` (pool full -> `capacityExceeded`, reserve -> close). They would catch a change to the
  pool, not a per-actor bound. Missing: (a) one actor's no-op mutations (`unchanged`) must not fill the pool for others;
  (b) audit rows of no-ops against `maxTenantBytes`; (c) per-actor content/node quota.
  (d) `tests/grants.test.ts:170-182` asserts the CURRENT behaviour: an exhausted reserve closes the tenant, and it is
  reopened by calling `s.reopenClosedTenant("acme")` directly (`:180`). The gap "no operator command reopens it" is
  therefore hidden: the test passes although no operator path exists. Missing: the reopen through `server/operator.ts`.
  VERIFIED.
- **S2 (anonymous body buffering on `/auth/select`, `/auth/password`).** No test. The only body bound tested is
  `/api/call` with 23 MiB -> 413 (`tests/http.test.ts:165`, signed in). `/auth/select` is only posted with a valid choice
  cookie (`:55-59`); nothing posts it without the cookie or with a large body. A fix (small form cap, cookie check
  first) would pass every test, and a regression would not be caught. Missing: `POST /auth/select` without choice cookie
  and 1 MiB body -> refused without reading (413/403 before the body ends); same for `/auth/password`; anonymous slots vs
  `maxInflight` (the test at `:185-201` holds a slot as a signed-in user only). VERIFIED.
- **S3 (consent fills `maxActors`, occupies agent IDs).** No quota test for `consentAgent`; `tests/actors.test.ts:90`
  covers `maxActors` only for `provisionActor`. The tests codify the ID squatting: `tests/consent.test.ts:75` expects
  `actorId: AGENT` (actor ID = bare agent ID), `:111-113` expects `alreadyExists` for the same agent ID under another
  host. A fix that namespaces the actor ID by host breaks both lines and also `codemode-forum` via
  `tests/support/agent-host-fixture.ts:68`. Missing: N consents by one member stop at a per-member bound; tombstones not
  counted. VERIFIED.
- **S4 (administrator takes over files).** Tests encode the takeover as intended behaviour:
  `tests/maintenance.test.ts:59-63` (admin grants itself owner of lea's home, then revokes lea),
  `tests/runbook.test.ts:36,48,63` (admin as replacement owner of all of xena's roots, then reads `plan.md`),
  `tests/agent-socket.test.ts:117` (adm as replacement owner of `conv-a`). The claim "tenant#admin gives no file rights"
  is only checked on the static evaluator (`tests/policy.test.ts:81`, `tests/grants.test.ts:54`). A fix that excludes
  the caller breaks these four tests; there is no test of disable(X, replacement=self) + enable(X) or of
  `addMember(self)` to a granted group. VERIFIED.
- **S5 (sessions never purged).** No test: `pruneSessions` is not named in `tests/` (rg). `tests/deployment.test.ts:16`
  checks expiry by lookup only, not row removal. Missing: rows gone after upkeep. VERIFIED.
- **S6 (`FrameReader` quadratic, pre-auth).** No test. `tests/agent-net.test.ts` tests enrollment, key proof and
  tenant/agent rules; `tests/agent-socket.test.ts:48` a malformed frame. Nothing sends a large or trickled frame before
  authentication. VERIFIED.
- **S7 (password lockout for all, race).** `tests/passwords.test.ts:54-75` covers per-user lockout sequentially with
  `perUser: 3`. Not covered: the global `total` (200) lock, and parallel attempts (a burst of concurrent wrong passwords
  is admitted beyond `perUser` because `allowed()` runs before the awaited scrypt). Missing: `Promise.all` of 10 wrong
  attempts with `perUser: 3` -> at most 3 checked. Additional, not in 2.1: `server/passwords.ts:75` clears all per-user
  counters once 10,000 usernames have entries (entries are never aged out), which resets every lock; untested. **[FIXED 2026-11-30, with tests: only expired counts are dropped; the parallel race closed as well]**
  VERIFIED (code), impact SUSPECTED (needs many windows because `total` caps one window).
- **S8 (standby trusts file names).** No test: `tests/standby.test.ts`, `tests/standby-net.test.ts` send only the
  service's own names. Missing: a primary client sending `../x` or an absolute name -> refused. VERIFIED.
- **S9 (default issuer = dev IdP).** No test: `tests/launch.test.ts:34`, `tests/phase5-exit.test.ts:35` always set
  `FILES_OIDC_ISSUER`. Missing: launch with a public origin and no issuer -> refuses. VERIFIED.
- **S10 (mount read before size check).** No test: `tests/mounts.test.ts` has no file over `maxFileBytes`. VERIFIED.
- **S11.** No test of `MAX_PENDING` eviction (`server/http.ts:54`), of `isRestricted` with a configured
  `maxGrantsPerTarget`, of `agent-net` error logging. VERIFIED (rg).
- **Dead code "used only by tests".** Confirmed by rg: `reopenClosedTenant` (`tests/grants.test.ts:180`),
  `resolveOutcomes` (`files.test.ts:185,198`, `grants.test.ts:88`, `move-remove.test.ts:136`), `operatorAuditRows`
  (`recovery.test.ts:82`, `join.test.ts:110`), `roleOn` (`policy*.test.ts`), `logout` (`sessions.test.ts:73`),
  `timeFloor`, `admission.suspended` (`files.test.ts:201,262`, `tenant.test.ts:84`), `provisionActor` (many, and the
  forum fixture), `DevIdp.signIdToken`/`authorize` (`http.test.ts`, `support/browser.ts`). Removing them means
  rewriting these tests. `refusedAtGate` is not asserted anywhere (`tests/health.test.ts:42-66`), so it can stay 0.
  `maxReplyBytes` at runtime: no test. D-7 (`web/link.ts` does not refresh the CSRF token): no test.

### Security

- **Replica test bed: every site reads every key.** `testbed/replica/compose.yml:12` mounts all of `TB_DIR` into both
  containers, including `keys/ca.key`, `operator-b.key`, both replica signers `a.json`/`b.json` and both TLS keys
  (`run.ts:91-117`). The isolation the header claims ("only site b's operator certificate may call it") rests on
  `allowAddresses: [IP.b]` (`run.ts:182`) alone; a hostile site a is not modelled. Test bed only. VERIFIED.
- **Containers otherwise sound.** Non-root (`user: TB_UID:TB_GID`), no `privileged`, no docker socket, no host
  network, `init: true`, bridge network. The fencing service runs on the host (needs docker CLI as the user) and acts
  only on the pinned container (`run.ts:126-134`, `:181`). VERIFIED.
- **`rmSync(TB, {recursive})` on a user-supplied `TB_DIR`.** `run.ts:67`, `:169`: `TB_DIR=$HOME` deletes it. No guard.
  SUSPECTED (needs a wrong variable).
- **Keys left on disk.** `TB` is never removed at the end (`run.ts:238-244`); CA key, signers and TLS keys stay in
  `spaces-files/.local/testbed-replica/keys` (mode 700, gitignored by `spaces-files/.gitignore:2`, 2-day certs).
  Low. VERIFIED.
- **Test secrets.** The only hard-coded password, "correct horse battery" (`tests/passwords.test.ts:12`,
  `join.test.ts:52`, `consent.test.ts:198`), appears nowhere outside `tests/` (rg over the repo). Keys and certificates
  are generated per run. VERIFIED.

### Test weaknesses

- **No `.only`, no `.skip`/`todo`** (rg). One conditional skip: `tests/space-process.test.ts:118` skips the TS<->Rust
  store handover unless `rust/target/release/files-space` exists, silently in `npm test`. VERIFIED.
- **Timing sleeps.** `tests/http.test.ts:196,199` (100 ms for the held request to occupy the slot, then to free it;
  503/200 asserted; flaky under load). `tests/maintenance.test.ts:94` (30 ms, then asserts "not switched": can pass
  vacuously, never fails wrongly). Retry loops with fixed budgets against a 300 ms lease: `files.test.ts:230-233`
  (100x50 ms), `space-process.test.ts:32-36`, `replica-processes.test.ts:110`, `replica-handover.test.ts:85` (200x25 ms),
  `testbed/replica/run.ts:217-221` (1200x25 ms). VERIFIED.
- **Assertions that can be skipped.** `tests/restore.test.ts:129-130`: `FilesService.open(...).catch(() => null)`;
  when the open fails the "never in normal mode" check is skipped, so the assertion is vacuous for that path.
  `tests/policy.test.ts:185`: `.catch(e => assert...)` runs only if the call rejects (guarded by `:181`, so OK today).
  VERIFIED.
- **`freePort` is check-then-use** (`tests/support/browser.ts:28-30`; used in `passwords.test.ts:19`,
  `consent.test.ts:200`, `launch.test.ts:22`, `join.test.ts:26`, `phase5-exit.test.ts:24`, `browser.ts:124`). The port is
  released before the server binds; a parallel test file can take it. Rare flake. `launch`/`join`/`phase5` need a fixed
  port for the child's env, the others could listen on 0. VERIFIED.
- **Temp dir leaks.** `tests/deployment.test.ts:90` creates `scratch()` and never removes it (the test at `:89-111` has
  no `rmSync`). `tests/files.test.ts:111,167,204,265`, `move-remove.test.ts:120,150`, `mounts.test.ts:98`,
  `health.test.ts:39`: `await s.close(); rmSync(...)` in one `finally`, so a failing close leaks the dir. Minor. VERIFIED.
- **Testbed cleanup gaps.** `testbed/replica/run.ts:179-182`: `mkdirSync(unitDir)`, `new ContainerFencing`,
  `serveFencing` run after `compose up` but before `try`; a throw there leaves both containers running with
  `restart: unless-stopped` (`compose.yml:14`), so they come back after a docker restart. `:241`: `await fencing.close()`
  without catch precedes `compose down`; if it throws, the project stays. Fixed subnet `172.30.9.0/24` and ports
  7501-7503 (`compose.yml:27`, `run.ts:70`) fail if taken. VERIFIED.
- **Fixed ports in tests:** none besides `parseListen` literals (`agent-net.test.ts:89-90`, parsing only). VERIFIED.

### Duplicate code

- **Line-protocol child driver**, near-identical: `tests/replica-processes.test.ts:25-47` `site()` and
  `testbed/replica/run.ts:138-162` `site()`, with the same `Refused` class (`:23` / `:137`), `GENESIS` and `permit`
  (`:19-20` / `:73-74`). VERIFIED.
- **[PARTLY FIXED 2026-12-01: `tests/support/certs.ts` for the three tests; the testbed's CA chain and FORUM's copy stay]** **Self-signed certificate via openssl**, five copies: `tests/support/browser.ts:21`,
  `tests/replica-processes.test.ts:51-54`, `tests/standby-net.test.ts:20-24`, `testbed/replica/run.ts:107`,
  `codemode-forum/tests/support/files-service.ts:23`. VERIFIED.
- **`freePort`**: `tests/support/browser.ts:28` and `spaces/test/support/persistent.ts:150` (binds 0.0.0.0 there,
  127.0.0.1 here). VERIFIED.
- **Retry-while-unavailable loop**, five copies (see Test weaknesses). **`const code = ...` error matcher** in 20 test
  files. **`tenant()`/`setup()`/`sessions()` fixtures** per file (`admin`, `consent`, `grants`, `maintenance`, `actors`,
  `http`, `passwords`, ...), same createTenant+provisionActor+login+id pattern. VERIFIED.
- **`Browser` class** in `codemode-forum/tests/support/browser.ts` is a diverged copy of `tests/support/browser.ts`
  (same jar/csrf/request shape, different origin/body handling). SUSPECTED intended (no cross-app imports).

### Dead code

- `tests/support/*`: every file and export is used (rg: `testCert`, `freePort`, `Browser`, `webStack`, `Res`,
  `recoverySignIn`, `recover`; drivers by `files`, `restore`, `space-process`, `replica-processes`, the testbed and
  codemode-forum). `tests/workload/workload.ts`: `DEFAULTS`/`WorkloadParams` exported but used only inside the file's
  own CLI block (`:19`, `:119-127`); exporting is unnecessary. Minor. VERIFIED.
- `tests/support/replica-site.ts:95-101` `probeStore` and `:102` `failNext` are used (`run.ts:202,235`,
  `replica-processes.test.ts`). VERIFIED.

### Not read

Test bodies only skimmed by name: `actors`, `blobs`, `draft`, `env`, `nested-groups`, `opids` (beyond 100-135), `paths`,
`phase1-exit`, `phase4-exit`, `phase5-exit` (beyond env and op lines), `policy`, `policy-space`, `recovery`, `restricted`,
`scale`, `sessions`, `standby`, `standby-net` (beyond setup), `state-backup`, `tenant`, `join`, `launch`, `move-remove`,
`replica-handover`, `tests/workload/workload.ts` (beyond 85-130). Assertion strength there not checked.

---

# 3. codemode-forum

## 3.1 First pass

Read: the security-relevant server code (`index.ts`, `auth.ts`, `hub.ts` from line 100, `own-access.ts`, `payer.ts`,
`places.ts`, `remote.ts`, `sandbox-host.ts`, `source-host.ts`, `model-host.ts`, `agent-host.ts`, `script-vm.ts`,
`script-runner.ts`, `job-users.ts`, `seal.ts`, the Markdown files of the client, the nginx config). Paths are under
`codemode-forum/`.

### Security

- **[FIXED 2026-11-30]** **4.1 A link filter bypass puts a `javascript:` link into other members' DOM. Injection reproduced; execution
  SUSPECTED.**
  - `client/lib/safe-markdown.ts:9` is one regex pass. For `[[x](zzz)](java<TAB>script:alert%281%29)` it consumes
    `[[x](zzz)`, emits `[x`, and leaves `[x](java<TAB>script:…)` for the renderer.
  - The renderer's scheme test fails on the tab (`client/lib/markdown.ts:52-62`), so it emits
    `<a href="java	script:…" target="_blank" rel="noreferrer">`. Browsers strip tabs when they parse a URL. The sink is
    `client/panes.tsx:137` (`dangerouslySetInnerHTML`).
  - Reproduced with the two functions as they are; the output is that anchor.
  - Input: section text from a room member (`POST /api/rooms/<room>/section`) or from model output steered by a source.
  - The tab survives `server/plandoc.ts:56` (`cleanText`), tested with the real function in the second pass (3.4).
  - Not checked: whether current browsers run a `javascript:` anchor with `target=_blank`. No browser test.
  - `markdown.ts` is a shared copy; a fix there touches the other copies.
- **[FIXED 2026-11-30]** **4.2 Markdown images load from any https host. Reproduced.** `client/lib/markdown.ts:33`, `:49-50`, `:103-108`.
  Every member's browser that shows the section requests the attacker's host without a click. In an encrypted room this
  can carry decrypted content in the query string to a third party. Worse than the known risk "a source can try to steer
  a model", which names text only.
- **[PARTLY FIXED 2026-11-30: frame-ancestors, object-src, base-uri, nosniff, Referrer-Policy; no script CSP, no HSTS]** **4.3 No CSP, `frame-ancestors`, `nosniff`, Referrer-Policy or HSTS on the app pages. VERIFIED.**
  `docker/nginx-codeforum.conf`, `server/index.ts:464`, `next.config.mjs:2-13`. So 4.1 and 4.2 have no second line of
  defence.
- **4.4 Anonymous lock-out of all sign-ins. VERIFIED, re-read.** `server/auth.ts:142-148`, `server/index.ts:148,150`.
  `/auth/login` is outside the per-IP quota; each GET stores a pending login for 10 minutes; at 1024 the answer is 503.
- **4.5 The per-IP quota table can be filled, and IPv6 goes around it. VERIFIED.** `server/index.ts:52-61`, `:148`.
- **4.6 Global WebSocket and hub-session caps with no share per person. VERIFIED.** `server/index.ts:487` (256
  sockets), `server/hub.ts:41`, `:222-226` (50 sessions; with clients on 50 rooms every other room fails).
- **4.7 The WebSocket is authorised only at upgrade. VERIFIED, re-read.** `server/index.ts:489-496`,
  `server/hub.ts:655-671`; `server/index.ts:232-234` (`setRole` closes no socket). A removed member keeps receiving
  snapshots while the tab stays open, and for an encrypted room the open socket keeps the room key held
  (`server/index.ts:92`).
- **4.8 A member of a linked room can fill the shared 64 MiB space. VERIFIED.** `server/hub.ts:960-969`,
  `server/source-host.ts:362-363`, `server/hub.ts:1039-1042`, `server/index.ts:197`. Transit parts are counted against
  nobody.
- **4.9 One account can use up the installation's script allowance. VERIFIED.** `server/sandbox-host.ts:163`,
  `server/hub.ts:1138`.
- **4.10 `/api/system` shows operator data to every signed-in person. VERIFIED.** `server/index.ts:353`,
  `server/hub.ts:682-694`, `server/space.ts:31-56`. Also `standings` in every snapshot counts all rooms
  (`server/compare.ts:80-84`).
- **4.11 The admin password can be guessed outside the login throttle. VERIFIED, low.** `server/index.ts:115`, `:162`.
  Only where `FORUM_ADMIN_PASSWORD` is set.
- **4.12 Upload limit mismatch. VERIFIED (a bug, not a vulnerability).** nginx allows 4 MB, `server/files.ts:112`
  16 MiB.
- **4.13 Hash redirect. VERIFIED, low.** `client/forum/ForumPage.tsx:43`. Same-origin only.
- **4.14 SUSPECTED.** Provider error texts go into room lines (`server/model-host.ts:249`); handler errors are returned
  as they are (`server/index.ts:470`).
- **Found sound:** the room gate on every route (`server/index.ts:185-192`), CSRF and sessions, OIDC, who pays
  (`server/model-host.ts:215-225`), own keys (`server/own-access.ts:34-35`, `server/seal.ts`), remote git
  (`server/remote.ts`), research (no page is fetched), file paths, served files, the sandbox's `read` scope
  (`server/sandbox-host.ts:135-150`).

### Optimization

1. **Any take anywhere re-snapshots every watched room. VERIFIED, re-read.** `server/hub.ts:137`, `:144`.
2. **`snapshot()` costs about 12 reads per task plus about 14 per room. VERIFIED.** `server/hub.ts:330-357`.
3. **Agents poll every 300 ms for the life of a run. VERIFIED.** `server/run.ts:469-489`.
4. **Files cross the space in 40 kB parts, one write and one take each. VERIFIED.** `server/hub.ts:1039-1042`,
   `:1105-1107`, `:964-965`; `server/source-host.ts:297-299`, `:430`.
5. **`GET /api/rooms` scans every `RoomAccess`. VERIFIED.** `server/rooms.ts:51`, `server/index.ts:178`,
   `server/hub.ts:363-382`.
6. **Storage is measured by reading every entry of every room of the owner.** `server/storage.ts:25-33`.
7. **The client refetches on every activity line.** `client/lib/use-room.ts:57`. Follow-on bug:
   `client/forum/ForumPage.tsx:34` sets `rooms` to `[]` on a failed poll, so the open room unmounts and loses drafts.
8. **`/api/system` is polled every 15 s by every room page and never shown there. VERIFIED.**
   `client/lib/use-room.ts:37-47`.
9. **`headOf` reads all versions; `fullDoc` is one read per section.** `server/plandoc.ts:59-75`.
10. **Each model call reads the same entries again.** `server/model-host.ts:209-232`, `:241`.
11. **The register is recomputed for the whole room.** `server/hub.ts:1150-1170`.
12. **The hub's change stream is unfiltered.** `server/hub.ts:133-142`. SUSPECTED.
13. **`git grep` output buffered up to 64 MiB.** `server/sources.ts:178-219`.
14. **Smaller.** `server/room-keys.ts:117-142`; `server/sealed-space.ts:75` and `server/room-grants.ts:26` never
    pruned; `server/remote.ts:114`; `client/panes.tsx:44-49`, `:217`; `client/forum/ForumPage.tsx:12-16`.

### Duplicate code

1. **Take, answer, commit loop, 7 copies.** `server/check-host.ts:52-86`; `server/sandbox-host.ts:107-132`,
   `:152-174`, `:195-211`; `server/source-host.ts:166-200`, `:371-444`; `server/model-host.ts:190-266`.
2. **Retry worker, 7 copies.** `check-host.ts:87-92`, `sandbox-host.ts:226-243`, `source-host.ts:201-206`,
   `:445-450`, `model-host.ts:267-272`.
3. **"Write a request, wait, withdraw on timeout", 5 to 6 copies.** `check-host.ts:108-120`,
   `source-host.ts:468-480`, `files.ts:217-228`, `sandbox-ask.ts:32-36`, `scripts.ts:159-170`, `run.ts:450-459`.
4. **Host setup, `close()` and main block, 5 to 6 copies.** `agent-host.ts:18-28`, `:64-80`; `check-host.ts:45-50`,
   `:94-129`; `sandbox-host.ts:64-69`, `:247-265`; `model-host.ts:276-294`; `source-host.ts:453-489`;
   `space-host.ts:66-75`; `pdf-worker.ts:110-118`.
5. **Renewed "Info" entry, 5 copies.** `space.ts:57-72`, `source-host.ts:105-113`, `sandbox-host.ts:77-105`,
   `model-host.ts:104-120`, `provider-host.ts:86-96`.
6. **Base64 part split and reassembly, 4 writers and 6 readers**, with differing completeness checks.
7. **Number-from-env helpers, about 10 private definitions.**
8. **Client fetch with CSRF outside `client/lib/api.ts`, 7 copies.** `client/AdminPanel.tsx:17-22`,
   `client/RoomsPanel.tsx:26-31`, `client/lib/me.ts:26-31`, `client/panes.tsx:204-207`,
   `client/forum/SaveDocs.tsx:27-30`, `client/lib/pictures.ts:35-37`, `client/forum/RoomPlace.tsx:327-329`.
9. **Idempotent upload with retry, 3 copies.**
10. **The expert page re-implements the FORUM page's forms.** `client/App.tsx:40-49`, `:64-75`, `:137-207`.
11. **Text tables with overlapping strings.**
12. **Small exact duplicates:** the ID pattern (`hub.ts:1031`, `:1062`, `images.ts:101`); the `RoomLink` peek five
    times in `source-host.ts`; `cookieOf` (`index.ts:76`, `auth.ts:72`).

### Dead code

- **Used nowhere:** `server/sandbox-host.ts:37,39` (re-exports); `server/sealed-space.ts:77` `holdsRoomKey`; ten text
  keys in `client/lib/texts.ts` (`budgetUsed`, `fewModels`, `standings`, `noMajority`, `failsChecks`, `objOpen`,
  `objResolved`, `objDeclined`, `by`, `markdown`) and two in `client/forum/texts.ts` (`expert`, `people`);
  CSS `.system-bar__host--down`; documented and read by no code: `FORUM_SUBSCRIPTION_LOGIN`,
  `FORUM_TOKENS_PER_USER_DAY`.
- **Used only by tests:** the entry kind `AdminAudit` (written at `server/providers.ts:78`, shown nowhere);
  `server/hub.ts:100` `checkReason`; `server/sealed-space.ts:69` `setRoomKeys`; `server/llm.ts:243` `callSignal`.
- **Leftovers of shared copies** (not removable alone): `server/files-client.ts:96-112` `filesTools`;
  `server/search.ts:15-22`; `client/lib/chatcrypto.ts:73` `fingerprint`.
- **Read in code, documented nowhere:** `FORUM_FILES_MAX_DEPTH`, `FORUM_FILES_MAX_READ_MB`, `FORUM_FILES_MAX_TEXT_KB`,
  `FORUM_FILES_SERVICE_ID`, `FORUM_SCRIPT_PARALLEL`, `FORUM_SCRIPT_WAIT_S`, `FORUM_SPACE_CALL_TIMEOUT`,
  `FORUM_SPACE_CONNECT_TIMEOUT`.
- `package.json` has no `sandbox` script although `launch.ts:13` has that role.


## 3.2 Second pass: codemode-forum: providers, credentials, room encryption, OIDC, launch, settings, quota, storage

This part was written by the first reader of the server files before it stopped; its other half is in the section on runs, prompts and sources.

Part B: providers and credentials, room encryption, OIDC, launch/space host, settings, quota, storage.
Nothing was executed (no scratch scripts were needed for this slice); every VERIFIED below means the code path was read end to end.

### Security

- **Encrypting a room can leave it encrypted with a key nobody holds (data loss).** VERIFIED (read, not run). `codemode-forum/server/room-keys.ts:106` writes `RoomCrypt` (for good, unique) first; the owner's box (`RoomKey`) is written only later in `#hold` → `boxForPeople` (`room-keys.ts:184-188`, `:173-174`), after `#grant` (several space calls). If the web process dies, or any space call in `#grant`/`boxForPeople` fails between the two, the room is marked encrypted, the key exists only in this process's memory, and no box exists. `sweep` (`room-keys.ts:195-201`) renews grants but never retries `boxForPeople`; it closes the room after `FORUM_ROOM_OPEN_S`, and then the key is gone. `unlock` needs the key (`:150`), so the room can never be opened or written again (`sealEntry` throws `RoomLocked`, `sealed-space.ts:141`). Input: the owner's own `POST /api/rooms/<room>/encrypt`; precondition: room owner plus a crash or a transient space error; result: the owner's room is lost. Fix direction: write the owner's box in the same transaction as `RoomCrypt`.
- **An encrypted room keeps more readable than the README's known risk says ("room names, people, times and figures about runs").** VERIFIED from the `PLAIN` table and the entry types. Readable in the space, its file and backups:
  - the whole register of sources: `SourceRef` is not in `PLAIN` (`codemode-forum/server/sealed-space.ts:15-52`), so address, title, licence, note, the reason for declining and who decided (`codemode-forum/server/register.ts:25`) are plain;
  - web addresses the table voted on: `SourceVote.address` is a plain field (`sealed-space.ts:38`);
  - file paths of the sources and of file notes: `SourceFile.path`, `FileNote.path` (`sealed-space.ts:35-36`);
  - the workspace link and saved/uploaded file names: `RoomLink`, `PlanSave`, `UploadDone` are not sealed (`codemode-forum/server/files.ts:47`, `:96`, `:99`);
  - `ForumRun.info.note`, which carries provider error text and run notes (`codemode-forum/server/run.ts:558`), and the room's `ForumSetting`.
  Who gains: anyone who reads the space, its file or a backup (the operator, another process) learns which sites, repository paths and files an encrypted room works with. Worse than described.
- **A room key stays in the memory of the other processes after the grant cache ran out.** VERIFIED. `codemode-forum/server/room-grants.ts:26-39`: the cache entry `{ key, until }` is never deleted; it is only replaced when the same room is asked for again in that process. After a room closes and nobody asks again, agents, model, sources, checker and sandbox keep the 32-byte key in their `Map` until they restart. The README says "a few seconds (FORUM_GRANT_CACHE_MS, 15 s)". The key is not used by code after `until`, but it is there for whoever reads the process's memory. The map also grows by one entry per room ever asked (never pruned).
- **A setting can end up twice, and then the page reads the older one for good.** VERIFIED (read, not run). `codemode-forum/server/settings.ts:123-130`: the comment says "the entry is unique per key", but the write has no `unique` option. Two first writes of one key at the same moment (a double click on the administrator's limits, a room's defaults, `payer.ts:58` for a person's chosen models) both find nothing to take and both write. From then on each save takes one entry and writes one, so two always remain, and `readSetting` (`settings.ts:118-121`, `peek` = oldest first) returns the older value. Effect for `limits`: an administrator lowers the calls per day or the run budget and the previous value stays in force (`model-host.ts:76`, `hub.ts` via `readLimits`). Precondition: administrator or room owner, two concurrent requests.
- **A removed person keeps the room key; it is never changed.** VERIFIED. `room-keys.ts:161` only removes the person's box. The key itself is made once (`room-keys.ts:105`) and "a room is never decrypted again"; there is no rotation. A former member or viewer who kept the key (their browser opened the box) can decrypt everything written later if they ever get the space's file or a backup. Not in the known risks.
- **Provider error texts go back unscrubbed outside the login flow.** SUSPECTED (I did not check what each provider's SDK puts into its messages). Only a login scrubs what was typed (`codemode-forum/server/provider-host.ts:144`). Not scrubbed: the test call of a person's key (`codemode-forum/server/llm.ts:159`, `:162` → `provider-host.ts:191`, a `ProviderResult` in the space for ten minutes, although keys are "never in the Space"), and every failed run call (`llm.ts:304` → `codemode-forum/server/model-host.ts:249` → `LlmResult.error` → the run's note and room line, `codemode-forum/server/run.ts:558`, shown to every member and viewer and stored plain even in an encrypted room). If a provider echoes the key or part of it (several echo a masked key), the payer's key fragment reaches the other people of the room. Precondition: a room member runs on their own key and the provider rejects it.
- **Rewriting a room at encryption looks only at the oldest 200 entries of each type.** SUSPECTED (not run). `room-keys.ts:123`: `readAll(..., { limit: 200 })` then a filter for plain ones. Plain entries normally are the oldest, but an entry written plain by a process that asked `roomStateOf` just before `RoomCrypt` was written is newer than sealed ones; with more than 200 older entries of that type it is never found, at any unlock, and stays plain. Also every rewritten entry gets a fresh full lease (`:119`, `:132`), so encrypting restarts the lifetime of everything in the room.
- **The reach check after a subscription sign-in spends the shared daily call limit.** VERIFIED. `llm.ts:167-180` pings every model of the provider's catalog, each through the shared gate (`llm.ts:128`, `model-host.ts:100`); it runs by itself after such a sign-in (`provider-host.ts:155-157`). A catalog of some hundred models uses a large part of `FORUM_LLM_PER_DAY` (500) and, at 20 a minute, holds the provider job for many minutes. Precondition: administrator; effect: runs of the day end with "daily model budget used up".
- **[FIXED 2026-11-30 for Docker; `launch.ts` still passes the whole environment]** **Every role but the sandbox gets the whole `.env`.** VERIFIED. `codemode-forum/docker/docker-compose.yml:40-42` gives `../.env` to the shared role anchor; only `sandbox` resets it (`:102`). So `FORUM_ADMIN_PASSWORD`, the OIDC client secret and provider keys set in the environment are also in the agents, sources (fetches remote repositories, parses files) and checker containers. `codemode-forum/server/launch.ts:19`, `:36` likewise passes the full environment to all seven roles, the sandbox included. I did not check what the sandbox hands on to its children (isolate.ts is outside this slice).
- **The default space socket lies in `/tmp`.** SUSPECTED (I did not read `connectSpace`; the client checks no peer as far as `space-host.ts:49`, `:58` show: every connection is `peer-forum`). `codemode-forum/server/space.ts:12`, `codemode-forum/server/space-host.ts:50`: another local user can create `/tmp/codemode-forum-space.sock` while the space is down; the roles then talk to that process, which can also publish its own `ProviderPrompt.publicKey`, to which the web process seals what an administrator types (`providers.ts:162`). The server side is sound (mode 0600, refuses a non-socket, `spaces/src/socket.ts:112`, `:134`). Matters only on a machine with other local users and without Docker.
- **OIDC, small points.** VERIFIED. `codemode-forum/server/oidc.ts:84` checks the scheme of `token_endpoint` and `jwks_uri` but not of `authorization_endpoint`, which the browser is sent to (`:95`). `oidc.ts:161`: keys are fetched again only for an unknown key ID, so a key the provider withdrew stays accepted until the web process restarts. Both need a hostile or compromised provider; the token arrives over TLS from the token endpoint.
- Checked and found sound (VERIFIED): `oidc.ts` state, nonce and PKCE S256 are 32 random bytes each (`:94-98`); alg allow-list RS256/ES256/EdDSA with the key type bound to it (`:134-137`); issuer, audience, azp, exp, iat, nonce, subject (`:144-151`); skew 120 s; replies bounded at 256 KiB, no redirects (`:27`, `:46`). `seal.ts`: fresh ephemeral key and IV per answer, HKDF over both public keys, AAD names login, prompt and process (`:18`, `:51`). `sealed-space.ts`: random 96-bit IV per entry, 16-byte tag, AAD names type, room and every readable field (`:108`, `:115-118`), all unique fields are readable fields, so rewriting keeps uniqueness. No way back from encrypted to plain through the API: `RoomCrypt` is written once and nothing takes it. Grants: only to `Process` entries, non-members get nothing through the web process; `unlock` needs a role in the room (`index.ts:191`) and the right key (`room-keys.ts:150`). `quota.ts`: admission under a lock taken in a transaction, two processes cannot both take the last use (`:23-33`). A person's provider jobs, prompts, answers and cancels are all matched by `owner` (`providers.ts:98-101`, `:159-161`, `:168-169`). No provider base URL can be set by an administrator or a person anywhere in these files (no SSRF path found; `FORUM_PROVIDER_MODULE` is refused without `FORUM_TEST=1`, `llm.ts:97`).

### Optimization

- **Every write of a room entry in a room that is not encrypted costs one extra space call.** VERIFIED. `codemode-forum/server/sealed-space.ts:97-99`: a "no" is never kept, so `sealEntry` (`:139`) peeks `RoomCrypt` before each write of any of the 36 types, in every process (a run's messages, sections, ballots, lines, read steps, upload and preview parts). Most rooms are not encrypted. Keeping the "no" for a second or two would halve these round trips, at the price of plain writes in that window (which `sealRoom` rewrites at the next unlock).
- **Every unlock scans the whole room.** VERIFIED. `room-keys.ts:191` starts `sealRoom` at each unlock; it makes one `readAll` of up to 200 full entries for each of the 36 types (`:121-123`), also when nothing is plain. A marker "this room is fully sealed" would save 36 reads per unlock.
- **Grants: per open room and sweep, the process list is read again.** VERIFIED. `room-grants.ts:65-66` reads all `Process` entries and the room's grants, then renews one grant per process one after the other (`:67-72`); `room-keys.ts:195-201` does this for every open room every 20 s. One read of the processes per sweep and renewals in parallel would do.
- **`boxOpenRooms` after any person saves a key walks every open room and every person in it** with two peeks each, in sequence (`room-keys.ts:164-179`, called at `index.ts:207`). A person may repeat the same key, so a signed-in user can cause rooms × people × 2 reads per request (within the request quota).
- **The model process recomputes its model and provider lists every 10 s.** VERIFIED for the cadence (`model-host.ts:180`), SUSPECTED for the cost of `checkAuth`: `llmInfo` (`llm.ts:212-220`) calls `getAvailable` and `isSubscription` per provider in sequence, `adminModels` (`:193-203`) calls `getAvailable` again, and `providerViews` (`provider-host.ts:22-33`) calls `checkAuth` for every provider in sequence, only to find the JSON unchanged.
- **Two reads of up to 5000 `Spend` entries for one check.** VERIFIED. `codemode-forum/server/models.ts:31-37`: `spentToday` and `spentTodayUsd` read the same entries; `hub.ts:740-741` calls both, and `model-host.ts:218` reads them before every visitor call. One function returning both sums halves it. Beyond 5000 entries a day the sum is too low (limit in the read).
- **Admission of one call is about seven space calls** (`quota.ts:21-33`: transaction, take lock, count day, count minute, write use, write lock, commit). The lock could be the counter (one entry with day and minute counts), which also removes the 26-hour `QuotaUse` entries.
- `providers.ts:97-101`: the state of the providers page is four `readAll` per request (up to 750 entries) plus `procsOf`; `askOwn` reads all `ProviderInfo` (`:138`) where `askProvider` peeks one (`:115`).

### Duplicate code

- `llm.ts:129-133` and `llm.ts:294-304`: the same "must think" options, call and text extraction in `pingModel` and `llmText`; `llm.ts:153-160` and `:174-178`: the same try/add usage/collect error loop in `providerTest` and `reachCheck`.
- **[FIXED 2026-12-01: `answer` and `failure`; the three branches stay twice]** `provider-host.ts:167`, `:191`, `:197`, `:201`, `:212`: five times "write a failed `ProviderResult` with the message cut to 300"; `work` (`:194-214`) and `ownWork` (`:172-192`) are the same three branches.
- `providers.ts:110-129` and `:134-151`: `askProvider` and `askOwn` parse the same body and write the same job.
- Reading `RoomCrypt` exists three times: `sealed-space.ts:98`, `room-grants.ts:35`, `room-keys.ts:59-61`. `room-keys.ts:56-64` is one peek pattern written three times.
- **[FIXED 2026-12-01: one `spentOf`; the two reads per check remain, see Performance]** `models.ts:31-37`: `spentToday` and `spentTodayUsd` differ in one field name.
- **[FIXED 2026-12-01: the `LIMITS` table]** `settings.ts:67-72` and `:79-84`: the six limits listed twice (check and cut); a table of the six would serve both.
- **[FIXED 2026-12-01: the texts are constants in `limits.ts`, the regex is built from them, `tests/fatal-texts.test.ts`]** `codemode-forum/server/limits.ts:34` (`FATAL_LLM`) repeats as a regex the texts of `storage.ts:78-79` and `llm.ts:272`, `:282`, `model-host.ts:100`. A changed wording silently turns a fatal error into one that is retried three times (`run.ts:547`).
- `settings.ts:23` and `codemode-forum/client/lib/presets.ts:6`: the type `Way` twice.

### Dead code

- `llm.ts:279-286` with `windowStart`, `calls`, `dayStart`, `dayCalls` (`:26`, `:36`): the process-local limits run only without a call gate. `model-host.ts:100` always sets one and nothing else calls `llmText` (rg over server and tests). Dead in production and in tests.
- `oidc.ts:38`, `:43`: the `basic` option of `fetchJson` has no caller in FORUM (nor in spaces-files, whose copy this is). `oidc.ts:92`, `:101`, `:103`, `:152`: `maxAgeS`/`authAfter` are never used by FORUM (`auth.ts` calls `begin()` without it); `clockSkewMs` and `now` of `OidcConfig` are never set by `auth.ts:53`. Kept equal to spaces-files by a check, so removing them means changing both.
- Exported but used only inside their file (no test either): `llm.ts` `usageOf`, `addUsage`, `NO_USAGE`; `provider-host.ts` `providerViews`; `providers.ts` `ANSWER_LEASE_MS`; `sealed-space.ts` `sealEntry`, `openEntry`, `checkTemplate`; `room-keys.ts` `roomOpenMs`; `room-grants.ts` `GRANT_LEASE_MS`; `space-host.ts` `persistentSpaceLimits`, `retentionLimits`.
- Used only by tests besides their own file: `provider-host.ts` `scrub`; `sealed-space.ts` `sealFields`, `openFields`, `SealedTemplate`; `storage.ts` `storedBy`, `ownStoreBytes`, `ownSpaceBytes`; `RoomKeeper.sealRoom` as a public method.

### Not read

- Read in full: `llm.ts`, `provider-host.ts`, `providers.ts`, `seal.ts`, `sealed-space.ts`, `room-keys.ts`, `room-grants.ts`, `oidc.ts`, `models.ts`, `launch.ts`, `space-host.ts`, `settings.ts`, `quota.ts`, `storage.ts`, `hub.ts` lines 1-99.
- Read only in the parts traced: `index.ts` (lines 84-233, 316-353), `hub.ts` (870-882 and single lines), `model-host.ts` (96-120 and its error lines), `auth.ts` (40-150), `docker/docker-compose.yml` (the role anchor and the sandbox), `spaces/src/socket.ts` (100-150).
- Not read: `own-access.ts`, `payer.ts`, `places.ts` (how a person's key file is kept and chosen), `isolate.ts`, `client/lib/roomcrypto.ts` and `chatcrypto.ts` (the browser's side of the room keys and `boxRoomKey`), pi-ai's own handling of credentials and error messages.

## 3.3 Second pass: codemode-forum: browser client, sandbox workers, deployment files

Re-read by a second reader: the `onerror` injection (reproduced with the real `safeLinks` and `renderMarkdownToHtml`), `env_file` for every role (`codemode-forum/docker/docker-compose.yml:40-42`) and the host network on big (`codemode-forum/docker/docker-compose.hostnet.yml:7-21`). The same `markdown.ts` is a shared copy in codemode-chat, help-site and (slightly different) spaces-mmo, where the same input also breaks out of `alt`; there it renders only bundled help articles, so only FORUM renders attacker text with it.

Second pass, read-only. Scratch scripts beside this file: `fuzz-md.mjs` (Markdown renderer), `dead.mjs` (texts, tips, CSS classes, exports), `expert-only.mjs` (texts only the expert page uses). `npm --prefix codemode-forum run typecheck` passes. Findings are ranked by severity inside each section.

### Security

- **Stored XSS through an image inside an image's text (new, not one of the two reported bypasses).** VERIFIED with `fuzz-md.mjs`.
  - Input: `![a[b](https://x.test/y)](x onerror=location='javascript:alert\x281\x29' y)` as the text of a section.
  - Output of `renderSection`: `<img src="https://x.test/y" alt="a<a href="x onerror=location='javascript:alert\x281\x29' y" target="_blank" …>`. The browser reads `onerror=…` as an attribute of the `<img>`.
  - Cause: `codemode-forum/client/lib/markdown.ts:49-50` writes the `<img>` first, then `:52-63` runs the link pattern over the HTML just written. An image text may hold `[`, so the link pattern starts inside the `alt="…"` value and its `<a href="` closes the attribute. A relative link target may hold spaces, so the attacker names further attributes.
  - `safeLinks` (`codemode-forum/client/lib/safe-markdown.ts:9`) does not see it: its pattern matches `[a[b](https://x.test/y)` (allowed) and the rest `](x onerror=…)` has no opening bracket.
  - Sink: `codemode-forum/client/panes.tsx:59` and `:137` (`dangerouslySetInnerHTML`), on the FORUM page and on `/expert`.
  - Attacker: a room member with write rights (section editor, `panes.tsx:204`, `server/hub.ts:562` stores the text as it comes; a person's section is shown as HTML from revision 1), or model output from revision 2 on (a model steered by a source or a web search result).
  - Victim: everyone who opens the plan pane of that room, including the owner and administrators.
  - Gain: script in FORUM's origin. It can read the CSRF token from `/api/me` and act as the victim (admin settings, own-access jobs, room access). In an encrypted room it can patch `crypto.subtle` or draw its own prompt and take the room password at the next unlock. No CSP stops it (already reported).
  - `()` cannot appear in the target (the link pattern ends at `)`), which is why the example uses `\x28`; `location='javascript:…'` needs no parentheses.
  - `tests/plandoc.test.ts:147-149` tests only a literal `<img …>`.
- **Every role container gets the whole `.env`.** VERIFIED in the compose file.
  - `codemode-forum/docker/docker-compose.yml:40-42` (`x-role`, `env_file: ../.env`) applies to space, checker, web, agents, model and sources. Only the sandbox resets it (`:102`); pdf and python have none.
  - `.env` holds the model keys (`codemode-forum/.env.example:26`), `FORUM_OIDC_CLIENT_SECRET` (`:35`) and `FORUM_ADMIN_PASSWORD` (`:29`).
  - The comment at `docker-compose.yml:258` calls the model container "the only process with model credentials". With keys in `.env` that is not so.
  - Precondition: the operator keeps keys in `.env`, and an attacker gets code execution in one of those containers. The sources container is the likely one: it fetches remote repositories and parses files of authors of sources.
  - Gain: the model API keys, the OIDC client secret, the admin password.
- **On big, four containers share the host's network.** VERIFIED in `codemode-forum/docker/docker-compose.hostnet.yml:7-21`.
  - web, agents, model and sources run with `network_mode: host`. None of them listens on a public interface (web binds 127.0.0.1, `:12`; the others open no port).
  - But each can reach every loopback-only service of big: the tunnel to the forum's space (no authentication), spaces-files on 127.0.0.1:4200 (plain HTTP) and 4210, other applications' loopback ports.
  - Precondition: code execution in one of the four (again the sources container is the most exposed). Gain: the wall "loopback only" of every other service on big no longer holds for that container.
- **The space port trusts every connection, and the sandbox trusts what a request says about its sender.** VERIFIED for the code path; by design per the compose comment.
  - `docker-compose.yml:71` publishes the space on 127.0.0.1:4180 of nano; `docker/forum-nano-tunnel.service:9` brings it to 127.0.0.1:4180 of big.
  - Any local process on either host is a forum process to the space. It can read and write every room that is not encrypted, and write a `PythonRequest` with `client: { admin: true }`: `codemode-forum/server/sandbox-host.ts:179` checks `mayPython` against that field alone.
  - Precondition: a local account or another compromised service on big or nano. Gain: all forum data, Python runs as administrator.
- **Scripts and PDFs share two worker slots; a busy worker fails the job instead of queueing it.** VERIFIED by reading both sides.
  - The sandbox runs two PDF loops and two script loops (`codemode-forum/server/sandbox-host.ts:232`, `:238`); the pdf worker takes two jobs in all (`codemode-forum/server/pdf-worker.ts:61`, `:65-67`) and answers the third "busy".
  - A script that meets a busy worker ends with that message (`codemode-forum/server/script-runner.ts:47`) after its use of the day was already counted (`sandbox-host.ts:163`).
  - Attacker: a room member, or an author of a source, with two PDFs that take the full 30 seconds. Gain: scripts of all rooms fail for that time and still use up the allowance of the day. Not checked: what the sources process does with a PDF answered "busy".
- **No memory limit from outside for a single job; in `unshare` mode none at all.** VERIFIED.
  - A job's only memory bound is `--max-old-space-size` (`codemode-forum/server/isolate.ts:53`), which does not cover typed arrays and WebAssembly memory. `JOB_LIMITS` (`codemode-forum/server/job-users.ts:14`) sets processes and core size, not address space.
  - In Docker the container's 768 MiB is the wall (`docker-compose.yml:162`), shared by the worker and all jobs. It has no `memswap_limit` (the python container has one, `:205`), so with swap on the host a job may use that much again. The pdf worker does not mark its jobs for the kernel as the python worker does (`choom`, `codemode-forum/server/python-worker.ts:33`).
  - With user namespaces (this machine, a server without Docker) there is no limit: a hostile PDF may take the machine's memory for up to 30 seconds. Input: a PDF with streams that unpack to much more than their size, by a member or an author of a source. Not reproduced with a real PDF.
  - CPU: `cpus: "${NANO_CPUS:-0}"` (`docker-compose.yml:163`) is no limit unless the operator sets it; only the time limits hold.
- **In `unshare` mode the host's files and unix sockets stay in reach of an escaped job.** SUSPECTED (needs a way out of QuickJS or pdfjs into Node, which I did not look for).
  - `codemode-forum/server/isolate.ts:57-58`: a new network and mount namespace, but only the directory of the space's socket is covered. The child runs as the forum's user; Node's `--permission` is all that keeps it from `.env`, `.local/auth/credentials.json`, `~/.pi/agent/auth.json`.
  - Node 22's permission model does not cover connections. A unix socket with a path is not held back by the network namespace: `FORUM_FILES_SOCKET` (spaces-files as the forum's agent host), the Docker socket where the user may use it.
  - The mode is not silent: without any isolation the sandbox takes no work (`codemode-forum/server/sandbox-host.ts:74`, `:238`, `:264`). That part is right.
- **The pdf worker's container is the full production image.** VERIFIED: `docker-compose.yml:133` (`phi-spaces-forum:prod`).
  - `codemode-forum/server/isolate.ts:7` and `docker-compose.yml:129-131` say it holds "no file of the forum". It holds all of `server/`, `node_modules`, `.next` and git, world-readable. No secret is in the image (`.dockerignore` keeps `.env`, `.local` and keys out; no env for this container).
  - Gain for an escaped job: a large set of code to work with. The python image holds five files of Pyodide and the worker only (`codemode-forum/docker/Dockerfile:112-121`).
- **The pdf worker ends when a script's child cannot be started.** SUSPECTED (not reproduced).
  - `codemode-forum/server/pdf-worker.ts:38-49` (`relayScript`) has no `error` listener on the child. A failed start (no process left: four users of 32 each equal the container's `pids_limit` of 128, `docker-compose.yml:161`) is an unhandled `error` event, the worker exits and both running jobs are lost. The PDF path (`isolate.ts:82`) and the python worker (`python-worker.ts:44`) handle it.
- **File and room names of encrypted rooms go to the proxy's log.** VERIFIED on the page's side; the log format of nginx is its default (not in the repository).
  - The page sends names in the address: `codemode-forum/client/forum/RoomPlace.tsx:326` (`upload?…&name=<file name>`), `:250` and `:264` (`preview?path=`, `download?path=`), `codemode-forum/client/lib/pictures.ts:32`, the room in every path and in `/ws/<room>`.
  - `codemode-forum/docker/nginx-codeforum.conf:32` logs every request line.
- **Default socket path in `/tmp`.** SUSPECTED for the attack, VERIFIED for the default.
  - `codemode-forum/rust/forum-space/src/main.rs:52` and `.env.example:45-46`: `unix:/tmp/codemode-forum-space.sock`. The socket itself gets mode 0600 after the bind (`spaces/rust/phi-wire/src/lib.rs:490-491`).
  - Another local user who listens on that path first makes the space refuse to start (`lib.rs:546`), while the other roles connect to that user's socket and hand it their requests. Only on a machine with other local users; Docker uses TCP.
- **Outside Docker the sandbox process holds every secret of `.env`.** VERIFIED.
  - `codemode-forum/server/launch.ts:19` and `:36` pass the whole environment to every role, and `server/env.ts:11-18` loads `.env` in each process. `sandbox-host.ts:14` says the process "holds no key". Its children get a clean environment (`isolate.ts:54`), so this matters only if the sandbox process itself is taken over.
- **nginx.** VERIFIED in `codemode-forum/docker/nginx-codeforum.conf`.
  - `:44` `proxy_read_timeout 3600s` holds for every request, not only `/ws/`: a slow answer of the web process keeps a connection for an hour.
  - `:42` sends `Connection: upgrade` on every request (no `map` on `$http_upgrade`), so no connection to the web process is reused.
  - No `ssl_protocols`, ciphers or session settings here; they come from the server's global file, which I could not read.
- **Containers without limits or a read-only file system.** VERIFIED.
  - `mem_limit` and `pids_limit` exist only for pdf and python. space, checker, sandbox, web, agents, model and sources have neither.
  - `read_only` only for sandbox, pdf, python and sources (`docker-compose.yml:121`, `:143`, `:186`, `:292`).
  - The base images are named by tag, not by digest (`codemode-forum/docker/Dockerfile:12-13`).
- Checked and found in order:
  - No Docker socket is mounted anywhere. pdf and python have `network_mode: none`, `cap_drop: ALL` plus three capabilities, `no-new-privileges`, a read-only root and no `.env` (`docker-compose.yml:141-160`, `:184-202`): the README's promise holds.
  - Both workers refuse to start with a network interface, as non-root or with other capabilities (`pdf-worker.ts:29`, `python-worker.ts:79`, `job-users.ts:51-63`).
  - A job's user is cleared before reuse (`job-users.ts:32-48`); time limits are kept by kills from the parent (`isolate.ts:80`, `script-runner.ts:84`, `python-worker.ts:39-42`).
  - Lines from a job are bounded before parsing (`lines.ts`, `python-ask.ts:65`); results are copied field by field (`isolate.ts:62-68`, `python-ask.ts:109-119`), so a forged `__proto__` does nothing.
  - A JavaScript script's `read` is bounded per file by the sources (`server/sources.ts:108`).
  - pdfjs is asked for no XFA, fonts, images or fetches (`pdf-extract.ts:24`).
  - `python/package-lock.json` has an integrity hash for all three packages and the image installs with `npm ci --ignore-scripts` (`Dockerfile:107`).
  - Workspace previews carry `sandbox` in their CSP (`server/index.ts:263`), so an SVG opened from `RoomPlace.tsx:277` runs nothing.
  - React 19 refuses `javascript:` in the `href`s built from server data (`AdminPlace.tsx:170-174`, `Register.tsx:51`, `RoomLink.tsx:63`).
  - Own API keys: typed into one field's state, sent once, cleared (`AdminPlace.tsx:158-162`); never in storage, an address or a log.
  - Room crypto: PBKDF2-SHA-256 with 600 000 rounds, the private key not extractable and in memory only (`chatcrypto.ts:8`, `:35`; `RoomCrypt.tsx:15-16`). The password stays in the page; the room key goes to the server by design (`RoomCrypt.tsx:67`).

### Optimization

- `codemode-forum/client/panes.tsx:217`: while a section's editor shows a newer text of someone else, every keystroke computes the whole difference again (`diffText`, up to 4 million table cells, `client/lib/diff.ts:10`). No memo. VERIFIED. The same for a save conflict at `codemode-forum/client/forum/SaveDocs.tsx:96` on every render of the fold.
- `codemode-forum/server/hub.ts:357`: every snapshot of every room computes the standings over all runs; only `/expert` shows them (`client/App.tsx:245`, `StandingsPanel`). VERIFIED that nothing else reads the field; the cost of `standings()` not measured.
- `codemode-forum/client/forum/RoomPlace.tsx:155`: the start form is keyed by the JSON of the room's defaults. When the owner saves defaults, every member's form is mounted anew and loses what they had chosen. VERIFIED by reading.
- `codemode-forum/client/lib/use-room.ts:29` and `RoomPlace.tsx:45-193`: each snapshot renders the whole room again (files, table, plan, both documents side by side); `DocPane`, `TalkPane` and `RunPanel` are not memoized. In `TalkPane` each keystroke in the answer field filters all messages once per thread (`panes.tsx:371`). VERIFIED by reading, not measured.
- `codemode-forum/client/forum/AdminPlace.tsx:68-72`: the settings page asks for the providers every 10 seconds (every 2 while something runs) as long as it is open, for every signed-in person (`OwnAccess.tsx:41`). VERIFIED.
- `codemode-forum/client/forum/RoomPlace.tsx:250`: up to 400 pictures of a workspace copy are each an `<img>` that the server reads through the room's agent. They load lazily, but there is no smaller preview. VERIFIED on the page's side.
- What every page loads: `app/layout.tsx:2` puts `client/styles/layout.css` (20 kB, mostly the expert page and the help) on every page. `HelpTip` pulls `client/lib/tips.ts` (32 kB, both languages) into every page with a control. Both text tables (`client/lib/texts.ts` 23 kB, `client/forum/texts.ts` 31 kB) ship both languages. VERIFIED by the imports; the built chunk sizes not measured.
- `codemode-forum/server/script-runner.ts:58`: a script's start is given a fixed 800 ms. On a loaded host a slower start counts against the script's 2000 ms. VERIFIED by reading, not measured.

### Duplicate code

- The people of a room, three times: `codemode-forum/client/forum/ForumPage.tsx:22` and `:181-207`, `codemode-forum/client/RoomsPanel.tsx:11` and `:44-49`, `codemode-forum/client/forum/Guide.tsx:20` and `:78` (the `Access` type, the fetch, give and remove).
- Models grouped by provider with a tick each, three times: `codemode-forum/client/AdminPanel.tsx:50-54`, `codemode-forum/client/forum/AdminPlace.tsx:207` and `:215-226`, `codemode-forum/client/forum/OwnAccess.tsx:70-71` and `:81-86`.
- The download's file name: `codemode-forum/client/panes.tsx:107` writes out what `adoptFile` is (`codemode-forum/client/lib/adopt.ts:16`).
- The pattern for `script:<id>`: `codemode-forum/client/panes.tsx:35` and `:139`, and `codemode-forum/server/scripts.ts:179` (`scriptsIn`).
- The last round of the ballots is worked out twice in one component: `codemode-forum/client/panes.tsx:320` and `:345`.
- The bar of the expert page is written three times: `codemode-forum/client/App.tsx:85-90`, `:95-100`, `:114-131`.
- Storage with try and catch: `codemode-forum/client/lib/theme.ts:10-11` has `read` and `write`; `codemode-forum/client/forum/RoomPlace.tsx:51-63` writes the same inline four times.
- The two workers: the socket's user, the check for a network interface, the socket set up as its owner and the "busy" answer are in both `codemode-forum/server/pdf-worker.ts:25-31`, `:58-67`, `:100-106` and `codemode-forum/server/python-worker.ts:24`, `:79-100`.
- An environment number with bounds: `codemode-forum/server/python-limits.ts:2-5` and `codemode-forum/server/scripts.ts:27`.
- The hardening of the pdf and the python container is written out twice (`codemode-forum/docker/docker-compose.yml:140-160` and `:183-202`); the file already uses an anchor for the roles (`:24`).

### Dead code

- Unused, found by `dead.mjs` across client, server and tests:
  - `P.crypt.closed` (`codemode-forum/client/forum/texts.ts:53` and `:136`).
  - `fingerprint` (`codemode-forum/client/lib/chatcrypto.ts:73`): no caller in the forum. The file is a copy held equal to spaces-mmo's by `checks/shared-copies.test.mjs`, so it can only go in both.
  - `scriptLimits().readBytes` for JavaScript: only Python uses it (`codemode-forum/server/python-ask.ts:12`); a JavaScript `read` is bounded elsewhere.
- The expert page `/expert` (`codemode-forum/app/expert/page.tsx`): still reachable by its address, linked from no page (the text key for the link is unused, already reported). The help names it (`client/help/articles.ts:70`, `:106`), `tests/page.test.ts:33-34` checks the file exists, `tests/screenshots.ts:101` takes a picture of it. It does not know encrypted rooms (no unlock) and has the same XSS sink. Whether it is still wanted is the user's call. Used by it alone:
  - `codemode-forum/client/App.tsx`, `codemode-forum/client/AdminPanel.tsx`, `codemode-forum/client/RoomsPanel.tsx`.
  - `StandingsPanel` (`codemode-forum/client/panes.tsx:274`) and the `standings` of every snapshot.
  - 29 keys of `client/lib/texts.ts` (`expert-only.mjs`): `signIn`, `signOut`, `signInTitle`, `signInText`, `yourName`, `saveName`, `room`, `off`, `models`, `task`, `sources`, `docs`, `repo`, `remote`, `noRepo`, `ref`, `drop`, `srcDocs`, `srcRepo`, `on`, `perModel`, `noTask`, `lead`, `helpLink`, `tasks`, `log`, `empty`, `hosts`, `today`.
  - Most of `client/styles/layout.css` outside the help (`.panel`, `.runline`, `.answers`, `.system-bar`, …; the shared panes use some of them on the FORUM page too).
- Used only by tests: `safeLinks` as an export (`codemode-forum/client/lib/safe-markdown.ts:9`), `openQuestion` (`client/lib/next-step.ts:77`), `WORDS` (`client/help/articles.ts`), the types `GuideState`, `StepProgress`, `StepInput`, `SetModel`.
- Exported but used only in their own file (the `export` is not needed): `askToNotify`, `LIGHT`, `lightText`, `CostPreview` (`client/forum/RunForm.tsx:16-27`), `ScriptResultView` (`client/forum/Scripts.tsx`), `splitTableRow` (`client/lib/markdown.ts:15`), `diffTokens` (`client/lib/diff.ts:13`), `ITER` (`client/lib/chatcrypto.ts:8`), `roomKeyAad` (`client/lib/roomcrypto.ts:12`), `PICTURE` (`client/lib/pictures.ts:7`), `contrastInkForHex` (`client/lib/palettes.ts`).
- Clean: all 88 tips are named by a control; the German and English text tables have the same keys; `client/styles/page.css` has no unused class; `layout.css` only the one already reported.
- Leftovers from codemode-chat: none in code. Only comments say "taken over from codemode-chat" (`server/launch.ts:3`, `client/AdminPanel.tsx:2`, `client/HelpApp.tsx:2`, `client/lib/theme.ts:3`, `client/styles/layout.css:1`).

### Not read

- `codemode-forum/client/help/articles.ts` (the article bodies, excluded by the task).
- `codemode-forum/client/lib/texts.ts`, `codemode-forum/client/forum/texts.ts`, `codemode-forum/client/lib/tips.ts`, `codemode-forum/client/lib/palettes.ts`: checked by script for unused and missing keys, not read line by line.
- `codemode-forum/client/styles/layout.css`, `page.css`: class names checked by script, the rules not read.
- `codemode-forum/client/ThemeControls.tsx` and the first 30 lines of `codemode-forum/client/RoomsPanel.tsx`: not read.
- Long lines were cut at 520 characters in `RunForm.tsx`, `TaskForm.tsx`, `SaveDocs.tsx`, `RoomDefaults.tsx`, `Guide.tsx`, `AdminPanel.tsx`, and at 1100 to 1500 in the other files of `client/forum/`: the ends of a few long lines (mostly text tables and long prop lists) were not seen.
- Not in the brief but touched: of `server/hub.ts`, `run.ts`, `source-host.ts`, `sources.ts`, `index.ts`, `env.ts` only the lines cited. The crates `phi-space-host` and `phi-wire` only for the socket's bind. Nothing of pi-codemode, QuickJS, Pyodide or pdfjs was audited for a way out; every finding that needs one is marked SUSPECTED.
- Nothing was started: no container, no server, no browser. The XSS was reproduced on the renderer's output, not in a page.



## 3.4 Second pass: codemode-forum: runs, prompts, sources, export

Re-read by a second reader: `cleanText` (`codemode-forum/server/plandoc.ts:56`) timed again with the real function: 16,000 blanks 0.2 s, 32,000 0.85 s, 64,000 3.4 s; and TABs inside a line survive it, so the `java<TAB>script:` bypass of 3.1 can reach the page.

Read-only. Timings measured with small node scripts on the regexes copied verbatim (scratch folder `audit2/rx/`, Node on this machine). Nothing in the repository was changed or run. Not repeated here: what `docs/code-audit-2026-11-30.en.md` section 3, `part-b.md` and `forum-client-workers.md` already list.

### Security

- **[FIXED 2026-11-30]** **Any signed-in user can block the web process for every room: quadratic `cleanText` on a section edit. VERIFIED (code path read, regex timed).**
  - The route: `POST /api/rooms/<room>/section` reads up to 64 kB (`codemode-forum/server/index.ts:446`) and calls `hub.writeSection` (`hub.ts:562`). There is no length check before `writeVersion` (`hub.ts:591`) → `build` → `cleanText` (`plandoc.ts:126`). The size limit (`plandoc.ts:129`) comes only after.
  - `cleanText` (`plandoc.ts:56`) uses `/[ \t]+\n/g`, which is quadratic on a run of blanks without a newline. Measured:
    - 24 kB: 0.5 s;
    - 64 kB: 3.4 s (one request);
    - 192 kB: 30.5 s.
  - The limit is 30 edits a minute per room session (`hub.ts:174-177`, `:565`), so one room allows about 100 s of blocked event loop per minute, and more rooms add up.
  - Load-back of a saved file allows 192 kB (`hub.ts:989`) and goes through the same `cleanText` per section (`hub.ts:1011`), so 30 s per request. Precondition there: a member whose linked project folder holds such a file.
  - Precondition: a signed-in user (open registration) with a room and a task of their own. Gain: the web process, which serves every room, every sign-in and the WebSockets, does nothing else meanwhile.
  - Further quadratic regexes run in the checker on each version, about 0.5 to 1 s per 24 kB section each:
    - `checks.ts:41` `PHASE` (24 kB of `*`: 1.1 s);
    - `checks.ts:73` `quotesIn` (24 kB of newlines: 0.6 s);
    - also `register.ts:174`, `research.ts:42` (`[.,;:!?*_]+$`), `review.ts:35` (the `|` split), `review.ts:46` `parsePick`.
- **[FIXED 2026-11-30]** **Cubic backtracking in `parseMessages` freezes the agents process. Cost VERIFIED (timed); reachability SUSPECTED.**
  - `codemode-forum/server/talk.ts:44`: `^(question|…|disagree)\b\s*(?:to\s+(…))?\s*(?:(?:on|to)?\s*#([0-9a-f]{4}))?\s*:\s*(.*)$` has four adjacent optional `\s*` runs. A line of a keyword, then blanks (spaces or tabs), and no colon backtracks cubically.
  - Measured: 1000 blanks 0.6 s, 2000 blanks 4.6 s, 6000 blanks 126 s. One answer of ten lines `note` + 1500 spaces + `x` (15 kB) took 18.6 s.
  - Input: model output. `parseMessages` runs on every reply (`codemode-forum/server/run.ts:980`), on the MESSAGES part of every review and turn (`run.ts:1042`, `:1078`) and on the kickoff (`talk.ts:60`). It runs inside the agents process, which serves every run of every room. While it runs, the event loop is blocked, `keepAlive` renews no lease, and every open item and slot transaction of that process lapses.
  - Precondition: a room member who writes the brief, or the author of a source a model reads. Either can ask the model to end a line with a long run of blanks. A line needs about 1000 or more blanks to cost a second, within `maxTokens` of 700 to 1800. That a model emits this reliably is not tried. Runs of blanks tokenize cheaply.
  - Leases (`ITEM_LEASE_MS`, 60 s) lapse only when one blocked stretch exceeds that. The realistic 15 kB answer (18.6 s) stays under it. It still stalls every other agent of the process for that time, at each such answer.
  - Gain: every run on the installation stalls, and work items fail or repeat.
  - **[FIXED 2026-11-30: `verdictOf`, `server/keyword.ts`]** The same shape occurs twice more:
    - `codemode-forum/server/ballots.ts:44` (`BALLOT\s*:?\s*\**\s*(APPROVE|REJECT)` with `m`): `BALLOT` + 2000 spaces took 2.5 s.
    - `codemode-forum/server/compare.ts:76` (`PREFER\s*:?\s*\**\s*(X|Y)`): `PREFER` + 2000 spaces took 2.8 s.
- **[OPEN: needs a decision, a person has no way to close or reopen an objection]** **A token change to a section closes the person's objection, and the table may then accept. VERIFIED.**
  - `codemode-forum/server/hub.ts:605-607` promises "no version is accepted by the table while it is open".
  - What happens instead:
    - The revise item marks every objection it took up as `resolved` once `writeVersion` wrote any new revision (`run.ts:1114-1117`). A one-character change is enough, because only an unchanged hash is refused (`plandoc.ts:131`, `:143`).
    - The check for objections the reviser may not decline (`run.ts:1103-1104`) runs only when nothing changed.
    - `tally` blocks only on objections of the person or the checker that are still `open` (`run.ts:822`, `ballots.ts:83`).
    - A model's own objections are re-checked in its next ballot (`run.ts:1017-1025`). A person's objection is never re-checked: no code reopens it (rg `reopen` in `hub.ts`: none).
  - Input: the reviser's output, steered by a source or the brief. Precondition: author of a source, or a member.
  - Gain: the person's veto is defeated, and the table accepts a version that ignores it.
  - Same for an objection the table decided on (`model: "table"`, `origin`).
- **Prompt data is not delimited as the README's known risk says ("marked as data in every prompt"). VERIFIED. Worse than described.**
  - Nothing that comes from data is escaped, so the data can close its own delimiter:
    - What was read goes between `<<<SOURCES` and `SOURCES>>>` (`codemode-forum/server/calls.ts:112`). A file, a repository line, a web search title or snippet (`research.ts:51`) or a script's output can contain `SOURCES>>>` and then write outside the block.
    - The brief, the document and the other table's document go between `"""` (`calls.ts:162`, `:184`, `:273`, `:343`, `:373`, `:414`, `:425`).
  - Not marked as data at all:
    - The titles and notes of web results in the review's list of sources to vote on (`calls.ts:377`). They come from `register.ts:156` `found.title`, an attacker's page title.
    - Messages of the discussion, including the person's ("outranks any decision", `talk.ts:145`).
    - Objection texts, the person's file notes (`sources.ts:74`) and picture names (`images.ts:143`).
  - Input: the author of a web page that a search returns, or of any read file. Precondition: none beyond that.
  - Gain: text that reads as instructions to every model at the table. All models read the same source, so a majority is in reach (see below).
- **What model output can do beyond text. VERIFIED by tracing `run.ts` `execute`, `keep`, `decide`, `tableDecides`.**
  - It cannot forge another model's vote, ballot, pick or source vote. Each is written with `model: slot.model`:
    - `talk.ts:90`: one vote per model and proposal, none on its own proposal (`talk.ts:86`).
    - `run.ts:1039-1040`: ballot slot unique per model and round.
    - `run.ts:1005-1006`: pick.
    - `run.ts:1051`: source vote, only on addresses the prompt listed.
  - It can only confirm or withdraw its own objections (`run.ts:1017`).
  - It can make binding decisions with fewer accomplices than it looks: the proposer counts as agreeing (`talk.ts:130`). With three models, one steered proposer and one vote are a majority.
  - Through `withTakeovers` (`run.ts:707-716`), a decided "take over" proposal becomes an objection with `model: "table"` that no reviser may decline (`run.ts:696`, `:1104`).
  - A source the document cites is accepted into the register by more than half of the present models (`register.ts:189`). Since all models read the same injected source, this is reachable. In the known-risk class, but it shows the register's "accepted" is no human check.
  - It can fill the room's register: every URL a section cites becomes a `proposed` SourceRef, on each review (`run.ts:1049`) and on each view of the register (`hub.ts:1162`). At 300 entries (`register.ts:29`, `:77`) a person's own `addRef` is refused (`register.ts:97`). Precondition: author of a source. Gain: the person can no longer add sources to the register by hand. Low.
  - It can make the run wait: a `question to person` adds a `person` item that waits up to `personWaitMs` (`run.ts:903`, `:985`).
  - Scripts: bounded per item (`run.ts:612`), language re-checked per program (`run.ts:596`). Python and the `read` scope go through the sandbox, which earlier reports found sound.
  - It cannot trigger saves into the spaces-files folder by itself. Saves are started only by a person (`hub.ts:1060`), but they copy every script an accepted version cites (`hub.ts:1077-1088`, any `script:<id>` of the room), which is a known risk.
- **Message IDs have 16 bits, so votes go to the wrong proposal. VERIFIED (logic and probability).**
  - `codemode-forum/server/talk.ts:34`: `newMsgId` is 2 random bytes. The same space of IDs holds all messages of a table's document over all runs, plus the person's (`talk.ts:67`).
  - Chance of a collision: 7 % at 100 messages, 50 % at 300, certain at 1000.
  - Effect when two messages share an ID:
    - `decide` (`talk.ts:129`) counts one proposal's votes for the other.
    - After one of them is decided, the other is never decided (`talk.ts:128`).
    - `keep` refuses a model's vote on the second proposal (`talk.ts:86`).
    - `withTakeovers`/`settleTalk` takes the first message's `takeover` (`run.ts:694`).
    - The person's answer is filed under the first match (`hub.ts:509`).
  - The result is a decision nobody voted for. Not attacker-steerable (the IDs are random), but a correctness bug in the voting.
- **Reads with a limit return the oldest entries, so long-lived documents silently use stale state. VERIFIED.** `readAll` returns the oldest first and stops at `limit` (`spaces/src/client.ts:324-330`, `spaces/src/core.ts:1166-1178`). Several readers then sort and take the newest:
  - `codemode-forum/server/ballots.ts:102-104` `acceptOf` reads 5 `PlanAccept` entries, and nothing removes them (`run.ts:833`, `hub.ts:528`).
    - From the sixth accept on, the page, `chosenOf` (`export.ts:71`) and every save keep showing and exporting the fifth accepted version. A later person accept "is final" but is ignored.
    - Precondition: a member who accepts six times, or runs plus accepts.
  - `plandoc.ts:59-65` `headOf`/`versionsOf` reads 2000 versions. After 2000 versions (each revision, each person edit, each load-back is one) `headOf` stays at version 2000.
    - `writeVersion` then builds version 2001 again, hits `UniqueConflict` on the slot for 20 s and throws "the document is busy" (`plandoc.ts:97-102`), so the document can never be written again.
    - A member can reach this by editing sections in a loop (rate allowing, not checked).
  - `ballots.ts:100` (500 ballots), `review.ts:53` (1000 objections), `talk.ts:67` (2000 messages): beyond these, the newest round's ballots, objections and messages are invisible, so `afterReview` sees no approvals and no new objections.
  - `calls.ts:407` (200 `PlanCheck`): a revise prompt gets old checker findings.
  - `files.ts:102` (2000 `PlanSave`): the saves of a block lose their newest entry. A save then sends an old `expected` version and gets a conflict on every try. `SCRIPTS_BLOCK` grows by one per cited script per save, so it gets there first.
- **The quote check passes quotes that are not in the file. VERIFIED.**
  - `check-host.ts:211` counts a quote as found unless the answer starts with "No line contains". `search` answers in other words for:
    - a quote of one character ("A search needs at least two characters", `sources.ts:116`);
    - a file whose path has characters `safeGlob` refuses (`+`, `@`, a blank; `sources.ts:60`, `:117`; `pathsIn` accepts `@` and `+`, `checks.ts:62`).
  - The search is a case-insensitive substring match on the first 200 characters (`sources.ts:133`, `check-host.ts:211`), so any two-character fragment of any line of the file passes.
  - A quoted path without a slash is searched with the glob `**name` (`sources.ts:118`), so the line may stand in another file whose name ends the same way.
  - SUSPECTED: other error texts of the sources process also pass. I did not read how `source-host.ts` answers `call`; if `askSources` throws instead, the check fails rather than passes.
  - Input: model output or a member's section. Gain: fabricated quotes pass the check that gates the ballots (`run.ts:774`).
- **One check can start thousands of `git grep` runs, one after another. VERIFIED.**
  - `checks.ts:120-125` asks the sources process once per quote line, in sequence. A 24 kB section holds about 1500 lines like `` > `a.ts`: xx ``, and a document has 40 sections. The 60-failure cap (`checks.ts:90`) does not stop the questions.
  - Each question is a space round trip and a `git grep` over the commit (`sources.ts:211`). The checker's transaction is kept alive meanwhile (`check-host.ts:198`), while the agent gives up after 60 s (`check-host.ts:246`).
  - Precondition: a member (section edit) or model output. Gain: the checker and the sources process are busy for a long time, for every room.
- **[FIXED 2026-11-30 in the renderer]** **TAB survives `cleanText`, so the reported `java<TAB>script:` link bypass is reachable. VERIFIED (run).**
  - `plandoc.ts:56` removes blanks only before a newline and trims the ends. A TAB, and every other control character (`\x00`, `\x0b`, …), inside a line stays.
  - Both ways in keep them: the person's section edit (`hub.ts:591` → `writeVersion` → `build`) and model output (`calls.ts:453` `parseSection`).
  - Test: `cleanText("[x](java\tscript:alert(1))")` returns it with the TAB. So report 4.1 of the earlier audit is reachable from a member and from a steered model.
- **Reading steps skip the budget's in-flight check. VERIFIED. Low.**
  - `admit` returns at once when the item already holds a reservation (`run.ts:254`). Reading and script steps book with `keep = true` (`run.ts:604`, `:621`, `:644`).
  - So steps 2 to 8 of an item are checked only against the booked usage (`run.ts:591`), not against the reservations of other items or against the reserve for the ballots (`run.ts:259-262`).
  - With several agents per model, each item can go one call past the budget. A revise item can spend the ballot reserve on reading.
  - Input: model output that asks to READ. Gain: a run ends somewhat over its budget, paid by whoever pays the run.
- **Who pays: consistent. VERIFIED.**
  - Every model call of a run carries `run.params.client` and `store` (`run.ts:573`), including compare items (ForumRun params) and the final round (`run.ts:418-419`, spread from the parent).
  - Scripts (`run.ts:614`) and web searches (`run.ts:634`) carry the same client.
  - The search is gated in the sources process (`source-host.ts:155`), not only in the prompt.
- **The TLS agent client has no timeout per request. VERIFIED (code). Effect SUSPECTED.**
  - `codemode-forum/server/files-net-client.ts:228-231`: a request waits until the connection closes. A spaces-files listener that accepts and never answers hangs every FILES call of the sources process (snapshot, save, upload, preview).
  - `FilesAgentClient.call` retries only on a rejection (`files-client.ts:53-57`). The web side gives up after `filesWaitMs`, but the sources process keeps the call and its transaction.
  - Shared copy: also in `spaces-files/client/agent-net-client.ts`.
- **A snapshot walks any number of directories. SUSPECTED (not run).** `files.ts:168-179` limits files, bytes and depth, but not directories or `listPage` calls. A linked folder with thousands of empty directories (8 levels deep) costs one FILES round trip each, inside the 120 s wait. Precondition: anyone who may create folders in the linked workspace.
- **Small points.** VERIFIED unless marked.
  - `restore.ts:67`: the dry run without `--yes` switches the live store's journal mode to DELETE (`PRAGMA journal_mode = DELETE` succeeds when no process holds the store). The space process will probably set WAL again; I did not check that.
  - `backup.ts:22-24`: `VACUUM INTO` creates the backup with the process umask, not 0600. Whether others can read it depends on the directory (SUSPECTED).
  - `images.ts:109`, `register.ts:69`, `files.ts:245` count outside the transaction, so concurrent requests can pass the per-task picture limit (12), the register limit (300) and the notes limit (400) by a few.
  - `run.ts:1049`: `proposeRefs` runs in its own transaction while the ballot's transaction is still open. A ballot that is later aborted leaves its register entries.
  - Budget races: `admit` is serialized, because the run entry is taken inside its transaction (`run.ts:252`), so two items cannot both pass the same check. The per-address day allowance at the start of a run is a check-then-act (`hub.ts:740-741`); `model-host` backs it up for each call (see `part-b.md`).
  - `forecast.ts` only estimates and enforces nothing.
  - Output cannot force rounds past the limits:
    - `params.rounds` is at most 8 (`MAX_ROUNDS`);
    - checks are at most `CHECK_ROUNDS` per round;
    - the closing ballots end the run;
    - each item makes at most `MAX_TRIES` (3) paid tries, each admitted;
    - reading is at most 8 steps and 24 calls (`calls.ts:85`).
    The reading-step gap above is the only way past the budget.
  - Decompression bombs: zip and gzip are only sniffed by their first bytes (`files.ts:149-150`), never inflated. The JPEG is never decoded, and its frame size is capped at 1568 (`images.ts:106`).
  - Entry lifetime: room entries live `FORUM_TTL_HOURS`, one year by default (`index.ts:10`, `hub.ts:116-119`), so the `limit` findings above build up within that lifetime rather than expiring first.
  - Found sound:
    - git use: `-e` before the query, a hex commit, a ref regex that refuses a leading `-`, a glob allow-list, `:(glob)` pathspecs, `cat-file` with index paths only (`sources.ts:178-224`).
    - `safePath`, `uploadName`, `saveName` (no traversal).
    - Save paths are `link.project.path` plus a base name (`hub.ts:1071`).
    - JPEG check without decoding (`images.ts:28-55`); pdfjs without images, fonts or XFA (`pdf-extract.ts:170`).
    - `export-plan.ts` writes to an operator-given path only. Exports read only the room's own entries (`export.ts:89-114`, all filtered by `session`).

### Optimization

- **Every model call reads the run and the task twice.** `calls.ts:218-219` and again `calls.ts:226`, `:234`. VERIFIED.
- **One review item reads the document's whole history many times.** VERIFIED. `headOf` (all up to 2000 `PlanDoc` entries with up to 40 refs each) runs:
  - in `execute` (`run.ts:1008`);
  - in `unchangedSince` (`run.ts:942`, plus `ballotsOf`);
  - in the prompt (`calls.ts:331`, `:365`);
  - twice in `fullDoc` with one read per section (`run.ts:1014`, `:1046`);
  - in `afterReview` (`run.ts:815`, `:820`, `:838`).
  - `refsOf` twice (`run.ts:1047`, `:1049`) and `webResultsOf` (2000 entries, `research.ts:32`) once per ballot with source votes. The earlier report names `headOf` itself; this is the multiplier per item.
- **`messagesOf` (up to 2500 entries) runs for every prompt (`calls.ts:287`), every `keep` (`talk.ts:77`), every finish of a kickoff, review or stall, and every 2 s for a waiting `person` item** (`run.ts:984-985`, item goes back with `notBefore` +2 s, `run.ts:510`).
- **`owed` and `discussionText` are quadratic in the messages.** `talk.ts:112` (a filter over all messages per message) and `talk.ts:151` (`slice(i + 1).some`). At 2000 messages that is 4 million comparisons per call.
- **`work()` asks `sourcesOf`, `scriptsOn` and `researchOn` (peek plus room settings) on every item.** The model process asks the same again for the prompt, together with `pythonProblem` (`run.ts:585-587`, `calls.ts:299-300`).
- **The quote check is sequential.** `checks.ts:120-125` (see Security). `Promise.all` in small batches would do.
- **`FrameReader` copies the whole buffer on every chunk** (`agent-net-frames.ts:18`). A 22 MB reply (a 16 MiB file as base64) in 64 kB chunks copies about 3.8 GB. Shared copy with spaces-files.
- **`sweep` takes up to 2000 items and 400 slots one call at a time inside the closing transaction** (`run.ts:293-294`). Usually small, VERIFIED as written.

### Duplicate code

- `run.ts:600-605`, `:617-622`, `:641-645`: the same "write ReadStep unique, on conflict return, book with keep" transaction, three times.
- The last ballot of a model, its version and the sections changed since then are computed three times: `run.ts:940-944` (`unchangedSince`), `calls.ts:336-338` and `calls.ts:364-366`.
- Objection writing in a review and in a turn are the same loop: `run.ts:1028-1035` and `:1071-1077`.
- Review items for all present models are built four times: `run.ts:763`, `:780`, `:788`, `:801`.
- `calls.ts:334-335` and `:359-360` set up `whole`, `all` and `title` identically. The turn and review prompts repeat the objection line format and the MESSAGES line (`calls.ts:350-351`, `:387-388`).
- **[FIXED 2026-12-01: `clip` and `tableKey` in `server/util.ts`]** `clip` is defined identically in `talk.ts:35`, `review.ts:23` and `compare.ts:269` (and differently in `register.ts:35`). `key()` exists in `talk.ts:63`, `ballots.ts:98`, `review.ts:48` and `plandoc.ts:48`.
- `BALLOT` (`ballots.ts:44`) and `PREFER` (`compare.ts:76`) are the same regex shape. Both are cubic, and one fix would serve both.
- The cost string is built twice in `closingLine` (`run.ts:273`, `:281`).
- **[FIXED 2026-12-01: `newest`/`newestOf` in `server/util.ts`]** `newest()` in `export.ts:64` duplicates the "sort by ts, take first" in `acceptOf` (`ballots.ts:103`) and `resultOf` (`compare.ts:78`).

### Dead code

- Used nowhere besides its definition: `files-client.ts` `filesTools` (already known as a shared-copy leftover).
- Used only by tests outside their own file:
  - `calls.ts` `readingText` (says so), `OUTLINE`;
  - `sources.ts` `listDir`, `readLines`;
  - `checks.ts` `anchorOf`, `phasesIn`;
  - `images.ts` `checkJpeg`;
  - `plandoc.ts` `sectionOf`;
  - `export.ts` `APPENDIX_MARK`;
  - `compact-store.ts` `residue`, `compactStore`.
  - All are also used inside their own file, so only the `export` is test-only.
- Never used outside their file, though exported: `run.ts` `readRun`, `callModel`, `CHECK_ROUNDS`; `register.ts` `refIdOf`, `REGISTER_LIMITS`; `sources.ts` `textPiece`, `safeGlob`, `TEXT_LIMITS`; `check-host.ts` `checkWaitMs`; `files.ts` `pdfKind`, `FILE_NOTE`; `files-net.ts` `keyIdOf`; `lines.ts` `LINE_LIMITS`; `pdf-extract.ts` `extractPdf`.
- `talk.ts:44`: `objection` is parsed as a message kind, but every caller of `keep` filters it out (`run.ts:980`, `:1042`, `:1078`, `talk.ts:60`), so that branch never yields a kept message.
- `search.ts` `searchAllowed`, `searchesPerDay` and `CODEMODE_SEARCH_PER_DAY`: dead in FORUM because the caller always passes `allowed` (`source-host.ts:159`). Already reported as `search.ts:15-22`.
- SUSPECTED: `hub.ts:738-741`, the per-address day allowance, applies only to non-admin clients without a `user:` address (`payer.ts:21`). It may be reachable only from such clients (scripts with the admin password). Not checked further.

### Not read

- Read in full: `run.ts`, `calls.ts`, `talk.ts`, `ballots.ts`, `review.ts`, `register.ts`, `plandoc.ts`, `checks.ts`, `check-host.ts`, `export.ts`, `export-plan.ts`, `compare.ts`, `forecast.ts`, `sources.ts`, `files.ts`, `files-client.ts`, `files-net.ts`, `files-net-client.ts`, `agent-net-frames.ts`, `images.ts`, `pdf-extract.ts`, `lines.ts`, `research.ts`, `search.ts`, `backup.ts`, `restore.ts`, `compact-store.ts`.
- Not re-read: `llm.ts`, `models.ts` (covered in `part-b.md`).
- `hub.ts`: only 495-535, 560-630, 709-760, 985-1012, 1060-1110 and 1148-1170; `index.ts` 445-458 and 124.
- Not read: `source-host.ts` beyond its web gate (how it answers `call`, so whether its error texts start with "No line contains" in other cases), `scripts.ts` beyond `scriptFileName`/`scriptsIn`, and the model process's handling of `maxTokens`, which decides how long a whitespace run a model can emit.



## 3.5 Third pass: codemode-forum: room hub and sources process

Re-read by a second reader: the line list reads `ForumLine` with a limit of 250 and keeps the last 200 of what comes back (`codemode-forum/server/hub.ts:340`); the store returns the oldest first, so newer lines are left out once there are more.

Read in full: `codemode-forum/server/hub.ts` (1234 lines), `codemode-forum/server/source-host.ts` (489 lines). Read where traced: `server/index.ts` (route gate 140-240, routes 255-316 and 400-462), `server/storage.ts` (1-140), `server/files.ts` (helpers named below), `server/images.ts` (100-136), `server/register.ts` (88-122), `server/rooms.ts` (35-56), `server/research.ts` (17-33), `server/quota.ts` (19-34), `server/run.ts` (195-197, 321-322, 624-640), `spaces/src/client.ts` (`readAll`, oldest first). Nothing was run. Findings already in `docs/code-audit-2026-11-30.en.md` section 3 are not repeated.

### Security

Ranked by severity.

- **A workspace copy is not counted when a task is admitted, and copies stay behind when task creation fails or times out. Uncounted copy and orphans VERIFIED. Filling the whole Space SUSPECTED.**
  - Admission: `server/index.ts:198-200` reserves `addsAtMost(body, rooms)` for `POST /task`. The workspace copy is not part of that estimate. It is up to `FORUM_FILES_MAX_TEXT_KB` (4 MB) of text plus its index (`server/files.ts:25`), and the sources process writes it with the room's year-long TTL (`server/source-host.ts:263-273`, `req.ttl` = `hub.ts:438` `this.#ttl`).
  - Orphans: `hub.ts:437-439` takes the copy first. Only then does it check the `room` documents (`:446-449`, which throws "not a task of this room" / "no document yet to read") and write docs and `PlanTask` (`:462-468`). Nothing removes the `SourceFile`/`SourceIndex` entries when a later step throws. The same happens when the hub gives up after `sourceWaitMs() + filesWaitMs()` (150 s, `:438`): the sources process keeps walking and writes the copy anyway. `alive()` (`source-host.ts:264`) checks only the lease, not the caller.
  - The copy ID is random (`source-host.ts:262`). The cleanup at `:255` only touches the same `blockId`, and every `createTask` makes a fresh one (`hub.ts:413`), so orphans are never cleaned up. The 30-task cap (`hub.ts:426`) does not count them.
  - Effect on the owner: `storage.ts:25-32` counts every entry with the room's `session`, orphans included. A member can push the owner over `FORUM_OWN_STORE_MIB` (8 MiB) with two or three failing requests. Rooms and tasks cannot be deleted, so the owner stays blocked until the entries expire.
  - Effect on the Space: the measure is cached for 60 s (`storage.ts:41`, `:65`). Within that window an owner with several linked rooms can add 6 tasks/min/room (`hub.ts:423`) × 4 MB, all uncounted. That can pass `FORUM_OWN_SPACE_MIB` and approach the Space's 64 MiB, where every write fails for everyone, administrators included.
  - Not checked: whether an account from open registration can get a spaces-files folder to consent to its own room agent. Also not measured: how fast a 4 MB walk is.
  - Input: `POST /api/rooms/<room>/task` with `files: true` and a `room` id that fails.
  - Precondition: a member of a linked room (owner's storage), or the owner of linked rooms (the Space).
- **Two FILES workers serve every room, and a walk keeps going after its caller gave up. Code VERIFIED; the effect on other rooms SUSPECTED (not timed).**
  - `server/source-host.ts:208`: two `filesWorker` loops serve check, snapshot, preview, upload and save for all rooms.
  - A snapshot walk reads up to 400 files and 64 MB, and every PDF goes through `askPdf` (`:258`). Its lease is renewed for as long as it runs (`:376`). The hub's wait (`hub.ts:438`) and room lock end, but the walk does not.
  - A member can start a new walk each time: up to 6 tasks a minute (`hub.ts:423`).
  - With two slow walks queued (for example a linked folder full of large PDFs, or the TLS client without a request timeout from 3.4), every other room's previews, downloads, saves, uploads and link checks time out after `sourceWaitMs`/`filesWaitMs`.
  - Precondition: a member of a linked room.
  - Gain: FILES stops working for all rooms.
- **The room's line list freezes once it holds more than 250 lines. VERIFIED.**
  - `hub.ts:340` reads `ForumLine` with `limit: 250`, which returns the oldest 250 (`spaces/src/client.ts:324-330`), then keeps the last 200 of those. Newer lines never reach the page.
  - Lines are trimmed only in `createTask` and `startRun` (`hub.ts:424`, `:763`). `#trimLines` (`:674-679`) reads the same oldest 250 and removes at most 52 per call, so it never catches up with a backlog.
  - Lines also come from `systemLine` in `accept`, `writeSection`, `object`, images, the register and link (18 calls in `hub.ts`, 9 in `run.ts`), and from saves and uploads in the sources process (`source-host.ts:412`, `:426`). All live for `FORUM_TTL_HOURS` (one year).
  - Normal use reaches 250. A member reaches it quickly: `writeSection` allows 30 a minute, `accept` has no limit (next finding).
  - Gain: later lines ("X accepted version …", "X uploaded …", "X removed the picture …", "Not saved on acceptance …") are hidden from the other members. This is the room's audit trail.
  - Not in the earlier list of oldest-first limits (3.4).
- **`accept`/`adopt` have no rate limit, and each runs the whole register. VERIFIED.**
  - `hub.ts:520-537` has no `#allow`.
  - Each accept writes a `PlanAccept` (one-year TTL, nothing removes it) and one or two lines. It runs `#unaccepted` → `register()` (`:531`, `:1150-1165`): `chosenOf`, `headOf` and `fullDoc` for every task of the room, plus `proposeRefs` writes. It also reads the run.
  - The only bound is the per-IP API quota.
  - Precondition: member.
  - Gain: load on the web process and the Space, storage on the owner, and the line freeze above.
  - Viewers trigger the same register computation and its `proposeRefs` writes with GET requests: `GET …/register` (`index.ts:421`) and `GET …/plan/<block>.md` (`hub.ts:628` → `#unaccepted`). Both are outside storage admission (GET).
- **Renaming an outline heading twice at once creates a second `PlanTask`. Code path VERIFIED; the race window not measured.**
  - `hub.ts:574` reads `task` before the transaction.
  - `:580` takes the `PlanTask` with `NO_WAIT` and ignores the result. A plain `take` returns null for an entry another transaction holds, which is why `space.ts` has `takeExisting`.
  - `:582` then writes `{ ...task, outline }` from the stale copy anyway.
  - So two concurrent renames of different outline headings (two members, or two tabs) leave two `PlanTask` entries for the block. The page shows the task twice, the 30-task cap counts it twice, and one rename's outline is lost.
  - Precondition: member.
- **A member can pre-claim the save ID of a later acceptance. VERIFIED, low.**
  - `hub.ts:1062-1064` and `:1100-1101` answer an existing save ID with `had`, whatever document version it saved.
  - The save on acceptance and `adopt` use the predictable ID `acc-<block>-<table>-<version>` (`:159`, `:553`).
  - A member who saves the current draft under `acc-<block>-A-<n+1>` makes the later acceptance of version n+1 return `saved` (`adopt`, `:555`) without writing it. The project folder keeps the draft while the page says the accepted version was saved.
- **The sources process trusts the path and the room named in a FilesRequest. Low (needs a relink race or a process that writes to the Space). VERIFIED.**
  - `doSave` writes `req.path` into the current `link.project.workspace` (`source-host.ts:320`, `:328`). Only `mkdir` is checked against `link.project.path` (`:323`).
  - `doUpload` uses the `path` from the first step (`:300-303`, named at `:287`).
  - If the owner relinks between the hub building the path (`hub.ts:1071`) or the naming step and the write, the file lands in the new workspace under the old folder path, wherever the room's agent may write.
  - A pre-filled `path`/`opId` in an upload request skips naming altogether (`:386`).
  - More generally, every FilesRequest and SourceRequest acts as `agentOf(req.session)` (`:215-217`) for whatever `session` it names. Any process that can write to the Space can read or write any linked room's folders, which goes beyond the room key the README names.
- **The ownership check of a folder to link fails open. VERIFIED, low.** `source-host.ts:233`: `owns` returns false on any error from `listGrants` (timeout, unavailable, rate limit), not only on `permissionDenied`. A transient error then links a folder the room's agent owns, which `:242` is meant to refuse.
- **A task's name is checked outside the room lock. VERIFIED, low.** `hub.ts:415` runs before `#exclusive` (`:425`). Two concurrent `createTask` calls with the same `name` both pass. Both documents then save to `<name>.md` (`:1070`), so the second save gets a conflict, and a `room` copy holds two files with one path (`:450`).
- **`GET /link` shows the FILES host peer name to viewers. VERIFIED, low.** `hub.ts:891` returns `filesInfo` (the tenant and `FORUM_FILES_HOST`) to anyone with read access (`index.ts:253`). `source-host.ts:13` says it is "shown to a room's owner".
- **Uploads are not deduplicated in flight, and uploads and saves share one part namespace. VERIFIED, low.**
  - `hub.ts:1040` deletes the `UploadPart` entries under the same ID while the same upload's request may still be pending. A double send fails as "incomplete", or writes a second file under a new free name.
  - `#writeFile` uses `uploadId: saveId` (`:1105`), so an upload whose ID equals a pending save ID deletes that save's parts. That needs the other person's ID.
- **Found sound:**
  - The role gate runs before every hub call (`index.ts:185-192`). Every hub read and write puts the room's `session` in its template, so ids from bodies and queries cannot reach another room (images `images.ts:120-132`, register `register.ts:116`, notes `files.ts:247`, saves, previews).
  - Viewers reach only GET routes.
  - `preview` serves SVG under `CSP: sandbox` (`index.ts:263`), and the download name is sanitized (`hub.ts:955`).
  - `startRun`: single run under the lock and unique `ForumRun` (`hub.ts:766-780`); budget caps for members (`:723-737`).
  - `researchOn` never searches on a person's own access (`research.ts:26-27`), and a model cannot set `client` (`run.ts:634`).
  - `packOf` checks a remote URL again (`source-host.ts:121`).
  - `workspacePath` + `denied` keep previews inside the linked folders (`:354-355`).
  - FILES calls act as the room's own agent, so spaces-files enforces per-room grants.

### Optimization

- **A load-back moves up to 8 MiB through the Space before the 192 kB check.** VERIFIED. `hub.ts:987-989`: `#fetch` with `want: "text"` lets the sources process write up to `PREVIEW_BYTES` as `PreviewPart` entries (`source-host.ts:361-363`). Only then does the hub refuse anything over `2 × docBytes`. Fix: pass the maximum in the request.
- **The docs pack reads the workspace copy's parts too.** VERIFIED. `source-host.ts:142` reads every `SourceFile` of the block (limit 2000), which includes the files and room copies (up to 4 MB), then drops those with a `sourceId`. Fix: put the absence of `sourceId` in the template, or give doc parts a `sourceId: "docs"`.
- **The pack cache evicts in insertion order, not by use.** VERIFIED. `source-host.ts:98`: a pack in use is dropped after 32 newer ones and read again from the Space (up to 4 MB). SUSPECTED: memory, 32 packs × 4 MB of text plus the repository packs per sources process.
- **`say` reads every message of both tables to find one thread root.** VERIFIED. `hub.ts:509`: 2 × `messagesOf` (up to 2500 each) per message. A `peek` on `{session, blockId, msgId}` would do.
- **The roll call is read for the whole room and filtered in memory.** VERIFIED. `hub.ts:338` reads `RollCall {session}` (limit 200, oldest first, never removed: `run.ts:960`) and filters by `runId`. So after about 200 roll-call answers the current run's roll call no longer shows. The same holds for `outcome`: `PlanStrategyStat` limit 50 and `PlanCompare` limit 200 at `hub.ts:637-638`, so it shows an old run. Putting `runId` in the template fixes both the cost and the result.
- **`snapshot` reads `readLimits` twice** (`hub.ts:357`), and `writeSection` reads `#tasks` twice (`:564`, `:574`). Small, VERIFIED.
- **`#tableOf` without a run reruns `#runShown`** for each call of `plan`, `talk`, `accept`, `adopt`, `planMarkdown`, `outcome`, `register` per task, and `save` (`hub.ts:386-388`). That is a peek, up to one `readExisting`, a count and three `TableRun` reads each time. `register()` calls it once per task.
- **`forecast` reads 1000 `Spend` and 200 `ForumRunDone` entries on every call, with no rate limit** (`hub.ts:850-852`; `POST …/forecast` is exempt from storage admission, `index.ts:197`). The `Spend` read has no `day` field, so it takes the 1000 oldest, not "the last day" as the comment says.
- **`check` asks spaces-files `listGrants` for up to 50 workspaces in sequence** (`source-host.ts:235`) on every link check.
- **A FILES failure result is built the same way four times, and the `refusal`-and-throw pattern appears about ten times** (`source-host.ts:388`, `:407`, `:422`, `:435`; `:231`, `:241`, `:259`, `:288`, `:308`, `:325`, `:333`, `:338`, `:340`, `:367`). See Duplicate code.

### Duplicate code

- **`forecast` re-implements `startRun`'s parameter rules, and they have drifted.**
  - `positive` (`hub.ts:723`) and `num` (`:860`) are the same helper.
  - The budget caps are computed twice (`:727-735` vs `:861-863`), and so are rounds (`:744` default 0 without a way, vs `:847` default 2).
  - `forecast` does not merge the room's defaults for way, rounds and models (compare `:713-714`), so the forecast shown can describe a different run from the one the start makes.
  - VERIFIED by reading.
- **[FIXED 2026-12-01: `newestOf`]** **Newest `ForumRunDone`, three copies:** `hub.ts:316`, `:378`, `server/export.ts:165`.
- **`repos()` and `gitHosts()`** make the same `SourceInfo` read (`hub.ts:398-405`).
- **[FIXED 2026-11-30: `authorOf`; the version parse stays twice]** **Author name normalization, five copies:** `hub.ts:512`, `:526`, `:571`, `:616`, `:1139`. The optional version parse appears twice (`:524`, `:545`).
- **Splitting text into 12 000-character `SourceFile` parts, three copies:** `hub.ts:451`, `:462`, `source-host.ts:268`. Joining parts back by path, two copies: `source-host.ts:134-137`, `:142-145`.
- **[FIXED 2026-12-01: `coded`, `refused` and `failedWith` in `source-host.ts`]** **`refusal` → `throw Object.assign(new Error(r.error), { code: r.code })`, about ten copies** in `source-host.ts` (lines above). The FilesResult failure object appears four times (`:388`, `:407`, `:422`, `:435`).
- **Server types copied by hand into the client:** `Block`, `Snapshot` and `PlanView` (`hub.ts:57-89`) against `client/lib/forum-types.ts:10-22`; `ModelCheck` (`hub.ts:96`) against `client/forum/RunForm.tsx:20`. They already differ (`standings` is optional in the client).

### Dead code

- `hub.ts` exports the types `Line`, `Block` and `ModelCheck`. No other module imports them. rg over the repository found only a comment in `RunForm.tsx:20`.
- `source-host.ts:82` exports `startSourceHost`, but only its own main block (`:483`) uses it. Docker, `package.json` and `tests/stack.ts` start the file as a script.
- `ForumHub.push` and `ForumHub.session` are public but used only inside `hub.ts` (rg: no `hub.push`/`hub.session`).
- Used only by tests:
  - `hub.ts` `Snapshot` and `PlanView` types (`tests/*.test.ts`; the client has its own copies).
  - The test pause hooks in `source-host.ts` (`holdBeforeAnswer`, `:63-68`, called at `:176`, `:270`, `:304`, `:321`, `:329`), active only with `FORUM_TEST=1`.
  - `checkReason`, already reported.

### Not read

- How `spaces-files` decides which agents an agent host may act for. So I did not check whether a room named so that `room-<name>` equals an agent made elsewhere, or a FORUM instance sharing the tenant with the same room names, inherits that agent's grants (`files.ts:128`, `source-host.ts:215-217`). SUSPECTED risk, deployment-dependent.
- Not read: `walkFolders` (`files.ts:168-200`), `askPdf` timeouts, `takeOpen` (`sealed-space.ts`), `writeVersion`/`headOf` (`plandoc.ts`), `exportPlan`/`chosenOf`, `checkDocs`/`planTask`, `index.ts` beyond the lines named, `search.ts`, `remote.ts`, `sources.ts` `answer`.
- No typecheck, no test and no script was run.

## 3.6 Fourth pass: Leftovers: FORUM functions, spaces-mmo styles and static files

Read-only. Paths under `codemode-forum/server/` unless named. Regex timings and one `writeVersion` walk ran as node scripts in the scratchpad (`audit3/pd/`, a scratch SQLite file there); nothing in the repository was changed, no process started, no model called. Findings of 3.4, 3.5 and 4.7 are not repeated.

### Security

- **[FIXED 2026-11-30]** **Load-back: cubic heading regex in `parseSaved` blocks the web process. VERIFIED (timed).**
  - `export.ts:190` `/^##\s+(.+?)\s*#*\s*$/` runs on every line of a loaded-back file (`hub.ts:990`, web process), after the 192 kB size check (`hub.ts:989`) and before `cleanText`. A line `## a` + N blanks + `b`: N = 2000 → 2.1 s, N = 4000 → 15.4 s (cubic: `.+?` against two adjacent `\s*`). One 190 kB line would not finish.
  - `export.ts:181` `/\n*-{3,}\s*$/` (only when the file holds `APPENDIX_MARK`) is quadratic: 32 kB of `-` 2.3 s, so about 80 s at 192 kB. A run of newlines: 32 kB 1.0 s.
  - Precondition: someone who can write the file in the linked project folder in spaces-files (after one save), and a member who clicks load (20 loads/min, `hub.ts:986`). Gain: the web process, which serves every room, stops. Worse than the `cleanText` stall of 3.4 (seconds there, minutes here).
  - Fix: `^##\s+(.*\S)\s*$` then strip trailing `#` in code; `/\n*-{3,}[ \t\n]*$/` replaced by a manual trim.
- **[FIXED 2026-11-30]** **A removed section's id is given again, and that section can then never be written. VERIFIED (ran `writeVersion` on a scratch store).**
  - `plandoc.ts:51` `newId` starts at `taken.size + 1` over the head's current ids. After a removal (load-back, `hub.ts:1007-1012`) the removed id returns: sections s1,s2, remove s2, add "New" → s2 again.
  - Its revision 1 has `slot` `<block>:<table>:s2:0` (`plandoc.ts:132`), still held by the old s2 (unique, one-year TTL). `writeVersion` gets `UniqueConflict` (`:105`) and throws `StaleSection` with the empty fallback (`:110`: `rev 0`, `text ""`).
  - Effect: the person's "add section" answers "stale" with an empty text every time (`hub.ts:599`); a load-back that adds a section fails "was revised meanwhile; load again" every time (`hub.ts:1018`). Until the old entries expire (a year). Any member reaches it by loading back a file without the last section, then adding one.
  - Run: `audit3/pd/reuse.ts` → `ERR StaleSection: section s2 was revised meanwhile (now revision 0) {..."text":""}`.
- **[FIXED 2026-11-30 and 2026-12-01: one `PlanResult` per block and one `PlanAccept` per table are kept; the stat is read by the result's run (`strategyOf`), the roll calls by run]** **Exports and saves keep an old run's result after 20 finished runs on a block. VERIFIED (code).**
  - `export.ts:73` `chosenOf` reads `PlanResult {session, blockId}` with limit 20 (oldest first, `spaces/src/client.ts:324-330`) and takes the newest of those. `run.ts:318` writes one per finished both-table run (one-year TTL); nothing takes them (rg: no take of `PlanResult`). From the 21st result on, `chosenOf` (page, export, every save, `adopt`) names the 20th run's version; `compare.ts:78` `resultOf` likewise. Only a later person accept overrides it, and `acceptOf` has its own 5-entry limit (3.4).
  - Same in the export's appendix: `export.ts:109` `PlanStrategyStat` limit 50 (3.5 named only `hub.ts:637`), and `export.ts:114` `RollCall {session}` limit 400 (3.5 named `hub.ts:338`, limit 200): past it the appendix shows raw model ids instead of aliases. `ForumRunDone` (`export.ts:165`, limit 5) is fine: `run.ts:321` keeps one.
  - Precondition: members who run the same task 21 times (budget allowing). Medium: the saved file silently stops following the runs.
- **[FIXED 2026-12-01: `takeOpen` and `onlyLocked` page through up to 2000 entries, each room asked once per look]** **Head-of-line block: 100 queued requests of locked rooms stop that queue for every room. VERIFIED (code), reachability SUSPECTED.**
  - `sealed-space.ts:183-202`: `onlyLocked` and `takeOpen` look only at the oldest 100 entries (`readAll` oldest first, limit 100; `OwnCall` 1000). `space.ts:94` `awaitWork` loops while `onlyLocked` is true. When the oldest 100 `SourceRequest`/`FilesRequest`/`CheckRequest`/`PdfRequest`/`ScriptRequest`/`PythonRequest`/`LlmCall` all belong to rooms this process has no key for, newer requests of readable rooms are never seen until those expire.
  - Precondition: a member of an encrypted room queues many requests (previews, uploads, checks), then the room locks (all members leave, grant lapses after `GRANT_LEASE_MS` 120 s). Each caller withdraws its request when its wait ends (`askSources` `source-host.ts:474`, `askPdf`, `askScript`, `run.ts:458`), so one batch blocks for about the callers' wait (30 s-180 s); a member repeating it keeps the queue blocked. Gain: that role stops working for all rooms.
  - Also per entry `readable` → `keyOf` → `grantSource` (two `peek`s on a cache miss, `room-grants.ts:31-35`): up to 200 space reads per poll every 300 ms-1 s while locked rooms wait.
- **A snapshot walk has no overall time bound and no bound on directories; PDFs are read one by one. VERIFIED (code).**
  - Resolves 3.4's SUSPECTED: `walkFolders` (`files.ts:166-200`) limits depth, files, fetched bytes and text bytes, but not directories or `listPage` calls (`:171`, one round trip per page per directory). Cost not timed.
  - `files.ts:191` `await pdf(...)` per PDF inside the walk; each waits up to `pdfWaitMs` 60 s (`sandbox-ask.ts:21`) and the sandbox allows `FORUM_PDF_TIMEOUT_S` 30 s each (`sandbox-host.ts:71`). 400 small PDFs (`lim.files`, within 64 MB) that each use the full 30 s would hold the sandbox and one FILES worker about 3.3 h (SUSPECTED: no PDF was crafted to hit the timeout). The sandbox has two PDF loops for all rooms (`sandbox-host.ts:238`), so other rooms' PDFs wait too. Extends 3.5 "walk keeps going".
  - After `askPdf` gives up (60 s) the sandbox may already hold the request: it then writes a `PdfResult` nobody takes (10 min lease, `sandbox-host.ts:50`), and `askPdf`'s `finally` removes the parts the sandbox may still be reading ("arrived incomplete").
  - A 16 MiB PDF is written into the Space as 22 MB of base64 `PdfPart`s (`sandbox-ask.ts:30`), 1/3 of the 64 MiB space, outside storage admission; two FILES workers at once ~45 MB. SUSPECTED: with other load this fills the Space for everyone for a moment.
- **[FIXED 2026-11-30: an answer over 60,000 bytes is a failed call, booked once]** **An oversized model answer is paid again and not booked. Code path VERIFIED; reachability SUSPECTED.**
  - `llm.ts:296-305` and `model-host.ts:244-251` keep the whole answer text, no character cap. It goes into one `LlmResult` (`model-host.ts:251`); over 64 KiB of JSON (`spaces/src/core.ts:437`) the write throws `LimitError`, not `TransactionError`, so the transaction aborts (`:258-261`): the `LlmCall` goes back to the queue, the `Spend` written in the same transaction is gone, and the next worker pays the call again, until the agent withdraws the call at the end of `modelWaitMs` (`run.ts:458`).
  - Output length: `maxTokens` 16-3000 per kind (`calls.ts:225-422`); a model that must think gets `+ THINKING_ROOM` 4000 (`llm.ts:257`, `:300`), which it may also spend on text. So up to 7000 tokens. A whitespace run is as long as the tokenizer packs blanks per token (not measured). Encrypted rooms deflate the text (`sealed-space.ts:121`), plain rooms do not.
  - Answer to "how long a whitespace run": in plain rooms the 64 KiB `LlmResult` cap bounds what reaches the agents process at about 65,000 blanks, so `parseSection` → `cleanText` (`calls.ts:453`) costs at most about 3.4 s per answer (3.4's timing). That cap does not help `talk.ts:44` `parseMessages` (6000 blanks already 126 s). In encrypted rooms the text is deflated before the size check, so only the token budget bounds the run (7000 tokens × blanks per token). Not tried with a real model.
- **git grep caps hits before filtering, so a search can say "No line contains" for a line an allowed file has. VERIFIED (code), low.**
  - `sources.ts:219` stops after 2001 git hits; `:120` then drops hits outside `allowed` (files over 200 kB, denied names). If the first 2001 hits are in a large lockfile or a denied `.env`, the answer is "No line contains". This mainly hits a model's search without a glob; the quote check (`check-host.ts:69`) passes the quoted path as the glob, so it is affected only when many files share that name (a false failure, not a bypass). `git grep` also scans the denied files; only the output is filtered.
  - Resolves the SUSPECTED of 3.4: other sources-process errors set `ok: false` (`source-host.ts:192`), `askSources` throws (`:478`), so the check fails rather than passes. Only the answers named in 3.4 pass.
- **[FIXED 2026-12-01: blanks collapsed on input, both sides through `cleanTitle` in the check]** **Outline headings are not normalized like section titles. VERIFIED (code), low.** `plantask.ts:46` keeps inner blanks and TABs; section titles go through `cleanTitle` (`plandoc.ts:54`, collapses whitespace). An outline heading `Goal  scope` never equals the title `Goal scope`, so `checks.ts:101` reports it missing on every check and the run cannot pass the section check.
- **[FIXED 2026-11-30 and 2026-12-01: a save looks up each cited script by id; a room keeps its newest 500 runs (`pruneScriptRuns`)]** **Scripts: the newest runs vanish after 500 in a room. VERIFIED.** `scripts.ts:176` `scriptRunsOf` reads the oldest 500 `ScriptRun`s (one-year TTL, `hub.ts:1142`, `run.ts:620`). The page lists the newest 100 of those (`hub.ts:1125`), and a save looks up cited scripts there (`hub.ts:1080-1081`): a newer cited script is dropped silently (no "Not saved" line, `:1081` filters it out). Same oldest-first class as 3.4.
- **Remote repositories: the cache never shrinks. VERIFIED (code), low (admin only, `hub.ts:418`).** `remote.ts:128` keeps `refs/forum/<commit>` for every fetched commit; `gc.auto=0`; nothing removes a repository except a failed fresh fetch. The size check (`:114`, `:125`) counts the whole bare repo, so once earlier commits of a URL add up to `FORUM_GIT_MAX_MB` every later fetch of that URL fails. Two concurrent fetches of a new URL both `init` the same dir; a failing one `rm -rf`s it under the other (`:100`). SUSPECTED.
- **[PARTLY FIXED 2026-12-01: an entity outside Unicode stays as written; the idle timeout open]** **Web search: `timeout` is an idle timeout. VERIFIED, low.** `search.ts:66`: a response that drips a byte every 9 s runs up to 1 MB without a total limit (fixed host DuckDuckGo). `search.ts:30` `String.fromCodePoint` throws on `&#99999999;`, which turns the whole search into "did not answer" (SUSPECTED that DuckDuckGo passes such an entity).
- **Found sound:** `remote.ts` guards (https only, no redirects, no credentials, hooks off, fsck, no checkout, ref regex, path regex); `sources.ts` `answer`/`checkDocs` (names through `safePath`, extension list, `denied`, total size); `scripts.ts` comment escaping of result text (`:188-189`), `PYTHON_FIRST`, per-person Python places with leases; `walkFolders` checks depth, file count, fetched bytes and text bytes before copying (not directories, above); restricted folders skipped only on `notFound`.

### Optimization

- **[NO CHANGE 2026-12-01: `cleanText` is linear since 2026-11-30, so a retry costs little; cleaning once would rely on `cleanText` being idempotent]** **`writeVersion` reruns `build` (and so `cleanText`) on every retry.** `plandoc.ts:86-103`: each `UniqueConflict` re-reads the head (up to 2000 `PlanDoc`s) and rebuilds every 150 ms for up to 20 s. With the quadratic `cleanText` (3.4) one busy document multiplies the stall. Clean the texts once before the loop. VERIFIED.
- **`walkFolders` reads every file whole to learn its kind** (`files.ts:182`), images and archives included, and counts them toward the 64 MB. A range read of the first bytes would do for the non-text kinds. VERIFIED.
- **`search` on a files/docs pack scans the whole copy per question** (`sources.ts:124-136`: every file split into lines and lower-cased each time). With the per-quote loop of 3.4 (about 1500 quotes) that is 1500 × up to 4 MB in the sources process. Cache the lower-cased lines per pack. VERIFIED (code), cost not timed.
- **`fetchRemote` starts a full directory walk every 250 ms without waiting for the last** (`remote.ts:114`); on a large repository the walks overlap. VERIFIED.
- **`scriptRunsOf` loads up to 500 runs (each up to 8000 code chars + 16 kB result) for one save** (`hub.ts:1080`); a `peek` per cited `scriptId` would do. VERIFIED.
- **spaces-mmo static files are served `no-cache` without a validator, so every start of the 3D view fetches up to 5.5 MB of materials again. VERIFIED (code), effect on phones SUSPECTED.**
  - `spaces-mmo/rust/mmo-web/src/lib.rs:220-222` (production) and `spaces-mmo/server/pages.ts:47-48`: anything outside `/_next/static/` gets `cache-control: no-cache`, and neither sends `ETag` or `Last-Modified` (rg: none), so no 304 is possible. `client/ground3d.ts:36` and `client/surfaces3d.ts:66` load JPEGs from `/materials/`: `surfaces3d` its 14 up front (about 1.5 MB), `ground3d` per material as rooms need them (up to 5.5 MB in all). SUSPECTED that nginx on big adds nothing (it adds no ETag to proxied responses).
  - Fix: `max-age` plus a version in the path, or an ETag.
- **`takeOpen` takes by id after a `readAll` of 100** (`sealed-space.ts:194-199`): under contention each worker reads 100 entries per take. Low.

### Duplicate code

- spaces-mmo `client/styles.css`: the "selected" look `background: var(--accent-fill); color: var(--accent-ink); border-color: transparent` is written seven times (`:48`, `:66`, `:77`, `:136`, `:154`, `:163`, `:320`, two without `border-color`); one shared class or a `:is()` group would do. Other repeated selectors are media-query overrides (by design). Low.
- `codemode-forum/server/search.ts:15` `searchesPerDay` (CODEMODE_ variable) and `research.ts:17` `searchesPerDay` (FORUM_ variable): two functions of one name; FORUM uses the second, the first's message is rewritten by regex (`source-host.ts:160`). Known dead part (`search.ts:15-22`); the name clash is new.
- Joining `SourceFile` parts by path: `source-host.ts:134-137`, `:142-145` (named in 3.5) and once more in spirit in `sandbox-host.ts:117-118` (`PdfPart`) and `askPdf` splitting (`sandbox-ask.ts:27-30`): one split/join helper for base64 parts would serve PDF, upload, preview.
- The "write request, poll `take` in 20 s steps, withdraw on timeout" loop: `askSources` (`source-host.ts:468-479`), `askPdf` (`sandbox-ask.ts:33-35`), `askScript` (`scripts.ts:160-169`), and the model call (`run.ts:453-458`). Four copies.

### Dead code

- **[FIXED 2026-12-01: the rules removed, the comment on `.rail-bar` too]** **spaces-mmo `client/styles.css`: nine classes no code uses. VERIFIED** (rg for each of the 252 class names over `client`, `app`, `shared`, `server`, `rust/mmo-web/src`, `worlds/*/*.ts`; dynamic names `sheet-${…}`, `rank-${…}`, `admin-src--${…}` resolved by hand). Script and list: scratchpad `audit3/css-unused.txt`.
  - `.bar-tools` (`:91`), `.help-btn` and `.help-btn[aria-expanded]` (`:153-154`, also in `:272`), `.bar-more` (`:272`), `.side-top` (`:203`), `.log-head` and `.log-head .log-filter` (`:316-317`), `.chat-tabs`, `.chat-tabs button…`, `.chat-tab`, `.chat-tab > button…`, `.chat-tabs .chat-close` (`:318-323`), `.chat-dot` (`:325`).
  - `.rail-bar` appears only in a comment (`:349`); the comment describes a bar that no longer exists.
  - Used, though no literal shows it: `.sheet-half`/`.sheet-full` (`Sheet.tsx:97`), `.rank-0`/`.rank-2` (`App.tsx:1465-1466`, `Todo.rank` 0-2), `.admin-src--space` (`AdminPanel.tsx:173`).
- **[FIXED 2026-12-01]** `codemode-forum/server/export.ts:76` computes `accepts.find(...)` twice in one expression.
- `scripts.ts:121` `LATE_MS.python` 150 s is used only when `askScript` runs Python; fine. Nothing else dead found in `scripts.ts`, `remote.ts`, `plantask.ts`.

### Not read

- FORUM: `walkFolders`, `askPdf`, `takeOpen`/`onlyLocked`, `writeVersion`/`headOf`/`build`, `exportPlan`/`chosenOf`/`parseSaved`, `checkDocs`, `planTask`, `search.ts`, `remote.ts`, `sources.ts` in full, `source-host.ts` `answerOne`/`packOf`/`web`/`askSources`, `check-host.ts:55-80`, `scripts.ts` in full, `llm.ts:255-307`, `model-host.ts:185-294`, `sandbox-host.ts:90-140`, `room-grants.ts:24-43`. Not read: `parseOutline`/`parseSection` beyond `calls.ts:430-460`, `sandbox-host.ts` script/Python paths, `pdf-extract.ts` limits.
- Not measured: how many blanks one token holds for the models in use (decides whether a real answer reaches the 3.4 `cleanText` and `talk.ts` stalls or the 64 KiB `LlmResult` limit). Not run: a real `askPdf` against a sandbox.
- spaces-mmo `client/i18n/en.ts`: placeholder check by script (`audit3/ph.mts`): all 2977 keys have the same `{n}` placeholders, with the same counts, in the German key and the English value. No duplicate literal keys (2976 literal keys, one key written differently). Nothing to report.
- spaces-mmo `public/`: 3 icons (used by `app/manifest.ts:20-22`) and 28 JPEGs in 11 folders under `materials/`, every one loaded (`ground3d.ts`: sand, grass, paving, planks, plaster, rock with color/normal/arm at 1024²; `surfaces3d.ts`: bark, thatch, brick, slate, wood at 512² color/arm, plus rock and plaster color/arm at 1024², drawn down to 512 at runtime). Nothing unreferenced; every folder is in `worlds/leuchtfeuer/assets/CREDITS.md`. Largest: `grass/normal.jpg` 563 kB, `paving/normal.jpg` 530 kB.

---

# 4. spaces-mmo

## 4.1 Rust (production), first pass

`cargo clippy --all-targets --offline --locked` is clean. No `unsafe`. Paths are under `spaces-mmo/rust/`. The proxy
config is not in the repository, so what depends on it is SUSPECTED.

### Security

- **[FIXED 2026-11-30]** **S1. The rate-limit table fills up and locks out every new client. VERIFIED (code), re-read.**
  - `mmo-web/src/lib.rs:56-71`: `Quota::hit` answers `false` for any new key once 4096 keys are tracked and none has
    expired. Used at `:236` (all `/api`), `:287` (guests), `:292` (registrations, 24 h), `:300` (login), `:328`
    (WebSocket upgrade).
  - 4096 requests from 4096 addresses (one IPv6 /64) block registration for new addresses for a day, new guests for an
    hour. Rotating addresses also goes around every per-IP limit, so guest accounts become unlimited.
- **S2. Ping frames are not counted. VERIFIED, re-read; the CPU cost is estimated.**
  `mmo-web/src/ws.rs:163-164` continue before the counter at `:173-176`; `:152` shifts the buffer per frame. One guest
  session sends a stream of empty pings on the single-threaded runtime that serves every player.
- **S3. Prompt injection into model NPCs with an effect beyond text. VERIFIED (path).**
  `mmo-engine/src/npc/scripts.rs:157-158`, `:180`, `:188`; `npc/minds.rs:175`, `:27-30`, `:182-189`, `:113-125`,
  `:161-164`. Output lines that start with an unlocked default or trade command run as the NPC (`give`, `offer`,
  `accept`, `drop`, `go`, …); `NOTE:` lines are kept and fed into later prompts. Loss is bounded by the NPC's pack caps
  (`world_host.rs:194-217`).
- **S4. Chat reports have no cap or dedupe. VERIFIED (code).** `mmo-web/src/chat.rs:322-331`, `:187-191`;
  `lib.rs:251-253`.
- **S5. Closed sockets are not released. VERIFIED (code), SUSPECTED in production.** `mmo-web/src/ws.rs:70-74`,
  `:126-127`, `:108`.
- **S6. A panic or a failure that is no command error can starve the world worker's lanes. SUSPECTED** (the mechanism
  is verified, no reachable panic was located in the first pass). `mmo-engine/src/world_host.rs:367-372`, `:435-444`,
  `:354`; panic sites `settings.rs:67-68`, `fire.rs:168`, `:172`, `:293`, `:427`.
- **S7. Paid model calls from guests; this workspace has only the command buckets. SUSPECTED.**
  `mmo-engine/src/execute.rs:97-99`, `:119`.
- **S8. `/api/system` needs no session; `/api/stats` is open to any guest. VERIFIED, re-read.**
  `mmo-web/src/lib.rs:242`, `:165-188`, `:243-246`; `stats.rs:113-135`.
- **S9. The setup token is a standing admin password. VERIFIED, re-read.** `mmo-web/src/accounts.rs:245-248`: while
  `SPACES_MMO_SETUP_TOKEN` is set, a login with it makes any account whose password the caller knows an admin.
- **S10. Login lockout by name. VERIFIED.** `mmo-web/src/lib.rs:299-300`.
- **S11. Low, only without the proxy.** No connection cap or body timeout (`lib.rs:395-405`, `:263-269`); `head.rs:30`
  rescans the head per read; no security headers (`lib.rs:94-100`); the cookie's `Secure` flag depends on
  `x-forwarded-proto` (`lib.rs:274-277`).
- **Found sound:** the acting character always comes from the session (`gateway.rs:437`); steps validated in gateway
  and engine; `get`, `drop`, `give`, `offer`, `accept` move items by `take` in one transaction; builder and admin
  commands filtered by lock; static files; passwords and sessions; body and message limits.

### Optimization

- **O1. Step path. VERIFIED.** `mmo-engine/src/commands/default.rs:32` builds a set of every blocked cell of the room
  (`occupancy.rs:76-89`) to test one cell; `:28`, `:265`, `:260` clone exits, room and rows per leg.
- **O2. The command table is rebuilt per command. VERIFIED.** `execute.rs:90`, `commands/mod.rs:124-134`, `:85-104`;
  `garden.rs:634` twice more.
- **O3. Gateway fan-out. VERIFIED.** `gateway.rs:654`, `:1030-1035`, `:1003-1019`, `:1228-1236`, `:655`,
  `:1184-1199`, `:494`, `:658-667`.
- **O4. Session resolve costs up to about 11 space calls with four regions. VERIFIED.** `accounts.rs:275-287`,
  `regions.rs:37-44`.
- **O5. Reads before the verb is known. VERIFIED.** `execute.rs:92`, `:42-54`, `:104`; `context.rs:108`.
- **O6. Mirror. VERIFIED.** `mirror.rs:253`, `:51`, `:160`.
- **O7. Chat. VERIFIED.** `chat.rs:352-361`, `:160-184`, `:412-418`.
- **O8. Statistics join is quadratic in characters. VERIFIED.** `stats.rs:158-174`.
- **O9. Smaller.** Blocking filesystem calls on the runtime thread (`lib.rs:148`, `pages.rs:68`); environment reads
  on hot paths (`execute.rs:20`, `context.rs:51`, `settings.rs:41`, `chat.rs:36-37`, `commands/default.rs:154`);
  whole-world clones (`room_growth.rs:208-212`, `commands/default.rs:163`); `views.rs:76-93`.

### Duplicate code

- Cookie parsing (`mmo-web/src/lib.rs:103-109`, `:345-351`); `SPACES_MMO_REGIONS` parsing
  (`mmo-web/src/regions.rs:15-27`, `mmo-engine/src/world_host.rs:271-282`); join-all (`stats.rs:158-174`,
  `space.rs:60-71`); paged read loop (`gateway.rs:560-569`, `stats.rs:19-29`, `mirror.rs:138-151`); change-stream
  follow loop (`gateway.rs:572-602`, `chat.rs:508-559`, `mirror.rs:162-173`, `:199-215`).
- "Entry written anew from a taken one": `fn anew` in `commands/default.rs:286`, `garden.rs:638`, `build.rs:88`,
  `animals.rs:164`, and 27 inline sites.
- Per-module one-liners: `txt` 14 times, `nt` 12 times, `proto_name` 8 times, `xy` 6 times, `room_name` 4 times.
- Transaction begin, body, abort on error: eight times in `accounts.rs`, three in `npc/minds.rs`.
- Process `main` identical in `bin/mmo-world.rs`, `bin/mmo-npc.rs`, `mmo-web/src/bin/mmo-web.rs`.

### Dead code

- **Never referenced:** `mmo-engine/src/rules.rs:66`, `:68`, `:70`, `:72`, `:74`, `:28-29`;
  `commands/growth.rs:75` `free_side`; `js.rs:178` `is_global`; `typeclasses.rs:34` `of_world`;
  `npc/settlers.rs:564` `proto_label`; `mmo-web/src/chat.rs:159` `state_of`; `chat.rs:577` `txt_of`.
- **Used only by tests:** `room_lock.rs:80`, `footprints.rs:96`, `commands/road.rs:172`, `loader.rs:25`.
- Every key in `src/commands.json` has a handler, so the `unported` arms cannot be reached today.
- `SPACES_MMO_FAULT_PAUSE` (`commands/default.rs:153`) is a test hook in the production binary.

## 4.2 TypeScript, first pass

The model process stays Node in production, so `server/model-host.ts`, `model-npc.ts`, `llm.ts` and `npc/durable.ts`
are production code. Paths are under `spaces-mmo/`.

### Security

- **S1. A guest can burn the whole shared model budget. VERIFIED, re-read.**
  - `server/npc/scripts.ts:79-89`: once the NPC is awake, every round with anything said by a person calls `think`,
    paced at about 3 s. `server/model-npc.ts:19`: the only own limit is per NPC and world day, none per speaker.
  - `server/llm.ts:126-128`: shared limits `llm.perMin` 20 and `llm.perDay` 500. At 20 calls a minute the 500 are gone
    in about 25 minutes; translations and all model NPCs are then off until UTC midnight.
  - Same file: the admits run own, day, minute in that order, so a call the minute limit refuses has already consumed
    the own and day counters.
- **S2. Prompt injection, as in 4.1 S3.** `server/npc/minds.ts:139`, `:25-26`, `:147-150`, `:146`. The gateway strips
  control characters only (`server/gateway.ts:347`), so ` | ` forges further "heard" items.
- **[FIXED 2026-11-30]** **S3. The quota table, as in 4.1 S1.** `server/index.ts:47-56`.
- **S4. The translation queue is serial with no pending cap per account. VERIFIED.**
  `server/engine/commands.ts:104-107`, `:128-131`; `server/model-host.ts:70-90`.
- **S5. Targeted login lockout.** `server/index.ts:211-212`.
- **S6, S7.** `/api/system` and `/api/stats`, as in 4.1 S8.
- **S8. WebSocket messages up to 1 MiB are parsed before any size check. VERIFIED, low.** `server/gateway.ts:321`.
- **S9. Chat end-to-end encryption does not hold against the server. VERIFIED, re-read.**
  - `client/useChat.ts:46-57`, `:84`: on a frame `chatreseal {msgId, to, pub}` an unlocked page reseals its own sent
    messages for whatever key the server names.
  - `client/useChat.ts:123-131`: reader keys come from the server unpinned; a key change raises no warning.
  - `client/chatcrypto.ts:76-77`: `openBox` trusts `box.pub`, and the AAD does not bind the sender key.
  - Precondition: the operator or a compromised web process, not a guest.
  - Correction from the second pass (re-read): the page never hands a `chatreseal` frame to this code.
    `client/App.tsx:873-885` forwards only `chatme`, `chatkeys`, `chatlog` and `chat`, so the reseal path cannot be
    reached today, and messages to a reader without a key are never delivered. The weakness becomes reachable the
    moment that forwarding is added. The unpinned reader keys and `openBox` are not affected by this correction.
- **S10. The arena socket has no authentication. VERIFIED (code), low.** `server/arena.ts:69`, `:470-496`.
- **S11. English mode rewrites other players' words. VERIFIED, low.** `client/i18n/index.ts:131-158`.

### Optimization

- **O1.** The 2D map rebuilds every object on any figure's step: `client/MapView.tsx:243`, `:560`.
- **O2.** No memo boundary in the page: `client/App.tsx:838-856`, `:453`, `:780`.
- **O3.** 3D `sync` redoes the area work on every `obj` frame: `client/MapView3D.tsx:719-778`.
- **O4.** Full hello with the whole world definition on every room change: `server/gateway.ts:405`.
- **O5.** Every step reads all Sessions of the region: `server/engine/occupancy.ts:17-23`.
- **O6.** Translation view built before the verb check: `server/engine/commands.ts:96`.
- **O7, O8.** TypeScript only: `server/gateway.ts:747-774`, `:398`.
- **O9.** WebGL context not released on 3D unmount: `client/MapView3D.tsx:281`.
- **O10, O11.** `client/MapView3D.tsx:1041-1057`; `client/i18n/index.ts:95`, `:146-159`.

### Dead code

- **Unused anywhere:** nine documented variables no source reads (`.env.example:87-95`:
  `SPACES_MMO_ASSISTANT_PER_DAY`, `_AUTOMATA_MAX`, `_NPC_CODE_COOLDOWN_MIN`, `_GODS`, `_ISLANDS_PER_DAY`,
  `_ISLANDS_MAX`, `_ISLAND_ROOMS_MAX`, `_GOD_QUESTS_MAX`, `_GOD_DRAFTS_PER_DAY`); `SPACES_MMO_WORLD_PORT`
  (`.env.example:75`); the scripts `docker:prod:up|down|logs`; `server/engine/clockcache.ts:54` `worldNowMs`;
  `shared/model.ts:226`, `:309`; the stale comment at `server/engine/world.ts:30-36`.
- **SUSPECTED bug:** the cart icon is sent without the `/assets/<world>/` prefix (`server/gateway.ts:577`,
  `rust/mmo-web/src/gateway.rs:781`).
- **Used only by tests:** `server/migrate-regions.ts`, `scripts/migrate-footprints.ts`, `scripts/migrate-grid.ts` and
  what they keep alive; `checkRegions` (no process validates regions at start); client `nextStep`, `detailCells`,
  `levelAt`, `terrainHeight`, `edgeSides`, `borderWorld`, `FISH_KINDS`, `toEnglish`.
- **Worth knowing:** grid scale 1 is still the default and what most of the suite runs; production runs scale 2, which
  only `tests/double-step.test.ts` and `tests/garden-scale2.test.ts` use.

### Duplicate code

- **[PARTLY FIXED 2026-12-01: `AREA_KINDS` and `blocksSteps` in `shared/footprints.ts` for App.tsx and MapView3D's `AREA`; `covered` (no trees) stays its own rule]** **D1.** The list of blocking object kinds in four client places plus the server rule: `client/App.tsx:938`, `:1119`;
  `client/MapView3D.tsx:766`, `:1091`; `server/engine/occupancy.ts:78`.
- **D2.** The client hardcodes seven commands' verbs and aliases: `client/travel.ts:11-22`.
- **D3.** Two number-word tables that behave differently: `commands/trade.ts:364-369`, `commands/default.ts:448-458`
  ("three rope" works in `get` and `drop`, not in `make`).
- **D4.** Room and island lookups disagree between copies: `trade.ts:174`, `road.ts:32`, `cart.ts:42` against
  `npc/economy.ts:94`, `engine/facts.ts:23`.
- **D5, D6.** `hours(ms)` five times, prototype-name lookup six times, the "x y" cell pattern seven times, the amount
  prefix four times with differing clamps.
- **D7.** localStorage helpers three times in the client.


## 4.3 Second pass: spaces-mmo Rust: game commands

Re-read by a second reader: `siedlung aufnehmen` (`spaces-mmo/rust/mmo-engine/src/commands/settlement.rs:158-166`) with the quorum (`townhall.rs:197`), feeding (`animals.rs:269`) and the internal error in `markt biete` (`trade.rs:396`).

Second pass over `spaces-mmo/rust/mmo-engine/src/commands` (the modules pass 1 did not read). All paths below are relative to the repository root; `C/` stands for `spaces-mmo/rust/mmo-engine/src/commands/`. No item duplication and no take outside the transaction was found in these modules: every item, coin and building move goes through a take in the command's transaction. The builder and admin commands are all locked in `spaces-mmo/rust/mmo-engine/src/commands.json` (`dig`, `open`, `create`, `spawn`, `set`, `lock`, `tag`, `examine`, `destroy`: `cmd:perm(Builder)`; `perm`, `versetze`, `clock`: `cmd:perm(Admin)`), checked entry by entry. What follows are rule flaws, floods and cost; most exist in the TypeScript engine too (file named).

### Security and game integrity

Ranked, most severe first.

- **One person holds two votes in a settlement (VERIFIED for the vote, SUSPECTED for the target rules).** `C/settlement.rs:162-166`: `siedlung aufnehmen <name>` lets any single settler add any character of the region as `siedler`, without the consent of that character or of the other settlers; only a guest becomes `helfer`. `C/road.rs:105` counts such members as voters (registered accounts only, `road.rs:110`), `C/townhall.rs:197` needs `min(2, voters)` yes votes for `abriss` and `steuer`, and `stimme` (`townhall.rs:145-160`) accepts every account with rank `siedler`. Lines: account A (settler) `siedlung aufnehmen <B>`, A `antrag abriss` beside a neighbour's building, B (A's second registered account) `stimme ja`. Precondition: two registered accounts, a town hall in the room, nobody else voting no within the vote time. Gain: a neighbour's building torn down, or a tax set, by one person; the same stuffing decides road votes (`road.rs:260`). Not checked: which buildings `condemned` (townhall.rs) accepts as a target. TS: `settlement.ts`, `townhall.ts`, `road.ts`.
- **Notice flood to any character (VERIFIED).** `C/interior.rs:307-334` (`einladen <name>`) and `:336-372` (`ausladen <name>`) each write a Notice to the named character; a Notice is kept 14 days (`NOTICE_MS`, `spaces-mmo/rust/mmo-engine/src/context.rs`). Lines: `einladen Opfer`, `ausladen Opfer` alternating at the command rate. Precondition: a registered character with a hut. Gain: the victim's notice list and the space fill with thousands of 14-day entries per hour; `interior.rs:319` also reads every Character of the region each time. Same pattern, registered only: `C/trade.rs:354-385` `markt antworte <nr> keins` can be repeated and notifies the buyer each time. TS: `interior.ts`, `trade.ts`.
- **No limit on market listings (VERIFIED).** `C/trade.rs:386-415`: `markt biete <ding> für <n>` has no cap per seller (the wanted list has `WANTED_MAX` 5 at `trade.rs:300`). Each listing needs one item, so a character with a pack of cheap items posts dozens. The board text (`trade.rs:266-279`) and the view built for every non-walking command of everyone in that room read and sort all listings. Gain: slower commands and an oversized board for everybody at the market. TS: `trade.ts`.
- **Three command lines end in "failed" instead of a refusal (VERIFIED).** `C/trade.rs:296` (`markt suche , für 5`), `C/trade.rs:396` (`markt biete , für 5`) and `C/cart.rs:189` (`karren pendel` beside one's own cart, no place named) return `Error::Other`. The worker treats that as a failure: the transaction is aborted, the intent is not consumed and is retried about twice a second until its 30 s lease ends, with a `[world] command failed` log line each time. Gain: one typed line costs about 60 executions and log lines, and the character's later commands wait. Not checked: whether the retries delay other characters served by the same worker. TS throws the same way (`trade.ts`, `cart.ts`).
- **Feeding a herd at the price of one animal (VERIFIED).** `C/animals.rs:269` prices a food as `feedWorldMs / n` with `n` the animals in the house now, and `:192` keeps `fedUntilWorldMs` when more animals are put in. Lines at one's own coop with 6 hens: `einsammeln`, `ausstallen` five times, `füttere alle`, `einstallen` five times. Gain: 3 foods instead of 18 for the full three days (`fedMaxWorldMs`), every time; the cost is the breeding progress (`animals.rs:52` resets `bred` below two animals). TS: `animals.ts:191`.
- **The share at a community bed is no limit (VERIFIED).** `C/garden.rs:473` gives one who did not dig the bed at most `COMMONS_TAKE` (2) ripe plants per `ernte`, but nothing remembers who took. Line: `ernte` repeated at a `gemein` bed, by a guest too (`may_tend`, `garden.rs:39`). Gain: the whole bed (6 ripe: 2, 2, 1, 1) and a `beet` deed for each command (`garden.rs:503`). TS: `garden.ts:372`.
- **Room and island locks taken before the command is validated (VERIFIED, low).** `C/garden.rs:227` (`beet aufgeben`), `C/field.rs:193` (`flur aufgeben`), `C/build.rs:1095` (`abriss`), `C/trees.rs:171` (`fälle`, after the axe and rest checks) take the room's lock first; `C/road.rs:474` (`straße ja` in a room with a vote) takes the island's lock and both rooms' before it checks that the actor is a voter. Any guest can send them; each holds the lock until its refusal aborts. Other commands wait only 100 ms for a room lock (`COMMAND_LOCK_WAIT_MS`), so many guest characters sending these lines make builders in that room see "lock held" refusals. `C/settlement.rs:100` likewise takes the Settlement (5 s wait) before the rank check. TS: same order in `garden.ts`, `field.ts`, `build.ts`, `road.ts`, `settlement.ts`.
- **Placement far from the figure (VERIFIED in code, intent not checked).** With a cell named, `pflanze <samen> <x> <y>` (`C/trees.rs:89-91`), `bau <plan> <x> <y>` (`C/build.rs:567-569`), `umgraben <x> <y>` (`C/garden.rs:165-168`) and `flur <x> <y>` (`C/field.rs:144`) place at any free cell of the room in a fire's light; `refusal_locked` (`build.rs:109-156`) has no distance rule. Registered players only. Gain: plots claimed around another player's house without walking there. TS does the same (`trees.ts:89`, `build.ts:382`, `field.ts:133`), probably for the map menu; a reach limit would have to come from the rules.
- **Two loans for one account (VERIFIED, low).** `C/shop.rs:192,201`: `laden kredit` only peeks the account's Loan and writes the new one non-unique; two characters of one account (or two Kontor buildings) sending it at the same moment both pass. `kredit` (`shop.rs:217`) and `laden liefere` lack the `refuse_loaded` check the other pack commands have.
- **Zero counts accepted (VERIFIED, low).** `C/shop.rs:150-170`: `laden liefere 0 fisch` takes and rewrites the order and tells the room "liefert 0×" (room spam, no cost). `C/cart.rs:364-389`: `zug sende 0 holz nach <ort>` pays the fare and writes an empty Freight entry.
- **Store log entries per deposit (VERIFIED, low).** `C/build.rs:940-977,800-806`: every `verstaue` into a warehouse writes a StoreLog entry kept `logKeepMs` (3 days in `worlds/leuchtfeuer/world.json`); the quota (`build.rs:784-799`, `fremder` 2) is per account, so each further guest character adds its own. `lager log` (`build.rs:822-823`) reads and sorts all of them. `build.rs:805`: the lease is in real ms while the quota window is in world ms.
- **Results of takes ignored (VERIFIED, low).** `C/build.rs:1061` (`repariere`) and `C/road.rs:514` (`straße repariere`) do not look at what `take_if_exists` returned for the repair materials: when an item counted in the snapshot is gone at the take (a second character of the same account handing it on at that moment), the repair is done with less. All plans in `worlds/leuchtfeuer/world.json` have a non-empty `repair` list, so there is no free repair otherwise.
- **Festival prize between own accounts (SUSPECTED, low).** `C/festival.rs:186-193` spawns `prize` (10) coins for the winner as soon as two entries exist; one person with two registered accounts can enter both every `restWorldMs`. Not checked: what an entry costs in play time against 10 coins. TS: `festival.ts`.
- **Minor, no gain for the sender.** `C/sleep.rs:94-97`: a bed is only peeked, two characters can lie in one. `C/scenery.rs:34-42` (`räume`) and `C/build.rs:1099-1103` (`abriss`) write or refund from the snapshot, not from the taken entry (a lost update that only costs players). `C/trade.rs:398` compares with the literal `"muenze"` where `:299` uses the world's `currency`. `C/garden.rs:624` (`benenne`): a variety name is checked against prototypes and commands, not against character or NPC names, so an item can carry a person's name. `C/field.rs:87-89`: on an open field the `by` map gains a key per helper name without a bound.

### Optimization

- `C/epoch.rs:58-83,141`: `epoche` (any guest, also aboard) runs `island_points`, which reads every Building, Bed, Field, Tree and Route of the region for one line of text. A cached value per island, refreshed by the tick, would do.
- `C/trade.rs:266-279`: the market board reads and sorts every listing of the room for each view; with the missing cap above this is the costliest read in these modules.
- `C/settlement.rs:117-131,144` (`siedlung rang`, any guest) reads all Buildings of the region; `C/settlement.rs:162`, `C/interior.rs:319`, `C/garden.rs:532` find a character by name by reading every Character entry and lower-casing each name. A template on the name (or a lower-cased name field) would make these one lookup.
- `C/road.rs:72-77`: `trace` sorts the whole open list and removes its head on every step (quadratic in the cells of a room, twice per `straße plane`). A binary heap keyed by (distance, push order) keeps the same order.
- `C/trade.rs:621-630`: plain `order` reads all Orders, ShopOrders and SiteOrders of the region; `C/cart.rs:108` lists carts by reading every Cart; `C/fishing.rs:76` reads every jetty of the region for `rudere`.
- `C/garden.rs:634`: `name_refused` builds the merged command table twice (`commands_of` called two times in one condition), on top of the per-command rebuild pass 1 reported.
- `C/animals.rs:92-94`, `:402-405`, `:463-473`: `house_here` reads the room's Buildings and `take_near` reads them again; `collect` and `schlachte` add a third read before it.
- `C/build.rs:837-839` (`truhe`) and `C/animals.rs:131-132` (`stall`) are read-only but take the Building and write it back: a write, a new entry id and a mirror update for a look.
- `C/townhall.rs:227-230` and `C/road.rs:563`, `C/garden.rs:699,727`, `C/field.rs:392`: the ticks read every Motion/Vote, Route, Bed, SeedRest and Field each round and filter in memory; a range template on the due date would read only what is due.

### Duplicate code

Beyond the copies pass 1 listed (`txt`, `nt`, `proto_name`, `xy`, `anew`, coin wording, number words):

- The time wording `hours` exists four times with the same body (`C/field.rs:34`, `C/garden.rs:53`, `C/animals.rs:24` with a days branch, and the `hours`/`days`/`mins` helpers in `C/mill.rs`, `C/trees.rs`, `C/build.rs`, `C/passage.rs`, `C/fishing.rs`).
- A room message written by a tick (`Msg` with `msg_transient`) is spelled out in `C/field.rs:377-381`, `C/road.rs:245-248` and `C/growth.rs:297-298`.
- The tick frame "create a transaction, run, commit on true, abort on false, abort and return on error" is repeated in `C/field.rs:395-434`, `C/garden.rs:702-725` and `:743-756`, `C/road.rs:566-583`, `C/townhall.rs:191ff`, although `build::in_txn` exists.
- "The field goes fallow again" (ten fields reset) is written twice: `C/field.rs:319` and `:422`.
- The feed-line parsing and the choice of what to offer are written twice in `C/animals.rs`: `fuettere` (`:247-268`) and `feed_keeper` (`:332-342`).
- "One item of this proto in the house, taken by id" is three times in `C/animals.rs` (`:217-219`, `:314-316`, `:480-482`).
- The work rest: `C/field.rs:67-77` has a `tire` of its own beside `build::rested`/`build::tire`, which `C/road.rs:354-359` and `C/quarry.rs` use.
- Tool wear ("wear minus one, consume at zero, else rewrite") is inlined in `C/animals.rs:492-493`, `C/quarry.rs:27-33` and `C/trees.rs:175-179`.
- `credit` (NPCs give at most half) exists in `C/field.rs:79-91`, `C/road.rs:283-294` and `C/build.rs`.
- The entry rewritten with `types.skip(1)` is inlined in `C/animals.rs:164-171`, `C/garden.rs:638-641`, `C/growth.rs:284-285,294-295`, `C/siteorder.rs:32-33`, `C/shop.rs:267-268` and several places of `C/builder.rs` and `C/trade.rs`.
- Two `move_item` (`C/build.rs:738`, `C/trade.rs:74`) plus `move_coin` in `C/siteorder.rs`; `cap` (first letter upper case) in `C/animals.rs:150`, `C/epoch.rs:133`, `C/wild.rs:41`, `C/trade.rs:111`.
- "A building of plan X beside the actor" is checked by hand in `C/chapel.rs:27`, `C/quarry.rs:18`, `C/fishing.rs:36-39`, `C/festival.rs:36-39`; the unloading loop "as much as the pack holds" is in `C/build.rs` (`nachlass`) and twice in `C/cart.rs` (`entlade`, `zug abholen`).
- `all_rooms`/`name_of`/`island_of_room` in `C/road.rs:34-36` repeat helpers of `C/epoch.rs` (`island_of`) and `C/cart.rs`.

### Dead code

- `C/growth.rs:75` `free_side`: defined, referenced nowhere in `spaces-mmo/rust` (sources and tests).
- `C/garden.rs:371` and `:476`: `let _now = world_now_of(...)` reads the clock and never uses it.
- Used only by tests: `C/road.rs:172` `road_report` (only `spaces-mmo/rust/mmo-engine/tests/common/walk.rs`); `C/growth.rs:28` `key_of` is already `#[cfg(test)]`.
- No other function of the command modules is without a caller (every `fn` name of `commands/*.rs` counted across `spaces-mmo/rust`, target excluded).

### Not read

- All files of the brief were read in full. `C/growth.rs` holds no command (the growth tick only); nothing to report there but the dead function.
- Not followed outside the brief: `condemned` and `of_settler` in `C/townhall.rs` beyond their call sites, `room_lock.rs` beyond the wait constants, and the worker's handling of a failed intent for other characters. The TypeScript counterparts were opened only at the lines named.

## 4.4 Second pass: spaces-mmo: model process (Node), browser client, chat

Re-read by a second reader: `chatreseal` is not forwarded (`spaces-mmo/client/App.tsx:873-885`; see the correction in 4.2 S9) and the counter write in `admit` (`spaces-mmo/server/llm.ts:81-92`).

Second pass. Labels: VERIFIED = the code path was read end to end; SUSPECTED = what was not checked is named.
Chat findings give the TypeScript line and the Rust line (the Rust `mmo-web` is what runs on big and nano).
Nothing was run (no typecheck, no tests); all numbers are computed from the code, none measured.

### Security

Ranked by severity.

- **Chat messages to a reader without a key are never delivered (page drops the `chatreseal` frame).** VERIFIED.
  `spaces-mmo/client/App.tsx:873-885` forwards `chatme`, `chatkeys`, `chatlog`, `chat`, `chats`, `chatopen` to the chat hook, but not `chatreseal`. The handler exists (`spaces-mmo/client/useChat.ts:46`, `:84`) and the server sends the frame (`spaces-mmo/server/chat.ts:120`, `:338` / `spaces-mmo/rust/mmo-web/src/chat.rs:150`, `:392`). `rg chatreseal client` finds only the two lines in `useChat.ts`. The page still tells the sender "Die Nachricht kommt an, sobald das geschehen ist" (`spaces-mmo/client/App.tsx:751`). Result: the ChatWait entries are never resealed and lapse. Side effect: the reseal weakness reported in the first pass cannot be reached through the shipped page today; it becomes reachable the moment this is fixed, so fix both together.

- **LLM limit counters: two admits at once make duplicate counters, and a locked counter counts as "no counter".** VERIFIED for the code path; the store's order among several matching entries was not checked.
  `spaces-mmo/server/llm.ts:81-92`: `takeIfExists({type:"LlmCount", key}, 2_000, {txn})`, then `used = e ? … : 0`, then a plain write of `used + 1` (no `unique`).
  - Input: ordinary play (any account or guest whose line goes to translation, any NPC think). Precondition: none beyond model calls being on.
  - (a) When the key does not exist yet (every new `min:<minute>`, every new `day:<day>`, the first call of an account on a day), concurrent admits all miss and all write `used: 1`. There is real concurrency: up to 8 thinks at once plus the translate loop plus the model processes of the other regions. Afterwards several counters with the same key exist; each later admit takes and raises only one of them, so the limit is multiplied by the number of duplicates.
  - (b) `takeIfExists` also returns null when the counter stayed locked for the 2 s (another process holds it in its transaction, or stalled). That is treated as "used 0": the call is admitted and a second counter is written. The check fails open.
  - Gain: the per-minute and per-day caps (the only cost protection) can be exceeded; `spaces-mmo/server/llm-status.ts:9` reads one of the duplicates, so the admin window shows a number that is too low.
  - Direction: write the counter with `unique: ["key"]` and retry on conflict, and treat "locked" differently from "absent" (refuse).

- **One account can push large read volumes through the accounts space with chat sends.** VERIFIED code path; volumes computed.
  `spaces-mmo/server/chat.ts:308-312` / `spaces-mmo/rust/mmo-web/src/chat.rs:352-362`: storing one copy reads every stored copy of that talk for that reader (`readAll {to, conv}`, up to 50 messages with boxes up to 4000 chars) to trim it. A send to a full group (20 members) is 20 writes and 20 such reads, roughly 4 MB of JSON per send. The only rate limit is the shared command bucket (`spaces-mmo/rust/mmo-web/src/gateway.rs:403-405`, 5 per second per account).
  - Input: `chatsend` frames with maximum-size boxes. Precondition: an account in a full group (about 20 MB/s), or any guest in a direct talk (about 2 MB/s, two copies per send). Gain: load on the accounts-space process, which also serves sign-in.
  - Direction: trim by count or by ids instead of reading the full boxes.

- **Guests can write direct messages to any account, evade `ignore`, and leave entries that never go away.** VERIFIED.
  - Guests may register a key and send direct messages (`spaces-mmo/server/chat.ts:360-382` / `chat.rs:422-446`); only creating a group and inviting refuse guests (`chat.ts:179`, `:192` / `chat.rs:221`, `:237`). The block list is per account id (`chat.ts:350` / `chat.rs:404`); a new guest is a new account id, so a blocked person comes back as a new guest. Every first message also raises the note "möchte dir im Chat schreiben" (`chat.ts:449` / `chat.rs:532`). Input: `chatopen`/`chatsend` with the victim's name. Precondition: guest. Gain: unsolicited contact that the victim cannot stop.
  - `ChatKey` (`chat.ts:332` / `chat.rs:385`), `ChatBlock` (`chat.ts:252` / `chat.rs:308`) and `ChatMember` (`chat.ts:210` / `chat.rs:257`) are written without an end, while a guest's Account lapses by its lease (`spaces-mmo/rust/mmo-web/src/accounts.rs:63`, `:82`). No code outside the chat modules names these types (rg), so nothing removes them. Each throwaway guest can leave a ChatKey of about 2.3 KB for good. A lapsed guest keeps its seat in a group (limit 20) and shows as an empty name.

- **Leaving a group and handing over ownership are not atomic.** VERIFIED for the sequence; the crash case is by reading, not reproduced.
  `spaces-mmo/server/chat.ts:216-230` / `chat.rs:263-279`: take the member, read the members, take and rewrite `ChatGroup`, all without a transaction.
  - An accept that runs while the last member leaves produces a ChatMember of a group that no longer exists (kept forever).
  - A crash between the take and the write of ChatGroup loses the group and frees its name.
  - Ownership goes to the longest member (`chat.ts:227` / `chat.rs:272-273`), who may be a guest (guests can accept invites). Once that guest lapses, nobody can remove members (`chat.ts:239` / `chat.rs:288` allows only the owner).

- **Invites: no limit, any member may invite, and an accept into a full group destroys the invite.** VERIFIED.
  - Any member invites, not only the owner (`chat.ts:195` / `chat.rs:239`). There is no cap on open invites per sender or per target, and after a decline the same member can invite again at once; each invite sends a note (`chat.ts:197-200` / `chat.rs:243-246`). Precondition: account in a group. Gain: note spam until the target blocks the sender.
  - Accept takes the invite before it checks whether the group is full (`chat.ts:206-209` / `chat.rs:252-256`): the invite is gone and the person is not in.

- **A session alone can destroy the key backup.** VERIFIED. `chatkey` with `replace: true` needs only the session (`chat.ts:330` / `chat.rs:383`), and a `chatkey` with the same public key replaces `wrapped` without proof of the old password (`chat.ts:331-332` / `chat.rs:384-385`). Input: one frame. Precondition: a stolen or shared session of that account. Gain: the person's other devices can no longer unlock their history (low; the session holder cannot read old messages by this).

- **A failed commit in the translate step repeats the paid call.** VERIFIED. `spaces-mmo/server/model-host.ts:69-93`: when anything after `complete()` throws (line 91; for example the 60 s transaction ran out behind a slow provider), the abort puts the Translate entry back and the loop takes it again after 500 ms, with another model call and another count against the player, until the entry's 60 s lease ends. Related: Translate entries live 60 s (`spaces-mmo/server/world-host.ts:169`) while one call may block the serial loop for 30 s (`spaces-mmo/server/llm.ts:25-56`), so the third player in the queue gets no answer and no message.

- **The per-NPC "per day" budget is per world day.** VERIFIED from the code. `spaces-mmo/server/model-npc.ts:1-45` counts under `npc:<id>:<world day>`. With the clock set faster by an admin (`clock.life` 24) that is 24 budgets per real day. Only the global `day:` and `min:` caps then hold, and those have the race above.

- **The durable NPC path ignores the token setting and grows a store without end.** VERIFIED for the token part; SUSPECTED for the growth (pi-durable's own clean-up was not read).
  `spaces-mmo/server/npc/durable.ts:1-57`: `maxTokens` is fixed at 200 (the Think's `maxTokens` from the settings is not used); every call sends up to four earlier turns, so input tokens are about five times those of the plain path, and text a player injected in "Heard:" keeps acting for four more turns. Each think writes a new job document (`requestId: randomUUID()`), conversations are replaced after 64 turns, and nothing deletes the old ones.

- **Provider error text is stored in the world space and shown to admins.** VERIFIED path; SUSPECTED whether any provider echoes parts of a key or of a prompt in its error text. `spaces-mmo/server/llm.ts:137` writes the first 200 chars of the error into `LlmStatus`, shown by `spaces-mmo/server/llm-status.ts:41`.

- **A render error blanks the whole page; one bad frame field is enough.** VERIFIED that no boundary exists (rg for `ErrorBoundary`, `componentDidCatch`, `error.tsx` in `spaces-mmo/client` and `spaces-mmo/app`: none). Frame fields that would throw are SUSPECTED (they need a server that sends them; current writers were not all traced):
  - `spaces-mmo/client/App.tsx:823` `useGridScale(f.gridScale ?? 1)` throws for a scale the page does not know; the page stays at "Verbinde …".
  - `spaces-mmo/client/MapView3D.tsx:921`, `:925`, `:1031` call `.slice(1)` on a colour (`p.color`, `obj.glyph?.color`) inside `sync`: one object without a colour breaks the 3D view of everyone in that room.
  - `spaces-mmo/client/ChatPanel.tsx:103` reads `t.conv.title[0]`; the Rust view passes the title through as it is (`chat.rs:491`).
  - `spaces-mmo/client/App.tsx:818` parses a frame without try (loses only that frame).

- **Checked, nothing found.** VERIFIED.
  - Model choice: `spaces-mmo/server/llm.ts:66-77` matches the admin's labels only against the registry's models that have credentials; no URL or base address comes from a setting (`spaces-mmo/server/settings.ts:116-120` stores labels unchecked, but `chosen` filters them). An admin can allow any model for which the operator has credentials, including an expensive one; that is by design but worth a note in the admin window.
  - Credentials: read from the environment or `~/.pi/agent/auth.json` into memory (`spaces/agent/src/live-models.ts`); `ModelInfo` holds labels only; no path writes a credential to an entry, a frame or the page.
  - Translate prompt (`spaces-mmo/server/model-host.ts:30-50`): the only free text is the player's own line (cut to 300 chars); names are limited to 3 to 20 letters, digits, `_`, `-`, so another player cannot inject through a name. The answer becomes either an info line to the same player (cut to 600) or one command of the player's own figure (`commandOf`, `:53-60`, first line, verb must be in the table).
  - Think queue: a Think's lease is the 90 s wait and it is taken back in `finally` (`spaces-mmo/server/npc/minds.ts:142`, `:163`); it does not pile up.
  - HTML sinks in the client: one, `spaces-mmo/client/HelpPanel.tsx:92`, fed by the static help articles. Chat texts, log lines and names are React text nodes. The link filter in `spaces-mmo/client/lib/markdown.ts:55` tests the scheme with a regex that a tab or control character inside the scheme would pass; harmless while the input is static, to fix before any player text goes through it (SUSPECTED, browser behaviour not tried).

### Optimization

- **3D: every change of the object map re-bakes the occlusion and redraws the whole still shadow map.** VERIFIED. `spaces-mmo/client/MapView3D.tsx:749` sets `aoDue` and `shadowAt = -Infinity` whenever `objs` has a new identity. That includes changes that move nothing in the room: carried items (they are in `objs`), and the new Map that `spaces-mmo/client/App.tsx:1126-1130` builds every second while the liner moves (`:1098`). The bake is a full depth draw of the room plus two blur passes (`spaces-mmo/client/ao3d.ts:108-130`, up to 2048 x 2048). This extends the first pass's finding on `sync`: compare what changed (place, size, kind of things in this room) before marking both.

- **3D: a new material and geometry per object, a canvas texture per name.** VERIFIED. `spaces-mmo/client/MapView3D.tsx:790` (plinth), `:906` (zone), `:1006` (beacon cone), `:1031` (rock), `:705` (lantern) make their own material and geometry each time; `label()` `:1072-1082` and `bubble()` `:1135-1149` draw a canvas texture per name and per line, and a figure is made anew (label included) on any change of name or look (`:733`). All of it is disposed correctly (`:1582-1590`); the cost is draw-state changes and uploads, not a leak.

- **3D: the level-of-detail pass walks the whole scene every 150 ms.** VERIFIED. `spaces-mmo/client/modelDetail3d.ts:57-93` (called from `MapView3D.tsx:233`) visits every object, fills and sorts a candidates array, and asks for the "room" and "near" geometry of each near candidate, also when neither the camera nor the scene changed. The geometries are cached (`spaces-mmo/client/props3d.ts:177`), so the cost is the walk and the allocations. Skip it while camera position, zoom and scene revision are unchanged.

- **3D: sailing allocates per frame.** VERIFIED. `spaces-mmo/client/MapView3D.tsx:637-655` (`lookAtIsland`) makes about five vectors a frame for the length of a sail.

- **3D: the sky's environment map and a synchronous pixel read-back run every 0.1 world hours.** VERIFIED. `spaces-mmo/client/atmosphere3d.ts:59-76` (PMREM render plus `readRenderTargetPixels`), and `spaces-mmo/client/MapView3D.tsx:1303-1318` redraws the still shadows on every 0.01 world hour. With the normal clock that is rare; with a fast clock (`clock.life` 24) it is a read-back every 15 s and a full shadow draw every 1.5 s. Tie both steps to real time.

- **Walking: the free-cell grid is built twice per step.** VERIFIED. `spaces-mmo/client/App.tsx:924-944` (`freeCells`) rebuilds the walk grid and scans all figures and objects; `way()` (`:993`) and `step()` (`:952`) each call it in every walk tick, before the path search.

- **The Game component redoes list work on every render, and it renders at least once a second.** VERIFIED. `spaces-mmo/client/App.tsx:780` (`setTick` every second) renders the whole component: exits and atlas scan (`:919-920`), `setNames` (`:1270`, builds a regex with look-behind in `spaces-mmo/client/RichText.tsx:18`), `hereEntries` (`:1360`, and again inside `Things`, `:479`), and the whole log of up to 300 lines through `LogText` with index keys (`:1380`). Together with the first pass's "no `React.memo`": memoize these by their inputs, or move the clock into its own small component.

- **Chat: a pair key is derived for every message.** VERIFIED. `spaces-mmo/client/useChat.ts:62-71` imports the key and runs ECDH and HKDF per message with no cache per public key: 300 derivations for a full `chatlog`, and again after unlock. `fp()` (`:59`) starts a new digest on every render until the first one resolves.

- **Server chat: see "large read volumes" under Security** (`spaces-mmo/server/chat.ts:308-312` / `chat.rs:352-362`): the same lines are the main cost of every normal send.

- **Change stream of the chat replays a whole batch after one error.** VERIFIED for the replay; SUSPECTED for the leak (whether a lapsed entry produces a removal in the stream was not checked). `spaces-mmo/server/chat.ts:440-470` / `chat.rs:521-556`: an error inside a batch leaves the revision where it was, so the batch runs again after 1 s and chat frames and invite notes are sent twice. Entries remembered for ChatInvite and ChatWait may stay in the map when those lapse by lease.

- **Checked, no leak found.** VERIFIED. Unmount frees post, occlusion, shadows, sky, scene and listeners (`MapView3D.tsx:281`, `:1558`, `ao3d.ts:133`, `shadow3d.ts:47`, `post3d.ts:82-85`, `atmosphere3d.ts:78-81`); the tile and plant textures replaced per room are cached per world and marked shared (`spaces-mmo/client/tiles3d.ts:13-81`); all 11 decor kinds of the world have models, so plants are instanced.

### Duplicate code

- `spaces-mmo/client/App.tsx:272-277` and `:507-510`: the "take N from the chest" form twice.
- `spaces-mmo/client/App.tsx` (CellMenu, NameMenu) and `spaces-mmo/client/CommandHelp.tsx`: the same "Escape closes" key effect three times.
- `spaces-mmo/client/App.tsx:343`, `:461`, `:474`: grouping things by kind with a count, three variants.
- Kind lists repeat the pattern the first pass reported for blocking kinds: `AREA` (`spaces-mmo/client/MapView3D.tsx:1091`), `covered` (`:766`), `MOVABLE` (`spaces-mmo/client/App.tsx:89`). They belong in `spaces-mmo/shared/` beside the other kind tables.
- Screen point to ray: the same four lines (bounding rect, mouse vector, `updateMatrixWorld`, `setFromCamera`) in `ground`, `cell` and `bubbleAt` (`spaces-mmo/client/MapView3D.tsx:1413-1414`, `:1420-1421`, `:1455-1456`).
- "Hide plants, things, figures, shadows" is written out in two `PARTS` rows and again in `bare` (`spaces-mmo/client/MapView3D.tsx:1242-1243`, `:1263-1266`).
- Save and restore of renderer state around a draw (`autoClear`, shadow map flags, render target) in `spaces-mmo/client/ao3d.ts:114-123` and `spaces-mmo/client/post3d.ts:73-80`.
- Server: `spaces-mmo/server/chat.ts` and `spaces-mmo/rust/mmo-web/src/chat.rs` are line-by-line the same logic; every fix above must be made in both, and only the Rust one runs on the servers.

### Dead code

Searched with rg over `spaces-mmo` including tests (not `node_modules`, `out`, `.next`, `rust/target`, docs).

- Never used anywhere: the types `GrowthTurnFields` (`spaces-mmo/shared/model.ts:226`) and `PlotFields` (`spaces-mmo/shared/model.ts:309`).
- Effectively dead in the page: the `chatreseal` handler and `reseal` (`spaces-mmo/client/useChat.ts:46`, `:84`), because App never passes the frame (see Security).
- Exported but used only inside their own file (drop the `export`): `splitTableRow` (`spaces-mmo/client/lib/markdown.ts:16`), `contrastInkForHex` (`spaces-mmo/client/lib/palettes.ts:108`), `SAIL_REACH` (`spaces-mmo/client/sailing3d.ts:13`), `SHIP_GLIDE_MS` (`spaces-mmo/shared/liner.ts:119`), `occupancyDiff` (`spaces-mmo/shared/footprints.ts:105`), `ITER` and `unb64` (`spaces-mmo/client/chatcrypto.ts`).
- Used only by tests besides their own file (in addition to the first pass's list): `shoreDistances` and `waterLine` (`spaces-mmo/client/water3d.ts:15`, `:55`), `detailLevelAt` (`spaces-mmo/client/modelDetail3d.ts:48`), `SAIL_OUT_MS` (`spaces-mmo/client/sailing3d.ts:11`), `BLOCK_DEPTH` (`spaces-mmo/client/block3d.ts:14`), `stationEnds` (`spaces-mmo/shared/rail.ts:33`), `isAppearance` (`spaces-mmo/shared/appearance.ts:45`, never called outside `tests/avatar.test.ts`), `ruleAt` and `RULE_TABLE` (`spaces-mmo/shared/rules.ts:45`).
- Development-only code shipped in the module: the measuring parts `PARTS`, `measureParts`, `sharpTextures`, `bare` (`spaces-mmo/client/MapView3D.tsx:1237-1285`) and `showCatalogue` (`:1365-1407`). The probes are guarded by `NODE_ENV` (`:1462`); whether `PARTS` is reachable in a production build was not traced (SUSPECTED).

### Not read

- Not read at all: `spaces-mmo/client/buildings3d.ts` (816 lines), `spaces-mmo/client/lib/palettes.ts` (only its exports were searched).
- Only searched (exports, dispose calls, allocations), not read line by line: `spaces-mmo/client/terrace.ts`, `terraces3d.ts`, `block3d.ts`, `rowing3d.ts`, `sailing3d.ts`, the first 70 lines of `ao3d.ts`, `spaces-mmo/shared/model.ts`, `spaces-mmo/shared/world-def.ts`.
- Not checked: pi-durable's own clean-up of jobs and conversations; whether lease expiry emits a removal in the change stream; the order in which the store returns several entries that match one template; CSS classes without a user; `npm --prefix spaces-mmo run typecheck` was not run.
- Everything else in the brief's parts A, B and C was read in full.


## 4.5 Second pass: spaces-mmo Rust: engine modules, NPCs, world host, web views and admin

Re-read by a second reader: the schedule task ends for good on a panic (`spaces-mmo/rust/mmo-engine/src/world_host.rs:386-392`; `spaces-mmo/rust/Cargo.toml:25` keeps panics inside the task, only `mmo-space` aborts, `mmo-space/src/main.rs:53`) and the flotsam extra that grows with the people on an island (`spaces-mmo/rust/mmo-engine/src/fire.rs:330-336`).

Scope: the non-command modules of `spaces-mmo/rust/mmo-engine/src` (funcparser, locks, translate, execute, js, transfer, handover, courier, regions, room_growth, deeds, room_lock, schedule, sweep, worker, worldevents, fire, settings, source, occupancy, pack, loader, world, footprints, npc/*), `mmo-engine/src/bin/mmo-world.rs` with `world_host.rs`, `mmo-web/src/{admin,views,stats,settings}.rs`, `mmo-space/src/main.rs`. Findings already in docs/code-audit-2026-11-30.en.md §4.1, mmo-rust-commands.md and mmo-client-model.md are not repeated; where a finding extends one, it says so. Severity order within each section.

### Security

- **Flotsam and staples scale with the number of online guest characters per island (coin farm).** `spaces-mmo/rust/mmo-engine/src/fire.rs:334` (`extra = floor(online on island / perPlayers)`) and `fire.rs:377` (staples `perIsland + here`) count online Sessions per island through `people_by_island` (`fire.rs:396-407`), not distinct accounts or people. One person who opens many guest characters on one island multiplies the flotsam and staples spawned there each tick and sells them to NPC traders for coins. VERIFIED (code path): precondition guest; gain more free items and coins per tick, bounded only by the guest-creation rate limit (itself bypassable, see the known rate-limit table finding). Same behaviour in the frozen TS engine (parity).
- **The schedule task of a region dies for good on any panic in a tick job.** `spaces-mmo/rust/mmo-engine/src/world_host.rs:386-392` spawns `run_schedules` with `spawn_local`; `mmo-world` has no panic abort (`spaces-mmo/rust/mmo-engine/Cargo.toml:25` comment, `src/bin/mmo-world.rs`), unlike `mmo-space/src/main.rs:53` (`abort_on_panic`). A panic inside any job (`worker.rs` `run_job`, fire, clock, sweep …) ends that task silently while the process and the command lanes keep running: no world time, no fire/flood/fog, no spoil, no settlers' growth until a restart, and no health signal shows it. The same applies to the handover/courier loops (`world_host.rs:395-409`). VERIFIED mechanism; no player-reachable trigger found (next bullet), so the trigger is world data or a future bug. Extends the known panic finding (settings.rs:67, fire.rs:168/172/293/427 "leaving busy").
- **Reachability of the listed panics (none player-reachable today).** `fire.rs:168` (`expect`) and `fire.rs:172` (`unwrap`) are unreachable by construction; `fire.rs:293` and `fire.rs:427` need a flood/storm room missing from `w.rooms`, which `regions.rs:54-60` only produces from an inconsistent `world.json`; `settings.rs:67-68` panics only for unknown keys and every caller uses literal keys or world `keepSetting` values (`commands/build.rs:430`, `:1262`, `commands/road.rs:298`; all five exist), `build.rs:538` builds `build.max{epoch}` with the epoch clamped to 1..4. `source.rs:146` (`random_int` assert) and `fire.rs:318-323` (`weighted`, `unreachable!` / zero or fractional total weight): all callers (fire, npc/scripts.rs:201, npc/economy.rs:32/484/702-703, npc/mod.rs:174, settlers.rs:118, wind.rs:57, animals.rs:421, garden.rs:574-575, trade.rs:696, fishing.rs:32, trees.rs:227, festival.rs:129) take world data or guarded ranges. `worker.rs:71` `unreachable!` is unreachable. `js.rs` `re()` panics only on a bad static pattern. VERIFIED (each call site read); all would hit the schedule-task death above if world data changes.
- **One failing transfer order blocks all handovers and couriers of its region.** `spaces-mmo/rust/mmo-engine/src/transfer.rs:100-104` (`carry_waiting`) reads the first 8 orders (`read_limit(8)`) and propagates the first error with `?`, ending the round; an order that keeps failing stays first and the next round fails the same way. Region moves of every player and every courier from that region stall. SUSPECTED: no concrete player input found that makes `carry_one` fail repeatedly (would need e.g. a destination that refuses the write or a malformed pack); not run.
- **Handover retry is keyed by "character exists in B", not by the handover id.** `spaces-mmo/rust/mmo-engine/src/handover.rs:155-204` (`arrive`) skips only if the Character already exists in region B. If A's commit fails after B was written (worker crash, or the 60 s transaction lapsing, `transfer.rs:83`) and the player is meanwhile active again in A, the retry moves the character's current A pack to B, writes a stale character record into B and takes A's actor token: the character is frozen in A and duplicated or reverted in B (item duplication or loss). `move_things` writes B first, then takes in A outside A's transaction (`transfer.rs`), idempotent only through `at_destination`/`anywhere` checks. SUSPECTED: needs a crash or lapse inside a window of ≤60 s; not reproduced.
- **Players wedge the keeper NPC and amplify their own lines into ~20 intents each.** `spaces-mmo/rust/mmo-engine/src/npc/scripts.rs:122-131` (`do_requests`) runs, for every heard `say` naming the keeper with a request ("hol Holz" …, `npc/requests.rs:377`), the whole gather routine (up to `count*3` move/get acts, walking round the beacon, a `put` per piece, says) sequentially within one round; `Heard.since` returns every say message of the 2-minute lease. A guest repeating requests keeps her busy for minutes and multiplies each line into many world intents; unclear requests get a 1:1 reply each (say spam relayed to the room). VERIFIED (code): precondition guest in her room; gain denial of the keeper's service to others and write amplification. Not the known prompt-injection finding (this is the scripted path, no model).
- **NPC buy/sell spread allows riskless +1 coin cycles.** `spaces-mmo/rust/mmo-engine/src/npc/mod.rs:67-73` (`stock_prices`) only keeps buy < sell at the same stock, not across the stock step a trade causes. With `worlds/leuchtfeuer/world.json`: marta (haendler, kupferhafen-markt) `ledertasche` [12,14] sells at stock 6 for 7 and buys back at stock 5 for 8; `lederstiefel` [14,16] likewise (stock 5→10/11, 6→8/9). Buy, offer back, +1 coin per cycle. VERIFIED by computation from the code and world data (not run); precondition: account or guest with a few coins while her stock sits at 5-6. Same in the TS engine (parity).
- **Guest characters switch settlers off.** `spaces-mmo/rust/mmo-engine/src/npc/settlers.rs:65-75` (`wanted`) subtracts online non-NPC sessions from the settler count; many guest characters online reduce settlers to zero (no building growth). VERIFIED (code), guest; low (cosmetic/economy slowdown).
- **NPC `answer_offers` accepts any offered item as a gift.** `spaces-mmo/rust/mmo-engine/src/npc/economy.rs:331` reads each offered item with a 1 s `read_if_exists`; a player offering many items makes the NPC round wait up to 1 s per item. SUSPECTED low (round delay, not verified how many offers one player can stand at once).
- **Pack limit is skipped when the actor has no account.** `spaces-mmo/rust/mmo-engine/src/pack.rs:125-138` (`pack_before`/`pack_after`) does not check when the Account is missing; NPCs have none. TS parity (`commands.ts:121`). SUSPECTED low: no player path found to act without an account.
- **Admin settings are saved region by region, not atomically.** `spaces-mmo/rust/mmo-web/src/admin.rs` `save_settings` writes one region after the other; a failure midway leaves regions with different settings. Admin only (routes checked at `mmo-web/src/lib.rs:247-248`, `:251-252`, `:311-312`; values integer and within min/max; model labels limited to the available list; no URL, path or code setting). VERIFIED, low.
- **Checked and sound (no finding):** `funcparser.rs` runs only for templated messages with an actor (`mmo-web/src/views.rs:97`); the player-controlled parts of templates are character, variety and item names (variety names letters only, `commands/garden.rs:624`), single pass, no recursion, bounded output. `locks.rs` lock strings come only from the builder `lock` command (`commands/builder.rs:65`), depth bounded by `MAX_LOCK` 500, fails closed. `translate.rs`/`execute.rs`: a rule's output is a command of the same actor through the lock-filtered table, no second command smuggled. `loader.rs`/`world.rs`: world id validated (`world.rs:26`, a-z0-9-, ≤40); `world.json` itself is trusted (no validation ported, `world.rs:1-3`). `deeds.rs`: `credit_deed` writes non-unique entries but `deeds_of` sums them, no inflation (errors swallowed by `unwrap_or_default`). `room_lock.rs`, `courier.rs`, `regions.rs`, `schedule.rs`, `worldevents.rs`, `npc/host.rs` (acts wait ≤5 s): nothing found. `mmo-web/src/views.rs` `char_view` exposes charId, name, x, y, skin, look, aboard only.

### Optimization

- **Every command line parses every command's lock string.** `spaces-mmo/rust/mmo-engine/src/commands/mod.rs:126` calls `allowed` per command of the table, and `locks.rs` `parse_locks` parses the string anew each call (no cache). Extends O2 of the audit.
- **`view_for` builds the full room view before the verb is known.** `spaces-mmo/rust/mmo-engine/src/execute.rs:42-54` reads listings, all room Characters, exits and inventory for every non-talk command. Extends O5.
- **Pack is read twice per non-light command.** `spaces-mmo/rust/mmo-engine/src/pack.rs:125-138` reads all actor Items before and after (up to ~1500 items).
- **`Spatial::world` reads all RoomGrowth and deep-compares per command.** `spaces-mmo/rust/mmo-engine/src/room_growth.rs:104-111`; the cache now exists, so the earlier "whole-world clone" report may be stale, but the read plus compare remains per command.
- **NPC rounds read whole-region tables.** `npc/economy.rs:61-69` (`rest`: every Session and every Character per NPC round), `npc/scripts.rs:58-61` (`humans_in`, same), gossip reads all Listings/Orders; `npc/settlers.rs` per settler and round reads all Sites (178), Buildings by account (180) and then all Buildings again (190, duplicate read), all Beds (200), Routes (260, 276), Carts (304).
- **Occupancy reads every Session per call.** `spaces-mmo/rust/mmo-engine/src/occupancy.rs` `occupied_in`/`online_ids`, `claim_spot`.
- **Flood ticks read the whole room per flood room.** `spaces-mmo/rust/mmo-engine/src/fire.rs:292-310` (`free_cells`) reads all Items, Exits, Beacons of the room per tick.
- **Sweep reads whole tables and opens one transaction per lapsed thing.** `spaces-mmo/rust/mmo-engine/src/sweep.rs` reads all flotsam, NpcAwake, Order, Listing, Wanted and turning Items each sweep.
- **Loader walks all Handovers of every region per carried NPC item.** `spaces-mmo/rust/mmo-engine/src/loader.rs:100-106` (`elsewhere`).
- **`cleanup` reads the Account of every guest character every 60 s.** `spaces-mmo/rust/mmo-engine/src/world_host.rs:172-191`.
- **`stable_terrain` job holds a 120 s transaction.** `spaces-mmo/rust/mmo-engine/src/worker.rs` (`run_job`).
- **Stats read one Item set per character ever created.** `spaces-mmo/rust/mmo-web/src/stats.rs:102-111` per refresh (≤20 s), including lapsed guests of the last week.
- **funcparser is quadratic on long texts.** `spaces-mmo/rust/mmo-engine/src/funcparser.rs` re-tests `START` on `&text[..m.start]` per match and computes `index16` per match (`js.rs:184`); bounded by message size, low.

### Duplicate code

- Settings table twice: `spaces-mmo/rust/mmo-engine/src/settings.rs` `SETTINGS` and `spaces-mmo/rust/mmo-web/src/settings.json` (same keys, checked by diff; can drift).
- `env_number`: `mmo-engine/src/settings.rs:26`, `mmo-web/src/admin.rs:22`, a variant in `mmo-web/src/lib.rs:74`.
- **[FIXED 2026-12-01: one in `mmo-web/src/lib.rs`]** `js_string`: `mmo-web/src/admin.rs:58`, `mmo-web/src/stats.rs:176`, `mmo-web/src/chat.rs:574`.
- **[FIXED 2026-12-01: sweep uses `build::in_txn`]** `in_txn`: `mmo-engine/src/sweep.rs:19-26` and `mmo-engine/src/commands/build.rs:1196`.
- "read every Session, collect the charIds": `occupancy.rs:18`, `npc/scripts.rs:59`, `npc/economy.rs:63`, `npc/settlers.rs:72`, `fire.rs:397`.
- `room_name`: `npc/settlers.rs:26`, `npc/economy.rs:127`, `npc/scripts.rs:62`, `commands/build.rs:76`, `commands/trade.rs:223`.
- Island lookup: `npc/economy.rs:42` and `:128`, `wind.rs:16`, `commands/road.rs:36`, `epoch.rs:14`.
- Ground lookup: `npc/economy.rs:43` (`ground_of`), inline at `npc/settlers.rs:85` and `:94`, and `room_growth::rows`.
- Rect distance: `npc/economy.rs:203-209` re-implements `grid::Area::dist`.
- Busy-cell "x,y" sets: `npc/economy.rs:217`, `:527`, `npc/settlers.rs:95-98`.
- `plural`: `npc/economy.rs:31` and `commands/build.rs:60`.
- Transaction frame create/commit/abort written out each time: `fire.rs` (`fire_tick`, `chain_tick`, `fog_tick`), `clock.rs` (`sync_rates`, `season_tick`), `transfer.rs` (`carry_one`), `handover.rs` (`arrive`), `loader.rs` (`ensure_tokens`, `under_lock`).
- `mmo-web/src/views.rs` `hours` and `proto_name` duplicate engine helpers (extends the known txt/nt/proto_name finding).

### Dead code

- `spaces-mmo/rust/mmo-engine/src/footprints.rs`: the whole module (`occupancy_of`, `footprint_occupancy`, `plot_occupancy`, `occupancy_report`, `id_at`, `store_occupancy_report`, `occupancy_id`) is used only by `mmo-engine/tests/common/walk.rs`; production never calls it (only `occupancy_id` was listed before). Used only by tests.
- Already known and confirmed, not repeated in detail: unused `rules.rs` constants, `js.rs` `is_global`, typeclasses `of_world`, `npc/settlers.rs:564` `proto_label`, `room_lock.rs` `lock_report`, `loader.rs` `to_json`.

### Not read

- `spaces-mmo/rust/mmo-web/src/views.rs` lines 30-60 skimmed only and the test module (340-385) not read.
- `spaces-mmo/rust/mmo-engine/src/npc/minds.rs` (model path) left to the model audit.
- `cargo check --offline` was not run; nothing was executed, every finding comes from reading code and `world.json`.


## 4.6 Third pass: spaces-mmo: Rust leftovers, TS server processes, deployment

Third pass over what 4.3 and 4.5 left in "Not read", the TypeScript server processes and the deployment files. Of the
TypeScript processes read here, space, world and npc host are the oracle and run only locally and in tests; on big and
nano the Rust binaries replace them, while the Node model process (`server/model-host.ts`) and the arena still run
there. Paths are from the repository root; `R/` = `spaces-mmo/rust/`,
`S/` = `spaces-mmo/server/`, `D/` = `spaces-mmo/docker/`, `P/` = `spaces-mmo/deploy/`. Nothing was run; no server was
touched; the real `.env` files were not read (key names only). Findings in 4.1-4.5 are not repeated.

### Security

Ranked, most severe first.

- **[FIXED 2026-11-30: at most 32 intents waiting per character, the window widens past the busy ones]** **One guest can stall every command of a region: the intent window fills with one character's queue.** VERIFIED
  (code path); SUSPECTED only for the store's return order (oldest first, as the comments at `S/world-host.ts:119-121`,
  `:235-236` and `R/mmo-engine/src/world_host.rs:335` say).
  - `R/mmo-engine/src/world_host.rs:354` reads only the oldest `max(free*4, 8)` Intents (at most 64 with 16 lanes);
    `:360` skips every intent of a character already in a lane, but those intents still use up the window. When the
    window holds only that character's intents, `chars` stays empty (`:374`) and nothing else in the region runs.
  - What fills it: a failed (not refused) command. `serve` (`:431-444`) logs it, sleeps 500 ms and leaves the intent;
    `Worker::serve` aborts (`R/mmo-engine/src/execute.rs:212-220`), so the same intent stays at the head of that
    character's queue until its 30 s lease ends (`R/mmo-web/src/gateway.rs:38`, `:444`). The gateway accepts a burst
    of 20 commands plus 5 a second (`gateway.rs:174`, `:416-420`) and, separately, a burst of 8 steps plus 10 a second
    (`STEP_BURST`, `STEP_REFILL_MS`, `gateway.rs:39-40`). Steps are intents of the same character. There is no cap on
    pending intents.
  - Input: one of the lines 4.3 lists that end in `Error::Other` (`markt biete , für 5`, `markt suche , für 5`,
    `karren pendel`), sent again and again at the command rate, with steps at the step rate. Precondition: a guest.
  - Numbers (computed, not measured): every intent of that character stays queued until its lease ends, so the queue is
    about rate × 30 s: about 150 with commands alone, about 450 with steps. An intent another player writes after the
    flood started is behind all of them. It enters the window only when fewer than about 64 are left ahead, as the
    older ones lapse: after about 30 s − 64/rate, so about 18 s with commands alone and about 26 s with steps. It then
    has the remaining 4 to 12 s of its own 30 s lease to be served.
  - Effect: while the flood lasts, every command of every other player and NPC in that region runs 18 to 26 s late.
    Intents written before the flood started are served normally. A second flooding guest (a bucket of its own) raises
    the rate further, so the delay comes close to 30 s; then an intent lapses unrun when a lane is not free in its
    last seconds.
  - A command that is only slow (more than 200 ms per run at 5 a second) builds the same queue without a failure.
  - This answers the question 4.3 left open: yes, a failing intent delays other characters.
  - Same in TypeScript (`S/world-host.ts:237-245`); its comment ("the gateway caps what an account sends, so a window
    this small reaches every character that waits") is wrong, because the gateway limits the rate, not the queue length.
  - Fix: skip a busy character's intents in the read (a template or a per-character read for the characters waiting),
    or cap pending intents per character in the gateway; consume a failed intent after N tries.
- **[PARTLY FIXED 2026-11-30: the setup token only to web]** **The setup token and every other game secret go to every role container.** VERIFIED for the configuration;
  SUSPECTED for the servers (only the local `spaces-mmo/.env` was checked, by key name: it holds
  `SPACES_MMO_SETUP_TOKEN`; big's and nano's were not read). `D/docker-compose.yml:38-40` (`x-role`,
  `env_file: ../.env`) is inherited by all 18 role services: nano's `space`, `web`, and the 16 regional services.
  The soak and Rust overlays keep it. Only the web process reads the token (`S/accounts.ts:69`,
  `R/mmo-web/src/accounts.rs:66`); it is the admin bootstrap secret of 4.1 S9. So 17 containers get it without needing
  it. Effect: anyone who can read the environment of a space, world, npc or model container gets the token (for
  example model output that reaches code, or `docker inspect` rights). Fix: give `env_file` to `web` only, and pass
  what the other roles need as explicit `environment:` entries.
- **[PARTLY FIXED 2026-11-30: modes 0600/0700, owner, rotation of failed runs; no encryption, no off-host copy]** **Hourly backups of the accounts space are not encrypted, are not copied off the host, and 72 copies are kept. Their
  files are world-readable; whether other users can reach them depends on the mode of `$HOME`.** VERIFIED for the
  script; SUSPECTED for the modes and owners on big and nano (rootful Docker, the umask and the mode of `$HOME` there
  were not checked).
  - `P/mmo-backup.sh:26` runs the copy as root (`--user 0`) into a bind mount of
    `$HOME/phi-backup/mmo-hourly/<time>/<volume>`.
  - `P/mmo-backup.mjs:20-22` creates the files and folders with the default modes (0644 and 0755), and `gzip`
    (`mmo-backup.sh:29`) keeps the mode.
  - Nothing encrypts the files or copies them to another host.
  - On nano the copies are of `accounts.sqlite`: password hashes, web sessions, chat key backups, `ChatKey` entries.

  Effects:
  - losing nano's disk loses the space and all its backups together;
  - an erased account lives on in the copies for three days;
  - where `$HOME` can be entered by others (0755), any local account can read every session token of the last three
    days.

  Fix: `umask 077` and `chmod 700 "$DIR"`; run the container as the host user (`--user "$(id -u)"`) or `chown` the
  copy afterwards; encrypt; copy off the host.
- **The backup may break on big's nested agent stores. SUSPECTED** (needs rootful Docker). For
  `npc-agents/<world>/<region>.sqlite`, `mmo-backup.mjs:20` creates the subfolders as root inside the user's tree. The
  `gzip` that follows (run as the user) cannot write its `.gz` there, and `find` returns non-zero; `set -e` then ends
  the script before the cleanup (`mmo-backup.sh:36`), which itself could not remove root-owned folders. Effect:
  hourly runs fail, or old runs pile up until the disk is full.
- **The backup container mounts the live data volume read-write as root.** VERIFIED, low. `P/mmo-backup.sh:26`
  `-v "$volume:/d"` without `:ro`; a bug or a hostile image tag (`MMO_BACKUP_IMAGE`) can rewrite the live stores. Note:
  SQLite in WAL mode needs to write `-shm` even to read, so `:ro` needs `?immutable=1` or a test.
- **The web container runs in the host's network.** VERIFIED (configuration), low. `D/docker-compose.hostnet.yml:7`
  (used by `docker:big:rust:up`): the web process (the only role that faces the Internet) reaches every loopback port
  on big. That includes the four region spaces and the accounts tunnel, which take any connection with full rights, the
  arena (`:3990`, no authentication), and the other applications' loopback services (spaces-files' agent network, the
  FORUM space and others, by AGENTS.md). Precondition: code execution in `mmo-web`. Fix: keep web on the compose network
  and reach the regions by name; reach the tunnel through `host-gateway` or a socket.
- **The nano accounts space may be bound to an internal address although the tunnel needs only the loopback.**
  SUSPECTED (nano's `.env` was not read). The comments at `D/docker-compose.yml:14-17` and `:67` say nano publishes 3951
  on `SPACES_MMO_SPACE_BIND`, its internal address. `P/mmo-accounts-tunnel.service:12` forwards to nano's
  `127.0.0.1:3951`, so a loopback bind is enough. If the variable is set as the comment says, every host on that internal
  network has full access, without authentication, to credentials and sessions. Check nano's `.env` and drop the comment.
- **The images are built with the host's network, on big too.** VERIFIED (configuration), low to medium.
  `spaces-mmo/package.json` `docker:image` and `docker:image:rust` run `docker build --network host`, and
  `docker:big:rust:up` builds on big. During that build, every npm install script (`D/Dockerfile:18-22`) and every
  cargo `build.rs` (`:85`) can reach big's loopback, including the region spaces (3950-3954) and the accounts tunnel
  (3951), which take any connection with full rights. Precondition: a compromised dependency. Effect: credentials and
  sessions read or written from the build. Fix: build without `--network host` (the default bridge suffices for the
  registries), or build elsewhere and ship the image.
- **Every model container mounts the host's whole pi login.** VERIFIED (configuration), low.
  `D/docker-compose.yml:159`, `:229`, `:299`, `:369`, `:478`: `${HOME}/.pi/agent` read-only, which holds the tokens and
  keys of every provider the operator signed in to, not only the model the game uses. The model containers also handle
  player-influenced model output (4.1 S3). Fix: mount a file with only the game's provider credentials.
- **The production image carries the dev dependencies and lets the process write its own code.** VERIFIED, low.
  `D/Dockerfile:18-22` runs `npm ci` with dev dependencies; `:51-65` copies all of `node_modules`, `client/` and
  `server/` into the image with `--chown=node:node`, and the processes run as `node`. Code execution in a container
  could therefore change its own server sources until the container is recreated. No `read_only: true` rootfs and no
  memory limits in `D/docker-compose.yml` (`cpus` only for `space` and `arena`). Fix: root-owned code,
  `read_only: true` with tmpfs, `--omit=dev` for the runtime layer, a `mem_limit` per role.
- **The dev container has no capability drop, and the checkout is mounted read-write.** VERIFIED, low (development, loopback only). `D/docker-compose.yml:445-489` (`mmo-dev`) lacks the `cap_drop`/`no-new-privileges` of `x-role` and
  mounts `app/ client/ public/ server/ shared/ worlds/` and `spaces/src` read-write; with `SPACES_MMO_LLM=1` model output
  runs next to a writable source tree of the host.
- **The owner of a building put to a teardown vote has no vote and gets no notice unless they are a settler.**
  VERIFIED (code). `condemned` (`R/mmo-engine/src/commands/townhall.rs:82-91`) accepts any building beside the actor
  except the town hall and a stocked store, so also the building of a player who is no settler of that room (a helper,
  a guest, or someone who built there without a hut). That owner cannot vote (`stimme` needs rank `siedler`, `:150`)
  and is told nothing directly: the room hears the motion (`:141`), and the result is a room message (`:220-221`).
  This holds at quorum 2 as well: two settlers (or one with a second account, 4.3) tear down a non-member's building in
  one world day.
  - The quorum is `min(2, voters)` (`:197`), and the comments (`:52`, `:196`) say a smaller quorum where fewer settlers
    live is intended. Founding needs two hut owners (`worlds/leuchtfeuer/world.json` `settlement.owners` 2). Once one
    of them has no hut any more, a single settler carries a teardown or a tax alone.
  - The contents go to an Estate (`R/mmo-engine/src/commands/build.rs:1179-1194`), so things are not lost, but the plot
    is.
  - Rank is checked when a vote is cast, not again at the count (`townhall.rs:195-198`), so the vote of a member
    removed meanwhile still counts.
  - Complements 4.3 (two votes for one person).
- **`condemned` and `demolish_by_vote` read the building's contents outside the transaction.** VERIFIED, low.
  `R/mmo-engine/src/commands/build.rs:1186` reads the Items in the building with `None`; a thing put in between that
  read and the commit stays in a building that no longer exists (it would only appear through a direct read). The room
  lock taken before (`townhall.rs:211`) makes this unlikely.
- **A missing room lock looks like "held" forever.** VERIFIED, low. `R/mmo-engine/src/room_lock.rs:56-58`, `:74`:
  `take_if_exists` returns None for both "held" and "absent"; a room without its lock refuses every builder command with
  `LOCK_HELD` and makes each job wait 5 s on every run, with no log line. Locks are written for loaded rooms
  (`loader.rs:148`, `:163`), dug rooms (`commands/builder.rs:116`) and insides (`commands/interior.rs:89`); a room
  written another way (a restore, a hand fix) is not covered. Fix: tell "absent" from "held" (a `count` without
  waiting) and log it.
- **Privacy note: `/api/stats` lists every player's exact cell and pack.** VERIFIED; by design (`S/stats.ts:2-4`: "what
  the game shows anyway… where it stands"), and it extends 4.1 S8, which says only that the page is open. `S/stats.ts:98-111`
  and the Rust page that runs in production (`R/mmo-web/src/stats.rs:121`, `:127`, `:133`: room, x, y, online,
  carries) give every registered player and every guest's room, cell, online state and pack to any guest, refreshed
  every 20 s. The game shows a position only to those in the same room; this page shows everyone's to anyone, which is
  enough to find and follow a given player. Worth a decision: rooms only, or registered players opting in.
- **`.env` loader cuts values at " #".** VERIFIED, low. `S/env.ts:17`: `replace(/\s+#.*$/, "")` also applies inside
  quotes, so a password or token containing " #" is cut silently; the Rust loader does the same
  (`R/mmo-engine/src/world_host.rs:37-47`). In the containers Docker's `env_file` parses the file instead, so the two
  readings of one `.env` can differ.
- **Checked, nothing found.** `R/mmo-web/src/views.rs:30-60`: `item_view` icon paths come only from prototypes (world data,
  `R/mmo-engine/src/prototypes.rs:95`); the builder's `set` cannot change `icon` (`R/mmo-engine/src/commands/builder.rs:181`).
  `exit_view`/`with_area` pass world fields through. Unix sockets of the space are 0600 (`spaces/src/socket.ts:112`,
  `spaces/rust/phi-wire/src/lib.rs:491`). The migration and generator scripts run no shell and take no outside input.
  `.env`, `*.sqlite`, `*.pem` and `*.key` are kept out of the build context (`.dockerignore`), so the builder stage
  (`D/Dockerfile:31`, `COPY spaces-mmo`) carries no secret. The arena has no `env_file` (`D/docker-compose.yml:390-422`). Every published port in the five compose files is bound
  to `127.0.0.1` except nano's accounts space (above).

### Optimization

- **The intent window is re-read every 20-50 ms while every waiting character is busy.** VERIFIED.
  `R/mmo-engine/src/world_host.rs:354`, `:374`: with 16 busy lanes the loop returns at `:346`, but with any free lane and
  a window full of busy characters' intents it reads up to 64 Intents from the space every 50 ms without serving any.
  Same in `S/world-host.ts:237`, `:253`.
- **`motion_tick` reads every Vote of the region each round** to delete orphans outside a transaction
  (`R/mmo-engine/src/commands/townhall.rs:227-230`). 4.3 reported the read; the per-entry `take_if_exists` with
  `NO_WAIT` outside a transaction is also one call per orphan.
- **The production image ships the dev dependencies.** VERIFIED. `D/Dockerfile:51-57`: the whole `node_modules` of
  spaces-mmo (Next, TypeScript, three, test tools), although production serves the static `out/` (`:59-60`). The
  Rust image is built on top of it (`:87`), so the Rust roles carry all of it too. `client/` (`:62`) is probably not
  needed either: rg finds no import of `../client` in `S/` or `spaces-mmo/shared/`, only comments (SUSPECTED; paths
  built at run time were not traced). Size and pull time only.
- **Each NPC renews its session and role separately.** VERIFIED, low. `S/npc-host.ts:128-132`: one timer and two
  commits per NPC every 30 s. Overlapping `keep()` calls (the timer and `setOnline`, `:84`, `:130`) can both see
  `lease === null` and write two Session entries; one stays until its 60 s lease ends (a second online mark of the NPC).
- **Every reading of the statistics reads one Item set per character ever listed**, in parallel without a limit
  (`S/stats.ts:91-97`; the Rust side is in 4.5).
- **Backups: runs that failed are never removed.** `P/mmo-backup.sh:33`, `:36`: `*-failed` folders do not match the
  rotation glob; a host where the backup fails every hour fills its disk (each run is a full copy).

### Duplicate code

- **[FIXED 2026-12-01: one `Error::is_unique_refusal` in `mmo-engine/src/space.rs`, used by all ten]** `is_unique_refusal` string match "unique entry already exists": defined in `R/mmo-engine/src/room_lock.rs:29` and
  spelled out again in nine other files (`occupancy.rs`, `commands/{epoch,festival,townhall,garden,settlement,road,build}.rs`,
  `R/mmo-web/src/chat.rs`). A wording change in phi-spaces breaks all ten silently.
- `room_lock.rs`: `ensure_room_lock`/`ensure_island_lock` (`:33-41`) and `hold`/`hold_room_version` (`:46-63`) are
  pairs with the same body; `townhall.rs:23` `is_in` repeats the grid's area test; `townhall.rs:38` and `:45` define
  the same `n` closure twice.
- The tick transaction frame again in `townhall.rs:191-225` (extends 4.3's list).
- `scripts/migrate-footprints.ts:78-85` and `scripts/migrate-grid.ts:284-294` `inTxn`; `is` in both (`:41`, `:154`),
  and in `S/stats.ts:17-26` the paged read loop that 4.1 listed for Rust.
- `D/docker-compose.yml`: four region blocks of four services each, the same except the region name and port (about
  280 lines); the `SPACES_MMO_REGIONS` string is written out eight times, and the web's default a ninth time. A
  region added or renamed must be changed in all of them, and `D/docker-compose.soak.yml` and
  `D/docker-compose.rust-game.yml` list the services again. YAML anchors per region or a generated file would keep them
  in step.
- `package.json` `docker:local:up`, `docker:rust:up` and `docker:local:rust:up` repeat the same 13 variable overrides.

### Dead code

Checked with rg over `spaces-mmo` (tests included; `node_modules`, `out`, `.next`, `rust/target` excluded).

- Exported but used only in their own file: `startSpaceHost`, `servedSpaces` (`S/space-host.ts:72`, `:90`),
  `startNpcs` (`S/npc-host.ts:37`), `refuseOtherWorld` (`S/world-host.ts:368`), `collectStats` (`S/stats.ts:30`); the
  re-exports `Trips` and `PlayerStat` (`S/stats.ts:11`) are imported by nobody (`WorldStats` only by
  `tests/stats.test.ts`).
- `R/mmo-engine/src/room_lock.rs:80` `lock_report`: tests only (already known, confirmed).
- `scripts/migrate-footprints.ts` and `scripts/migrate-grid.ts`: the cut was 2026-11-29, so in production they are done
  (4.2 lists them as test-only). Neither takes or checks a backup itself; both rely on the operator ("from a backup",
  `migrate-footprints.ts:4`, `migrate-grid.ts:3`). Both detect a running world only by a lock taken with `NO_WAIT`,
  and `migrate-footprints.ts:127` writes its GridFormat marker before any lock check. The read-back check catches a
  concurrent writer and asks for a restore, so nothing is lost silently. Keep them only as long as an old backup could
  still need them.
- `D/docker-compose.yml`: on the servers, the Rust overlays replace the TypeScript `command:` lines of the space, world,
  npc and web services (`server/space-host.ts`, `world-host.ts`, `npc-host.ts`, `index.ts`). Only `docker:local:up` and
  the tests still run those lines. The rest stays in production use: the `model-*` services run
  `server/model-host.ts` on big; `docker:arena:up` runs `server/arena.ts` from `phi-spaces-mmo:prod`; `mmo-backup.sh`
  uses the `:prod` image by default; and `docker:image:rust` builds `:prod` first, because `production-rust` is built
  `FROM production`. None of it is dead.
- `R/mmo-web/src/views.rs:328-385` (test module): `use super::*;` sits after the first test (`:340`), which spells
  `super::preview_ground` by hand. Style only; nothing is dead.

### Not read

- The servers' `.env` files, the reverse proxy, `~/.config/mmo-backup.env` and the systemd user units as installed on big
  and nano (outside the repository): what depends on them is SUSPECTED.
- `S/accounts.ts`, `S/index.ts`, `S/gateway.ts` beyond the lines named; `spaces-mmo/docs/betrieb.en.md` (the
  operations description that the compose comments refer to) was not compared with the files.
- The store's order for `read_limit` and an aborted `take` (assumed oldest first, as the code comments say).
- Everything else in the brief was read in full.

## 4.7 Third pass: spaces-mmo client: 3D modules, palettes, theme, app shell, texts

Read in full: `client/buildings3d.ts`, `client/lib/palettes.ts`, `client/terrace.ts`, `client/terraces3d.ts`,
`client/block3d.ts`, `client/rowing3d.ts`, `client/sailing3d.ts`, `client/ao3d.ts`, `shared/model.ts`,
`shared/world-def.ts`, `client/ThemeControls.tsx`, `client/lib/theme.ts`, `app/layout.tsx`, `app/page.tsx`,
`app/manifest.ts`; read where needed: `client/props3d.ts:40-190`, `:554-575`, `client/MapView3D.tsx` call sites,
`client/i18n/index.ts`. `client/i18n/en.ts` checked by script (scratchpad `audit3/i18n-check.mjs` over the output of
`scripts/i18n-extract.ts`, which was run; it only reads sources). Paths under `spaces-mmo/`. Findings already in 4.2/4.4
are not repeated (`contrastInkForHex`, `SAIL_REACH`, `SAIL_OUT_MS`, `BLOCK_DEPTH`, `edgeSides`, `GrowthTurnFields`,
`PlotFields`, the `HelpPanel.tsx:92` sink, the localStorage helpers D7). Nothing was run in a browser.

### Security

- **No HTML sink in these files; world data reaches three.js and canvases only. VERIFIED.** rg for
  `dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|document.write|new Function|eval(` over `client`, `app`,
  `shared`: only `client/HelpPanel.tsx:92` (static help, already in 4.4). Room names go to a canvas
  (`client/block3d.ts:164-170` `nameCard`), colours through `Number.parseInt` (`MapView3D.tsx:982`). No URL is built
  from world data in these files.
- **No text in `client/i18n/en.ts` contains HTML. VERIFIED (script).** The only markup-like text is the entity
  `&lt;name&gt;` in one key (`en.ts:753`, see Dead code: that key never matches). Texts are put into text nodes and
  the attributes `placeholder`/`title`/`aria-label` (`client/i18n/index.ts:129-143`), never into HTML.
- **Theme storage is validated. VERIFIED.** `client/lib/theme.ts:15-18`: `mmo.mode` only `dark|light`, `mmo.palette` only
  an id of `PALETTES`; values go to `style.setProperty` from the static table (`client/lib/palettes.ts:117-138`), never
  the stored string. Reads and writes are in try/catch.
- **Model sizes from world data are not clamped on the client. VERIFIED (code), low.** `buildings3d.ts` loops over
  `obj.w`/`obj.h` (`:455` `Math.round(w * 4)` sleepers, `:73` `len * 2.4` ribs, `:760` `while (x < len / 2 - 0.1)` stones).
  With `w` around 1e308 the wall loop at `:758-764` never ends (`x += bl` no longer changes `x`), which hangs the tab of
  everyone in that room. Precondition: the server or the world file sends such a size; builders cannot (`set` changes
  only name, desc, aliases, locks: `server/engine/commands/builder.ts:147`). The AO bake does clamp (`client/ao3d.ts:310`,
  2048 texels). Direction: clamp `w`/`h` once where objects arrive.
- **The page sends no CSP or frame headers. VERIFIED (rg), low.** No `Content-Security-Policy`, `X-Frame-Options` or
  `frame-ancestors` in `rust/mmo-web/src`, `server`, `next.config.mjs`, and `app/layout.tsx` sets no meta policy. The
  game page can be framed (clickjacking of commands; low, every action is a visible button or typed line).

### Optimization

- **Every row and every sail leaks one hull geometry. VERIFIED (code path).** `client/rowing3d.ts:286` and
  `client/sailing3d.ts:117` build the hull with `merge()`, which marks its result `userData.shared = true`
  (`client/props3d.ts:82`), but neither goes through `cached()`. The end of a trip calls `dispose(r.group)`
  (`client/MapView3D.tsx:623`), which skips shared geometry (`MapView3D.tsx:1586`). So each `rudere`/`segle` (two
  boats per sail: out and in) leaves a BufferGeometry with its GPU buffers and also redoes `creaseNormals`. The road
  shows the fix already used elsewhere: `g.userData.shared = false` (`MapView3D.tsx:848`), or wrap both in `cached("rowboat"|"sailboat", …)`.
- **The fish get the room's occlusion although the comment says they do not. SUSPECTED (visual effect not seen).**
  `client/ao3d.ts:254-256` says fish take no occlusion. `MapView3D.tsx:451-452` sets `userData.noAo` on the block's
  materials, which includes the one shared `propMaterial` the fish use (`client/block3d.ts:209`); but `propMaterial`'s own
  `onBeforeCompile` calls `withAo` unconditionally (`client/props3d.ts:164`), so the flag does nothing there except
  change its program cache key (`ao3d.ts:263`). The fish lie under the ground's height inside the AO rectangle, so they
  should be darkened by the full strength (0.45). Setting a flag on a shared material from one room's block is also a
  side effect on every model.
- **The model cache keeps every kind, size and level for the session. VERIFIED (code), low.** `client/props3d.ts:173-178`:
  one Map, keyed `${key}@${level}`, never evicted, and `buildings3d.ts` keys by `w×d` (e.g. `:86`, `:257`, `:748`). With
  three levels (`modelDetail3d.ts`) each kind and size can be held three times. Bounded by the world's contents, not by
  rooms visited; worth an eviction per room change if memory on phones matters.
- **Fish: a bounding sphere per instanced mesh in every frame. VERIFIED, low.** `client/block3d.ts:228`
  `computeBoundingSphere()` for every body and tail mesh each frame (MapView3D calls `draw()` per frame,
  `MapView3D.tsx:231`), plus a closure per kind per frame (`:221`). Set a fixed bounding sphere once (the fish stay
  inside the block) or set `frustumCulled = false`.
- **Island name cards: all are redrawn when one count changes. VERIFIED, low.** `MapView3D.tsx:1180-1190` (`islandCards`)
  disposes and redraws a 512×96 canvas texture for every room of the island via `nameCard` (`client/block3d.ts:164`).
- **Theme: a flash and a double apply at start. VERIFIED, low.** `client/lib/theme.ts:13-20`: the first render applies
  dark and the default palette, the effect then reads storage and applies again; a light-mode user sees one dark frame.
- **`en.ts` ships to every player. VERIFIED (built output).** 331 KB of source; its strings are in
  `out/_next/static/chunks/0d2tnlhukw__5.js`, which `out/index.html` loads (the whole chunk is 1.0 MB, 349 KB gzip;
  `en.ts`'s own share was not measured). `tr()` returns early in
  German (`client/i18n/index.ts:112`), so German players download it for nothing. A dynamic import when the language is
  `en` would save it.
- **Checked, no problem.** `ao3d.ts` allocates its targets only when the size changes and frees them (`:301`, `:311`,
  `:334`); the 3D modules allocate per frame only in `sailTick`/`rowOars`/`swimFish` scalars (no vectors);
  `terraces3d.ts:209` disposes the extrude geometry; textures in `block3d.ts` (`strata`, `blob`) are created once and
  marked shared.

### Duplicate code

- **The gable roof is written three times.** `client/buildings3d.ts:19-33` (`gable`), again by hand in `station`
  (`buildings3d.ts:451-454`) and in `hut` (`client/props3d.ts:563-572`, with the same eave and ridge). The house body of
  `hut` (`props3d.ts:556-561`) is `house()` (`buildings3d.ts:35-41`) with other numbers.
- **`station` does not use the part helpers.** `buildings3d.ts:435-455` spells out `{ g: new t.BoxGeometry(…), c, p }`
  that `b()`/`cy()` (`:11-13`) give in one call; it also uses the literal `0xf2c46a` (`:439`) instead of `LAMP`.
- **[FIXED 2026-12-01: `LAMP` and `GLOW` exported from `props3d.ts`, `LAMPLIGHT` built from them]** **Lamplight is tied to two colour values by equality.** `LAMP`/`GLOW` (`buildings3d.ts:9`) must equal the members of
  `LAMPLIGHT` (`client/props3d.ts:18`) or windows stop glowing at night; nothing links them but the numbers. Export the
  two constants from `props3d.ts`.
- **`LINEN` three times:** module level `buildings3d.ts:588`, shadowed inside `linerGeometry` `:467`, and `props3d.ts:663`.
- **Greenhouse roof slope computed twice:** `buildings3d.ts:347` (inside the loop, per side) and `:350`, same values.
- **Rowing and sailing modules mirror each other.** The smoothstep `ease` (`client/rowing3d.ts:279`) and `smooth`
  (`client/sailing3d.ts:30`); the `wet` lambda (`rowing3d.ts:263`, `sailing3d.ts:40`); `seatRower`/`seatSailor` hide
  the same children and stretch the legs the same way (`rowing3d.ts:317-321`, `sailing3d.ts:176-181`) over two copies
  of one type (`Rower` `:314`, `Sailor` `:174`); `ROW_OUT_MS`/`ROW_IN_MS` and `SAIL_*_MS` are each 5000.
- **The xorshift stream twice.** `rand` (`client/props3d.ts:44-47`) and `rnd` in `fishFor` (`client/block3d.ts:186`).
- **`palettes.ts` is a guarded copy** (`checks/shared-copies.test.mjs:18`): duplicate by design, nothing to do.

### Dead code

Searched with rg over `client`, `server`, `shared`, `app`, `scripts`, `worlds`, `tests` (excluding `node_modules`, `out`,
`.next`, `rust/target`).

- **`palettes.ts` `label.en` is never read; the palette names stay German in English mode. VERIFIED.**
  `client/ThemeControls.tsx:15` shows `p.label.de` only; rg for `label.en` finds nothing; none of the 14 German labels
  is a key of `en.ts` (script), so `watchPage` leaves them. The test cannot see it: the extractor skips `client/lib/`
  (`scripts/i18n-extract.ts:11`). Use `language()` to pick the label.
- **One `en.ts` key can never match. VERIFIED (ran `toEnglish` on the decoded text).** `en.ts:753` keys the raw source
  text `„gruppe lade &lt;name&gt; in &lt;gruppe&gt;“` of `client/ChatPanel.tsx:130`; the DOM text holds `<name>` and
  `<gruppe>`. `toEnglish` of the decoded line returns it German, with "Figur" mangled to "Figure" by `phrases`. The
  extractor reads JSX text raw, so the test counts the key as present. Its English also keeps the German `lade`/`<gruppe>`.
- **The credits line stays German in English mode. VERIFIED.** `client/App.tsx:208-210` now ends "…und 7Soul1, CC0;
  Oberflächen der 3D-Ansicht: Poly Haven, CC0 (", but the key `en.ts:211` still ends "…und 7Soul1, CC0 (", so the text
  node misses it. The old key is dead, the new text has no English.
- **Stale `en.ts` keys. VERIFIED for the list below** (no hit of the fixed text in `client`, `server`, `shared`,
  `worlds` (incl. `world.json`), `rust/mmo-engine/src`, `rust/mmo-web/src`): "Brot backen (2 Mehl, 1 Kanne Wasser, 1
  Treibholz)", "Käse machen (3 Milch, 1 Treibholz)", "Tuch weben (3 Wolle, Spindel)", "Daunendecke nähen (2 Tuch, 3
  Daunen)", "Ziegel brennen", "Leder gerben", "Fleisch pökeln", "Mehr ({0})", "Weniger", "wählen …", "Stück verstauen",
  "einer Straße", "Das Schiff liegt in den Buchten.", "Die Truhe ist voll ({0})." (now "Die Truhe deiner … ist voll",
  `server/engine/commands/build.ts:709`), "Feste eröffnet man {0}.", "reputation – was du in die Leuchtfeuer gelegt hast",
  and the old credits key `en.ts:211`. SUSPECTED for the rest of the 77 the script flags (scratchpad
  `audit3/unused.txt`): many are runtime compositions a literal search cannot see, e.g. "1 Weltstunde"/"1 Weltminute"
  (`server/engine/commands/signal.ts:15`), "Du isst {0}." (`$you() $conj(isst|isst)`, `food.ts:39`), "Tiere ansehen"
  (`${o.name} ansehen`, `client/cellActions.ts:301`), "Im Lager (Last …" (`build.ts:649`), "Trüffeln" (a plural that
  `phrases` needs: keep it).
- **Missing English. VERIFIED (script), small.** 11 extracted German texts lack a key (scratchpad `audit3/missing.txt`).
  Most are fragments or command words, and "Du fährst mit dem Kahn{0} …" is a false positive (a nested template whose
  two forms are keyed, `en.ts:151-152`). The real ones: `LOCK_HELD` "Hier wird gerade gebaut oder abgeräumt; bitte
  gleich noch einmal." (`server/engine/room-lock.ts:31`, shown to players), the admin text "Prüfe den Container space-…"
  (`server/index.ts:162`) and the credits line above. The test allows 5 % (`tests/i18n.test.ts:13-14`), so it passes.
- **Unreachable fallback for five scenery models. VERIFIED.** `client/MapView3D.tsx:1011` falls back to `ruinGeometry`
  for `huette`, `felsen`, `mauer`, `turm`, `meiler`, but `sceneryModel` has a case for each (`buildings3d.ts:798-802`)
  and `cached()` never returns null, so that branch never runs. (The building side has no such overlap:
  `buildingGeometry`'s plans in `props3d.ts` are none of `buildingModel`'s 22.)
- **Export only for its own file (drop the `export`).** `inside`, and the types `Loop`, `Terrace` (`client/terrace.ts:8`,
  `:57`, `:105`); `PaletteModeColors`, `ThemePalette` (`client/lib/palettes.ts:3`, `:14`); `TileDef`, `DecorDef`,
  `SkinDef`, `PlacedDef`, `GuardDef`, `StoreDef` (`shared/world-def.ts`; used only inside it). Used only by tests besides
  its own file: `area` (`client/terrace.ts:51`), `SAIL_LOOK_MS` (`client/sailing3d.ts:11`).
- **Small dead bit.** `void top;` after an unused destructure in `townHall` (`buildings3d.ts:167`, `:173`).
- **Orphaned doc comments in `shared/model.ts`.** Comments whose type was removed or moved stand before another type:
  `:68-69` (EpochFields, defined at `:139`), `:90-91` (festival, wind), `:99-100`, `:103-107`, `:126`, `:140`, `:184`,
  `:232`, `:294`. In `shared/world-def.ts` the PlanDef notes `:158-163` and the BuildingDef notes `:173-176` stand away
  from their types (`:172`, `:250`). Misleading for readers of the Rust port's shared types.

### Not read

- `client/i18n/en.ts` line by line (by brief; checked by script only).
- `client/MapView3D.tsx`, `client/props3d.ts`, `client/modelDetail3d.ts` beyond the lines named above.
- `rust/mmo-web` header handling beyond the rg above.
- Not run: the page, typecheck, tests. The AO effect on fish and the hull leak's size were derived from the code.

---

# Not covered by any pass

Four passes read every file of the core, spaces-files, codemode-forum and spaces-mmo at least once, except what is
listed here.

Read by no pass, or only searched:

- spaces-mmo: `client/i18n/en.ts` checked by script only (placeholders, unused and missing keys, no HTML); the servers'
  own `.env` files were not read on purpose.
- spaces-files: about 25 test files only by their test names (2.3); the core's `ProvingService`/`EnrollmentService`,
  `web/link.ts`, `server/mounts.ts` and the operator guide (2.2).
- codemode-forum: `parseOutline`/`parseSection` beyond `calls.ts:430-460`, the script and Python paths of
  `sandbox-host.ts`, the limits of `pdf-extract.ts` (3.6).
- Each section's own "Not read" list names files read only in part.
