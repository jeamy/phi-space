# transitsieve Phase 4: asking Gaia DR4 about the shortlisted candidates

Proposed, 22 December 2026. This plan details Phase 4 of the [pilot plan](exoplanet-transit-search-plan-2026-12-05.en.md)
("Ask a specific question of Gaia DR4") after the [Phase 3 plan](transitsieve-phase3-tess-plan-2026-12-18.en.md). The
pilot plan governs; this plan says what is built, measured and frozen, and in which order. Every point marked
**decision** is the owner's. No star of a sealed field is sent to the Gaia archive before the worker is reviewed and the
rules are frozen.

**State (22 December 2026).**

| Item | State | Evidence |
|---|---|---|
| P4.0 Reachability probe | **passed** (transitsieve cc24330) | `scripts/gaia_dr4_probe.py`, record `phase4/probe/2026-12-22.json`. The DR4 TAP service (`gea.esac.esa.int/tap-server/tap`, 120 `gaiadr4` tables) holds every table and column Phase 4 needs: `gaiadr4.gaia_source` (ref_epoch 2017.5), `gaiadr4.dr3_neighbourhood`, `gaiadr4.gaia_exoplanet_candidates`, `gaiadr4.vari_planetary_transit`, and `gaiadr3.dr2_neighbourhood`. The epoch photometry is not a TAP table: the data server returns it per source as CSV (`/data-server/data?ID=Gaia DR4 <source_id>&RETRIEVAL_TYPE=EPOCH_PHOTOMETRY&RELEASE=Gaia DR4`), one row per field-of-view transit with G, BP, RP times, fluxes, errors and flags. On the public host HD 209458 (G 7.5): 86 visits from Gaia time 1766 to 3670 (BTJD about −36 to 1868); folded on HD 209458 b's ephemeris from the NASA Exoplanet Archive (Albrecht et al. 2012), its one visit inside a transit lies 1.76 % low, 14σ below the robust scatter of 0.125 %. Two visits are gross outliers (−54 % and −88 %, with 8 and 6 CCD observations instead of 9): a quality rule is needed. |
| Decisions 1, 2 and 5 | **decided** (owner's word, 22 December 2026) | Arm B's own-curve shortlist that passed Phase 3's gate (tess-0 and tess-4 apart); the injected curves run blind as a null test; Phase 4 publishes counts only, unsealing is decided after P4.4. |
| P4.1 Worker | **under way** | |
| P4.2–P4.6 | not started | |

## 1. What Phase 4 answers

For each shortlisted candidate of Phase 3 whose transit time is known well enough at Gaia's epoch: do Gaia's own
measurements, taken years before TESS, show the predicted dimming? One of four outcomes per candidate (pilot plan):

- **supporting dimming**: visits inside the predicted windows lie low by about the predicted depth;
- **tension**: enough visits inside the windows, sensitive enough, and no dimming;
- **ambiguous source or timing**: a neighbour that Gaia resolves could carry the signal, or the timing is not good
  enough at the visits;
- **no usable coverage**: too few visits inside the windows, or too little sensitivity. A gap carries no negative weight.

And, before a signal is called possibly new: is it in Gaia's own candidate catalogues (`gaia_exoplanet_candidates`,
`vari_planetary_transit`) or in the TOI table?

## 2. Building blocks

**Identity.** The TIC carries Gaia DR2 ids. The path is TIC → DR2 → `gaiadr3.dr2_neighbourhood` → DR3 →
`gaiadr4.dr3_neighbourhood` → DR4, every hop recorded with its separation and magnitude difference. A star without a
unique match is **unresolved**, not guessed.

**Time.** TESS times are BTJD = BJD_TDB − 2457000. Gaia times are BJD_TCB − 2455197.5. TCB is converted to TDB by
the IAU 2006 rate (about 20 s in 2017, already in the probe).

**Windows per visit.** Phase 3's Gaia gate tested the ephemeris at one epoch, the middle of DR4 (BTJD 866). Gaia's
visits span about 1,900 days, and the uncertainty of a predicted transit grows with the number of orbits from the TESS
data. So each visit gets its own window: half the duration plus k times the predicted uncertainty at that visit, from
the full covariance of epoch and period. A visit counts as **timed** only where that uncertainty is at most half the
duration; untimed visits are counted apart and never used as evidence.

