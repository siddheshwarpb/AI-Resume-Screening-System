"""Schemas for scoring output. Phase 4 fills these in; Phase 5 displays them."""

from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field

from src.schemas.resume import CandidateProfile


class FitTier(str, Enum):
    STRONG = "Strong Match"  # score >= 80
    POTENTIAL = "Potential Match"  # 60 to 79
    LOW = "Low Match"  # < 60
    REVIEW = "Disqualified / Review"  # knockout rule triggered


class EvidenceSnippet(BaseModel):
    requirement: str = Field(
        description="The requirement this quote relates to, e.g. 'Kubernetes'"
    )
    quote: str = Field(description="Verbatim text from the resume.")
    section: str = "experience"
    supports_requirement: bool = True


class MatchBreakdown(BaseModel):
    s_skills: float = Field(default=0.0, ge=0, le=100)
    s_semantic: float = Field(default=0.0, ge=0, le=100)
    s_lexical: float = Field(default=0.0, ge=0, le=100)
    s_experience: float = Field(default=0.0, ge=0, le=100)
    s_education: float = Field(default=0.0, ge=0, le=100)
    semantic_available: bool = True
    matched_skills: list[str] = Field(default_factory=list)
    missing_skills: list[str] = Field(default=list)
    knockout_flags: list[str] = Field(default_factory=list)

class RankedCandidate(BaseModel):
    rank: int = Field(ge=1)
    candidate_label: str  # real name, or "Candidate #A104" in Blind Mode
    source_filename: str
    profile: CandidateProfile
    breakdown: MatchBreakdown
    total_score: float = Field(ge=0, le=100)
    fit_tier: FitTier
    evidence: list[EvidenceSnippet] = Field(default_factory=list)
    recruiter_status: Literal["New", "Shortlisted", "Hold", "Rejected"] = "New"
