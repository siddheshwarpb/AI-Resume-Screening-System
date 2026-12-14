# AI Resume Screening System — 7-Phase Execution Roadmap

**Source Architecture:** [ROADMAP.md](ROADMAP.md)  
**Working Strategy:** Work through one phase at a time. At the end of each phase, verify all checks pass, commit with a descriptive message, tag the milestone (`phase-1`, `phase-2`, ...), and push to GitHub so we always have a clean rollback point.

---

## GitHub Safety Workflow (Run at Every Phase)

> [!CAUTION]
> Never run `git add .` before verifying `.gitignore` excludes `.env`, `venv/`, `__pycache__/`, and local database/cache files.

### Standard Phase Checkpoint (After Completing a Phase)
```bash
git status
git add -A
git commit -m "feat(phase-X): <short summary of completed phase>"
git tag -a phase-X-complete -m "Completed Phase X"
git push origin main --follow-tags
```

### Emergency Rollback Commands (If Something Breaks)
* **Discard uncommitted local edits in the current phase:**
  ```bash
  git restore .
  git clean -fd
  ```
* **Revert a pushed phase commit safely (keeps history):**
  ```bash
  git revert <commit-hash>
  git push origin main
  ```
* **Jump back to a known-good phase tag (new branch from tag):**
  ```bash
  git checkout -b recovery-from-phase-X phase-X-complete
  ```

---

## Phase Overview

| Phase | Focus Area | Primary Files / Directories | Git Tag |
| :--- | :--- | :--- | :--- |
| **Phase 1** | Foundation, Config, Dependencies & Git Setup | `.gitignore`, `.env.example`, `requirements.txt`, `src/config.py`, `src/utils/logging_config.py`, `src/utils/llm_client.py`, `app.py` | `phase-1-complete` |
| **Phase 2** | Multi-Format Batch Ingestion & Sanitization | `src/ingestion/router.py`, `pdf_parser.py`, `docx_parser.py`, `sanitizer.py` | `phase-2-complete` |
| **Phase 3** | Schemas, Skill Taxonomy & Structured Extraction | `src/schemas/*.py`, `data/skill_taxonomy.json`, `src/extraction/*.py` | `phase-3-complete` |
| **Phase 4** | Hybrid ML/NLP Scoring & Ranking Engine | `src/scoring/*.py` | `phase-4-complete` |
| **Phase 5** | Explainability & Recruiter Decision-Support UI | `src/explainability/explainer.py`, `app.py` | `phase-5-complete` |
| **Phase 6** | Persistence, FastAPI Backend, Tests & Evaluation | `src/storage/*.py`, `api/**`, `tests/**`, `eval/**` | `phase-6-complete` |
| **Phase 7** | Deployment, CI/CD, Observability & Docs | `Dockerfile`, `docker-compose.yml`, `.github/workflows/ci.yml`, `README.md` | `phase-7-complete` |

---

## Phase 1: Foundation, Config, Dependencies & Git Setup

**Goal:** Stabilize the prototype, fix dependency mismatches, centralize configuration & LLM error handling, and establish Git/GitHub version control so `.env` is protected from day one.

### Tasks
- [ ] **1.1 Fix `.gitignore` & Create `.env.example`:**
  - Ignore `.env`, `venv/`, `.venv/`, `__pycache__/`, `*.pyc`, `.pytest_cache/`, `*.db`, `*.sqlite3`, `.DS_Store`.
  - Add `.env.example` documenting `GOOGLE_API_KEY`, `GEMINI_MODEL`, and default scoring/runtime settings (no real keys).
- [ ] **1.2 Initialize Git & Link GitHub Remote:**
  - Run `git init`, verify `git status` does not list `.env`, and connect `origin` to your GitHub repo.
- [ ] **1.3 Fix & Pin `requirements.txt`:**
  - Replace legacy `google-generativeai` with `google-genai`.
  - Pin core dependencies needed across Phases 1–3 (`streamlit`, `pydantic`, `pydantic-settings`, `python-dotenv`, `pymupdf`, `python-docx`, `pdf2image`, `pillow`, `tenacity`, etc.).
- [ ] **1.4 Implement `src/config.py`:**
  - Use `pydantic-settings` (`BaseSettings`) to load and validate `.env` (`GOOGLE_API_KEY`, `GEMINI_MODEL`, `MAX_FILE_SIZE_MB`, `MAX_BATCH_FILES`, default scoring weights `w1..w5`).
  - Fail fast with clear user-facing errors when required configuration is missing.
