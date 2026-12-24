import pytest
from fastapi.testclient import TestClient

from api.deps import get_db, get_services
from api.main import app
from src.pipeline import IngestedFile, ProcessedResume, redact_pii
from src.schemas.resume import ContactInfo
from src.service import Services
from tests.test_scoring import job, profile, work

JD = "Backend engineer needing Python and three years of experience."
PEOPLE = {  # filename -> (name, email, skills, has relevant experience)
    "asha.txt": ("Asha Patel", "asha@x.com", ["Python", "FastAPI"], True),
    "bob.txt": ("Bob Roy", "bob@x.com", ["Excel"], False),
}


def make_services(calls: dict) -> Services:
    def ingest(files):
        out = []
        for name, data in files:
            text = data.decode("utf-8")
            out.append(
                IngestedFile(name, "failed", reason="corrupt file")
                if text == "BAD"
                else IngestedFile(name, "success", text=text)
            )
        return out

    def extract(f: IngestedFile) -> ProcessedResume:
        name, email, skills, experienced = PEOPLE[f.filename]
        exp = [work("Dev", "2018-01", "2023-12", skills=["Python"], desc="Built APIs in Python")] if experienced else []
        p = profile(skills, experience=exp)
        p.contact = ContactInfo(full_name=name, email=email)
        return ProcessedResume(f.filename, f.sha256, p, redact_pii(f.text, p.contact))

    def embed(texts):
        calls["embed"] += 1
        return [[1.0, 0.0] for _ in texts]

    return Services(
        parse_jd=lambda _t: job(must=["Python"], min_years_experience=3.0),
        ingest=ingest,
        extract=extract,
        embed=embed,
        embedding_model="fake",
    )


def files():
    return [
        ("files", ("asha.txt", b"Asha Patel\nBuilt APIs in Python", "text/plain")),
        ("files", ("bob.txt", b"Bob Roy\nManaged spreadsheets", "text/plain")),
        ("files", ("asha_copy.txt", b"Asha Patel\nBuilt APIs in Python", "text/plain")),
        ("files", ("bad.txt", b"BAD", "text/plain")),
    ]


@pytest.fixture()
def client(db, monkeypatch):
    monkeypatch.delenv("API_KEY", raising=False)
    calls = {"embed": 0}
    services = make_services(calls)
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_services] = lambda: services
    yield TestClient(app), calls  # no `with`: the startup hook (which would create a real DB file) is skipped
    app.dependency_overrides.clear()


def new_job(c) -> int:
    r = c.post("/jobs", json={"jd_text": JD})
    assert r.status_code == 201
    return r.json()["id"]


def test_end_to_end_flow(client):
    c, calls = client
    jid = new_job(c)

    up = c.post(f"/jobs/{jid}/resumes", files=files())
    assert up.status_code == 200
    body = up.json()
    assert (body["files_found"], body["added"], body["duplicates"]) == (4, 2, 1)
    assert body["failed"] == [{"filename": "bad.txt", "reason": "corrupt file"}]

    again = c.post(f"/jobs/{jid}/resumes", files=files()).json()  # same files again
    assert again["added"] == 0 and again["duplicates"] == 3

    run = c.post(f"/jobs/{jid}/screen", json={})
    assert run.status_code == 200
    data = run.json()
    top, second = data["rankings"]
    assert (top["label"], second["label"]) == ("Candidate #A101", "Candidate #A102")
    assert top["rank"] == 1 and top["fit_tier"] == "Strong Match"
    assert top["contact"] is None and top["filename"] is None  # blind by default
    assert "Asha" not in run.text and "asha@x.com" not in run.text

    shown = c.get(f"/jobs/{jid}/rankings?blind=false").json()["rankings"][0]
    assert shown["contact"]["full_name"] == "Asha Patel" and shown["filename"] == "asha.txt"

    # Re-scoring with new weights must not call the embedding API again.
    assert calls["embed"] == 1
    new_weights = {"w1": 0.5, "w2": 0.1, "w3": 0.1, "w4": 0.2, "w5": 0.1}
    r2 = c.post(f"/jobs/{jid}/screen", json={"weights": new_weights})
    assert r2.status_code == 200 and r2.json()["run_id"] == data["run_id"] + 1
    assert calls["embed"] == 1

    cid = top["candidate_id"]
    ok = c.patch(f"/candidates/{cid}/status", json={"status": "Shortlisted"})
    assert ok.status_code == 200 and ok.json()["status"] == "Shortlisted"
    assert c.patch(f"/candidates/{cid}/status", json={"status": "Maybe"}).status_code == 422
    assert c.get(f"/jobs/{jid}/rankings").json()["rankings"][0]["status"] == "Shortlisted"


