# Front-End & API Audit (`web/AUDIT.md`)

**Audited files:** `app.py`, `src/pipeline.py`, `src/service.py`, `api/main.py`, `api/deps.py`, `api/schemas.py`, `api/routes/jobs.py`, `api/routes/candidates.py`, `src/schemas/job.py`, `src/schemas/resume.py`, `src/schemas/scoring.py`, `src/explainability/explainer.py`, `src/extraction/jd_extractor.py`, `src/extraction/resume_extractor.py`, `src/extraction/structured_llm.py`, `src/storage/database.py`, `README.md`.  
**Environment check:** Node.js `v26.15.0`, npm `11.21.3` installed.

---

## 1. Existing REST API Endpoints (`api/`)

| Method & Path | Auth (`X-API-Key` if set) | Request | Response | Status / Errors |
| :--- | :---: | :--- | :--- | :--- |
| `GET /health` | Open | — | `{"status": "ok"}` | `200`, `503` (DB down) |
| `POST /jobs` | Protected | `JobCreate(jd_text [20..20000], requirements?)` | `JobOut(id, role_title, requirements)` | `201`, `401`, `422`, `502` (LLM fail) |
| `POST /jobs/{job_id}/resumes` | Protected | `multipart/form-data` (`files[]`) | `UploadReport(files_found, added, duplicates, failed[])` | `200`, `400`, `401`, `404`, `413` |
| `POST /jobs/{job_id}/screen?blind=true` | Protected | `ScreenRequest(weights?, knockout_rules?)` | `RankingsOut` | `200`, `401`, `404`, `409` (no resumes), `422` |
| `GET /jobs/{job_id}/rankings?blind=true` | Protected | — | `RankingsOut` | `200`, `401`, `404` (no job/run) |
| `PATCH /candidates/{candidate_id}/status` | Protected | `StatusUpdate(status)` | `StatusOut(candidate_id, label, status)` | `200`, `401`, `404`, `422` |
| `DELETE /jobs/{job_id}` | Protected | — | Empty (`204`) | `204`, `401`, `404` *(already exists from Phase 7.4)* |
| `DELETE /candidates/{candidate_id}` | Protected | — | Empty (`204`) | `204`, `401`, `404` *(already exists from Phase 7.4)* |

---

## 2. Canonical Enums, Fields & Formulas (Code Wins)

* **Candidate statuses (`src/pipeline.py::STATUS_OPTIONS`, `api/schemas.py::StatusUpdate`):**
  `["New", "Shortlisted", "Hold", "Rejected"]`
* **Fit tiers (`src/schemas/scoring.py::FitTier`):**
  * `FitTier.STRONG` = `"Strong Match"` (`>= 80`)
  * `FitTier.POTENTIAL` = `"Potential Match"` (`60–79.99`)
  * `FitTier.LOW` = `"Low Match"` (`< 60`)
  * `FitTier.REVIEW` = `"Disqualified / Review"` *(prompt wrote "Needs review" — code wins)*
* **Scoring weights (`src/schemas/job.py::ScoringWeights`):**
  `w1` (`0.35`, skills), `w2` (`0.25`, semantic similarity), `w3` (`0.10`, lexical / keyword), `w4` (`0.20`, experience), `w5` (`0.10`, education). Must sum to `1.0` (`±1e-3`).
* **Breakdown (`src/schemas/scoring.py::MatchBreakdown`):**
  `s_skills`, `s_semantic`, `s_lexical`, `s_experience`, `s_education`, `semantic_available`, `matched_skills[]`, `missing_skills[]`, `knockout_flags[]`.
  * Point contributions are **not** stored in `MatchBreakdown`; `pipeline.weighted_contributions(weights, breakdown)` computes `round(wt * s / wsum, 2)`, dropping `s_semantic` and rescaling remaining weights when `semantic_available == False`.
* **Knockout types (`src/schemas/job.py::KnockoutType`):**
  `"min_years"`, `"required_skill"`, `"required_degree"` (`enabled: bool`, `value: str`, `description: str`).
* **Degree levels (`src/schemas/resume.py::DegreeLevel`):**
  `"phd"`, `"masters"`, `"bachelors"`, `"associate"`, `"diploma_or_bootcamp"`, `"other"`.
* **Seniority levels (`src/schemas/job.py::SeniorityLevel`):**
  `"intern"`, `"junior"`, `"mid"`, `"senior"`, `"lead"`, `"principal"`, `"unspecified"`.

---

## 3. Code-vs-Prompt Conflicts & Gaps Discovered

