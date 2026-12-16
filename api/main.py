"""FastAPI entrypoint. Run from the project root with: uvicorn api.main:app --reload"""

import logging
import os
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

from api.deps import _configured_api_key, get_db
from api.routes import candidates, jobs
from src import service
from src.storage.database import init_db
from src.utils.logging_config import setup_logging

load_dotenv()
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    setup_logging(os.getenv("LOG_LEVEL", "INFO"))
    app_env = os.getenv("APP_ENV", "development").strip().lower()
    if app_env == "production" and not _configured_api_key():
        logger.error("API_KEY must be set when APP_ENV=production; refusing to start.")
        raise RuntimeError("API_KEY must be set when APP_ENV=production")
    init_db()
    if not _configured_api_key():
        logger.warning("API_KEY is not set: the API is open to anyone who can reach it.")
    yield


app = FastAPI(title="AI Resume Screening API", version="1.0.0", lifespan=lifespan)
app.include_router(jobs.router)
app.include_router(candidates.router)


@app.exception_handler(service.NotFound)
async def not_found_handler(_request, exc: service.NotFound):
    return JSONResponse(status_code=404, content={"detail": str(exc)})


@app.get("/health", tags=["ops"])
def health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        raise HTTPException(503, "Database unavailable")
    return {"status": "ok"}
