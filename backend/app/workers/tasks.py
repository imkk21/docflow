import os
import time
import json
import uuid
import hashlib
from datetime import datetime
from pathlib import Path
from celery import Task
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, Session

from app.workers.celery_app import celery_app
from app.core.config import settings
from app.core.redis_client import publish_progress_sync
from app.models.document import ProcessingJob, Document, JobStatus, ProcessingStage

# Sync SQLAlchemy engine for Celery workers
sync_engine = create_engine(
    settings.SYNC_DATABASE_URL,
    pool_pre_ping=True,
    pool_size=5,
)
SyncSession = sessionmaker(bind=sync_engine)


def get_sync_db() -> Session:
    return SyncSession()


def update_job_in_db(
    db: Session,
    job_id: str,
    status: JobStatus = None,
    stage: ProcessingStage = None,
    progress_pct: float = None,
    error_message: str = None,
    extracted_data: dict = None,
    started_at: datetime = None,
    completed_at: datetime = None,
):
    job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
    if not job:
        return
    if status is not None:
        job.status = status
    if stage is not None:
        job.current_stage = stage
    if progress_pct is not None:
        job.progress_pct = progress_pct
    if error_message is not None:
        job.error_message = error_message
    if extracted_data is not None:
        job.extracted_data = extracted_data
    if started_at is not None:
        job.started_at = started_at
    if completed_at is not None:
        job.completed_at = completed_at
    db.commit()


def emit(job_id: str, event: str, stage: str, progress: float, message: str):
    """Publish progress event via Redis Pub/Sub."""
    publish_progress_sync(job_id, event, {
        "stage": stage,
        "progress_pct": progress,
        "message": message,
        "timestamp": datetime.utcnow().isoformat(),
    })


def extract_text_from_file(file_path: str, file_type: str, original_filename: str) -> str:
    """Extract text content from various file types."""
    path = Path(file_path)
    ext = file_type.lower()

    try:
        if ext == ".pdf":
            try:
                import fitz  # PyMuPDF
                doc = fitz.open(file_path)
                text = "\n".join(page.get_text() for page in doc)
                doc.close()
                return text[:5000] if text else ""
            except Exception:
                return f"[PDF content from {original_filename}]"

        elif ext == ".docx":
            try:
                from docx import Document as DocxDocument
                doc = DocxDocument(file_path)
                text = "\n".join(p.text for p in doc.paragraphs if p.text.strip())
                return text[:5000] if text else ""
            except Exception:
                return f"[DOCX content from {original_filename}]"

        elif ext in (".txt", ".md"):
            with open(file_path, "r", errors="ignore") as f:
                return f.read(5000)

        elif ext == ".csv":
            with open(file_path, "r", errors="ignore") as f:
                return f.read(2000)

        elif ext == ".xlsx":
            try:
                import openpyxl
                wb = openpyxl.load_workbook(file_path, read_only=True, data_only=True)
                ws = wb.active
                rows = []
                for row in ws.iter_rows(max_row=20, values_only=True):
                    rows.append(", ".join(str(c) for c in row if c is not None))
                return "\n".join(rows)
            except Exception:
                return f"[XLSX content from {original_filename}]"
    except Exception:
        pass

    return f"[Content from {original_filename}]"


def generate_keywords(text: str) -> list[str]:
    """Simple keyword extraction."""
    import re
    stop_words = {
        "the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for",
        "of", "with", "by", "from", "is", "are", "was", "were", "be", "been",
        "have", "has", "had", "do", "does", "did", "will", "would", "could",
        "should", "may", "might", "this", "that", "these", "those", "it", "its",
        "i", "you", "he", "she", "we", "they", "my", "your", "our", "their",
        "not", "no", "can", "as", "if", "so", "than", "then", "when", "where",
        "which", "who", "what", "how", "all", "any", "both", "each", "more",
        "most", "other", "some", "such", "into", "through", "about", "after",
        "before", "between", "out", "up", "down", "over", "under", "again",
        "further", "also", "just", "only", "very", "too", "here", "there",
        "content", "file", "document", "page", "data", "information", "text",
    }
    words = re.findall(r'\b[a-zA-Z]{4,}\b', text.lower())
    freq = {}
    for w in words:
        if w not in stop_words:
            freq[w] = freq.get(w, 0) + 1
    sorted_words = sorted(freq.items(), key=lambda x: x[1], reverse=True)
    return [w for w, _ in sorted_words[:10]]


def infer_category(text: str, filename: str) -> str:
    """Infer document category from content."""
    text_lower = (text + " " + filename).lower()
    categories = {
        "Financial": ["invoice", "payment", "revenue", "budget", "financial", "tax", "cost", "price", "salary"],
        "Legal": ["contract", "agreement", "terms", "legal", "law", "court", "clause", "liability", "rights"],
        "Technical": ["api", "code", "software", "system", "technical", "architecture", "database", "function"],
        "Report": ["report", "analysis", "summary", "review", "assessment", "evaluation", "quarterly", "annual"],
        "HR": ["employee", "hiring", "resume", "cv", "policy", "hr", "benefits", "performance", "onboarding"],
        "Research": ["research", "study", "methodology", "findings", "hypothesis", "experiment", "paper", "thesis"],
        "Marketing": ["marketing", "campaign", "brand", "customer", "sales", "promotion", "strategy", "market"],
        "Operations": ["process", "workflow", "procedure", "operations", "sop", "manual", "guide", "instruction"],
    }
    for category, keywords in categories.items():
        if any(kw in text_lower for kw in keywords):
            return category
    return "General"


