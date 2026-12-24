# Front-End & API Audit (`web/AUDIT.md`)

**Audited files:** `app.py`, `src/pipeline.py`, `src/service.py`, `api/main.py`, `api/deps.py`, `api/schemas.py`, `api/routes/jobs.py`, `api/routes/candidates.py`, `src/schemas/job.py`, `src/schemas/resume.py`, `src/schemas/scoring.py`, `src/explainability/explainer.py`, `src/extraction/jd_extractor.py`, `src/extraction/resume_extractor.py`, `src/extraction/structured_llm.py`, `src/storage/database.py`, `README.md`.  
**Reference screenshot check:** No image found in `web/reference/` (or anywhere in the repository). Defaulting to the dark-first `#0D0D0F` / teal `#3BC9B8` (`#0E6B66` light) design tokens from Section 5.1 unless the owner supplies a screenshot in `web/reference/` (or requests another accent under S2).  
**Environment check:** Node.js `v26.15.0`, npm `11.21.3` available.

---

## 1. Existing REST API Endpoints (`api/`)

| Method & Path                             | Auth (`X-API-Key` if set) | Request                                         | Response                                                 | Status / Errors                                  |
| :---------------------------------------- | :-----------------------: | :---------------------------------------------- | :------------------------------------------------------- | :----------------------------------------------- |
| `GET /health`                             |           Open            | —                                               | `{"status": "ok"}`                                       | `200`, `503` (DB down)                           |
| `POST /jobs`                              |         Protected         | `JobCreate(jd_text [20..20000], requirements?)` | `JobOut(id, role_title, requirements)`                   | `201`, `401`, `422`, `502` (LLM fail)            |
| `POST /jobs/{job_id}/resumes`             |         Protected         | `multipart/form-data` (`files[]`)               | `UploadReport(files_found, added, duplicates, failed[])` | `200`, `400`, `401`, `404`, `413`                |
| `POST /jobs/{job_id}/screen?blind=true`   |         Protected         | `ScreenRequest(weights?, knockout_rules?)`      | `RankingsOut`                                            | `200`, `401`, `404`, `409` (no resumes), `422`   |
| `GET /jobs/{job_id}/rankings?blind=true`  |         Protected         | —                                               | `RankingsOut`                                            | `200`, `401`, `404` (no job/run)                 |
| `PATCH /candidates/{candidate_id}/status` |         Protected         | `StatusUpdate(status)`                          | `StatusOut(candidate_id, label, status)`                 | `200`, `401`, `404`, `422`                       |
| `DELETE /jobs/{job_id}`                   |         Protected         | —                                               | Empty (`204`)                                            | `204`, `401`, `404` _(implemented in Phase 7.4)_ |
| `DELETE /candidates/{candidate_id}`       |         Protected         | —                                               | Empty (`204`)                                            | `204`, `401`, `404` _(implemented in Phase 7.4)_ |

---

## 2. Canonical Enums, Fields & Formulas (Code Wins)

- **Candidate statuses (`src/pipeline.py::STATUS_OPTIONS`, `api/schemas.py::StatusUpdate`):**
  `["New", "Shortlisted", "Hold", "Rejected"]`
- **Fit tiers (`src/schemas/scoring.py::FitTier`):**
  - `FitTier.STRONG` = `"Strong Match"` (`>= 80`)
  - `FitTier.POTENTIAL` = `"Potential Match"` (`60–79.99`)
  - `FitTier.LOW` = `"Low Match"` (`< 60`)
  - `FitTier.REVIEW` = `"Disqualified / Review"` _(prompt wrote `"Needs review"` — code wins)_
- **Scoring weights (`src/schemas/job.py::ScoringWeights`):**
  `w1` (`0.35`, skills), `w2` (`0.25`, semantic similarity), `w3` (`0.10`, lexical / keyword overlap), `w4` (`0.20`, experience), `w5` (`0.10`, education). Must sum to `1.0` (`±1e-3`).
- **Breakdown (`src/schemas/scoring.py::MatchBreakdown`):**
  `s_skills`, `s_semantic`, `s_lexical`, `s_experience`, `s_education`, `semantic_available`, `matched_skills[]`, `missing_skills[]`, `knockout_flags[]`.
  - Point contributions are computed dynamically from `(weights, breakdown)` via `pipeline.weighted_contributions(w, b)` (`round(wt * s / wsum, 2)`), dropping `s_semantic` and rescaling remaining weights when `semantic_available == False`.
- **Knockout types (`src/schemas/job.py::KnockoutType`):**
  `"min_years"`, `"required_skill"`, `"required_degree"` (`enabled: bool`, `value: str`, `description: str`).
- **Degree levels (`src/schemas/resume.py::DegreeLevel`):**
  `"phd"`, `"masters"`, `"bachelors"`, `"associate"`, `"diploma_or_bootcamp"`, `"other"`.
- **Seniority levels (`src/schemas/job.py::SeniorityLevel`):**
  `"intern"`, `"junior"`, `"mid"`, `"senior"`, `"lead"`, `"principal"`, `"unspecified"`.

---

## 3. Code-vs-Prompt Conflicts & Gaps Discovered

