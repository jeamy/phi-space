# A calibrated exoplanet transit search with Kepler, TESS, Gaia and FORUM

Proposed pilot, 5 December 2026. The first decision is whether a low-cost model improves the shortlist a person can inspect. Kepler supplies a controlled experiment, TESS tests transfer to a different instrument, and Gaia DR4 supplies independent measurements for individual candidates. All sample sizes, budgets and acceptance targets below are proposed pilot settings. No archive run or measured performance is claimed.

## Responsibilities and flow

1. An archive worker selects a bounded sample, records the query and product versions, and caches the original files. Use a target list for calibration and a sky cone with explicit target and byte limits for a field search. Count matches before downloading. Record truncated fields and missing products. Resume interrupted downloads from the manifest and verify checksums before reuse.
2. A local analysis worker reads time, flux, uncertainty and quality flags. Preserve originals, record quality cuts, normalize each observing segment, mask gaps and compare detrending settings on development data. Search for periodic dips with Box Least Squares. Save period, reference epoch, duration, depth, their uncertainties where available, event count, individual dips, odd/even depths, secondary eclipses, and raw and phase-folded plots. Link each measurement to its input and algorithm version.
3. Reviewers receive a pseudonymous dossier per signal. Their response names the candidate, priority, evidence, strongest alternative and one next action. Supported actions include requesting another sector, checking nearby stars, deferring for lack of coverage and shortlisting for human review. The analysis worker carries out measurements. A reviewer can abstain.
4. A separate evaluator joins frozen predictions to the hidden reference ledger and reports accuracy, observing coverage and cost. Preserve all candidates, decisions and rejected cases so that each stage's losses can be audited.

## Repository and integration with FORUM

The pipeline is a repository of its own, `transitsieve`, beside phi-spaces as forumsky is. It is Python (astropy, astroquery, lightkurve) and holds the archive worker, the analysis worker, the dossier writer and the evaluator. phi-spaces gets no astronomy code and no new dependency. FORUM and FILES are used as they run, through their MCP endpoints, by one person's sign-in.

| Where | What it holds |
|---|---|
| The pipeline's machine | Cached archive files, the manifest, all measurements and plots, the hidden reference ledger, the frozen rankings of arms A and B. The ledger never leaves it. |
| A FILES workspace `transit-pilot` | `reference/batch-<n>/`: the pseudonymous dossiers of one batch and an `index.md` that lists them. `archive/batch-<n>/`: the same dossiers, kept for the record outside the linked folders. `project/`: the ranked reports FORUM saves. The plot sheets do not go here: they are added to the task as pictures. |
| A FORUM room `transit-pilot` | Linked once by its owner to `reference/` (only read) and `project/`. One document task per batch. Web search is switched off for the room during blinded evaluation. |

A task's copy of the workspace takes at most 400 files and 4 MB of text, each text file up to 200 kB, so a batch has a folder of its own and a dossier stays a few kB.

**Plots are part of the evidence.** A binned table carries the folded dip, but not what a reviewer reads off a picture: the shape of each single event, a trend or a jump beside a dip, whether odd and even events differ in form, how the dip sits in the raw curve. The reviewers therefore get both. Each dossier carries its numbers as text, including the phase-folded light curve as a short binned table, and names its plot. Each signal has one plot sheet with fixed panels: the raw curve with the events marked, the detrended curve, the phase fold, odd against even, the phase of a secondary eclipse, and the single events side by side. Axes, scales and panel order are the same for every signal, and the sheet shows the pseudonymous ID only.

FORUM shows pictures to models as pictures of the task: JPEG without metadata, at most 400 kB and 1568 pixels on the longer side, twelve a task. A sheet of 1568 × 780 pixels holds one signal; two are stacked into one picture, so the 20 signals of a review band are ten pictures. The pipeline renders them as plain JPEG (no Exif, no comment; FORUM refuses others) and adds them with `forum_image_add`. Before the first round a model that takes pictures describes each one, every model reads the descriptions, and the pictures themselves go to the models that take them. All three models of arm C and the single model of arm B must take pictures, and arm B's model gets the same sheets with the same dossiers, so both arms see the same evidence. A model's description of a sheet is evidence of what it saw: the evaluator keeps the descriptions with the batch.

**One batch, step by step.** The pipeline does every step but the acceptance.

