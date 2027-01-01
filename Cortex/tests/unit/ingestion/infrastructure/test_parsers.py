"""Real files, no mocked libraries."""

import io
import uuid
import zipfile

import docx
import pytest
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from src.ingestion.infrastructure.parsers import (
    DocxParser,
    MarkdownParser,
    PDFParser,
    TextParser,
)
from src.ingestion.infrastructure.parsers import pdf as pdf_module

DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def _pdf(*pages: str) -> bytes:
    writer = PdfWriter()
    font = DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        }
    )
    for text in pages:
        page = writer.add_blank_page(width=300, height=300)
        fonts = DictionaryObject({NameObject("/F1"): font})
        page[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"): fonts})
        stream = DecodedStreamObject()
        stream.set_data(f"BT /F1 12 Tf 20 200 Td ({text}) Tj ET".encode())
        page[NameObject("/Contents")] = writer._add_object(stream)
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def _parse(parser, data: bytes, mime_type: str):
    return parser.parse(uuid.uuid4(), data, mime_type)


@pytest.mark.parametrize(
    ("data", "expected"),
    [
        (b"a\r\nb\rc", "a\nb\nc"),
        ("caf\u00e9".encode(), "caf\u00e9"),
        ("caf\u00e9".encode("utf-8-sig"), "caf\u00e9"),
        ("caf\u00e9".encode("latin-1"), "caf\u00e9"),
        ("caf\u00e9".encode("utf-16"), "caf\u00e9"),  # Notepad's "Unicode"
    ],
)
def test_text_is_decoded_and_line_endings_are_unified(data, expected):
    assert _parse(TextParser(), data, "text/plain").text == expected


def test_markdown_keeps_its_headings():
    parsed = _parse(MarkdownParser(), b"# Title\r\nText.", "text/markdown")
    assert parsed.text == "# Title\nText."
    assert parsed.metadata == {"parser": "markdown"}


def test_pdf_text_of_every_page_that_has_some():
    parsed = _parse(PDFParser(), _pdf("First page", "", "Third page"), "application/pdf")
    assert parsed.text == "First page\n\nThird page"
    assert parsed.metadata["page_count"] == 3


def test_pdf_with_too_many_pages_is_refused(monkeypatch):
    monkeypatch.setattr(pdf_module, "_MAX_PAGES", 1)
    with pytest.raises(ValueError, match="limit is 1"):
        _parse(PDFParser(), _pdf("a", "b"), "application/pdf")


def test_docx_headings_paragraphs_and_tables():
    document = docx.Document()
    document.add_heading("Refunds", level=2)
    document.add_paragraph("Within 30 days.")
    row = document.add_table(rows=1, cols=2).rows[0]
    row.cells[0].text, row.cells[1].text = "Fee", "none"
    document.add_paragraph("After the table.")
    buffer = io.BytesIO()
    document.save(buffer)
    parsed = _parse(DocxParser(), buffer.getvalue(), DOCX)
    assert parsed.text == "## Refunds\n\nWithin 30 days.\n\nFee | none\n\nAfter the table."


def test_docx_zip_bomb_is_refused_before_it_is_unpacked():
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("word/document.xml", b"0" * (51 * 1024 * 1024))
    assert len(buffer.getvalue()) < 1024 * 1024
    with pytest.raises(ValueError, match="too large"):
        _parse(DocxParser(), buffer.getvalue(), DOCX)


@pytest.mark.parametrize("parser", [DocxParser(), MarkdownParser(), PDFParser(), TextParser()])
def test_other_types_are_refused(parser):
    with pytest.raises(ValueError, match="Unsupported MIME type"):
        _parse(parser, b"x", "image/png")
