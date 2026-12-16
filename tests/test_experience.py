"""Unit tests for deterministic experience date math and scoring-time evaluation."""

from datetime import date

from src.extraction.resume_extractor import compute_total_experience_years
from src.schemas.job import JobRequirements, ScoringWeights
from src.schemas.resume import CandidateProfile, ExperienceItem
from src.scoring.aggregator import CandidateInput, score_batch, score_candidate

TODAY = date(2026, 6, 1)


def _exp(start: str | None, end: str | None = None, is_current: bool = False) -> ExperienceItem:
    return ExperienceItem(
        job_title="Engineer",
        start_date=start,
        end_date=end,
        is_current=is_current,
        description="Built software systems",
    )


def test_single_job_inclusive_months():
    # 2021-01 to 2021-12 inclusive = 12 months = 1.0 year.
    assert compute_total_experience_years([_exp("2021-01", "2021-12")], TODAY) == 1.0
    # 2023-07 to 2024-12 inclusive = 18 months = 1.5 years.
    assert compute_total_experience_years([_exp("2023-07", "2024-12")], TODAY) == 1.5


def test_present_uses_injected_today():
    # 2023-07 to 2026-06 (TODAY) inclusive = 36 months = 3.0 years.
    assert compute_total_experience_years([_exp("2023-07", None, is_current=True)], TODAY) == 3.0
    assert compute_total_experience_years([_exp("2023-07", "Present")], TODAY) == 3.0
    # Moving `today` forward 6 months adds 0.5 years (42 months = 3.5 years).
    later = date(2026, 12, 1)
    assert compute_total_experience_years([_exp("2023-07", None, is_current=True)], later) == 3.5


def test_overlapping_jobs_merged_not_summed():
    # Job A: 2025-06..2025-12 (7 months), Job B: 2025-12..2026-06 (7 months).
    # Union = 2025-06..2026-06 = 13 months -> round(13 / 12, 1) = 1.1 years (not 14 months = 1.2).
    items = [_exp("2025-06", "2025-12"), _exp("2025-12", None, is_current=True)]
    assert compute_total_experience_years(items, TODAY) == 1.1


def test_gap_between_jobs_not_counted():
    # Job A: 2018-01..2018-12 (12 months), gap in 2019, Job B: 2020-01..2020-06 (6 months).
    # Total = 18 months = 1.5 years.
    items = [_exp("2018-01", "2018-12"), _exp("2020-01", "2020-06")]
    assert compute_total_experience_years(items, TODAY) == 1.5


def test_start_after_end_is_ignored_without_crash():
    # Invalid interval 2022-06..2020-01 is skipped; valid 2023-01..2023-06 (6 months = 0.5 yr) kept.
    items = [_exp("2022-06", "2020-01"), _exp("2023-01", "2023-06")]
    assert compute_total_experience_years(items, TODAY) == 0.5
    assert compute_total_experience_years([_exp("2025-05", "2024-01")], TODAY) == 0.0


def test_year_only_dates():
    # Start '2019' -> 2019-01, end '2021' -> 2021-12: 36 months = 3.0 years.
    assert compute_total_experience_years([_exp("2019", "2021")], TODAY) == 3.0


def test_future_start_date_ignored():
    # Starts after TODAY (2026-06): future job yields 0.0; past job 2024-01..2024-12 yields 1.0.
    items = [_exp("2027-01", "2028-01"), _exp("2024-01", "2024-12")]
    assert compute_total_experience_years(items, TODAY) == 1.0


def test_scoring_time_recomputes_stale_cached_years():
    # Cached profile holds stale total_experience_years=99.0, but experience is 2023-07..Present.
    stale_profile = CandidateProfile(
        experience=[_exp("2023-07", None, is_current=True)],
        total_experience_years=99.0,
    )
    job = JobRequirements(
        role_title="Backend Engineer",
        min_years_experience=6.0,
        weights=ScoringWeights(),
    )
    scored = score_candidate(job, stale_profile, "Built software systems", "Backend", None, today=TODAY)
    # At TODAY=2026-06-01: 3.0 / 6.0 years -> s_experience = 50.0 (not 100.0 from stale 99.0).
    assert scored.breakdown.s_experience == 50.0

    ranked = score_batch(
        job,
        "Backend",
        [CandidateInput("a.txt", "Candidate #A101", stale_profile, "Built software systems")],
        embed_fn=lambda texts: [[1.0, 0.0] for _ in texts],
        today=TODAY,
    )
    assert ranked[0].profile.total_experience_years == 3.0
