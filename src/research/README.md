# Tris Analytics research core v1

Additive, isolated statistical research module. It does not alter the current prediction engine or UI.

Capabilities:
- Validate five digits per draw, duplicate IDs, date warnings, and gaps in draw IDs.
- Positional presence frequencies and absence/gap statistics.
- Canonical positional pool engine shared by dashboard, prediction, snapshots and research.
- Seven independent new pools: frequency, long absence, short absence, balanced, recent-frequency, balanced 80/20 and balanced 70/30.
- Walk-forward evaluation and pool-size comparisons across all seven pools: each target pool is built only from earlier draws.
- Existing Final/Pool2–Pool7 pools remain a separate legacy family; Anti remains an exclusion, not a coverage pool.
- Hit-rate comparison to the simple uniform reference k/10.

Cautions: the uniform reference is a simple baseline, not a full significance test. Retrospective method selection, overlapping windows, and multiple comparisons can inflate apparent results. Reserve a chronological holdout and prospective testing. Preserve the leading zero of five-digit results during CSV ingestion; this module accepts digits as a fixed five-element array.
