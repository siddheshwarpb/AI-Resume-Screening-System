from pathlib import Path

import pytest
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError

from src.schemas.job import JobRequirements
from src.schemas.resume import CandidateProfile
from src.storage.cache import cache_get, cache_set, cached_embedder
from src.storage.database import (
    DEFAULT_SQLITE_PATH,
    Candidate,
    CandidateScore,
    Job,
    Resume,
    ScreeningRun,
    make_engine,
    normalize_database_url,
    run_migrations,
)


def test_cache_roundtrip_and_overwrite(db):
    assert cache_get(db, "extraction", "k") is None
    cache_set(db, "extraction", "k", "v1")
    assert cache_get(db, "extraction", "k") == "v1"
    cache_set(db, "extraction", "k", "v2")
    assert cache_get(db, "extraction", "k") == "v2"


def make_fake():
    calls: list[list[str]] = []

    def fake(texts):
        calls.append(list(texts))
        return [[float(len(t)), 1.0] for t in texts]

    return fake, calls


def test_cached_embedder_only_embeds_new_texts(db):
    fake, calls = make_fake()
    embed = cached_embedder(db, fake, "m")
    assert embed(["aa", "bbb"]) == [[2.0, 1.0], [3.0, 1.0]]
    assert embed(["bbb", "aa", "c"]) == [[3.0, 1.0], [2.0, 1.0], [1.0, 1.0]]
    embed(["aa"])
    assert calls == [["aa", "bbb"], ["c"]]  # the third call never reached the API


def test_duplicate_texts_in_one_call_are_embedded_once(db):
    fake, calls = make_fake()
    assert cached_embedder(db, fake, "m")(["aa", "aa"]) == [[2.0, 1.0], [2.0, 1.0]]
    assert calls == [["aa"]]


def test_cache_is_separate_per_model(db):
    fake, calls = make_fake()
    cached_embedder(db, fake, "m1")(["aa"])
    cached_embedder(db, fake, "m2")(["aa"])
    assert len(calls) == 2


def test_default_sqlite_path_is_absolute():
    assert DEFAULT_SQLITE_PATH.is_absolute()
    assert DEFAULT_SQLITE_PATH.name == "resume_screening.db"


def test_sqlite_foreign_keys_enforced_and_cascade_delete(db):
    # Raw insert with nonexistent job_id must fail when PRAGMA foreign_keys=ON is active.
    with pytest.raises(IntegrityError):
        db.execute(
            text(
                "INSERT INTO candidates (job_id, label, status, profile_json) "
                "VALUES (9999, 'Candidate #A101', 'New', '{}')"
            )
        )
        db.flush()
    db.rollback()

    # ORM delete of Job removes dependents cleanly without FK errors.
    job = Job(
        role_title="Backend",
        jd_text="Python backend engineer",
        requirements_json=JobRequirements(role_title="Backend").model_dump_json(),
    )
    cand = Candidate(label="Candidate #A101", profile_json=CandidateProfile().model_dump_json())
    cand.resumes.append(Resume(job_id=1, filename="a.txt", sha256="abc", safe_text="text"))
    job.candidates.append(cand)
    db.add(job)
    db.flush()
    cand.resumes[0].job_id = job.id
    run = ScreeningRun(job_id=job.id, requirements_json=job.requirements_json)
    db.add(run)
    db.flush()
    db.add(
        CandidateScore(
            run_id=run.id,
            candidate_id=cand.id,
            rank=1,
            total_score=80.0,
            fit_tier="Strong Match",
            breakdown_json="{}",
            explanation_json="{}",
        )
    )
    db.commit()

    db.delete(job)
    db.commit()
    assert db.query(Candidate).count() == 0
    assert db.query(Resume).count() == 0
    assert db.query(ScreeningRun).count() == 0
    assert db.query(CandidateScore).count() == 0


def test_alembic_migrations_upgrade_empty_sqlite(tmp_path: Path):
    db_file = tmp_path / "migrated.db"
    url = f"sqlite:///{db_file}"
    run_migrations(url)
    eng = make_engine(url)
    tables = set(inspect(eng).get_table_names())
    expected = {
        "jobs",
        "candidates",
        "resumes",
        "screening_runs",
        "candidate_scores",
        "recruiter_notes",
        "cache_entries",
    }
    assert expected <= tables


def test_normalize_database_url_converts_postgres_schemes():
    assert (
        normalize_database_url("postgres://user:pw@ep-host.neon.tech/neondb?sslmode=require")
        == "postgresql+psycopg://user:pw@ep-host.neon.tech/neondb?sslmode=require"
    )
    assert (
        normalize_database_url("postgresql://user:pw@ep-host.neon.tech/neondb")
        == "postgresql+psycopg://user:pw@ep-host.neon.tech/neondb"
    )
    assert (
        normalize_database_url("postgresql+psycopg://user:pw@localhost/db")
        == "postgresql+psycopg://user:pw@localhost/db"
    )
    assert normalize_database_url("sqlite:///resume_screening.db") == "sqlite:///resume_screening.db"
