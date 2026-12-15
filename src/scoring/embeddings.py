"""S_semantic: how similar the candidate's work is, in meaning, to the job's responsibilities."""
from typing import Callable, Optional

import numpy as np

from src.extraction.structured_llm import embed_texts
from src.schemas.job import JobRequirements
from src.schemas.resume import CandidateProfile

# Calibration knobs: cosine similarity at/below FLOOR scores 0, at/above CEIL scores 100.
# These are starting guesses. Phase 6's evaluation will tell us the right values.
SIM_FLOOR = 0.40
SIM_CEIL = 0.85
MAX_CHARS = 8000


def cosine(a, b) -> float:
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    denom = np.linalg.norm(a) * np.linalg.norm(b)
    return 0.0 if denom == 0 else float(a @ b / denom)


def similarity_to_score(sim: float) -> float:
    scaled = (sim - SIM_FLOOR) / (SIM_CEIL - SIM_FLOOR)
    return round(100 * min(1.0, max(0.0, scaled)), 2)


def jd_text(job: JobRequirements) -> str:
    return ". ".join([job.role_title, *job.key_responsibilities])


def candidate_experience_text(profile: CandidateProfile) -> str:
    parts = [profile.summary or ""]
    parts += [f"{e.job_title}. {e.description}" for e in profile.experience]
    return "\n".join(p for p in parts if p.strip())[:MAX_CHARS]


def semantic_scores(
    job: JobRequirements,
    profiles: list[CandidateProfile],
    embed_fn: Callable[[list[str]], list[list[float]]] = embed_texts,
) -> list[float]:
    """One score per profile. The job and all candidates go out in a single batched call."""
    scores = [0.0] * len(profiles)
    texts = [candidate_experience_text(p) for p in profiles]
    idx = [i for i, t in enumerate(texts) if t.strip()]  # skip candidates with no text
    if not idx:
        return scores
    vectors = embed_fn([jd_text(job)] + [texts[i] for i in idx])
    jd_vec, cand_vecs = vectors[0], vectors[1:]
    for i, vec in zip(idx, cand_vecs):
        scores[i] = similarity_to_score(cosine(jd_vec, vec))
    return scores
