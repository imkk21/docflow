import json
import csv
import io
import asyncio
from typing import Optional
from fastapi import APIRouter, Depends, UploadFile, File, Query, HTTPException
from fastapi.responses import StreamingResponse, JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.redis_client import get_async_redis, get_progress_channel, get_job_status_from_redis
from app.schemas.document import (
    UploadResponse, DocumentListResponse, DocumentWithJob,
    JobDetail, UpdateReviewedData, FinalizeRequest,
)
from app.services.document_service import (
    create_document_and_job,
    get_documents_list,
    get_document_with_job,
    get_job_by_id,
    update_reviewed_data,
    finalize_job,
    retry_failed_job,
)

router = APIRouter(prefix="/api/v1", tags=["documents"])


# ─── Upload ───────────────────────────────────────────────────────────────────

@router.post("/documents/upload", response_model=UploadResponse)
async def upload_documents(
    files: list[UploadFile] = File(...),
    db: AsyncSession = Depends(get_db),
):
    """Upload one or more documents for async processing."""
    if not files:
        raise HTTPException(status_code=400, detail="No files provided")
    if len(files) > 10:
        raise HTTPException(status_code=400, detail="Max 10 files per upload")

    documents = []
    jobs = []
    for upload_file in files:
        doc, job = await create_document_and_job(db, upload_file)
        documents.append(doc)
        jobs.append(job)

    return UploadResponse(
        documents=documents,
        jobs=jobs,
        message=f"Successfully queued {len(documents)} document(s) for processing",
    )


# ─── List / Dashboard ─────────────────────────────────────────────────────────

@router.get("/documents", response_model=DocumentListResponse)
async def list_documents(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    sort_by: str = Query("uploaded_at"),
    sort_order: str = Query("desc"),
    db: AsyncSession = Depends(get_db),
):
    """List all documents with search, filter, sort, pagination."""
    return await get_documents_list(
        db, page=page, page_size=page_size,
        search=search, status=status,
        sort_by=sort_by, sort_order=sort_order,
    )


# ─── Document Detail ──────────────────────────────────────────────────────────

@router.get("/documents/{document_id}", response_model=DocumentWithJob)
async def get_document(
    document_id: str,
    db: AsyncSession = Depends(get_db),
):
    """Get document with its latest job details."""
    return await get_document_with_job(db, document_id)


# ─── Job Detail ───────────────────────────────────────────────────────────────

@router.get("/jobs/{job_id}", response_model=JobDetail)
async def get_job(
    job_id: str,
    db: AsyncSession = Depends(get_db),
):
    """Get full job details including extracted data."""
    return await get_job_by_id(db, job_id)


# ─── Progress via SSE ─────────────────────────────────────────────────────────

@router.get("/jobs/{job_id}/progress/stream")
async def stream_job_progress(job_id: str):
    """
    Server-Sent Events stream for real-time job progress.
    Subscribes to Redis Pub/Sub channel for the job.
    """
    async def event_generator():
        r = await get_async_redis()
        pubsub = r.pubsub()
        channel = get_progress_channel(job_id)
        await pubsub.subscribe(channel)

        try:
            # Send current status immediately
            current = await get_job_status_from_redis(job_id)
            if current:
                yield f"data: {json.dumps(current)}\n\n"

            # Stream live updates
            timeout_counter = 0
            max_timeout = 300  # 5 minutes max stream

            async for message in pubsub.listen():
                if message["type"] == "message":
                    data = message["data"]
                    yield f"data: {data}\n\n"

                    # Stop streaming when job finishes
                    try:
                        parsed = json.loads(data)
                        if parsed.get("event") in ("job_completed", "job_failed"):
                            break
                    except Exception:
                        pass

                await asyncio.sleep(0.1)
                timeout_counter += 1
                if timeout_counter > max_timeout * 10:
                    break

        except asyncio.CancelledError:
            pass
        finally:
            await pubsub.unsubscribe(channel)
            await pubsub.close()

        yield "data: {\"event\": \"stream_ended\"}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )


@router.get("/jobs/{job_id}/progress")
async def poll_job_progress(job_id: str):
    """Polling endpoint for job progress (for clients that can't use SSE)."""
    status = await get_job_status_from_redis(job_id)
    if status:
        return JSONResponse(content=status)
    return JSONResponse(content={"event": "unknown", "job_id": job_id, "message": "No progress data yet"})


