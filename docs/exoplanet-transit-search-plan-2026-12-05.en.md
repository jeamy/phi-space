# A calibrated exoplanet transit search with Kepler, TESS, Gaia and FORUM

Proposed pilot, 5 December 2026.

The first decision is whether a low-cost model improves the shortlist a person can inspect.

- **Kepler** supplies a controlled experiment.
- **TESS** tests transfer to a different instrument.
- **Gaia DR4** supplies independent measurements for individual candidates.

All sample sizes, budgets and acceptance targets below are proposed pilot settings. No archive run or measured
performance is claimed.

```mermaid
flowchart LR
    P1["<b>Phase 1</b><br/>Calibrate on Kepler DR25<br/><i>recovery, controls, injections</i>"]
    P2["<b>Phase 2</b><br/>How much AI review to buy<br/><i>arms A, B, C on 8 batches</i>"]
    P3["<b>Phase 3</b><br/>Transfer to TESS<br/><i>frozen procedure, blind injections</i>"]
    P4["<b>Phase 4</b><br/>Ask Gaia DR4<br/><i>visits in predicted windows</i>"]
    OUT(["Ranked candidate list<br/>with evidence, alternatives, cost"])
    P1 -->|"≥ 80 % strict recovery,<br/>reproducible"| P2
    P2 -->|"winning arm<br/>(or numerical baseline)"| P3
    P3 -->|"σ_pred(t_Gaia) ≤ 0.5·D"| P4
    P4 --> OUT
```

## Responsibilities and flow

```mermaid
flowchart LR
    MAST[("MAST archive<br/>Kepler / TESS")] --> AW["1 · Archive worker<br/>bounded sample,<br/>manifest, checksums"]
    AW --> CACHE[("Cache and<br/>artifact archive")]
    CACHE --> AN["2 · Analysis worker<br/>preprocess, detrend,<br/>BLS sieve, measure"]
    AN --> DOS["Pseudonymous dossier<br/>Markdown + plot sheet<br/>per signal"]
    DOS --> REV["3 · Reviewers<br/>arms A, B, C"]
    REV --> FROZEN["Frozen rankings"]
    LEDGER[("Sealed<br/>reference ledger")] --> EV
    FROZEN --> EV["4 · Evaluator<br/>accuracy, coverage, cost,<br/>losses by stage"]
```

### 1. Archive worker

The archive worker selects a bounded sample, records the query and product versions, and caches the original files.

- Use a target list for calibration, and a sky cone with explicit target and byte limits for a field search.
- Count matches before downloading.
- Record truncated fields and missing products.
- Resume interrupted downloads from the manifest and verify checksums before reuse.

**Retention plan**, fixed in the method version and stored with the manifest:

- Cached archive files and frozen inputs are kept until the phase's evaluator has opened the labels and signed off the
  report. They are then retained in a durable artifact archive keyed by batch and digest.
- The sealed reference ledger is kept indefinitely, because it is the only source of truth for retired stars.
- Ephemeral intermediate products (per-quarter detrended segments, plot staging files) are deleted on batch close,
  once the frozen plots and the manifest digests have been verified.
- Disk pressure never triggers an automatic purge of frozen inputs. If the cold archive exceeds a declared budget, the
  operator is asked before any deletion.

### 2. Analysis worker

**Inputs.** A local analysis worker reads:

- time;
- `PDCSAP_FLUX` (primary) and `SAP_FLUX` (diagnostic);
- flux uncertainty;
- aperture crowding metrics (`CROWDSAP`, `FLFRCSAP`);
- centroid series (`MOM_CENTR1/2`, or pixel-level difference-image offsets where available);
- quality flags.

**Preprocessing.**

- Preserve originals and record quality cuts.
- Normalize each observing segment.
- Apply asymmetric, upward-only sigma-clipping, so stellar flares are removed without clipping deep transits.
- Mask gaps.
- Compare detrending settings on development data.

Segments:

- **Kepler:** a segment is one quarter, stitched only at the preprocessing stage. The search itself runs on the
  concatenated, gap-masked series, so a transit crossing a quarter boundary is not split.
- **TESS:** a segment is one sector. Sectors are concatenated only after their per-sector normalization has been
  recorded.

The development comparison:

- keeps at least a median-flat, a Savitzky–Golay spline and a Wotan/biweight detrender;
- constrains window lengths to at least 3·D_max (≥ 2 d for Kepler), so 15 h transits are not self-subtracted;
- freezes all parameters before the sealed set is touched.

**Search for periodic dips: an iterative multi-signal Box Least Squares sieve** over a frozen frequency grid.

- Period range: 0.5–100 d for the Kepler pilot, 0.5–50 d for the TESS pilot.
- After each peak above the frozen detection threshold, mask the in-transit cadences with a half-duration buffer on
  each side.
- Rerun BLS, up to K_max (proposed 5) candidates per star, until no further peak crosses the threshold.
- Deduplicate harmonic aliases (P, 2P, P/2, 3P, P/3) that share transit epochs before emitting candidates.

```mermaid
flowchart TD
    S["Concatenated, gap-masked,<br/>detrended light curve"] --> BLS["BLS over the frozen grid"]
    BLS --> Q{"Peak above the frozen<br/>detection threshold?"}
    Q -->|no| DONE(["Stop"])
    Q -->|yes| K{"K_max candidates<br/>reached?"}
    K -->|yes| DONE
    K -->|no| KEEP["Keep the candidate"]
    KEEP --> MASK["Mask its in-transit cadences<br/>± half a duration"]
    MASK --> BLS
    DONE --> ALIAS["Merge harmonic aliases<br/>P, 2P, P/2, 3P, P/3"]
    ALIAS --> OUT(["Candidates of the star"])
```

**Frequency grid.** The step must keep a transit inside its box across the whole span.

- A frequency error δf shifts the last transit by about δf·P·T against the first. With oversampling 3 this requires
  δf ≤ D_min/(3·P·T), where D_min is the shortest duration searched at period P and T the observed span.
- For a four-year Kepler series at P = 100 d and D = 6 h this is about 6·10⁻⁷ d⁻¹, so a uniform grid needs a few
  million frequencies per star.
- Use a grid uniform in f^(1/3) (Ofir 2014), which meets the condition with far fewer points.
- Measure the CPU time per star (including up to K_max sieve passes) in the 40-star test, before the sample is fixed.

**Durations.**

- Kepler: about 1 h to 15 h on a roughly logarithmic grid. Long-period transits last 6–13 h; the shortest box spans at
  least two 29.4-min cadences.
- TESS 2-min data: 0.5–10 h.
- At each period keep only durations up to a buffered circular-orbit limit 2.0·D_circ(P, R_*, M_*), capped at the grid
  ceiling.
  - D_circ is computed from a frozen stellar-parameter catalog, versioned in the manifest: the Gaia–Kepler stellar
    properties table / DR25 stellar table for Kepler, TIC v8.2 for TESS.
  - The buffer keeps eccentric orbits and uncertain subgiant radii from being cut prematurely.
  - When R_* or M_* is missing, fall back to the full mission duration grid.
  - Off-target signals (INJ2) originate on background stars whose true density need not match the target's catalog
    entry.

The grid rule, sieve cap, alias tolerance, stellar-catalog version, bounds, oversampling and duration set are part of
the method version and recorded in the manifest.

**Saved per signal:**

- period, reference epoch, duration and depth, with their uncertainties where available;
- event count and the individual dips;
- odd/even depths and secondary eclipses;
- aperture crowding fraction;
- relative in-transit centroid offset and its significance, in arcseconds or millipixels, never in detector
  row/column or sky coordinates;
- raw and phase-folded plots.

Link each measurement to its input and algorithm version.

### 3. Reviewers and the dossier

Reviewers receive a pseudonymous dossier per signal: one Markdown document rendered from a frozen template, with the
same plots attached as numbered images.

**The dossier carries only:**

- the pseudonymous ID and the plots;
- period, duration and depth, with uncertainties where available;
- event count, odd/even and secondary measurements;
- aperture crowding and a relative centroid-shift summary;
- a quality-cut summary;
- the matched-alternatives list produced by the analysis worker.

