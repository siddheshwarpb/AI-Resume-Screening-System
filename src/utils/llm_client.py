"""Single entry point for all Gemini calls: retries + token/cost tracking."""
import logging
import time
from dataclasses import dataclass

from google import genai
from google.genai import errors, types
from tenacity import (
    before_sleep_log,
    retry,
    retry_if_exception,
    stop_after_attempt,
    wait_random_exponential,
)

from src.config import Settings

logger = logging.getLogger(__name__)

_RETRYABLE_CODES = {429, 500, 502, 503, 504}


def _is_retryable(exc: BaseException) -> bool:
    return isinstance(exc, errors.APIError) and exc.code in _RETRYABLE_CODES


@dataclass
class UsageStats:
    calls: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    cost_usd: float = 0.0


class LLMClient:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._client = genai.Client(api_key=settings.google_api_key)
        self.usage = UsageStats()

    @retry(
        retry=retry_if_exception(_is_retryable),
        stop=stop_after_attempt(5),
        wait=wait_random_exponential(multiplier=1, max=30),
        before_sleep=before_sleep_log(logger, logging.WARNING),
        reraise=True,
    )
    def _call(self, contents, config: types.GenerateContentConfig):
        return self._client.models.generate_content(
            model=self._settings.gemini_model, contents=contents, config=config
        )

    def generate(
        self,
        contents,
        *,
        system_instruction: str | None = None,
        temperature: float = 0.0,
        response_schema=None,
    ):
        """Call Gemini. Pass a Pydantic class as response_schema for JSON output."""
        config = types.GenerateContentConfig(
            system_instruction=system_instruction, temperature=temperature
        )
        if response_schema is not None:
            config.response_mime_type = "application/json"
            config.response_schema = response_schema

        start = time.perf_counter()
        response = self._call(contents, config)
        elapsed = time.perf_counter() - start

        meta = response.usage_metadata
        in_tok = (meta.prompt_token_count or 0) if meta else 0
        out_tok = (meta.candidates_token_count or 0) if meta else 0
        cost = (
            in_tok * self._settings.price_input_per_1m
            + out_tok * self._settings.price_output_per_1m
        ) / 1_000_000

        self.usage.calls += 1
        self.usage.input_tokens += in_tok
        self.usage.output_tokens += out_tok
        self.usage.cost_usd += cost

        # Log metrics only, never the prompt or response text (may contain PII).
        logger.info(
            "llm_call",
            extra={
                "model": self._settings.gemini_model,
                "input_tokens": in_tok,
                "output_tokens": out_tok,
                "cost_usd": round(cost, 6),
                "latency_s": round(elapsed, 2),
            },
        )
        return response
