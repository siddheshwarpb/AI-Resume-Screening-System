"""S_skills: tiered, must-have / nice-to-have weighted skill coverage."""
import re
from dataclasses import dataclass
from typing import Optional

from rapidfuzz import fuzz

from src.extraction.skill_taxonomy import SkillTaxonomy, get_taxonomy
from src.schemas.job import JobRequirements, SkillRequirement
from src.schemas.resume import CandidateProfile

MUST_WEIGHT = 0.75
NICE_WEIGHT = 0.25
CREDIT_EXACT = 1.0       # skill in profile and corroborated in experience/text
CREDIT_UNVERIFIED = 0.35 # skill in profile without supporting mention in text
CREDIT_PARENT = 0.8      # candidate lists a skill that implies it (FastAPI -> Python)
CREDIT_TEXT = 0.7        # skill appears in their job descriptions but not their skill list
SIMILAR_THRESHOLD = 88   # fuzzy cutoff for skills the taxonomy has never seen
MIN_MENTION_LEN = 3      # shorter names ('Go', 'R') are too ambiguous for text search


def _k(text: str) -> str:
    return text.strip().lower()


def mentioned(name: str, haystack: str) -> bool:
    """Whole-word, case-insensitive search. Safe for names like 'C++' or 'Node.js'."""
    name = name.strip()
    if len(name) < MIN_MENTION_LEN:
        return False
    pattern = r"(?<![A-Za-z0-9])" + re.escape(name) + r"(?![A-Za-z0-9])"
    return re.search(pattern, haystack, re.IGNORECASE) is not None


def candidate_text(profile: CandidateProfile) -> str:
    """Free text from a profile where skills might be mentioned."""
    parts = [profile.summary or ""]
    for e in profile.experience:
        parts += [e.job_title, e.description]
    parts += profile.certifications
    return "\n".join(p for p in parts if p)


def job_terms(job: JobRequirements) -> list[str]:
    """Every skill name and domain keyword a job cares about (de-duplicated)."""
    names: list[str] = []
    for r in (*job.must_have_skills, *job.nice_to_have_skills):
        names += [r.name, r.canonical_name]
    names += job.domain_keywords
    return list(dict.fromkeys(n for n in names if n))


class SkillContext:
    """Everything we know about one candidate's skills, built once and reused."""

    def __init__(self, profile: CandidateProfile, taxonomy: Optional[SkillTaxonomy] = None):
        tx = taxonomy or get_taxonomy()
        self._direct = {_k(s.canonical_name or s.name) for s in profile.skills}
        canon = [s.canonical_name for s in profile.skills if s.canonical_name]
        self._implied = {_k(x) for x in tx.implied_skills(canon)}
        self._raw = [_k(s.name) for s in profile.skills]
        self._raw_by_key: dict[str, list[str]] = {}
        for s in profile.skills:
            k = _k(s.canonical_name or s.name)
            self._raw_by_key.setdefault(k, []).append(s.name)
        self._text = candidate_text(profile)

    def _has_evidence(self, name: str, canonical: Optional[str], key: str) -> bool:
        candidates = [n for n in (name, canonical, *self._raw_by_key.get(key, [])) if n]
        return any(mentioned(n, self._text) for n in candidates)

    def credit(self, name: str, canonical: Optional[str] = None) -> tuple[float, str]:
        """Return (credit, method) for one required skill."""
        key = _k(canonical or name)
        if key in self._direct:
            if self._has_evidence(name, canonical, key):
                return CREDIT_EXACT, "exact"
            return CREDIT_UNVERIFIED, "unverified_list"
        if key in self._implied:
            return CREDIT_PARENT, "parent"
        if any(mentioned(n, self._text) for n in (name, canonical) if n):
            return CREDIT_TEXT, "mentioned"
        # Fuzzy only for skills OUTSIDE the taxonomy, so 'Java' never fuzzy-matches 'JavaScript'.
        if canonical is None and any(fuzz.ratio(_k(name), r) >= SIMILAR_THRESHOLD for r in self._raw):
            return CREDIT_TEXT, "similar"
        return 0.0, "missing"


@dataclass
class SkillDetail:
    name: str
    credit: float
    method: str
    must_have: bool


@dataclass
class SkillMatchResult:
    score: float
    details: list[SkillDetail]

    @property
    def matched(self) -> list[str]:
        return [d.name for d in self.details if d.credit > 0]

    @property
    def missing(self) -> list[str]:
        return [d.name for d in self.details if d.credit == 0]


def _coverage(reqs: list[SkillRequirement], ctx: SkillContext, must: bool,
              details: list[SkillDetail]) -> Optional[float]:
    credits = []
    for r in reqs:
        c, method = ctx.credit(r.name, r.canonical_name)
        details.append(SkillDetail(r.canonical_name or r.name, c, method, must))
        credits.append(c)
    return sum(credits) / len(credits) if credits else None


def match_skills(job: JobRequirements, profile: CandidateProfile,
                 ctx: Optional[SkillContext] = None) -> SkillMatchResult:
    ctx = ctx or SkillContext(profile)
    details: list[SkillDetail] = []
    must = _coverage(job.must_have_skills, ctx, True, details)
    nice = _coverage(job.nice_to_have_skills, ctx, False, details)

    if must is None and nice is None:
        score = 100.0  # no skill requirements: every candidate passes equally
    elif nice is None:
        score = must * 100
    elif must is None:
        score = nice * 100
    else:
        score = (MUST_WEIGHT * must + NICE_WEIGHT * nice) * 100
    return SkillMatchResult(round(score, 2), details)
