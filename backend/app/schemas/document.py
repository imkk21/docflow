from pydantic import BaseModel, Field
from typing import Optional, Any
from datetime import datetime
from uuid import UUID
from app.models.document import JobStatus, ProcessingStage


class DocumentBase(BaseModel):
    original_filename: str
    file_size: int
    file_type: str
    mime_type: Optional[str] = None


class DocumentResponse(DocumentBase):
    id: UUID
    stored_filename: str
    uploaded_at: datetime
    updated_at: datetime
    latest_job: Optional["JobSummary"] = None

    class Config:
        from_attributes = True


class JobSummary(BaseModel):
    id: UUID
    status: JobStatus
    current_stage: Optional[ProcessingStage] = None
    progress_pct: float
    retry_count: int
    created_at: datetime
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    finalized_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class JobDetail(JobSummary):
    document_id: UUID
    celery_task_id: Optional[str] = None
    error_message: Optional[str] = None
    extracted_data: Optional[dict] = None
    reviewed_data: Optional[dict] = None
    finalized_data: Optional[dict] = None
    document: Optional[DocumentResponse] = None

    class Config:
        from_attributes = True


class DocumentWithJob(DocumentResponse):
    latest_job: Optional[JobDetail] = None

    class Config:
        from_attributes = True


class ProgressEvent(BaseModel):
    event: str
    job_id: str
    stage: Optional[str] = None
    progress_pct: Optional[float] = None
    message: Optional[str] = None
    timestamp: Optional[str] = None


class UpdateReviewedData(BaseModel):
    reviewed_data: dict = Field(..., description="Updated extracted fields after user review")


class FinalizeRequest(BaseModel):
    finalized_data: Optional[dict] = None  # If None, use reviewed_data


class DocumentListResponse(BaseModel):
    items: list[DocumentWithJob]
    total: int
    page: int
    page_size: int
    total_pages: int


class UploadResponse(BaseModel):
    documents: list[DocumentResponse]
    jobs: list[JobSummary]
    message: str


DocumentResponse.model_rebuild()
