"""Operations on jobs, resumes, screening runs and rankings. No FastAPI imports in this file."""

import json
import logging
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from src.explainability.explainer import CandidateExplanation
from src.extraction.jd_extractor import extract_job_requirements
from src.extraction.resume_extractor import compute_total_experience_years
from src.extraction.structured_llm import embed_texts
from src.pipeline import (
    MAX_WORKERS,
    IngestedFile,
    ProcessedResume,
    ingest_files,
    process_resume,
    rows_to_csv,
    screen,
)
from src.schemas.job import JobRequirements, KnockoutRule, ScoringWeights
from src.schemas.resume import CandidateProfile, ContactInfo
from src.schemas.scoring import EvidenceSnippet, FitTier, MatchBreakdown
from src.storage.cache import EMBEDDING_MODEL, cache_get, cache_set, cached_embedder, extraction_key
from src.storage.database import Candidate, CandidateScore, Job, RecruiterNote, Resume, ScreeningRun

logger = logging.getLogger(__name__)


class NotFound(Exception):
    pass


@dataclass
class Services:
    """Everything that talks to the outside world, in one place. Tests swap in fakes."""

    parse_jd: Callable[[str], JobRequirements] = extract_job_requirements
    ingest: Callable[[list[tuple[str, bytes]]], list[IngestedFile]] = ingest_files
    extract: Callable[[IngestedFile], ProcessedResume] = process_resume
    embed: Callable[[list[str]], list[list[float]]] = embed_texts
    embedding_model: str = EMBEDDING_MODEL


# ---------------------------------------------------------------- response models
class FailedFile(BaseModel):
    filename: str
    reason: str


class UploadReport(BaseModel):
    files_found: int = 0
    added: int = 0
    duplicates: int = 0
    injections_stripped: int = 0
    failed: list[FailedFile] = Field(default_factory=list)


class JobSummary(BaseModel):
    id: int
    role_title: str
    created_at: datetime
    candidate_count: int = 0
    latest_run_id: Optional[int] = None


class JobsListOut(BaseModel):
    total: int
    jobs: list[JobSummary]


class JobDetailOut(BaseModel):
    id: int
    role_title: str
    jd_text: str
    requirements: JobRequirements
    candidate_count: int = 0
    created_at: datetime


class ScreeningRunOut(BaseModel):
    id: int
    job_id: int
    created_at: datetime
    weights: ScoringWeights
    knockout_rules: list[KnockoutRule] = Field(default_factory=list)


class NoteOut(BaseModel):
    id: int
    candidate_id: int
    created_at: datetime
    author: Optional[str] = None
    note: str


class RankingRow(BaseModel):
    rank: int
    candidate_id: int
    label: str
    total_score: float
    fit_tier: FitTier
    breakdown: MatchBreakdown
    status: str
    total_experience_years: float = 0.0
    summary: str
    gaps: list[str]
    interview_questions: list[str]
    evidence: list[EvidenceSnippet]
    contact: Optional[ContactInfo] = None  # only when blind=false
    filename: Optional[str] = None  # only when blind=false


class RankingsOut(BaseModel):
    run_id: int
    job_id: int
    created_at: datetime
    blind: bool
    weights: ScoringWeights = Field(default_factory=ScoringWeights)
    knockout_rules: list[KnockoutRule] = Field(default_factory=list)
    rankings: list[RankingRow]


# ---------------------------------------------------------------- jobs
def get_job(db: Session, job_id: int) -> Job:
    job = db.get(Job, job_id)
    if job is None:
        raise NotFound(f"Job {job_id} not found")
    return job


