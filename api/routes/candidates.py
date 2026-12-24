"""Candidate endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from api.deps import get_db, require_api_key
from api.schemas import NoteCreate, StatusOut, StatusUpdate
from src import service

router = APIRouter(prefix="/candidates", tags=["candidates"], dependencies=[Depends(require_api_key)])


@router.patch("/{candidate_id}/status", response_model=StatusOut)
def update_status(candidate_id: int, body: StatusUpdate, db: Session = Depends(get_db)):
    cand = service.set_status(db, candidate_id, body.status)
    return StatusOut(candidate_id=cand.id, label=cand.label, status=cand.status)


@router.delete("/{candidate_id}", status_code=204)
def delete_candidate(candidate_id: int, db: Session = Depends(get_db)):
    service.delete_candidate(db, candidate_id)


@router.get("/{candidate_id}/notes", response_model=list[service.NoteOut])
def list_notes(candidate_id: int, db: Session = Depends(get_db)):
    return service.list_notes(db, candidate_id)


@router.post("/{candidate_id}/notes", response_model=service.NoteOut, status_code=201)
def add_note(candidate_id: int, body: NoteCreate, db: Session = Depends(get_db)):
    return service.add_note(db, candidate_id, body.note, body.author)
