"""S_education: degree level (ordinal), field relevance, certification bonus."""

from src.schemas.job import JobRequirements
from src.schemas.resume import CandidateProfile, DegreeLevel
from src.scoring.skill_matcher import job_terms, mentioned

DEGREE_RANK = {
    DegreeLevel.PHD: 4,
    DegreeLevel.MASTERS: 3,
    DegreeLevel.BACHELORS: 2,
    DegreeLevel.ASSOCIATE: 1,
    DegreeLevel.DIPLOMA_OR_BOOTCAMP: 1,
    DegreeLevel.OTHER: 0,
}

DEGREE_WEIGHT = 0.75
FIELD_WEIGHT = 0.25
OFF_FIELD_SCORE = 40.0  # a different field still counts for something
CERT_BONUS_EACH = 5.0
CERT_BONUS_MAX = 10.0

# Simple heuristic for technical jobs. A "required_field" in the job schema would be better;
# we can add it in Phase 5 when the recruiter can edit requirements.
TECH_FIELD_HINTS = (
    "computer",
    "software",
    "information",
    "informatics",
    "computing",
    "engineering",
    "technology",
    "data",
    "mathematic",
    "statistic",
    "electronic",
    "electrical",
    "physics",
    "artificial",
    "machine learning",
)


def best_degree_rank(profile: CandidateProfile) -> int:
    return max((DEGREE_RANK[e.degree_level] for e in profile.education), default=0)


def _field_score(profile: CandidateProfile) -> float:
    if not profile.education:
        return 0.0
    for e in profile.education:
        field = (e.field_of_study or "").lower()
        if any(h in field for h in TECH_FIELD_HINTS):
            return 100.0
    return OFF_FIELD_SCORE


def score_education(job: JobRequirements, profile: CandidateProfile) -> float:
    if job.required_education is None:
        return 100.0  # nothing required: every candidate passes equally

    need = DEGREE_RANK[job.required_education]
    have = best_degree_rank(profile)
    degree_score = 100.0 if have >= need else 100.0 * have / need

    base = DEGREE_WEIGHT * degree_score + FIELD_WEIGHT * _field_score(profile)

    terms = job_terms(job)
    relevant_certs = sum(1 for c in profile.certifications if any(mentioned(t, c) for t in terms))
    bonus = min(CERT_BONUS_MAX, CERT_BONUS_EACH * relevant_certs)
    return round(min(100.0, base + bonus), 2)
