# AI Resume Screening System

An explainable, hybrid ML/NLP + Gemini resume screening and candidate ranking platform featuring a React + TypeScript web app (`web/`), a persistent FastAPI REST service (`api/`), and a legacy Streamlit prototype (`app.py`).

---

## UI Screenshots

### Landing Page (Desktop & Mobile)
![Landing page on desktop](docs/screenshots/landing-desktop.png)

### Recruiter Workspace — Shortlist (Obsidian Dark & Light Themes)
![Recruiter shortlist in dark theme](docs/screenshots/workspace-shortlist-dark.png)
![Recruiter shortlist in light theme](docs/screenshots/workspace-shortlist-light.png)

### Candidate Deep-Dive Drawer & Side-by-Side Comparison
![Candidate evidence drawer](docs/screenshots/candidate-drawer.png)
![Candidate comparison view](docs/screenshots/workspace-compare.png)

### Extracted Requirements, Decision & Export, Mobile Responsive View
| Requirements & Weights | Decide & Export | Mobile (360px) |
| :---: | :---: | :---: |
| ![Extracted requirements](docs/screenshots/workspace-requirements.png) | ![Decide and export](docs/screenshots/workspace-decide-export.png) | ![Mobile hero view](docs/screenshots/landing-mobile.png) |

---

## What It Does
- **Multi-format batch ingestion:** Parses native & scanned PDFs (PyMuPDF + Gemini Vision OCR fallback), DOCX (paragraphs + tables), TXT, and ZIP archives with SHA-256 deduplication and ZIP-bomb/path-traversal guards.
- **Prompt-injection & PII sanitization:** Strips invisible characters and common injection directives before extraction, and supports **Blind Screening Mode** (default in the API).
- **Hybrid structured extraction:** Combines Gemini Structured Outputs (`google-genai` + Pydantic v2) with deterministic contact grounding, skill-taxonomy normalization (`data/skill_taxonomy.json`), and non-overlapping date-interval experience math.
- **Transparent ML/NLP scoring (`0–100`):** Combines five auditable signals (`s_skills`, `s_semantic`, `s_lexical`, `s_experience`, `s_education`) with configurable weights (`w1..w5`), knockout flags, and fit tiers (`Strong Match`, `Potential Match`, `Low Match`, `Disqualified / Review`).
- **Decision support & persistence:** Generates verbatim evidence quotes, gap summaries, and suggested interview questions; persists jobs, runs, rankings, and content-addressed LLM/embedding caches in SQLite (dev) or PostgreSQL + `pgvector` (prod).

---

## Architecture & Data Flow

```mermaid
flowchart LR
    U["Upload (PDF / DOCX / TXT / ZIP)"] --> I["Ingestion & Sanitization (src/ingestion/)"]
    I --> E["Structured Extraction + Taxonomy (src/extraction/)"]
    E --> S["Hybrid Scoring & Ranking (src/scoring/)"]
    S --> X["Explainability & Evidence (src/explainability/)"]
    X --> UI["Streamlit Workspace (app.py)"]
    X --> API["FastAPI REST API (api/)"]
    API --> DB["SQLite / PostgreSQL + Cache (src/storage/)"]
```

**Data flow:** `upload -> ingest (parse, sanitize, SHA-256 dedupe) -> extract (Gemini JSON + deterministic date/contact pass) -> score (skills + embeddings + BM25/TF-IDF + experience + education) -> explain (verbatim quotes + gaps + questions) -> store (SQLite/PostgreSQL + cache_entries)`.

For deeper layer details, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/TUNING.md](docs/TUNING.md).

---

## Prerequisites
- **Python 3.12** (recommended; CI tests both `3.12` and `3.13`).
- A **Google Gemini API key** (`GOOGLE_API_KEY`) for live extraction/embeddings/OCR.
- **No Poppler or Tesseract system packages required** — PDF parsing and scanned-page rasterization run via PyMuPDF (`pymupdf`), and scanned-page OCR uses Gemini Vision.
- **Docker & Docker Compose** (optional, for containerized Postgres + API + UI deployment).

---

## Environment Setup (`.env`)
Copy `.env.example` to `.env` and fill in your values (never commit `.env`):

```bash
cp .env.example .env
```

