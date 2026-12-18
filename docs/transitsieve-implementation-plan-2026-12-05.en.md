# transitsieve and FORUM: implementation plan

5 December 2026. How the pilot of [docs/exoplanet-transit-search-plan-2026-12-05.en.md](exoplanet-transit-search-plan-2026-12-05.en.md)
(below: *the pilot plan*) is built: the milestones, what each one delivers, where the code goes, how it is tested, and
when it counts as done. The pilot plan says *what* is measured and why; this plan says *how* it gets built. Where the
two disagree, the pilot plan's science wins and this plan is corrected.

Two code bases take part:

- **FORUM** (`codemode-forum/` in phi-spaces): three extensions, among them pictures that models ask for one by one
  (`VIEW`), built before the pilot's comparison and used by it.
- **transitsieve** (a repository of its own beside phi-spaces): the archive worker, the analysis worker, the dossier
  and plot writer, the evaluator, the model arm B and the batch orchestrator that drives FORUM and FILES over MCP.

## 1. Milestones at a glance

| # | Milestone | Code base | Needs | Done when |
|---|---|---|---|---|
| F1 | Pending picture changes landed | FORUM | — | 24 pictures a task, readback checks files, healing, serialized encryption and removal: reviewed and tested, committed in 47d23e7, on big since 2026-12-06 (`web`, `model`; healing checked there) |
| F2 | Pictures on request (`VIEW`) | FORUM | F1 | A run in a task with 100 pictures attaches only what each model asked for; tested locally, in an encrypted room and on big (d81c204 and the follow-up 99c24ec on big since 2026-12-06; the run on big passed with 30 pictures) |
| F3 | Rooms over MCP, `outline` | FORUM | — | A client creates a room with its settings and a task with a fixed outline; linking stays the owner's step on the page |
| T0 | Repository and environment | transitsieve | — | Locked environment, CI green on an empty test suite (a7526b5, 2026-12-06) |
| T1 | Archive worker | transitsieve | T0 | 40-star download resumes after a kill and verifies every file (done 2026-12-06) |
| T2 | Analysis worker | transitsieve | T1 | Golden test on a frozen injection fixture; CPU per star measured (done 2026-12-06: 57 tasks, median 30 CPU min per light curve, 15 of 23 known trains; kepler-2 2026-12-07: 38 CPU min, 17 of 23) |
| T3 | Controls and injections | transitsieve | T2 | Inverted and SCR1–3 variants match KSCI-19114-002; local injection fallback works (done 2026-12-06: 80 controls listed, not yet analysed) |
| T4 | Records | transitsieve | T0 | Append-only JSON Lines store with keys, digests and replay (built 2026-12-06; T2, T3 to write through it) |
| T5 | Dossiers and plot sheets | transitsieve | T2, T4 | Every dossier and sheet passes the leakage and size checks (done 2026-12-07: kepler-1 107 dossiers, kepler-2 268) |
| T6 | Evaluator and Phase 1 exit | transitsieve | T2–T5 | Phase 1 exit of the pilot plan met or reported as missed (done 2026-12-15: met by kepler-5 on the sealed split, opened once at f81893d after three code reviews; INJ1 strict 152/169 = 89.9 %, CP 84.4–94.0 %; transitsieve `results/phase1-sealed-kepler-5.md`) |
| T7 | Arm A and arm B | transitsieve | T5, T6 | Both arms rank a development batch; arm B's ledger matches the provider |
| T8 | FORUM and FILES client, orchestrator | transitsieve | F2, F3, T5 | One batch runs end to end against a local FORUM, then a rehearsal on big (done 2026-12-16: end to end against a local FORUM and FILES at d09040b with the harness of 6e22b48; the rehearsal on big, batch rehearsal-1 on the kepler-5 development band, one paid round of table B, $2.19: the run ran through, gave no accepted version (v7 rejected 2 to 1 for depths read off the sheets) and fell back to arm A as designed, replay identical; the verifier gap it showed closed at d7fce7a; transitsieve `reviews/2026-12-16-t8-rehearsal-1/record/`; the pilot needs `rounds = 2` at least) |
| T9 | Phase 2 comparison | both | T7, T8 | Eight batches frozen, scored, reported |
| T10 | Phase 3 TESS, Phase 4 Gaia | transitsieve | T9 | As in the pilot plan |
| T11 | Bridge to phi-spaces | both | T4 | The JSON Lines records imported into the learning and evaluator Spaces unchanged |

F1–F3 and T0–T6 run in parallel: the FORUM work is needed only from T8 on. Phase 1 (T1–T6) needs no model and no
FORUM. Nothing in T0–T6 spends money; T7 and T8 spend only on development batches under a cap set before each run.

## 2. FORUM

All FORUM work follows the repository's rules (AGENTS.md): English documentation, the README changelog, typecheck and
the full FORUM suite after every change, both space servers where the space is touched, `test:encrypted` where rooms
are touched, deploy on big and nano only with the person's word.

### F1. Land the pending picture changes

Reviewed, tested (the full FORUM suite, encrypted mode, both space servers) and committed on 2026-12-05 in 47d23e7, on big since 2026-12-06: 24 pictures a task,
`forum_task_images` checking each picture's file against its hash and leaving out a missing or damaged one, healing by
a retried `forum_image_add` with the same ID and bytes, room encryption and removals serialized with uploads, and the
storage admission that books a picture's file separately from its entry.

1. Review the diff (21 files) against the design in `server/blobs.ts`: order of file and entry, the per-room lock, the
   sweep, sealed files, the storage measure.
2. Run the FORUM suite, `npm run test:encrypted` for `blobs`, `images`, `encrypted`, `storage`, `rooms-crypt`, and the
   capacity tests on both space servers.
3. Commit with its changelog entry (done: 47d23e7); deploy `web` and `model` on big. nano's space needs nothing: `memorySpaceLimits` and the matching change in `rust/forum-space/src/main.rs` act only on a space in memory (`FORUM_MEM`), and nano runs its store on disk with the 256 MiB limit since c64180b.
4. On big: a task with 24 pictures, a damaged file (moved aside by hand) reported as missing, healed by a retry.

**Done when** the four steps pass and the pilot plan's step 4 and its *Integration acceptance* say "on big".

### F2. Pictures on request (`VIEW`)

**State (2026-12-06):** built as described below, tested (`tests/view.test.ts`, the picture, MCP, page and help
suites, encrypted mode), committed in d81c204, on big since 2026-12-06 07:07 UTC (`web`, `agents`, `model`), the follow-up 99c24ec since 07:42 UTC (and the `checker` on nano). The run on big (room `viewtest-1206`, kept): 30 drawn light-curve sheets with neutral names, two with dips every 4 days (one with alternating depths), three at 3, 6 and 7 days, the rest noise; three models, 150,000 tokens. Two of them asked for sheets (one 21 and 21 and 12 in three work items, one the ten it was given), and the draft named both 4-day sheets with the right depths, the equal and the unequal one, and the three other periods correctly; 154,646 tokens, $0.60, ended at the budget in the draft. The text's claim of which model inspected which sheets did not match the recorded views (the third model asked for none): the evaluator should take coverage from `views`, not from the report. Two deviations: the run view of the page does not show view
steps (it shows no reading steps either; the views are read through `forum_task_images`), and the fake models ask on
their kickoff rather than their outline (every model at the table has a kickoff). Building it found a fault of F1:
`imageRecord` checked every picture at once and failed above about 30 pictures (a connection takes 32 calls at once);
it now checks eight at a time.

Today every seeing model gets every picture of the task on every call (`server/calls.ts`, `sends`). With more than a
few pictures that costs vision tokens on every call, reaches the providers' request limits, and spreads the models'
attention over all panels at once. `VIEW` lets a task hold many pictures and gives each call only those its model
asked for, in the way `READ` already gives it the files it asked for.

#### Behaviour

