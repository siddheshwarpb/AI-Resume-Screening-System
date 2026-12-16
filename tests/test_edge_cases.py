from src.schemas.resume import DegreeLevel
from src.schemas.scoring import FitTier
from src.scoring.aggregator import score_candidate
from tests.test_scoring import TODAY, edu, job, profile, work


def requirements():
    return job(must=["Python"], min_years_experience=3.0, required_education=DegreeLevel.BACHELORS)


def test_empty_candidate_scores_zero():
    s = score_candidate(requirements(), profile(), "", "Python developer", None, TODAY)
    assert s.total_score == 0.0
    assert s.fit_tier == FitTier.LOW
    assert s.breakdown.missing_skills == ["Python"]


def test_perfect_candidate_scores_100():
    p = profile(
        ["Python"],
        experience=[work("Dev", "2018-01", "2023-12", skills=["Python"], desc="Built Python services")],
        education=[edu(DegreeLevel.BACHELORS, "Computer Science")],
    )
    s = score_candidate(requirements(), p, "Python developer", "Python developer", 100.0, TODAY)
    assert s.total_score == 100.0
    assert s.fit_tier == FitTier.STRONG


def test_job_with_no_requirements_does_not_crash():
    s = score_candidate(job(), profile(), "", "", None, TODAY)
    assert 0 <= s.total_score <= 100
