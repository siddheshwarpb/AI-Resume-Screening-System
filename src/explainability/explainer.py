"""Evidence quotes, gap analysis and interview questions.
Deterministic on purpose: no LLM, so nothing can be invented and it costs nothing per candidate."""

import re
from datetime import date
from typing import Optional

from pydantic import BaseModel, Field

from src.extraction.skill_taxonomy import get_taxonomy
from src.schemas.job import JobRequirements
from src.schemas.resume import CandidateProfile
from src.schemas.scoring import EvidenceSnippet, MatchBreakdown
from src.scoring.education_scorer import DEGREE_RANK, best_degree_rank
from src.scoring.experience_scorer import relevant_years
from src.scoring.skill_matcher import SkillDetail, match_skills

MAX_QUOTE = 240
MAX_QUESTIONS = 5

METHOD_NOTE = {
    "parent": "implied by a related skill, not stated directly",
    "mentioned": "mentioned in work history but not listed as a skill",
    "similar": "only similar wording found",
}


class CandidateExplanation(BaseModel):
    summary: str
    evidence: list[EvidenceSnippet] = Field(default_factory=list)
    gaps: list[str] = Field(default_factory=list)
    interview_questions: list[str] = Field(default_factory=list)


# ---------------------------------------------------------------- verbatim quotes
def _pattern(term: str) -> re.Pattern:
    return re.compile(r"(?<![A-Za-z0-9])" + re.escape(term.strip()) + r"(?![A-Za-z0-9])", re.IGNORECASE)


def _excerpt(line: str, pat: re.Pattern) -> str:
    """Shorten a long line to a window around the match. Still an exact slice of the text."""
    if len(line) <= MAX_QUOTE:
        return line
    m = pat.search(line)
    start = max(0, m.start() - MAX_QUOTE // 2)
    return line[start : start + MAX_QUOTE].strip()


def find_quote(terms: list[str], text: str) -> Optional[str]:
    """Return a VERBATIM excerpt of `text` that mentions one of `terms`, or None."""
    lines = [ln.strip(" \t-•*·") for ln in text.splitlines()]
    lines = [ln for ln in lines if ln]
    for term in terms:
        if len(term.strip()) < 2:
            continue
        pat = _pattern(term)
        hits = [ln for ln in lines if pat.search(ln)]
        if not hits:
            continue
        # A descriptive bullet is better evidence than a comma-separated skills list.
        best = next((h for h in hits if h.count(",") < 3), hits[0])
        return _excerpt(best, pat)
    return None


def build_evidence(
    job: JobRequirements, profile: CandidateProfile, text: str, details: list[SkillDetail]
) -> list[EvidenceSnippet]:
    tx = get_taxonomy()
    evidence: list[EvidenceSnippet] = []

    for d in details:
        if d.credit == 0:
            continue
        # Search for the requirement itself plus the candidate's own spellings of it.
        terms = [d.name] + [s.name for s in profile.skills if (s.canonical_name or s.name).lower() == d.name.lower()]
        if d.method == "parent":  # e.g. requirement Python, candidate lists FastAPI
            terms += [
                s.name
                for s in profile.skills
                if s.canonical_name and s.canonical_name != d.name and d.name in tx.implied_skills([s.canonical_name])
            ]
        quote = find_quote(terms, text)
        if quote:
            evidence.append(EvidenceSnippet(requirement=d.name, quote=quote, section="resume"))

    need = job.required_education
    if need is not None:
        for e in profile.education:
            if DEGREE_RANK[e.degree_level] >= DEGREE_RANK[need]:
                quote = find_quote([t for t in (e.institution, e.degree, e.field_of_study) if t], text)
                if quote:
                    evidence.append(
                        EvidenceSnippet(requirement=f"Education: {need.value}", quote=quote, section="education")
                    )
                    break
    return evidence


# ---------------------------------------------------------------- gaps and questions
def _gaps(job: JobRequirements, profile: CandidateProfile, details: list[SkillDetail], rel_years: float) -> list[str]:
    gaps: list[str] = []
    for d in details:
        kind = "Must-have" if d.must_have else "Nice-to-have"
        if d.credit == 0:
            gaps.append(f"{kind} skill not found: {d.name}")
        elif d.credit < 1:
            gaps.append(f"{kind} skill only indirectly evidenced: {d.name} ({METHOD_NOTE.get(d.method, d.method)})")
    if job.min_years_experience and rel_years < job.min_years_experience:
        gaps.append(f"Relevant experience: {rel_years:g} yrs vs {job.min_years_experience:g} required")
    if job.required_education and best_degree_rank(profile) < DEGREE_RANK[job.required_education]:
        gaps.append(f"Highest degree is below the required level ({job.required_education.value})")
    return gaps


def _questions(job: JobRequirements, details: list[SkillDetail], rel_years: float) -> list[str]:
    items: list[tuple[int, str]] = []  # (priority, text): must-have gaps, then years, then nice-to-have
    for d in sorted((d for d in details if d.credit < 1), key=lambda d: d.credit):
        prio = 0 if d.must_have else 2
        if d.credit == 0:
            text = (
                f"Your resume doesn't mention {d.name}. Have you used it or something comparable? "
                f"Describe a concrete example."
            )
        elif d.method == "parent":
            text = (
                f"{d.name} is implied by other skills on your resume. "
                f"Walk me through your hands-on work with {d.name} itself."
            )
        else:
            text = (
                f"You touch on {d.name} in your work history but don't list it as a skill. "
                f"How central was it, and how recently did you use it?"
            )
        items.append((prio, text))
    need = job.min_years_experience
    if need and rel_years < need:
        items.append(
            (
                1,
                f"This role needs about {need:g} years of directly relevant experience and your resume "
                f"shows about {rel_years:g}. Which projects best show you can work at that level?",
            )
        )
    items.sort(key=lambda x: x[0])  # stable: keeps the missing-before-partial order inside a group
    return [t for _, t in items][:MAX_QUESTIONS]


def explain_candidate(
    job: JobRequirements,
    profile: CandidateProfile,
    resume_text: str,
    breakdown: MatchBreakdown,
    today: Optional[date] = None,
) -> CandidateExplanation:
    details = match_skills(job, profile).details
    rel = relevant_years(job, profile, today)

    must = [d for d in details if d.must_have]
    parts = []
    if must:
        parts.append(f"{sum(1 for d in must if d.credit > 0)} of {len(must)} must-have skills evidenced")
    parts.append(f"{rel:g} relevant years (of {profile.total_experience_years:g} total)")
    if breakdown.knockout_flags:
        parts.append("Flagged: " + "; ".join(breakdown.knockout_flags))

    return CandidateExplanation(
        summary=". ".join(parts) + ".",
        evidence=build_evidence(job, profile, resume_text, details),
        gaps=_gaps(job, profile, details, rel),
        interview_questions=_questions(job, details, rel),
    )