1. It freezes the batch: arm A's and arm B's rankings, the dossiers and the plot sheets of the review band. It writes the dossiers twice with `files_mkdir` and `files_write`: to `archive/batch-<n>/`, where they stay, and to `reference/batch-<n>/`, which must be empty of other batches (step 3).
2. It creates the document task `batch-<n>` with `forum_task_create`: `workspace: true` takes the copy of the linked folders as they are then, `criteria` fixes what the ballots rate, and the brief is the same for every batch: rank these signals, give for each the transit evidence, the strongest alternative and the next observation, cite candidate IDs, the dossier lines and the plot panels used.
3. It clears `reference/`. A task keeps the copy it took when it was created, so the folder is needed no longer. First `forum_room` must list the task with a workspace source whose number of files is the number written plus what `project/` held (the copy takes both linked folders; the pipeline lists `project/` before step 2); a mismatch stops the batch with nothing removed. Then the pipeline removes each file of `reference/batch-<n>/` with `files_remove` and the version its `files_write` returned, and last the empty folder. FILES gives a connection no move (a move needs the owner's role, which a connection never holds), so the record is the copy in `archive/`, written in step 1. A removal cut off is finished on the next start: the manifest names what was written, `files_list` what is left.
4. It adds the ten plot pictures to the task with `forum_image_add`, each under an ID of its own, so a retry adds nothing twice, and reads from `forum_room` that the task holds ten.
5. It starts a run on the task with three models and the batch's budget (`forum_run_start`), follows it with `forum_wait` and reads the ranked report with `forum_result`.
6. The evaluator checks the report against the dossiers: every ID exists, every rank is used once, every cited number is in the dossier it names. A report that fails counts as a failure and the batch keeps arm B's order.
7. The person looks at the report and the plots, accepts the version in FORUM and saves it to `project/`. Only then does the evaluator open the batch's labels.

Before step 1 the pipeline lists `reference/` and refuses to go on while anything is in it, so a task's copy is always exactly one batch beside the saved reports in `project/`, one per finished batch, and the limit of 400 files is not reached by the number of batches that have run.

**What the pipeline needs from FORUM.** `workspace` and `criteria` on `forum_task_create`, the tool `forum_image_add` and a task's sources and pictures in `forum_room` exist since 2026-12-05 (`codemode-forum/server/forum-tools.ts`, held by `tests/mcp.test.ts`); they reach big with FORUM's next deploy. The pipeline needs one sign-in in a browser per MCP connection, to FILES and to FORUM, and its runs count against the daily cap the person set for the connection.

## Phase 1 — Calibrate on Kepler DR25

Start with a 40-star download and replay test. Include a confirmed transiting planet, an eclipsing binary, an injected signal and a noise control. Then construct a proposed 600-star stratified pilot across signal strength, period and observed-event count. Include on-target injections, off-target events, eclipsing binaries, ordinary field stars and inverted or scrambled controls. Record the sampling fractions. An ordinary star with no published planet has unknown truth. Use it to estimate review workload. Kepler supplies modified light curves and reference products for specific experiments, but not for all of them:

- **Injections.** The light curves with pixel-level injections can be downloaded: on-target planets (INJ1, 146,294 targets), off-target events (INJ2, 33,978) and eclipsing binaries (INJ3, 9,856). They are offered as whole sets of 625, 149 and 41 GB through wget scripts. The pilot takes only the lines of its sampled stars from those scripts; the 40-star test confirms that a script can be cut down this way. If it cannot, use the flux-level injection packages instead (1 to 5 GB each) and record that the injections then skip the pixel-level processing.
- **Inverted and scrambled controls.** Their light curves are not offered, only the vetting reports and tables. The analysis worker generates them from the ordinary DR25 light curves of the sampled stars: inversion flips the flux about its median, scrambling reorders the yearly blocks of quarters as the DR25 sets did. The transform and its seed are recorded in the manifest, and the generated curve is a variant of its star.

Verify product availability before assigning a target to an experiment. [NASA DR25 simulations](https://exoplanetarchive.ipac.caltech.edu/docs/KeplerSimulated.html) · [Kepler data products](https://exoplanetarchive.ipac.caltech.edu/docs/Kepler_Data_Products_Overview.html)

Split by star before development, for example 60% development, 20% threshold selection and 20% sealed evaluation. All variants and signals of a star stay together. Hide identifiers, sky coordinates, catalog dispositions, injection parameters and validation reports from reviewers. Disable external lookup during blinded evaluation. Start the detector with the full light curve so a missed signal counts as a miss. Freeze the search settings, model prompt, budget and matching rule before opening the test labels.

Match each recovered signal to one reference event train by period and epoch. Count a strict recovery when the predicted midpoints stay within half a transit duration of the reference midpoints across the observed span. Report half- and double-period aliases separately. For the initial acceptance target use on-target injections with at least three observed events and expected combined signal-to-noise of at least 10, computed from the injected depth, sampling and measured noise independently of the search result. Report weaker and poorly sampled cases separately.

**Exit.** A repeat run on cached inputs reproduces the numeric result. Aim for at least 80% strict recovery in the stated reference group. Publish counts and 95% intervals. With fewer than 30 eligible positives in the sealed group, enlarge the sample using the frozen selection rule before judging performance. Diagnose losses by preprocessing, search and review stage.

## Phase 2 — Decide how much AI review to buy

Run three arms on the same blinded Kepler candidate pool with the same evidence and a final review capacity of 20 signals per arm. A ranks by the frozen numerical score. B ranks with one inexpensive model. C starts from B and sends a predefined band around its cutoff (initially ranks 11–30) to FORUM for reranking. Keep the rest of the ordering fixed. Break ties deterministically. Keep the three ranked outputs, including abstentions and timeouts. Review a seeded random sample below the cutoff to characterize misses.

One pool of 20 places cannot separate the arms: they differ by a handful of signals, which chance alone produces. The comparison therefore runs on **five disjoint blinded batches**, each a candidate pool of its own with 20 places per arm, drawn by star from the sealed group; enlarge the sample by the frozen selection rule until five batches exist. The rule for a gain is fixed before the first label is opened (proposed): over the five batches an arm places at least 5 more reference-positive signals among its 100 places than the arm it is compared with, and is ahead or level in at least four batches. Anything less is reported as no measured difference. Report the per-batch counts and the paired differences.

In arm C each batch is one document task in the FORUM room, with the batch's dossiers in the linked FILES folder as its read-only source ("Repository and integration with FORUM" has the folders, the limits and the steps). Three models assess transit evidence, competing explanations and the next observation and agree on a ranked report with candidate IDs and evidence references. This uses FORUM's workspace sources, pictures of the task, checker, ballots, run budget and Markdown export. A small evaluator must still verify IDs, ranks and cited numerical values against the dossiers. Missing reports fall back to arm B's ranking and count as failures. Batch size, review-band selection, astronomy calculations and evaluation are new pilot work. [FORUM capabilities](../codemode-forum/README.md)

| Measure | Definition and comparison |
|---|---|
| Search recovery | Strictly recovered eligible injections / all eligible injections, including misses before review. |
| Review yield at 20 | Reference-positive signals among the first 20 of each batch, and summed over the five batches. Show the number of unclassified signals separately. Compare B with A and C with B on the same cases, batch by batch. |
| False-alert workload | Verified false signals shortlisted per 1,000 distinct field stars searched. Report the enriched control sample separately from the natural field sample. |
| Cost | Record calls, tokens, billed cost per arm and local CPU time. Divide incremental billed cost by incremental reference-positive signals only when the gain is positive. |

**Exit.** Predeclare a pilot spending cap before any paid run (proposed €20 total for the Kepler comparison). The cap covers all five batches, so a FORUM run gets a fifth of what arm C may spend as its run budget. Stop on exhaustion and mark the comparison incomplete. Advance the cheapest arm with the highest yield. Adopt an extra review stage only if its gain meets the rule fixed above over the five batches and within the approved budget. If neither model arm improves yield, proceed to TESS with the numerical baseline.

## Phase 3 — Test transfer to TESS

Select a bounded field observed in multiple sectors and a separate evaluation field. Retrieve sector light curves through MAST, recording product family, cadence and sector. Run the frozen Kepler procedure first. Record losses by noise, crowding and available observation span. Evaluate only periods for which the sampling could have captured the required number of events, and report how many targets or signals this excludes. Use confirmed systems and documented false positives for scoring. Keep unresolved objects of interest in a separate category. [TESS data products and access](https://heasarc.gsfc.nasa.gov/docs/tess/data_products.html)

For a shortlisted signal predict dips in a withheld sector before opening it. Check nearby sources and use a small TESS pixel cutout when contamination is plausible. Record a signal reproduced on the target, a plausible neighboring source, a covered but missing dip, or insufficient coverage. Fit any TESS-specific changes on the development field and rerun on untouched stars in the evaluation field.

**Exit.** Publish the frozen-transfer result and the adjusted result separately, with the phase 2 metrics and denominators. Carry AI review into routine TESS use only if it improves review yield on the untouched field within budget. A candidate may proceed to a Gaia cross-check with a measured ephemeris, uncertainty and an explicit account of blending and sampling.

## Phase 4 — Ask a specific question of Gaia DR4

Retrieve only a small neighborhood and epoch photometry for each shortlisted target. Use TAP/ADQL for the source list and DataLink for epoch products. Record release, match separation, observing epoch and alternative matches. Account for proper motion and check the time origin and time scale of each mission before folding. Propagate epoch and period uncertainty, including covariance when available, to the Gaia observation dates. [Gaia archive paper](https://arxiv.org/abs/2612.02808) · [DR4 documentation](https://gea.esac.esa.int/archive/documentation/GDR4/index.html)

Count independent Gaia visits inside and outside the predicted windows. Compare flux and uncertainty against the local out-of-transit level. Record supporting dimming, tension under adequate sensitivity and timing, ambiguous source or timing, or no usable coverage. A gap carries no negative weight. Check Gaia's published candidate catalog before describing a signal as potentially new. [Gaia DR4 transit study](https://arxiv.org/abs/2612.03385) · [Gaia catalog integration](https://exoplanetarchive.ipac.caltech.edu/docs/GaiaMission.html)

**Exit.** Verify the coverage logic against known transits plus deliberate gap cases. Every Gaia judgment must trace to actual visit times and uncertainties. The final deliverable is a ranked candidate list with evidence, alternatives, cost and a proposed independent follow-up.

## Scope of later experiments

Gaia astrometry would require orbital fits, competing stellar-binary solutions and an independent benchmark of known companions. Historical supernova searches would require a transient detector, dated event labels, host-galaxy context and controls such as recurrent variables. Both can reuse the archive manifest, dossier format and FORUM review interface. Each needs its own calibration before scientific use.
