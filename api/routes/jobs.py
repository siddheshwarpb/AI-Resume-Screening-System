"""Job, resume-upload, screening and ranking endpoints."""

import logging

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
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
def rankings(job_id: int, blind: bool = True, db: Session = Depends(get_db)):
    return service.get_rankings(db, job_id, blind=blind)


@router.delete("/{job_id}", status_code=204)
def delete_job(job_id: int, db: Session = Depends(get_db)):
    service.delete_job(db, job_id)
