"""Unit tests for Phase 2 ingestion: detect_type, PDF/DOCX parsers, router, and ZIP guards."""

import io
import zipfile

import pymupdf as fitz
import pytest
from docx import Document

from src.config import Settings
from src.ingestion.docx_parser import DocxParseError, parse_docx
from src.ingestion.pdf_parser import PasswordProtectedError, PDFParseError, parse_pdf
from src.ingestion.router import detect_type, ingest_files


def _settings(**over) -> Settings:
    defaults = dict(google_api_key="test", max_file_size_mb=1, max_batch_files=5)
    defaults.update(over)
    return Settings(**defaults)


def _make_pdf(text: str) -> bytes:
    doc = fitz.open()
    doc.new_page().insert_textbox(fitz.Rect(50, 50, 545, 790), text, fontsize=10)
    data = doc.tobytes()
    doc.close()
    return data


def _make_scanned_pdf(text: str) -> bytes:
    src = fitz.open(stream=_make_pdf(text), filetype="pdf")
    png = src[0].get_pixmap(dpi=120).tobytes("png")
    src.close()
    scan = fitz.open()
    page = scan.new_page(width=595, height=842)
    page.insert_image(page.rect, stream=png)
    data = scan.tobytes()
    scan.close()
    return data


def _make_locked_pdf() -> bytes:
    doc = fitz.open()
    doc.new_page().insert_text((50, 50), "Confidential resume text " * 10)
    data = doc.tobytes(encryption=fitz.PDF_ENCRYPT_AES_256, user_pw="pw", owner_pw="pw")
    doc.close()
    return data


def _make_docx(paragraphs: list[str], table_rows: list[tuple[str, str]] = ()) -> bytes:
    d = Document()
    for p in paragraphs:
        d.add_paragraph(p)
    if table_rows:
        t = d.add_table(rows=len(table_rows), cols=2)
        for idx, (left, right) in enumerate(table_rows):
            t.cell(idx, 0).text = left
            t.cell(idx, 1).text = right
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()