# ─── Review & Edit ────────────────────────────────────────────────────────────

@router.put("/jobs/{job_id}/review", response_model=JobDetail)
async def update_review(
    job_id: str,
    body: UpdateReviewedData,
    db: AsyncSession = Depends(get_db),
):
    """Update reviewed/edited extracted data."""
    return await update_reviewed_data(db, job_id, body.reviewed_data)


# ─── Finalize ─────────────────────────────────────────────────────────────────

@router.post("/jobs/{job_id}/finalize", response_model=JobDetail)
async def finalize(
    job_id: str,
    body: FinalizeRequest,
    db: AsyncSession = Depends(get_db),
):
    """Finalize the job — locks reviewed data as the official output."""
    return await finalize_job(db, job_id, body.finalized_data)


# ─── Retry ────────────────────────────────────────────────────────────────────

@router.post("/jobs/{job_id}/retry", response_model=JobDetail)
async def retry(
    job_id: str,
    db: AsyncSession = Depends(get_db),
):
    """Retry a failed job."""
    return await retry_failed_job(db, job_id)


# ─── Export ───────────────────────────────────────────────────────────────────

@router.get("/jobs/{job_id}/export/json")
async def export_json(
    job_id: str,
    db: AsyncSession = Depends(get_db),
):
    """Export finalized job result as JSON."""
    job = await get_job_by_id(db, job_id)
    data = job.finalized_data or job.reviewed_data or job.extracted_data
    if not data:
        raise HTTPException(status_code=404, detail="No processed data available for export")

    export_payload = {
        "job_id": str(job.id),
        "document_id": str(job.document_id),
        "status": job.status.value,
        "exported_at": __import__("datetime").datetime.utcnow().isoformat(),
        "data": data,
    }

    return StreamingResponse(
        io.StringIO(json.dumps(export_payload, indent=2, default=str)),
        media_type="application/json",
        headers={
            "Content-Disposition": f'attachment; filename="docflow_export_{job_id[:8]}.json"'
        },
    )


@router.get("/jobs/{job_id}/export/csv")
async def export_csv(
    job_id: str,
    db: AsyncSession = Depends(get_db),
):
    """Export finalized job result as CSV (flattened)."""
    job = await get_job_by_id(db, job_id)
    data = job.finalized_data or job.reviewed_data or job.extracted_data
    if not data:
        raise HTTPException(status_code=404, detail="No processed data available for export")

    output = io.StringIO()
    writer = csv.writer(output)

    def flatten(d: dict, prefix: str = "") -> list:
        rows = []
        for k, v in d.items():
            full_key = f"{prefix}.{k}" if prefix else k
            if isinstance(v, dict):
                rows.extend(flatten(v, full_key))
            elif isinstance(v, list):
                rows.append((full_key, ", ".join(str(x) for x in v)))
            else:
                rows.append((full_key, str(v) if v is not None else ""))
        return rows

    writer.writerow(["field", "value"])
    writer.writerows(flatten(data))

    output.seek(0)
    return StreamingResponse(
        output,
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="docflow_export_{job_id[:8]}.csv"'
        },
    )


# ─── Bulk Export ──────────────────────────────────────────────────────────────

@router.get("/documents/export/all")
async def export_all_finalized(db: AsyncSession = Depends(get_db)):
    """Export all finalized documents as JSON."""
    from sqlalchemy import select
    from app.models.document import ProcessingJob, JobStatus

    result = await db.execute(
        select(ProcessingJob).where(ProcessingJob.status == JobStatus.FINALIZED)
    )
    jobs = result.scalars().all()

    exports = []
    for job in jobs:
        exports.append({
            "job_id": str(job.id),
            "document_id": str(job.document_id),
            "finalized_at": job.finalized_at.isoformat() if job.finalized_at else None,
            "data": job.finalized_data or job.extracted_data,
        })

    return StreamingResponse(
        io.StringIO(json.dumps({"exports": exports, "count": len(exports)}, indent=2, default=str)),
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="docflow_all_exports.json"'},
    )


# ─── Health ───────────────────────────────────────────────────────────────────

@router.get("/health")
async def health_check():
    return {"status": "ok", "service": "DocFlow API"}