1. **Knockout tier string:** Prompt says `"Needs review"`, while `FitTier.REVIEW` in `src/schemas/scoring.py` is **`"Disqualified / Review"`**. UI will use `"Disqualified / Review"` (code wins).
2. **Weights missing from `RankingsOut`:** The Evidence Strip needs the `weights` (`w1..w5`) used for that run to compute weighted point contributions (`pipeline.weighted_contributions`). `ScreeningRun.requirements_json` persists them in DB, but `RankingsOut` currently omits `weights` (and `knockout_rules`). Recommend including `weights: ScoringWeights` (and `knockout_rules`) on `RankingsOut` and in `GET /jobs/{id}/runs`.
3. **Candidate years missing from `RankingRow`:** `app.py` displays `"Years"` (`total_experience_years`) in the leaderboard, candidate detail, and side-by-side comparison, but `RankingRow` currently omits `total_experience_years`. Recommend adding `total_experience_years: float` (computed/stored from `CandidateProfile` at scoring time) to `RankingRow` for Streamlit parity.
4. **Exact data flow to Google Gemini (for `/responsible-ai` and landing copy):**
   * **JD parse (`jd_extractor.py`):** Sends `jd_text` (truncated to 20,000 chars) wrapped in `<job_description>` tags to Gemini (`GEMINI_MODEL`, `temperature=0.0`).
   * **Resume extraction (`resume_extractor.py`):** Sends **unredacted** sanitized resume text (`sanitizer.py` strips invisible chars & prompt-injection phrases first; truncated to 40,000 chars) wrapped in `<resume>` tags to Gemini (`GEMINI_MODEL`, `temperature=0.0`).
   * **PII redaction happens right after extraction (`pipeline.process_resume`):** `redact_pii()` masks email, phone, links, and `full_name` (`>= 4` chars) to produce `safe_text`, which is stored in `resumes.safe_text` and used for lexical scoring & verbatim quotes. Before scoring, `_blind_copy()` replaces `contact` with the anonymous label and strips `education[].graduation_year`.
   * **Embeddings (`embeddings.py`):** Sends `role_title + key_responsibilities` and `summary + experience[].job_title + experience[].description` to `gemini-embedding-001` (`SEMANTIC_SIMILARITY`).
   * **Explainability (`explainer.py`):** 100% deterministic Python (no LLM calls); quotes are verbatim slices of `safe_text` (`<= 240` chars) and interview questions are template-based (`MAX_QUESTIONS = 5`).
5. **Re-ranking speed claim:** `eval/baseline_report.json` shows warm-cache scoring over 10–30 resumes takes `~0.08–0.10s` (`0` LLM/embedding API calls), so saying *"re-ranks from cached analysis without new model calls"* (and sub-second on cached runs) is factually accurate.
6. **Already implemented vs missing from Section 6:**
   * **Already exists:** `DELETE /jobs/{id}`, `DELETE /candidates/{id}`.
   * **Missing:** `GET /jobs`, `GET /jobs/{id}`, `GET /jobs/{id}/runs`, `run_id` query parameter on `GET /jobs/{id}/rankings`, `GET /jobs/{id}/rankings.csv`, `GET/POST /candidates/{id}/notes`, `GET /limits` (or `limits` in `/health` for `MAX_FILE_SIZE_MB` & `MAX_BATCH_FILES`), `CORS_ORIGINS` middleware (default disabled), and optional `injections_stripped` count on `UploadReport` (note `IngestedFile` in `src/pipeline.py` currently drops `Res.injection_flags` when adapting from `router.IngestResult`).

---

## 4. `app.py` Parity Inventory

| Capability in `app.py` | Target Screen in `web/` |
| :--- | :--- |
| Upload `.txt` or paste JD + parse | `/app/jobs/new` |
| Review/edit parsed `role_title`, `seniority`, `min_years`, `education`, `must_have`, `nice_to_have` (with unknown-taxonomy note) | `/app/jobs/new` (sent as `requirements`), plus optional `PATCH /jobs/{id}` if approved |
| 5 auto-normalized weight sliders (`w1..w5`) + reset + knockout rule toggles + Re-score | `/app/jobs/:jobId` (**Requirements & weights** tab) |
| Multi-file upload (`pdf`, `docx`, `txt`, `zip`), progress bar, metrics (`found`, `screened`, `duplicates`, `failed` reasons) | `/app/jobs/:jobId` (**Upload** tab) |
| Blind Screening Mode toggle (hides name, contact, filename, graduation year) | `/app/jobs/:jobId` header (with confirmation modal) + `/app/settings` default |
| Ranked shortlist table + filters (min score, tier, status, years range, must-have skills) + inline status edit (`New/Shortlisted/Hold/Rejected`) | `/app/jobs/:jobId` (**Shortlist** tab) |
| Candidate deep-dive: score chart/strip, tier, years, status, summary, contact (unblind only), knockout flags, semantic-unavailable notice, gaps, interview questions, verbatim quotes | `/app/jobs/:jobId/candidates/:candidateId` (drawer & page) |
| Side-by-side comparison (2–3 candidates) | `/app/jobs/:jobId` (**Shortlist** tab compare modal/panel) |
| CSV export (formula-injection safe via `pipeline.rows_to_csv`) | `/app/jobs/:jobId` (`GET /jobs/{id}/rankings.csv`) |
| Markdown hiring summary export (`pipeline.hiring_summary_md`, Shortlisted candidates) | Optional client-side download or endpoint on Shortlist export menu |
