"""DOCX text extraction: paragraphs + tables, in document order."""

import io
from zipfile import BadZipFile

from docx import Document
from docx.opc.exceptions import PackageNotFoundError
from docx.oxml.ns import qn
from docx.table import Table
from docx.text.paragraph import Paragraph


class DocxParseError(Exception):
    """DOCX is corrupt or unreadable."""


def _table_lines(table: Table) -> list[str]:
    lines = []
    for row in table.rows:
        seen = []  # merged cells repeat the same underlying element
        cells = []
        for cell in row.cells:
            if any(cell._tc is s for s in seen):
                continue
            seen.append(cell._tc)
            text = " ".join(cell.text.split())
            if text:
                cells.append(text)
        if cells:
            lines.append(" | ".join(cells))
    return lines


def parse_docx(data: bytes) -> str:
    try:
        doc = Document(io.BytesIO(data))
    except (BadZipFile, PackageNotFoundError, KeyError, ValueError) as exc:
        raise DocxParseError("Corrupt or unreadable DOCX") from exc

    parts: list[str] = []
    for child in doc.element.body.iterchildren():
        if child.tag == qn("w:p"):
            text = Paragraph(child, doc).text.strip()
            if text:
                parts.append(text)
        elif child.tag == qn("w:tbl"):
            parts.extend(_table_lines(Table(child, doc)))
    return "\n".join(parts)
