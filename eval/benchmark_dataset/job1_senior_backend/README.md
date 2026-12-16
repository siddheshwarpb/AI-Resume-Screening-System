# Benchmark Job 1: Senior Backend Engineer

Synthetic benchmark dataset (`r01.txt` .. `r10.txt`) with owner-assigned `relevance` labels (`0..3`).

## Experience `years` Convention
- Reference date (`EVAL_TODAY`): `2026-06-01`.
- `"Present"` / `"Current"` resolves to `2026-06`.
- Months are counted **inclusively** (`end_month - start_month + 1`), matching `compute_total_experience_years` in `src/extraction/resume_extractor.py` (for example, `Jan 2021 - Dec 2021` is 12 months = `1.0` year; `Jul 2023 - Jun 2026` is 36 months = `3.0` years).
- Overlapping intervals are merged via interval union so overlapping months are counted once (`r05.txt`: `Jun 2025 - Dec 2025` + `Dec 2025 - Jun 2026` = 13 months = `1.08` years).