- [ ] **1.5 Implement `src/utils/logging_config.py` & `src/utils/llm_client.py`:**
  - Structured JSON logging (explicitly avoiding logging raw PII or API keys).
  - Centralized Gemini client wrapper with `tenacity` exponential backoff/jitter on `429`/transient errors and token/cost tracking.
- [ ] **1.6 Stabilize `app.py`:**
  - Wire `src/config.py` and `src/utils/llm_client.py`.
  - Remove unused base64 line (`_ = base64.b64encode(...)`).
  - Validate non-empty Job Description before calling Gemini and wrap file/API errors in `try/except`.

### Phase 1 Verification & GitHub Checkpoint
- Run `streamlit run app.py` and verify startup check, empty-JD warning, and single-PDF flow still work cleanly.
- Verify `git status` shows `.env` is ignored.
- **Push to GitHub:** commit + tag `phase-1-complete` + `git push origin main --follow-tags`.

---

## Phase 2: Multi-Format Batch Ingestion & Sanitization

**Goal:** Replace single-PDF image rasterization with fast, resilient, secure batch ingestion for PDF, DOCX, TXT, and ZIP files.

### Tasks
- [ ] **2.1 Build `src/ingestion/pdf_parser.py`:**
  - Extract text, layout blocks, and reading-order columns using **PyMuPDF (`fitz`)**.
  - Add **scanned-page OCR fallback**: if a page yields `< 100` characters, rasterize only that page and extract via OCR (`pytesseract` or Gemini Vision fallback).
  - Detect and isolate password-protected / corrupt PDFs cleanly.
- [ ] **2.2 Build `src/ingestion/docx_parser.py`:**
  - Extract text from both paragraphs **and** tables using `python-docx`.
- [ ] **2.3 Build `src/ingestion/sanitizer.py`:**
  - Normalize whitespace, strip zero-width/invisible characters, and remove common prompt-injection directives.
  - Implement a reversible/toggleable **PII Redactor** (mask name, email, phone, URLs, street address, graduation-year age proxies) to support Blind Screening Mode.
- [ ] **2.4 Build `src/ingestion/router.py`:**
  - Detect file type (`PDF`, `DOCX`, `TXT`, `ZIP`), safely unpack `.zip` archives (guard against zip-bombs, path traversal, file count/size limits).
  - Compute **SHA-256 hash** on file bytes / normalized text for batch deduplication.
  - Return structured per-file results (`Success` / `Duplicate` / `Failed` with reason) so one bad file never crashes a batch.

### Phase 2 Verification & GitHub Checkpoint
- Test ingesting mixed valid PDFs (native + scanned), DOCX (with tables), TXT, ZIP, duplicate files, and a corrupt file.
- **Push to GitHub:** commit + tag `phase-2-complete` + `git push origin main --follow-tags`.

---

## Phase 3: Canonical Schemas, Skill Taxonomy & Structured Extraction

**Goal:** Convert unstructured Resume and Job Description text into validated Pydantic objects with normalized skills and deterministic experience math.

### Tasks
- [ ] **3.1 Define Canonical Schemas (`src/schemas/`):**
  - `src/schemas/resume.py`: `ContactInfo`, `ExperienceItem`, `EducationItem`, `ExtractedSkill`, `CandidateProfile` (with isolated `contact` block for Blind Mode).
  - `src/schemas/job.py`: `SkillRequirement`, `ScoringWeights` (validated sum = `1.0`), `KnockoutRule`, `JobRequirements`.
  - `src/schemas/scoring.py`: `EvidenceSnippet`, `MatchBreakdown`, `FitTier`, `RankedCandidate`.
- [ ] **3.2 Build Skill Taxonomy (`data/skill_taxonomy.json` + `src/extraction/skill_taxonomy.py`):**
  - Curate canonical skills, aliases (`k8s` -> `Kubernetes`, `tf` -> `TensorFlow`, `Postgres` -> `PostgreSQL`), categories, and parent/child relationships (`FastAPI` -> `Python`, `REST APIs`).
  - Implement exact alias mapping + guarded fuzzy matching (`rapidfuzz`, avoiding false positives like `Java` vs `JavaScript`).
- [ ] **3.3 Build `src/extraction/resume_extractor.py`:**
  - Deterministic pass: regex + validation for email/phone/links + date-range parsing (`dateparser` / regex) that merges overlapping work intervals to compute `total_experience_years` accurately.
  - Semantic pass: Gemini Structured Outputs (`response_schema=CandidateProfile`, `temperature=0.0`) via `llm_client.py`.