def _make_zip(entries: list[tuple[str, bytes]]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for name, data in entries:
            zf.writestr(name, data)
    return buf.getvalue()


# ---------- detect_type ----------
def test_detect_type_uses_content_over_extension():
    pdf_bytes = _make_pdf("Alice Smith Python Backend Engineer " * 5)
    docx_bytes = _make_docx(["Bob Roy Backend Engineer"])
    zip_bytes = _make_zip([("a.txt", b"hello")])

    assert detect_type("disguised.txt", pdf_bytes) == "pdf"
    assert detect_type("resume.zip", docx_bytes) == "docx"
    assert detect_type("archive.bin", zip_bytes) == "zip"
    assert detect_type("plain.txt", b"Plain UTF-8 resume text") == "txt"
    assert detect_type("mystery.bin", b"\x00\x01\x02\x03\x04") == "unknown"


# ---------- PDF parser ----------
def test_pdf_text_and_errors():
    pdf_bytes = _make_pdf("Priya Sharma\nSenior Python Engineer at Acme Corp\nBuilt FastAPI services.")
    parsed = parse_pdf(pdf_bytes)
    assert parsed.page_count == 1
    assert "Priya Sharma" in parsed.text and "FastAPI" in parsed.text
    assert parsed.ocr_pages == []

    with pytest.raises(PDFParseError):
        parse_pdf(b"%PDF-1.4 not actually a valid pdf")

    with pytest.raises(PasswordProtectedError):
        parse_pdf(_make_locked_pdf())


def test_pdf_scanned_ocr_fallback_and_failure_isolation():
    scan_bytes = _make_scanned_pdf("Scanned Resume Content " * 10)
    seen_png = []

    def ok_ocr(png: bytes) -> str:
        seen_png.append(len(png))
        return "Extracted via OCR: Senior Python Engineer with 6 years experience"

    parsed = parse_pdf(scan_bytes, ocr_fn=ok_ocr)
    assert seen_png and seen_png[0] > 0
    assert parsed.ocr_pages == [1]
    assert "Extracted via OCR" in parsed.text

    def broken_ocr(_png: bytes) -> str:
        raise RuntimeError("OCR quota exceeded")

    # Failing ocr_fn must not crash parse_pdf.
    fallback = parse_pdf(scan_bytes, ocr_fn=broken_ocr)
    assert fallback.page_count == 1
    assert fallback.ocr_pages == []


# ---------- DOCX parser ----------
def test_docx_paragraphs_and_tables_extracted_in_order():
    docx_bytes = _make_docx(
        ["Header Summary: ML Engineer"],
        table_rows=[("Skills", "PyTorch, SQL"), ("Education", "M.Tech CS")],
    )
    text = parse_docx(docx_bytes)
    assert "Header Summary: ML Engineer" in text
    assert "Skills | PyTorch, SQL" in text
    assert "Education | M.Tech CS" in text
    assert text.index("Header Summary") < text.index("Skills | PyTorch") < text.index("Education | M.Tech")

    with pytest.raises(DocxParseError):
        parse_docx(b"not a docx")


# ---------- Router & ZIP security ----------
def test_router_mixed_batch_and_limits():
    good_text = b"Asha Patel\nSenior Backend Engineer with 6 years experience in Python and Kubernetes."
    good_pdf = _make_pdf("Vikram Singh\nStaff Backend Engineer with 8 years experience in Go, PostgreSQL, and Docker.")
    bundle = _make_zip(
        [
            ("team/c1.txt", b"Rohan Verma\nCloud Engineer with 5 years Terraform and AWS experience."),
            ("team/c2.txt", b"Meera Nair\nData Scientist with 4 years PyTorch and SQL experience."),
        ]
    )

    results = ingest_files(
        [
            ("good.txt", good_text),
            ("dup.txt", good_text),
            ("good.pdf", good_pdf),
            ("bad.pdf", b"%PDF-1.4 broken"),
            ("tiny.txt", b"hi"),
            ("bundle.zip", bundle),
        ],
        _settings(max_batch_files=10),
    )
    by_name = {r.filename: r for r in results}
    assert by_name["good.txt"].status == "success"
    assert by_name["dup.txt"].status == "duplicate"
    assert by_name["good.pdf"].status == "success"
    assert by_name["bad.pdf"].status == "failed"
    assert by_name["tiny.txt"].status == "failed"
    assert by_name["bundle.zip/team/c1.txt"].status == "success"
    assert by_name["bundle.zip/team/c2.txt"].status == "success"

    # Oversize file rejected.
    oversize = ingest_files([("big.txt", b"a" * (1024 * 1024 + 10))], _settings(max_file_size_mb=1))
    assert oversize[0].status == "failed" and "exceeds" in oversize[0].reason.lower()

    # Batch limit enforced.
    many = [(f"r{i}.txt", f"Candidate {i} Backend Engineer Python Kubernetes PostgreSQL".encode()) for i in range(7)]
    limited = ingest_files(many, _settings(max_batch_files=5))
    assert sum(r.status == "success" for r in limited) == 5
    assert sum(r.status == "failed" and "Batch limit" in r.reason for r in limited) == 2


def test_router_zip_security_guards():
    # 1. Path traversal rejected.
    traversal_zip = _make_zip([("../evil.txt", b"malicious payload " * 10)])
    res_trav = ingest_files([("bad_path.zip", traversal_zip)], _settings())
    assert len(res_trav) == 1
    assert res_trav[0].status == "failed"
    assert "traversal" in res_trav[0].reason.lower()

    # 2. Zip bomb (high compression ratio > 100) rejected.
    bomb_zip = _make_zip([("bomb.txt", b"A" * 500_000)])
    res_bomb = ingest_files([("bomb.zip", bomb_zip)], _settings())
    assert len(res_bomb) == 1
    assert res_bomb[0].status == "failed"
    assert "compression ratio" in res_bomb[0].reason.lower()

    # 3. Nested ZIP rejected.
    inner_zip = _make_zip([("inner.txt", b"Inner candidate resume text " * 5)])
    outer_zip = _make_zip([("nested.zip", inner_zip)])
    res_nested = ingest_files([("outer.zip", outer_zip)], _settings())
    assert len(res_nested) == 1
    assert res_nested[0].status == "failed"
    assert "nested zip" in res_nested[0].reason.lower()