**It omits** identifiers, sky and detector coordinates, mission name, observation epoch, cadence and catalog
disposition.

**The response** names the candidate, priority, evidence, strongest alternative and one next action.

- Supported actions include requesting more observations of the target, checking nearby stars, deferring for lack of
  coverage and shortlisting for human review.
- Actions are named without a mission ("another sector" would tell a reviewer the data are from TESS).
- The analysis worker carries out measurements.
- A reviewer can abstain.

The dossier schema and its template are versioned with the method and recorded in the snapshot manifest, so a frozen
dossier can be re-rendered or diffed against the version the reviewer actually saw.

### 4. Evaluator

A separate evaluator joins frozen predictions to the sealed reference ledger and reports accuracy, observing coverage
and cost. Preserve all candidates, decisions and rejected cases, so that each stage's losses can be audited.

## Repository and integration with FORUM

The pipeline is a repository of its own, `transitsieve`, beside phi-spaces as forumsky is.

- It is Python (astropy, astroquery, lightkurve) and holds the archive worker, the analysis worker, the dossier writer
  and the evaluator.
- phi-spaces gets no astronomy code and no new dependency.

**Pinned environment.**

- Pin Python, every astronomy dependency and every system library that affects numerics (for example the BLAS/LAPACK
  backend used by numpy) to a fixed version in a lockfile.
- Record the pinned versions in the manifest of each method version.
- Reproducibility of the numeric result (Phase 1 exit) is asserted against this pinned environment, not against
  whatever a fresh checkout happens to resolve.

**FORUM and FILES** are used as they run, through their MCP endpoints, by one person's sign-in.

- Since 2026-12-05 FORUM keeps task pictures as files outside its Space (`FORUM_BLOB_DIR`, sealed in encrypted rooms).
- Its Space holds 256 MiB of entries.
- A task holds up to 24 pictures (`IMAGE_LIMITS.perTask`).
- A non-admin owner's rooms hold 64 MiB together (`FORUM_OWN_STORE_MIB`), checked in preflight against the eight batch
  rooms, spares and review rooms.

