# Phase 5 prospective replication — R1 Adaptativa (frozen protocol)

**Status:** preregistered / awaiting new observations  
**Branch:** `research-phase5-prospective-r1-adaptive-v1`  
**Protocol version:** 1.0  
**No production deployment or merge is authorized by this protocol.**

## Rationale
The retrospective Phase 5 audit (1,000 draws, 5,000 position observations) did not establish a global method advantage. R1 Adaptativa showed an exploratory R1 rate of 123/1,000 (12.30%), but that position-level result was selected after inspecting historical results and is not confirmatory. This protocol tests that specific hypothesis only on future, not-yet-observed draws.

## Frozen hypothesis and endpoint
- **Target:** first digit/position (R1) of each TRIS result.
- **Candidate:** Adaptativa method, rank 1 only, as implemented in the audited Phase 5 engine. No parameter tuning, method changes, or switching.
- **Primary outcome:** indicator that the candidate's rank-1 digit equals the official R1 result.
- **Null benchmark:** 10% hit rate (uniform digit chance).
- **Primary hypothesis:** prospective R1 hit rate is greater than 10%; one-sided test, alpha = 0.05.
- **Secondary comparator:** chronological prior-frequency mode, computed strictly from draws available before each forecast. Report candidate-minus-mode paired hit difference and paired discordant counts; do not treat this comparison as the primary endpoint.
- **No other positions, methods, K values, combinations, or derived metrics are confirmatory in this replication.**

## Sample and timing
- Collect **2,000 consecutive eligible future draws** after this protocol's commit timestamp.
- Record and hash each forecast before the result is published/ingested.
- Use official results only; preserve source, draw ID, timestamp, raw digits, ingestion timestamp, and forecast record.
- Do not skip a draw because the prediction or result looks unfavorable. Missing/corrupt data is logged, resolved from source, and eligibility is adjudicated without seeing method performance. Any excluded record and reason must be documented.
- No interim significance testing, early stopping, or sample-size changes. If the target 2,000 draws cannot be completed, report incomplete and do not make a confirmatory claim.

## Locked forecast/data rules
1. Strict rolling-origin: forecast inputs may include only data available before that draw.
2. Candidate forecast and prior-mode comparator must be generated and timestamped before outcome access.
3. Freeze engine commit, configuration, source-data checksum, and runtime dependencies at the start. Any code/config/source change invalidates this replication; restart with a new protocol/version and future sample.
4. If the current engine cannot reproducibly generate rank-1 candidate forecasts without manual intervention, pause and fix tooling before collecting; do not hand-select predictions.
5. Preserve all raw forecasts and outcomes; compute results from this append-only record.

## Analysis plan (after 2,000 eligible draws)
- Primary: hits / 2,000, rate, exact one-sided binomial test against p=0.10, and 95% Wilson interval.
- Secondary: candidate vs prior-mode paired 2x2 counts (candidate-only wins, mode-only wins, ties), exact one-sided McNemar/binomial test on discordant pairs, and paired hit-rate difference with a draw-level bootstrap 95% CI.
- Report chronological 20-block summaries (100 draws/block) descriptively, not as separate hypothesis tests.
- Provide data completeness, reproducibility hashes, any deviations, and a full audit trail.
- **Confirmatory success requires** primary p < 0.05, candidate rate above 10%, and protocol/data integrity intact. The prior-mode comparison remains secondary and is reported regardless of outcome.
- Failure to meet criteria is a negative/inconclusive replication; no post-hoc alternative may be substituted and called confirmatory.

## Integrity / interpretation
A result cannot recreate or predict a random lottery with certainty. Even a successful test is evidence limited to this endpoint and replication window, not proof of a general winning strategy or actionable edge. Keep all work in research branches; do not merge or deploy without explicit authorization.

## Historical audit reference
- Window: draws 36019–37018, 1,000 draws / 5,000 position observations.
- Dataset SHA-256: `4e110371f3aaedb563d8bd36de19009afa11dc40565e440ece25856440456134`.
- Retrospective R1 Adaptativa: 123/1,000 = 12.30%, unadjusted exploratory p=0.01036. This was selected post-hoc among position/method results; it is not confirmatory.
- Global Adaptativa: 521/5,000 = 10.42%, cluster-bootstrap CI 9.60–11.24%; difference vs prior-mode -0.18 pp, bootstrap CI -1.38 to +0.98 pp. No global advantage confirmed.