| Variable | Default / Example | Description |
| :--- | :--- | :--- |
| `GOOGLE_API_KEY` | *(required)* | Gemini API key used for extraction, embeddings, and scanned-PDF OCR. |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini model ID for structured extraction and OCR. |
| `MAX_FILE_SIZE_MB` | `10` | Per-file upload limit in MB. |
| `MAX_BATCH_FILES` | `50` | Maximum files accepted per batch/ZIP upload. |
| `W_SKILLS` | `0.35` | Default weight for skill coverage (`w1`). |
| `W_SEMANTIC` | `0.25` | Default weight for embedding similarity (`w2`). |
| `W_LEXICAL` | `0.10` | Default weight for TF-IDF/BM25 lexical overlap (`w3`). |
| `W_EXPERIENCE` | `0.20` | Default weight for relevant experience & seniority (`w4`). |
| `W_EDUCATION` | `0.10` | Default weight for degree & certifications (`w5`). *(Weights must sum to `1.0`.)* |
| `PRICE_INPUT_PER_1M` | `0.0` | Optional input token price (USD / 1M tokens) for cost logging. |
| `PRICE_OUTPUT_PER_1M` | `0.0` | Optional output token price (USD / 1M tokens) for cost logging. |
| `LOG_LEVEL` | `INFO` | Structured JSON log level. |
| `APP_ENV` | `development` | Set to `production` to require `API_KEY` on API startup. |
| `DATABASE_URL` | `sqlite:///<repo>/resume_screening.db` | SQLAlchemy DB URL (use `postgresql+psycopg://...` in production). |
| `API_KEY` | *(empty in dev)* | Shared secret for `X-API-Key` header auth; mandatory when `APP_ENV=production`. |
| `POSTGRES_USER` | `ats` | PostgreSQL username for `docker-compose.yml`. |
| `POSTGRES_PASSWORD` | *(required in Compose)* | PostgreSQL password for `docker-compose.yml` (no hardcoded default). |
| `POSTGRES_DB` | `resume_screening` | PostgreSQL database name for `docker-compose.yml`. |

---

## Running Locally

```bash
python3 -m venv venv
source venv/bin/activate
pip install -r requirements-dev.txt
```

### 1. Full Stack (React Web UI + FastAPI REST Service — recommended)
```bash
./run.sh
```
Open `http://127.0.0.1:5173` for the landing page, `http://127.0.0.1:5173/app` for the recruiter workspace, or `http://127.0.0.1:8000/docs` for Swagger API docs. (Set `WITH_STREAMLIT=1 ./run.sh` to also start the legacy Streamlit prototype on `http://127.0.0.1:8501`.)

### 2. Legacy Streamlit Recruiter UI (standalone in-memory mode)
```bash
streamlit run app.py
```
Open `http://127.0.0.1:8501`.

### 3. FastAPI REST Service (persistent DB mode)
```bash
uvicorn api.main:app --reload
```
Open interactive Swagger docs at `http://127.0.0.1:8000/docs`.

---

## Free Cloud Deployment ($0 / Month)
To deploy the React website (`web/`), FastAPI service (`api/`), and PostgreSQL (`pgvector`) completely free using **Vercel / Cloudflare Pages + Render + Neon**, follow [docs/DEPLOY_FREE.md](docs/DEPLOY_FREE.md) (configured via `render.yaml`, `web/vercel.json`, and `web/public/_redirects`).

---

## Running with Docker Compose
Ensure `.env` includes `GOOGLE_API_KEY` and `POSTGRES_PASSWORD` (and `API_KEY` if `APP_ENV=production`):

```bash
docker compose up --build -d
docker compose ps
```

Services started:
- `db`: `pgvector/pgvector:pg16` with named `pgdata` volume and `pg_isready` healthcheck.
- `api`: runs `alembic upgrade head`, then serves `uvicorn` on port `8000` (`GET /health` healthcheck).
- `ui`: serves Streamlit on port `8501` (`GET /_stcore/health` healthcheck).

Stop while keeping Postgres data, or wipe data volume:
```bash
docker compose down      # preserves pgdata volume
docker compose down -v   # deletes pgdata volume
```

---

## Testing & Linting
All unit and integration tests use fakes and run **without** `GOOGLE_API_KEY`:

```bash
pytest -q
ruff check .
ruff format --check .
```

---

## Offline Ranking Evaluation
The benchmark suite (`eval/benchmark_dataset/`) contains 3 synthetic jobs (Backend, Data Science/ML, DevOps; 10 resumes each) with fixed `EVAL_TODAY = 2026-06-01`:

```bash
# Warm-cache run ($0, uses eval/eval_cache.db)
python -m eval.evaluate_ranking

# Filter jobs, override weights, or enforce CI gate
python -m eval.evaluate_ranking --jobs job2_data_science,job3_devops --min-ndcg10 0.90
python -m eval.evaluate_ranking --weights 0.40,0.20,0.10,0.20,0.10
```

**Observed 3-job baseline (`eval/baseline_report.json`):**
- Macro `NDCG@5 = 0.979`, `NDCG@10 = 0.979`, `P@3 = 1.000`, `P@5 = 0.933`, `Spearman = 0.929`
- Experience `MAE = 0.017 years` across 30 resumes
- Warm-cache scoring latency: `0.10s` (`0` billable calls)

**Measuring cold-run latency & billable calls (spends API quota):**
```bash
rm -f eval/eval_cache.db
python -m eval.evaluate_ranking --out eval/baseline_report.json
# Re-run immediately to confirm 0 cache misses:
python -m eval.evaluate_ranking
```
In our partial cold run on 14 uncached resumes + 1 JD parse + 22 embedded texts, extraction took `62.35s` and cold scoring took `3.59s`.

