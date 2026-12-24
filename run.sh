#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

API_PORT="${API_PORT:-8000}"
WEB_PORT="${WEB_PORT:-5173}"
UI_PORT="${UI_PORT:-8501}"
WITH_STREAMLIT="${WITH_STREAMLIT:-0}"

if [[ ! -x "$ROOT_DIR/venv/bin/uvicorn" ]]; then
  echo "Error: venv/bin/uvicorn not found in $ROOT_DIR/venv" >&2
  exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "Error: npm not found in PATH (Node.js 20+ required for React UI in web/)" >&2
  exit 1
fi

if [[ ! -d "$ROOT_DIR/web/node_modules" ]]; then
  echo "Installing React UI dependencies in web/..."
  (cd "$ROOT_DIR/web" && npm install)
fi

API_PID=""
ST_PID=""

cleanup() {
  for pid in "$ST_PID" "$API_PID"; do
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
      wait "$pid" 2>/dev/null || true
    fi
  done
}
trap cleanup EXIT INT TERM

"$ROOT_DIR/venv/bin/uvicorn" api.main:app --host 127.0.0.1 --port "$API_PORT" &
API_PID=$!

if [[ "$WITH_STREAMLIT" == "1" ]]; then
  if [[ ! -x "$ROOT_DIR/venv/bin/streamlit" ]]; then
    echo "Error: WITH_STREAMLIT=1 set, but venv/bin/streamlit not found" >&2
    exit 1
  fi
  "$ROOT_DIR/venv/bin/streamlit" run "$ROOT_DIR/app.py" --server.port "$UI_PORT" &
  ST_PID=$!
fi

echo "----------------------------------------"
echo "React Web UI:         http://127.0.0.1:${WEB_PORT}"
echo "Recruiter Workspace:  http://127.0.0.1:${WEB_PORT}/app"
echo "FastAPI Docs:         http://127.0.0.1:${API_PORT}/docs"
if [[ "$WITH_STREAMLIT" == "1" ]]; then
  echo "Legacy Streamlit UI:  http://localhost:${UI_PORT}"
fi
echo "Press Ctrl+C to stop all services."
echo "----------------------------------------"

cd "$ROOT_DIR/web"
VITE_DEV_API_PROXY="http://127.0.0.1:${API_PORT}" npm run dev -- --host 127.0.0.1 --port "$WEB_PORT"
