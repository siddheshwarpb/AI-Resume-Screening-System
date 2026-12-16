# Benchmark Job 2: Senior Data Scientist / ML Engineer

Synthetic benchmark dataset (`r01.txt` .. `r10.txt`) designed to test out-of-sample generalization across 10 diagnostic probes.

## Experience `years` Convention
- Reference date (`EVAL_TODAY`): `2026-06-01`.
- `"Present"` / `"Current"` resolves to `2026-06`.
- Months are counted **inclusively** (`end_month - start_month + 1`), with overlapping intervals merged via interval union (`r06.txt` overlaps at `2025-12`; `r09.txt` overlaps Jan-Mar 2024 and has a 2021 gap).
