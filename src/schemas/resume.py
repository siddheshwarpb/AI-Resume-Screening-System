"""Canonical schemas for a parsed resume."""

from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field


class DegreeLevel(str, Enum):
    PHD = "phd"
    MASTERS = "masters"
    BACHELORS = "bachelors"
    ASSOCIATE = "associate"
    DIPLOMA_OR_BOOTCAMP = "diploma_or_bootcamp"
    OTHER = "other"


class ContactInfo(BaseModel):
    """All personally identifying data lives here, and ONLY here."""

    full_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    location: Optional[str] = None
    links: list[str] = Field(default_factory=list)


class ExperienceItem(BaseModel):
    job_title: str
    company: Optional[str] = None
    start_date: Optional[str] = Field(
        default=None, description="Start date as 'YYYY-MM' or 'YYYY'. Null if absent."
    )
    end_date: Optional[str] = Field(
        default=None,
        description="End date as 'YYYY-MM' or 'YYYY'. Null if this is the current job.",
    )
    is_current: bool = False
    description: str = Field(
        default="", description="Responsibilities and achievements, verbatim."
    )
    skills_used: list[str] = Field(default_factory=list)


class EducationItem(BaseModel):
    degree: Optional[str] = Field(default=None, description="e.g. 'B.Tech', 'MBA'")
    degree_level: DegreeLevel = DegreeLevel.OTHER
    field_of_study: Optional[str] = None
    institution: Optional[str] = None
    graduation_year: Optional[int] = None


class ExtractedSkill(BaseModel):
    name: str = Field(description="Skill exactly as written in the resume.")
    canonical_name: Optional[str] = Field(
        default=None, description="Normalized name. Filled by code, not the LLM."
    )
    category: Optional[str] = Field(
        default=None, description="Filled by code from taxonomy."
    )


class CandidateProfile(BaseModel):
    contact: ContactInfo = Field(default_factory=ContactInfo)
    summary: Optional[str] = None
    experience: list[ExperienceItem] = Field(default_factory=list)
    education: list[EducationItem] = Field(default_factory=list)
    skills: list[ExtractedSkill] = Field(default_factory=list)
    certifications: list[str] = Field(default_factory=list)
    total_experience_years: float = Field(
        default=0.0, ge=0, description="Computed by code. Always leave as 0."
    )

    def anonymized(self, label: str) -> "CandidateProfile":
        """Blind Screening Mode: return a copy with all contact info replaced by a label."""
        return self.model_copy(update={"contact": ContactInfo(full_name=label)})
