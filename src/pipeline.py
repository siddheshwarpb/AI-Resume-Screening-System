"""Glue between ingestion, extraction, scoring and the UI. No Streamlit imports here,
so every function in this file can be unit-tested."""

import csv
import hashlib
import io
import logging
import re
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from datetime import date
from typing import Optional

from src.config import get_settings
from src.explainability.explainer import CandidateExplanation, explain_candidate
from src.extraction.resume_extractor import EMAIL_RE, extract_resume
from src.extraction.skill_taxonomy import get_taxonomy
from src.extraction.structured_llm import embed_texts
from src.ingestion.router import OcrFn
from src.ingestion.router import ingest_files as _router_ingest_files
from src.schemas.job import JobRequirements, ScoringWeights, SkillRequirement
from src.schemas.resume import CandidateProfile, ContactInfo
from src.schemas.scoring import MatchBreakdown, RankedCandidate
from src.scoring.aggregator import CandidateInput, score_batch

logger = logging.getLogger(__name__)

STATUS_OPTIONS = ["New", "Shortlisted", "Hold", "Rejected"]
MAX_WORKERS = 4  # parallel Gemini extractions; tenacity (Phase 3) handles rate limits

_ROUTER_STATUS_MAP = {
    "ok": "success",
    "success": "success",
    "duplicate": "duplicate",
    "failed": "failed",
}


# ================================================================ 1. ingestion adapter
@dataclass
class IngestedFile:
    filename: str
    status: str  # "success" | "duplicate" | "failed"
    text: str = ""  # sanitized text (success only)
    sha256: str = ""
    reason: str = ""  # why it failed / which file it duplicates
    injection_flags: int = 0

    def __post_init__(self):
        if self.text and not self.sha256:
            self.sha256 = hashlib.sha256(self.text.encode("utf-8")).hexdigest()


def ingest_files(
    files: list[tuple[str, bytes]],
    ocr_fn: Optional[OcrFn] = None,
) -> list[IngestedFile]:
    """Adapt src.ingestion.router.ingest_files into pipeline IngestedFile items.

    Input : [(filename, raw_bytes), ...] from the UI or API (PDF/DOCX/TXT/ZIP).
    Output: one IngestedFile per file found (ZIPs expand into several), with status
            "success" (+ text, sha256), "duplicate", or "failed" (+ reason).
    """
    if not files:
        return []

    settings = get_settings()
    raw_results = _router_ingest_files(files, settings, ocr_fn=ocr_fn)

    adapted: list[IngestedFile] = []
    for res in raw_results:
        mapped_status = _ROUTER_STATUS_MAP.get(res.status, "failed")
        adapted.append(
            IngestedFile(
                filename=res.filename,
                status=mapped_status,
                text=res.text if mapped_status == "success" else "",
                sha256=res.sha256,
                reason=res.reason,
                injection_flags=res.injection_flags,
            )
        )
    return adapted


# ================================================================ 2. PII handling
def redact_pii(text: str, contact: ContactInfo) -> str:
    """Mask name, email, phone and links. Run BEFORE scoring so PII never reaches a scorer.
    (If you prefer, swap this for the redactor you built in Phase 2's sanitizer.py.)"""
    out = EMAIL_RE.sub("[EMAIL]", text)
    for value, tag in [(contact.phone, "[PHONE]"), *[(link, "[LINK]") for link in contact.links]]:
        if value:
            out = re.sub(re.escape(value), tag, out, flags=re.IGNORECASE)
    if contact.full_name and len(contact.full_name.strip()) >= 4:
        out = re.sub(r"\b" + re.escape(contact.full_name.strip()) + r"\b", "[NAME]", out, flags=re.IGNORECASE)
    return out


def _blind_copy(profile: CandidateProfile, label: str) -> CandidateProfile:
    """Anonymous profile: contact replaced by the label, graduation years removed (age proxy)."""
    p = profile.anonymized(label)
    p.education = [e.model_copy(update={"graduation_year": None}) for e in p.education]
    return p


