# Changelog

All notable changes for Phase 6 and Phase 7 are documented here with what changed and why.

## [Phase 6.A] - Experience-Years Scoring-Time Drift Fix
### Changed
- **`src/scoring/aggregator.py` (`_with_current_experience`, `score_candidate`, `score_batch`)**: Recompute `total_experience_years` at scoring time from stored `(start_date, end_date, is_current)` intervals using the injected `today` date, instead of relying on the value cached at extraction time.
- **`src/scoring/experience_scorer.py` (`score_experience`)**: Resolve `today` once and recompute total experience years with `today` so seniority alignment and returned totals cannot drift with stale cached profiles.
- **`src/pipeline.py` (`process_resume`, `screen`)**: Resolve `effective_today = today or date.today()` at the `screen()` entry point and forward `today` through `process_resume()`.
- **`src/extraction/resume_extractor.py` (`compute_total_experience_years`)**: Documented the inclusive whole-month convention (`end_idx - start_idx + 1`, interval union for overlaps, `'Present'` mapped to `today`'s month).
- **`eval/evaluate_ranking.py` & `eval/benchmark_dataset/job1_senior_backend/`**: Read `total_experience_years` from the scoring-time `RankedCandidate` profile evaluated at `EVAL_TODAY = 2026-06-01`, updated `labels.json` `years` facts to match the documented inclusive month convention, and documented the convention in `job1_senior_backend/README.md`.
- **`tests/test_experience.py`**: Added unit tests with hand-computed expectations covering single jobs, `'Present'` with injected `today`, overlapping jobs, gaps, invalid start-after-end intervals, year-only dates, future start dates, and stale cached `total_experience_years`.

### Why
Cached extractions froze `total_experience_years` at wall-clock `date.today()` (Dec 2026 vs `EVAL_TODAY` June 2026, adding ~+0.5 years), and `job1_senior_backend/labels.json` used exclusive month differences while all unit tests and `compute_total_experience_years()` use inclusive whole-month counting. Computing years at scoring time keeps cached profiles valid across calendar changes and lowered benchmark experience MAE to `0.019` years.
