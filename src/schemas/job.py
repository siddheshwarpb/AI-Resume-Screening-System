"""Canonical schemas for a job description and its scoring rules."""
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field, model_validator

from src.schemas.resume import DegreeLevel


class SeniorityLevel(str, Enum):
    INTERN = "intern"
    JUNIOR = "junior"
    MID = "mid"
    SENIOR = "senior"
    LEAD = "lead"
    PRINCIPAL = "principal"
    UNSPECIFIED = "unspecified"


class SkillRequirement(BaseModel):
    name: str = Field(description="Skill exactly as written in the job description.")
    canonical_name: Optional[str] = Field(
        default=None, description="Normalized name. Filled by code, not the LLM."
    )


class ScoringWeights(BaseModel):
    """w1..w5 must sum to 1.0 (same names as the roadmap / config.py)."""
    w1: float = Field(default=0.35, ge=0, le=1, description="skills")
    w2: float = Field(default=0.25, ge=0, le=1, description="semantic similarity")
    w3: float = Field(default=0.10, ge=0, le=1, description="lexical / keyword")
    w4: float = Field(default=0.20, ge=0, le=1, description="experience")
    w5: float = Field(default=0.10, ge=0, le=1, description="education")

    @model_validator(mode="after")
    def _must_sum_to_one(self):
        total = self.w1 + self.w2 + self.w3 + self.w4 + self.w5
        if abs(total - 1.0) > 1e-3:
            raise ValueError(f"Scoring weights must sum to 1.0, got {total:.4f}")
        return self


class KnockoutType(str, Enum):
    MIN_YEARS = "min_years"
    REQUIRED_SKILL = "required_skill"
    REQUIRED_DEGREE = "required_degree"


class KnockoutRule(BaseModel):
    rule_type: KnockoutType
    value: str = Field(description="e.g. '5' for min_years, 'Python' for required_skill")
    description: str = ""
    enabled: bool = True


class JobRequirements(BaseModel):
    role_title: str
    seniority_level: SeniorityLevel = SeniorityLevel.UNSPECIFIED
    must_have_skills: list[SkillRequirement] = Field(default_factory=list)
    nice_to_have_skills: list[SkillRequirement] = Field(default_factory=list)
    min_years_experience: Optional[float] = Field(default=None, ge=0)
    required_education: Optional[DegreeLevel] = None
    key_responsibilities: list[str] = Field(default_factory=list)
    domain_keywords: list[str] = Field(default_factory=list)
    weights: ScoringWeights = Field(default_factory=ScoringWeights)
    knockout_rules: list[KnockoutRule] = Field(default_factory=list)