def list_jobs(db: Session, limit: int = 20, offset: int = 0) -> JobsListOut:
    total = db.scalar(select(func.count()).select_from(Job)) or 0
    jobs = list(db.scalars(select(Job).order_by(Job.id.desc()).offset(offset).limit(limit)))
    if not jobs:
        return JobsListOut(total=total, jobs=[])

    job_ids = [j.id for j in jobs]
    cand_counts = dict(
        db.execute(
            select(Candidate.job_id, func.count(Candidate.id))
            .where(Candidate.job_id.in_(job_ids))
            .group_by(Candidate.job_id)
        ).all()
    )
    latest_runs = dict(
        db.execute(
            select(ScreeningRun.job_id, func.max(ScreeningRun.id))
            .where(ScreeningRun.job_id.in_(job_ids))
            .group_by(ScreeningRun.job_id)
        ).all()
    )
    items = [
        JobSummary(
            id=j.id,
            role_title=j.role_title,
            created_at=j.created_at,
            candidate_count=int(cand_counts.get(j.id, 0)),
            latest_run_id=latest_runs.get(j.id),
        )
        for j in jobs
    ]
    return JobsListOut(total=total, jobs=items)


def get_job_detail(db: Session, job_id: int) -> JobDetailOut:
    job = get_job(db, job_id)
    cand_count = db.scalar(select(func.count()).select_from(Candidate).where(Candidate.job_id == job_id)) or 0
    return JobDetailOut(
        id=job.id,
        role_title=job.role_title,
        jd_text=job.jd_text,
        requirements=JobRequirements.model_validate_json(job.requirements_json),
        candidate_count=int(cand_count),
        created_at=job.created_at,
    )


def list_runs(db: Session, job_id: int) -> list[ScreeningRunOut]:
    get_job(db, job_id)
    runs = list(db.scalars(select(ScreeningRun).where(ScreeningRun.job_id == job_id).order_by(ScreeningRun.id.desc())))
    out: list[ScreeningRunOut] = []
    for run in runs:
        reqs = JobRequirements.model_validate_json(run.requirements_json)
        out.append(
            ScreeningRunOut(
                id=run.id,
                job_id=run.job_id,
                created_at=run.created_at,
                weights=reqs.weights,
                knockout_rules=reqs.knockout_rules,
            )
        )
    return out


def create_job(db: Session, jd_text: str, svc: Services, requirements: Optional[JobRequirements] = None) -> Job:
    reqs = requirements or svc.parse_jd(jd_text)
    job = Job(role_title=reqs.role_title[:300], jd_text=jd_text, requirements_json=reqs.model_dump_json())
    db.add(job)
    db.commit()
    db.refresh(job)
    return job


# ---------------------------------------------------------------- resumes
def _pack(pr: ProcessedResume) -> str:
    return json.dumps({"profile": pr.profile.model_dump(mode="json"), "safe_text": pr.safe_text})


def _unpack(f: IngestedFile, raw: str) -> ProcessedResume:
    d = json.loads(raw)
    return ProcessedResume(f.filename, f.sha256, CandidateProfile.model_validate(d["profile"]), d["safe_text"])