1. **No reference screenshot in repo:** `web/reference/` does not exist yet; cannot inspect the current dark editorial screenshot referenced in Part A.1 / Section 1.1.
2. **Knockout tier string:** Prompt Section 5.1 writes `"Needs review"`, while `FitTier.REVIEW` in `src/schemas/scoring.py` is **`"Disqualified / Review"`**. UI will use `"Disqualified / Review"` (code wins).
3. **Workflow tab labels & structure (`app.py` vs Section 4):**
   - `app.py` has: `1 · Job setup`, `2 · Upload & screen`, `3 · Leaderboard`, `4 · Candidate detail`, `5 · Compare & export`.
   - New `web/` spec has: `1 · Job description`, `2 · Requirements`, `3 · Resumes`, `4 · Shortlist`, `5 · Decide and export` (with Candidate detail as a right-side drawer `/app/jobs/:jobId/shortlist/:candidateId` and Compare at `/app/jobs/:jobId/compare`).
4. **Weights & Years missing from ranking responses:**
   - `EvidenceStrip` needs the `weights` (`w1..w5`) used by a run to compute point contributions via `weighted_contributions`. `RankingsOut` currently omits `weights` (and `knockout_rules`).
   - `RankingRow` omits `total_experience_years` (needed for shortlist, candidate drawer, compare, and `app.py` parity).
5. **Exact Gemini data flow (for Landing Section 9.8 & `/responsible-ai`):**
   - **JD parse (`jd_extractor.py`):** Sends `jd_text` (up to `20,000` chars) wrapped in `<job_description>` tags to Gemini (`GEMINI_MODEL`, `temperature=0.0`).
   - **Resume parse (`resume_extractor.py`):** Sends prompt-injection-sanitized (not yet PII-redacted) text (up to `40,000` chars) wrapped in `<resume>` tags to Gemini (`GEMINI_MODEL`, `temperature=0.0`). `process_resume()` then runs `redact_pii()` to create `resumes.safe_text` (stored in DB and used for lexical scoring & verbatim quotes), and `_blind_copy()` strips contact & `graduation_year` before scoring.
   - **Embeddings (`embeddings.py`):** Sends `role_title + key_responsibilities` and `summary + experience[].job_title + experience[].description` to `gemini-embedding-001` (`SEMANTIC_SIMILARITY`).
   - **Explainability (`explainer.py`):** 100% deterministic Python (no LLM calls); quotes are verbatim slices (`<= 240` chars) of `safe_text`; interview questions are template-based (`MAX_QUESTIONS = 5`).
6. **Backend additions needed (Section 12):**
   - **Already present:** `DELETE /jobs/{id}`, `DELETE /candidates/{id}`.
   - **Missing:** `GET /jobs`, `GET /jobs/{id}`, `GET /jobs/{id}/runs`, `GET /limits` (or folded into `/health`), `?run_id=` query param on `GET /jobs/{id}/rankings`, `GET /jobs/{id}/rankings.csv` (reusing `pipeline.rows_to_csv` + `csv_safe`), `GET/POST /candidates/{id}/notes`, `CORS_ORIGINS` (default disabled), plus `weights`/`knockout_rules` on `RankingsOut` and `total_experience_years` on `RankingRow`.
   - **Requirement edits after creation (S3):** Currently `POST /jobs/{id}/screen` only overrides `weights` and `knockout_rules`. Step 2 will either stay read-only with `"Edit and re-create"` (pre-filling `/app/jobs/new`) or support `PATCH /jobs/{id}/requirements` (requires owner approval under S3).

---

## 4. `app.py` Parity Inventory

| Capability in `app.py`                                                                                                                                                  | Target Location in `web/`                                                                                           |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------ |
| Upload `.txt` or paste JD + parse                                                                                                                                       | Step 1 (`1 · Job description`)                                                                                      |
| Edit parsed `role_title`, `seniority`, `min_years`, `education`, `must_have`, `nice_to_have` (with unknown-taxonomy hint)                                               | Step 2 (`2 · Requirements`) — read-only + `"Edit and re-create"` unless `PATCH /jobs/{id}/requirements` is approved |
| 5 auto-normalized weight sliders (`w1..w5`) + reset + knockout toggles + Re-rank                                                                                        | Step 4 (`4 · Shortlist` docked `WeightsPanel`) + Step 2 knockouts                                                   |
| Multi-file upload (`pdf`, `docx`, `txt`, `zip`), progress indicator, `UploadReport` (`found`, `added`, `duplicates`, `failed` reasons)                                  | Step 3 (`3 · Resumes`) + global upload chip in `WorkflowShell`                                                      |
| Blind Screening Mode toggle (hides name, contact, filename, graduation year)                                                                                            | `WorkflowShell` header (default ON, confirm modal to reveal) + `/app/settings`                                      |
| Ranked shortlist table + filters (score, tier, status, years, skills) + inline status (`New/Shortlisted/Hold/Rejected`)                                                 | Step 4 (`4 · Shortlist`) + Step 5 (`5 · Decide and export`)                                                         |
| Candidate deep-dive: weighted contribution strip + sub-scores, semantic-unavailable notice, verbatim quotes, gaps, template interview questions, contact (unblind only) | `CandidateDrawer` (`/app/jobs/:jobId/shortlist/:candidateId`)                                                       |
| Side-by-side comparison (2–3 candidates)                                                                                                                                | `CompareView` (`/app/jobs/:jobId/compare?ids=...`)                                                                  |
| CSV export (formula-injection safe via `pipeline.rows_to_csv`, blind-aware)                                                                                             | Step 5 (`GET /jobs/{id}/rankings.csv`)                                                                              |
| Markdown hiring summary export (`hiring_summary_md`, Shortlisted)                                                                                                       | Step 5 export menu (client-side download from shortlisted rows)                                                     |