| Where | What it holds |
|---|---|
| Dedicated persistent Spaces | The learning Space holds method versions, curated cases and experimental decisions. The private evaluator Space holds identities, labels, frozen rankings and the per-batch journal. Both outlive individual workers and FORUM rooms. |
| Artifact archive and worker cache | Large measurement arrays, FITS files and frozen plots have durable, versioned archive references. A worker caches copies for computation. |
| A FILES workspace `transit-pilot` | Each batch has a retained input folder and an initially empty output folder. For arm C, the input folder is populated only after arm B has finished on the batch and holds only the 20 band-member dossiers (B's ranks 11–30), a numbered index, the frozen review instructions and the frozen reference document. Keep non-band dossiers, the sealed reference ledger and earlier reports outside both linked folders. |
| A FORUM room per blinded batch | Its owner links only that batch's input (read-only) and output (project), switches off web research and sets `personWaitS` to `0` so a model question at `kickoff` never stalls the run waiting for a person in `discuss`. Use one document task. Separate rooms prevent earlier reports and discussions from becoming evidence in a later batch. |

**Rooms.** The pilot trades eight room setups for simpler recovery and isolation.

- Spare rooms are pre-linked and reserved for batch redraws, because room creation, workspace linking and room
  settings are web-UI owner actions without MCP tools.
- The owner sets up the rooms, links and room settings before the comparison.

**Limits and preflight.**

- A workspace copy defaults to 400 files and 4 MB of text, with up to 200 kB per text file.
- `forum_task_sources` exposes files from the read-only folder under `reference/…` and files from the project folder
  under `project/…`.
- Preflight the actual limits, and both folders:
  - file and text limits;
  - storage (`FORUM_OWN_STORE_MIB`, `FORUM_BLOB_MAX_MIB` and Space bytes);
  - the MCP daily budget (`bookBudget`, the UTC day cap alongside `My model access`).
- Keep a working copy of the authoritative batch manifest with the `reference/…` path, byte length, SHA-256 digest and
  expected text status of every input.
- Verify that `project/` is empty before task creation.
- Write UTF-8 with LF line endings.
- Retain the original batch folders for replay.

### Plot evidence

```mermaid
flowchart LR
    subgraph SHEET["One plot sheet per signal · 1568 × 780 px · ≤ 400 kB · no metadata"]
        direction LR
        A1["Raw flux"] --- A2["Detrended flux"] --- A3["Phase fold<br/><i>hours from mid-transit</i>"]
        A4["Odd dips"] --- A5["Even dips"] --- A6["Possible<br/>secondary eclipse"] --- A7["Individual events<br/><i>offset from reference epoch</i>"]
    end
```

**Panels.** Each signal has fixed panels: raw and detrended flux, the phase fold, odd and even dips, a possible
secondary eclipse and individual events. Use only the pseudonymous ID.

**One frozen template.**

- Render every panel from one frozen Matplotlib template driven by a per-signal data table.
- The template fixes axis labels, fonts, color map, tick formatting and any reference-time annotation, so no plot leaks
  a mission-specific time origin, quarter/sector boundary or pipeline-version watermark.
- Phase-fold axes carry orbital phase or hours from mid-transit, never a BJD or BKJD.
- Individual-event axes carry a relative offset from the dossier reference epoch, not the absolute timestamp.

**Leakage.**

- A raw curve cannot hide its gaps: Kepler's quarterly gaps and TESS's orbit gaps stay visible, and the span tells the
  mission.
- Explicit naming of a mission, catalog ID or coordinate is a deterministic leakage event, caught by the post-run
  verifier.
- Silent mission or catalog recognition is mitigated by keying primary Phase 1/2 acceptance to synthetic injections
  whose (P, D, depth) are absent from public catalogs, and by adding a blind injection cohort in Phase 3.

**Sheets.**

- One signal is one picture of 1568 × 780 pixels; nothing is stacked.
- Check the encoded size (at most 400 kB), strip metadata and inspect panel legibility before freezing the plots.
- Use the same panel rendering for arms B and C.

**Arm C** holds the band's 20 sheets and up to 4 reference sheets in FORUM's `view` mode.

- A model asks for the sheets it inspects and keeps them for the rest of its work item (built before the comparison:
  [implementation plan, F2](transitsieve-implementation-plan-2026-12-05.en.md#f2-pictures-on-request-view)).

**Arm B** sees the full candidate pool (≥ 100 candidates per batch).

- Seeded groups of 20 candidates plus the two anchors: 22 signals, 22 single-signal sheets in one call.
- The two fixed calibration-anchor cases are shared across groups.
- It emits a calibrated numerical priority score alongside within-group ranks.
- It runs one head-to-head merge pass of size 20–40 over the top slice across groups, so ranks 1–10 and the cutoff band
  11–30 come from a transitive global ordering rather than arbitrary group boundaries.

**Model slots.** The four model slots (the three models at arm C's table and arm B's single model) must all take
pictures.

- In FORUM (`codemode-forum/server/calls.ts`), `inline` mode gives every seeing model at the table all task pictures on
  every `kickoff`, `outline`, per-section `draft`, per-section `revise` and `review` call, in addition to the initial
  per-picture `describe` calls: about 150–220 image attachments per batch with three seeing models.
- Arm C therefore runs in `view` mode with `describe: none`: a work item carries only the sheets its model asked for
  (at most 24, kept for the rest of the item).
- The brief still keeps the document to a compact layout of two to three sections.
- Arm B's group+merge cost and arm C's measured picture attachments are taken from the rehearsal before the pool size
  and spending cap are fixed (Phase 2).

The operator is a person, not a slot.

### One batch, step by step

```mermaid
sequenceDiagram
    autonumber
    participant T as transitsieve
    participant J as Evaluator journal
    participant F as FILES
    participant R as FORUM room
    T->>J: arms A and B done, rankings and band (B 11–30) recorded
    T->>F: write 20 band dossiers, index, instructions, reference
    T->>J: task-create intent
    T->>R: forum_task_create (document, view, describe none)
    T->>R: forum_task_sources: copy matches the manifest?
    T->>R: forum_image_add × 20 (+ ≤ 4 reference sheets)
    T->>R: forum_task_images: every hash matches?
    T->>J: start intent
    T->>R: forum_run_start, then forum_wait
    R-->>T: forum_result (pinned table and version)
    T->>T: verify transit-ranking block, leakage, cited values
    T->>R: forum_accept
    T->>F: files_write verified export (expectedVersion 0)
    T->>J: ranking frozen, journal closed
```

1. **Arms A and B, journal, input folder.**
   - Run arm A and arm B to completion on the batch's candidate pool first.
   - Open the private evaluator Space journal keyed by experiment and batch. On restart, resume its first incomplete
     step. Only a new or redrawn batch requires fresh folders and a fresh pre-linked room.
   - Record the frozen inputs, method version, A/B full-pool rankings, expected band membership (B's ranks 11–30) and
     image hashes.
   - A single writer populates the batch's FILES input folder with only those 20 band dossiers, the index, the
     instructions and the reference material, verifying an empty `project/` output folder.
   - For a lost FILES write reply, read the file and verify its digest before acknowledging it.
2. **Create the task.**
   - Persist the task-create intent, including a unique batch key in the task name and brief.
   - Create the document task with `kind: "document"`, `workspace: true`, `pictures: "view"`, `describe: "none"` and
     frozen ballot criteria.
   - Respect `TASK_LIMITS`: `brief` ≤ 8,000 characters, `name` ≤ 60 characters, at most 12 `criteria` of ≤ 200
     characters. `forum_task_create` has no `outline` argument until F3, so the compact section structure and the
     canonical machine-readable ranking block are specified in `brief` and enforced by `criteria`.
   - Persist the returned task ID.
   - After an uncertain reply, reconcile through `forum_room` and adopt the uniquely matching task. If the outcome stays
     ambiguous, pause for reconciliation before issuing another create.
3. **Verify the copy.**
   - Check both file and text counts with `forum_room`.
   - Verify the task's *copied* dossier paths (`reference/<file>`, with zero `project/…` entries) and content against
     the frozen batch manifest with `forum_task_sources`. It lists every file of the copy with its path and size, and
     for a file copied as text the length and SHA-256 of the copied text.
   - The copy turns CRLF into LF and keeps a BOM, so a dossier written as UTF-8 with LF line ends has the same SHA-256
     in the copy as in the working copy of the batch manifest.
   - Any difference, a missing path or an extra one stops the batch.
   - Keep input folders even after success. No batch cleanup is part of the run.
4. **Add and verify the pictures.**
   - Add the band's 20 sheets (and up to 4 reference sheets) with `forum_image_add`, using stable content-derived IDs,
     to the task created in `view` mode with `describe: "none"`. A task holds at most 200 pictures in `view` mode and
     24 in `inline`; both F1 and F2 run on big since 2026-12-06.
   - Journal the individual replies, dimensions and byte counts, and reconcile the task's total.
   - A lost reply can be retried with the identical ID and bytes.
   - Verify each picture with `forum_task_images`. It checks the stored file (or Space parts) against its SHA-256 and
     omits a missing or damaged file, so every picture's ID, size and JPEG SHA-256 must appear and match the journal. A
     missing or damaged blob file is healed idempotently by retrying `forum_image_add` with the identical ID and
     original bytes.
   - With `describe: "none"` the up-front per-picture `describe` calls are skipped. Seeing models inspect the sheets
     they request through `VIEW` steps: at most 12 IDs per step, 24 cumulative per work item across 3 steps.
   - After the run, read with `forum_task_images` every page of `views` (`viewsCursor`/`viewsNext`, which omit `images`
     on follow-up pages so the blob files are not re-hashed) and any descriptions (`cursor`/`next`). Record which sheets
     each model and work item viewed, alongside any written notes.
5. **Start the run.**
   - Freeze three model labels, prompt, criteria, `way: "parallel"`, `rounds: 1` and an explicit `budgetUsd` for every
     comparison run, checked beforehand against the MCP connection's remaining UTC daily cap.
   - Record any provider model revision available.
   - Persist the start intent before calling `forum_run_start`. Reconcile an uncertain reply against the room, task and
     run ID before spending again.
   - **Orphan runs.** If `forum_run_start` returns no usable run ID but a run was created on the provider side, the run
     is an orphan. Before any retry:
     - read the room's run through `forum_room` (it shows the active or the last run, which is enough with one room per
       batch);
     - check whether its `startedAt` lies within the persisted start-intent window and its run ID is not already
       journaled;
     - claim it through reconciliation;
     - either let it complete through `forum_wait`, or mark it as spent-and-avoided with its billed cost recorded
       against the batch.

     A retry is issued only once the orphan has been claimed or marked.
   - Follow the run with `forum_wait`.
   - Retrieve every page of `forum_result` for one pinned table and version.
6. **Verify the ranking.**
   - Parse the mandatory fenced `transit-ranking` block (required by the task's ballot criteria).
   - Cross-check it against the prose sections and the recorded `views` from `forum_task_images`:
     - every band member occurs exactly once;
     - ranks 11–30 are contiguous;
     - no mission or catalog identifier is named (deterministic leakage check);
     - cited measurements match the named dossier and units;
     - record whether every ranked candidate's sheet was viewed during the run.
   - Insert the verified order into B's ranks 11–30.
   - On verification or budget failure, preserve B's order and count the cost and the failure in C.
   - For a verified report, call `forum_accept` on the pinned table and version, and write the frozen verified export
     to the batch's FILES output folder via `files_write` (`expectedVersion: 0`). On fallback, record the fallback
     record there instead.
   - Freeze the resulting ranking either way.
7. **Close.**
   - Close the per-batch journal.
   - Keep all eight batches blinded until all rankings, costs, failures and report versions have been frozen.
   - The evaluator alone then opens the labels.

### Integration acceptance

What runs on big:

- **Since ae17275:** FORUM's MCP tools for task criteria, workspace copying and image upload (`forum_task_create`,
  `forum_image_add`) and the counts in `forum_room`.
- **Since cfdc279:** the readback of the copy and the pictures (`forum_task_sources`, `forum_task_images`), with the fix
  that keeps a character outside the BMP whole when a long text is copied in parts.
- **Since c64180b** (on big and nano since 2026-12-05, tested there with a run in a plain and in an encrypted room):
  - a copy that lost a part is refused by the readback and by the models' reading alike;
  - the descriptions of the pictures are paged without a cap;
  - `forum_room` names when the run started (`run.startedAt`);
  - the Space holds 256 MiB of entries (`FORUM_MAX_SPACE_MIB`);
  - task pictures live as hash-verified files outside the Space (`FORUM_BLOB_DIR`, sealed in encrypted rooms).
- **Since 2026-12-06**, on big (`web`, `agents`, `model`):
  - **F1** (47d23e7): 24 inline pictures a task; `forum_task_images` checks each file against its hash and omits a
    missing or damaged one; healing by a retried `forum_image_add`; room encryption and removals serialized with
    uploads; blob files counted separately from Space RAM.
  - **F2** (d81c204): `pictures: "view"` up to 200 pictures a task; `describe: "none"`; `VIEW` steps up to 24 pictures
    per work item across 3 steps; sealed `ReadStep` views; `views` paged via `viewsCursor`/`viewsNext` without
    re-hashing blob files.

**Rehearsal before a paid comparison.** Rehearse a linked task with the 20 real band sheets in `view` mode:

- snapshot readback, `views` and image-note readback;
- a lost create/start reply;
- a restart after a partial upload.

Verify one task, at most one billed run, preserved inputs and identical final rankings on journal replay.

The Kepler download and numerical calibration can proceed independently.

[FORUM tools](../codemode-forum/server/forum-tools.ts) · [Workspace copy](../codemode-forum/server/files.ts) ·
[Image view](../codemode-forum/server/images.ts) · [Picture files](../codemode-forum/server/blobs.ts)

### Reproducibility suite

`transitsieve` ships a deterministic test layer, separate from the FORUM integration:

- a golden-output test of the detector on a small frozen injection fixture;
- a regression test asserting that the method-version replay reproduces the numeric decision on a saved input, to a
  stored tolerance;
- a build/CI job that recreates the pinned environment from the lockfile before running them.

Numeric tolerance is per stage (BLS period, depth, recovery counts) and recorded in the manifest. Floating-point drift
across BLAS backends is bounded by the same tolerance test that gates a method-version freeze. The evaluator's blinded
labels are kept out of the suite, so it can run in the open repository.

## How later tasks use what earlier runs learned

The proposed learning mechanism lives in `transitsieve`.

- Each new task loads an explicit, versioned method and a small set of relevant examples. This works with inexpensive
  models and requires no weight updates.
- FORUM proposes and critiques changes.
- The evaluator decides which versions meet the adoption criteria.
- A table vote records a hypothesis; an independent measurement or adjudicated reference supplies the outcome.

```mermaid
flowchart TD
    ACT["Active method version"] --> RUN["Task runs<br/>pinned to it"]
    RUN --> CASES["Development cases:<br/>misses, false alarms,<br/>verified outcomes"]
    CASES --> PROP["Proposed change<br/>(FORUM critiques)"]
    PROP --> REPLAY["Replay candidate and active<br/>on held-out development stars"]
    REPLAY --> GATE{"Gates passed and<br/>preregistered gain?"}
    GATE -->|no| ACT
    GATE -->|yes| REVIEW["Code review room<br/>+ reproducibility suite"]
    REVIEW --> FRESH["Confirm on fresh,<br/>untouched stars"]
    FRESH --> PROMOTE["Promote: new ActiveMethod<br/>(rollback keeps the old one)"]
    PROMOTE --> ACT
```

| Durable record | What is written and how it is used |
|---|---|
| Method versions | Keep the detector configuration, preprocessing, quality rules, reviewer instructions, evidence schema, code and model revisions together. Record mission, cadence range and task type for which each version was evaluated. Every run pins one immutable version. The method records the pinned dependency environment and seed derivation scheme. The private evaluator Space stores a single master seed from which every randomized step (sampling, injection, scrambling, batch draw, seeded low-rank sample) is derived through a named stream. Each derived seed and the stream index are recorded in the per-batch journal so any step can be replayed without re-deriving the rest. |
| Development cases | Store the input reference, measurements, action taken, later outcome, supporting observation, uncertainty and cost. Include missed signals, costly false alarms and examples where deferring was appropriate. Unresolved cases remain open. |
| Experiment history | For each proposed change record the motivating cases, expected benefit, comparison against the active version, misses introduced, cost, scope and adoption decision. Retain unsuccessful experiments and the previous version for rollback. |

### Storage on a single host

The proposed system of record is phi-spaces.

- Run the workers and the Space service on one host.
- Keep the learning and evaluator Spaces in file-backed SQLite storage, and write durable entries with an unlimited
  lease (`FOREVER`).
- Keep the artifact archive on persistent disk on the same host, outside the worker cache.

**The bridge.** The Python pipeline talks to the Space service through a small local companion bridge:
newline-delimited JSON-RPC over a Unix socket or stdio, wrapping `RemoteSpace` / `phi-spaces-client`.

- It exposes typed `read`/`readAll`/`write`/`take`, explicit transactions with lease renewal, and idempotent writes, so
  retries across process restarts never duplicate entries:
  - `write` with its `request` option (request claims: a retried request returns the first answer);
  - `unique` on the record's logical key (an atomic check of that single write).
- `originRequestKey` is the core's internal record of this, not an API.
- FORUM and FILES MCP access alone does not provide generic entry writes.
- The bridge is a build of its own (no Python client exists), and Phase 1 does not wait for it. Until it exists, the
  learning and evaluator records are append-only JSON Lines files with the same record types, keys and digests, on the
  same host beside the artifact archive. The first bridge run imports them unchanged.

The following types and access roles are application design in `transitsieve`.
[Space API, limits and persistent store](api.en.md) · [Core defaults](../spaces/src/core.ts)

| Store | Records and access |
|---|---|
| Learning Space | One immutable `MethodVersion` per revision, `LearningCase` per development case, `CaseOutcome` per subsequent observation, and `ExperimentDecision` per comparison. Each carries its logical ID, schema version, provenance and relevant method or case ID. An `ActiveMethod` entry per mission and search type points to the accepted version. Workers read these entries; the evaluator publishes verified outcomes and promotions. FORUM receives selected examples through its task copy. |
| Private evaluator Space | Store the sealed reference ledger, cross-mission identities, split membership, secret seeds, frozen rankings, input manifest records, spending and resumable batch steps. Only the evaluator and designated operational processes receive the rights they need. The methods and examples sent to reviewers omit private seeds, lookup keys and sealed labels. |
| Durable artifact archive | Give each retained FITS file, full curve, plot or large trace an immutable object reference with location, version, byte count and SHA-256 in the appropriate Space. Keep compact measurements and conclusions directly queryable as entry fields. Verify an artifact after upload before committing its reference. On retry reuse a verified object. A local cache may be rebuilt from the archive. |

**Limits.** Read the effective limits at startup.

- Core defaults include 64 KiB of entry fields, 192 KiB per commit batch (`maxCommitBytes`) and 64 MiB per Space
  (`maxSpaceBytes`).
- Raise `maxSpaceBytes` and `maxDocBytes` explicitly with `setLimits` when provisioning the evaluator and learning
  Spaces, so multi-thousand-star reference ledgers, cross-match records, manifests and batch journals fit with headroom.
- Measure serialized sizes and provision capacity for the retained population.
- Store one manifest item or learning case per record, so history can be read in pages and single commits stay well
  below `maxCommitBytes`.

**Writes.**

- All producers use consistent unique keys. On retry, compare the stored payload digest.
- Publish a promotion decision and replace the expected active pointer in one transaction.
- Reconcile a lost commit reply before retrying.
- Runs pin the immutable version they started with. A rollback records another decision and restores the previous
  pointer.

**Restart acceptance.**

- Restart the Space service and the worker on the pilot host.
- With an empty worker cache, load the previously active method and approved learning cases, resume an interrupted
  batch from its recorded step, and read a retained plot from the local archive.
- Its SHA-256 must match the digest recorded before the restart.

### Before a task

- Select the last accepted method for its mission and search type.
- Retrieve a bounded set of reviewed development examples by cadence, signal strength, crowding and failure mode.
- Supply their evidence, decisions and verified outcomes to the reviewer in a short reference document.
- Log the selected case IDs and the document hash.
- Give B and C the same frozen reference material, and include it in the snapshot manifest.
- When the task is outside the evaluated scope, reuse the archive, plotting and review machinery and run a local
  calibration before enabling inherited thresholds.

### After a task

- Queue disagreements and a seeded sample of low-ranked cases for follow-up.
- Link new evidence to the original decision.
- A recurring verified mistake can yield a proposed rule, a new numerical feature or a better example for the next
  brief.

**Comparing a candidate version.**

- Replay the candidate version and the active version on identical held-out development stars.
- Compare recovery, top-20 yield, false alerts and cost under the same review budget.
- Freeze the winning candidate and confirm it on fresh, untouched stars before promotion.
- Require the phase's recovery and budget gates and a gain on its preregistered primary measure. Apply the eight-batch
  gain rule when comparing review policies.
- Keep the active version if these conditions fail.

**Preregistration.**

- A single Markdown file in the `transitsieve` repository (`preregistrations/<phase>/<date>.md`), committed and signed
  before the first label of the phase is opened.
- Its hash is recorded in the per-batch journal of the first batch.
- It holds the frozen gain rule, the power analysis assumptions, the primary measure, the budget cap and the
  review-band definition, so a phase cannot redefine them after seeing any result.

### Blinding across tasks

Resolve star identities across missions in the private evaluator, so the same object and its injected variants cannot
enter a test through a retrieved example.

**Identity resolution** uses the Gaia DR4 source_id as the primary key.

- Gaia source IDs are not guaranteed to stay the same between releases, and the TESS Input Catalog carries Gaia DR2
  IDs, so each star is carried to DR4 explicitly:
  - by the archive's cross-release neighbourhood table, where the DR4 data model has one (check it in the Phase 4
    probe);
  - otherwise by a positional match with the proper motion propagated to the DR4 epoch.
- KIC stars reach Gaia through a published Kepler–Gaia cross-match. Name the table and its version, and treat a star
  with no unique match as unresolved rather than guessing.
- The cross-match versions and the resolution path for every star are recorded in the sealed reference ledger.

**Rules.**

- Freeze the retrieval set and all settings before the first of the eight batches.
- Keep sealed dossiers, labels and case-specific feedback out of the example library.
- Once their outcomes inform a change, retire those stars from future independent acceptance sets.
- For a new task type such as supernova detection, start its own labeled development and evaluation sets.

### Example and acceptance test

Suppose confirmed Kepler development cases show that the system repeatedly ranks eclipsing binaries highly when
alternate dips differ in depth.

1. Record the verified cases.
2. Propose an uncertainty-aware odd/even-depth check, and compare its false-alert reduction against the genuine
   shallow planets it loses. The check is concrete and two-sided:
   - compute the depth difference Δ = (depth_even − depth_odd) and its propagated uncertainty σ_Δ from the per-dip
     depth and uncertainty already in the dossier;
   - flag a candidate as eclipsing-binary-likely when |Δ|/σ_Δ ≥ 3, regardless of sign. Whether the reference epoch T_0
     lands on the deeper primary or the shallower secondary minimum is arbitrary, so a one-sided test would miss half
     of the eclipsing binaries;
   - the threshold and the propagation formula are part of the method version and reproduced by the reproducibility
     suite.
3. If it passes the gates, the next Kepler task loads the revised check and its examples.
4. On TESS, run the frozen check and measure its effect again.
5. Demonstrate persistence:
   - start a fresh worker;
   - recover the accepted version and case IDs from the learning Space with an empty worker cache;
   - reproduce the numeric decision on a saved input;
   - roll back to the previous version.

Log model outputs for replay; fresh model generations may vary.

### Code review before freeze

A method version is not frozen on the experimenter's word alone.

- The detector code, the analysis worker, the dossier template and the evaluator changes that the version introduces
  are reviewed in a short FORUM room of their own before promotion, against the motivating cases, the rollback path
  and the reproducibility suite.
- The review records its assent or its required changes against the version's commit hash.
- A version is promoted only after the review has closed and the suite has reproduced the numeric decision on the
  cached inputs in the pinned environment.
- The review room is separate from the comparison rooms and never sees the sealed labels.

## Phase 1 — Calibrate on Kepler DR25

**40-star test.** Start with a 40-star download and replay test. Include a confirmed transiting planet, an eclipsing
binary, an injected signal and a noise control.

**Stratified pilot.** Then construct a stratified pilot across signal strength, period and observed-event count, sized
as below. It includes on-target injections, confirmed transiting planets, off-target events, eclipsing binaries,
KOI-free ordinary field stars, and inverted or scrambled controls.

Proposed sampling fractions, fixed before the download, recorded with the method version, summing to 100 %:

| Stratum | Share |
|---|---|
| On-target injections (INJ1) | 25 % |
| Confirmed Kepler planets | 5 % |
| Off-target events (INJ2) | 5 % |
| Eclipsing binaries (INJ3) | 10 % |
| Ordinary field stars with no catalogued DR25 KOI or eclipsing binary | 30 % |
| Inverted controls | 7.5 % |
| Scrambled controls | 7.5 % |
| Held-out reserve from the same strata | 10 % |

```mermaid
pie showData
    title Proposed Phase 1 sampling fractions (%, slice labels rounded)
    "INJ1 on-target injections" : 25
    "Confirmed planets" : 5
    "INJ2 off-target events" : 5
    "INJ3 eclipsing binaries" : 10
    "KOI-free field stars" : 30
    "Inverted controls" : 7.5
    "Scrambled controls" : 7.5
    "Reserve" : 10
```

- The reserve is used to enlarge the sealed group when the "fewer than 30 eligible positives" rule or the eight-batch
  pool rule fires.
- Cross-check all sampled INJ1/INJ2/INJ3 host stars by period and epoch against the DR25 KOI and Villanova
  eclipsing-binary catalogs in the sealed reference ledger, so any pre-existing real planet or binary on an injection
  host is labeled separately from the injected train.

### Sample size

The sealed group has to carry Phase 2, not only Phase 1.

- Each of the eight batches needs a candidate pool well above the review capacity of 20, proposed at least 100
  candidates, so that a top 20 selects and ranks 11–30 lie inside the pool.
- The eight batches together need the number of reference positives the power analysis asks for (Phase 2).

**Deriving the star count.** Measure two numbers on the 40-star test and the development set:

- candidates per star, after the iterative BLS sieve and the frozen SDE threshold;
- reference positives per candidate.

Set the sealed share so both conditions hold. Expect several thousand stars: ordinary DR25 light curves are small, and
the injection products are taken per star (below). The multi-pass grid CPU time per star (step 2 of the flow) and arm
B's group+merge picture cost scale with this number and are checked before it is fixed. Record the sampling fractions.

**KOI-free field stars.** A KOI-free ordinary field star has no published planet, so any candidate detected on it has
unknown truth.

- Use these stars to measure the review workload.
- Exclude unclassified field candidates from the adjudicated McNemar denominator in primary scoring, so a model is not
  penalized for surfacing a real uncatalogued signal.
- Report sensitivity bounds treating unclassified shortlisted signals alternately as positives and as false positives.

### Products

Kepler supplies modified light curves and reference products for specific experiments, but not for all of them.

**Injections.** The light curves with pixel-level injections can be downloaded.

| Set | Targets | Whole set |
|---|---|---|
| On-target planets (INJ1) | 146,294 | 625 GB |
| Off-target events (INJ2) | 33,978 | 149 GB |
| Eclipsing binaries (INJ3) | 9,856 | 41 GB |

- They are offered as whole sets through wget scripts. The pilot takes only the lines of its sampled stars from those
  scripts; the 40-star test must demonstrate that individual full curves can be retrieved this way.
- If individual injected curves cannot be retrieved within the cap, inject seeded transit profiles into ordinary DR25
  flux series before the pilot preprocessing. Keep their parameters in the sealed reference ledger and score this
  cohort separately.
- The 80 % strict-recovery acceptance target (Phase 1 exit) is computed against the NASA on-target cohort only (INJ1,
  or the locally injected cohort when INJ1 is unavailable).
- The locally injected cohort is reported alongside, but it is a weaker verification than pixel-level recovery,
  because it does not test off-target localization. Pixel-level recovery and off-target localization remain
  unverified where those products are unavailable.
- NASA's flux-level packages contain per-target injection trial results for detection-efficiency studies.
  [NASA product specification](https://exoplanetarchive.ipac.caltech.edu/docs/KSCI-19109-002.pdf)

**Inverted and scrambled controls.** Their light curves are not offered, only the vetting reports and tables. The
analysis worker generates them from the ordinary DR25 light curves of the sampled stars as NASA did
([KSCI-19114-002](https://exoplanetarchive.ipac.caltech.edu/docs/KSCI-19114-002.pdf), sections 2.3 and 2.4).

- **Inversion** normalizes each quarter to a baseline flux of 0 and multiplies it by −1.
- **Scrambling** keeps whole quarters together and swaps the timestamps of quarter blocks after normalization, in one
  of the three DR25 orders:
  - `SCR1`: Q13–Q16, Q9–Q12, Q5–Q8, Q1–Q4, Q17;
  - `SCR2`: Q1–Q4, Q13–Q16, Q9–Q12, Q5–Q8, Q17;
  - `SCR3`: Q16, Q15, … , Q1 (each quarter on its own, reversed), Q17.
- Q17 stays last in all three, and Q0 is not used (the DR25 runs searched Q1–Q17).
- Each moved quarter takes the time span of the position it moves to, keeping its own cadence spacing. The analysis
  worker's test checks one star of each order against the quarter sequence above.
- The transform, the permutation ID (`SCR1`/`SCR2`/`SCR3`) and the seed are recorded in the manifest, and the generated
  curve is a variant of its star.

Verify product availability before assigning a target to an experiment.
[NASA DR25 simulations](https://exoplanetarchive.ipac.caltech.edu/docs/KeplerSimulated.html) ·
[Kepler data products](https://exoplanetarchive.ipac.caltech.edu/docs/Kepler_Data_Products_Overview.html)

### Split and blinding

**Split by star** before development, for example 60 % development, 20 % threshold selection and 20 % sealed
evaluation. All variants and signals of a star stay together.

```mermaid
flowchart LR
    STARS["Sampled stars<br/>(all variants of a star together)"] --> RES["Reserve<br/><i>only when a rule fires</i>"]
    STARS --> DEV["Development 60 %<br/><i>detrending, method changes</i>"]
    STARS --> THR["Threshold 20 %<br/><i>freeze the detection threshold</i>"]
    STARS --> SEAL["Sealed 20 %<br/><i>opened once, by the evaluator</i>"]
    DEV --> FREEZE["Frozen method"]
    THR --> FREEZE
    FREEZE --> SEAL
    RES -.->|"#lt; 30 eligible positives<br/>or too few batches"| SEAL
```

**Hidden from reviewers:** identifiers, sky coordinates, catalog dispositions, injection parameters and validation
reports. Disable external lookup during blinded evaluation.

**Pseudonymization.**

- A stable, per-batch, content-blind mapping from the internal star key to a random opaque ID drawn from the
  method-version master seed.
- The mapping lives only in the sealed reference ledger, and stays there until the evaluator has scored all eight
  batches. It is never written to a dossier, a FILES folder or a FORUM room.
- A dossier carries no coordinate, no mission name, no target metadata, no time origin and no cadence label that could
  be matched against a public catalog by inspection.
- Period, duration and depth are kept, because they are the evidence under review. For the 5 % confirmed-planet
  stratum (and Phase 3 confirmed TESS systems) these numbers can still match a memorized catalog entry silently,
  whereas INJ1 synthetic injections have no public catalog entry to memorize.

**Leakage.** Any model output that explicitly names a mission, KIC/KOI/TIC or coordinate is caught deterministically by
the post-run verifier and logged as an explicit leakage event. It is evaluated both as frozen and under a sensitivity
exclusion of the flagged candidate, or the batch is redrawn if the room's discussion broadcast the identity to the
whole table.

**Freezing.**

- Start the detector with the full light curve, so a missed signal counts as a miss.
- Freeze the search settings, model prompt, budget and matching rule before opening the test labels.

### Matching

- Match each recovered signal to one reference event train by period and epoch.
- Count a **strict recovery** when the predicted midpoints stay within half a transit duration of the reference
  midpoints across the observed span.
- Report half- and double-period aliases separately.
- For the initial acceptance target, use on-target injections with at least three observed events and an expected
  combined signal-to-noise of at least 10, computed from the injected depth, sampling and measured noise independently
  of the search result.
- Report weaker and poorly sampled cases separately.

### Exit

- A repeat run on cached inputs reproduces the numeric result.
- Aim for at least 80 % strict recovery in the stated reference group.

**The DR25 reference.** In the pilot's period range this target is below, not above, what the Kepler science pipeline
achieved. In NASA's DR25 INJ1 table (`kplr_dr25_inj1_plti.txt`, 146,294 on-target injections), for injections with
expected MES ≥ 10 and at least three transits, the pipeline recovered:

- 77.1 % over all injected periods (up to 500 d);
- 84.6 % (8,009 of 9,470) for periods below 100 d, the pilot's range.

Recompute the reference for the exact sample with the same table before freezing the target, and report the pilot's
recovery beside it.

**Reporting.**

- Publish counts and 95 % intervals: Clopper–Pearson exact intervals, since the eligible-positive count is small, with
  the Wilson interval alongside for sensitivity.
- With fewer than 30 eligible positives in the sealed group, enlarge the sample using the frozen selection rule until
  30 are reached or the sealed star budget is exhausted, whichever comes first.
- If the budget is exhausted first, report the comparison as underpowered, and do not adopt or reject the method on
  the recovery criterion alone.
- Diagnose losses by preprocessing, search and review stage.

## Phase 2 — Decide how much AI review to buy

Run three arms on the same blinded Kepler candidate pool, with the same evidence and a final review capacity of 20
signals per arm.

```mermaid
flowchart TD
    POOL["Blinded candidate pool<br/>≥ 100 candidates per batch"] --> A["<b>Arm A</b><br/>SDE, tie-break combined SNR"]
    POOL --> B["<b>Arm B</b><br/>one inexpensive model through FORUM's single calls<br/>groups of 20 + 2 anchors, then a merge pass"]
    B --> BR["B's full ranking"]
    BR -->|"ranks 1–10 kept"| C
    BR -->|"band: ranks 11–30"| FORUM["FORUM room<br/>three models rerank the band<br/>in view mode"]
    FORUM -->|"verified ranking<br/>(else B's order, counted as failure)"| C["<b>Arm C</b><br/>B with the band reranked"]
    A --> TOP["Top 20 of each arm"]
    BR --> TOP
    C --> TOP
```

### The three arms

**Arm A** ranks by the frozen numerical score.

- For the Kepler pilot this is the signal detection efficiency of the periodogram, SDE = (P_peak − mean P)/std P over
  the frozen grid, computed by `transitsieve` from the BLS power (lightkurve returns the power, not the SDE).
- The tie-break is the combined signal-to-noise computed from the matched depth, sampling and measured noise.
- Both are part of the method version and reproduced by the reproducibility suite.
- The SDE definition is recorded with its tolerance in the manifest, so B and C are measured against a baseline that
  can be re-derived from the cached inputs.

**Arm B** ranks with one inexpensive model, which `transitsieve` calls through FORUM's model process with single
calls over MCP (`forum_model_call`), not in a run: no table, no discussion, one prompt and its pictures, one answer.

- Arm B is a plain sequence of bounded requests (groups, then the merge pass) whose prompts, pictures, answers and
  token counts the pipeline records itself.
- **Its access** is chosen on FORUM's page, not in a terminal (decided 2026-12-16):
  1. for an administrator, the installation's providers (FORUM's providers page), or
  2. for anyone else, their own provider key under *Settings → My model access*;
  3. where an administrator chose a subscription's sign-in for the installation (allowed since 2026-12-16), FORUM's
     page says at the choice, and `transitsieve` again before the first call, that its calls are not billed per token,
     that the ledger books them at the price table without a bill to reconcile them, and that the subscription's
     limits and terms apply.
- `transitsieve` holds no provider credential and never reads FORUM's credential store.
- Arm B's and arm C's calls land on the same provider account. Every arm B call carries a tag of its own and FORUM's
  call id in the spending ledger, and the reconciliation separates the two by the ledger, not by the bill.
- A FORUM task holds at most 200 pictures, so arm B's pool per batch is a seeded sample of at most 198 dossiers beside
  the two anchors; the comparison restricts arm A to the same sample.

**Arm C** starts from B and sends a predefined band around its cutoff (initially ranks 11–30) to FORUM for reranking.

- Keep the rest of the ordering fixed.
- Break ties deterministically.

For all arms:

- Keep the three ranked outputs, including abstentions and timeouts.
- Review a seeded random sample below the cutoff to characterize misses.

### Eight batches and the statistics

**Why eight batches.**

- One pool of 20 places cannot separate the arms: they differ by a handful of signals, which chance alone produces.
- Five batches are also too few for an exact batch-level permutation test. With 2⁵ = 32 sign flips, a single tied batch
  (0) or a single −1 batch forces a one-sided p ≥ 2/32 = 0.0625 > 0.05, leaving 5/5 strict wins as the only
  significant outcome.
- The comparison therefore runs on **eight disjoint blinded batches**: 2⁸ = 256 batch-level swaps, smallest attainable
  one-sided p = 1/256 ≈ 0.0039.
- Each batch is a candidate pool of its own (≥ 100 candidates) with 20 places per arm, drawn by star from the sealed
  group. Enlarge the sample by the frozen selection rule until eight batches exist.

**Fixed-sequence gatekeeping.** Family-wise type-I error across the three arms is controlled at one-sided α = 0.05
without multiplicity inflation:

1. Test B against A first, at α = 0.05.
2. Test C against B for adoption, at α = 0.05, only if B passes all gain and budget gates against A.
3. If B does not beat A, C's runs are still scored and reported diagnostically against both B and A, since C inherits
   B's ranks 1–10. A advances unless a separate preregistered confirmation re-anchors C directly on A's band.

```mermaid
flowchart TD
    START(["Eight batches frozen,<br/>labels opened"]) --> BA{"B vs A<br/>McNemar and 2⁸ permutation p #lt; 0.05,<br/>net gain, budget?"}
    BA -->|no| KEEPA["Keep A<br/>(C scored diagnostically only)"]
    BA -->|yes| CB{"C vs B<br/>same tests and gates,<br/>within the cap?"}
    CB -->|no| ADOPTB["Adopt B"]
    CB -->|yes| ADOPTC["Adopt C"]
    KEEPA --> TESS(["Phase 3: TESS"])
    ADOPTB --> TESS
    ADOPTC --> TESS
```

**Within each gated step:**

- Pool the eight batches by adjudicated reference-positive signal (INJ1 + confirmed planets). Report INJ1 only
  alongside, to verify a gain free of catalog memorization.
- Each such signal is in the top 20 of both arms, of neither, or of one only.
- Require both tests to reach p < 0.05:
  - an exact one-sided McNemar test;
  - the exact 2⁸ batch-swap permutation test on paired batch differences, which respects the within-batch competition
    for the 20 places.
- Require also the preregistered minimum net gain. Proposed placeholder, until replaced by the power analysis: at least
  8 more reference positives across the eight batches, and no batch in which the newer arm places 3 or more fewer.
- Anything less is reported as no measured difference.
- Report the per-batch counts, the discordant signals and the paired differences.

**Power analysis.** Before freezing the rule, run the power analysis under an assumed reference-positive density per
batch. Record the assumed density, the minimum detectable difference, the resulting pool size and the analysis script
version in the preregistration.

**Exchangeability.** Treat the eight batches as exchangeable only to the extent that:

- no star and no injected variant appears in two batches, and
- the reviewer pool does not share a model conversation across batches.

If either condition is violated, drop the affected batch and redraw into a spare room rather than pooling it, and
document the redraw in the per-batch journal.

### Arm C in FORUM

Each batch is one document task in its own FORUM room, with the batch's 20 band dossiers in the linked FILES folder as
its read-only source ("Repository and integration with FORUM" has the folders, the limits and the steps).

- Three models assess transit evidence, competing explanations and the next observation, and agree on a ranked report
  with candidate IDs, a canonical fenced `transit-ranking` block and evidence references.
- This uses FORUM's workspace sources, pictures of the task, checker, ballots, run budget and Markdown readback.

**The operator** is a person outside the table.

- They never rank in arm C.
- They look at the same pictures only for preflight legibility.
- They intervene during a run only when reconciliation fails.
- Leakage checks run deterministically after the run, so human judgment never edits or halts a comparison
  mid-flight, except on a broadcast identity leak that requires a redraw.

**Verification and fallback.**

- A small evaluator verifies the fenced ranking, the IDs, contiguous ranks 11–30 and cited numerical values against the
  dossiers.
- Unparseable or failed reports fall back to arm B's ranking and count as failures.

**Redraws.** A batch is redrawn if it cannot be set up or cannot be reconciled: a lost start reply that cannot be
resolved against the room, a room-level identity broadcast, or an unrecoverable partial upload.

- It is redrawn from the sealed group under the frozen selection rule, into one of the pre-linked spare rooms.
- The spent budget for the failed attempt is recorded against arm C as a failure.
- The per-batch journal keeps the failed attempt's records for audit.
- The eight-batch total is preserved; a redrawn batch replaces the failed one only when the redraw completes.

Batch size, review-band selection, astronomy calculations and evaluation are new pilot work.
[FORUM capabilities](../codemode-forum/README.md)

### Measures

| Measure | Definition and comparison |
|---|---|
| Search recovery | Strictly recovered eligible injections / all eligible injections, including misses before review. |
| Review yield at 20 | Adjudicated reference-positive signals (reported both pooled and INJ1-only) among the first 20 of each batch, and summed over the eight batches. Show unclassified KOI-free field signals separately alongside best/worst-case sensitivity bounds. Compare B with A and (gated on B beating A) C with B on the same cases, batch by batch. |
| False-alert workload | Verified false signals shortlisted per 1,000 distinct field stars searched. Report the enriched control sample separately from the natural field sample. |
| Cost | Record calls, tokens, image attachments, billed cost per arm and local CPU time. Divide incremental billed cost by incremental reference-positive signals only when the gated gain is positive. |

### Exit

**Spending cap.** Predeclare a pilot spending cap before any paid run: proposed €40 in total for the eight-batch Kepler
comparison, sized and verified against the single-task rehearsal's measured vision-attachment cost before batch 1
starts.

**Currency.** Freeze the EUR-to-USD conversion rate, the source of the rate and the timestamp of the freeze in the
per-batch journal of the first batch.

- The rate is the European Central Bank reference rate on the freeze date.
- If the chosen provider bills in a different currency pair, take that provider's published rate at the same
  timestamp, recorded either way.

**Allocation.** Reserve the single-model allocation (arm B's group + merge passes) and one redraw buffer first.

```mermaid
flowchart LR
    CAP["Pilot cap<br/>proposed €40"] --> BRES["Arm B allocation<br/>groups + merge"]
    CAP --> BUF["Redraw buffer"]
    CAP --> CNET["Arm C net run allocation"]
    CNET --> R1["Run 1<br/>⅛"]
    CNET --> R2["…"]
    CNET --> R8["Run 8<br/>⅛"]
```

**Spending ledger**, two-tier, in the private evaluator Space, across both model arms:

1. **Real-time per-call booking** from the provider-returned prompt, image and completion token counts multiplied by the
   frozen provider price table. This enforces the cap during execution.
   - Arm C only: explicit slot accounting where FORUM runs a model on a subscription login (`subscription: true`).
   - Arm B likewise where FORUM reaches its model through a subscription's sign-in (see Phase 2); with an API key it is
     billed per token.
2. **End-of-phase reconciliation** against the provider's billing statement or credit delta. Any difference
   (prompt-cache discounts, rounding, reporting lag) is recorded as a spending-ledger variance in the evaluator's cost
   table.

**Run budgets.**

- Each FORUM comparison run gets one eighth of arm C's net run allocation as its `budgetUsd`.
- Stop on exhaustion and mark the comparison incomplete.

**Decision**, under the fixed-sequence gatekeeping rule:

- Keep A by default.
- Adopt B only if B passes the preregistered gain and budget gates over A across the eight batches.
- Adopt C only if B passed and C passes the same gain and budget gates over B, within the approved cap.
- If neither model arm passes its gate, proceed to TESS with the numerical baseline.

## Phase 3 — Test transfer to TESS

### Fields and products

- Select a bounded field observed in multiple sectors, and a separate evaluation field.
- The pilot uses the 2-min cadence TESS light curves as the primary product.
- FFI-only targets are admitted only as a separate cohort, scored separately, because their noise model differs from
  the 2-min targets in ways that affect BLS recovery. Their extraction method is recorded: TESS-SPOC full-frame light
  curves, the Quick-Look Pipeline QLP, or an own extraction such as eleanor.
- Retrieve sector light curves through MAST, recording product family, cadence and sector.
  [TESS data products and access](https://heasarc.gsfc.nasa.gov/docs/tess/data_products.html)

### Blind injections

Published confirmed TESS systems carry (P, D, depth) values that may sit in LLM pretraining corpora, and unresolved
TESS Objects of Interest (planetary candidates, PCs) often occupy a large share of natural top-20 lists.

- Augment the evaluation field with a seeded blind transit-injection cohort in TOI-free 2-min curves, alongside
  confirmed systems and documented false positives.
- Score primary non-memorized transfer on the blind TESS injections plus adjudicated systems.
- Keep unresolved PCs in a separate category, excluded from the adjudicated competition denominator, with
  best/worst-case bounds reported alongside (as in Phase 1).

### Procedure

- Run the frozen Kepler procedure first.
- Record losses by noise, crowding and available observation span.
- Evaluate only periods for which the sampling could have captured the required number of events, and report how many
  targets or signals this excludes.

**Withheld-sector test.** For a shortlisted signal, predict the dips in a withheld sector before opening it.

```mermaid
flowchart TD
    SIG["Shortlisted TESS signal"] --> N{"Covered by<br/>≥ 2 sectors?"}
    N -->|no| SINGLE["Single-sector:<br/>test not applicable<br/>(not a miss)"]
    N -->|yes| PRED["Predict the dips<br/>in the withheld sector"]
    PRED --> OPEN["Open the withheld sector<br/>(pixel cutout if contamination is plausible)"]
    OPEN --> R1["Reproduced on the target"]
    OPEN --> R2["Plausible neighboring source"]
    OPEN --> R3["Covered but missing dip"]
    OPEN --> R4["Insufficient coverage"]
```

- A target is eligible only if at least two sectors cover it.
- Single-sector targets are reported in a separate category ("single-sector, withheld-sector test not applicable") and
  counted as such, not as misses.
- Check nearby sources, and use a small TESS pixel cutout when contamination is plausible.
- Record one of: a signal reproduced on the target, a plausible neighboring source, a covered but missing dip, or
  insufficient coverage.

Fit any TESS-specific changes on the development field and rerun on untouched stars in the evaluation field.

### Exit

- Publish the frozen-transfer result and the adjusted result separately, with the Phase 2 metrics and denominators,
  reporting blind-injection yield and confirmed-system yield side by side.
- Carry AI review into routine TESS use only if it improves review yield on the untouched field (including no
  degradation on the blind-injection cohort) within budget.

**Gate to Gaia.** A candidate may proceed to a Gaia cross-check only with:

- a measured ephemeris, with the full (T_0, P) covariance where available;
- an explicit account of blending and sampling;
- a propagated midpoint uncertainty at the median Gaia DR4 epoch satisfying σ_pred(t_Gaia) ≤ 0.5·D.

Candidates with wider ephemeris drift across the multi-year baseline gap are recorded as
`"ephemeris too uncertain at Gaia epoch"`, rather than folded against smeared Gaia windows.

## Phase 4 — Ask a specific question of Gaia DR4

Retrieve only a small neighborhood and epoch photometry for each shortlisted target that passed the Phase 3
ephemeris-precision gate.

- Use TAP/ADQL for the source list and DataLink for epoch products.
- Record release, match separation, observing epoch and alternative matches.

**Reachability probe.** Before the first Gaia query, run a small probe against the DR4 TAP service (a known transiting
host and its epoch-photometry window).

- Record the response, the schema version and the DataLink product format.
- The phase does not start until the probe succeeds and the recorded schema matches the one the analysis worker is
  built against.
- If DR4 table or DataLink column definitions differ from the pre-built worker, adapting the worker requires promoting
  a new `MethodVersion` under the code-review and reproducibility gates before any candidate is queried.

**Time and ephemeris.**

- Account for proper motion.
- Convert all mission timestamps onto one common barycentric `BJD_TDB` time scale before folding: `BKJD` and `BTJD` are
  on `BJD_TDB`, Gaia epoch photometry is on `BJD_TCB`.
- Propagate epoch and period uncertainty, including the covariance Cov(T_0, P) across the ΔN elapsed orbits, to each
  Gaia observation date.

[Gaia archive paper](https://arxiv.org/abs/2612.02808) ·
[DR4 documentation](https://gea.esac.esa.int/archive/documentation/GDR4/index.html)

**Judgment.**

```mermaid
flowchart LR
    EPH["Ephemeris T₀, P<br/>with Cov(T₀, P)"] --> PROP["Propagate to each<br/>Gaia visit (BJD_TDB)"]
    PROP --> WIN["Predicted transit windows"]
    VIS[("Gaia DR4<br/>epoch photometry")] --> CNT["Visits inside / outside<br/>the windows"]
    WIN --> CNT
    CNT --> V1["Supporting dimming"]
    CNT --> V2["Tension under adequate<br/>sensitivity and timing"]
    CNT --> V3["Ambiguous source or timing"]
    CNT --> V4["No usable coverage<br/>(no negative weight)"]
```

- Count independent Gaia visits inside and outside the predicted windows.
- Compare flux and uncertainty against the local out-of-transit level.
- Record one of: supporting dimming, tension under adequate sensitivity and timing, ambiguous source or timing, or no
  usable coverage.
- A gap carries no negative weight.
- Check Gaia's published candidate catalog before describing a signal as potentially new.

[Gaia DR4 transit study](https://arxiv.org/abs/2612.03385) ·
[Gaia catalog integration](https://exoplanetarchive.ipac.caltech.edu/docs/GaiaMission.html)

### Exit

- Verify the coverage logic against known transits plus deliberate gap cases.
- Every Gaia judgment must trace to actual visit times and uncertainties.
- The final deliverable is a ranked candidate list with evidence, alternatives, cost and a proposed independent
  follow-up.

## Scope of later experiments

### Visual review of large candidate pools

In the pilot, arm C reviews only the 20 band dossiers on B's ranks 11–30, and the task holds their sheets in `view` mode
(implementation plan F2, on big since 2026-12-06): every call gets the picture index, and each model requests up to 12
sheets per `VIEW` step and 24 per work item.

The same mode holds up to 200 pictures a task, so a later experiment can give arm C a whole candidate pool, or a pool
with reference sheets beside it, and let the models choose what to inspect instead of reranking a fixed band.

Before it does, measure on development batches, and freeze those limits with the experiment:

- how many sheets the models actually request;
- whether 24 per work item covers a pool of that size;
- how the vision cost per run grows with the pool.

### Gaia astrometry

It would require orbital fits, competing stellar-binary solutions and an independent benchmark of known companions.

### Historical supernova searches

They would require a transient detector, dated event labels, host-galaxy context and controls. No single catalog plays
the part Kepler DR25 plays for transits (labeled truth, injections and controls in one release); the roles split across
archives:

| Role | Source | Use |
|---|---|---|
| Registry of known events | Transient Name Server (TNS, the IAU registry since 2016); before 2016 the CBAT list and the frozen Open Supernova Catalog | Decide "known or new" by position and time, as Phase 4 checks Gaia's candidate catalog |
| Calibration set | ZTF Bright Transient Survey (spectroscopically near-complete to about 18.5 mag) | Measure recovery *and* false alerts, because its completeness is known; the counterpart of DR25 |
| Same instrument and epoch | Gaia Science Alerts (2014 to early 2025) | Reference for a search in DR4 epoch photometry (2014–2019) |
| Independent confirmation | ASAS-SN, ATLAS, Pan-STARRS/YSE; the ZTF brokers ALeRCE, Fink, Lasair | Light curves and classifications from other surveys; Rubin/LSST later, once its alert archive is checked |
| Injections | SALT2/SNCosmo templates injected into real light curves or images; the simulated PLAsTiCC and ELAsTiCC sets | Recovery as a function of brightness, host offset and cadence |
| Controls (impostors) | AAVSO VSX and Gaia variability classes (recurrent variables, cataclysmic variables), Milliquas (AGN flares), Minor Planet Center (asteroids), SIMBAD | Events that look like a supernova and are not, the counterpart of inverted and scrambled Kepler light curves |
| Host context | NED, GLADE+, Legacy Survey DR10 photometric redshifts | Whether brightness and distance fit a supernova's luminosity |

A supernova is usually not a Gaia source with a long light curve and cannot be folded on a period. The search starts
from positions (Gaia epochs near known galaxies, sources that appear), and truth comes from a cross-match in position
and time against TNS and the Bright Transient Survey. Blinding then resolves identities per event rather than per star
(see *Blinding across tasks*).

Both Gaia astrometry and supernova searches can reuse the archive manifest, dossier format and FORUM review interface.
Each needs its own calibration before scientific use.