- **A task's picture mode** (new field `pictures?: "inline" | "view"` on `PlanTask`):
  - `inline` — as today: every picture on every call. At most 24 pictures (`IMAGE_LIMITS.perTask`, F1's limit).
  - `view` — the prompt carries an index of the pictures (ID, name, size, the newest description if there is one); a
    model asks for pictures by answering with a first line `VIEW` and up to `VIEWING.perStep` (12) lines, each a
    picture's ID or name. From the next call on, every call of the same work item carries the pictures that item has
    viewed so far, in the order they were asked for (cumulative: what a model looked at stays in front of it while it
    reads, views more or writes, as `READ`'s text stays in "What you read so far"). At most `VIEWING.perTask` (200)
    pictures a task.
  - Default (`pictures` omitted when the task is created, since pictures are uploaded *after* `createTask`): `addImage`
    accepts up to `VIEWING.perTask` (200) pictures unless `pictures: "inline"` was explicitly set; when a run starts, an
    omitted `pictures` resolves from the task's picture count: `inline` up to 24 pictures, `view` from 25. So a task made
    on the page as today, and every task made before F2 (which has no such field), keeps working as it does now: its
    models get all its pictures. `view` below 25 pictures only when named; the page and `forum_task_create` can set
    `"inline"` or `"view"` explicitly, and the pilot names `"view"`.
- **Descriptions** (`describe?: "all" | "none"` on `PlanTask`, resolved at run start when omitted): `all` (as today), or
  `none`. When omitted in `view` mode, the run defaults to `none` above 24 pictures (`all` up to 24): the pictures'
  names and the task's sources describe them, and the cost of hundreds of describe calls is not paid. A person can still
  write a description by hand; a model that viewed a picture may be asked to describe it by the brief.
- **Limits** (`VIEWING = { steps: 3, perStep: 12, perItem: 24, perTask: 200 }` in `calls.ts`, beside `READING`): 12
  pictures a step, 24 a work item (the band of 20 plus up to 4 reference sheets), 3 view steps a work item, counted
  strictly apart from `READING.steps` and `READING.calls` (`mayRead` and `readingText` filter `!s.views`, `mayView` and
  `viewingText` filter `!!s.views`, so reading, running and viewing do not take each other's steps or call slots). A
  work item at its 24 pictures or 3 view steps gets no further `VIEW` instruction and is told to hand in its work. At 24
  pictures of at most 400 kB a call carries at most about 13 MB as base64, under the providers' request limits named in
  the pilot plan; the pilot's sheets (150–250 kB) keep it near 7 MB. A `VIEW` line that names no picture of the task is
  answered with the index's IDs. A model that cannot take pictures is told so in its prompt and gets no `VIEW`
  instruction; in `view` mode with `describe: none` it knows the pictures only by name.
- **Which calls may view**: `kickoff`, `outline`, `draft`, `revise`, `review` (which writes table B's ballots, so every
  voting model can inspect the sheets), and `turn` (those that carry pictures today); `describe` keeps its one picture;
  `pick`, `reply`, `compare` and `check` carry none.
- **Encrypted rooms**: `ReadStep` gains `blockId` in `PLAIN.ReadStep` (`server/sealed-space.ts`, beside `session`,
  `itemId`, `slot`, `ts`, as on `TaskImage` and `ImageNote`) so `imageRecord` can query `{ session, blockId }` without
  `SealedTemplate`, while `views` (which picture IDs were viewed) and `by` (the model's alias) stay sealed inside
  `_sealed`. The pictures themselves come through `imageData` as before (sealed files opened with the room's key).
- **Readback**: `forum_task_images` gains `views`: for each work item and view step, the model's alias, the step and the
  picture IDs it viewed (from the `ReadStep`s), so the pipeline records which panels each model actually looked at.
  Paged with its own cursor (`viewsCursor` / `viewsNext` alongside `cursor` / `next` for descriptions); follow-up cursor
  pages skip re-hashing all blob files on disk when `images` was already read on the first call.

#### A worked example: ranking the band

Arm C's task holds the band's 20 sheets and 2 reference sheets in `view` mode with `describe: none`; the workspace
copy holds the 20 dossiers and `band.md`, all 20 dossiers in one file (T5 writes it, at most 45 kB). FORUM's reading
budget sets that size: a `read` returns at most 400 lines or 16 kB (`SOURCE_LIMITS`), and later prompts of the item show
at most 60 kB of what was read (`READING.shownBytes`), older text being replaced by a note. At 45 kB the band is read
in three calls of one step and leaves room for the brief's other sources in what the later calls show. The model that
drafts the section with the ranking:

| Call | The model answers | Budget used |
|---|---|---|
| 1 | `READ` with `read reference/batch-3/band.md 1 300`, `… 301 300`, `… 601 300` (each part under 16 kB) | reading step 1 of 8 (3 of its 4 calls) |
| 2 | `VIEW` with the IDs of the 12 sheets it ranks highest from the numbers | view step 1 of 3, 12 pictures |
| 3 (carries 12 sheets) | `VIEW` with the other 8 band sheets and the 2 references | view step 2 of 3, 22 pictures |
| 4 (carries 22 sheets) | the section, with the ranking block | — |

Four calls, the last two with pictures; under `inline` mode the same section would carry all 22 sheets on every call
of every item of the run. The evaluator checks that every ranked candidate's sheet is among the item's `views`.

#### Code

| File | Change |
|---|---|
| `server/plantask.ts` | `pictures?: "inline" \| "view"`, `describe?: "all" \| "none"` on `PlanTask`; `planTask` checks them (omitted = resolved from count at run start) |
| `server/images.ts` | `IMAGE_LIMITS.perTask` (24) stays the explicit `inline` cap; `VIEWING = { steps: 3, perStep: 12, perItem: 24, perTask: 200 }`; `imagesOf` reads up to `VIEWING.perTask + 4`; `addImage` caps at 24 only when `task.pictures === "inline"`, else 200 |
| `server/sealed-space.ts` | add `"blockId"` to `PLAIN.ReadStep` so `ReadStep`s of a task can be queried in encrypted rooms while `views` and `by` stay sealed |
| `server/calls.ts` | `readSteps` limit raised to `READING.steps + VIEWING.steps + 8`; `mayRead` and `readingText` ignore view steps (`!s.views`); `mayView` and `viewingText(views, steps, mayView)` list the index, viewed IDs and `VIEW` instruction; `parseViews(text, views)` beside `parseReads`; in `view` mode `images` are the item's cumulative viewed pictures up to `VIEWING.perItem`; `inline` unchanged |
| `server/run.ts` | in `work` (`parseRun`, `parseReads`, then `parseViews`): a `VIEW` answer writes a `ReadStep` with `blockId`, `by` (alias), `views: string[]` and `requests: ["view <id>", …]`, books usage, and loops; `reading` is true when `view` mode has pictures even without text sources |
| `server/run.ts` (describe) | resolve effective `pictures` and `describe` from picture count when omitted; skip `describe` items when effective `describe` is `none` |
| `server/hub.ts` | `createTask` takes `pictures` and `describe`; raise `#allow(s, "image", 240)` so 200-sheet batch uploads pass the 1-minute window; `imageRecord` adds `views` from the task's `ReadStep`s (skipping blob re-hashing on follow-up cursor pages) |
| `server/forum-tools.ts` | `forum_task_create`: `pictures`, `describe`; `forum_task_images`: `views` paged via `viewsCursor` / `viewsNext` |
| `client/forum/` | `TaskForm.tsx` and `RoomPlace.tsx`: `pictures` and `describe` controls (`controls.tsx` wrappers with label and tip) and slice cap `200` unless `inline` (`24`); run view shows `"M2 viewed 3 pictures"` with their names |
| `client/help/articles.ts` | "Pictures for the models": the two modes, `VIEW`, the costs; German and English; then help-site's corpus |
| `README.md` | changelog; the limits |

#### Tests

- **Unit** (`tests/calls.test.ts` or a new `tests/view.test.ts`): `parseViews` takes IDs and names, ignores unknown
  lines, stops at `perStep`; `viewingText` lists the index and the steps left; a model that cannot see gets no
  instruction.
- **Runs with the fake models** (`tests/fakes.ts` learns `VIEW`): a task of 60 pictures in `view` mode; a fake model
  views 3 on its outline call; the model process's log shows that call carried exactly those 3 and the call before
  none; `describe: none` makes no describe call; the steps budget holds (a model that keeps viewing is told to hand
  in); `inline` mode behaves as before (the existing picture tests unchanged).
- **MCP** (`tests/mcp.test.ts`): `forum_task_create` with `pictures: "view"`, 30 pictures added, `forum_task_images`
  pages pictures, descriptions and views.
- **Encrypted** (`test:encrypted` and `rooms-crypt`): a view in an encrypted room; the raw space holds no picture ID in
  plain text beyond the readable fields the sealing allows.
- **Limits**: 200 pictures accepted in `view` mode, the 201st refused; 25 refused in `inline` mode.
- **On big**, after deploy: a task of 50 sheets in `view` mode, one short run with three seeing models; the run's steps
  show views; the cost of the run is compared with the same task in `inline` mode with 12 sheets.

**Done when** the tests pass on both space servers and in encrypted mode, big runs it, and the help, the changelog and
the pilot plan describe it.

#### What it changes in the pilot

- Plot sheets are **one signal a picture** (1568 × 780), not two stacked: the 20-signal band is 20 pictures, and
  visual reference cases join as pictures of their own.
- Arm C's tasks are created in `view` mode with `describe: none`; the brief tells the models to view the sheets of the
  candidates they rank and compare, and the evaluator records which sheets each model viewed (`views`).
- The preregistered comparison is unchanged (the band of ranks 11–30). Widening arm C to the whole pool is a separate
  preregistered experiment after T9, not a change of T9.
- The pilot plan's section *On-demand picture inspection at scale* becomes the description of what exists, and its
  steps 4 and 6 name `view` mode and `views`.

### F3. Rooms over MCP, and the outline

The pilot needs eight batch rooms plus spares, each with research off and the person's wait at 0. Today rooms and
their settings are made on the page.

- `forum_room_create` (scope `forum:write`): a room with its name; the caller becomes its owner; the same limits as
  the page (at most 20 rooms a person).
- `forum_room_settings` (scope `forum:write`, owner only): web research on or off, `personWaitS`, `saveOnAccept` (off
  in batch rooms so `forum_accept` never races step 6's `files_write`), the default models and way; the same checks as
  the page (`server/settings.ts`).
- `forum_room` (scope `forum:read`): gains `link` (the linked `read` and `project` workspace folders, or `null`) and
  `defaults` (the room's settings) so T8's preflight can verify both before creating a task.
- `forum_task_create` gains `outline` (the headings, checked by `planTask` as today).
- Linking a room to FILES stays on the page: it grants a room's agent access to a person's folders, which the person
  decides there.

Tests in `tests/mcp.test.ts` (owner, member, viewer, read-only connection, limits), changelog, MCP plan note.
**Done when** the orchestrator (T8) can prepare a room except its link without the page.

State (2026-12-06): built as specified; `forum_room_settings` merges the given fields over the room's defaults (an
empty `models` list removes them), `forum_room_create` returns an owned room again with `existed: true` so a
re-run of T8's preparation is harmless. Held by `tests/mcp.test.ts` ("rooms over MCP").

## 3. transitsieve

### T0. Repository and environment

- Repository `transitsieve` beside phi-spaces (GitHub and knot like phi-spaces). MIT licence like forumsky.
- Python 3.13, managed with `uv`; `pyproject.toml` and `uv.lock` committed. Dependencies (to be confirmed once when the
  repository is created): `numpy`, `scipy`, `astropy`, `astroquery`, `lightkurve`, `wotan`, `matplotlib`, `pillow`,
  `httpx`, `pytest`. No dependency beyond these without asking. (Arm B's Node bridge to pi-ai, agreed on 2026-12-16,
  was removed the same day: arm B calls its model through FORUM, T7.)
- The numeric backend is pinned too: `numpy`'s wheel and its OpenBLAS version are recorded by `transitsieve env` into
  every manifest; CI runs on the same image as the pilot host.
- Layout:

```
transitsieve/
  pyproject.toml  uv.lock  README.md  LICENSE
  src/transitsieve/
    archive/      MAST queries, wget-script slicing, cache, manifest
    analysis/     preprocessing, detrending, BLS sieve, measurements
    controls/     inversion, scrambling, injections
    records/      the JSON Lines store, keys, digests, replay
    dossier/      Markdown template, plot sheets, leakage checks
    evaluate/     matching, recovery, intervals, review yield, ledger
    arms/         arm A (score), arm B (groups, merge, its model through FORUM)
    forum/        MCP client for FORUM and FILES, OAuth, tool calls
    batch/        the orchestrator: journal, steps 1–7 of the pilot plan
    cli.py        `transitsieve <command>`
  config/         method versions (TOML), price tables, the secret file's template
  preregistrations/<phase>/<date>.md
  tests/          unit, golden fixtures, replay
```

- CLI commands, one per stage: `env`, `fetch`, `analyse`, `controls`, `dossiers`, `evaluate`, `rank-a`, `rank-b`,
  `batch run|resume|status`, `replay`.
- **Done when** `uv sync --locked` and `pytest` pass in CI on an empty suite, and `transitsieve env` prints the pinned
  versions.

State (2026-12-06): done in transitsieve a7526b5 (github.com/jeamy/transitsieve, pushed to knot as well). Python
3.13.18 through uv 0.13.13, 86 packages locked (numpy 2.5.5, scipy 1.18.1, astropy 8.0.3, astroquery 0.4.12,
lightkurve 2.6.0, wotan 2.1.1, matplotlib 3.11.2, pillow 13.0.0, httpx 0.29.0; pytest 9.2.0 in the dev group).
`transitsieve env` records Python, every direct dependency, numpy's and scipy's wheel tags and their OpenBLAS
(numpy 0.3.34, scipy 0.3.31.dev: two OpenBLAS builds in one process) with the kernel each chose for the CPU at run
time, and the SHA-256 of `uv.lock`. CI runs on GitHub Actions (`ubuntu-24.04`) with a test of `env` instead of an
empty suite. Still open: the pilot host's image for CI, chosen with the host before T2's CPU measurement.

### T1. Archive worker (`archive/`)

- **Target lists**: DR25 stellar table and KOI table from the NASA Exoplanet Archive (TAP), the INJ1/INJ2/INJ3 tables
  (`kplr_dr25_inj*_plti.txt`), the Villanova eclipsing-binary catalogue; each fetched once into `cache/catalogs/`
  with URL, date and SHA-256 in the manifest.
- **Light curves**: DR25 long-cadence files through MAST (`astroquery.mast` / `lightkurve.search_lightcurve` with the
  DR25 product filter), per star into `cache/lc/<kic>/`.
- **Injected curves**: the NASA wget scripts for INJ1–INJ3 are downloaded (585, 139 and 39 MB: one line per star and quarter), parsed, and only the lines of
  the sampled stars are run; at most 4 in parallel, as NASA asks. The 40-star test decides whether this works; if not,
  T3's local injections take over (the pilot plan's fallback).
- **Manifest** (`records/`): one record per file: source URL, product, version, bytes, SHA-256, fetch time. A file is
  written to a temporary name and renamed after its checksum matches; a restart resumes from the manifest and
  re-verifies before reuse. Byte and file limits per run (`--max-gb`, `--max-files`); truncated sets are recorded.
- **Tests**: a fake MAST server (recorded responses) for the unit tests; the 40-star download against the real archive
  as the milestone's acceptance, killed once in the middle and resumed.
- **Done when** the 40 stars (one confirmed planet, one eclipsing binary, one injected signal, one quiet star, the rest
  stratified) are cached, verified and listed in the manifest after a forced restart.

State (2026-12-06): done in transitsieve ddf5811…e13c872. The sources were looked up, not remembered: TAP
`Q1_Q17_DR25_KOI` (8,054 rows) and `Q1_Q17_DR25_KS` (200,038; `st_quarters` counts Q1–Q17), the `plti` tables (INJ1
146,294 rows, INJ2 33,978, INJ3 19,712: two rows for each of its 9,856 stars), the three wget scripts (2,131,091,
506,647 and 140,966 lines), MAST's listings, and the Villanova catalogue (third revision 2019-08-08, 2,920 rows; a
Django form with a CSRF token). The 40 stars are drawn by the stream `sample-40` from the master seed in
`config/sample-40.toml` into the development split (`SplitAssignment`), their strata in the sealed ledger: the four
anchors, INJ1 10, confirmed 2, INJ2 2, INJ3 4, field 18 (the pilot's fractions without the reserve). The run planned
944 files (665 DR25 long-cadence files, 14 to 18 quarters a star, and 279 injected ones), was killed with SIGKILL
after 151, and resumed: 151 reused after re-verification, 793 fetched, 300 MB; `fetch verify` passes all 993 records.
Found on the way: the TAP server gzips its CSV unless asked for `identity`; in MAST's DR25 files the LIGHTCURVE and
APERTURE headers carry CHECKSUM without DATASUM and fail in astropy in all 665 files (the primary passes; the injected
files pass in every HDU), so the primary checksum is required and the others recorded, integrity resting on length
and SHA-256; and astropy's checksum warnings crossed the four download threads (`catch_warnings` is process-wide),
so the checks ask each HDU directly. Twelve light-curve records written before that fix were taken out of the store
by hand with their files (a copy and the note in `cache/logs/`) and fetched again. The sealed ledger also holds
`HostRows`, every KOI, EB and INJ row on each sampled star (INJ3's two rows per star are the primary and secondary
eclipse of one period); 4 of the 17 injection hosts carry a real KOI or EB, which T6 separates from the injected train
by period and epoch, as the pilot plan asks. The acceptance is `scripts/t1-kill-resume.sh` (ab0e55f). For T2: 10 of
the 40 stars come with a Q0 file, which the search leaves out (the DR25 runs and the SCR orders use Q1–Q17).

### T2. Analysis worker (`analysis/`)

Following the pilot plan, *Responsibilities and flow*, step 2:

- **Reading**: `PDCSAP_FLUX` (primary), `SAP_FLUX`, errors, `CROWDSAP`, `FLFRCSAP`, `MOM_CENTR1/2`, quality flags;
  quality cuts recorded per star.
- **Preprocessing**: per-quarter normalization, upward-only sigma clipping, gap masks; quarters joined for the search.
- **Detrending**: median filter, Savitzky–Golay, `wotan` biweight; window at least 3 · D_max (≥ 2 d for Kepler); the
  choice and its parameters are part of the method version (TOML in `config/`).
- **Search**: BLS over a grid uniform in f^(1/3) (Ofir 2014) with oversampling 3, periods 0.5–100 d, durations
  1–15 h on a logarithmic grid, limited per period by 2 · D_circ from the stellar table (fallback: the full set);
  iterative sieve: mask the found transits with a half-duration buffer, search again, up to K_max = 5; harmonics
  (P, 2P, P/2, 3P, P/3) sharing epochs merged.
- **SDE** computed from the BLS power over the grid: (P_peak − mean P) / std P.
- **Measurements** per signal: period, epoch, duration, depth with errors, event count, single events, odd/even depths
  and Δ/σ_Δ (two-sided), secondary eclipse, crowding, centroid offset and its significance in arcseconds.
- **Performance**: the grid's CPU time per star measured on the 40 stars (single core and the host's cores); if it
  exceeds the budget the method version names, the grid's oversampling or period range is changed before T6, not
  after.
- **Tests**: golden output on a frozen fixture (three injected signals in a real quiet star, the expected periods and
  depths with tolerances); harmonic merging; the odd/even test on a synthetic eclipsing binary in both phases.
- **Done when** the golden test passes, the 40 stars are analysed, and the CPU time is recorded in the method version.

State (2026-12-06): done in transitsieve 2d86679 and 2374433 with method version `kepler-1`
(`config/method-kepler-1.toml`; `kepler-0` kept as history). Decided with the user, against the text above: the period
grid is logarithmic with a fixed D_min of 1 h (df = D_min · f / (OS · T), 556,762 periods for a 4-year span; Ofir's
f^(1/3) grid saves periods only with a floor growing like P^(1/3), which misses short transits), and the duration
ceiling is 2 · D_circ with no 15 h cap (15 h only where the stellar table has no radius or mass), at most a quarter of
the period. kepler-1 adds a repeat rule to the sieve: a peak within the harmonic tolerance of a period already found is
masked and kept as that candidate's alias without taking a K_max slot, up to 10 passes (kepler-0 lost the planet
anchor to a systematic near 13.03 d found in four passes). The golden test (Q15 of the quiet anchor with three
injected trapezoids, output frozen to 6 digits) passes in CI.

All 57 tasks (40 DR25 curves, 11 INJ1, 2 INJ2, 4 INJ3) are analysed, written as `QualityCut`, `Signal` and
`StarAnalysis` records. The first run failed three tasks: the masks of a binary at 2.24 d (four passes of 6–12 h
durations on a subgiant) took every cadence, and a secondary eclipse with no cadence at phase 0.5 had an infinite error;
the sieve now stops when nothing is left and such values are null. The rerun wrote the same records for a finished
task (the replay check) and the failed task's partial ones. The cost is the record `MethodCost` `kepler-1/sample-40`:
105,434 CPU s for the 57 tasks on one core each, median 1,823 s (30 min) per light curve, maximum 4,429 s; the BLS takes
99.8 % of it; wall time 10,399 s on 15 cores plus a rerun of 2,419 s. At that rate a sample of thousands of stars
with its controls needs days on this machine: the oversampling, the period range or D_min are reconsidered before T6,
as the risk table says. The pilot host's own CPU is still unmeasured.

Recovery, by the operator's script `scripts/t2-recovery.py` against the sealed ledger (not part of any dossier): 15 of
23 known trains found at their period and epoch, or at half or twice it. Found: both confirmed KOIs (8678594's 133 d
planet only at P/2, the grid ends at 100 d), the binary's KOI, the INJ1 anchor at 26.32 d, 6 of 10 other INJ1 trains,
both INJ2 trains (one DR25 missed), 3 of 4 INJ3 trains. Missed: the three INJ1 trains with expected MES under 8, which
DR25 missed as well; two INJ1 trains (MES 13.7 and 15.5) on stars whose variability at 0.97 d and 1.59 d fills all five
slots in DR25 and INJ1 alike (the detrending, not the sieve); the INJ3 train at 91.4 d on that 2.24 d binary; and the
planet anchor (0.85 d, 124 ppm): a systematic at 13.03 and 13.08 d, 0.37 % apart and so two candidates under the
0.2 % tolerance, and long-period peaks at 92 and 65 d (SDE 8–10) rank above it. These are the inputs of a kepler-2
before T6 (a power spectrum normalized against its trend over the period, a stronger filter for short-period
variability, a wider repeat tolerance), not changes to kepler-1.

Kepler-2 (2026-12-07, transitsieve f5eb4d9 with c2b6e9b; `config/method-kepler-2.toml`): the power spectrum normalized
per block of 10,000 periods (median and MAD, SDE from the normalized spectrum, the raw one kept as `sde_raw`), a 0.5 %
repeat tolerance and guarded removal of periodic variability (a sinusoid with harmonics per quarter, subtracted only
where it beats the best box at P and 2P). All 57 tasks: 126,227 CPU s, median 2,255 s a light curve (kepler-1: 1,823 s),
at most 3,996 s; the search 99.6 %. Recovery 17 of 23 (kepler-1: 15): new are the planet anchor at 0.85 d (#1, 97 ppm)
and the INJ1 train on the star rotating at 0.97 d (#1, 95 ppm); the INJ1 anchor moved from #2 to #1. The INJ2 train of
10921183 is found only at P/2 (half depth, odd/even 24.9 σ), where kepler-1 had it at P. Still missed: the three INJ1
trains under MES 8, the INJ1 train on the star varying at 1.59 d (the box guard leaves that variability in), the INJ2
train of 10978008 (kepler-1 missed it too) and the INJ3 train on the 2.24 d binary. Almost every curve now fills its
five slots (268 signals, median SDE 9.3): on the normalized spectrum noise reaches SDE 8–10, so the threshold of 7 is
calibrated on the T3 controls before T6. One task (6761307) failed at first: a later signal's mask covered every
transit of an earlier one, which `measure` now measures as the sieve saw it (`masked_by_later`; c2b6e9b). A check of
twice the period where odd and even differ would be a kepler-3, left to the user with the calibration.

Kepler-3 (2026-12-07, transitsieve 069eb6e and bc03f5c; `config/method-kepler-3.toml`) changes only the grid's cost,
as chosen with the user on `scripts/grid-compare.py`:
- the period oversampling goes from 3 to 2;
- astropy's phase bins per shortest duration go from 10 to 5, now the method field `grid.bls_oversample` (where it is
  absent, astropy's 10 applies, so kepler-1 and kepler-2 are unchanged);
- the normalization block goes to 6,667 periods.

On eight curves, every train a coarser grid could lose stays its pass's peak:
- the planet anchor;
- the weak INJ1 trains;
- the INJ1 anchor;
- one INJ3 train;
- the 15 d planet.

kepler-2's configuration in the script reproduces its records exactly. All 57 tasks:
- median 1,153 CPU s a light curve, about half of kepler-2's;
- the same 17 of 23 trains, each at the same pass and period ratio;
- 270 signals.

The 80 controls (T3) cost a median of 993 CPU s each, and 13,594 s of wall time on 8 cores.

Calibration on the controls:
- Every control has a detection at SDE 8, 48 of 80 at 10, 24 at 12, 16 at 15 and 11 at 20.
- The recovered trains reach SDE 11.2 (10921183's INJ2 train at P/2), 15.5 (the INJ1 anchor), 19.2, and above.
- So a threshold of 10 keeps every recovered train, and 12 loses the P/2 detection.
- The control detections that remain at high SDE are mostly short-period variability: 209 of the 385 have P < 3 d.
  - Inversion keeps a rotation or pulsation signal as dips (SDE 45–75 at 0.86–1.7 d).
  - Scrambling keeps an eclipse train within its quarters.
  - No threshold separates these false alarms from weak planets. A variability veto, or the reviewers, has to do it.
- At a threshold of 10, the passes fall to 42 % of those at 7.

In one control (4050047 scr3), the masks of a 0.51 d signal left blocks of constant power. The normalization then
divided by a zero MAD and the sieve stopped on a NaN level. That is the stop for masks that took every cadence,
reached by another path; since kepler-4 the sieve stops on it explicitly, with the same records.

**kepler-4** is kepler-3 with the SDE threshold 10 (2026-12-07, chosen with the user). Measured on all 57 tasks and
the 80 controls:
- Every signal of all 137 curves equals kepler-3's signals before the first pass whose peak falls below 10: period,
  epoch, duration, SDE and pass. The pass counts differ only where kepler-3 rejected peaks above 7 without a signal
  (7826620 inv: kepler-4 stops at pass 6, kepler-3 found its next signal at pass 9).
- The same 17 of 23 trains with the loose rule; 66 signals instead of 270.
- Passes: 131 instead of 289 on the tasks, 164 instead of 411 on the controls, together 42 %.
- Median CPU a light curve: 504 s (kepler-3: 1,137 s); a control 318 s (993 s). Wall time on 8 cores: 5,706 s for
  the tasks, 8,144 s for the controls.
- Controls with a detection: 36 of 80, with 74 signals. The estimate from kepler-3's records was 48: there a control
  could reach a signal above 10 at a later pass, behind a pass below 10 that kepler-4 stops on.
- 66 dossiers in 64 s.

For later (the user, 2026-12-07): kepler-3's `bls_oversample = 5` gives 12-minute phase bins for a D_min of 1 h. For TESS
2-minute data with a D_min of 0.5 h (phase 3), the same value gives 6-minute bins, which is 3 cadences. Check this once
before tess-1.

### T3. Controls and injections (`controls/`)

- **Inversion**: each quarter normalized to 0, multiplied by −1 (KSCI-19114-002, 2.3).
- **Scrambling**: SCR1 (Q13–16, Q9–12, Q5–8, Q1–4, Q17), SCR2 (Q1–4, Q13–16, Q9–12, Q5–8, Q17), SCR3 (Q16 … Q1, Q17),
  timestamps of whole quarters swapped after normalization (KSCI-19114-002, 2.4); a moved quarter takes the time span
  of its new position and keeps its cadence spacing.
- **Local injections** (fallback for INJ1 if the wget slicing fails): limb-darkened transit profiles (Mandel–Agol, via
  `batman` only if asked; otherwise a quadratic-limb-darkening model in `numpy`) injected into ordinary DR25 fluxes
  before preprocessing; parameters into the sealed ledger.
- Seeds derived from the master seed through named streams (`records/`), each recorded.
- **Tests**: one star per scrambling order checked against the quarter sequence; inversion round-trips; an injected
  transit is found by T2 at its period.
- **Done when** the tests pass and the controls for the 40 stars are generated and listed.

State (2026-12-06): done in transitsieve cec38cc, fixed in 15325ee. KSCI-19114-002 itself places the inversion later than the first bullet
above: the light curve is inverted "after each light curve was detrended and normalized to a baseline flux of 0.0",
immediately before the search. The analysis inverts right after the detrending (2 − the detrended flux, after the
upward clipping), so a flare clipped as an outlier does not come back as a dip; the biweight commutes with the
inversion, the clipping does not. Since transitsieve 15325ee the inversion comes before kepler-2's variability step,
not after it: the step's box guard sees only dips, so it protects the inverted series' dips as it does an ordinary
curve's; the normalized PDCSAP and SAP series are mirrored as well, so the raw and detrended panels of a dossier agree
in sign (`prepare_series`, shared with T5). Kepler-1 has no variability step, so for it nothing moves; ordinary
analyses are unchanged by the fix (the golden tests of both method versions pass). Scrambling runs after the per-quarter normalization as the document says: the k-th
quarter of the order takes the k-th of the star's own quarter positions, keeps its own cadence spacing and starts after
the block before it plus the star's own gap at that position (the span stays the same, no blocks overlap); a quarter
the star lacks drops out of order and positions alike. Each star gets an inverted control and one scrambled control,
its order drawn from the seed stream `scramble/<kic>`; `transitsieve controls` lists them as `ControlItem` records
(80: 40 `inv`, 14 `scr1`, 15 `scr2`, 11 `scr3`) with the source files by SHA-256, and `analyse --controls` runs them
(the curves are made inside the analysis, not stored). One real star per order was checked against the quarter
sequence, its cadence spacing and its span (1,459.49 d each; `cache/logs/t3-real-scramble-check.txt`), the same for
synthetic quarters in the tests, with a missing quarter as well. The local injection (small-planet quadratic limb
darkening, supersampled over the long cadence) is found by kepler-2 at its period in the golden curve, and the inverted
golden curve shows none of its three transits. Since INJ1 was fetched, no local cohort is made for the 40 stars.
The controls are not analysed yet: they are the data for the SDE threshold (provisional at 7, which a quiet star's
noise already reaches) and wait for the method version chosen after kepler-2's run.

### T4. Records (`records/`)

- Until the bridge (T11) exists: append-only JSON Lines files, one per record type (`MethodVersion`, `ManifestItem`,
  `Signal`, `Dossier`, `Ranking`, `LedgerEntry`, `JournalStep`, `CaseOutcome`, …), each record with its logical key,
  schema version, provenance and SHA-256 of its payload; writes take an exclusive file lock (`fcntl.flock`) and `fsync`
  so parallel workers (such as T1's four concurrent downloads) never interleave lines, and active-pointer swaps happen
  atomically under the same lock; a second write of the same key with the same digest is a no-op, with another digest
  an error.
- The **sealed ledger** (identities, labels, injection parameters, pseudonym map) in a directory of its own, mode 700,
  never read by the dossier writer or the orchestrator's FORUM path; a test asserts the import graph.
- The **journal** of a batch: one record per step with its intent before an external call and its outcome after; a
  restart resumes at the first step without an outcome.
- **Tests**: duplicate writes, digest conflict, a journal cut after each step resumes correctly.
- **Done when** the tests pass and T1–T3 write their records through it.

State (2026-12-06): built in transitsieve 4b20928 (`records/`: the store, the journal, the sealed ledger, named seed
streams), tested with six processes racing one key and a cut after every journal write; T1 writes its manifest,
sample, split and labels through it. T2 and T3 still to come.

### T5. Dossiers and plot sheets (`dossier/`)

- **Band file**: for arm C, `band.md` with the 20 band dossiers concatenated in rank order of arm B, so one reading step
  covers them (F2's worked example); recorded in the batch manifest with its SHA-256. Blocking checks: at most 45 kB
  and 900 lines, and no stretch of 300 lines over 16 kB, so three `read` calls cover it and later prompts can still show
  it whole (FORUM's `SOURCE_LIMITS`: 400 lines or 16 kB a read; `READING.shownBytes`: 60 kB shown); far below the 200 kB
  above which a copied text file loses its text (`filesLimits().fileText`).
- **Dossier budget**: at most 2 kB and 45 lines a dossier, enforced by the template's tests, so the band stays within
  its limits; what does not fit (long alternative lists, all single events) goes to the plot sheet or is left out and
  counted in the manifest.
- **Dossier**: one Markdown file per signal from a frozen template: pseudonymous ID, measurements with units, odd/even,
  secondary, crowding, centroid, quality cuts, alternatives; no identifier, coordinate, mission, epoch or cadence.
  UTF-8 with LF, no BOM, no character outside the BMP (not needed since 2026-12-05, kept as a safe default).
- **Plot sheet**: one signal per picture (F2), 1568 × 780, panels raw, detrended, phase fold (phase or hours from
  mid-transit), odd/even, secondary, single events; one Matplotlib style file; JPEG at quality chosen so a sheet is at
  most 400 kB (measured; target 150–250 kB); written by Pillow without metadata.
- **Leakage checks** (blocking): no KIC/KOI/TIC/Kepler/TESS/Gaia string or coordinate pattern in a dossier; no
  metadata segment in a JPEG (FORUM refuses those too); the pseudonym map not reachable from this package.
- **Tests**: the checks on crafted bad dossiers and JPEGs; a sheet's size under the limit for the 40 stars.
- **Done when** dossiers and sheets for the 40 stars pass every check.

State (2026-12-07): done in transitsieve ffa896a and f46d6dd. Under template 0f5b80c54dd3 every dossier and sheet
passes every check: kepler-1 107 on the 41 light curves with a signal, kepler-2 268 on 56
(`cache/dossiers/<method>/sample-40/0f5b80c54dd3/`; at most 1,345 bytes a dossier, sheets median 239 kB and at most
250 kB, JPEG quality 60 or more). The check refused two kepler-2 dossiers of the template before: a centroid shift of
0.000093 arcsec written out as a run of digits; shifts are now in milliarcseconds and numbers under 0.001 written as
"< 0.001". Decisions made while building it:
- **Pseudonyms per star and variant** (the user's decision, 2026-12-06): every light curve, the ordinary one and each
  injected one, gets its own ID, five consonants (no vowel, no Q, no digit) from the stream
  `pseudonym/<batch>/<kic>/<variant>`; a signal is `<ID>-<n>`, n its rank in the sieve. A shared star ID would show a
  reviewer the same noise with one more dip. The map goes only to the sealed ledger (`Pseudonym` `<batch>/<ID>`); the
  public `Dossier` record is keyed by method, batch, template (the first 12 hex digits of its SHA-256, so a changed
  template is a new version beside the old one, files as well) and pseudonym and holds digests, sizes, JPEG quality, the method's
  and the template's SHA-256, no star and no signal key. `dossier/` imports nothing else of transitsieve (a test), so
  the import-graph guard holds by construction; `blinding/`, outside it, is the one place that knows both.
- **A whitelist, not a filter**: the template takes a `Facts` record copied field by field from the `Signal`; the
  reference epoch, the single events' absolute times, the sieve pass, the BLS power and the detector's column names
  never reach it. Numbers are rounded and grouped by thousands, so the check against runs of six digits (a catalogue
  number) is exact; the run also checks that the star's own number is in neither file.
- **Alternatives are facts, not a verdict**: the sieve's period aliases of the signal and the other signals of the same
  light curve with their period ratios. Odd/even and secondary stay numbers; a rule that turns them into a flag is
  the pilot plan's example of a method change and waits for it.
- **Leakage checks** beyond the list above: time scales (BJD, BKJD, BTJD, MJD), segment words and labels (quarter,
  sector, Q7), cadence (also "29.4 min"), the detector's column names (PDCSAP, SAP, CROWDSAP, FLFRCSAP, MOM_CENTR), the
  experiment's own words (injected, inverted, scrambled, control, ledger), coordinate patterns; quality cuts appear as
  counts only. A sheet's JPEG may carry no application segment but JFIF (FORUM also allows a colour profile), no
  comment, baseline coding, exactly 1568 × 780.
- **Sheet**: six panels (light curve before detrending with its trend, detrended with the signal's points marked, phase
  fold, odd, even, half a period later) and the depth of each single transit against its number, numbered so odd and
  even keep the parity of their panels. Times are days from the first point or hours from mid-transit. One style
  file, matplotlib's Agg and DejaVu Sans, Pillow with 4:4:4 chroma; the quality is the highest of 90 to 50 that brings
  the sheet under 250 kB (else 400 kB); the same arrays give the same bytes (a test). Rendering re-reads the light
  curve and prepares it as the analysis did (`prepare_series`), held against the clipped-point count of its
  `QualityCut`, and is refused unless every task of the sample was analysed by the same method file.
- **Band file**: `band.md` from the dossiers in a given order, refused on any of the three limits or a leak; tested
  with 20 synthetic dossiers, since arm B's order comes with T7.

### T6. Evaluator and the Phase 1 exit (`evaluate/`)

- Matching signal to reference event train by period and epoch; strict recovery (midpoints within half a duration over
  the span); aliases reported apart; eligibility (≥ 3 events, expected SNR ≥ 10 from the injection, independent of the
  search).
- Clopper–Pearson and Wilson intervals; the DR25 pipeline's recovery for the same sample recomputed from the INJ1 table
  (`Expected_MES`, `N_Transit`, `Recovered`) and reported beside the pilot's.
- Splits by star (60/20/20); before freezing the `MethodVersion` for sealed evaluation, run the pilot plan's *Code
  review before freeze* in a dedicated FORUM review room (recording assent against the version's commit hash and
  reproducibility suite); the sealed group is opened only by `evaluate --open` with that reviewed `MethodVersion` and a
  preregistration file whose hash is recorded.
- **Phase 1**: the 40-star test, then the sample sized from T2's candidates per star and T6's positives per candidate
  (pilot plan, *Sample size*), downloaded with T1, analysed, scored.
- **Done when** the Phase 1 exit of the pilot plan is met, or its miss is reported with the losses by stage.

**State (2026-12-07, transitsieve f7f58af).** `transitsieve evaluate --method …` exists:
- matching, eligibility, losses by stage and intervals;
- the guard of the sealed group;
- records keyed by the method and the evaluator's digest, the star rows in the sealed ledger.

The splits and the Phase 1 sample are still to come. A binary entry that describes a KOI's eclipses (same period or
twice it, epoch on a KOI midpoint) joins the KOI's train: one object, one train. Otherwise the one-to-one assignment
left its double unmatched (8129189).

kepler-4 on the 40 stars, strict:

| Cohort | Eligible | Strict | Loss |
|---|---|---|---|
| INJ1 | 8 of 11 | 7 (CP 0.47–1.00) | 1 search loss |
| INJ2 | 1 of 2 | 0 | 1 preprocessing loss |
| INJ3 | 4 of 4 | 2 | 1 alias at P/2, 1 search loss |
| Catalogue trains | — | 4 of 5 | 1 alias at P/2 |

- **DR25 pipeline (INJ1 rule):** 6 of 6.
- **Unmatched signals:** 51 of 66.

Against `scripts/t2-recovery.py`'s 17, two differ:
- **8129189**, the KOI and its binary entry, now one train.
- **10921183's INJ2 train**, which the loose rule found at P/2. That signal's period is 0.2 % off half the period, so it
  drifts 41 h from the reference over the span, against a tolerance of 37 h.

The second case shows an open question. That train's injected duration is 73.5 h (`i_dor` 2.8). Two other trains
(10978008 INJ2: 266 h; 9180170 INJ1: 396 h; `i_dor` 0.24 and 0.69) are unphysical, with a/R* near or below 1. No
transit search can find such long dips, and the DR25 pipeline recovered none of the three.

As the rule stands:
- the 73.5 h train is eligible, a preprocessing loss;
- the other two are ineligible only because their masks leave no noise to measure.

**The reference cut** (decided with the user, 2026-12-08, replacing a 15 h limit of the day before): a reference is
eligible only when it is physical. Its duration is at most 30 h, and where the table gives a/R*, `i_dor > 1 + i_ror`
(`eligibility.physical`). The DR25 pipeline's recovery is reported three ways:
- unfiltered;
- on the same cut. On the full INJ1 table (P < 100 d, MES ≥ 10, ≥ 3 transits) the cut gives 7,922 / 8,638 = 91.7 %,
  against 8,009 / 9,470 = 84.6 % unfiltered;
- on exactly the trains the evaluator finds eligible.

On the 40 stars only the three unphysical trains drop out. kepler-4, evaluator 2916acbdcee1:
- INJ1: 7 of 8 strict (Clopper–Pearson 0.47–1.00). On the same 8 trains the DR25 pipeline finds 6.
- INJ2: none eligible.
- INJ3: 2 of 4 strict, 1 alias at P/2.

**The Phase 1 sample** (decided with the user, 2026-12-08; `config/sample-phase1.toml`, `archive/phase1.py`,
transitsieve db6f77a):
- **5,000 stars**, the 10 % reserve included and drawn from the same strata: INJ1 25 %, confirmed planets 5 %, INJ2 5 %,
  INJ3 10 %, KOI- and EB-free field stars 30 %, inverted 7.5 %, scrambled 7.5 %. None of the 40 development stars.
- **Sizing basis** (kepler-4 on the 40 stars, one curve a star):
  - 1.05 candidates a star; the joint 95 % lower bound of the weighted sum is about 0.84.
  - The sealed group (about 900 stars) then holds about 130 candidates a batch, and about 24 reference positives a
    batch, 18 of them INJ1.
- **One curve a star.** An injection host brings only its injected curve, a control star only its control, the others
  their DR25 curve.
- **INJ1 by Expected MES and period.**
  - The MES bins (< 7.1, 7.1–10, 10–20, ≥ 20) get 15 / 15 / 50 / 20 %, with equal thirds over 0.5–10 / 10–30 /
    30–100 d inside each.
  - A short cell gives what it has, and its shortfall goes evenly to the others. MES ≥ 20 has 27 stars at P < 10 d and
    108 at 10–30 d once the physical cut and the 14-quarter rule apply.
  - Injections are drawn only when physical.
- **The split by star** inside each stratum and INJ1 cell: the reserve first, then 60 / 20 / 20 to `development`,
  `threshold` and `sealed`.
  - The split, the strata and the catalogue rows are in the sealed ledger. Public are only the stars, their products and
    their one curve variant, which the download paths show anyway.
  - `analyse --split` reads the membership in the CLI, because the analysis may not import the ledger.
- **Drawn:**
  - 2,697 development, 905 threshold, 896 sealed and 502 reserve stars.
  - Without the reserve: 4,498 curves and 74,336 files (about 26 GB), plus 2,499 MAST listings; the threshold split
    alone is 5.2 GB.
  - The reserve is about 2.9 GB, fetched only when its rule fires.
  - `fetch lc` skips the reserve and fetches the threshold split first.
- **The threshold rule**, fixed in the config before any curve of the sample is searched:
  - The threshold split runs first.
  - If kepler-4 (SDE 10) recovers at least 85 % of its eligible INJ1 trains strictly, 10 is frozen and the other splits
    run with kepler-4.
  - Otherwise the threshold split is searched again at 9.5 and 9.0, and the highest of them that reaches 85 % is taken
    (the one with the highest rate if none does) before the rest is searched.
  - `evaluate --split threshold` needs no review assent; `sealed` and `reserve` stay behind `--open`.
- **The threshold split, measured** (905 tasks: 755 curves and 150 controls; evaluator 1e621de14372). INJ1 strict on
  the 175 eligible trains, 149 needed for 85 %:

  | Method | SDE | INJ1 strict | Clopper-Pearson | Controls with a signal | Control signals |
  |---|---|---|---|---|---|
  | kepler-4 | 10 | 142/175, 81.1 % | 74.5–86.6 % | 53/150 | 87 |
  | kepler-5 | 9.5 | 145/175, 82.9 % | 76.4–88.1 % | 73/150 | 120 |
  | kepler-6 | 9.0 | 146/175, 83.4 % | 77.1–88.6 % | 101/150 | 209 |

  - None reaches 85 %. At 9.0 the losses are 11 in preprocessing (the same at every threshold), 15 in the search and
    3 aliases; DR25's own pipeline recovers 155 of the same 175.
  - **Taken: kepler-5 (9.5), against the letter of the rule** (the highest rate, 9.0). The user decided on
    2026-12-12 to stay at 9.5 when 9.0 is not sensible: 9.0 gains one train, well inside the interval, and costs
    28 more controls with a signal (101 instead of 73) and 89 more control signals.
  - The rule's miss is reported as it is. The largest lever is the 11 preprocessing losses, a new method version on
    the development split; going below 9.0 is not tried.
  - The development split runs with kepler-5, two thirds on a second machine of the user's (all its cores) and one
    third here; that machine reproduced six finished threshold tasks byte for byte (`--replay`, every record
    "exists") before it started, and its records come back through `put`, digest-checked
    (`scripts/merge-records.py`).
  - Done on 2026-12-13: the second machine ran until it was stopped, and this machine's GPU (`analyse --backend cuda`)
    ran the rest. Every merge wrote only new keys or found the same payload (`exists`), with no conflict.
- **The development split, measured** (2,697 tasks: 2,248 curves and 449 controls; kepler-5, evaluator
  6bc46423f52a):

  | Measure | Result | Clopper-Pearson |
  |---|---|---|
  | INJ1 strict | 449/514, 87.4 % | 84.2–90.1 % |
  | INJ2 strict | 99/119, 83.2 % | 75.2–89.4 % |
  | INJ3 strict | 122/236, 51.7 % (90 aliases) | 45.1–58.2 % |
  | Catalogue trains strict | 183/217 (5 aliases) | |
  | DR25's pipeline, the same INJ1 trains | 464/514, 90.3 % | 87.4–92.7 % |
  | Controls with a signal | 229/449 (424 signals) | |

  - INJ1's losses: 12 in preprocessing, 48 in the search, 5 aliases.
  - Signals: 3,505 on 2,248 curves, 2,447 of them matched to no train.
  - Half the controls carry a signal (51 %, against 49 % on the threshold split). The false-alarm rate is the open
    question before arms A and B.
  - An operator's page of the open splits (`transitsieve report`) shows each signal's plot sheet. It goes to no one
    else, never shows the sealed or reserve split, and writes nothing to the records.
- **The code review before freeze** ran in three FORUM rooms. Their records are in transitsieve's `reviews/`:
  - the first, at b29a150, ended with REQUIRED CHANGES, 12 items;
  - the second, at 53d0bbd, ended with REQUIRED CHANGES: a CUDA log from a clean tree and two hash comparisons;
  - the third, at f81893d, ended with ASSENT (table A, version 33, 2 of 3 models).

  The guard of `evaluate --open` was tightened on the way. The assent's commit must be the running build, the
  preregistration fixes the evaluator digest `3b2e054370fe`, and each closed split is opened once (`SealedOpening`).
- **The sealed split, measured once** (2026-12-15, at f81893d; 746 curves and 150 controls; kepler-5, evaluator
  3b2e054370fe; preregistration `preregistrations/phase1/2026-12-14.md`; transitsieve
  `results/phase1-sealed-kepler-5.md`):

  | Measure | Result | Clopper-Pearson |
  |---|---|---|
  | **INJ1 strict (primary)** | **152/169, 89.9 %** | **84.4–94.0 %** |
  | INJ2 strict | 34/39, 87.2 % | 72.6–95.7 % |
  | INJ3 strict | 42/81, 51.9 % (35 aliases) | 40.5–63.1 % |
  | Catalogue trains strict | 80/86 (1 alias) | |
  | DR25's pipeline, the same INJ1 trains | 153/169, 90.5 % | 85.1–94.5 % |
  | Controls with a signal | 71/150 (149 signals) | |

  - **The Phase 1 exit target (at least 80 %) is met.** The lower Clopper-Pearson bound is above 80 % too.
  - INJ1's losses: 3 in preprocessing, 13 in the search, 1 alias.
  - Derived again from the stored `EvaluationRow`s without matching, the counts and intervals are the same. The
    signal totals cannot be derived this way, because the per-curve rows are not stored.
  - The false-alarm rate (47 % of the controls carry a signal) stays the open question before arms A and B.

### T7. Arm A and arm B (`arms/`)

- **Arm A**: rank by SDE, tie-break by combined SNR; deterministic.
- **Arm B**: the model called through FORUM's model process over MCP (pilot plan, Phase 2; changed 2026-12-16, first
  from one `httpx` client per provider to a pi-ai bridge in transitsieve, then, since the person must choose the access
  on a page and not in a terminal, to FORUM), so arm B and arm C reach their models through the same layer and the
  same access:
  - FORUM's tools for single calls (codemode-forum, 7214c2d): `forum_model_info` (whether the signed-in person may call
    the model, pictures or not, the blended list price, whether the access is a subscription's sign-in),
    `forum_model_call` (one prompt, at most 42 pictures of a task in their order, at most 8,000 answer tokens, the
    caller's call id: the same id again starts nothing new and is paid once) and `forum_model_result` (the answer,
    kept three days); FORUM books every call's worst case against the connection's daily cap before it is sent;
  - `arms/forum_model.py` puts the call's sheets into arm B's task in the room the run file names (content-derived
    picture IDs, read back, the batch's helper `forum/pictures.py`), marks the place of every picture in the prompt
    (FORUM sends the text first and the pictures after it) and polls the answer; a refusal before the start books
    nothing, a call started without an answer is booked at its worst case;
  - the pool is the batch's dossiers or a seeded sample of at most 198 (`arm-b/<run>/pool`), since a task holds 200
    pictures and the two anchors take two;
  - groups of 20 candidates plus 2 anchors (22 sheets as single pictures since F2), a calibrated score per candidate,
    then one merge pass over the top slice; every call's id derives from the run, the group and the attempt, so a
    resume fetches an answer FORUM already holds and books it once;
  - **the access**: the person signs in to FORUM once (`transitsieve forum sign-in forum`); an administrator's calls
    take the installation's providers, anyone else's their own key (FORUM's settings, *My model access*).
    transitsieve holds no provider credential and never reads FORUM's store; every call carries the tag `arm-b` in
    the ledger;
  - **a subscription's sign-in is allowed** (decided 2026-12-16) where an administrator chose one for the
    installation: FORUM's providers page says at the choice what it means (its calls are not billed per token, the
    costs shown are list prices no bill shows, its limits and terms apply), `rank-b --estimate` and the run say it
    again before the first call, and the run's plan records the kind of access, so a resume on another kind stops.
- **Ledger**: one record per call, keyed by its call id: provider, model, tokens in/out/images as FORUM's model process
  reports them, the price frozen at the run's first start (a price table the run file names, with source and date,
  held at that start to FORUM's blended list price of the model), FORUM's own cost beside it, the tag, `subscription`
  where the access is one; a cap checked before each call, and FORUM's daily cap of the connection beside it in the
  estimate; reconciliation against the provider's usage export at the end of a phase.
- **Tests**: the group/merge logic, the sample, the call ids, the resume that books an answer once, the cap with a fake
  model; the FORUM model against a fake FORUM over MCP (the task, the pictures, the marks of their places, a lost
  reply to the start); a whole run against a local FORUM with its fake models (`tests/test_batch_live.py`, opt-in,
  `codemode-forum/tests/transit-harness.ts`).
- **Done when** both arms rank a development batch and arm B's ledger matches the provider's usage within the
  variance the pilot plan allows (on a subscription's sign-in, where no usage export exists: the ledger beside FORUM's
  own cost of each call, and the run named slot-accounted).
- **First development run** (2026-12-17, `config/arm-b-dev-k5-1.toml`, transitsieve 65bc43c):
  FORUM on big at 1e87d51, Claude Haiku 5.5 on the installation's API key (no subscription), kepler-5's `dev-k5`
  (3,505 dossiers), a sample of 198, 10 groups and the merge. Anchors from the 40-star sample, rendered with kepler-5,
  their stars outside the phase-1 sample: high a confirmed planet of the `confirmed` stratum (`anchors-k5b` NFBLH-1,
  5.13 d, 722 ppm, SDE 121), chosen over the T1 planet anchor (0.85 d, about 90 ppm, hardly visible on its sheet);
  low the T1 eclipsing binary (`anchors-k5` TGRPP-1). The first start stopped in group 0: Haiku's scores were clear
  and distinct, its ranks had gaps and doubles in both attempts; the rank in a group now follows the scores (then the
  model's rank, then the pseudonym), and the run resumed under the same plan. Result: the `Ranking`
  `B/kepler-5/dev-k5/0f5b80c54dd3` of 198, 15 calls (11 needed; 2 of the stopped start, one answer cut off as JSON
  and one naming a signal twice, each asked again once), 560,791 tokens in, 9,132 out; the ledger books 0.0606 USD,
  FORUM's own cost is 0.0583 USD (the ledger prices 142,684 cache-read tokens as input, so it stays above). The high
  anchor scored 92 to 95 in every group, the low 1 to 4, the best candidate of a group 62 to 88. Open for the exit:
  the reconciliation against the provider's usage export, and arm A on the same sample.
- **Model comparison** (2026-12-17, `config/arm-b-dev-k5-1-{sonnet,opus}.toml`, `seed_run` dev-k5-1: the same pool,
  groups, order shown and pictures; log `cache/logs/arm-b-dev-k5-1-compare.log`). No truth was read: agreement only.

  | | Haiku 5.5 | Sonnet 5.5 | Opus 5.5 |
  |---|---|---|---|
  | calls (11 needed) | 15 | 14 | 11 |
  | answers not usable | 4 | 3 | 0 |
  | high / low anchor | 92–95 / 1–4 | 95–97 / 2–4 | 95–97 / 1–2 |
  | best candidate of a group | 62–88 | 66–96 | 72–96 |
  | tokens in / out | 560,791 / 9,132 | 525,131 / 7,312 | 418,102 / 6,467 |
  | ledger / FORUM USD | 0.0606 / 0.0583 | 1.1234 / 1.1291 | 1.8017 / 2.2198 |

  Spearman over the 198: Haiku–Sonnet 0.78, Haiku–Opus 0.71, Sonnet–Opus 0.87; each against arm A's order of the
  same 198 0.25 to 0.33. Top 10 shared: Sonnet–Opus 8, Haiku with either 5, any model with arm A 3; top 40 shared:
  Sonnet–Opus 36, Haiku–Sonnet 35, Haiku–Opus 32, with arm A 29. Sonnet's unusable answers were ranks outside 1 to 22
  (an anchor ranked 23, a rank 21.5); since its ranks only break ties, any whole rank from 1 up is now taken
  (transitsieve d5542dd). Its repeated prompt in group 0 was read from the prompt cache
  and gave the same answer: asking again does not help a model that misreads the format. The ledger is low for
  Opus because Anthropic bills a prompt-cache write at 1.25 times the input price, which the price table does not
  know; every Opus group was a new write. FORUM's `costUsd` is the figure to reconcile against; the ledger's price
  table gets the cache rates before the exit run.
- **Reconciliation** (2026-12-17, the Anthropic console's usage by model for 17 December UTC, read about 12:30 UTC;
  the ledger prices the prompt cache since transitsieve 88c6e49: a write at 1.25 times input, a read at the read
  price, from the usage split FORUM reports):

  | | ledger as booked | ledger with cache rates | FORUM | console |
  |---|---|---|---|---|
  | Haiku 5.5 | 0.0606 | 0.0583 | 0.0583 | 0.06 |
  | Sonnet 5.5 | 1.1234 | 1.1291 | 1.1291 | 1.13 |
  | Opus 5.5 | 1.8017 | 2.2198 | 2.2198 | 0.57 |

  Haiku and Sonnet match to the cent. The console's Opus figure is the first three of the eleven Opus calls
  (3 × 0.1909 = 0.573; they ran 11:15:37 to 11:15:52 UTC, the Sonnet run ended 11:15:29 and is complete): the console
  had not yet counted the rest. Read again later on 17 December, the console gives Opus 5.5 2.22 USD for the day
  (Sonnet 5.5 1.13, Haiku 5.5 0.06, 3.41 in all): all three match FORUM's `costUsd` and the ledger with cache rates
  to the cent. **T7 is done** (2026-12-17).

### T8. FORUM and FILES client, the batch orchestrator (`forum/`, `batch/`)

- **MCP client**: JSON-RPC over HTTPS to `/api/mcp` of FORUM and of FILES with the headers they require
  (`mcp-protocol-version`, `mcp-method`, `mcp-name`); OAuth 2.1 with PKCE as a client that registers itself (DCR is
  open on big) or with a client metadata document; the sign-in once in a browser through a loopback redirect, refresh
  tokens in `config/secrets.toml`; the daily cap of the FORUM connection set at consent and checked before each
  `forum_run_start`.
- **Preflight** (before every batch): the FORUM and FILES tools answer (including through Cloudflare, which blocks some
  automated clients: checked with the client's own user agent), the limits (pictures a task, workspace copy, storage,
  daily cap), the room's link and settings, an empty output folder.
- **Orchestrator**: the seven steps of the pilot plan's *One batch, step by step*, each a journal step with intent and
  outcome: populate FILES (`files_mkdir`, `files_write`, digests checked); `forum_task_create` (`kind: document`,
  `workspace: true`, `criteria`, `outline` from F3, `pictures: "view"`, `describe: "none"`); `forum_task_sources`
  against the manifest; `forum_image_add` for the sheets, `forum_task_images` against the journal; `forum_run_start`,
  `forum_wait`, `forum_result`; the evaluator's checks of the ranking block; `forum_accept` and `files_write` of the
  export; the views and descriptions saved.
- **Rooms**: created and set with F3's tools; the person links each room to its two folders on the page (a checklist
  the orchestrator prints and then verifies with `forum_room`).
- **Tests**: against a local FORUM and FILES (`npm run codemode-forum`, `npm run spaces-files` with the dev provider)
  with FORUM's fake models: one batch end to end; a lost reply at each of the create, upload and start steps; a kill
  after a partial upload; replay gives the same ranking.
- **Rehearsal on big** (pilot plan, *Integration acceptance*): one linked task with real sheets, one billed run, the
  journal replayed.
- **Done when** the local tests pass and the rehearsal on big is recorded.

### T9. Phase 2 comparison

- Preregistration committed and signed, and the active `MethodVersion` passed through its dedicated FORUM code-review
  room (*Code review before freeze*) if changed since T6; power analysis run; cap set; eight batches drawn, rooms
  prepared and linked (verified via `forum_room`'s `link` and `defaults`, including `saveOnAccept: false`).
- Batches run with arms A, B and C; all frozen before the evaluator opens labels; then the fixed-sequence tests.
- **Done when** the report of the pilot plan's Phase 2 is written, with its decision.
- **State** (2026-12-17): the draft preregistration (transitsieve `preregistrations/phase2/2026-12-17-draft.md`,
  d89e967) with the power analysis; the user adopted its four recommendations on 17 December:
  - the eight batches from the sealed split (1,171 signals on 554 stars, about 146 a batch, drawn by star);
  - arm B with Claude Opus 5.5;
  - arm C with the rehearsal's table (Gemini 4 Neon, GPT-6.2 Sol, Claude Opus 5.5), 2 rounds a batch;
  - the cap raised to €60 (about 48 USD measured for eight batches, plus a redraw buffer).

  Open before the first batch: the code review before freeze, then the signing commit.

### T10. Phase 3 and Phase 4

- TESS: the archive worker learns SPOC 2-min and the FFI products, sectors and the withheld-sector test; blind
  injections into TOI-free curves; the frozen method first, adjustments only on the development field.
- Gaia DR4: the reachability probe, epoch photometry through DataLink, the time scales (BJD_TDB; Gaia in TCB), the
  ephemeris gate at the Gaia epoch, coverage counts.
- Planned in detail when T9 is done; their milestones follow the pilot plan's exits. Phase 3 is proposed in detail in
  [transitsieve-phase3-tess-plan-2026-12-18.en.md](transitsieve-phase3-tess-plan-2026-12-18.en.md) (2026-12-18).
- Notes for the TESS plan, taken on 2026-12-15 from a public BLS prototype (github.com/akramahmed1/planet-hunter; it
  has nothing else transitsieve lacks):
  1. *Smoke systems for the SPOC archive worker*, not a development field and no substitute for the injections:
     TOI 1338 (the strongest signal is the eclipsing binary at 14.6 d, the circumbinary planet is at about 95 d),
     TOI 216 (a resonant pair with strong transit-timing variations; the prototype found an unexplained 24.2 d
     signal there), and TOI 270, TOI 125, TOI 700 as clean recoveries. Their periods are taken from the NASA
     Exoplanet Archive, not from the prototype's table, which is unverified.
  2. *ExoMiner++ as a second reference beside DR25* (checked 2026-12-15; the prototype's "about 7,000 in January
     2026" mixes two papers). ExoMiner++ (Valizadegan et al., AJ 2025, doi:10.3847/1538-3881/ae03a4, arXiv
     2502.09790) scores SPOC 2-min TCEs of sectors 1-67: 7,330 of 147,568 unlabeled TCEs as planet candidates.
     Catalogs on Zenodo, CC BY 4.0: v1.0.0 doi:10.5281/zenodo.15466293 (the labeled and unlabeled TCE catalogs as
     CSV), code github.com/nasa/ExoMiner tag v1.0.0. ExoMiner++ 2.0 (arXiv 2601.14877, January 2026) adds SPOC FFI
     TCEs (sectors 36-72 and the run 56-69, about 150k unlabeled) and rescores 2-min through sector 94: Zenodo
     v2.0.0 doi:10.5281/zenodo.17707413, CC BY 4.0, `vetting_catalog_2-min.csv` and `vetting_catalog_FFI.csv`,
     ensemble models included; code tag v2.0.0-arxiv. What it can and cannot be: a per-TCE score against which the
     sieve's TESS signals are compared, as DR25's dispositions are for Kepler; not ground truth. Its labels come in
     part from TOI dispositions and Kepler DR25, so a TOI-based check and an ExoMiner++ check are not independent,
     and it only covers what SPOC's search found. Pin one version (file and hash) in the TESS preregistration.

### T11. Bridge to phi-spaces

- A small companion process (TypeScript, in transitsieve's repository, using `phi-spaces`' `RemoteSpace`) that the
  Python side calls over a Unix socket with newline-delimited JSON-RPC: `read`, `readAll`, `write` (with `request` and
  `unique`), `take`, transactions.
- The learning Space and the evaluator Space created with raised `maxSpaceBytes` and `maxDocBytes` (`setLimits`).
- The JSON Lines records imported unchanged; their keys and digests checked; the restart acceptance of the pilot plan.
- **Done when** a fresh worker recovers the active method and the cases from the Spaces with an empty cache.
- **What goes where** (measured 2026-12-17: 441 MB of public records and 13 MB of sealed ones).
  - **Two Spaces, two store files, two servers.** Each Space is the phi-spaces standalone service
    (`npm run space-server -- --store FILE --listen unix:…`) on its own socket, so access to the evaluator's records
    is a matter of who can reach its socket.
  - **The learning Space** holds the method and the measurements:
    - `MethodVersion`, `MethodCost`, `Environment`, `ReviewAssent`, `Evaluation` (aggregates);
    - `StarAnalysis`, `QualityCut`, `Signal`, `ControlItem`, `Dossier`, `PoolScore`, `Sample`, `FetchPlan`;
    - later the pilot plan's `LearningCase`, `CaseOutcome`, `ExperimentDecision` and the `ActiveMethod` pointer.
  - **The evaluator Space** holds everything of `cache/sealed/` (labels, splits, pseudonyms, evaluation rows, the
    sealed opening), and from the public records:
    - `ManifestItem`, `Ranking` and the arm B records;
    - `JournalStep`, `Preregistration` and the public `SplitAssignment`.

    This matches the pilot plan's table: frozen rankings, the input manifest, spending and batch steps.
  - **One record, one entry.**
    - The entry has the record's type and the fields `key`, `schema`, `sha256`, `payload`, `provenance` and
      `written`. It is written with `unique: ["key"]`.
    - On a `UniqueConflict` the stored `sha256` is compared: the same digest is the same record, already imported;
      another digest is a `DigestConflict`, as in the JSON Lines store.
  - **Large fields go to the artifact archive.** An entry holds at most 64 KiB of fields, and three types exceed it:
    - `Signal`'s `single_events`, the per-transit trace (33 KB on average, 190 KB at most, 367 MB of 367 MB);
    - `Sample`'s star list (278 KB);
    - the sealed `EvaluationIndex` row lists (up to 100 KB).

    A record whose entry would pass 48 KiB has its largest fields replaced, one by one, by
    `{"$archive": <SHA-256 of the field's canonical JSON>, "bytes": n}` until it fits.
    - Each field is written once as a content-addressed object under the Space's archive directory: the evaluator's
      is a directory of its own, mode 700.
    - The object is verified before the entry is committed.
    - Reading puts the record together again and checks its `sha256`: the record is unchanged, and its bulk is
      outside the Space.

    Without `single_events`, a `Signal` is about 400 bytes.
  - **Sizes and limits.**
    - The learning Space holds about 40 MB of entries, the evaluator Space about 75 MB, `ManifestItem` (62 MB) the
      bulk of it.
    - `maxSpaceBytes` and `maxDocBytes` are raised before a store file is first served, by a host-side provisioning
      step of the companion: `openSqliteHost` and `PhiSpaces.setLimits`, with the server stopped. The service has no
      `setLimits` method, and the standalone server no limits option.
    - The phi-spaces core is not changed for it (changed later the same day for writes into a full Space, below).
- **State** (2026-12-17, transitsieve d965ed7, dba3397, c0723e5): **done**. Built as planned, with these changes:
  - **The bridge speaks over stdio**, not a Unix socket: `bridge/bridge.ts serve --space unix:…` is a child of the
    Python process, one per Space (`records/spaces.py`, `Bridge`).
  - **An entry is `key`, `sha256` and `record`**, `record` being the canonical JSON text of schema, payload,
    provenance and time. A JavaScript service writes `12.0` back as `12`, which changes a payload's digest; as text
    the record keeps the exact bytes its digest was taken over.
  - **Sealed types** are in the evaluator Space under the prefix `Sealed` (`SealedSplitAssignment` beside the public
    `SplitAssignment`). A public type assigned to no Space stops the import.
  - **Writes go in batches** (`PhiSpaces.batch`: one commit, at most 64 steps, at most 80 KiB of fields, since a
    write costs the commit budget its entry and its event). A Space's commit does work over all its entries (the
    `unique` check alone scans them, `client.ts` `writeIn`), so one commit a record made the import quadratic:
    8 records a second at 25,000 entries, about 80 in batches at 35,000. A batch refused for a held key is read
    back in one batch, and the keys not held are written again.
  - **Where the stores live**: every Space call is a durable SQLite commit with an fsync. On this machine's disk
    RAID (`/dev/md0`) that is about 7 a second, so the stores are on the NVMe under
    `~/phi-soak/transitsieve-spaces` (`TRANSITSIEVE_SPACES`, or `--root`).
  - **Claims**: each request keeps its claim and its result (a read's whole entry) for `claimResultMs`, 24 hours by
    default, and the import filled `maxClaimBytes` (32 MiB). Provisioning cuts `claimResultMs` to 10 minutes and
    raises `maxClaimBytes` to 256 MiB; the bridge never repeats a request minutes later. It also raises
    `maxSnapshotBytes` to 512 MiB: reading the learning Space's signals page by page holds more than the default
    64 MiB.
  - **The pointer** `ActiveMethod` is set from the last `ReviewAssent` (kepler-5).
  - **The CLI**: `transitsieve spaces provision|import|verify|recover [--space learning|evaluator|both]`. Each command
    starts its server (pinned to half the cores, nice 10, throttled to 80 % with the bridge) and stops it again.
- **The acceptance** (2026-12-17, logs `cache/logs/spaces-import-2026-12-17.*` and `spaces-verify-2026-12-17.*`):
  - imported: the learning Space 34,360 records of 13 types, the evaluator Space 101,293 of 17 (77,215 of them
    `ManifestItem`); a second run of the import writes nothing (every record "exists");
  - `spaces verify` after a fresh start of both servers: every type holds exactly its source's keys and digests, each
    record put together from its entry and archive objects and checked against its `sha256`;
  - `spaces recover` with an empty cache directory: `ActiveMethod` kepler-5, its `MethodVersion` (sha256
    `ec929fbd…`) and its 6,601 cases on 3,182 stars, the same count as the JSON Lines `Signal` records of kepler-5;
  - on disk: the learning store 391 MB and its archive 182 MB, the evaluator store 181 MB (mode 700 directory). The
    learning store is larger than the about 40 MB of entries planned; why has not been looked into. Not a limit at
    this size; to be looked at before the Spaces grow.
- **Writing into a full Space, fixed in phi-spaces** (2026-12-17, the user's request): a `unique` write looked at
  every entry of the Space, in both cores, and the TypeScript core also summed all entries' bytes again for each write
  after the first of a commit. Measured with 700-byte entries written in batches of 64 against a standalone server:
  TypeScript 0.23 ms a write at 2,000 entries and 2.6 ms at 24,500; Rust 0.10 and 5.0 ms.
  - Rust (`phi-service` `write_in`): the candidates come from the entries' field index
    (`Entries::of_type_field`, kept across changes); the old condition still decides.
  - TypeScript (`core.ts` `uniqueHeld`, `entryBytes`): a field index and the byte sum are kept beside a committed
    entries array and carried over to the next one when a commit only appended (`store/draft.ts` reports it,
    `store/types.ts` `predecessorOf`); a removal or a replaced record makes them be worked out anew once. Nothing of
    it is in the document.
  - After: TypeScript 0.20 to 0.27 ms a write from 2,000 to 24,500 entries, Rust 0.06 to 0.10 ms; single writes,
    each its own commit, TypeScript 2.0 to 3.4 ms, Rust 0.34 to 0.44 ms.
  - The semantics are unchanged: `test/test-persistence.test.ts` ("unique writes"), `npm test`, and the Rust walks
    that hold every answer against the TypeScript service.
  - The servers on big and nano run the Rust binary: they get the fix with their next deploy.

## 4. Order of work

1. **Now, in parallel**: F1 (on big since 2026-12-06), T0, T1 with the 40-star download, T4.
2. Then F2 (`VIEW`) and F3 in FORUM while T2, T3 and T5 are built and the 40 stars are analysed.
3. T6 and the Phase 1 sample; Phase 1 exit.
4. T7 and T8 against a local FORUM; F2 and F3 deployed on big; the rehearsal on big.
5. T9; then T10 and T11.

## 5. Risks and checks

| Risk | Check, and what then |
|---|---|
| The NASA wget scripts cannot be cut per star | Found in the 40-star test; local injections (T3), scored as their own cohort |
| The search grid is too slow for the sample | CPU per star measured in T2; oversampling or period range changed before T6 |
| `VIEW` lets models skip pictures they should look at | The brief asks for the sheets of every ranked candidate; the limits allow the whole band and four references in one item (worked example in F2); `views` show what was looked at; a ranking whose candidates were never viewed is flagged by the evaluator |
| Arm B and arm C see the sheets differently | Arm B gets a group of 22 sheets in one call, arm C asks for them in up to 12 a step and keeps them for the item: named in the preregistration as a known difference of presentation |
| The band's text outgrows what FORUM shows the models | Dossier budget and band checks in T5 (2 kB a dossier, 45 kB the band); a larger band would need `READING.shownBytes` raised for `view` tasks, a FORUM change of its own |
| Providers refuse large requests | `view` mode caps a work item at 24 cumulative pictures (≈ 13 MB base64 at 400 kB, ≈ 7 MB for the pilot's sheets), added in steps of at most 12; inline tasks stay at 24 |
| Cloudflare blocks the pipeline's MCP calls | Preflight in T8; if blocked, the pipeline runs on a host whose address the operator allows, or reaches the origin directly |
| Arm B and arm C on one access mix the bills | Tagged ledger keyed by FORUM's call ids, reconciliation by the ledger (T7) |
| Arm B on a subscription's sign-in has no bill to reconcile | Allowed with a notice on FORUM's providers page and before the first call; the ledger books the price table marked `subscription`, the cost table names the run as slot-accounted (T7) |
| FORUM's daily cap of the connection stops arm B partway | `rank-b --estimate` gives what FORUM books (whole cents a call, at least one); the cap at consent is set above it; a stopped run resumes (T7) |
| A sample of 198 is a smaller pool than arm A's | The comparison restricts arm A to the same sample (still to be built into the evaluation before T9); the plan record keeps the sample's stream and the dossiers' digest (T7) |
| F1 is not deployed when F2 is | F1 is committed (47d23e7) and F2 builds on it; both go to big together if F1 has not gone before |
| Costs | A cap per development run in T7/T8, the pilot cap in T9; nothing paid in T0–T6 |

## 6. What the pilot plan still needs when F2 and F3 land

Already changed in the pilot plan on 2026-12-05: one signal per picture (*Plot evidence*), and on-demand inspection as
part of the pilot (F2) rather than a later extension. Still to change once F2 and F3 run on big:

- Steps 2, 4 and 6 of *One batch, step by step*: `outline`, `pictures: "view"`, `describe: "none"`, the band file,
  `views` saved and checked.
- *Integration acceptance*: F1–F3 with their commits.
