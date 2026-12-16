"""UI smoke tests for app.py using Streamlit AppTest (no live Gemini calls)."""

from pathlib import Path

from streamlit.testing.v1 import AppTest

from src.config import get_settings
from src.pipeline import ProcessedResume, screen
from src.schemas.job import JobRequirements, SkillRequirement
from src.schemas.resume import ContactInfo
from tests.test_scoring import TODAY, profile, work

APP_PATH = Path(__file__).resolve().parents[1] / "app.py"


def _fake_embed(texts: list[str]) -> list[list[float]]:
    return [[1.0, 0.0] if "Python" in t else [0.2, 0.8] for t in texts]


def test_app_job_edits_persist_without_ko_degree(monkeypatch):
    monkeypatch.setenv("GOOGLE_API_KEY", "test-key")
    get_settings.cache_clear()

    job = JobRequirements(
        role_title="Backend Engineer",
        must_have_skills=[SkillRequirement(name="Python", canonical_name="Python")],
        min_years_experience=3.0,
    )
    at = AppTest.from_file(APP_PATH)
    at.session_state["job"] = job
    at.session_state["job_version"] = 1
    at.run(timeout=15)
    assert not at.exception

    # Editing role title without checking `ko_degree` must persist to ss.job.
    at.text_input(key="role_1").set_value("Staff Backend Engineer").run(timeout=15)
    assert not at.exception
    assert at.session_state["job"].role_title == "Staff Backend Engineer"
    get_settings.cache_clear()


def test_app_all_tabs_render_with_screening_results(monkeypatch):
    monkeypatch.setenv("GOOGLE_API_KEY", "test-key")
    get_settings.cache_clear()

    job = JobRequirements(
        role_title="Backend Engineer",
        must_have_skills=[SkillRequirement(name="Python", canonical_name="Python")],
        min_years_experience=3.0,
    )
    p1 = profile(
        ["Python"],
        experience=[work("Senior Dev", "2020-01", "2024-06", skills=["Python"], desc="Built Python APIs")],
    )
    p1.contact = ContactInfo(full_name="Asha Patel", email="asha@example.com")
    p2 = profile(
        ["Excel"],
        experience=[work("Analyst", "2022-01", "2024-06", desc="Managed Excel sheets")],
    )
    p2.contact = ContactInfo(full_name="Bob Roy", email="bob@example.com")

    processed = [
        ProcessedResume("asha.pdf", "h1", p1, "Built Python APIs"),
        ProcessedResume("bob.pdf", "h2", p2, "Managed Excel sheets"),
    ]
    result = screen(job, "Backend Python developer", processed, embed_fn=_fake_embed, today=TODAY)

    at = AppTest.from_file(APP_PATH)
    at.session_state["job"] = job
    at.session_state["job_version"] = 1
    at.session_state["jd_text"] = "Backend Python developer"
    at.session_state["processed"] = processed
    at.session_state["result"] = result
    at.session_state["report"] = {"files": 2, "processed": 2, "duplicates": 0, "failed": []}
    at.run(timeout=15)
    assert not at.exception
    get_settings.cache_clear()
