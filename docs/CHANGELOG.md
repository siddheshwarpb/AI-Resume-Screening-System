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

## [Phase 6.B] - Ingestion, Sanitizer, Skill Corroboration Tests & Housekeeping
### Changed
- **`src/scoring/skill_matcher.py`**: Committed the skill corroboration rule (`CREDIT_UNVERIFIED = 0.35`, `_has_evidence`) so skills listed without supporting evidence in experience/summary/certifications cannot receive full credit.
- **`tests/test_scoring.py`, `tests/test_edge_cases.py`, `tests/test_api.py`**: Updated synthetic test candidate fixtures to include corroborating experience descriptions where full `1.0` skill credit is expected (fixing the 4 failures caused by the new corroboration check).
- **`tests/test_skill_matcher.py`**: Added a dedicated regression test verifying that keyword-stuffed profiles score clearly below corroborated profiles.
- **`tests/test_ingestion.py` & `tests/test_ingest_sanitizer.py`**: Added tests for content-based `detect_type`, PDF/DOCX parsing, OCR fallback and failure isolation, batch limits, duplicate handling, ZIP path-traversal/zip-bomb/nested-ZIP guards, zero-width cleanup, prompt-injection stripping without false positives, and PII redaction round-trips.
- **`src/ingestion/pdf_parser.py` & `scripts/make_fixtures.py`**: Switched `import fitz` to `import pymupdf as fitz` to remove the `FutureWarning`.
- **`requirements.txt` & `.gitignore`**: Removed unused `pdf2image` dependency (Poppler no longer needed) and ensured `.gitignore` covers `eval/eval_cache.db`, `eval/report_*.json`, `eval/private/`, `samples/`, `.ruff_cache/`, and SQLite journal/WAL files.

### Why
Prevents keyword stuffing in skills sections, closes test coverage gaps for Phase 2 ingestion/security and Phase 6 skill corroboration, eliminates PyMuPDF deprecation warnings, and removes the unused `pdf2image`/Poppler dependency.

## [Phase 6.C] - Out-of-Sample Benchmark Jobs 2 and 3 (Unlabeled)
### Changed
- **`eval/benchmark_dataset/job2_data_science/`**: Added Senior Data Scientist / ML Engineer JD, 10 synthetic fictional resumes (`r01.txt`..`r10.txt`) covering all 10 diagnostic probes (ideal, over-qualified, taxonomy aliases + table layout, different stack, adjacent data-engineering stack, keyword stuffer, BI analyst, unrelated designer, overlapping jobs + gap, prompt injection), computed `years` facts, and `labels.json` with `relevance: null` awaiting owner labeling.
- **`eval/benchmark_dataset/job3_devops/`**: Added Senior DevOps / Cloud Infrastructure Engineer JD, 10 synthetic fictional resumes (`r01.txt`..`r10.txt`) covering the same 10 diagnostic probes, computed `years` facts, and `labels.json` with `relevance: null` awaiting owner labeling.

### Why
Provides two unseen, non-backend benchmark roles so weight and embedding calibration can be evaluated out-of-sample without overfitting to Job 1.

## [Phase 6.D] - Evaluation CLI Filtering, Weight Overrides & Macro Summary
### Changed
- **`eval/evaluate_ranking.py`**: Added `--jobs` folder filtering and validated `--weights w1,w2,w3,w4,w5` override support; summary now reports job and resume counts alongside macro-averages (excluding `None` rather than averaging fake zeros) and stores summary fields in `--out` JSON.
- **`eval/README.md`**: Documented warm-cache evaluation, CLI flags, and the cold-run latency/billable-call measurement procedure.
- **`tests/test_eval_metrics.py`**: Added tests for `parse_weights()`, `select_job_dirs()`, and `macro()` `None`-handling.

### Why
Allows reproducible weight/job sweeps on the warm cache without editing code and prepares the harness for multi-job held-out tuning in 6.E.

## [Phase 6.E & 6.F] - Multi-Job Baseline, Held-Out Tuning & Phase 6 Gate
### Changed
- **`eval/baseline_report.json`**: Committed clean 3-job (30-resume) baseline evaluation report (`macro NDCG@10 = 0.979`, `Spearman = 0.929`, `experience MAE = 0.017 yrs`).
- **`docs/TUNING.md`**: Documented the 32-trial grid search on `job2_data_science`, held-out verification on `job1` and `job3`, probe verification, and the decision to keep default weights and embedding calibration constants.