---

## API Reference

All endpoints except `/health` require `X-API-Key: <API_KEY>` when `API_KEY` is configured. CORS is disabled by default; deploy behind a reverse proxy for TLS and IP/key rate limiting.

| Method & Path | Purpose | Notes |
| :--- | :--- | :--- |
| `GET /health` | Liveness + DB ping | Always open (no auth required) |
| `POST /jobs` | Create job & parse JD | Accepts optional pre-parsed `requirements` to skip LLM |
| `POST /jobs/{id}/resumes` | Upload batch (`pdf`/`docx`/`txt`/`zip`) | Enforces `MAX_BATCH_FILES` & `MAX_FILE_SIZE_MB` (`413`) |
| `POST /jobs/{id}/screen` | Score & rank candidates | Returns rankings (`blind=true` by default) |
| `GET /jobs/{id}/rankings` | Fetch latest run rankings | Pass `?blind=false` to include contact & filename |
| `PATCH /candidates/{id}/status` | Update status (`New`/`Shortlisted`/`Hold`/`Rejected`) | Validated enum |
| `DELETE /candidates/{id}` | Purge candidate + resumes + scores + notes | Cascading delete (`204`) |
| `DELETE /jobs/{id}` | Purge job + all candidates/runs/resumes/scores | Cascading delete (`204`) |

### Example `curl` Workflow
```bash
# 1. Health check
curl http://127.0.0.1:8000/health

# 2. Create a job (using API_KEY if set)
curl -X POST http://127.0.0.1:8000/jobs \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{"jd_text": "Senior Backend Engineer with 5+ years Python, FastAPI, PostgreSQL, Docker."}'

# 3. Upload resumes
curl -X POST http://127.0.0.1:8000/jobs/1/resumes \
  -H "X-API-Key: $API_KEY" \
  -F "files=@sample_resume.pdf"

# 4. Screen and view blind rankings (default), then opt in to identity display
curl -X POST http://127.0.0.1:8000/jobs/1/screen -H "X-API-Key: $API_KEY"
curl "http://127.0.0.1:8000/jobs/1/rankings?blind=false" -H "X-API-Key: $API_KEY"

# 5. Purge a candidate or job (PII deletion)
curl -X DELETE http://127.0.0.1:8000/candidates/1 -H "X-API-Key: $API_KEY"
```

---

## Blind Screening, Limitations & Data Retention

### Blind Screening & Compliance Notes
- **What is masked:** Candidate names, emails, phone numbers, URLs/social links, original filenames, and graduation years (age proxy) are stripped from scoring inputs (`safe_text` + anonymized `CandidateProfile`) and hidden by default in API rankings (`blind=true`) and Streamlit Blind Screening Mode.
- **What is not masked:** Employer names, universities/institutions, and employment dates remain visible so experience duration and relevance can be verified. Heuristic name redaction in raw text (`sanitizer.py`) is best-effort and can miss non-standard header names or inline self-mentions.
- **Human-in-the-loop:** Blind Mode is a bias-reduction aid, **not** a legal compliance guarantee. Knockout rules flag candidates as `Disqualified / Review` with explicit reasons rather than silently rejecting them — a human recruiter always makes hiring decisions.

### Limitations
- Scores are decision-support aids, not ground-truth hiring verdicts.
- The included evaluation benchmark uses synthetic resumes (`n = 10` per job across 3 jobs); Job 2 and Job 3 labels were rubric-seeded under owner delegation and should be calibrated against real anonymized hiring data before production reliance.
- LLM structured extraction can occasionally misread unusual layouts or omit skills.

### Data Retention & PII Deletion
- **Where data lives:** `resumes.safe_text` stores PII-redacted text only; `candidates.profile_json` stores the structured `CandidateProfile` (including `contact` details for `blind=false` display). Logs record only counts, hashes, timings, and `request_id` — never resume text, names, emails, or filenames.
- **How to purge:** Call `DELETE /candidates/{candidate_id}` or `DELETE /jobs/{job_id}` to remove records and all cascading `resumes`, `candidate_scores`, `screening_runs`, and `recruiter_notes`. Cached extraction/embedding entries in `cache_entries` are keyed by SHA-256 hash.

---

## Troubleshooting
- **`GOOGLE_API_KEY is missing`:** Ensure `.env` exists in the project root with a valid `GOOGLE_API_KEY`.
- **`API_KEY must be set when APP_ENV=production`:** Set a strong `API_KEY` in `.env` or set `APP_ENV=development` for local work.
- **Port conflict on `8000` or `8501`:** Pass `--port 8001` to `uvicorn` or `--server.port 8502` to `streamlit run`, or adjust `docker-compose.yml` port mappings.
- **Scanned PDF returns empty text:** Confirm `GOOGLE_API_KEY` has quota available for Gemini Vision OCR fallback.
