import pytest
from fastapi.testclient import TestClient

from api.deps import get_db, get_services
from api.main import app
from src.pipeline import IngestedFile, ProcessedResume, redact_pii
from src.schemas.resume import ContactInfo
from src.service import Services
from tests.test_scoring import job, profile, work

JD = "Backend engineer needing Python and three years of experience."
PEOPLE = {   # filename -> (name, email, skills, has relevant experience)
    "asha.txt": ("Asha Patel", "asha@x.com", ["Python", "FastAPI"], True),
    "bob.txt": ("Bob Roy", "bob@x.com", ["Excel"], False),
}


def make_services(calls: dict) -> Services:
    def ingest(files):
        out = []
        for name, data in files:
            text = data.decode("utf-8")
            out.append(IngestedFile(name, "failed", reason="corrupt file") if text == "BAD"
                       else IngestedFile(name, "success", text=text))
        return out

    def extract(f: IngestedFile) -> ProcessedResume:
        name, email, skills, experienced = PEOPLE[f.filename]
        exp = (
            [work("Dev", "2018-01", "2023-12", skills=["Python"], desc="Built APIs in Python")]
            if experienced
            else []
        )
        p = profile(skills, experience=exp)
        p.contact = ContactInfo(full_name=name, email=email)
        return ProcessedResume(f.filename, f.sha256, p, redact_pii(f.text, p.contact))

    def embed(texts):
        calls["embed"] += 1
        return [[1.0, 0.0] for _ in texts]

    return Services(parse_jd=lambda _t: job(must=["Python"], min_years_experience=3.0),
                    ingest=ingest, extract=extract, embed=embed, embedding_model="fake")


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
    yield TestClient(app), calls     # no `with`: the startup hook (which would create a real DB file) is skipped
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

    again = c.post(f"/jobs/{jid}/resumes", files=files()).json()     # same files again
    assert again["added"] == 0 and again["duplicates"] == 3

    run = c.post(f"/jobs/{jid}/screen", json={})
    assert run.status_code == 200
    data = run.json()
    top, second = data["rankings"]
    assert (top["label"], second["label"]) == ("Candidate #A101", "Candidate #A102")
    assert top["rank"] == 1 and top["fit_tier"] == "Strong Match"
    assert top["contact"] is None and top["filename"] is None          # blind by default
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
    assert c.post(f"/jobs/{jid}/screen", json={}).status_code == 409     # no resumes yet
    assert c.get(f"/jobs/{jid}/rankings").status_code == 404             # never screened
    assert c.post(f"/jobs/{jid}/screen", json={"weights": {"w1": 0.9}}).status_code == 422


def test_api_key_is_enforced_when_configured(client, monkeypatch):
    c, _ = client
    monkeypatch.setenv("API_KEY", "secret")
    assert c.get("/jobs/1/rankings").status_code == 401
    assert c.get("/jobs/1/rankings", headers={"X-API-Key": "wrong"}).status_code == 401
    assert c.get("/jobs/1/rankings", headers={"X-API-Key": "secret"}).status_code == 404   # passed auth
    assert c.get("/health").status_code == 200                                              # always open


def test_health(client):
    c, _ = client
    assert c.get("/health").json() == {"status": "ok"}


def test_production_mode_requires_api_key(monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.delenv("API_KEY", raising=False)
    with pytest.raises(RuntimeError, match="API_KEY"):
        with TestClient(app):
            pass
