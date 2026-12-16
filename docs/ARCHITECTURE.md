# Architecture Overview

## Layered Design

| Layer | Directory / File | Responsibility |
| :--- | :--- | :--- |
| **Config & Utils** | `src/config.py`, `src/utils/` | Pydantic-validated `.env` settings, structured JSON logging (`request_id` + API key scrubbing), Gemini retry/cost client (`tenacity`). |
| **Schemas** | `src/schemas/` | Canonical Pydantic v2 models (`CandidateProfile`, `JobRequirements`, `ScoringWeights`, `MatchBreakdown`, `RankedCandidate`). |
| **Ingestion** | `src/ingestion/` | Content-based file detection, PyMuPDF + Gemini Vision OCR fallback, DOCX paragraph/table parsing, prompt-injection stripping, PII redaction, safe ZIP unpacking, SHA-256 deduplication. |
| **Extraction** | `src/extraction/` | Gemini Structured Outputs (`temperature=0.0`) paired with deterministic contact verification, skill taxonomy normalization (`data/skill_taxonomy.json`), and interval-union experience math. |
| **Scoring** | `src/scoring/` | Five independent signals (`skill_matcher`, `embeddings`, `lexical`, `experience_scorer`, `education_scorer`), weighted `aggregator`, knockout rules, and optional Stage-2 `reranker`. |
| **Explainability** | `src/explainability/` | Verbatim resume evidence quote extraction, requirement gap lists, and targeted follow-up interview questions. |
| **Pipeline** | `src/pipeline.py` | Stateless orchestration (`ingest_files`, `process_resume`, `screen`, exports) with zero Streamlit or FastAPI imports. |
| **Service & Storage** | `src/service.py`, `src/storage/` | DB-backed workflows (`Services` dependency container for test fakes), SQLAlchemy 2.x ORM models, SQLite/PostgreSQL support, content-addressed `cache_entries`, Alembic migrations. |
| **Interfaces** | `api/` & `app.py` | FastAPI REST service (persistent DB, `X-API-Key` auth, `X-Request-ID` middleware) and standalone Streamlit recruiter workspace (`st.session_state`). |

## Key Architectural Decisions
1. **Why `src/service.py` has no FastAPI imports:** Keeping DB workflows independent of HTTP routing makes them trivially testable with SQLite in-memory sessions and reusable from CLI scripts or future frontends.
2. **Standalone `app.py` vs persistent `api/`:** `app.py` calls `src/pipeline.py` directly in `st.session_state` for zero-setup interactive demos, while `api/` persists state in SQLite (local) or PostgreSQL (Compose/prod).
3. **`pgvector` readiness without premature schema churn:** Compose uses `pgvector/pgvector:pg16` and the initial Alembic migration executes `CREATE EXTENSION IF NOT EXISTS vector` on PostgreSQL, while embeddings remain in `cache_entries` until a cross-job vector-search feature requires an indexed `vector` column.
4. **Scoring-time experience math:** Extracted `ExperienceItem` dates are cached, and `total_experience_years` is recomputed at scoring time against an injected `today` date so cached extractions never drift with the calendar.
