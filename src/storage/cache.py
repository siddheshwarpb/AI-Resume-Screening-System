"""Content-addressed cache, stored in the database.
extraction: (file sha256, PARSER_VERSION)  -> parsed profile + redacted text
embedding : (model, sha256 of the text)    -> vector"""

import hashlib
import json
from collections.abc import Callable
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.storage.database import CacheEntry

# Bump this whenever the extraction prompt, schema or model changes. Old entries are then ignored.
PARSER_VERSION = "p3-v1"
# Must match the default model in structured_llm.embed_texts.
EMBEDDING_MODEL = "gemini-embedding-001"
_CHUNK = 500  # keep "WHERE key IN (...)" lists short (SQLite caps query parameters)


def extraction_key(file_sha256: str) -> str:
    return f"{file_sha256}:{PARSER_VERSION}"


def text_key(model: str, text: str) -> str:
    return f"{model}:{hashlib.sha256(text.encode('utf-8')).hexdigest()}"


def cache_get(db: Session, kind: str, key: str) -> Optional[str]:
    row = db.get(CacheEntry, (kind, key))
    return row.value if row else None


def cache_set(db: Session, kind: str, key: str, value: str) -> None:
    db.merge(CacheEntry(kind=kind, key=key, value=value))  # insert, or update if present
    db.commit()


def cached_embedder(
    db: Session, embed_fn: Callable[[list[str]], list[list[float]]], model: str = EMBEDDING_MODEL
) -> Callable[[list[str]], list[list[float]]]:
    """Wrap an embedding function so each distinct text is embedded at most once, ever.
    It has the same signature as embed_fn, so the scoring code does not change at all."""

    def embed(texts: list[str]) -> list[list[float]]:
        keys = [text_key(model, t) for t in texts]
        found: dict[str, list[float]] = {}
        unique = list(dict.fromkeys(keys))
        for i in range(0, len(unique), _CHUNK):
            rows = db.scalars(
                select(CacheEntry).where(CacheEntry.kind == "embedding", CacheEntry.key.in_(unique[i : i + _CHUNK]))
            )
            for row in rows:
                found[row.key] = json.loads(row.value)

        missing = {k: t for k, t in zip(keys, texts) if k not in found}  # de-duplicated by key
        if missing:
            vectors = embed_fn(list(missing.values()))  # if this raises, nothing is written
            for (k, _), vec in zip(missing.items(), vectors):
                found[k] = vec
                db.merge(CacheEntry(kind="embedding", key=k, value=json.dumps(vec)))
            db.commit()
        return [found[k] for k in keys]

    return embed
