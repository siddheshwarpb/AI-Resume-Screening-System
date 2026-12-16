from datetime import date

from src.extraction.jd_extractor import LLMJobDescription, build_job_requirements
from src.extraction.resume_extractor import (
    LLMExperience,
    LLMResume,
    apply_deterministic_pass,
    llm_to_profile,
)
from src.schemas.job import SeniorityLevel
from src.schemas.resume import DegreeLevel

TODAY = date(2024, 6, 15)


def exp(start, end, skills=()):
    return LLMExperience(
        job_title="Dev",
        company="Acme",
        start_date=start,
        end_date=end,
        is_current=False,
        description="",
        skills_used=list(skills),
    )


def resume(**over):
    base = dict(
        full_name="Asha Patel", location=None, summary=None, experience=[], education=[], skills=[], certifications=[]
    )
    base.update(over)
    return LLMResume(**base)


def test_resume_skills_merged_and_deduplicated():
    profile = llm_to_profile(
        resume(
            skills=["Python", "K8s"],
            experience=[exp("2020-01", "2021-01", skills=["python", "Docker"])],
        )
    )
    assert [s.name for s in profile.skills] == ["Python", "K8s", "Docker"]


def test_deterministic_pass_overrides_llm_values():
    profile = llm_to_profile(
        resume(
            skills=["K8s"],
            experience=[exp("2018-01", "2020-12"), exp("2020-01", "2021-12")],
        )
    )
    profile.contact.email = "fake@nowhere.com"  # hallucinated: not in the text
    profile.total_experience_years = 99.0  # LLM-style guess

    out = apply_deterministic_pass(profile, "Contact: real@example.com", today=TODAY)

    assert out.contact.email == "real@example.com"
    assert out.total_experience_years == 4.0  # overlap counted once
    assert out.skills[0].canonical_name == "Kubernetes"


def test_hallucinated_email_is_dropped_when_text_has_none():
    profile = llm_to_profile(resume())
    profile.contact.email = "fake@nowhere.com"
    out = apply_deterministic_pass(profile, "No contact details here.", today=TODAY)
    assert out.contact.email is None


def jd(**over):
    base = dict(
        role_title="Backend Engineer",
        seniority_level=SeniorityLevel.SENIOR,
        must_have_skills=[],
        nice_to_have_skills=[],
        min_years_experience=None,
        required_education=None,
        key_responsibilities=[],
        domain_keywords=[],
    )
    base.update(over)
    return LLMJobDescription(**base)


def test_jd_skills_normalized_and_deduplicated():
    job = build_job_requirements(
        jd(
            must_have_skills=["Python", "k8s", "Kubernetes"],
            nice_to_have_skills=["python", "Redis"],
        )
    )
    assert [s.canonical_name for s in job.must_have_skills] == ["Python", "Kubernetes"]
    assert [s.canonical_name for s in job.nice_to_have_skills] == ["Redis"]


def test_jd_unknown_skill_kept_without_canonical():
    job = build_job_requirements(jd(must_have_skills=["COBOL"]))
    assert job.must_have_skills[0].name == "COBOL"
    assert job.must_have_skills[0].canonical_name is None


def test_jd_absurd_years_discarded():
    assert build_job_requirements(jd(min_years_experience=10000)).min_years_experience is None
    assert build_job_requirements(jd(min_years_experience=5)).min_years_experience == 5


def test_jd_education_and_defaults_preserved():
    job = build_job_requirements(jd(required_education=DegreeLevel.BACHELORS))
    assert job.required_education == DegreeLevel.BACHELORS
    assert abs(job.weights.w1 + job.weights.w2 + job.weights.w3 + job.weights.w4 + job.weights.w5 - 1.0) < 1e-6