def generate_summary(text: str, filename: str) -> str:
    """Generate a basic summary of document content."""
    if not text or text.startswith("["):
        return f"Document '{filename}' processed successfully. Content extraction completed."
    sentences = [s.strip() for s in text.replace('\n', ' ').split('.') if len(s.strip()) > 20]
    if not sentences:
        return f"Document '{filename}' contains structured data that has been extracted and indexed."
    summary_sentences = sentences[:3]
    return ". ".join(summary_sentences) + "."


def compute_checksum(file_path: str) -> str:
    """Compute MD5 checksum of file."""
    h = hashlib.md5()
    try:
        with open(file_path, "rb") as f:
            for chunk in iter(lambda: f.read(8192), b""):
                h.update(chunk)
        return h.hexdigest()
    except Exception:
        return "unknown"


@celery_app.task(
    bind=True,
    name="app.workers.tasks.process_document",
    max_retries=3,
    default_retry_delay=30,
    acks_late=True,
)
def process_document(self: Task, job_id: str, document_id: str):
    """
    Main Celery task for document processing.
    Publishes progress events via Redis Pub/Sub throughout.
    """
    db = get_sync_db()
    try:
        # Fetch job and document
        job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
        document = db.query(Document).filter(Document.id == document_id).first()

        if not job or not document:
            return {"error": "Job or document not found"}

        # ─── STAGE 1: Started ──────────────────────────────────────────────
        emit(job_id, "job_started", "received", 5.0, "Processing job started")
        update_job_in_db(
            db, job_id,
            status=JobStatus.PROCESSING,
            stage=ProcessingStage.RECEIVED,
            progress_pct=5.0,
            started_at=datetime.utcnow(),
        )
        time.sleep(0.5)

        # ─── STAGE 2: Parsing ──────────────────────────────────────────────
        emit(job_id, "document_parsing_started", "parsing_started", 20.0,
             f"Parsing {document.original_filename}...")
        update_job_in_db(
            db, job_id,
            stage=ProcessingStage.PARSING_STARTED,
            progress_pct=20.0,
        )
        time.sleep(1.0)

        # Extract text
        raw_text = extract_text_from_file(
            document.file_path,
            document.file_type,
            document.original_filename,
        )
        word_count = len(raw_text.split()) if raw_text else 0
        char_count = len(raw_text) if raw_text else 0

        emit(job_id, "document_parsing_completed", "parsing_completed", 40.0,
             f"Parsed {word_count} words successfully")
        update_job_in_db(
            db, job_id,
            stage=ProcessingStage.PARSING_COMPLETED,
            progress_pct=40.0,
        )
        time.sleep(0.8)

        # ─── STAGE 3: Extraction ───────────────────────────────────────────
        emit(job_id, "field_extraction_started", "extraction_started", 55.0,
             "Extracting structured fields...")
        update_job_in_db(
            db, job_id,
            stage=ProcessingStage.EXTRACTION_STARTED,
            progress_pct=55.0,
        )
        time.sleep(1.2)

        # Generate structured data
        keywords = generate_keywords(raw_text)
        category = infer_category(raw_text, document.original_filename)
        summary = generate_summary(raw_text, document.original_filename)
        checksum = compute_checksum(document.file_path)

        # Derive title from filename
        title = Path(document.original_filename).stem.replace("_", " ").replace("-", " ").title()

        extracted_data = {
            "title": title,
            "category": category,
            "summary": summary,
            "keywords": keywords,
            "metadata": {
                "original_filename": document.original_filename,
                "file_type": document.file_type,
                "file_size_bytes": document.file_size,
                "file_size_human": f"{document.file_size / 1024:.1f} KB",
                "mime_type": document.mime_type or "unknown",
                "checksum_md5": checksum,
                "word_count": word_count,
                "char_count": char_count,
                "processed_at": datetime.utcnow().isoformat(),
            },
            "raw_text_preview": raw_text[:500] if raw_text and not raw_text.startswith("[") else None,
            "status": "extracted",
        }

        emit(job_id, "field_extraction_completed", "extraction_completed", 75.0,
             f"Extracted {len(keywords)} keywords, category: {category}")
        update_job_in_db(
            db, job_id,
            stage=ProcessingStage.EXTRACTION_COMPLETED,
            progress_pct=75.0,
        )
        time.sleep(0.6)

        # ─── STAGE 4: Storing ──────────────────────────────────────────────
        emit(job_id, "storing_result", "storing", 90.0, "Storing final result...")
        update_job_in_db(
            db, job_id,
            stage=ProcessingStage.STORING,
            progress_pct=90.0,
        )
        time.sleep(0.5)

        # Final store
        update_job_in_db(
            db, job_id,
            status=JobStatus.COMPLETED,
            stage=ProcessingStage.COMPLETED,
            progress_pct=100.0,
            extracted_data=extracted_data,
            completed_at=datetime.utcnow(),
        )

        emit(job_id, "job_completed", "completed", 100.0,
             "Document processed successfully!")

        return {"status": "completed", "job_id": job_id}

    except Exception as exc:
        error_msg = str(exc)
        emit(job_id, "job_failed", "failed", 0.0, f"Processing failed: {error_msg}")
        update_job_in_db(
            db, job_id,
            status=JobStatus.FAILED,
            stage=ProcessingStage.FAILED,
            error_message=error_msg,
            completed_at=datetime.utcnow(),
        )
        # Celery retry
        try:
            raise self.retry(exc=exc, countdown=30)
        except self.MaxRetriesExceededError:
            return {"status": "failed", "job_id": job_id, "error": error_msg}
    finally:
        db.close()
