"""The one place Phase 3 talks to Gemini for schema-bound (structured) output."""
import logging
from functools import lru_cache
from typing import TypeVar

from google import genai
from google.genai import errors, types
from pydantic import BaseModel, ValidationError
from tenacity import retry, retry_if_exception, stop_after_attempt, wait_random_exponential

logger = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)


def _setting(name: str):
    """Reads a value from src/config.py via get_settings()."""
    from src.config import get_settings  # imported lazily so unit tests need no .env

    settings = get_settings()
    value = getattr(settings, name, None)
    if value is None:
        value = getattr(settings, name.lower(), None)
    if value is None:
        raise RuntimeError(f"Setting {name} not found in src/config.py")
    if hasattr(value, "get_secret_value"):  # pydantic SecretStr
        value = value.get_secret_value()
    return value

@lru_cache(maxsize=1)
def _client() -> genai.Client:
    return genai.Client(api_key=_setting("GOOGLE_API_KEY"))


def _is_transient(exc: BaseException) -> bool:
    """Retry only on rate limits (429) and server-side errors (5xx)."""
    return isinstance(exc, errors.APIError) and (exc.code == 429 or (exc.code or 0) >= 500)


@retry(
    retry=retry_if_exception(_is_transient),
    wait=wait_random_exponential(multiplier=1, max=30),  # exponential backoff + jitter
    stop=stop_after_attempt(5),
    reraise=True,
)
def _call(prompt: str, system_instruction: str, schema: type[BaseModel], model: str):
    return _client().models.generate_content(
        model=model,
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=system_instruction,
            temperature=0.0,                      # deterministic: same input, same output
            response_mime_type="application/json",
            response_schema=schema,               # Gemini must reply in this shape
        ),
    )


def generate_structured(prompt: str, schema: type[T], system_instruction: str) -> T:
    """Ask Gemini for JSON matching `schema` and return a validated Pydantic object."""
    response = _call(prompt, system_instruction, schema, _setting("GEMINI_MODEL"))

    usage = response.usage_metadata
    if usage:  # log token counts only, never the resume text itself (PII)
        logger.info(
            "gemini_call schema=%s prompt_tokens=%s output_tokens=%s",
            schema.__name__, usage.prompt_token_count, usage.candidates_token_count,
        )

    if not response.text:
        raise ValueError("Gemini returned an empty response (it may have been blocked).")
    try:
        return schema.model_validate_json(response.text)
    except ValidationError as exc:
        raise ValueError(f"Gemini output did not match {schema.__name__}") from exc


# ---------------------------------------------------------------- embeddings
EMBED_BATCH = 100  # the API accepts up to 100 texts per request


@retry(
    retry=retry_if_exception(_is_transient),
    wait=wait_random_exponential(multiplier=1, max=30),
    stop=stop_after_attempt(5),
    reraise=True,
)
def _embed_batch(batch: list[str], model: str) -> list[list[float]]:
    resp = _client().models.embed_content(
        model=model,
        contents=batch,
        config=types.EmbedContentConfig(task_type="SEMANTIC_SIMILARITY"),
    )
    return [list(e.values) for e in resp.embeddings]


def embed_texts(texts: list[str], model: str = "gemini-embedding-001") -> list[list[float]]:
    """Turn texts into vectors. Same order in, same order out."""
    vectors: list[list[float]] = []
    for i in range(0, len(texts), EMBED_BATCH):
        vectors.extend(_embed_batch(texts[i:i + EMBED_BATCH], model))
    return vectors