### Why
Verifies generalization across three distinct technical roles (Backend, Data Science/ML, DevOps) without overfitting to Job 1, and records reproducible baseline metrics prior to Phase 7 deployment.

## [Phase 7.1] - Database Hardening & Alembic Migrations
### Changed
- **`src/storage/database.py`**: Enabled `PRAGMA foreign_keys=ON` on SQLite connections, switched default `DATABASE_URL` to an absolute path under `PROJECT_ROOT`, added `scores` cascade on `Candidate`, added `run_migrations()`, and logged database dialect at init (without secrets).
- **`alembic.ini`, `alembic/env.py`, `alembic/versions/de42497540ba_initial_schema.py`**: Initialized Alembic with initial schema migration and PostgreSQL-guarded `CREATE EXTENSION IF NOT EXISTS vector`.
- **`requirements.txt` & `requirements-dev.txt`**: Added `alembic` and `psycopg[binary]` to runtime requirements; separated `pytest`, `httpx`, `ruff`, and `pip-audit` into `requirements-dev.txt`.
- **`tests/test_storage.py`**: Added tests for absolute default SQLite path, `PRAGMA foreign_keys=ON` enforcement + ORM cascade deletes, and Alembic upgrade on empty SQLite.

### Why
Prevents silent foreign-key orphans on SQLite, stops relative-path DB splits when launched from different working directories, and prepares PostgreSQL + `pgvector` migrations for containerized deployment.

## [Phase 7.2] - Containerization & Production Guard
### Changed
- **`Dockerfile` & `.dockerignore`**: Built non-root `python:3.12-slim` image with layer-cached `requirements.txt`, excluding `.env`, caches, and local DB/eval artifacts.
- **`docker-compose.yml`**: Configured `db` (`pgvector/pgvector:pg16`), `api` (`alembic upgrade head && uvicorn`), and `ui` (`streamlit run app.py`) with healthchecks, named `pgdata` volume, bounded JSON logs, and runtime secret injection.
- **`api/main.py` & `.env.example`**: Added `APP_ENV=production` guard refusing startup when `API_KEY` is unset; documented `APP_ENV` and `POSTGRES_*` variables in `.env.example`.
- **`tests/test_api.py`**: Added `test_production_mode_requires_api_key`.

### Why
Provides reproducible multi-service deployment without baking secrets or System/Poppler bloat into container images, and ensures unauthenticated production starts fail closed.

## [Phase 7.3] - GitHub Actions CI & Ruff Configuration
### Changed
- **`pyproject.toml`**: Added `ruff` lint (`E`, `F`, `I`, `B`, `UP`) and formatting config.
- **`.github/workflows/ci.yml`**: Added CI workflow running `ruff check .`, `ruff format --check .`, `pytest -q` (Python `3.12` & `3.13` matrix, no API key required), `docker compose config -q`, and `docker build`.
- **`.github/workflows/eval.yml`**: Added manual `workflow_dispatch` evaluation workflow uploading `eval/report_ci.json`.

### Why
Automates lint, formatting, unit/integration tests, and Docker build verification on every push and PR to `main`, while keeping paid evaluation runs strictly manual.

## [Phase 7.4] - Security, Request-ID Observability & PII Deletion Endpoints
### Changed
- **`src/utils/logging_config.py` & `api/main.py`**: Added `X-Request-ID` HTTP middleware with `ContextVar` injection so every JSON log line carries `request_id` (plus method/path/status/elapsed_ms) without logging any PII or payloads.
- **`src/service.py`, `api/routes/jobs.py`, `api/routes/candidates.py`**: Added `DELETE /jobs/{job_id}` and `DELETE /candidates/{candidate_id}` endpoints (`204` / `404`) relying on ORM cascades to purge candidate/resume/score records.
- **`tests/test_api.py`**: Added `test_request_id_and_no_pii_in_upload_logs` and `test_delete_candidate_and_job_cascades`.

### Security Audit Notes
- `pip-audit -r requirements.txt`: Reported `PYSEC-2026-1845` on `pytest 8.4.2` (fix in `9.0.3`; left un-upgraded per policy, dev/test dependency only).
- Git history secret scan: `.env` has `0` commits in history; the only `"AIza"` match in git history is the scrubbing regex in `src/utils/logging_config.py`.

## [Phase 7.5] - Project & Architecture Documentation
### Changed
- **`README.md`**: Added complete setup, prerequisites, `.env` variable table, local & Docker run instructions, testing/eval guides, API endpoint reference with `curl` examples, Blind Screening & compliance notes, data retention/deletion details, and troubleshooting.
- **`docs/ARCHITECTURE.md`**: Documented the layered codebase architecture and key design decisions.

