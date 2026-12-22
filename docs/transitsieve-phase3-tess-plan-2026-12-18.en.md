# transitsieve Phase 3: carrying the frozen procedure to TESS

Proposed, 18 December 2026; what has run and what is decided is in the state below. Every sample size and cap not marked decided is a proposal for
the owner to decide; no paid call, no run on big and no archive fetch beyond the smoke systems starts without the
owner's word.

This plan details Phase 3 of the [pilot plan](exoplanet-transit-search-plan-2026-12-05.en.md) ("Test transfer to
TESS") and milestone T10 of the [implementation plan](transitsieve-implementation-plan-2026-12-05.en.md). The pilot
plan governs the scientific acceptance; this plan says what has to be built, measured and frozen, and in which order.
Code paths are those of the transitsieve repository at 03ae78d.

**State (19 December 2026).** Checked against the transitsieve repository, not taken from reports:

| Item | State | Evidence |
|---|---|---|
| P3.0 Kepler regression gate | **met** (transitsieve 3384b03; checked again at 3aa661d) | The warp-per-period rewrite of `bls.cu` and the threshold-trace replay (`analysis/trace.py`, `analyse --traces`) are committed. `pytest`: 227 passed; the 5 GPU tests pass with `TRANSITSIEVE_TEST_CUDA=1` (Astropy parity to 2e-13, golden fixture exact). The replay of the four sample-40 stars that have kepler-5 records (7826620, 8129189, 8678594, 11348997) on the new kernel gives records identical to the stored CPU ones, 0 failed, 474.5 s wall against 1,209–1,846 s per star on the CPU. The gate is run again when the TESS adapters of section 3a change shared code. On 19 December, after the TESS changes of P3.3 to P3.5 (transitsieve 3aa661d): the four-star replay again 4 of 4 identical (689 s on CUDA); the golden test unchanged; `evaluate` of kepler-5 on the Phase 1 development split (2,248 curves, 449 controls) gives a summary identical by digest to the stored `Evaluation` `kepler-5/phase1/development/3b2e054370fe` (the evaluator's sources unchanged). After the TESS controls changed `analysis/run.py` (transitsieve d8cc0a7): the four-star replay again 4 of 4 identical (493 s on CUDA), the golden test unchanged. |
| P3.1 Key namespace | **done** (f0dd192) | `cache-tess/` is a root of its own; every TESS key starts with `tess/`; a test writes a KIC and a TIC with the same number and reads them back apart. |
| P3.2 Archive worker for TESS | **smoke fetch done** (f0dd192) | `transitsieve fetch tess-smoke` (`archive/tess.py`, `config/tess-smoke.toml`): MAST's per-sector SPOC 2-minute scripts as the file list; 8,183 TOI rows, 6,177 confirmed planets with a TIC, the 5 TIC rows (version 20190415), 13 sector scripts and 37 light curves (TOI 1338: 9 sectors, 216: 12, 270: 3, 125: 2, 700: 11), 117 MB, 0 failed, all at 120 s. On 19 December (transitsieve ba1b99b), `fetch tess-catalogs` (`config/tess-catalogs.toml`) pinned ExoMiner++ v1.0.0 (Zenodo 15466293, 57,162 labelled and 147,567 unlabelled TCEs, MD5 checked), the TESS EB catalogue (Prša et al. 2022, VizieR J/ApJS/258/16, 4,584 rows, through the CfA mirror because the CDS answered "Page unavailable") and Claret (2017) J/A+A/600/A30 `tableab` (1,372 rows). |
| P3.3 Reader and preprocessing | **done for the smoke systems** (c39fa29, 9af50dc) | `config/method-tess-0.toml`: kepler-5's values with the adapters of section 3a (sectors, `QUALITY` with lightkurve's TESS default bitmask 17087, 120 s checked against TIMEDEL, TIC radius and mass, 21″); the Kepler gate held again after the reader change. tess-0 on the five systems: CPU and CUDA records identical; CUDA 2–47 s a star, CPU 18–608 s; a year of sectors gives up to 90,805 periods (Kepler: 371,174). Strict: TOI 270 3/3, TOI 125 2/3 (19.98 d: at most three transits in 56 d), TOI 700 3/4 (27.81 d, 407 ppm, missed); TOI 216 found only as alias and off-period (timing variations), TOI 1338's binary found, its circumbinary planet not. Further signals near 0.66/1.33 d and 0.73 d: a question for the development controls. Report: transitsieve `results/phase3-smoke-tess-0.md`. Not yet: the `bls_oversample` check for D_min = 0.5 h. |
| P3.4 Blind injections | **fixtures done** (transitsieve 3aa661d) | `transitsieve inject` (`controls/tess_inject.py`): the analysis may not reach the sealed ledger, so copies of the SPOC curves are written with `PDCSAP_FLUX` multiplied by the model (supersampled 5× over TIMEDEL) and read as the variant `inj`. The parameters come from a secret seed per sample (not the public master seed) and stay in the sealed ledger with the fields `i_period`, `i_epoch`, `i_dur`, `i_depth`, `i_dor`, `i_ror`; public records hold the files, the configuration's SHA-256 and a commitment. Hosts have no TOI and no confirmed planet; a cohort is refused until the EB catalogue and ExoMiner++ are pinned. Two fixtures of 6 hosts in sectors 1–3: the cohort distribution (0.5–100 d, Rp/R* 0.005–0.1) gives 0 of 6 eligible (four with one or two transits, two too shallow); the plumbing distribution (0.5–10 d, 0.02–0.1) gives 5 of 5 eligible strict and one ineligible strict. Replay 24 of 24 identical; the Kepler gate again 4 of 4 identical; no injected value in a public record at full precision. On one host, a single injected transit (expected SNR 51) leaves none of the 3 signals found without it: a question for tess-1. Not yet: the TESS limb-darkening pair from Claret (2017) (provisional now), the evaluator's TESS path (`inj` in `COHORTS`, references from the TOI table), the sector-block scrambled controls. |
| P3.5 Dossiers, sheets and leakage | **done for the smoke systems** (transitsieve 363bab1) | The cadence check also catches 10 min, 120 s, 200 s, 600 s and 1800 s; the report verifier is shown to refuse TIC and TOI ids; the light-curve panels cut gaps over 20 d (dashed), curves without such a gap render to the same bytes; dossiers read `tess/` keys and check the TIC as the KIC. 16 dossiers of the 5 smoke curves, none refused. The template digest moves from `0f5b80c54dd3` (Phase 2) to `b4421eecc379`, which tess-0's preregistration freezes. |
| P3.6 Arm B anchors | **chosen** (transitsieve 45c5c60, tess-0, template b4421eecc379) | Chosen on the pilot's development split, from the signals tess-0 matched strictly (sealed `EvaluationRow`s of evaluator d27f44dd0a1f), as NFBLH-1 and TGRPP-1 were on Kepler. **High:** the strict match with the highest SDE to a confirmed TOI whose vetting is clean (odd/even and secondary below 3 σ, no centroid shift above 3 σ, no crowding). **Low:** among Prša binaries without a TOI, matched strictly, with a period of 1–10 d, odd/even and secondary both above 10 σ and no centroid shift above 3 σ (the eclipse on the target, uncrowded), the one with the highest SDE. Rendered with `dossiers --batch anchors-t0` (2 stars, 7 dossiers, 0 refused): high `cache-tess/dossiers/tess-0/anchors-t0/b4421eecc379/JXPWL-1.md`, low `.../JRPTH-1.md`; both sheets checked by eye (flat-bottomed transits of equal odd and even depth and nothing half a period later; V-shaped eclipses with a clear secondary). Their measurements and pictures are not published. The two stars belong to the development field and are kept out of every arm B batch by star when the batches are drawn (`phase3 dev-draw`): `rank-b` compares pseudonyms only, and a star gets new pseudonyms in another batch. Owner's word to go ahead: 20 December 2026. |
| P3.7 Fields, sample and split | **development pilot drawn and fetched; full field sizes proposed** (transitsieve d8cc0a7, a8ee229) | `fetch tess-field` (`archive/tess_field.py`, `config/sample-tess-dev-pilot.toml`, a fresh master seed): the owner's word for a pilot of about 1,000 stars (19 December). 15,195 stars have 2-minute data in at least 3 sectors of year 1; capped at their first 6 when drawn (4,361 with 3, 1,182 with 4, 891 with 5, 8,761 at the cap); TIC rows in 16 pinned chunks of 1,000 (MAST answers at most 1,000 rows a page). Pools: TOI CP/KP 51, PC only 102, EBs without a TOI 310, free stars 14,612 (11,370 of them with complete TIC values inside Claret's grid, 10,434 with at least 4 sectors). Drawn: 995 stars (the confirmed stratum takes its whole pool, 5 short), 895 to fetch and 100 reserve, 4,416 files (about 8.7 GB at the smoke files' mean of 1.96 MB); the pilot is development only, no threshold split. **The confirmed stratum cannot hold 5 % of a large field:** year 1 has 51 such stars in all, so the full development field and the evaluation field take what their pools hold, and the share is reported, not met. Controls: `inv`, and `scr` as a per-star order of its own sectors with none in place (`controls/transforms.tess_order`). Fetched: 895 stars, 4,416 files, 8.39 GB (9.4 MB a star), 0 failed. Injections: 299 written, one host skipped because a fixture sample had injected it already (recorded in `InjectDraw`; the pilot's draw did not exclude the fixture samples, an oversight); four smoke systems are among the TOI strata (allowed on development data). **Proposed sizes (to be confirmed by the owner):** the development field is the pilot (development split) plus about 1,000 further year-1 stars as its threshold split (about 300 injection hosts, so about 190 eligible injections for the 85 % rule; about 9.4 GB; year 1's confirmed pool is all in the pilot already, so the threshold split has none); the evaluation field is sized for eight batches of 146 signals as in Phase 2 (1,168 signals): at the pilot's 0.86 signals a fetched star, fewer with the withheld sector, about 1,750 year-2 stars with the reserve (about 16 GB), drawn and fetched only after the preregistration (P3.9). |
| P3.8 Development run | **tess-0 on the pilot and the threshold split done, tess-1 tried and not kept (owner's word, 20 December 2026)** (transitsieve bf7d975, 6562ddb, e185970, 45c5c60) | `analyse` on CUDA: 892 curves and controls, 0 failed, 9 s a curve on average. `evaluate` with a TESS method runs `evaluate_tess` (the Kepler evaluator untouched, its preregistered digest 3b2e054370fe under test; the TESS evaluator's digest d27f44dd0a1f). On the development split: **injections** 164 of 188 eligible recovered strictly, 87.2 % (Wilson 81.7–91.3 %); losses 18 search, 6 alias, 0 preprocessing; 111 of 299 not eligible (97 expected SNR below 10, 14 fewer than 3 events). **Confirmed TOIs** 25 of 36 eligible (69 %; the misses mostly periods above 13 d with three transits or a second planet beside a stronger one, never the pass limit); PC 12 of 15; Prša binaries 34 strict and 45 aliases of 106. **Controls** with a signal: inv 12 of 49, scr 12 of 50 (24 %; kepler-5 on Phase 1's development split 51 %). **Signals:** 772 on 795 curves, 0.97 a curve, 0.86 a fetched star; field stars 139 on 300 curves. Reference positives as Phase 2 defines them (strict on an injected train, or on a catalogue train of a confirmed-stratum star): 208 of 772, density 26.9 % (Kepler's open splits 18.4 %). **Threshold split** (`dev-threshold`, `config/sample-tess-dev-threshold.toml`, the owner's word of 19 December): 934 stars drawn excluding the pilot and the fixture and smoke samples (confirmed stratum empty, PC-only TOIs 10 short), 840 fetched, 4,125 files, 7.83 GB, 0 failed; 300 injections; 741 curves and 99 controls analysed, 0 failed, 124 min on CUDA. Injections 147 of 167 eligible strictly, 88.0 % (Wilson 82.2–92.1 %), losses 13 search, 7 alias, 0 preprocessing; PC TOIs 9 of 11 eligible; binaries 25 strict and 53 aliases of 100; controls with a signal inv 15 of 49, scr 14 of 50; field 145 signals on 300 curves. Wotan warned twice of a zero or negative trend, both on one field star of Tmag 19.6 (median flux 2.3 e/s, a third of the points at or below zero): noise, searched, no signal, the counts unaffected. Year 1 holds 4 such stars above Tmag 18 among 15,195 (45 above 16); a magnitude limit for the evaluation field is a question for the preregistration. **tess-1** (`config/method-tess-1.toml`: tess-0 with D_min 0.5 h, `bls_oversample` kept at 5, which at 0.5 h gives 6-minute phase bins, 3 cadences; about twice the periods, 268 min for the pilot on CUDA against tess-0's about half). On the pilot's development split (evaluator 8c06c80ab9bb): injections 157 of 188 eligible strictly, 83.5 % (Wilson 77.5–88.1 %), losses 20 search, 11 alias; confirmed TOIs 24 of 36; PC 12 of 15; binaries 31 strict and 44 aliases of 106; controls with a signal inv 14 of 49, scr 12 of 50 (26 of 99 against tess-0's 24). Paired with tess-0 on the same eligible injections: tess-1 gains 6 and loses 13 (exact McNemar p = 0.17), the losses mostly at durations of 3 h and more (gains 4, losses 11). The pilot holds only 4 eligible injections shorter than 1 h, so a **short-transit set** was drawn (`short-inj`, `config/sample-tess-short-inj.toml`, on the owner's word): 200 year-1 stars of radius below 0.7 R☉ outside the pilot and threshold samples, 1,008 files, 1.91 GB, 0 failed; injections of periods 0.5–2 d (`config/tess-inject-short-period.toml`), 95 of 200 eligible. Strict recovery of the eligible ones, tess-0 against tess-1: shorter than 1 h 36 against 39 of 41, 1–1.5 h 43 and 43 of 43, 1.5–3 h 11 and 11 of 11; overall 90 against 93 of 95. Paired below 1 h: tess-1 gains 4 and loses 1 (exact McNemar p = 0.38). By the rule of 19 December (kept only if measurably more short transits are recovered without more false alerts on the controls) tess-1 is **not kept**: the short-transit gain is 3 of 41 and not significant, the controls do not fall, and longer transits lose on the pilot. tess-0 stays the method for the preregistration; transits shorter than 1 h are a stated limit of it (owner's word, 20 December 2026). **Arms A and B on development batches** (transitsieve 14377e5, 9c0fcf0, ece3b96; the owner's word of 20 December: arm B through FORUM on big, 4 USD a batch): `phase3 dev-draw` drew eight batches by Phase 2's rule (at least 140 signals, a star's signals in one batch, at most 198) from the stream `phase3/dev-batches` of each sample's master seed, the anchors' two stars left out: t3dev-1 to t3dev-5 from the pilot's development split (765 signals on 478 stars; spare 61), t3dev-6 to t3dev-8 from the threshold split (685 on 404; spare 261); 140 to 143 signals each, 1,128 dossiers, 0 refused. The pilot's tess-0 rows were evaluated again under 8c06c80ab9bb (the same counts as under d27f44dd0a1f), so all labels come from one evaluator. Arm A on all eight; arm B (Claude Opus 5.5, Phase 2's settings, the installation's API key, not a subscription): estimate 2.31 USD worst case a batch; 1.66–1.71 USD a batch, t3dev-7 2.74 USD (it stopped after 5 of 7 groups when the Anthropic account's credit ran out, a resume was refused once more, and after the top-up it resumed from the answered groups; the refused calls are booked at their worst case); 14.53 USD in all, no batch near the cap. **Review yield at 20 on the eight batches** (`scripts/arm_b_dev_yield_tess.py`, aggregates only): reference positives 281 of 1,128 signals (density 24.9 %; Kepler's open splits 18.4 %); in the first 20, A 92 and B 147; per batch B − A 11, 6, 6, 8, 5, 3, 11, 5, never negative; discordant 96 against 41, exact McNemar p = 1.5e-6, batch-swap p = 0.0039 (the floor for eight batches), net gain 55 against Phase 2's gate of 8: every gate met. Injections only (the strict matches of the `inj` curves): A 88 and B 138, discordant 88 against 38, net 50. A diagnostic on the development field, no decision of Phase 3: the density and the per-batch differences go into the power analysis of the preregistration (P3.9). |
| P3.9 Preregistration | **draft written, code built, tess-4 the adjusted method; FORUM review: ASSENT for 70f311a6005f; signature next** (transitsieve d627e88 to 2d3078a) | `preregistrations/phase3/2026-12-20.md` (draft, not signed) with the owner's decisions of 20 December. Built and tested (pytest 282 passed): the evaluation field's withheld sector (`tess-field` `withhold_last`: named in the public record, neither fetched nor searched), `config/sample-tess-eval.toml` (year 2, 1,750 stars, a fresh seed; pools counted from public catalogues without a draw: confirmed 118 for 97, PC 168 for 97, EB 542 for 195; 8,687 of 25,374 stars have exactly three sectors and are searched on two); the sealed opening in `evaluate_tess` (review assent on the running build, the preregistration naming the method's SHA-256, its evaluator digest, one opening per split and method claimed after every curve is analysed); `phase3 eval-draw`/`eval-replace`/`eval-dossiers` (refused before the preregistration is recorded); arm B's cap for the evaluation batches (`phase3/budget.py`, 40 USD a method, no subscription) and `config/arm-b-t3eval-tess-0.toml`; `phase3 decide` (Phase 2's gates at 20, minimum gain 16, the per-batch injection gate; a dry run on a copy of the records over the pilot's development batches gives the yield script's counts); `phase3 withheld` (four outcomes by a fixed rule; both anchors reproduced on their last sector); `phase3 gaia` (local trapezoid fit with covariance, the middle of Gaia DR4's span 2014-07-25 to 2020-01-20 from ESA's DR4 page, BTJD 866.0, sigma_pred <= 0.5 D; both anchors pass). `scripts/power_phase3.py`: power about 0.93 at the development point (gain 0.51, loss 0.45). **Threshold rule** on the threshold split (tess-2, tess-3, tess-4 at SDE 10, 10.5, 11, replayed from tess-0's traces): injections strictly 147, 147, 146, 146 of 167 for SDE 9.5, 10, 10.5, 11 (all at least 85 %); controls with a signal 29, 27, 25, 23 of 99; field signals 145, 134, 126, 122; all signals 685, 645, 608, 589; PC TOIs 9, 8, 7, 7; binaries strict 25 at each. So **tess-4 (SDE 11) is the adjusted method** and the evaluation field runs tess-0 and tess-4 (`config/method-tess-4.toml`, `config/arm-b-t3eval-tess-4.toml`; transitsieve 0b1264c). The TESS evaluator's digest is pinned in the draft: **55129b31bbb6**. **FORUM code review** (room `transitsieve-review-phase3`, records in transitsieve `reviews/2026-12-21-phase3/`, 15.29 USD): run 1 at 36dc9a2 (both tables) ended at the 1M-token ceiling with no code defect found but checks open; one open check was real: `fetch tess-field` drew an evaluation field without checking the recorded preregistration, now refused (`preregistered`, f8e76dd). Follow-ups at 4c50eb3, one table each: F1 ASSENT for the science path, the evaluator with its sealed opening and the blinding; F2 ASSENT for the field, the decision, the withheld test and the Gaia gate; F3 (Gemini through OpenRouter after Google's prepaid credit ran out) closed the batches and arms (serial within a method, now in the draft) and the preregistration's numbers, its one required item (the diff since 4c50eb3 touches only the draft and reviews/) recorded, so **ASSENT for 70f311a6005f** for tess-0 and tess-4. Next: the owner's signature, the ReviewAssent records, `Preregistration phase3`, then P3.10. |
| P3.10 – P3.12 | **done: arm B beats arm A for both methods, every preregistered gate met; withheld-sector test and Gaia gate run** (transitsieve 1dc3223 on; deviations 1 to 4) | **Signed** 21 December 2026 (transitsieve 1dc3223, SHA-256 4ff8d3bc…3234d59); records in cache-tess: `Preregistration phase3` (assent 70f311a6005f, evaluator 55129b31bbb6), `ReviewAssent` tess-4 and tess-0 (commit 70f311a6005f). **Evaluation field** (`fetch tess-field --preregistration`, the new gate passed): 25,374 year-2 stars with enough sectors; pools confirmed 118, PC 168, EB 542 as counted before the draw, no shortfall; 1,750 drawn, 1,574 fetched (176 reserve), 5,690 files, 10.69 GB, 0 failed. **Deviation 1** (owner, 21 December; transitsieve `preregistrations/phase3/deviations.md`): `inject` stopped because `config/tess-inject.toml`'s `min_sectors = 3` counts fetched sectors and 197 of 584 injection hosts have two searched (the third withheld); the field's injections use `config/tess-inject-eval.toml` (only `min_sectors = 2`), no code change, the assent stands; found before any injection or label. **Analysis:** 526 hosts injected (sealed split), 87 inverted and 87 scrambled controls; tess-0 and tess-4 by the full search on CUDA, 1,574 curves and controls each, 0 failed (3 h 36 min and 3 h 5 min wall). **Deviation 2** (owner, 22 December): the sealed split holds 1,022 signals of tess-0 and 874 of tess-4, eight batches of 140 need 1,120; so **seven batches of tess-0 and six of tess-4**, 140 signals each (one of 141), every gate and cap unchanged; power on the development field about 0.89 at gain and loss 0.5 (eight: 0.90). Reviewed in FORUM (F4, 3.93 USD, ASSENT for fdf5d742b3aa; reviews in all 19.23 USD). `evaluate --open` runs from a checkout at 70f311a6005f, the commit its write-once `ReviewAssent` names; the other steps on F4's build. A replacement batch probably does not fill from the reserve; then no decision, arm A kept. **Results** (22 December, transitsieve `reviews/2026-12-22-phase3-results/`): arm B on the 13 batches 21.65 USD, 105 calls, no stop; then the one sealed opening per method. Eligible injections recovered strictly: tess-0 241 of 280 (86.1 %, Wilson 81.5-89.6), tess-4 237 of 280 (84.6 %, 80.0-88.4); controls with a signal 29 and 18 of 174; confirmed planets 50 and 49 of 67 eligible. **B against A at 20:** tess-0 131 against 81 reference positives over seven batches (net 50, McNemar 4.9e-6, batch-swap 0.0078), tess-4 115 against 71 over six (net 44, 9.0e-5, 0.0156); B ahead in every batch, also on injections alone: **adopt B** for both. **Finding 3:** `phase3 withheld` stopped at its first star on a missing checksum, before any measurement; fixed as deviation 3; a second stop (a withheld sector without a cadence in a predicted event, insufficient coverage by the preregistered rule) as deviation 4, both on the owner's word without a further review. **Withheld-sector test** (first 20 of each arm, own curves): reproduced on target A 19 of 65 and B 19 of 22 (tess-0), A 13 of 51 and B 12 of 15 (tess-4); most of A's others show a centroid shift, 48 and 42 of A's are catalogued eclipsing binaries, none of B's. **Gaia gate:** passed by A 136 and B 138 of 140 (tess-0), A 119 and B 117 of 120 (tess-4). **ExoMiner++** scores 0.5 or more: B 22 of 22 and 14 of 15, A 7 of 65 and 3 of 51. **Published** 22 December 2026: the paper (revised after two outside reviews) on Zenodo, doi:10.5281/zenodo.25536880 (transitsieve 35c88f7); the website transitsieve.eibrain.org with six Phase 3 chapters in German and English (7fc7560). |
| Decisions 1, 2 (strata), 3 (D_min for tess-0), 5 and the injection ranges | **decided** (owner's word, 19 December 2026) | Section 9: year 1 south for development, year 2 north for evaluation, at least 3 sectors a star, at most the first 6; strata as in section 5, a pilot of about 1,000 stars first; D_min 1 h in tess-0, 0.5 h only as a tess-1 test; ExoMiner++ v1.0.0; injected periods log-uniform in [0.5 d, min(100 d, T/3)], R_p/R_* 0.01–0.1. |
| Decision 6 (GPU scope) | recorded below | G0–G9 not run as a block; prepared-series cache, mixed precision and the banded scaffolding dropped (owner's word, 18 December 2026); threshold replay kept and committed; FP64 `bls.cu` tuned in place; G8.2's covariance fit is not implemented yet (`analysis/measure.py` has none) |

## 1. What Phase 3 has to answer

1. **Frozen transfer.** How does the Kepler procedure, unchanged in every scientific decision, perform on TESS
   2-minute light curves: search recovery of blind injections, review yield at 20, false-alert workload, cost?
2. **Adjusted transfer.** What changes when the method is adjusted on a TESS development field, and does the adjusted
   method hold on an untouched evaluation field?
3. **AI review on TESS.** Does arm B still beat arm A on the untouched field, without losing blind injections, within
   the cap? Only then does AI review become part of routine TESS use (pilot plan, Phase 3 exit).
4. **The gate to Gaia.** Which shortlisted candidates have an ephemeris precise enough at the Gaia DR4 epoch
   (σ_pred(t_Gaia) ≤ 0.5·D) to go on to Phase 4?

The frozen-transfer result and the adjusted result are published separately, with their own denominators, and the
blind-injection yield beside the confirmed-system yield.

## 2. What is frozen

| Part | Frozen as | Where |
|---|---|---|
| Search method | **kepler-5**, SDE threshold 9.5 | `config/method-kepler-5.toml`, SHA-256 `ec929fbda170272a59a3b525eb8d1d90969a4342362a3f661087f0c78fd48fb8`; Phase 1 sealed result `results/phase1-sealed-kepler-5.md` |
| Ranking | **arm B adopted** (Claude Opus 5.5 through FORUM's single calls, groups of 20 + 2 anchors, merge pass); arm C not adopted | `config/arm-b-p2.toml`, `preregistrations/phase2/2026-12-17.md`, `phase2/result/phase2-result.json` |
| Baseline | arm A: SDE, tie-break combined SNR | `arms/a.py` |
| Matching, eligibility | strict match within half a duration; ≥ 3 observed events, expected SNR ≥ 10, duration ≤ 30 h | `evaluate/match.py`, `evaluate/eligibility.py` |
| Statistics | exact one-sided McNemar and the 2⁸ batch-swap permutation test, net-gain and per-batch gates | `preregistrations/phase2/2026-12-17.md` |

kepler-6 (SDE 9.0) is not the frozen method: the Phase 1 preregistration kept 9.5. The CUDA backend
(`--backend cuda`, `analysis/cuda.py`, `analysis/bls.cu`) gave records identical to Astropy's on the Phase 1 sealed run
(`provenance/phase1-sealed-kepler-5.md`) and may be used; the backend is a CLI flag, not part of the method. Targeted
FP64 kernel improvements in `bls.cu` (multi-warp folding, parallel prefix sums and block sizing for TESS's 240 bins/day
and up to ~240k CVZ cadences) must preserve exact Astropy parity (`rtol <= 2e-13` on spectra and identical digests on
golden and Kepler replay fixtures).

## 3. Two lists: what must change, and what may change

Every difference between the Kepler run and the TESS run falls into one of two lists. Both lists are written into
the Phase 3 preregistration before the first TESS light curve of the evaluation field is fetched.

### 3a. Mission adapters (forced, no scientific choice)

These follow from the instrument and its files. They make the method version **tess-0**: kepler-5's values in every
scientific parameter, with the adapters below. tess-0 is the frozen-transfer method.

| Adapter | Kepler today | TESS | Code |
|---|---|---|---|
| Product and header check | `kplr…_llc.fits`, `KEPLERID`, `QUARTER`, `DATA_REL==25` | SPOC `tess…-s<sector>-<tic>-…_lc.fits`, `TICID`, `SECTOR`, the SPOC data release recorded per file | `archive/lightcurves.py`, `archive/sources.py` |
| Quality flags | `SAP_QUALITY`, bitmask 1130799 (lightkurve's Kepler default) | `QUALITY`, lightkurve's TESS default bitmask, its value written into the method file | `analysis/read.py`, `[read]` |
| Segment unit | quarter | sector (normalisation, variability fit, centroid averaging, CROWDSAP/FLFRCSAP medians) | `analysis/prep.py`, `analysis/variability.py`, `analysis/measure.py` |
| Cadence | `CADENCE_DAYS` hard-coded to 29.4 min | taken from the median Δt of each file and recorded | `analysis/prep.py:20`, `controls/inject.py:20` |
| Pixel scale | 3.98″ | 21″ | `[measure] pixel_arcsec` |
| Time system | BKJD (BJD − 2454833) | BTJD (BJD − 2457000), both BJD_TDB | `evaluate/references.py:19-20` |
| Stellar radius and mass | DR25 stellar table by `kepid` | TIC (version pinned) by TIC id | `analysis/run.py:45-51` |
| Limb darkening of injections | Kepler band, u = 0.40/0.26 | TESS band, coefficients from a pinned table by T_eff and log g, or one fixed pair recorded in the preregistration | `controls/inject.py:21` |
| Scrambled controls | DR25 quarter orders SCR1–3 | sector-block orders defined in the preregistration for stars with ≥ 4 sectors; inversion unchanged | `controls/transforms.py` |

**The Kepler regression gate.** Generalising the code must not change a single Kepler record. Before tess-0 is
fixed, `analyse --replay` on the development split of the Phase 1 sample under kepler-5 and the golden test
(`scripts/make-golden.py`) give digests identical to the stored ones, and `evaluate` on the development split
gives identical counts. This is acceptance item 1 of the Phase 3 build.

### 3b. Method parameters (choices that change results)

These are left at kepler-5's values in tess-0. Any change is made only on the development field, makes a new method
version (tess-1, …), and is reported as the adjusted result.

| Parameter | kepler-5 | Why it matters on TESS |
|---|---|---|
| Shortest duration D_min | 1 h | short-period planets around small stars transit for less than 1 h; 2-minute data resolve them. Decided 19 December: tess-0 keeps 1 h; 0.5 h is tried only as tess-1 on the development field, with a phase bin of at least 3 cadences (astropy's bin is D_min / `bls_oversample`, so 5 is kept: 6-minute bins; the earlier word "raised" was wrong), and kept only if it recovers measurably more short injected transits without more false alerts on the controls |
| `bls_oversample` | 5 (12-min phase bins at D_min = 1 h) | the note of 2026-12-07: at D_min = 0.5 h the same value gives 6-minute bins, 3 cadences; check once before tess-1 |
| Upward clip window | 25 cadences (≈ 12 h on Kepler) | 25 cadences are ≈ 50 min at 2 min: the clip sees a single transit as the window's local level |
| Detrend window | max(2 d, 3·D_max) | the 13.7-day orbit and the mid-sector gap leave short segments; edges need a rule |
| Period grid | 0.5–100 d, frequency step from D_min·f/(OS·T), T the full span with gaps | a star observed in sectors years apart has a T of years, and the grid grows with T; measured on the smoke systems before anything is fixed |
| SDE threshold | 9.5 | the noise of TESS differs; recalibrated only on development controls, by the Phase 1 threshold rule |

The size of the period grid is also a field decision: a field whose stars have their sectors within one year keeps T
near Kepler's 4 years or below. Section 5 proposes such fields.

## 4. Work items

In order. Each item names its acceptance.

**P3.0 Kepler regression gate.** Section 3a. *Done when* the replay and golden digests are identical.

**P3.1 Key namespace.** KIC and TIC ids are both integers, and records keep them as `int(key.split("/")[1])` in
several places. Proposed: a separate cache root (`cache-tess/`) with its own sealed ledger, plus the mission in
every record key of the TESS run (`tess/<tic>/…`), so no TESS record can be read as a Kepler one. *Done when* a test
writes one KIC and one TIC with the same number and both are read back apart.

**P3.2 Archive worker for TESS.**

- SPOC 2-minute light curves from MAST by TIC and sector; the manifest records product family, cadence, sector,
  data release and SHA-256 (the existing `ManifestItem` format holds them in `facts`).
- Catalogues, each pinned by file and SHA-256 in the manifest:
  - the TOI table (NASA Exoplanet Archive) with its dispositions;
  - the confirmed planets with their TESS hosts (NASA Exoplanet Archive);
  - a TESS eclipsing-binary catalogue (the TESS EB catalogue of sectors 1–26, Prša et al. 2022);
  - ExoMiner++, one version pinned (implementation plan T10, note 2: v1.0.0 or v2.0.0 on Zenodo, CC BY 4.0);
  - the TIC for radius, mass, T_eff and log g.
- FFI products (TESS-SPOC, QLP or an own extraction) are **not** part of the first Phase 3 run; they are a later
  cohort of their own, scored separately (pilot plan).
- *Done when* the five smoke systems of T10 note 1 (TOI 1338, TOI 216, TOI 270, TOI 125, TOI 700) are fetched,
  verified, killed and resumed as in T1, their periods taken from the NASA Exoplanet Archive.

**P3.3 Reader and preprocessing.** The adapters of section 3a. *Done when* tess-0 runs on the five smoke systems and
the report lists, per system: sectors read, cadences kept after the quality mask, grid size, CPU per light curve
(CPU and CUDA), and which known trains are found. TOI 1338's strongest signal is the eclipsing binary at 14.6 d, its
circumbinary planet near 95 d; TOI 216 has strong transit-timing variations. These are smoke checks, not part of any
denominator.

**P3.4 Blind injections.** `controls/inject.py` exists but is not wired to anything. It becomes a variant (`inj`)
with:

- a seeded stream per star and the parameters drawn as in `draw()` (P log-uniform, R_p/R_* , b < 0.9, t0 within
  the first period, a/R_* from TIC radius and mass), the drawn values kept only in the sealed ledger with the fields
  `references.trains_of` and `eligibility.assess` read (`i_period`, `i_epoch`, `i_dur`, `i_depth`, `i_dor`, `i_ror`);
- supersampling for 120 s cadence and the TESS-band limb darkening;
- (decided 19 December 2026) the period log-uniform in [0.5 d, min(100 d, T/3)], T the span of the sectors the
  search reads for that star, so nearly every injection can show three transits; how many still fall below three by
  gaps is counted and reported; R_p/R_* in 0.01–0.1 (below 0.01, depths under about 100 ppm, almost never eligible
  on TESS, only filling the denominator); one injection per host, hosts with at least three sectors;
- injection into the PDCSAP flux before `prep.normalize`, in TOI-free curves only (no TOI, no catalogued EB, no
  ExoMiner++ candidate, no confirmed planet on the star);
- a cohort in `evaluate/run.py` (`COHORTS`) and in the Phase 2 evaluator's reference positives.

This is flux-level injection. Unlike Kepler's INJ1, it does not test pixel-level effects or off-target localisation;
the report says so. *Done when* a fixture of injected curves is recovered by tess-0 with digests stable across a
replay, and no injected parameter appears in any public record.

**P3.5 Dossiers, sheets and leakage.**

- `dossier/checks.py`: the cadence pattern also catches "200 s", "10 min" and "2 min"; the banned words already
  cover TESS, TIC, TOI, BTJD, sector and FFI.
- `blinding/run.py:93` checks the TIC id the same way it checks the KIC.
- `batch/verify.py` already bans `TIC\d+` and `TOI\d+`; a test with a TESS dossier proves it.
- Sheets: the raw panels plot each sector side by side with the gaps cut out, so two sectors a year apart do not
  squeeze the data into two lines. A sheet change is a dossier template change and is frozen in tess-0's
  preregistration, before any dossier of the evaluation field exists.
- *Done when* the leakage tests pass on dossiers of the smoke systems.

**P3.6 Arm B anchors.** Two TESS anchors, one high and one low, chosen on the development field, as NFBLH-1 and
TGRPP-1 were on Kepler. Chosen 20 December 2026 (table above): JXPWL-1 high, JRPTH-1 low, batch `anchors-t0`. Like those, they are never published as pictures or measurements.

**P3.7 Fields, sample and split.** Section 5.

**P3.8 Development run.** tess-0 on the development field, then any tess-1 on the same field. Measures: search
recovery of eligible blind injections, losses by stage, false alerts on controls, CPU per light curve, grid size, the
review yield of arms A and B on development batches. Every changed parameter is decided with the owner and recorded
in the method file's header, as for kepler-1 to kepler-5.

**P3.9 Preregistration and review.** As for Phases 1 and 2: the frozen method versions (tess-0 for the frozen
transfer, the last tess-n for the adjusted one), the evaluator digest, the batch rules, the power analysis, the cap,
the withheld-sector rule and the Gaia gate; a FORUM code review with an ASSENT on the commit that will run.

**P3.10 Evaluation field.** Opened once, as the sealed split was. Both methods run on the same stars; arms A and B on
each method's batches. Results as in section 7.

**P3.11 Withheld-sector test.** Section 6.

**P3.12 Gaia gate.** The measure step gives T0 and P with their covariance where it does not yet; the propagated
midpoint uncertainty at the median Gaia DR4 epoch decides which candidates go on to Phase 4. Candidates with wider
drift are recorded as "ephemeris too uncertain at Gaia epoch".

## 5. Fields, sample and split

**Product.** SPOC 2-minute light curves (the 2-minute target list, not the 20-second one), PDCSAP flux.

**Fields (decided 19 December 2026).** Two disjoint sets of stars, separated by sky and by time, so the evaluation
field is untouched by everything the development field teaches:

- **Development field:** stars with 2-minute data in at least three sectors of the first year (southern ecliptic
  hemisphere, sectors 1–13);
- **Evaluation field:** stars with 2-minute data in at least three sectors of the second year (northern ecliptic
  hemisphere, sectors 14–26), and no star of the development field.

At least three sectors, not two: two sectors (about 55 days) hold three transits of a period above about 15 days only
rarely, and the first injection fixture on three sectors already gave 0 of 6 eligible at the cohort distribution.
Keeping each star's sectors within one year bounds T and with it the grid (section 3b). **CVZ cap:** a star is read
with at most its first six covering sectors of the year, by sector number, so the grid stays at about 50,000 periods
or below (measured: up to 47 s a star on CUDA at twelve sectors). On the evaluation field the withheld sector of
section 6 is the last of these at most six. This selection favours stars near the ecliptic poles; the report says so.

**Strata (proposal, as Phase 1, adapted).**

| Stratum | Share | Note |
|---|---|---|
| Blind injections in TOI-free curves | 30 % | the primary, non-memorised measure |
| Confirmed TESS planets | 5 % | memorisable; reported, and the INJ-only yield beside it |
| Catalogued eclipsing binaries | 10 % | |
| TOI-free field stars | 30 % | the workload; unclassified signals with bounds |
| Unresolved TOIs (planet candidates) | 5 % | own category, outside the adjudicated denominator, with best/worst bounds |
| Inverted and scrambled controls | 10 % | scrambled only where ≥ 4 sectors |
| Reserve | 10 % | as in Phase 1 |

**Split by star** within each field: the development field is development and threshold split; the evaluation field
is sealed until P3.10.

**Size.** First a pilot of about 1,000 stars of the development field (on the order of 8 GB), which measures
candidates per star and the download per star; the size of the full development and evaluation fields is put to the
owner after it, before the large fetch. Derived as in Phase 1 from two numbers measured on the development field: candidates per star after the
sieve, and reference positives per candidate. The evaluation field needs eight batches of at least 100 candidates and
the reference positives the power analysis asks for. The download volume and the CPU follow from that size and are
put to the owner before the fetch.

## 6. The withheld-sector test

For a shortlisted signal on a star with at least two sectors:

1. The **last covering sector** of the star is withheld from the search input of the evaluation field, by a rule fixed
   in the preregistration, so the test cannot be chosen after the result.
2. After the ranking is frozen, the dips in the withheld sector are predicted from the measured ephemeris.
3. The withheld sector is opened, and one of four outcomes recorded: reproduced on the target, plausible neighbouring
   source (a TESS pixel cutout where contamination is plausible), covered but missing dip, insufficient coverage.

Single-sector signals are counted as "withheld-sector test not applicable", not as misses. Withholding a sector
lowers the number of events the search sees; eligibility is computed on the sectors searched.

## 7. References, categories and measures

| Category | Truth from | In the McNemar denominator |
|---|---|---|
| Blind injection, strictly matched | sealed ledger | yes (primary) |
| Confirmed TESS planet, strictly matched | NASA Exoplanet Archive, pinned | yes, and reported without it |
| Catalogued eclipsing binary | TESS EB catalogue, pinned | as a negative |
| Unresolved TOI (PC) | TOI table, pinned | no; best and worst case beside it |
| Signal on a TOI-free field star no train took | none | no; bounds as in Phase 2 |
| ExoMiner++ score | pinned catalogue | no; reported beside the result as a second reference, not ground truth (its labels partly come from TOI dispositions and Kepler DR25, so it is not independent of them) |

Measures as in the pilot plan: search recovery, review yield at 20 (pooled and injection-only), false-alert workload
per 1,000 field stars, cost (calls, tokens, pictures, billed USD, CPU). Losses by noise, crowding and observation
span, and the count of periods excluded because the sampling could not hold three events.

**The tests.** Arm B against arm A on the evaluation field's eight batches, with Phase 2's tests and gates, the net
gain set anew by the power analysis on the development field's density. AI review goes into routine TESS use only if
B passes and loses no blind injections against A (no batch with 3 or more fewer injection positives, the per-batch
gate of Phase 2). Arm C is not run in Phase 3; a later run would need its own preregistration.

## 8. Cost and resources

- **Model calls (proposal for the cap):** arm B on eight development batches and eight evaluation batches. Phase 2
  measured about 1.65 USD a batch for Opus at 146 signals (`preregistrations/phase2/2026-12-17.md`); the cap is put
  to the owner after the development run has measured TESS dossiers' size.
- **CPU:** local only, within `limits.py` (half the cores, 80 %), the CUDA backend allowed. CPU per light curve is
  measured in P3.3 and decides the sample size together with section 5.
- **Disk:** measured per file in P3.2; the total is put to the owner before the evaluation field is fetched.
- **big and nano:** nothing runs there without the owner's word; arm B goes through FORUM as in Phase 2.

## 9. Decisions for the owner

1. The fields (section 5): years, hemispheres, sectors per star, the CVZ cap. **Decided 19 December 2026:** year 1
   south for development, year 2 north for evaluation, disjoint stars, at least 3 sectors a star, at most the first 6.
2. The strata shares and, after the development run, the sample size and the download volume. **Strata decided 19
   December 2026** as in section 5; a pilot of about 1,000 development stars first, the size after it.
3. D_min (1 h or 0.5 h) and the other parameters of section 3b, each on development evidence. **Decided 19 December
   2026** for tess-0: 1 h; 0.5 h only as a tess-1 test (section 3b).
4. The cap for arm B's calls in Phase 3.
5. The ExoMiner++ version (v1.0.0 2-minute only, or v2.0.0). **Decided 19 December 2026: v1.0.0** (SPOC 2-minute,
   sectors 1–67, the product and both fields); a filter for injection hosts and a side reference, not ground truth.
   v2.0.0 brings FFI and later sectors, which belong to the FFI cohort (decision 7).
8. **Proposals made in the work of 19 December, to confirm before tess-0's preregistration:** an ExoMiner++ candidate
   is a TCE with a score of at least 0.5 (its host gets no injection); limb darkening from Claret (2017) `tableab`
   with PHOENIX-COND, the r-method and the least-squares fit at the grid point nearest the host's TIC T_eff and log g
   (the table has solar metallicity only); injection hosts need TIC T_eff, log g, radius and mass inside that grid.
9. **Injection ranges (decided 19 December 2026):** P3.4 above; also the open question of the single deep injected
   transit that removed three signals found without it, studied on the development field.
6. **GPU and optimization scope (decided 2026-12-18):** do not run G0–G9 of
   [transitsieve-optimization-and-gpu-plan-2026-12-12.en.md](transitsieve-optimization-and-gpu-plan-2026-12-12.en.md)
   as a block before Phase 3. Drop the 24 GiB prepared-series cache, mixed-precision G6 and unused profile/banded
   scaffolding; keep threshold-trace replay for TESS threshold sweeps, tune FP64 `bls.cu` in place for TESS bin/cadence
   counts with strict Astropy parity, measure CPU vs CUDA in P3.3 on the five smoke systems, and carry G8.2's local
   $(T_0, P)$ covariance fit into P3.12 (Gaia gate).
7. Whether the FFI cohort is part of Phase 3 or a later run.
10. **Decided 20 December 2026 (the owner's word on the proposals after the development run):**
    - *Adjusted method:* the Phase 1 threshold rule on the threshold split (the highest SDE threshold of 9.5, 10,
      10.5 and 11 that recovers at least 85 % of the eligible injected trains strictly); a threshold above 9.5 that
      reaches it becomes tess-2 and runs on the evaluation field beside tess-0, otherwise tess-0 is the only method. *Applied (21 December):* the candidates were written as tess-2, tess-3 and tess-4 (SDE 10, 10.5, 11); all four thresholds reach the rule, so the highest, SDE 11, is the adjusted method under the name **tess-4** (P3.9).
    - *Minimum net gain:* 16 reference positives over the eight batches (power analysis
      `scripts/power_phase3.py`, transitsieve d627e88), with Phase 2's other gates and Phase 3's per-batch injection
      gate.
    - *Cap (decision 4):* 4 USD a batch, at most 40 USD for the evaluation field's arm B (eight batches and one
      replacement), per method.
    - *Evaluation field:* about 1,750 stars of year 2 (about 16 GB); no magnitude limit (4 of year 1's 15,195 stars
      are fainter than Tmag 18; the report says so).
    - *FFI cohort (decision 7):* a later run with its own preregistration.
    - *Decision 8:* both proposals confirmed (ExoMiner++ candidate at a score of at least 0.5; Claret 2017
      limb darkening as proposed).
    - *The FORUM code review* with an ASSENT on the commit that will run: yes (paid, on big).

## 10. Risks

| Risk | Check, and what then |
|---|---|
| The grid of multi-sector stars outgrows the CPU | Measured on the smoke systems (P3.3); fields within one year (section 5); the CUDA backend |
| TESS noise floods the shortlist with systematics (momentum dumps, scattered light at orbit edges) | quality mask and edge handling in tess-0 as adapters, measured on controls of the development field; parameter changes only in tess-n |
| The models recognise confirmed TESS systems | the blind injections are the primary measure; confirmed systems reported apart; leakage verifier on every answer |
| TOIs dominate the top 20 | own category outside the denominator, with bounds |
| Flux-level injections are easier than pixel-level ones | stated as a limitation; the withheld-sector test and pixel cutouts check the shortlisted real signals |
| A change for TESS alters Kepler results | the regression gate (P3.0) |
