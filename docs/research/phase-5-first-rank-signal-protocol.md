# Phase 5 — First-rank signal audit (preregistered protocol)

## Status
Research-only protocol. No algorithm or production behavior is changed.

## Question
Do frozen TRIS candidate-generation methods identify the actual digit at rank 1 more often than a fair random digit, and does any observed advantage persist across independent chronological blocks?

## Frozen methods
Primary family (six individual method ranks, K=1):
1. `adaptive` — Adaptativa según contexto
2. `continuity` — Continuidad y persistencia
3. `transition` — Transición y cambio
4. `equilibrium` — Equilibrio multiventana
5. `pool-consensus` — Consenso de los 14 pools
6. `mixture` — Mezcla meta-adaptativa, a partir de los cinco rankings anteriores y weights from `selectAdaptiveProposalWeights`; weights reconstructed only from earlier eligible outcomes, with the engine's frozen defaults.

Secondary composites:
- V2-selected trio (secondary composite)
- Fixed trio (secondary composite)

The primary-family count is six because `mixture` is a separate sixth proposal; it is not a sixth individual `ProposalKind`.

No weights, thresholds, or strategy labels may be tuned on the evaluation period.

## Outcomes and budgets
- Primary endpoint: per-position hit rate at K=1 (one top-ranked digit).
- Secondary endpoints: K=2 and K=3 coverage; position-specific R1–R5 rates; 5/5 and draw-level hit distributions.
- K=2 and K=3 are secondary/exploratory. No K=10 test.
- Coverage is descriptive candidate inclusion, not draw probability, prize probability, or expected value.

## Chronological design
- Reconstruct every evaluated forecast using only information available strictly before its draw.
- Use a rolling-origin evaluation over the latest 1,000 eligible draws (or all eligible draws if fewer; report exact range and shortfall).
- Divide the evaluation into ten consecutive chronological blocks (equal-sized as possible; disclose boundaries).
- Report aggregate performance and every block separately; no pooling concealment.
- If source history cannot support the minimum of 500 eligible draws, classify the study as underpowered/diagnostic, not confirmatory.
- No post-hoc exclusion of draws. Data-quality exclusions must be pre-defined and listed.

## Null controls
For each draw-position:
1. Uniform random digit control, one digit (primary K=1); K=2/3 unique-digit subsets for secondary endpoints.
2. Prior-frequency baseline, calculated strictly from the training history.
3. Rank/label permutation control for the strategy ranking (only if implemented without leakage).
- For the primary K=1 uniform test, use the exact Binomial( n, 0.10 ) tail; no Monte Carlo seed or error applies. Secondary K=2/3 null tests, when implemented, use deterministic seeded Monte Carlo (at least 4,999 reps) or exact enumeration when feasible.
- Preserve draw-position structure and the evaluation sample when comparing controls.
- Report Monte Carlo precision/uncertainty and seed.

## Multiplicity
- Primary family: six frozen individual methods at K=1, tested against uniform random. Apply Holm correction across six tests.
- Composite selector tests and K=2/3 are secondary; clearly label and apply Holm within each predeclared secondary family.
- Do not promote an exploratory result as confirmatory.

## Reporting
Per method: raw hits/denominator, rate, difference from uniform and prior-frequency baseline, uncertainty interval, raw p, adjusted p, and block-by-block rates. The primary runner currently reports these for K=1; K=2/3 and composites are pending implementation.
Report R1–R5 separately, draw-level 0–5 hit distribution, stability/heterogeneity across blocks, and data quality.
Include code/version, source SHA or dataset fingerprint, seed, and exact forecast reconstruction procedure.
A positive result requires: (a) primary Holm-adjusted p < 0.05, (b) positive effect vs both null baselines, (c) directionally positive in at least 8/10 blocks, and (d) replication on a later untouched prospective period. Otherwise classify as no evidence / exploratory.

## Decision gates
- Gate A: source/history and leakage audit passes.
- Gate B: reproducible chronological reconstruction passes.
- Gate C: primary endpoint and controls are valid.
- Gate D: no confirmatory claim until prospective replication.
- Any failed gate stops interpretation and triggers a data/method audit.

## Safety and scope
Research only. No merge, production changes, betting recommendation, or claims of prediction certainty.