- [ ] **3.4 Build `src/extraction/jd_extractor.py`:**
  - Extract `role_title`, `seniority_level`, `must_have_skills`, `nice_to_have_skills`, `min_years_experience`, `required_education`, `key_responsibilities`, and `domain_keywords` using Structured Outputs + taxonomy normalization.

### Phase 3 Verification & GitHub Checkpoint
- Verify sample resumes and JDs parse into valid `CandidateProfile` and `JobRequirements` JSON objects with accurate non-overlapping years of experience.
- **Push to GitHub:** commit + tag `phase-3-complete` + `git push origin main --follow-tags`.

---

## Phase 4: Hybrid ML/NLP Scoring & Ranking Engine

**Goal:** Replace prose LLM percentages with a reproducible, mathematically grounded, multi-signal scoring and ranking pipeline.

### Tasks
- [ ] **4.1 Build `src/scoring/skill_matcher.py` (`S_skills`):**
  - Separate Must-Have (e.g., 75% weight) and Nice-to-Have (25% weight) coverage.
  - Tiered credit: exact canonical (`1.0`), taxonomy parent/related (`0.8`), high-similarity unseen phrase (`0.6–0.8`), plus optional recency weighting.
- [ ] **4.2 Build `src/scoring/embeddings.py` (`S_semantic`):**
  - Support Gemini embeddings (`gemini-embedding-001` / `text-embedding-004`) and/or local `sentence-transformers` (`all-MiniLM-L6-v2` / `BAAI/bge-base-en-v1.5`).
  - Compute section-to-section cosine similarity (JD responsibilities/summary vs. candidate experience/projects), scaled to `[0, 100]`.
- [ ] **4.3 Build `src/scoring/lexical.py` (`S_lexical`):**
  - Implement TF-IDF (`scikit-learn`) and/or BM25 (`rank-bm25`) scoring to preserve exact acronyms, compliance codes, and specialized tools (`SOC2`, `HIPAA`, `CUDA`, `gRPC`).
- [ ] **4.4 Build `src/scoring/experience_scorer.py` (`S_experience`):**
  - Score `relevant_experience_years` against `min_years_experience` with smooth decay below threshold and seniority-tier alignment.
- [ ] **4.5 Build `src/scoring/education_scorer.py` (`S_education`):**
  - Ordinal degree hierarchy (`PhD >= Master's >= Bachelor's >= Associate/Bootcamp`) + field relevance + certifications.
- [ ] **4.6 Build `src/scoring/aggregator.py`:**
  - Compute $S_{\text{total}} = w_1 S_{\text{skills}} + w_2 S_{\text{semantic}} + w_3 S_{\text{lexical}} + w_4 S_{\text{experience}} + w_5 S_{\text{education}}$.
  - Evaluate mandatory knockout rules (flagging `Disqualified / Review` transparently) and assign Fit Tiers (`Strong Match >= 80`, `Potential Match 60–79`, `Low Match < 60`).
- [ ] **4.7 Build `src/scoring/reranker.py` (Optional Stage-2):**
  - Top-K refinement via Cross-Encoder (`ms-marco-MiniLM-L-6-v2`) or rubric-grounded LLM audit over extracted JSON + evidence.

### Phase 4 Verification & GitHub Checkpoint
- Score a small test batch of resumes against a JD and verify deterministic, reproducible `0–100` scores, sub-score breakdowns, knockout flags, and sorted ranks.
- **Push to GitHub:** commit + tag `phase-4-complete` + `git push origin main --follow-tags`.

---

## Phase 5: Explainability & Recruiter Decision-Support UI

**Goal:** Deliver a full recruiter decision-support workspace in Streamlit backed by the Phase 2–4 pipeline.

### Tasks
- [ ] **5.1 Build `src/explainability/explainer.py`:**
  - Map every matched/missing skill and requirement to exact verbatim resume quotes (`EvidenceSnippet`).
  - Generate gap summaries and targeted follow-up interview questions for partial/missing requirements.
