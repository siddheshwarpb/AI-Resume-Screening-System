"""Central, validated application settings loaded from environment / .env."""
import math
from functools import lru_cache

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Read from .env; ignore unknown variables instead of crashing.
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    # --- Required ---
    google_api_key: str = Field(min_length=1)

    # --- Model & limits ---
    gemini_model: str = "gemini-2.5-flash"
    max_file_size_mb: int = Field(default=10, gt=0)
    max_batch_files: int = Field(default=50, gt=0)

    # --- Scoring weights (w1..w5), must sum to 1.0 ---
    w_skills: float = Field(default=0.35, ge=0, le=1)
    w_semantic: float = Field(default=0.25, ge=0, le=1)
    w_lexical: float = Field(default=0.10, ge=0, le=1)
    w_experience: float = Field(default=0.20, ge=0, le=1)
    w_education: float = Field(default=0.10, ge=0, le=1)

    # --- Cost tracking (USD per 1M tokens) ---
    price_input_per_1m: float = Field(default=0.0, ge=0)
    price_output_per_1m: float = Field(default=0.0, ge=0)

    log_level: str = "INFO"

    @model_validator(mode="after")
    def _weights_sum_to_one(self) -> "Settings":
        total = (
            self.w_skills + self.w_semantic + self.w_lexical
            + self.w_experience + self.w_education
        )
        if not math.isclose(total, 1.0, abs_tol=1e-6):
            raise ValueError(f"Scoring weights must sum to 1.0, got {total:.3f}")
        return self


@lru_cache
def get_settings() -> Settings:
    """Load settings once and reuse them everywhere."""
    return Settings()
