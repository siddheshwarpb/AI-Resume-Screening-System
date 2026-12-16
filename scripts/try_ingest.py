from pathlib import Path

from src.config import get_settings
from src.ingestion.pdf_parser import make_gemini_ocr
from src.ingestion.router import ingest_files
from src.utils.llm_client import LLMClient
from src.utils.logging_config import setup_logging

settings = get_settings()
setup_logging("WARNING")
llm = LLMClient(settings)

files = [(p.name, p.read_bytes()) for p in sorted(Path("samples").iterdir()) if p.is_file()]
results = ingest_files(files, settings, ocr_fn=make_gemini_ocr(llm))

for r in results:
    print(
        f"{r.status:<10} {r.filename:<34} {r.doc_type:<5} chars={len(r.text):<5} "
        f"ocr={r.ocr_pages} flags={r.injection_flags} {r.reason}"
    )
print(llm.usage)