def add_resumes(db: Session, job_id: int, files: list[tuple[str, bytes]], svc: Services) -> UploadReport:
    get_job(db, job_id)
    try:
        ingested = svc.ingest(files)
    except Exception as exc:
        raise ValueError(f"Could not read the uploaded files ({type(exc).__name__}).") from exc

    report = UploadReport(files_found=len(ingested))
    seen = set(db.scalars(select(Resume.sha256).where(Resume.job_id == job_id)))
    todo: list[IngestedFile] = []
    for f in ingested:
        if f.status == "failed":
            report.failed.append(FailedFile(filename=f.filename, reason=f.reason))
        elif f.status == "duplicate" or f.sha256 in seen:
            report.duplicates += 1
        else:
            seen.add(f.sha256)
            todo.append(f)

    # 1) reuse cached extractions  2) run Gemini only for the rest  3) store results
    results: dict[str, ProcessedResume] = {}
    pending: list[IngestedFile] = []
    for f in todo:
        raw = cache_get(db, "extraction", extraction_key(f.sha256))
        if raw:
            results[f.sha256] = _unpack(f, raw)
        else:
            pending.append(f)

    if pending:
        with ThreadPoolExecutor(max_workers=MAX_WORKERS) as pool:
            futures = {pool.submit(svc.extract, f): f for f in pending}
            for fut in as_completed(futures):  # this loop runs in the main thread
                f = futures[fut]  # so every database write stays single-threaded
                try:
                    pr = fut.result()
                except Exception as exc:
                    logger.warning("extraction failed: %s", type(exc).__name__)  # type only: no PII
                    report.failed.append(
                        FailedFile(filename=f.filename, reason=f"Extraction failed ({type(exc).__name__})")
                    )
                    continue
                results[f.sha256] = pr
                cache_set(db, "extraction", extraction_key(f.sha256), _pack(pr))

    count = db.scalar(select(func.count()).select_from(Candidate).where(Candidate.job_id == job_id)) or 0
    for f in todo:  # `todo` keeps upload order, so labels are predictable
        pr = results.get(f.sha256)
        if pr is None:
            continue
        cand = Candidate(job_id=job_id, label=f"Candidate #A{101 + count}", profile_json=pr.profile.model_dump_json())
        cand.resumes.append(Resume(job_id=job_id, filename=f.filename, sha256=f.sha256, safe_text=pr.safe_text))
        db.add(cand)
        count += 1
        report.added += 1
        if f.injection_flags > 0:
            report.injections_stripped += 1
    db.commit()
    return report


# ---------------------------------------------------------------- screening
def run_screening(
    db: Session,
    job_id: int,
    svc: Services,
    weights: Optional[ScoringWeights] = None,
    knockout_rules: Optional[list[KnockoutRule]] = None,
) -> ScreeningRun:
    job = get_job(db, job_id)
    reqs = JobRequirements.model_validate_json(job.requirements_json)
    override = {}
    if weights is not None:
        override["weights"] = weights
    if knockout_rules is not None:
        override["knockout_rules"] = knockout_rules
    if override:
        reqs = reqs.model_copy(update=override)  # applies to this run only

    candidates = list(
        db.scalars(
            select(Candidate)
            .where(Candidate.job_id == job_id)
            .options(selectinload(Candidate.resumes))
            .order_by(Candidate.id)
        )
    )
    if not candidates:
        raise ValueError("This job has no resumes yet. Upload resumes first.")

    processed: list[ProcessedResume] = []
    labels: dict[str, str] = {}
    by_label: dict[str, Candidate] = {}
    for c in candidates:
        resume = c.resumes[0]
        processed.append(
            ProcessedResume(
                resume.filename, resume.sha256, CandidateProfile.model_validate_json(c.profile_json), resume.safe_text
            )
        )
        labels[resume.sha256] = c.label
        by_label[c.label] = c

    embed = cached_embedder(db, svc.embed, svc.embedding_model)
    result = screen(reqs, job.jd_text, processed, embed_fn=embed, labels=labels)

    run = ScreeningRun(job_id=job_id, requirements_json=reqs.model_dump_json())
    for r in result.ranked:
        run.scores.append(
            CandidateScore(
                candidate_id=by_label[r.candidate_label].id,
                rank=r.rank,
                total_score=r.total_score,
                fit_tier=r.fit_tier.value,
                breakdown_json=r.breakdown.model_dump_json(),
                explanation_json=result.explanations[r.candidate_label].model_dump_json(),
            )
        )
    db.add(run)
    db.commit()
    db.refresh(run)
    return run


