"""Regression tests for skill corroboration and keyword-stuffer defense."""

from src.scoring.skill_matcher import CREDIT_EXACT, CREDIT_UNVERIFIED, match_skills
from tests.test_scoring import job, profile, work


def test_keyword_stuffer_scores_below_corroborated_candidate():
    reqs = job(must=["Python", "Kubernetes", "PostgreSQL"], nice=["Docker"])

    # Candidate A lists every skill in the skills block but none appear in work experience/summary.
    stuffer = profile(
        skills=["Python", "Kubernetes", "PostgreSQL", "Docker"],
        experience=[
            work(
                "Administrative Assistant",
                "2023-01",
                "2024-01",
                desc="Managed office calendars, spreadsheets, and vendor invoices.",
            )
        ],
    )

    # Candidate B demonstrates those same skills inside experience descriptions.
    genuine = profile(
        skills=["Python", "Kubernetes", "PostgreSQL", "Docker"],
        experience=[
            work(
                "Backend Engineer",
                "2023-01",
                "2024-01",
                desc="Built Python services backed by PostgreSQL, packaged with Docker and deployed on Kubernetes.",
            )
        ],
    )

    stuffer_res = match_skills(reqs, stuffer)
    genuine_res = match_skills(reqs, genuine)

    assert all(d.credit == CREDIT_UNVERIFIED and d.method == "unverified_list" for d in stuffer_res.details)
    assert all(d.credit == CREDIT_EXACT and d.method == "exact" for d in genuine_res.details)
    assert stuffer_res.score == 35.0
    assert genuine_res.score == 100.0
    assert stuffer_res.score < genuine_res.score