### Why
Ensures a new developer or operator can configure, run, test, evaluate, and safely deploy the system in minutes with transparent documentation of Blind Mode and PII boundaries.

## [Phase 7.6] - Requirements Audit, Shared Docker Image & Offline Smoke Script
### Changed
- **`requirements.txt`**: Added missing runtime imports `numpy>=2.0` and `scikit-learn>=1.6,<2` discovered via AST import audit; removed `pytest` from runtime requirements (kept in `requirements-dev.txt`, yielding `0` vulnerabilities in `pip-audit -r requirements.txt`).
- **`Dockerfile` & `docker-compose.yml`**: Enabled BuildKit pip cache mount in `Dockerfile`, shared `ats-resume-screener:latest` across `api` and `ui`, and forwarded `API_KEY`/`APP_ENV` overrides in Compose.
- **`scripts/smoke_test.py`**: Added `$0`-cost offline Compose smoke-test script verifying `/health`, UI `/_stcore/health`, `X-API-Key` enforcement (`401`), `POST /jobs` with supplied requirements (`201`), persistence across `db`/`api` restarts, and `DELETE /jobs/{id}` (`204`).
- **Status note**: Live `docker compose up --build` smoke test was stopped mid-download during `pip install` (`~45–75 kB/s` link) at user stop request; Compose config, `pip-audit`, `ruff`, `pytest`, and `eval` all pass locally.

## [Phase 7.6 & 7.7] - Postgres Startup Migration Fix & Verified Compose Smoke Test
### Changed
- **`src/storage/database.py` & `alembic/env.py`**: Fixed `init_db()` passing `str(target.url)` (which masks the password as `***`) to Alembic by passing `target.url.render_as_string(hide_password=False)` via `cfg.attributes["connection_url"]`, and guarded `fileConfig` in `alembic/env.py` so existing JSON logging handlers are preserved.
- **`docs/SMOKE_TEST.md`**: Recorded full two-pass passing Docker Compose smoke test output (`db` + `api` + `ui`, `X-API-Key` enforcement, Alembic PostgreSQL migration, restart persistence, `down`/`up` volume persistence, and `DELETE /jobs/{id}`).

### Why
Resolved a silent password-masking bug when `uvicorn` ran programmatic Alembic migrations against PostgreSQL and verified the entire containerized stack end-to-end.

## [Post-Phase 7 Debug] - Streamlit JD-Edit Persistence Fix & UI Tests
### Changed
- **`app.py`**: Fixed `ss.job = base.model_copy(...)` being mistakenly indented inside `if ko_degree and education:` (which previously discarded role/skills/weights/knockout edits whenever `ko_degree` was unchecked), and replaced deprecated `use_container_width=True` with `width="stretch"` on `st.data_editor`.
- **`tests/test_app_ui.py`**: Added `streamlit.testing.v1.AppTest` tests verifying `app.py` renders all tabs without errors and persists JD edits when `ko_degree` is unchecked.

### Why
Caught during end-to-end project debugging so recruiter weight/skill/knockout edits in Tab 1 actually apply to re-scoring and screening.

## [Web Step 2] - REST API Endpoints for Web UI
### Changed
- **`src/pipeline.py` & `src/service.py`**: Forwarded `injection_flags` to `UploadReport.injections_stripped`; added `total_experience_years` to `RankingRow` and `weights`/`knockout_rules` to `RankingsOut`; implemented `list_jobs()`, `get_job_detail()`, `list_runs()`, `export_rankings_csv()` (reusing `rows_to_csv`), `list_notes()`, and `add_note()`.
- **`api/main.py`, `api/schemas.py`, `api/routes/jobs.py`, `api/routes/candidates.py`**: Added `GET /jobs`, `GET /jobs/{id}`, `GET /jobs/{id}/runs`, `GET /limits`, `run_id` query parameter on `GET /jobs/{id}/rankings`, `GET /jobs/{id}/rankings.csv`, `GET/POST /candidates/{id}/notes`, and optional `CORS_ORIGINS` middleware (default disabled).
- **`tests/test_api.py`**: Added unit tests with `Services` fakes covering all new endpoints, CSV formula-injection/blind safety, notes validation, and `X-API-Key` enforcement.

### Why
Gives the React `web/` client typed REST endpoints for job management, run history/deltas, evidence-strip weights, recruiter notes, upload limits, and blind-safe CSV export without duplicating backend logic.