# ================================================================ 3. extraction
@dataclass
class ProcessedResume:
    filename: str
    sha256: str
    profile: CandidateProfile  # still holds real contact info; never passed to scoring
    safe_text: str  # PII-redacted text: what scoring and evidence use


def process_resume(f: IngestedFile, today: Optional[date] = None) -> ProcessedResume:
    profile = extract_resume(f.text, today=today)
    return ProcessedResume(f.filename, f.sha256, profile, redact_pii(f.text, profile.contact))


def extract_all(
    files: list[IngestedFile], cache: dict[str, ProcessedResume], on_progress: Callable[[int, int, str], None]
) -> list[tuple[str, str]]:
    """Extract profiles in parallel. Results go into `cache` (keyed by file hash, so re-screening
    the same files never calls Gemini again). Returns [(filename, reason)] for failures."""
    todo = [f for f in files if f.sha256 not in cache]
    failures: list[tuple[str, str]] = []
    if not todo:
        return failures
    with ThreadPoolExecutor(max_workers=MAX_WORKERS) as pool:
        futures = {pool.submit(process_resume, f): f for f in todo}
        for done, fut in enumerate(as_completed(futures), start=1):
            f = futures[fut]
            try:
                cache[f.sha256] = fut.result()
            except Exception as exc:  # one bad resume must never stop the batch
                logger.warning("extraction failed: %s", type(exc).__name__)  # type only: no PII
                failures.append((f.filename, f"Extraction failed ({type(exc).__name__})"))
            on_progress(done, len(todo), f.filename)
    return failures


# ================================================================ 4. screening
@dataclass
class ScreeningResult:
    job: JobRequirements
    ranked: list[RankedCandidate]
    explanations: dict[str, CandidateExplanation]  # keyed by anonymous label
    identities: dict[str, ContactInfo]  # label -> real contact (display only)
    filenames: dict[str, str]  # label -> original filename


def screen(
    job: JobRequirements,
    jd_text: str,
    processed: list[ProcessedResume],
    embed_fn=embed_texts,
    today: Optional[date] = None,
    labels: Optional[dict[str, str]] = None,
) -> ScreeningResult:
    effective_today = today or date.today()
    ordered = sorted(processed, key=lambda p: p.filename)  # stable labels between runs
    inputs: list[CandidateInput] = []
    identities: dict[str, ContactInfo] = {}
    filenames: dict[str, str] = {}
    for i, p in enumerate(ordered):
        label = (labels or {}).get(p.sha256) or f"Candidate #A{101 + i}"
        inputs.append(CandidateInput(p.filename, label, _blind_copy(p.profile, label), p.safe_text))
        identities[label] = p.profile.contact
        filenames[label] = p.filename

    ranked = score_batch(job, jd_text, inputs, embed_fn=embed_fn, today=effective_today)
    text_by_label = {c.label: c.resume_text for c in inputs}
    explanations = {
        r.candidate_label: explain_candidate(
            job, r.profile, text_by_label[r.candidate_label], r.breakdown, effective_today
        )
        for r in ranked
    }
    return ScreeningResult(job, ranked, explanations, identities, filenames)


def display_name(result: ScreeningResult, label: str, blind: bool) -> str:
    if blind:
        return label
    return result.identities[label].full_name or label


# ================================================================ 5. job-setup helpers
def parse_skill_lines(must_text: str, nice_text: str) -> tuple[list[SkillRequirement], list[SkillRequirement]]:
    """Text boxes (one skill per line) -> normalized, de-duplicated requirement lists."""

    def normalize(text: str) -> list[SkillRequirement]:
        reqs = [SkillRequirement(name=ln.strip()) for ln in text.splitlines() if ln.strip()]
        get_taxonomy().apply_to(reqs)
        seen: set[str] = set()
        unique = []
        for r in reqs:
            key = (r.canonical_name or r.name).lower()
            if key not in seen:
                seen.add(key)
                unique.append(r)
        return unique

    must = normalize(must_text)
    must_keys = {(r.canonical_name or r.name).lower() for r in must}
    nice = [r for r in normalize(nice_text) if (r.canonical_name or r.name).lower() not in must_keys]
    return must, nice


