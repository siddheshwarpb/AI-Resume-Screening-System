"""Candidate endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from api.deps import get_db, require_api_key
from api.schemas import StatusOut, StatusUpdate
from src import service

router = APIRouter(prefix="/candidates", tags=["candidates"], dependencies=[Depends(require_api_key)])


@router.patch("/{candidate_id}/status", response_model=StatusOut)
def update_status(candidate_id: int, body: StatusUpdate, db: Session = Depends(get_db)):
    cand = service.set_status(db, candidate_id, body.status)
    return StatusOut(candidate_id=cand.id, label=cand.label, status=cand.status)


@router.delete("/{candidate_id}", status_code=204)
def delete_candidate(candidate_id: int, db: Session = Depends(get_db)):
    service.delete_candidate(db, candidate_id)
