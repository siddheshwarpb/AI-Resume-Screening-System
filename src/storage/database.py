"""Database models and sessions. SQLite for development; set DATABASE_URL for PostgreSQL."""

import logging
import os
from datetime import UTC, datetime
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from sqlalchemy import DateTime, ForeignKey, String, Text, UniqueConstraint, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship, sessionmaker
from sqlalchemy.pool import StaticPool


def normalize_database_url(url: str) -> str:
    """Convert postgres:// and postgresql:// (common on Neon/Render) to SQLAlchemy psycopg v3."""
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


load_dotenv()
PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SQLITE_PATH = PROJECT_ROOT / "resume_screening.db"
DATABASE_URL = normalize_database_url(os.getenv("DATABASE_URL") or f"sqlite:///{DEFAULT_SQLITE_PATH}")

logger = logging.getLogger(__name__)


def _now() -> datetime:
    return datetime.now(UTC)


class Base(DeclarativeBase):
    pass


class Job(Base):
    __tablename__ = "jobs"
    id: Mapped[int] = mapped_column(primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    role_title: Mapped[str] = mapped_column(String(300))
    jd_text: Mapped[str] = mapped_column(Text)
    requirements_json: Mapped[str] = mapped_column(Text)  # JobRequirements
    candidates: Mapped[list["Candidate"]] = relationship(back_populates="job", cascade="all, delete-orphan")
    runs: Mapped[list["ScreeningRun"]] = relationship(back_populates="job", cascade="all, delete-orphan")


class Candidate(Base):
    __tablename__ = "candidates"
    __table_args__ = (UniqueConstraint("job_id", "label"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id"), index=True)
    label: Mapped[str] = mapped_column(String(50))  # "Candidate #A101"
    status: Mapped[str] = mapped_column(String(20), default="New")
    profile_json: Mapped[str] = mapped_column(Text)  # CandidateProfile. Contains PII (contact).
    job: Mapped[Job] = relationship(back_populates="candidates")
    resumes: Mapped[list["Resume"]] = relationship(back_populates="candidate", cascade="all, delete-orphan")
    notes: Mapped[list["RecruiterNote"]] = relationship(cascade="all, delete-orphan")
    scores: Mapped[list["CandidateScore"]] = relationship(back_populates="candidate", cascade="all, delete-orphan")


class Resume(Base):
    __tablename__ = "resumes"
    # job_id is repeated here on purpose: the database itself then guarantees that
    # the same file can't be added to the same job twice.
    __table_args__ = (UniqueConstraint("job_id", "sha256"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id"), index=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id"), index=True)
    filename: Mapped[str] = mapped_column(String(500))
    sha256: Mapped[str] = mapped_column(String(64))
    safe_text: Mapped[str] = mapped_column(Text)  # PII-redacted. The original is never stored.
    candidate: Mapped[Candidate] = relationship(back_populates="resumes")


class ScreeningRun(Base):
    __tablename__ = "screening_runs"
    id: Mapped[int] = mapped_column(primary_key=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    requirements_json: Mapped[str] = mapped_column(Text)  # snapshot: the weights and rules USED
    job: Mapped[Job] = relationship(back_populates="runs")
    scores: Mapped[list["CandidateScore"]] = relationship(back_populates="run", cascade="all, delete-orphan")


class CandidateScore(Base):
    __tablename__ = "candidate_scores"
    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("screening_runs.id"), index=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id"), index=True)
    rank: Mapped[int]
    total_score: Mapped[float]
    fit_tier: Mapped[str] = mapped_column(String(40))
    breakdown_json: Mapped[str] = mapped_column(Text)  # MatchBreakdown
    explanation_json: Mapped[str] = mapped_column(Text)  # CandidateExplanation
    run: Mapped[ScreeningRun] = relationship(back_populates="scores")
    candidate: Mapped[Candidate] = relationship(back_populates="scores")


class RecruiterNote(Base):
    __tablename__ = "recruiter_notes"
    id: Mapped[int] = mapped_column(primary_key=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    author: Mapped[Optional[str]] = mapped_column(String(200))
    note: Mapped[str] = mapped_column(Text)


class CacheEntry(Base):
    __tablename__ = "cache_entries"
    kind: Mapped[str] = mapped_column(String(30), primary_key=True)  # "extraction" | "embedding"
    key: Mapped[str] = mapped_column(String(200), primary_key=True)
    value: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


def make_engine(url: Optional[str] = None):
    url = normalize_database_url(url or DATABASE_URL)
    kwargs: dict = {}
    if url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False}  # the API serves from several threads
        if url in ("sqlite://", "sqlite:///") or ":memory:" in url:
            kwargs["poolclass"] = StaticPool  # in-memory DB: share one connection
    else:
        kwargs["pool_pre_ping"] = True
        kwargs["pool_recycle"] = 300
    eng = create_engine(url, **kwargs)
    if eng.dialect.name == "sqlite":

        @event.listens_for(eng, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    return eng


engine = make_engine()
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


def run_migrations(url: Optional[str] = None) -> None:
    """Apply Alembic migrations up to head for the given database URL."""
    from alembic.config import Config

    from alembic import command

    cfg = Config(str(PROJECT_ROOT / "alembic.ini"))
    cfg.set_main_option("script_location", str(PROJECT_ROOT / "alembic"))
    if url:
        cfg.attributes["connection_url"] = url
    command.upgrade(cfg, "head")


def init_db(bind=None) -> None:
    """Ensure schema exists: create_all for SQLite dev/tests, Alembic migrations for Postgres."""
    target = bind or engine
    logger.info("database_init dialect=%s", target.dialect.name)
    if target.dialect.name == "sqlite":
        Base.metadata.create_all(target)
    else:
        run_migrations(target.url.render_as_string(hide_password=False))
