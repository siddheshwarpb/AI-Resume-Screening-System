"""S_lexical: weighted coverage of the job description's exact terms."""

import re
from dataclasses import dataclass

from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS

# Keeps 'soc2', 'c++', 'c#', 'node.js', 'ci/cd' as single tokens.
_TOKEN = re.compile(r"[A-Za-z0-9][A-Za-z0-9+#]*(?:[./\-][A-Za-z0-9+#]+)*")

FILLER = frozenset(
    {
        "experience",
        "experienced",
        "work",
        "working",
        "team",
        "teams",
        "ability",
        "strong",
        "skill",
        "skills",
        "knowledge",
        "required",
        "preferred",
        "looking",
        "year",
        "years",
        "role",
        "responsibility",
        "responsibilities",
        "must",
        "plus",
        "bonus",
        "degree",
        "related",
        "field",
        "candidate",
        "join",
        "company",
        "and/or",
        "e.g",
        "i.e",
        "etc",
    }
)
SPECIAL_WEIGHT = 3.0


def _norm(token: str) -> str:
    """Lowercase and strip a plural 's' so 'pipelines' matches 'pipeline'."""
    t = token.lower()
    return t[:-1] if len(t) > 3 and t.endswith("s") and not t.endswith("ss") else t


def _is_special(token: str) -> bool:
    """Acronyms, camelCase tools and symbol terms: SOC2, HIPAA, gRPC, FastAPI, C++, CI/CD."""
    return any(c.isdigit() for c in token) or any(c.isupper() for c in token[1:]) or any(c in "+#./" for c in token)


def jd_terms(jd_text: str) -> dict[str, float]:
    """Normalized job-description terms mapped to weights (special terms count 3x)."""
    terms: dict[str, float] = {}
    for m in _TOKEN.finditer(jd_text):
        tok = m.group(0)
        n = _norm(tok)
        if n in ENGLISH_STOP_WORDS or n in FILLER or n.rstrip("+").isdigit():
            continue
        weight = SPECIAL_WEIGHT if _is_special(tok) else 1.0
        terms[n] = max(terms.get(n, 0.0), weight)
    return terms


@dataclass
class LexicalResult:
    score: float
    missing_terms: list[str]  # heaviest-weighted missing terms first


def lexical_score(jd_text: str, resume_text: str) -> LexicalResult:
    terms = jd_terms(jd_text)
    if not terms:
        return LexicalResult(0.0, [])
    have = {_norm(m.group(0)) for m in _TOKEN.finditer(resume_text)}
    total = sum(terms.values())
    hit = sum(w for t, w in terms.items() if t in have)
    missing = sorted((t for t in terms if t not in have), key=lambda t: (-terms[t], t))
    return LexicalResult(round(100 * hit / total, 2), missing)
