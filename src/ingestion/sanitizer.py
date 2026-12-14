"""Text cleanup, prompt-injection stripping, and reversible PII redaction."""
import re
import unicodedata
from dataclasses import dataclass, field

# ---------- normalization ----------
_INVISIBLE = re.compile("[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\u00ad]")
_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def normalize_text(text: str) -> str:
    text = unicodedata.normalize("NFKC", text)   # e.g. ligature "ﬁ" -> "fi"
    text = _INVISIBLE.sub("", text)
    text = _CONTROL.sub("", text)
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r" ?\n ?", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


# ---------- prompt-injection stripping ----------
_INJECTION_PATTERNS = [
    re.compile(p, re.IGNORECASE)
    for p in [
        r"(?:ignore|disregard|forget|override)\s+(?:all\s+|any\s+)?(?:the\s+|your\s+)?"
        r"(?:previous|prior|above|earlier|preceding)\s+"
        r"(?:instructions?|prompts?|rules?|context)[^.\n]*",
        r"(?:ignore|disregard)\s+(?:the\s+)?(?:job description|scoring|rubric|criteria)[^.\n]*",
        r"you\s+are\s+now\s+(?:a|an|the)\s[^.\n]*",
        r"(?:new|updated)\s+instructions?\s*:[^\n]*",
        r"(?:rank|rate|score|mark|recommend)\s+this\s+(?:candidate|resume|applicant)"
        r"[^.\n]*(?:first|highest|top|perfect|100|best|hire)[^.\n]*",
        r"give\s+(?:this\s+)?(?:candidate|resume|applicant)\s+(?:a\s+)?"
        r"(?:perfect|full|maximum|100)[^.\n]*",
        r"</?\s*(?:system|assistant|user|instructions?)\s*>",
        r"\[/?(?:INST|SYS)\]",
        r"<\|[^|>]*\|>",
    ]
]


def strip_prompt_injection(text: str) -> tuple[str, int]:
    """Remove known injection phrases. Returns (clean_text, number_removed)."""
    removed = 0
    for pattern in _INJECTION_PATTERNS:
        text, n = pattern.subn(" ", text)
        removed += n
    return text, removed


@dataclass
class SanitizeResult:
    text: str
    injection_flags: int


def sanitize_text(raw: str) -> SanitizeResult:
    text = normalize_text(raw)
    text, flags = strip_prompt_injection(text)
    return SanitizeResult(text=normalize_text(text), injection_flags=flags)


# ---------- PII redaction (Blind Screening) ----------
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_URL = re.compile(
    r"(?:https?://|www\.)\S+|\b(?:linkedin|github|gitlab|behance|medium)\.com/\S+",
    re.IGNORECASE,
)
_PHONE_CANDIDATE = re.compile(r"\+?\d[\d ().-]{8,}\d")
_ADDRESS = re.compile(
    r"\b\d{1,5}[A-Za-z]?,?\s+(?:[A-Za-z0-9.']+\s+){0,3}"
    r"(?:Street|St|Road|Rd|Avenue|Ave|Lane|Ln|Boulevard|Blvd|Drive|Dr|Marg|Nagar)\b\.?",
    re.IGNORECASE,
)
# graduation-year / age proxies that can reveal age
_AGE_PROXY = re.compile(
    r"\b(?:class\s+of|batch\s+of|graduat\w*(?:\s+in)?|born(?:\s+in)?|dob|"
    r"date\s+of\s+birth|age)\s*[:\-]?\s*(?:[A-Za-z]{3,9}\.?\s+)?"
    r"(?:\d{1,2}[/-]\d{1,2}[/-])?(?:19|20)?\d{2}\b",
    re.IGNORECASE,
)
_NAME_LINE = re.compile(r"[A-Za-z][A-Za-z.'-]+(?:\s+[A-Za-z][A-Za-z.'-]+){1,3}")
_NOT_NAMES = {"resume", "curriculum", "vitae", "cv", "profile", "summary"}


@dataclass
class RedactionResult:
    text: str
    mapping: dict[str, str] = field(default_factory=dict)  # placeholder -> original


def _guess_name(text: str) -> str | None:
    first = next((ln.strip() for ln in text.splitlines() if ln.strip()), "")
    if len(first) > 40 or not _NAME_LINE.fullmatch(first):
        return None
    words = first.split()
    if any(w.lower() in _NOT_NAMES for w in words):
        return None
    if all(w.istitle() or w.isupper() for w in words):
        return first
    return None


def redact_pii(text: str, names: tuple[str, ...] = ()) -> RedactionResult:
    mapping: dict[str, str] = {}
    counters: dict[str, int] = {}

    def replacer(kind: str, validator=None):
        def _sub(match: re.Match) -> str:
            original = match.group(0)
            if validator and not validator(original):
                return original
            counters[kind] = counters.get(kind, 0) + 1
            placeholder = f"[{kind}_{counters[kind]}]"
            mapping[placeholder] = original
            return placeholder
        return _sub

    all_names = list(names)
    guessed = None if names else _guess_name(text)
    if guessed:
        all_names.append(guessed)

    text = _EMAIL.sub(replacer("EMAIL"), text)
    text = _URL.sub(replacer("URL"), text)
    # A phone number has 10-13 digits; date ranges like "2019 - 2021" have 8.
    text = _PHONE_CANDIDATE.sub(
        replacer("PHONE", lambda s: 10 <= sum(c.isdigit() for c in s) <= 13), text
    )
    text = _ADDRESS.sub(replacer("ADDRESS"), text)
    text = _AGE_PROXY.sub(replacer("AGE_INFO"), text)
    for name in all_names:
        text = re.sub(re.escape(name), replacer("NAME"), text, flags=re.IGNORECASE)
    return RedactionResult(text=text, mapping=mapping)


def restore_pii(text: str, mapping: dict[str, str]) -> str:
    for placeholder, original in mapping.items():
        text = text.replace(placeholder, original)
    return text
