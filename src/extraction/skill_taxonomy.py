"""Skill taxonomy: alias normalization, guarded fuzzy matching, parent expansion."""
import json
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Iterable, Optional

from rapidfuzz import fuzz, process

# This file is src/extraction/skill_taxonomy.py -> parents[2] is the project root.
TAXONOMY_PATH = Path(__file__).resolve().parents[2] / "data" / "skill_taxonomy.json"

FUZZY_THRESHOLD = 90   # similarity score (0-100) required for a fuzzy match
MIN_FUZZY_LENGTH = 6   # shorter strings never use fuzzy matching


def _key(text: str) -> str:
    """Lowercase, collapse spaces, trim surrounding punctuation.
    Keeps inner punctuation so 'c++', 'c#', 'node.js' stay distinct."""
    t = re.sub(r"\s+", " ", text.lower()).strip(" ,;:|•·()[]\t\n")
    return t.rstrip(".")


@dataclass(frozen=True)
class SkillMatch:
    canonical: str
    category: str
    method: str  # "exact", "alias", or "fuzzy"


class SkillTaxonomy:
    def __init__(self, path: Path = TAXONOMY_PATH):
        with open(path, encoding="utf-8") as f:
            data = json.load(f)

        self._entries: dict[str, dict] = {}
        self._alias_map: dict[str, str] = {}

        for entry in data["skills"]:
            canon = entry["canonical"]
            self._entries[canon] = entry
            for k in {_key(canon), *(_key(a) for a in entry.get("aliases", []))}:
                if k in self._alias_map and self._alias_map[k] != canon:
                    raise ValueError(
                        f"Alias '{k}' claimed by both '{self._alias_map[k]}' and '{canon}'"
                    )
                self._alias_map[k] = canon

        # Data integrity: every parent must itself be a real skill.
        for canon, entry in self._entries.items():
            for parent in entry.get("parents", []):
                if parent not in self._entries:
                    raise ValueError(f"'{canon}' lists unknown parent '{parent}'")

        self._choices = list(self._alias_map.keys())

    # ---------- matching ----------
    def normalize(self, raw: str) -> Optional[SkillMatch]:
        """Map a raw skill string to a canonical skill, or None if unknown."""
        key = _key(raw)
        if not key:
            return None

        # Layer 1: exact lookup (always tried first)
        canon = self._alias_map.get(key)
        if canon:
            method = "exact" if key == _key(canon) else "alias"
            return SkillMatch(canon, self._entries[canon]["category"], method)

        # Layer 2: guarded fuzzy matching
        if len(key) < MIN_FUZZY_LENGTH:
            return None
        best = process.extractOne(
            key, self._choices, scorer=fuzz.ratio, score_cutoff=FUZZY_THRESHOLD
        )
        if best is None:
            return None
        candidate_key = best[0]
        # Guard: version numbers must agree ('python2' must not become 'python3').
        if re.findall(r"\d+", key) != re.findall(r"\d+", candidate_key):
            return None
        canon = self._alias_map[candidate_key]
        return SkillMatch(canon, self._entries[canon]["category"], "fuzzy")

    # ---------- hierarchy ----------
    def get_parents(self, canonical: str) -> list[str]:
        return list(self._entries.get(canonical, {}).get("parents", []))

    def implied_skills(self, canonicals: Iterable[str]) -> set[str]:
        """Return the given skills plus all ancestors (FastAPI -> Python, REST APIs)."""
        result: set[str] = set()
        stack = list(canonicals)
        while stack:
            skill = stack.pop()
            if skill in result:  # also protects against accidental cycles
                continue
            result.add(skill)
            stack.extend(self.get_parents(skill))
        return result

    # ---------- bulk helper ----------
    def apply_to(self, skills: Iterable) -> None:
        """Fill canonical_name (and category if the object has it) on a list of
        ExtractedSkill / SkillRequirement objects. Unknown skills stay None."""
        for s in skills:
            match = self.normalize(s.name)
            if match is None:
                continue
            s.canonical_name = match.canonical
            if hasattr(s, "category"):
                s.category = match.category


@lru_cache(maxsize=1)
def get_taxonomy() -> SkillTaxonomy:
    """Load the JSON once and reuse it everywhere."""
    return SkillTaxonomy()
