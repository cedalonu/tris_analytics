# TRIS ICT dashboard data contract

## Purpose

The dashboard separates the absolute characterization reference from relative algorithm performance:

- **ICT (Índice de Caracterización TRIS):** observed positional hits divided by the maximum possible positional hits.
- **IDA:** relative performance against the declared baseline. IDA=100 is baseline parity; it is not the ICT ideal.

The ideal reference is 100%, corresponding to five positional hits for every resolved proposal. This is a theoretical ceiling, not an expected or forecastable result.

## Formula

For each resolved proposal, count the exact positional matches from 0 to 5.

`ICT = 100 * sum(hitsByProposal) / (5 * numberOfResolvedProposals)`

The denominator includes every resolved proposal, including those with zero hits. Pending or unresolved proposals are excluded and reported separately. Do not infer missing contests or silently drop zero-hit rows.

## JSON contract consumed by ResearchDashboard

The current frozen ledger stores one forecast per position (R1–R5). The report generator forms a complete proposal only when exactly one forecast exists for every position with the same family and the same frozen parameters after removing the `position` field. A position hit contributes 1; five positions therefore produce 0–5 hits per complete proposal. Incomplete or unresolved cohorts are counted as pending and are not scored. Full-combination transition forecasts without an explicit position are excluded from this ICT cohort rather than misinterpreted.

Attach the following object to the prospective performance report:

```json
{
  "characterization": {
    "method": "tris-ict-positional-density-v1",
    "idealPercent": 100,
    "summary": {"completeProposals": 1, "pendingProposals": 0, "resolvedPositionForecasts": 5, "pendingPositionForecasts": 0},
  "byContest": [
      {
        "targetDrawId": 37018,
        "hitsByProposal": [0, 1, 2, 0, 5],
        "exactReconstructions": 1
      }
    ]
  }
}
```

- `targetDrawId` identifies the draw being evaluated.
- `hitsByProposal` contains one integer from 0 through 5 for each complete, resolved five-position proposal in that draw.
- `summary` separately reports complete and pending cohorts; incomplete or unresolved five-position cohorts are not scored.
- `exactReconstructions` counts cohorts with all five positional candidate sets containing the actual digit. `exactReconstructionRate` divides this count by complete proposals. This means the winning digit is contained in each of the five positional candidate sets; it does not mean a unique ticket was emitted when candidate sets contain multiple digits. The winning ordered tuple is covered somewhere inside the Cartesian candidate space.
- `positions` reports hits/opportunities for each R1–R5; do not infer it from aggregate ICT.
- `expectedRandomICTPercent` uses each proposal’s frozen candidate-set size as its per-position random inclusion rate (`candidateSetSize / 10`), averaged across five positions. It is a same-budget independent-uniform reference, not a claim that the algorithm’s candidate sets are actually random.
- `expectedRandomExactReconstructions` sums the product of the five per-position inclusion rates for each complete proposal. `exactReconstructionLift` compares observed 5/5 events with that null expectation. `meanCandidateSpaceSize` reports the average Cartesian candidate-space size; it is not a count of generated tickets.
- Zero-hit proposals must be retained as `0`.
- Do not include unresolved proposals in `hitsByProposal`; report them separately in the source report.
- Every proposal must use the same five-position scoring rule and frozen candidate budget within its comparison cohort.
- The dashboard validates each row before calculating the aggregate ICT and per-draw density table.

## Interpretation

The dashboard presents:
1. The fixed 100% ideal reference.
2. ICT observed, only when valid per-proposal/per-draw data are supplied.
3. The count of proposals with 0, 1, 2, 3, 4, and 5 positional hits.
4. Per-draw proposal counts grouped as 0, 1–2, 3–4, and 5 hits, plus per-draw density.
5. Full five-position coverage (5/5) separately from positional density.
6. Per-position contribution R1–R5, when generated from granular resolutions.
7. IDA separately, against the baseline.

An aggregated hit rate or an IDA value is not sufficient to reconstruct the distribution of hits per proposal. If the detailed contract is absent, the dashboard must display “Pendiente” rather than fabricate density or estimate it from aggregate rates.