**Visit quality.** A rule from the DR4 data model of the epoch photometry (the meaning of `transit_proc_flags`,
`transit_acq_flags`, `phot_ccd_proc_flags` and the number of CCD observations), cited from the DR4 documentation, not
fitted to the outcomes. The two outliers of the probe are its first test.

**Sensitivity.** The expected depth seen by Gaia (the TESS depth corrected for the dilution of TESS's 21″ pixels against
Gaia's resolution) against the scatter of the star's visits outside the windows. "Tension" needs enough timed
in-window visits whose combined expected significance reaches a fixed level.

**Neighbours.** Phase 3's withheld-sector test marked candidates whose light centre moves during the dip. Gaia resolves
neighbours a TESS pixel blends: the epoch photometry of the neighbours within the TESS aperture can show which star dims.

## 3. Order of work

| Step | What | Data |
|---|---|---|
| P4.1 | The worker: identity path, epoch photometry with its quality rule, time conversion, windows per visit, the four outcomes, every query and response kept in the cache like the archive worker's | public hosts only |
| P4.2 | Development and calibration: known transiting planets and catalogued eclipsing binaries of the **open** development field (labels open); deliberate gap cases (the ephemeris shifted by half a period, in-window visits removed); the expected yield of each outcome | open development field |
| P4.3 | Code review in FORUM on the commit that runs, with ASSENT, as in Phases 1–3; the rules frozen in a preregistration of Phase 4, signed | none |
| P4.4 | The run on the shortlist of the evaluation field | sealed field |
| P4.5 | Known or new: Gaia's candidate catalogues and the TOI table | sealed field |
| P4.6 | The deliverable: a ranked candidate list with evidence, alternatives, cost and a proposed independent follow-up | see decision 5 |

## 4. Sealing

A Gaia source id identifies a star as a TIC does. Source ids of sealed stars, the queries, the responses and every
per-star row go to the sealed ledger only; scripts print counts, commit messages carry no ids. Queries to the ESA
archive for sealed stars happen only in P4.4. They tell the archive which stars were asked about, as any archive query
does; nothing is published by them.

## 5. Decisions for the owner

1. **Which shortlist.** The candidates are the signals in the first 20 of a batch on the stars' own curves that passed
   Phase 3's Gaia gate. Proposal: **arm B's**, because arm B is adopted, on **tess-0** (the frozen transfer, 21 signals)
   and on tess-4 beside it (14), the two counted apart. Arm A's 111 own-curve signals add little that is new: by Phase 3
   most are eclipsing binaries.
2. **Injected curves as a null test.** The shortlist holds 153 and 149 distinct signals on injected curves (tess-0, tess-4). Gaia cannot see an
   injected transit, so every "supporting dimming" found on them is a false support. Proposal: run them through the
   same rules, blind to which is which until the outcomes are frozen, and report the false-support rate beside the
   result.
3. **The thresholds** (k for the windows, the visit quality rule, the significance for "supporting" and the sensitivity
   for "tension"): proposed in P4.2 from the open data, fixed before P4.4 in the preregistration.
4. **Review and cost.** A FORUM review of the worker and the draft preregistration, paid, with a cap (Phase 3's
   reviews cost 19.23 USD). Proposal: 15 USD a run, at most two runs. Phase 4 itself needs no model calls; the Gaia
   archive is free.
5. **The deliverable and the seal.** The pilot's last product is a ranked candidate list with evidence. That needs
   star identities, and Phase 3 promised that no per-star result leaves the evaluator. Proposal: Phase 4 publishes
   counts by outcome only; whether and when the evaluation field is unsealed, so that a named candidate list can be
   published, is decided after P4.4, on the outcomes, as a decision of its own.
6. **Expected yield.** Typical TESS 2-minute targets have G 9–13; Gaia's per-visit precision there is a few tenths of a
   percent, and with about 70–90 visits over 66 months a transit of a few hours a few days long falls into 1–3 of them.
   Many outcomes may be "no usable coverage". P4.2 measures this on the open field before the review is paid.
