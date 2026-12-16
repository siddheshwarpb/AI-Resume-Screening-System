"""S_experience: RELEVANT years vs the requirement, plus seniority alignment."""
from dataclasses import dataclass
from datetime import date
from typing import Optional

from src.extraction.resume_extractor import compute_total_experience_years
from src.extraction.skill_taxonomy import SkillTaxonomy, get_taxonomy
from src.schemas.job import JobRequirements, SeniorityLevel
from src.schemas.resume import CandidateProfile, ExperienceItem
from src.scoring.skill_matcher import job_terms, mentioned

DECAY_POWER = 1.0  # 1.0 = linear shortfall. Raise it to punish shortfalls harder.
YEARS_WEIGHT = 0.8
SENIORITY_WEIGHT = 0.2

SENIORITY_MIN_YEARS = {
    SeniorityLevel.INTERN: 0, SeniorityLevel.JUNIOR: 0, SeniorityLevel.MID: 2,
    SeniorityLevel.SENIOR: 5, SeniorityLevel.LEAD: 7, SeniorityLevel.PRINCIPAL: 10,
    SeniorityLevel.UNSPECIFIED: 0,
}


@dataclass
class ExperienceResult:
    score: float
    relevant_years: float
    total_years: float


def _is_relevant(item: ExperienceItem, term_keys: set[str], terms: list[str],
                 tx: SkillTaxonomy) -> bool:
    canonical, raw = [], []
    for name in item.skills_used:
        m = tx.normalize(name)
        if m:
            canonical.append(m.canonical)
        else:
            raw.append(name)
    keys = {k.lower() for k in tx.implied_skills(canonical)} | {r.lower() for r in raw}
    if keys & term_keys:
        return True
    text = f"{item.job_title}\n{item.description}"
    return any(mentioned(t, text) for t in terms)


def relevant_years(job: JobRequirements, profile: CandidateProfile,
                   today: Optional[date] = None) -> float:
    terms = job_terms(job)
    if not terms:
        return profile.total_experience_years
    term_keys = {(r.canonical_name or r.name).lower()
                 for r in (*job.must_have_skills, *job.nice_to_have_skills)}
    tx = get_taxonomy()
    jobs = [e for e in profile.experience if _is_relevant(e, term_keys, terms, tx)]
    return compute_total_experience_years(jobs, today)  # overlaps counted once, as in 3.3


def score_experience(job: JobRequirements, profile: CandidateProfile,
                     today: Optional[date] = None) -> ExperienceResult:
    effective_today = today or date.today()
    total_years = (
        compute_total_experience_years(profile.experience, effective_today)
        if profile.experience
        else profile.total_experience_years
    )
    rel = relevant_years(job, profile, effective_today)
    parts: list[tuple[float, float]] = []

    if job.min_years_experience:  # None or 0 means "no requirement"
        ratio = min(1.0, rel / job.min_years_experience)
        parts.append((YEARS_WEIGHT, 100 * ratio ** DECAY_POWER))

    level_min = SENIORITY_MIN_YEARS.get(job.seniority_level, 0)
    if level_min > 0:
        ratio = min(1.0, total_years / level_min)
        parts.append((SENIORITY_WEIGHT, 100 * ratio ** DECAY_POWER))

    if parts:
        score = sum(w * s for w, s in parts) / sum(w for w, _ in parts)
    else:
        score = 100.0  # nothing required
    return ExperienceResult(round(score, 2), rel, total_years)