def get_rankings(db: Session, job_id: int, blind: bool = True, run_id: Optional[int] = None) -> RankingsOut:
    get_job(db, job_id)
    query = select(ScreeningRun).where(ScreeningRun.job_id == job_id)
    query = query.where(ScreeningRun.id == run_id) if run_id else query.order_by(ScreeningRun.id.desc())
    run = db.scalars(query.limit(1)).first()
    if run is None:
        raise NotFound("No screening run yet for this job. Call POST /jobs/{id}/screen first.")

    run_reqs = JobRequirements.model_validate_json(run.requirements_json)
    rows: list[RankingRow] = []
    for s in sorted(run.scores, key=lambda s: s.rank):
        cand = s.candidate
        prof = CandidateProfile.model_validate_json(cand.profile_json)
        years = compute_total_experience_years(prof.experience) if prof.experience else prof.total_experience_years
        ex = CandidateExplanation.model_validate_json(s.explanation_json)
        row = RankingRow(
            rank=s.rank,
            candidate_id=cand.id,
            label=cand.label,
            total_score=s.total_score,
            fit_tier=FitTier(s.fit_tier),
            breakdown=MatchBreakdown.model_validate_json(s.breakdown_json),
            status=cand.status,
            total_experience_years=years,
            summary=ex.summary,
            gaps=ex.gaps,
            interview_questions=ex.interview_questions,
            evidence=ex.evidence,
        )
        if not blind:
            row.contact = prof.contact
            row.filename = cand.resumes[0].filename
        rows.append(row)
    return RankingsOut(
        run_id=run.id,
        job_id=job_id,
        created_at=run.created_at,
        blind=blind,
        weights=run_reqs.weights,
        knockout_rules=run_reqs.knockout_rules,
        rankings=rows,
    )


def export_rankings_csv(db: Session, job_id: int, blind: bool = True, run_id: Optional[int] = None) -> str:
    data = get_rankings(db, job_id, blind=blind, run_id=run_id)
    rows: list[dict] = []
    for r in data.rankings:
        b = r.breakdown
        name = r.label if blind else ((r.contact.full_name if r.contact else None) or r.label)
        row: dict = {
            "ID": r.label,
            "Candidate": name,
            "Score": r.total_score,
            "Tier": r.fit_tier.value,
            "Skills": b.s_skills,
            "Semantic": b.s_semantic if b.semantic_available else None,
            "Lexical": b.s_lexical,
            "Experience": b.s_experience,
            "Education": b.s_education,
            "Years": r.total_experience_years,
            "Status": r.status,
            "Flags": "; ".join(b.knockout_flags),
        }
        if not blind:
            row["File"] = r.filename or ""
        rows.append(row)
    return rows_to_csv(rows)


def set_status(db: Session, candidate_id: int, status: str) -> Candidate:
    cand = db.get(Candidate, candidate_id)
    if cand is None:
        raise NotFound(f"Candidate {candidate_id} not found")
    cand.status = status
    db.commit()
    return cand


def delete_job(db: Session, job_id: int) -> None:
    job = get_job(db, job_id)
    db.delete(job)
    db.commit()
    logger.info("job_deleted", extra={"job_id": job_id})


def delete_candidate(db: Session, candidate_id: int) -> None:
    cand = db.get(Candidate, candidate_id)
    if cand is None:
        raise NotFound(f"Candidate {candidate_id} not found")
    db.delete(cand)
    db.commit()
    logger.info("candidate_deleted", extra={"candidate_id": candidate_id})


def list_notes(db: Session, candidate_id: int) -> list[NoteOut]:
    cand = db.get(Candidate, candidate_id)
    if cand is None:
        raise NotFound(f"Candidate {candidate_id} not found")
    notes = list(
        db.scalars(
            select(RecruiterNote).where(RecruiterNote.candidate_id == candidate_id).order_by(RecruiterNote.id.desc())
        )
    )
    return [
        NoteOut(id=n.id, candidate_id=n.candidate_id, created_at=n.created_at, author=n.author, note=n.note)
        for n in notes
    ]


def add_note(db: Session, candidate_id: int, note: str, author: Optional[str] = None) -> NoteOut:
    cand = db.get(Candidate, candidate_id)
    if cand is None:
        raise NotFound(f"Candidate {candidate_id} not found")
    item = RecruiterNote(candidate_id=candidate_id, author=author, note=note)
    db.add(item)
    db.commit()
    db.refresh(item)
    return NoteOut(
        id=item.id, candidate_id=item.candidate_id, created_at=item.created_at, author=item.author, note=item.note
    )
