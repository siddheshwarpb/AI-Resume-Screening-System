"""Offline production smoke test against the running Docker Compose stack ($0 Gemini cost)."""

import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

API_URL = os.getenv("SMOKE_API_URL", "http://127.0.0.1:8000")
UI_URL = os.getenv("SMOKE_UI_URL", "http://127.0.0.1:8501")
API_KEY = os.getenv("API_KEY", "")


def _req(url: str, method: str = "GET", body: dict | None = None, headers: dict | None = None):
    hdrs = dict(headers or {})
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        hdrs["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, method=method, headers=hdrs)
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            return resp.status, resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as err:
        return err.code, err.read().decode("utf-8", errors="replace")


def wait_for_health(timeout_s: int = 90) -> None:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        try:
            s_api, _ = _req(f"{API_URL}/health")
            s_ui, _ = _req(f"{UI_URL}/_stcore/health")
            if s_api == 200 and s_ui == 200:
                return
        except Exception:
            pass
        time.sleep(2)
    raise TimeoutError("API or UI did not become healthy in time")


def main() -> int:
    wait_for_health()
    status, body = _req(f"{API_URL}/health")
    assert status == 200 and '"ok"' in body, f"health failed: {status} {body}"
    print(f"GET /health -> {status} {body}")

    s_ui, b_ui = _req(f"{UI_URL}/_stcore/health")
    assert s_ui == 200, f"UI health failed: {s_ui} {b_ui}"
    print(f"GET /_stcore/health -> {s_ui} {b_ui.strip()}")

    auth_headers = {"X-API-Key": API_KEY} if API_KEY else {}
    if API_KEY:
        s_unauth, _ = _req(f"{API_URL}/jobs/1/rankings")
        assert s_unauth == 401, f"expected 401 without key, got {s_unauth}"
        s_wrong, _ = _req(f"{API_URL}/jobs/1/rankings", headers={"X-API-Key": "wrong-key"})
        assert s_wrong == 401, f"expected 401 with wrong key, got {s_wrong}"
        print("Auth guard verified: missing/wrong X-API-Key -> 401, /health -> 200")

    payload = {
        "jd_text": "Senior Backend Engineer with 5+ years Python, FastAPI, PostgreSQL, Docker.",
        "requirements": {
            "role_title": "Senior Backend Engineer",
            "seniority_level": "senior",
            "must_have_skills": [{"name": "Python", "canonical_name": "Python"}],
            "nice_to_have_skills": [],
            "min_years_experience": 5.0,
            "key_responsibilities": ["Build backend APIs"],
            "domain_keywords": [],
        },
    }
    s_create, b_create = _req(f"{API_URL}/jobs", method="POST", body=payload, headers=auth_headers)
    assert s_create == 201, f"POST /jobs failed: {s_create} {b_create}"
    job_id = json.loads(b_create)["id"]
    print(f"POST /jobs (offline requirements) -> 201 job_id={job_id}")

    # Restart api + db containers to verify Postgres volume persistence.
    subprocess.run(["docker", "compose", "restart", "db", "api"], check=True)
    wait_for_health()

    # Check that job_id still exists (rankings returns 404 'No screening run yet' instead of 'Job not found').
    s_rank, b_rank = _req(f"{API_URL}/jobs/{job_id}/rankings", headers=auth_headers)
    assert s_rank == 404 and "No screening run yet" in b_rank, f"persistence check failed: {s_rank} {b_rank}"
    print(f"After db+api restart: GET /jobs/{job_id}/rankings -> {s_rank} {b_rank}")

    # Clean up via DELETE endpoint (also verifies DELETE works in Postgres).
    s_del, _ = _req(f"{API_URL}/jobs/{job_id}", method="DELETE", headers=auth_headers)
    assert s_del == 204, f"DELETE /jobs/{job_id} failed: {s_del}"
    print(f"DELETE /jobs/{job_id} -> {s_del} (purged cleanly)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