def test_error_responses(client):
    c, _ = client
    assert c.get("/jobs/999/rankings").status_code == 404
    assert c.post("/jobs/999/screen", json={}).status_code == 404
    assert c.patch("/candidates/999/status", json={"status": "Hold"}).status_code == 404
    assert c.post("/jobs", json={"jd_text": "too short"}).status_code == 422

    jid = new_job(c)
    assert c.post(f"/jobs/{jid}/screen", json={}).status_code == 409  # no resumes yet
    assert c.get(f"/jobs/{jid}/rankings").status_code == 404  # never screened
    assert c.post(f"/jobs/{jid}/screen", json={"weights": {"w1": 0.9}}).status_code == 422


def test_api_key_is_enforced_when_configured(client, monkeypatch):
    c, _ = client
    monkeypatch.setenv("API_KEY", "secret")
    assert c.get("/jobs/1/rankings").status_code == 401
    assert c.get("/jobs/1/rankings", headers={"X-API-Key": "wrong"}).status_code == 401
    assert c.get("/jobs/1/rankings", headers={"X-API-Key": "secret"}).status_code == 404  # passed auth
    assert c.get("/health").status_code == 200  # always open


def test_health(client):
    c, _ = client
    assert c.get("/health").json() == {"status": "ok"}


def test_production_mode_requires_api_key(monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.delenv("API_KEY", raising=False)
    with pytest.raises(RuntimeError, match="API_KEY"):
        with TestClient(app):
            pass


def test_request_id_and_no_pii_in_upload_logs(client, caplog):
    c, _ = client
    jid = new_job(c)
    with caplog.at_level("INFO"):
        resp = c.post(f"/jobs/{jid}/resumes", files=files(), headers={"X-Request-ID": "req-123"})
    assert resp.status_code == 200
    assert resp.headers.get("X-Request-ID") == "req-123"

    log_blob = "\n".join(f"{r.getMessage()} {r.__dict__}" for r in caplog.records)
    assert "req-123" in log_blob
    for pii in ("Asha", "asha@x.com", "Bob Roy", "bob@x.com", "asha.txt", "Built APIs"):
        assert pii not in log_blob


def test_delete_candidate_and_job_cascades(client, db):
    from src.storage.database import Candidate, CandidateScore, Job, Resume, ScreeningRun

    c, _ = client
    jid = new_job(c)
    c.post(f"/jobs/{jid}/resumes", files=files())
    rankings = c.post(f"/jobs/{jid}/screen", json={}).json()["rankings"]
    cid_one = rankings[0]["candidate_id"]

    assert c.delete(f"/candidates/{cid_one}").status_code == 204
    assert c.delete(f"/candidates/{cid_one}").status_code == 404
    assert db.query(Candidate).count() == 1
    assert db.query(Resume).count() == 1
    assert db.query(CandidateScore).count() == 1

    assert c.delete(f"/jobs/{jid}").status_code == 204
    assert c.delete(f"/jobs/{jid}").status_code == 404
    assert db.query(Job).count() == 0
    assert db.query(Candidate).count() == 0
    assert db.query(Resume).count() == 0
    assert db.query(ScreeningRun).count() == 0
    assert db.query(CandidateScore).count() == 0


def test_jobs_list_detail_runs_limits_csv_and_notes(client):
    c, _ = client

    # Empty jobs list and limits
    assert c.get("/jobs").json() == {"total": 0, "jobs": []}
    lim = c.get("/limits")
    assert lim.status_code == 200
    assert lim.json()["max_file_size_mb"] > 0 and lim.json()["max_batch_files"] > 0

    j1 = new_job(c)
    j2 = new_job(c)

    # List jobs: newest first, paginated
    listed = c.get("/jobs?limit=1&offset=0").json()
    assert listed["total"] == 2
    assert len(listed["jobs"]) == 1 and listed["jobs"][0]["id"] == j2

    # Upload + screen twice on j1
    c.post(f"/jobs/{j1}/resumes", files=files())
    r1 = c.post(f"/jobs/{j1}/screen", json={}).json()
    r2 = c.post(
        f"/jobs/{j1}/screen",
        json={"weights": {"w1": 0.5, "w2": 0.1, "w3": 0.1, "w4": 0.2, "w5": 0.1}},
    ).json()
    assert r2["weights"]["w1"] == 0.5
    assert r2["rankings"][0]["total_experience_years"] > 0

    detail = c.get(f"/jobs/{j1}")
    assert detail.status_code == 200
    assert detail.json()["candidate_count"] == 2
    assert detail.json()["jd_text"] == JD
    assert c.get("/jobs/9999").status_code == 404

    runs = c.get(f"/jobs/{j1}/runs")
    assert runs.status_code == 200
    assert [r["id"] for r in runs.json()] == [r2["run_id"], r1["run_id"]]
    assert runs.json()[0]["weights"]["w1"] == 0.5

    # Historical run_id query param
    hist = c.get(f"/jobs/{j1}/rankings?run_id={r1['run_id']}")
    assert hist.status_code == 200
    assert hist.json()["run_id"] == r1["run_id"]
    assert hist.json()["weights"]["w1"] == 0.35

    # CSV export: blind hides names/filenames; unblind shows them
    csv_blind = c.get(f"/jobs/{j1}/rankings.csv")
    assert csv_blind.status_code == 200
    assert "text/csv" in csv_blind.headers["content-type"]
    assert "Candidate #A101" in csv_blind.text
    assert "Asha Patel" not in csv_blind.text and "asha.txt" not in csv_blind.text

    csv_unblind = c.get(f"/jobs/{j1}/rankings.csv?blind=false")
    assert csv_unblind.status_code == 200
    assert "Asha Patel" in csv_unblind.text and "asha.txt" in csv_unblind.text

    # Recruiter notes
    cid = r1["rankings"][0]["candidate_id"]
    assert c.get(f"/candidates/{cid}/notes").json() == []
    created_note = c.post(f"/candidates/{cid}/notes", json={"note": "Strong FastAPI depth", "author": "Recruiter"})
    assert created_note.status_code == 201
    assert created_note.json()["note"] == "Strong FastAPI depth"
    assert len(c.get(f"/candidates/{cid}/notes").json()) == 1
    assert c.post(f"/candidates/{cid}/notes", json={"note": "   "}).status_code == 422
    assert c.get("/candidates/9999/notes").status_code == 404
    assert c.post("/candidates/9999/notes", json={"note": "hi"}).status_code == 404


def test_new_endpoints_enforce_api_key(client, monkeypatch):
    c, _ = client
    monkeypatch.setenv("API_KEY", "secret")
    assert c.get("/jobs").status_code == 401
    assert c.get("/limits").status_code == 401
    assert c.get("/jobs/1/runs").status_code == 401
    assert c.get("/jobs/1/rankings.csv").status_code == 401
    assert c.get("/candidates/1/notes").status_code == 401
    assert c.get("/limits", headers={"X-API-Key": "secret"}).status_code == 200
