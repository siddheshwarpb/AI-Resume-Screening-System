# Production Docker Compose Smoke Test Log

Verified offline (`$0` Gemini API cost) against the containerized `db` (`pgvector/pgvector:pg16`), `api` (`alembic upgrade head && uvicorn`), and `ui` (`streamlit`) stack.

## Commands Executed
```bash
POSTGRES_USER=ats POSTGRES_PASSWORD=<redacted> POSTGRES_DB=resume_screening API_KEY=<redacted> APP_ENV=production bash -c '
set -euo pipefail
trap "docker compose down -v" EXIT
docker compose build api
docker compose up -d
docker compose ps
./venv/bin/python scripts/smoke_test.py
docker compose down
docker compose up -d
./venv/bin/python scripts/smoke_test.py
'
```

## Observed Output (Zero Errors, Both Passes Green)
- **Containers:** `project10-db-1` (healthy), `project10-api-1` (started, Alembic `de42497540ba` applied on PostgreSQL with `vector` extension), `project10-ui-1` (healthy).
- **Pass 1 (`job_id=1`):**
  ```text
  GET /health -> 200 {"status":"ok"}
  GET /_stcore/health -> 200 ok
  Auth guard verified: missing/wrong X-API-Key -> 401, /health -> 200
  POST /jobs (offline requirements) -> 201 job_id=1
  After db+api restart: GET /jobs/1/rankings -> 404 {"detail":"No screening run yet for this job. Call POST /jobs/{id}/screen first."}
  DELETE /jobs/1 -> 204 (purged cleanly)
  ```
- **Pass 2 (after `docker compose down` + `docker compose up -d`, `job_id=2`):**
  ```text
  GET /health -> 200 {"status":"ok"}
  GET /_stcore/health -> 200 ok
  Auth guard verified: missing/wrong X-API-Key -> 401, /health -> 200
  POST /jobs (offline requirements) -> 201 job_id=2
  After db+api restart: GET /jobs/2/rankings -> 404 {"detail":"No screening run yet for this job. Call POST /jobs/{id}/screen first."}
  DELETE /jobs/2 -> 204 (purged cleanly)
  ```
- **Teardown:** `docker compose down -v` removed containers, network, and `project10_pgdata` volume cleanly.
