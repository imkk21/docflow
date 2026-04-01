import os
import uuid
import math
import aiofiles
from datetime import datetime
from pathlib import Path
from typing import Optional
from fastapi import UploadFile, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, or_, desc, asc
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.models.document import Document, ProcessingJob, JobStatus, ProcessingStage
from app.schemas.document import DocumentListResponse, DocumentWithJob


ALLOWED_EXTENSIONS = set(settings.ALLOWED_EXTENSIONS)


def get_file_extension(filename: str) -> str:
    return Path(filename).suffix.lower()


async def save_upload_file(upload_file: UploadFile) -> tuple[str, str, int]:
    """Save file to disk, return (stored_filename, file_path, file_size)."""
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    ext = get_file_extension(upload_file.filename or "")
    stored_filename = f"{uuid.uuid4()}{ext}"
    file_path = os.path.join(settings.UPLOAD_DIR, stored_filename)

    total_size = 0
    async with aiofiles.open(file_path, "wb") as f:
        while chunk := await upload_file.read(8192):
            total_size += len(chunk)
            if total_size > settings.MAX_FILE_SIZE:
                await f.close()
                os.unlink(file_path)
                raise HTTPException(status_code=413, detail="File too large (max 50MB)")
            await f.write(chunk)

    return stored_filename, file_path, total_size


async def create_document_and_job(
    db: AsyncSession,
    upload_file: UploadFile,
) -> tuple[Document, ProcessingJob]:
    """Save file, create DB records, enqueue Celery task."""
    filename = upload_file.filename or "unknown"
    ext = get_file_extension(filename)

    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"File type '{ext}' not allowed. Allowed: {', '.join(ALLOWED_EXTENSIONS)}"
        )

    stored_filename, file_path, file_size = await save_upload_file(upload_file)

    # Determine mime type
    mime_type = upload_file.content_type or "application/octet-stream"

    # Create document record
    document = Document(
        original_filename=filename,
        stored_filename=stored_filename,
        file_path=file_path,
        file_size=file_size,
        file_type=ext,
        mime_type=mime_type,
    )
    db.add(document)
    await db.flush()  # Get the ID

    # Create job record
    job = ProcessingJob(
        document_id=document.id,
        status=JobStatus.QUEUED,
        current_stage=ProcessingStage.RECEIVED,
        progress_pct=0.0,
    )
    db.add(job)
    await db.flush()

    await db.commit()
    await db.refresh(document)
    await db.refresh(job)

    # Enqueue Celery task
    from app.workers.tasks import process_document
    task = process_document.delay(str(job.id), str(document.id))
    job.celery_task_id = task.id

    await db.commit()

    return document, job


async def get_documents_list(
    db: AsyncSession,
    page: int = 1,
    page_size: int = 20,
    search: Optional[str] = None,
    status: Optional[str] = None,
    sort_by: str = "uploaded_at",
    sort_order: str = "desc",
) -> DocumentListResponse:
    """List documents with search, filter, sort, pagination."""
    query = (
        select(Document)
        .options(selectinload(Document.jobs))
    )

    # Search by filename
    if search:
        query = query.where(Document.original_filename.ilike(f"%{search}%"))

    # Filter by status via latest job
    if status:
        job_subq = (
            select(ProcessingJob.document_id)
            .where(ProcessingJob.status == status)
        )
        query = query.where(Document.id.in_(job_subq))

    # Count total
    count_query = select(func.count()).select_from(query.subquery())
    total_result = await db.execute(count_query)
    total = total_result.scalar() or 0

    # Sort
    sort_col = getattr(Document, sort_by, Document.uploaded_at)
    if sort_order == "asc":
        query = query.order_by(asc(sort_col))
    else:
        query = query.order_by(desc(sort_col))

    # Paginate
    offset = (page - 1) * page_size
    query = query.offset(offset).limit(page_size)

    result = await db.execute(query)
    documents = result.scalars().unique().all()

    return DocumentListResponse(
        items=documents,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=math.ceil(total / page_size) if total else 0,
    )


async def get_document_with_job(db: AsyncSession, document_id: str) -> Document:
    result = await db.execute(
        select(Document)
        .options(selectinload(Document.jobs))
        .where(Document.id == document_id)
    )
    doc = result.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    return doc


async def get_job_by_id(db: AsyncSession, job_id: str) -> ProcessingJob:
    result = await db.execute(
        select(ProcessingJob)
        .options(selectinload(ProcessingJob.document))
        .where(ProcessingJob.id == job_id)
    )
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


async def update_reviewed_data(
    db: AsyncSession,
    job_id: str,
    reviewed_data: dict,
) -> ProcessingJob:
    job = await get_job_by_id(db, job_id)
    if job.status not in (JobStatus.COMPLETED, JobStatus.FINALIZED):
        raise HTTPException(status_code=400, detail="Job must be completed to update review")
    job.reviewed_data = reviewed_data
    job.updated_at = datetime.utcnow() if hasattr(job, "updated_at") else None
    await db.commit()
    await db.refresh(job)
    return job


async def finalize_job(
    db: AsyncSession,
    job_id: str,
    finalized_data: Optional[dict] = None,
) -> ProcessingJob:
    job = await get_job_by_id(db, job_id)
    if job.status not in (JobStatus.COMPLETED,):
        raise HTTPException(status_code=400, detail="Job must be completed to finalize")
    job.finalized_data = finalized_data or job.reviewed_data or job.extracted_data
    job.status = JobStatus.FINALIZED
    job.finalized_at = datetime.utcnow()
    await db.commit()
    await db.refresh(job)
    return job


async def retry_failed_job(db: AsyncSession, job_id: str) -> ProcessingJob:
    job = await get_job_by_id(db, job_id)
    if job.status != JobStatus.FAILED:
        raise HTTPException(status_code=400, detail="Only failed jobs can be retried")

    # Reset job
    job.status = JobStatus.QUEUED
    job.current_stage = ProcessingStage.RECEIVED
    job.progress_pct = 0.0
    job.error_message = None
    job.retry_count += 1
    job.started_at = None
    job.completed_at = None
    job.extracted_data = None
    await db.commit()

    # Re-enqueue
    from app.workers.tasks import process_document
    task = process_document.delay(str(job.id), str(job.document_id))
    job.celery_task_id = task.id
    await db.commit()
    await db.refresh(job)
    return job
