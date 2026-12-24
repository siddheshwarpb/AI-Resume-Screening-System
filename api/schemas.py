"""Request and response bodies that belong to the HTTP layer."""

from typing import Literal, Optional

from pydantic import BaseModel, field_validator

from src.schemas.job import JobRequirements, KnockoutRule, ScoringWeights


class JobCreate(BaseModel):
    jd_text: str
    requirements: Optional[JobRequirements] = None  # supply these to skip the LLM parsing step

    @field_validator("jd_text")
    @classmethod
    def _length(cls, v: str) -> str:
        v = v.strip()
        if len(v) < 20:
            raise ValueError("Job description is too short (minimum 20 characters).")
        if len(v) > 20_000:
            raise ValueError("Job description is too long (maximum 20,000 characters).")
        return v


class JobOut(BaseModel):
    id: int
    role_title: str
    requirements: JobRequirements


class ScreenRequest(BaseModel):
    weights: Optional[ScoringWeights] = None  # must sum to 1.0, else the API returns 422
    knockout_rules: Optional[list[KnockoutRule]] = None


class StatusUpdate(BaseModel):
    status: Literal["New", "Shortlisted", "Hold", "Rejected"]  # same values as pipeline.STATUS_OPTIONS


class StatusOut(BaseModel):
    candidate_id: int
    label: str
    status: str


class LimitsOut(BaseModel):
    max_file_size_mb: int
    max_batch_files: int


class NoteCreate(BaseModel):
    note: str
    author: Optional[str] = None

    @field_validator("note")
    @classmethod
    def _note_len(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Note cannot be empty.")
        if len(v) > 2000:
            raise ValueError("Note cannot exceed 2,000 characters.")
        return v

    @field_validator("author")
    @classmethod
    def _author_len(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        v = v.strip()
        if not v:
            return None
        if len(v) > 200:
            raise ValueError("Author cannot exceed 200 characters.")
        return v
