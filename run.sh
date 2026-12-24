#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

API_PORT="${API_PORT:-8000}"
UI_PORT="${UI_PORT:-8501}"

if [[ ! -x "$ROOT_DIR/venv/bin/uvicorn" || ! -x "$ROOT_DIR/venv/bin/streamlit" ]]; then
  echo "Error: venv not found or missing uvicorn/streamlit in $ROOT_DIR/venv" >&2
  exit 1
fi

"$ROOT_DIR/venv/bin/uvicorn" api.main:app --host 127.0.0.1 --port "$API_PORT" &
API_PID=$!

cleanup() {
  if kill -0 "$API_PID" 2>/dev/null; then
    kill "$API_PID" 2>/dev/null || true
    wait "$API_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

echo "FastAPI docs: http://127.0.0.1:${API_PORT}/docs"
echo "Streamlit UI: http://localhost:${UI_PORT}"
echo "Press Ctrl+C to stop both services."

"$ROOT_DIR/venv/bin/streamlit" run "$ROOT_DIR/app.py" --server.port "$UI_PORT"
