# Transitsieve implementation plan for search accuracy and GPU acceleration

12 December 2026 · Proposed work for the Ryzen 7 3700X, 64 GB RAM and GeForce GTX 1660 Ti (6 GiB).

**First decision.** Can this workstation process more complete Kepler light curves per hour while preserving
the scientific decisions of the CPU search? Keep Astropy as the reference and the default until the comparison
is complete. Ship the CPU improvements independently if CUDA adds little. No speedup has been measured on this host.

This extends T2–T6 of the [implementation plan](transitsieve-implementation-plan-2026-12-05.en.md).
The [pilot plan](exoplanet-transit-search-plan-2026-12-05.en.md) governs scientific acceptance.
All implementation paths below belong to [transitsieve at the reviewed revision](https://github.com/jeamy/transitsieve/tree/d0de63563a2b0becd2dc88000615ae2a57901d6b).
Only this document lives in phi-spaces. No FORUM changes, paid calls or new archive downloads are needed for the benchmark.

**State (18 December 2026).** Reviewed against the completed Phase 1 and Phase 2 records and the Phase 3 TESS plan
([transitsieve-phase3-tess-plan-2026-12-18.en.md](transitsieve-phase3-tess-plan-2026-12-18.en.md)):

- **Done and adopted:** G1's global bipartite assignment (bitmask DP in `evaluate/match.py`, `ff407c7`), single-pass
  signal indexing, and Phase 1 threshold governance (`preregistrations/phase1/2026-12-14.md`, sealed `kepler-5` INJ1
  strict 152/169 = 89.9 % vs DR25 153/169); G3/G4/G5 superseded in `5bce672` by a zero-dependency native FP64 CUDA
  library (`analysis/bls.cu`, `nvcc --fmad=false`, loaded via `ctypes` in `analysis/cuda.py`) that preserves Astropy's
  exact cadence summation order without atomics (`__match_any_sync` + `__shfl_sync`), handles the full 0.5–100 d grid
  with automatic shared-to-global workspace fallback and OOM batch halving, and matched Astropy with zero digest
  conflicts across the open panels and the 896-task sealed run (~77.6 s/task on GTX 1660 Ti, 19.3 h total).
- **Dropped or deferred:** the 24 GiB `prepare_series` mmap cache (BLS is > 99.5 % of runtime), compute-profile
  execution roots and the unused short-period `Banded` split (`cuda_bls.py`), mixed-precision G6 (Turing `sm_75` keeps
  1:32 FP64 phase folding, while pure FP64 CUDA already runs overnight with exact parity), and G8.4/G8.5 (adaptive grid
  and full TLS). Further GPU work stays inside FP64 `bls.cu` (multi-warp folding, parallel prefix scan and larger block
  sizes for TESS's 240 bins/day and CVZ cadences).
- **Committed (transitsieve 3384b03, 18 December 2026):** the warp-per-period rewrite of `bls.cu` and the threshold
  replay (`analysis/trace.py`, `analyse --traces`). 227 tests pass, the 5 GPU tests too; the four sample-40 stars with
  kepler-5 records replay on the new kernel to records identical to the stored CPU ones (474.5 s wall for the four).
- **Carried into Phase 3:** compact threshold replay (`analysis/trace.py`) for TESS threshold calibration, per-system
  CPU/CUDA stage timings on the five TESS smoke systems (P3.3), and local transit refinement with $(T_0, P)$ covariance
  (G8.2) for the Gaia DR4 ephemeris gate (P3.12).

## 1. Decisions and order of work

| Step | Depends on | Deliverable | Exit evidence |
|---|---|---|---|
| G0 | T2–T6 | CPU baseline and fixed development manifests | Stage timings and replay report |
| G1 | G0 | Versioned evaluator and frozen comparison cohort | Matching fixtures and before/after counts |
| G2 | G0 | Prepared-series cache, signal index and threshold replay | Identical CPU decisions on cold and warm runs |
| G3 | G0 | Spectrum interface and isolated result stores | Existing CPU tests pass without CUDA installed |
| G4 | G3 | Short-period CUDA prototype with CPU remainder | Full spectrum comparison and memory profile |
| G5 | G4 | Medium and long periods where profitable | Boundary tests and per-band timings |
| G6 | G5 | Optional mixed precision and deterministic replay | Error distribution and decision differences |
| G7 | G2, G3, G4 | Bounded CPU/GPU scheduling, recovery and limits | Restart, out-of-memory and fallback tests |
| G8 | G1, G2 | Separate experiments on detection algorithms | Paired changes by signal and loss stage |
| G9 | G1–G4, G7 | End-to-end decision for each proposed configuration | Signed comparison, selected profile and rollback test |

G5, G6 and G8 are optional for the first release. A short-period GPU backend with an explicit CPU remainder
can qualify on its own. Run G8 on the CPU first. Compare any proposed GPU version of a new method to that
same method on the CPU. Keep the sealed and reserve splits out of every optimization step.

## 2. G0 — Establish the CPU reference

Pin `config/method-kepler-5.toml`, the source tree, lockfile, catalog and input digests. Preserve previous records.
The reference uses the logarithmic grid, oversampling 2, five phase bins per shortest box, a 1 h floor,
a stellar duration ceiling with a 15 h fallback, a 25% duty cap, five candidates and at most ten passes.
The detection score is the SDE of the locally normalized spectrum. Preserve raw SDE separately.
At a span of 1,460 days the existing grid has 371,304 periods. Derive the actual grid for each star.

1. Record OS, CPU affinity, physical and logical topology, RAM, available disk, GPU name, free VRAM,
   driver, CUDA runtime, compute capability and any other GPU workload. Save output from `lscpu`,
   `free -h`, `nvidia-smi` and `uv run transitsieve env` with the run. Capture the effective worker limits.
2. Run `uv run pytest` in the locked environment. Start with the existing synthetic golden fixture and
   `sample-40`. Draw a seeded, stratified 200-star panel from Phase 1 development only. Include INJ1,
   INJ2, INJ3, confirmed systems, field stars, inverted and scrambled controls. Record missing strata.
   Keep 50 of the 200 aside for a final engineering check. Keep stress fixtures separate from throughput estimates.
3. Instrument `analysis/run.py` and `analysis/search.py`. Measure read, preparation, variability removal,
   planning, each spectrum call, normalization, masking, measurement and record writing separately.
   Time evaluation and dossier generation separately. Existing `search_cpu_s` includes measurement.
   Use monotonic wall time for throughput, process CPU time for CPU cost and synchronized CUDA events for kernels.
4. Extend `scripts/method-cost.py` or add `scripts/benchmark-search.py`. Run one warm-up and at least three
   paired timed runs in alternating order with identical task lists. Separate first compilation, cold prepared
   cache and warm cache. Use fresh output roots so resume cannot skip work. Count failures and retries.
5. Report stars/hour, passes/star, periods/second by band, median and p95 wall time per star, batch wall time,
   peak host and device memory, queue wait, transfer time and CPU duty. Compare against both a single worker
   and the fastest permitted parallel CPU configuration. Use the latter for adoption.

If the fraction of wall time spent in the accelerated stage is p, the idealized speedup for a sequential
pipeline with stage speedup s is 1 / ((1 − p) + p/s). Use this as a planning check. Overlapping workers
require a direct batch measurement. Stop expanding CUDA coverage if another stage dominates.

## 3. G1 — Make recovery comparisons interpretable

### Threshold decision

The [sample rule](https://github.com/jeamy/transitsieve/blob/d0de63563a2b0becd2dc88000615ae2a57901d6b/config/sample-phase1.toml)
targets 85% during threshold selection. The pilot specifies 80% for Phase 1. The repository reports
142, 145 and 146 strict recoveries out of 175 at SDE 10, 9.5 and 9.0. None reaches 85%.
The recorded fallback chooses 9.0. The operational decision chose 9.5 because 9.0 added one recovery
and 28 controls with a detection. A control detection alone does not establish a false positive.

Preserve both the original rule and this deviation in a dated decision record. Keep 9.5 for engineering
comparisons. Before sealed evaluation, record which rule governs the primary result and who approved it.
Label any revised rule as an amendment. Report the other threshold as a prespecified sensitivity analysis
only if included before opening. Never choose between them from sealed outcomes.

### Matching and eligibility

- In `evaluate/match.py`, retain `judge()` and group INJ3 rows by train. Build a bipartite graph of
  admissible train-group/signal pairs. Collapse duplicate edges by match class and worst offset.
  Maximize strict matches, then alias matches, then minimize total worst offset. Break exact ties by stable
  group and signal keys. With five signals a dynamic program over used-signal bitmasks is sufficient.
  Allow unmatched groups. Compare with exhaustive enumeration on tiny random graphs.
- Regression fixture in `tests/test_evaluate.py`: span 0–100 d, all periods 10 d, durations 0.2 d,
  reference epochs 1.00 and 1.09 d, signal epochs 1.00 and 0.94 d. Require A → 2 and B → 1.
  Also cover equal costs, missing durations, no events, reversed input order and strict versus alias conflicts.
- Freeze a comparison cohort using the baseline quality cuts, event coverage, noise estimator and physical
  cuts in `evaluate/eligibility.py`. Store membership and reasons in the evaluator's private ledger.
  Report NASA eligibility, fixed baseline eligibility and current-method eligibility separately.
  Show entrants and exits when the latter changes. Keep missed searches in the denominator.
- Give the evaluator a new digest. Rescore saved CPU candidates before changing detection. Publish aggregate
  counts of altered assignments and separately count changes caused by eligibility. Never overwrite old scores.

## 4. G2 — Remove repeated CPU work

**Prepared series.** Extract the exact output needed from `prepare_series()` in `analysis/run.py`.
Use read-only NumPy arrays with memory mapping and a small versioned manifest. Include original quality-cut
times for evaluation, aligned uncertainties, trend, quarter, diagnostics and the transform history.
Preserve the order of normalization, scrambling, clipping, detrending, inversion and variability removal.
Key entries by source checksums, variant and transform seed, stellar row, preparation parameters including
duration dependencies, code and environment digests. Keep the original method digest on final records.

Start with a 24 GiB host cache budget. Measure actual resident memory and disk usage. Evict least recently
used inactive entries. Write to a temporary directory, verify shapes, types and checksums, then atomically
publish. Treat partial or corrupt entries as misses. Test concurrent writers and interrupted preparation.
Never store reference labels, pseudonym mappings or split assignments in this cache.

**Signal index.** Replace the scan of all Signal records per curve in `evaluate/run.py:signals_of` with a
single index per immutable input snapshot. Reuse the grouping pattern in `blinding/run.py`. Pass each worker
only the matching signals in index order. Check missing, duplicate and stale method records.

**Threshold replay.** For configurations differing only in the stopping threshold, run to the lowest
threshold once. Save each pre-merge peak, raw and normalized SDE, mask digest, repeat decision, candidate
count and stop reason. For each higher threshold take the prefix ending before the first score below it.
Equality passes. Respect empty masks, invalid spectra and both caps. Rebuild aliases and measurements
from that prefix, including the list of other candidates. Later passes can have higher scores.

Test the sequence 17.3, 11.2, 9.7, 9.2, 8.8 and a non-monotone sequence with a late high peak.
Compare all records against independent runs at 10, 9.5 and 9.0 after excluding timing and run IDs.
Reject reuse if any other search parameter, input or implementation differs. Persist compact traces by
default. Keep full spectra only for selected diagnostics.

## 5. G3–G5 — Implement the spectrum backend

### G3. Keep the existing search in control

Introduce `src/transitsieve/analysis/backends/{base,astropy_cpu,cuda_bls}.py`.
Move the current Astropy call into the CPU adapter. Keep grid construction, the sieve loop, global normalization,
SDE, stop rules, masking, alias handling and measurement in common CPU code. A backend receives a prepared
pass and its exact Plan. It returns one Spectrum in the original period order.

```python
class SpectrumBackend(Protocol):
    def spectrum(self, t, y, dy, plan: Plan, objective: str, oversample: int) -> Spectrum: ...
```

Return power, duration, transit time and depth for every period. Validate lengths and units. Do not select
local winners across periods or normalize individual chunks. The interpolated block medians, MAD floor and
global SDE require the combined spectrum. Use the same first-maximum tie rule. Keep one period index across
all blocks. Preserve the time origin used by the pinned Astropy version when the earliest samples are masked.

Add proposed CLI options `--compute-profile PATH` and `--backend cpu|cuda|auto`. Default to CPU.
Lazy-load optional CUDA support. Confirm dependency approval and Python 3.13, driver and sm_75 compatibility
before adding a pinned CuPy extra in transitsieve. CPU installation and CI must work without the extra.
Use CuPy RawKernel for the prototype. A cuvarbase comparison is optional and requires separate parity tests.

Use separate record roots per execution fingerprint during validation. Include the method, source tree,
lockfile, runtime, device, kernel source, compiler flags, precision, dispatch map and fallback policy.
Check these at resume and merge. The current method TOML digest alone cannot distinguish backend runs.
Keep scientific changes under distinct method versions. Keep machine-specific timing outside scientific digests.

### G4. Start with short periods

1. Inspect the fast BLS source of the locked Astropy wheel. Freeze small reference outputs for weighted and
   unweighted inputs. Match its centering, bin rounding, duration discretization, circular padding,
   likelihood objective, positive-depth rule, empty windows, tie order and epoch conversion.
2. Upload time, flux, uncertainty and period vectors once per curve where possible. Update the active mask
   after each accepted peak. Match the CPU's compacted sample order. Read the actual duration subsets from
   `Plan.blocks`. Subdivide each block at dispatch boundaries without rounding periods.
3. For each trial period, fold active times, accumulate weight and weighted flux by phase, form circular
   prefix sums and evaluate each permitted box. Derive out-of-transit sums from totals. Reject windows
   without valid weight on both sides. Reduce to the best box per period with a deterministic tie key.
4. Start in FP64 with fast math disabled. Use a fixed reduction order for the reference kernel.
   Compare 128 and 256 threads per block and chunks of 512, 2,048 and 4,096 periods. Avoid a dense
   period-by-cadence array. A 371,304 by 71,500 FP64 array alone would need about 198 GiB.
5. Route periods above 10 d to Astropy initially. Concatenate by grid index and run the unchanged sieve.
   Profile folding, collisions in histogram updates, scans, reductions, transfers and occupancy separately.

### G5. Expand only where measurements justify it

At a one-hour minimum duration and five bins per hour, budget roughly 120 bins per day of trial period.
These figures cover two accumulators only. Include padding, scan workspace and reduction scratch in launch checks.

| Period | Approximate bins | Two FP32 arrays | Two FP64 arrays |
|---|---:|---:|---:|
| 10 d | 1,200 | 9.38 KiB | 18.75 KiB |
| 40 d | 4,800 | 37.50 KiB | 75.00 KiB |
| 100 d | 12,000 | 93.75 KiB | 187.50 KiB |

[Turing shared memory limits](https://docs.nvidia.com/cuda/turing-tuning-guide/index.html) allow up to
64 KiB per block with explicit opt-in above 48 KiB. Query device limits at startup. The 10 and 40 d
boundaries are initial benchmarks. Dispatch by actual byte count, occupancy and measured time.
Reducing the number of periods per launch does not fix a single block that exceeds shared memory.

- Short periods use block-local histograms where they fit.
- Medium periods compare tiled and global-memory scans against CPU. FP64 can exceed the limit below 40 d.
- Long periods use bounded global workspace or CPU. Preserve phase wrap and boxes spanning tile boundaries.
- Test periods immediately around every routing boundary, the maximum duration and the last partial chunk.
  Assert that each index is evaluated exactly once. Freeze the selected routing table before validation.

## 6. G6–G7 — Precision, scheduling and recovery

### G6. Change one numerical choice at a time

Turing has limited [FP64 throughput](https://docs.nvidia.com/cuda/archive/13.2.0/cuda-programming-guide/05-appendices/compute-capabilities.html).
Keep time, period and phase in FP64. For normalized flux near unity, form residuals in FP64 before trying
FP32 storage. Preserve the weight and depth units. If scaling to ppm, scale uncertainties consistently and
restore the exact objective convention. Compare FP32 storage with FP64 accumulation first, then test FP32
histograms separately. Test shuffled launch order and repeated execution for nondeterministic sums.

Compare full spectra including nonfinite locations, highest competing peaks, phase modulo period,
depth, duration, SDE, decision margins, masks and downstream passes. Use absolute and relative tolerances
fixed from CPU replay before GPU tuning. Record their values per field in the validation manifest.
Test zero MAD, gaps, nearly equal peaks, threshold equality, shallow transits and phases on bin edges.
A small power error can change all later masks. If a near-tie or threshold guard fires, recompute the
whole pass on CPU before masking. Calibrate guard widths on development cases and count all such reruns.
If differences escape the guard, disable that precision profile and retain the failing case.

### G7. Bound resources and preserve machine policy

Proposed local profile in `config/hardware-ryzen3700x-gtx1660ti.toml`, for benchmarks only:

```toml
[compute]
backend = "cpu"
prepare_workers = 3
queue_depth = 2
cache_gib = 24

[gpu]
device = 0
workers = 1
streams = 1
memory_limit_mib = 4608
period_batch_size = 2048
threads_per_block = 128
precision = "float64"
allow_cpu_fallback = false
```

- Keep `limits.py` authoritative. Count preparation, GPU host and finalization processes against the same
  budget. Respect affinity, nice level and CPU share. Leave existing environment overrides unchanged.
  Record queue starvation under throttling before proposing a different scheduler.
- Spawn one long-lived process that owns the CUDA context. Initialize CUDA inside it. Pass read-only array
  descriptors through bounded queues. The CPU prepares the next star while the GPU processes the current one.
  Start with one stream and test two only if transfers stall execution. Use bounded pinned buffers.
- Cap allocations at the smaller of the profile limit and available device memory after a safety reserve.
  Include cached allocator blocks and monitor total device use. On allocation failure, release unused buffers,
  halve the chunk and retry down to the declared minimum. Record each retry.
- Explicit CUDA mode fails cleanly on unsupported hardware or exhausted retries. In approved auto mode,
  restart the affected curve from the beginning on CPU in a separate attempt. Record actual routing and cause.
  Distinguish planned CPU bands from unexpected fallbacks. Publish only one complete result per curve.
- Kill the worker during transfer, during a pass and before commit. Verify bounded retries, no duplicate
  signals, no partial cache hits and identical resumed decisions. Test GPU absence in CPU-only CI.

## 7. G8 — Improve detection in separate experiments

Run each change against the same baseline with a distinct method ID. Hold the evaluator and cohort fixed.
Report gains and losses by period, duration, expected SNR, crowding, pass and multiplicity.

| Experiment | Implementation | Required check |
|---|---|---|
| Event overlap | In `analysis/search.py`, use period proximity to propose repeats or harmonics. Compare observable event windows one-to-one across the full span, excluding gaps. Store overlap counts, drift and merge reason. | Keep 10 d and 20.02 d trains with common epoch and 3 h durations distinct over 1,460 d. Merge a true aligned harmonic. Test similar periods with different phases. |
| Local refinement | Fit period, epoch near mid-span, duration and depth around independent peaks. Use exposure-integrated boxes first. Save covariance and the original grid solution. | Compare worst midpoint error at both ends, strict recovery and mask changes. Flag singular fits. |
| Multiple planets | Compare existing buffered masks with fitted transit subtraction and a joint refit. Preserve raw inputs and log removed cadence fraction. Fall back to masks on failed fits. | Inject overlapping trains, near resonances and unequal depths. Measure secondary recovery and spurious residual peaks. |
| Adaptive grid | Compare a coarse scan plus local refinement against exhaustive BLS. Keep independent peak neighborhoods and a full-grid audit subset. | Account for changed SDE statistics. Calibrate separately. Report weak and short events lost before refinement. |
| Transit templates | Run local TLS on a bounded candidate set and full TLS on a small independent development subset. | Quantify selection losses, extra runtime and false alerts. Keep this optional until justified. |

For the first experiment, try 90% event overlap as a development setting. Require enough covered cycles
and inspect independent residual dips before merging. Track ambiguous pairs separately. Check whether merging
only after the five-candidate cap causes losses. Change that cap policy in its own experiment.

## 8. G9 — Release decision and handoff

Run the following matrix on the reserved engineering panel, then replay the proposed winner on all available
development stars. Keep the pilot's sealed labels closed. Never reuse tuning outcomes as independent evidence.

| Comparison | Quantity isolated |
|---|---|
| Original CPU vs indexed and cached CPU | CPU engineering benefit |
| Optimized CPU vs short-band GPU with CPU remainder | Value of the first kernel |
| Short-band vs expanded GPU coverage | Value of each additional band |
| FP64 vs mixed precision on identical routing | Numerical risk and throughput |
| Baseline vs each G8 method on CPU | Scientific change |
| Selected G8 method on CPU vs same method on GPU | Final backend equivalence |

**Proposed release criteria.** Freeze these before the held-back engineering check. Require zero unexplained
changes to accepted peak indices, pass counts, masks, aliases, strict matches, control decisions and deterministic
Arm A top-20 membership where available. Require all numeric fields within the recorded tolerances.
Report per-star differences even when aggregate recovery is unchanged. Require successful restart and
memory-limit tests. Any unexpected fallback invalidates a pure GPU timing claim.

Promote a hardware profile only if median end-to-end throughput improves by at least 20% over the optimized
parallel CPU baseline at equal host limits across three paired runs, with no regression in a majority of pairs.
Report raw times and uncertainty. Repeat inconclusive comparisons. This is a proposed engineering threshold,
independent of the pilot's science criteria. If it fails, retain CPU and publish the bottleneck breakdown.

**Artifacts.** Store the task manifest digest, environment, code and kernel digests, stage timings,
peak memory, paired differences, fallback counts and selected profile in a versioned benchmark report.
Keep individual reference identities in the private evaluator store. Publish aggregates and synthetic
regressions. Revert by selecting the CPU profile and its matching record root. Verify replay before resuming.
No migration should destroy earlier results.

**Before T7–T10.** Use observed development yield to simulate eight disjoint pools of at least 100 signals.
The nominal 900 sealed stars need at least 800 candidates in total, and the per-batch constraints still apply.
Freeze the reserve rule, power analysis, threshold amendment, code review and preregistration before opening.
Keep the Phase 1 aggregate decision separate from Phase 2 label access. Freeze all eight rankings before
reviewers can see outcomes. For new blinded batches use a private pseudonym seed independent of sampling.

Evaluate a feature-based numerical ranker as an exploratory comparator to SDE before changing the planned
arm tests. Ensure the merge contains at least 30 candidates when it determines ranks 11–30. For TESS,
derive eligibility from actual covered events and rerun memory planning for its shorter durations.
For Gaia, propagate the fitted epoch-period covariance to each visit and check photometric sensitivity
before treating a missing dip as evidence. These follow-ups require their own scientific decisions.
