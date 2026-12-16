"""FastAPI entrypoint. Run from the project root with: uvicorn api.main:app --reload"""

import logging
import os
import time
import uuid
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

from api.deps import _configured_api_key, get_db
from api.routes import candidates, jobs
from src import service
from src.storage.database import init_db
from src.utils.logging_config import reset_request_id, set_request_id, setup_logging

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


@app.middleware("http")
async def request_id_middleware(request: Request, call_next):
    req_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    token = set_request_id(req_id)
    start = time.perf_counter()
    try:
        response = await call_next(request)
    finally:
        reset_request_id(token)
    elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
    logger.info(
        "http_request",
        extra={
            "request_id": req_id,
            "method": request.method,
            "path": request.url.path,
            "status_code": response.status_code,
            "elapsed_ms": elapsed_ms,
        },
    )
    response.headers["X-Request-ID"] = req_id
    return response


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