# ================================================================ 6. views and exports
def weighted_contributions(w: ScoringWeights, b: MatchBreakdown) -> dict[str, float]:
    """Points each signal contributed to the total (they add up to total_score).
    An unavailable signal is dropped and the rest rescaled, exactly as in the aggregator."""
    parts = {
        "Skills": (w.w1, b.s_skills),
        "Semantic": (w.w2, b.s_semantic if b.semantic_available else None),
        "Lexical": (w.w3, b.s_lexical),
        "Experience": (w.w4, b.s_experience),
        "Education": (w.w5, b.s_education),
    }
    active = {k: (wt, s) for k, (wt, s) in parts.items() if s is not None}
    wsum = sum(wt for wt, _ in active.values())
    if wsum <= 0:
        return {}
    return {k: round(wt * s / wsum, 2) for k, (wt, s) in active.items()}


def leaderboard_rows(result: ScreeningResult, statuses: dict[str, str], blind: bool) -> list[dict]:
    rows = []
    for r in result.ranked:
        b = r.breakdown
        row = {
            "ID": r.candidate_label,
            "Candidate": display_name(result, r.candidate_label, blind),
            "Score": r.total_score,
            "Tier": r.fit_tier.value,
            "Skills": b.s_skills,
            "Semantic": b.s_semantic if b.semantic_available else None,
            "Lexical": b.s_lexical,
            "Experience": b.s_experience,
            "Education": b.s_education,
            "Years": r.profile.total_experience_years,
            "Status": statuses.get(r.candidate_label, "New"),
            "Flags": "; ".join(b.knockout_flags),
        }
        if not blind:  # a filename often contains the candidate's name
            row["File"] = result.filenames[r.candidate_label]
        rows.append(row)
    return rows


def csv_safe(value):
    """Stop spreadsheet formula injection: a cell starting with = + - @ would run as a formula."""
    if isinstance(value, str) and value[:1] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + value
    return value


def rows_to_csv(rows: list[dict]) -> str:
    if not rows:
        return ""
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=list(rows[0].keys()))
    writer.writeheader()
    for row in rows:
        writer.writerow({k: csv_safe(v) for k, v in row.items()})
    return buf.getvalue()


def hiring_summary_md(
    result: ScreeningResult, statuses: dict[str, str], blind: bool, only_status: str = "Shortlisted"
) -> str:
    lines = [f"# Hiring summary: {result.job.role_title}", ""]
    if blind:
        lines += ["_Blind Screening Mode: names and contact details are hidden._", ""]
    chosen = [r for r in result.ranked if statuses.get(r.candidate_label, "New") == only_status]
    if not chosen:
        return "\n".join(lines + [f"No candidates are marked {only_status}."])
    for r in chosen:
        ex = result.explanations[r.candidate_label]
        name = display_name(result, r.candidate_label, blind)
        lines += [f"## #{r.rank} {name}: {r.total_score:.1f} ({r.fit_tier.value})", "", ex.summary, ""]
        if r.breakdown.matched_skills:
            lines.append("**Matched skills:** " + ", ".join(r.breakdown.matched_skills))
        if r.breakdown.missing_skills:
            lines.append("**Missing skills:** " + ", ".join(r.breakdown.missing_skills))
        if ex.interview_questions:
            lines += ["", "**Suggested interview questions:**"]
            lines += [f"{i}. {q}" for i, q in enumerate(ex.interview_questions, start=1)]
        lines.append("")
    return "\n".join(lines)
