"""Detect file types, unpack ZIPs safely, dedupe, and return per-file results."""

import hashlib
import io
import logging
from pathlib import PurePosixPath
import re
import zipfile

from src.config import Settings
from src.ingestion.docx_parser import DocxParseError, parse_docx
from src.ingestion.models import IngestResult
from src.ingestion.pdf_parser import (
    OcrFn,
    PasswordProtectedError,
    PDFParseError,
    parse_pdf,
)
from src.ingestion.sanitizer import sanitize_text

logger = logging.getLogger(__name__)

MAX_ZIP_TOTAL_MB = 200  # total uncompressed bytes allowed per archive
MAX_COMPRESSION_RATIO = 100  # file_size / compressed_size above this = suspicious
MIN_TEXT_CHARS = 50  # less than this = effectively empty


def detect_type(filename: str, data: bytes) -> str:
    ext = PurePosixPath(filename.replace("\\", "/")).suffix.lower()
    if b"%PDF" in data[:1024]:
        return "pdf"
    if data.startswith(b"PK\x03\x04"):
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as zf:
                names = zf.namelist()
        except zipfile.BadZipFile:
            return "unknown"
        return "docx" if "word/document.xml" in names else "zip"
    if ext == ".txt" and b"\x00" not in data[:4096]:
        return "txt"
    return "unknown"


def _decode_text(data: bytes) -> str:
    for encoding in ("utf-8-sig", "cp1252"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    return data.decode("latin-1", errors="replace")


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _fail(name: str, reason: str, doc_type: str = "", sha: str = "") -> IngestResult:
    return IngestResult(
        filename=name,
        status="failed",
        reason=reason,
        doc_type=doc_type,
        sha256=sha,
    )


def _expand_zip(zip_name: str, data: bytes, settings: Settings):
    """Return (files, problems) from a ZIP, fully in memory and size-guarded."""
    files: list[tuple[str, bytes]] = []
    problems: list[IngestResult] = []
    max_bytes = settings.max_file_size_mb * 1024 * 1024
    budget = MAX_ZIP_TOTAL_MB * 1024 * 1024

    try:
        zf = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        return [], [_fail(zip_name, "Corrupt ZIP archive", "zip")]

    with zf:
        infos = [i for i in zf.infolist() if not i.is_dir()]
        if len(infos) > settings.max_batch_files:
            return [], [
                _fail(
                    zip_name,
                    f"ZIP contains {len(infos)} files (limit {settings.max_batch_files})",
                    "zip",
                )
            ]

        for info in infos:
            name = info.filename
            parts = PurePosixPath(name.replace("\\", "/")).parts
            label = f"{zip_name}/{name}"

            # silently skip macOS junk and hidden files
            if (parts and parts[0] == "__MACOSX") or (
                parts and parts[-1].startswith(".")
            ):
                continue
            if name.startswith(("/", "\\")) or ".." in parts:
                problems.append(_fail(label, "Unsafe path in ZIP (path traversal)"))
                continue
            if info.file_size > max_bytes:
                problems.append(
                    _fail(label, f"File exceeds {settings.max_file_size_mb} MB")
                )
                continue
            if info.file_size / max(info.compress_size, 1) > MAX_COMPRESSION_RATIO:
                problems.append(
                    _fail(label, "Suspicious compression ratio (possible zip bomb)")
                )
                continue
            try:
                with zf.open(info) as fh:
                    content = fh.read(max_bytes + 1)  # bounded: never trust declared size
            except Exception:
                problems.append(
                    _fail(label, "Cannot read ZIP entry (encrypted or corrupt)")
                )
                continue
            if len(content) > max_bytes:
                problems.append(
                    _fail(label, f"File exceeds {settings.max_file_size_mb} MB")
                )
                continue
            budget -= len(content)
            if budget < 0:
                problems.append(_fail(label, "ZIP exceeds total size budget"))
                break
            files.append((label, content))
    return files, problems


def _parse_one(name: str, data: bytes, sha: str, ocr_fn: OcrFn | None) -> IngestResult:
    kind = detect_type(name, data)
    page_count, ocr_pages = None, []
    try:
        if kind == "pdf":
            parsed = parse_pdf(data, ocr_fn)
            raw, page_count, ocr_pages = parsed.text, parsed.page_count, parsed.ocr_pages
        elif kind == "docx":
            raw = parse_docx(data)
        elif kind == "txt":
            raw = _decode_text(data)
        elif kind == "zip":
            return _fail(name, "Nested ZIP archives are not supported", kind, sha)
        else:
            return _fail(name, "Unsupported or unrecognized file type", kind, sha)
    except PasswordProtectedError:
        return _fail(name, "Password-protected PDF", kind, sha)
    except (PDFParseError, DocxParseError) as exc:
        return _fail(name, str(exc), kind, sha)
    except Exception:
        logger.exception(
            "ingest_unexpected_error", extra={"sha": sha[:12], "doc_type": kind}
        )
        return _fail(name, "Unexpected error while parsing", kind, sha)

    cleaned = sanitize_text(raw)
    if len(cleaned.text) < MIN_TEXT_CHARS:
        return _fail(name, "No extractable text (empty or unreadable)", kind, sha)

    return IngestResult(
        filename=name,
        status="success",
        doc_type=kind,
        sha256=sha,
        text=cleaned.text,
        page_count=page_count,
        ocr_pages=ocr_pages,
        injection_flags=cleaned.injection_flags,
    )


def ingest_files(
    files: list[tuple[str, bytes]],
    settings: Settings,
    ocr_fn: OcrFn | None = None,
) -> list[IngestResult]:
    """Ingest a batch of (filename, bytes). One bad file never stops the others."""
    results: list[IngestResult] = []
    queue: list[tuple[str, bytes]] = []
    max_bytes = settings.max_file_size_mb * 1024 * 1024

    for name, data in files:  # 1) flatten ZIPs, size-check
        if len(data) > max_bytes:
            results.append(_fail(name, f"File exceeds {settings.max_file_size_mb} MB"))
        elif detect_type(name, data) == "zip":
            expanded, problems = _expand_zip(name, data, settings)
            queue.extend(expanded)
            results.extend(problems)
        else:
            queue.append((name, data))

    if len(queue) > settings.max_batch_files:  # 2) enforce batch limit
        for name, _ in queue[settings.max_batch_files :]:
            results.append(
                _fail(name, f"Batch limit of {settings.max_batch_files} files exceeded")
            )
        queue = queue[: settings.max_batch_files]

    seen_bytes: dict[str, str] = {}  # sha256 -> first filename
    seen_text: dict[str, str] = {}
    for name, data in queue:  # 3) parse + dedupe
        sha = _sha256(data)
        if sha in seen_bytes:
            results.append(
                IngestResult(
                    name,
                    "duplicate",
                    f"Identical file to {seen_bytes[sha]}",
                    sha256=sha,
                )
            )
            continue
        seen_bytes[sha] = name

        result = _parse_one(name, data, sha, ocr_fn)
        if result.status == "success":
            text_hash = _sha256(re.sub(r"\W+", "", result.text.lower()).encode())
            if text_hash in seen_text:
                result = IngestResult(
                    name,
                    "duplicate",
                    f"Same content as {seen_text[text_hash]}",
                    doc_type=result.doc_type,
                    sha256=sha,
                )
            else:
                seen_text[text_hash] = name
        results.append(result)

    counts = {
        s: sum(r.status == s for r in results) for s in ("success", "duplicate", "failed")
    }
    logger.info("ingest_batch", extra=counts)
    return results
