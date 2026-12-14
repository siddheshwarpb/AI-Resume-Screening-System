"""Result type shared by the whole ingestion layer."""
from dataclasses import dataclass, field
from typing import Literal

Status = Literal["success", "duplicate", "failed"]


@dataclass
class IngestResult:
    filename: str
    status: Status
    reason: str = ""            # why it failed / which file it duplicates
    doc_type: str = ""          # pdf | docx | txt | zip
    sha256: str = ""            # hash of the raw file bytes
    text: str = ""              # cleaned text (empty unless success)
    page_count: int | None = None
    ocr_pages: list[int] = field(default_factory=list)
    injection_flags: int = 0    # how many injection phrases were stripped
