"""Structured JSON logging. Never log raw resume text or API keys."""
import json
import logging
import re
import sys
from datetime import datetime, timezone

# Attributes every LogRecord already has; anything else came from `extra={...}`.
_STANDARD_ATTRS = set(logging.LogRecord("", 0, "", 0, "", (), None).__dict__) | {
    "message", "asctime",
}
# Google API keys start with "AIza"; scrub them if one ever slips into a log.
_KEY_PATTERN = re.compile(r"AIza[0-9A-Za-z_\-]{20,}")

_configured = False


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "ts": datetime.fromtimestamp(record.created, tz=timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        for key, value in record.__dict__.items():
            if key not in _STANDARD_ATTRS:
                payload[key] = value
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return _KEY_PATTERN.sub("[REDACTED_KEY]", json.dumps(payload, default=str))


def setup_logging(level: str = "INFO") -> None:
    """Configure root logger once (Streamlit re-runs the script constantly)."""
    global _configured
    if _configured:
        return
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.addHandler(handler)
    root.setLevel(level.upper())
    _configured = True
