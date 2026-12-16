"""Combine sub-scores, apply knockout rules, assign tiers, rank candidates."""
import logging
from dataclasses import dataclass
from datetime import date
from typing import Callable, Optional

from src.extraction.resume_extractor import compute_total_experience_years
from src.extraction.skill_taxonomy import get_taxonomy
from src.extraction.structured_llm import embed_texts
from src.schemas.job import JobRequirements, KnockoutType, ScoringWeights
from src.schemas.resume import CandidateProfile, DegreeLevel
from src.schemas.scoring import FitTier, MatchBreakdown, RankedCandidate
from src.scoring.education_scorer import DEGREE_RANK, best_degree_rank, score_education
from src.scoring.embeddings import semantic_scores
from src.scoring.experience_scorer import score_experience
from src.scoring.lexical import lexical_score
from src.scoring.skill_matcher import SkillContext, match_skills

logger = logging.getLogger(__name__)

STRONG_MIN = 80.0
POTENTIAL_MIN = 60.0


@dataclass
class CandidateInput:
    filename: str
    label: str            # what the UI shows: a real name, or "Candidate #A104" in Blind Mode
    profile: CandidateProfile
    resume_text: str


@dataclass
class ScoredCandidate:
    breakdown: MatchBreakdown
    total_score: float
    fit_tier: FitTier


def combine_scores(w: ScoringWeights, s_skills: float, s_semantic: Optional[float],
                   s_lexical: float, s_experience: float, s_education: float) -> float:
    """S_total = w1*S_skills + w2*S_semantic + w3*S_lexical + w4*S_experience + w5*S_education.
    A signal that is None (e.g. embeddings were unavailable) is dropped and the remaining
    weights are rescaled to sum to 1, so the total stays on a 0-100 scale."""
    parts = [(w.w1, s_skills), (w.w2, s_semantic), (w.w3, s_lexical),
             (w.w4, s_experience), (w.w5, s_education)]
    active = [(wt, s) for wt, s in parts if s is not None]
    wsum = sum(wt for wt, _ in active)
    if wsum <= 0:
        return 0.0
    total = sum(wt * s for wt, s in active) / wsum
    return round(max(0.0, min(100.0, total)), 2)


def evaluate_knockouts(job: JobRequirements, profile: CandidateProfile,
                       ctx: SkillContext) -> list[str]:
    """Return human-readable flags for every enabled rule the candidate fails."""
    flags: list[str] = []
    for rule in job.knockout_rules:
        if not rule.enabled:
            continue

        if rule.rule_type == KnockoutType.MIN_YEARS:
            try:
                need = float(rule.value)
            except ValueError:
                flags.append(f"Rule misconfigured: min_years '{rule.value}'")
                continue
            have = profile.total_experience_years
            if have < need:
                flags.append(f"Below minimum experience: {have:g} of {need:g} years")

        elif rule.rule_type == KnockoutType.REQUIRED_SKILL:
            match = get_taxonomy().normalize(rule.value)
            canonical = match.canonical if match else None
            credit, _ = ctx.credit(rule.value, canonical)
            if credit == 0:
                flags.append(f"Missing required skill: {canonical or rule.value}")

        elif rule.rule_type == KnockoutType.REQUIRED_DEGREE:
            try:
                need_level = DegreeLevel(rule.value.strip().lower())
            except ValueError:
                flags.append(f"Rule misconfigured: degree '{rule.value}'")
                continue
            if best_degree_rank(profile) < DEGREE_RANK[need_level]:
                flags.append(f"Below required degree: {need_level.value}")
    return flags


def assign_tier(total: float, flags: list[str]) -> FitTier:
    if flags:
        return FitTier.REVIEW
    if total >= STRONG_MIN:
        return FitTier.STRONG
    if total >= POTENTIAL_MIN:
        return FitTier.POTENTIAL
    return FitTier.LOW


def _with_current_experience(profile: CandidateProfile, today: date) -> CandidateProfile:
    """Recompute total_experience_years from stored dates at scoring time so cached profiles never go stale."""
    if not profile.experience:
        return profile
    years = compute_total_experience_years(profile.experience, today)
    if years == profile.total_experience_years:
        return profile
    return profile.model_copy(update={"total_experience_years": years})


def score_candidate(job: JobRequirements, profile: CandidateProfile, resume_text: str,
                    jd_text: str, s_semantic: Optional[float],
                    today: Optional[date] = None) -> ScoredCandidate:
    effective_today = today or date.today()
    profile = _with_current_experience(profile, effective_today)
    ctx = SkillContext(profile)
    skills = match_skills(job, profile, ctx)
    lexical = lexical_score(jd_text, resume_text)
    experience = score_experience(job, profile, effective_today)
    s_education = score_education(job, profile)
    flags = evaluate_knockouts(job, profile, ctx)

    total = combine_scores(job.weights, skills.score, s_semantic, lexical.score,
                           experience.score, s_education)
    breakdown = MatchBreakdown(
        s_skills=skills.score,
        s_semantic=s_semantic if s_semantic is not None else 0.0,
        s_lexical=lexical.score,
        s_experience=experience.score,
        s_education=s_education,
        semantic_available=s_semantic is not None,
        matched_skills=skills.matched,
        missing_skills=skills.missing,
        knockout_flags=flags,
    )
    return ScoredCandidate(breakdown, total, assign_tier(total, flags))


def rank_candidates(candidates: list[CandidateInput],
                    scored: list[ScoredCandidate]) -> list[RankedCandidate]:
    """Unflagged candidates first (best score first), flagged ones after. Ties broken
    by filename so the order is always the same."""
    order = sorted(
        range(len(candidates)),
        key=lambda i: (bool(scored[i].breakdown.knockout_flags),
                       -scored[i].total_score, candidates[i].filename),
    )
    return [
        RankedCandidate(
            rank=rank,
            candidate_label=candidates[i].label,
            source_filename=candidates[i].filename,
            profile=candidates[i].profile,
            breakdown=scored[i].breakdown,
            total_score=scored[i].total_score,
            fit_tier=scored[i].fit_tier,
        )
        for rank, i in enumerate(order, start=1)
    ]


def score_batch(job: JobRequirements, jd_text: str, candidates: list[CandidateInput],
                embed_fn: Callable[[list[str]], list[list[float]]] = embed_texts,
                today: Optional[date] = None) -> list[RankedCandidate]:
    """The whole Phase 4 pipeline for one job and a batch of candidates."""
    effective_today = today or date.today()
    refreshed = [
        CandidateInput(
            c.filename,
            c.label,
            _with_current_experience(c.profile, effective_today),
            c.resume_text,
        )
        for c in candidates
    ]
    try:
        semantic: list[Optional[float]] = list(
            semantic_scores(job, [c.profile for c in refreshed], embed_fn)
        )
    except Exception as exc:  # embeddings are optional: degrade gracefully, never crash
        logger.warning("Semantic scoring unavailable (%s); rescaling the other weights.",
                       type(exc).__name__)
        semantic = [None] * len(refreshed)

    scored = [
        score_candidate(job, c.profile, c.resume_text, jd_text, s, effective_today)
        for c, s in zip(refreshed, semantic)
    ]
    return rank_candidates(refreshed, scored)
