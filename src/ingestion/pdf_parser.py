"""PDF text extraction with column-aware ordering and per-page OCR fallback."""

from dataclasses import dataclass, field
import logging
from typing import Callable

import pymupdf as fitz  # PyMuPDF

logger = logging.getLogger(__name__)

MIN_CHARS_PER_PAGE = 100  # below this we assume the page is a scan
OCR_DPI = 150

OcrFn = Callable[[bytes], str]  # PNG bytes in -> text out


class PDFParseError(Exception):
    """PDF is corrupt or unreadable."""


class PasswordProtectedError(PDFParseError):
    """PDF requires a password."""


@dataclass
class ParsedPDF:
    text: str
    page_count: int
    ocr_pages: list[int] = field(default_factory=list)


def _page_text(page) -> str:
    """Extract one page's text in reading order (handles 2-column layouts)."""
    width = page.rect.width
    # block tuple: (x0, y0, x1, y1, text, block_no, block_type); type 0 = text
    blocks = [b for b in page.get_text("blocks") if b[6] == 0 and b[4].strip()]
    if not blocks:
        return ""

    mid = width / 2
    narrow = [b for b in blocks if (b[2] - b[0]) < width * 0.6]
    left = [b for b in narrow if b[2] <= mid + 15]
    left_ids = {id(b) for b in left}
    right = [b for b in narrow if b[0] >= mid - 15 and id(b) not in left_ids]

    def key(b):
        return (round(b[1]), b[0])  # top-to-bottom, then left-to-right

    if len(left) >= 3 and len(right) >= 3:  # looks like a two-column page
        column_ids = left_ids | {id(b) for b in right}
        wide = [b for b in blocks if id(b) not in column_ids]
        ordered = sorted(wide, key=key) + sorted(left, key=key) + sorted(right, key=key)
    else:
        ordered = sorted(blocks, key=key)
    return "\n".join(b[4].strip() for b in ordered)


def parse_pdf(data: bytes, ocr_fn: OcrFn | None = None) -> ParsedPDF:
    try:
        doc = fitz.open(stream=data, filetype="pdf")
    except Exception as exc:
        raise PDFParseError("Corrupt or unreadable PDF") from exc

    with doc:
        if doc.needs_pass:
            raise PasswordProtectedError("Password-protected PDF")
        if doc.page_count == 0:
            raise PDFParseError("PDF has no pages")

        pages: list[str] = []
        ocr_pages: list[int] = []
        for index, page in enumerate(doc, start=1):
            text = _page_text(page)
            if len(text.strip()) < MIN_CHARS_PER_PAGE and ocr_fn is not None:
                try:
                    png = page.get_pixmap(dpi=OCR_DPI).tobytes("png")
                    ocr_text = ocr_fn(png)
                    if len(ocr_text.strip()) > len(text.strip()):
                        text = ocr_text
                        ocr_pages.append(index)
                except Exception:
                    # One failed OCR page must not kill the whole document.
                    logger.warning("ocr_page_failed", extra={"page": index})
            pages.append(text)

        return ParsedPDF(
            text="\n\n".join(pages), page_count=doc.page_count, ocr_pages=ocr_pages
        )


def make_gemini_ocr(llm) -> OcrFn:
    """Build an OCR function that uses Gemini Vision via our LLMClient."""
    from google.genai import types

    def _ocr(png_bytes: bytes) -> str:
        response = llm.generate(
            [
                types.Part.from_bytes(data=png_bytes, mime_type="image/png"),
                "Transcribe all text on this resume page exactly as written, "
                "in reading order. Output only the transcribed text.",
            ]
        )
        return response.text or ""

    return _ocr
