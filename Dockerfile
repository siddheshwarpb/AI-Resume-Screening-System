FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install --no-input --timeout=180 --retries=10 --upgrade pip && \
    pip install --no-input --timeout=180 --retries=10 --prefer-binary -r requirements.txt

COPY alembic.ini .
COPY alembic ./alembic
COPY api ./api
COPY data ./data
COPY src ./src
COPY app.py .

RUN useradd --create-home --shell /bin/bash appuser \
    && chown -R appuser:appuser /app

USER appuser

EXPOSE 8000 8501

CMD ["sh", "-c", "uvicorn api.main:app --host 0.0.0.0 --port ${PORT:-8000}"]