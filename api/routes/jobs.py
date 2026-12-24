"""Job, resume-upload, screening and ranking endpoints."""

import logging
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile
from sqlalchemy.orm import Session

from api.deps import get_db, get_services, require_api_key
from api.schemas import JobCreate, JobOut, ScreenRequest
from src import service
from src.extraction.structured_llm import _setting
from src.schemas.job import JobRequirements
from src.service import Services

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/jobs", tags=["jobs"], dependencies=[Depends(require_api_key)])


def _limit(name: str, default: int) -> int:
    """Read MAX_FILE_SIZE_MB / MAX_BATCH_FILES from your Phase 1 config, with a safe default."""
    try:
        return int(_setting(name))
    except Exception:
        return default


@router.get("", response_model=service.JobsListOut)
def list_jobs(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    return service.list_jobs(db, limit=limit, offset=offset)


@router.get("/{job_id}", response_model=service.JobDetailOut)
def get_job(job_id: int, db: Session = Depends(get_db)):
    return service.get_job_detail(db, job_id)


@router.get("/{job_id}/runs", response_model=list[service.ScreeningRunOut])
def list_runs(job_id: int, db: Session = Depends(get_db)):
    return service.list_runs(db, job_id)


@router.post("", response_model=JobOut, status_code=201)
def create_job(body: JobCreate, db: Session = Depends(get_db), svc: Services = Depends(get_services)):
    try:
        job = service.create_job(db, body.jd_text, svc, body.requirements)
    except Exception as exc:
        logger.warning("job parsing failed: %s", type(exc).__name__)
        raise HTTPException(502, "The language-model service failed while parsing the job description.")
    return JobOut(
        id=job.id, role_title=job.role_title, requirements=JobRequirements.model_validate_json(job.requirements_json)
    )


@router.post("/{job_id}/resumes", response_model=service.UploadReport)
def upload_resumes(
    job_id: int,
    files: list[UploadFile] = File(...),
    db: Session = Depends(get_db),
    svc: Services = Depends(get_services),
):
    service.get_job(db, job_id)  # 404 before reading any upload
    max_files = _limit("MAX_BATCH_FILES", 50)
    max_bytes = _limit("MAX_FILE_SIZE_MB", 10) * 1024 * 1024
    if len(files) > max_files:
        raise HTTPException(413, f"Too many files: the limit is {max_files} per request.")
    payload: list[tuple[str, bytes]] = []
    for f in files:
        data = f.file.read(max_bytes + 1)  # never read more than the limit
        if len(data) > max_bytes:
            raise HTTPException(413, f"{f.filename} is larger than {max_bytes // (1024 * 1024)} MB.")
        payload.append((f.filename or "unnamed", data))
    try:
        return service.add_resumes(db, job_id, payload, svc)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.post("/{job_id}/screen", response_model=service.RankingsOut)
def screen_job(
    job_id: int,
    body: ScreenRequest | None = None,
    blind: bool = True,
    db: Session = Depends(get_db),
    svc: Services = Depends(get_services),
):
    body = body or ScreenRequest()
    try:
        run = service.run_screening(db, job_id, svc, body.weights, body.knockout_rules)
    except ValueError as exc:
        raise HTTPException(409, str(exc))
    return service.get_rankings(db, job_id, blind=blind, run_id=run.id)


@router.get("/{job_id}/rankings", response_model=service.RankingsOut)
def rankings(
    job_id: int,
    blind: bool = True,
    run_id: Optional[int] = Query(default=None, ge=1),
    db: Session = Depends(get_db),
):
    return service.get_rankings(db, job_id, blind=blind, run_id=run_id)


@router.get("/{job_id}/rankings.csv")
def rankings_csv(
    job_id: int,
    blind: bool = True,
    run_id: Optional[int] = Query(default=None, ge=1),
    db: Session = Depends(get_db),
):
    csv_text = service.export_rankings_csv(db, job_id, blind=blind, run_id=run_id)
    return Response(
        content=csv_text,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="job_{job_id}_rankings.csv"'},
    )


@router.delete("/{job_id}", status_code=204)
def delete_job(job_id: int, db: Session = Depends(get_db)):
    service.delete_job(db, job_id)