- [ ] **5.2 Upgrade `app.py` (Recruiter Workspace):**
  - **Job Setup & Review:** Paste/upload JD -> inspect & edit parsed Must-Haves, Nice-to-Haves, Min Years, Knockout toggles, and Scoring Weight sliders (`w1..w5`).
  - **Batch Upload & Progress:** Multi-file uploader (`pdf`, `docx`, `txt`, `zip`) with live progress bar, duplicate count, and unreadable-file warning summary.
  - **Blind Screening Toggle:** Mask PII and demographic proxies before scoring/display (`Candidate #A104`).
  - **Ranked Leaderboard:** Interactive table with filters (score threshold, must-have skills, experience range, recruiter status `New / Shortlisted / Hold / Rejected`).
  - **Candidate Deep-Dive Drawer:** Sub-score waterfall/bar chart, verbatim evidence citations, gap analysis, and interview questions.
  - **Side-by-Side Compare & Export:** Compare 2–3 shortlisted candidates and export results to CSV / Markdown hiring summary.

### Phase 5 Verification & GitHub Checkpoint
- End-to-end UI walkthrough in Streamlit: parse JD, upload multi-format batch + ZIP, adjust weights, toggle Blind Mode, inspect candidate evidence, and export CSV.
- **Push to GitHub:** commit + tag `phase-5-complete` + `git push origin main --follow-tags`.

---

## Phase 6: Persistence, FastAPI Backend, Testing & Offline Evaluation

**Goal:** Persist jobs/candidates/embeddings, decouple core logic behind a FastAPI REST service, and validate quality with automated tests and ranking metrics.

### Tasks
- [ ] **6.1 Build Persistence & Caching (`src/storage/`):**
  - `database.py`: SQLAlchemy models (`jobs`, `candidates`, `resumes`, `screening_runs`, `candidate_scores`, `recruiter_notes`) supporting SQLite (dev) and PostgreSQL + `pgvector` (prod).
  - `cache.py`: Content-addressed cache keyed by `(file_sha256, parser_version, embedding_model)` so weight re-tuning runs in `< 1s` without re-calling LLM/embedding APIs.
- [ ] **6.2 Build Decoupled REST API (`api/`):**
  - `api/main.py` & `api/routes/`: `POST /jobs`, `POST /jobs/{id}/resumes`, `POST /jobs/{id}/screen`, `GET /jobs/{id}/rankings`, `PATCH /candidates/{id}/status`, plus `/health`.
- [ ] **6.3 Build Automated Test Suite (`tests/`):**
  - `pytest` unit & integration tests for PDF/DOCX extraction, overlapping date-range math, skill taxonomy aliases, scoring edge cases (`0%`, `100%`, knockouts, empty sections), PII redaction, prompt-injection stripping, and mocked Gemini/API routes.
- [ ] **6.4 Build Offline Evaluation Suite (`eval/`):**
  - Create `eval/benchmark_dataset/` (sample JDs + anonymized resumes + human relevance labels `0..3`).
  - Implement `eval/evaluate_ranking.py` measuring `NDCG@5`, `NDCG@10`, `Spearman rho`, `Precision@K`, experience MAE, latency, and estimated API cost.

### Phase 6 Verification & GitHub Checkpoint
- Run `pytest` (100% pass), run `eval/evaluate_ranking.py`, and test FastAPI endpoints via `uvicorn api.main:app` (`/docs`).
- **Push to GitHub:** commit + tag `phase-6-complete` + `git push origin main --follow-tags`.

---

## Phase 7: Deployment, CI/CD, Observability & Final Documentation

**Goal:** Package the application for reproducible production deployment, automate lint/test checks in CI, and finalize documentation.

### Tasks
- [ ] **7.1 Containerization (`Dockerfile` & `docker-compose.yml`):**
  - Create multi-service `docker-compose.yml` (Streamlit UI + FastAPI API + PostgreSQL with `pgvector`), including system dependencies (`poppler-utils`, `tesseract-ocr` if used).
  - Configure `/health` checks and non-root container user.
- [ ] **7.2 CI Pipeline (`.github/workflows/ci.yml`):**
  - Run `ruff` (lint/format check) and `pytest` automatically on every push and pull request to `main`.
- [ ] **7.3 Finalize `README.md`:**
  - Document architecture diagram, system prerequisites (`poppler-utils`, Python 3.12), `.env` setup, local run commands (Streamlit + FastAPI), Docker deployment instructions, test/eval commands, and Blind Mode / compliance notes.
- [ ] **7.4 Production Smoke Test & Release:**
  - Build and boot the full stack via `docker compose up --build`, verify UI + API + DB persistence + health checks end-to-end.

### Phase 7 Verification & Final Release Push
- Confirm CI passes on GitHub Actions, Docker stack runs cleanly, and no secrets exist in git history.
- **Final Release Push to GitHub:** commit + tag `phase-7-complete` (and optional `v1.0.0`) + `git push origin main --follow-tags`.
