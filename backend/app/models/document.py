import uuid
from datetime import datetime
from sqlalchemy import (
    Column, String, Integer, Float, DateTime, Text,
    ForeignKey, JSON, Enum as SAEnum
)
from sqlalchemy.orm import relationship
from sqlalchemy.dialects.postgresql import UUID
import enum

from app.core.database import Base


class JobStatus(str, enum.Enum):
    QUEUED = "queued"
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"
    FINALIZED = "finalized"


class ProcessingStage(str, enum.Enum):
    RECEIVED = "received"
    PARSING_STARTED = "parsing_started"
    PARSING_COMPLETED = "parsing_completed"
    EXTRACTION_STARTED = "extraction_started"
    EXTRACTION_COMPLETED = "extraction_completed"
    STORING = "storing"
    COMPLETED = "completed"
    FAILED = "failed"


class Document(Base):
    __tablename__ = "documents"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    original_filename = Column(String(500), nullable=False)
    stored_filename = Column(String(500), nullable=False)
    file_path = Column(String(1000), nullable=False)
    file_size = Column(Integer, nullable=False)
    file_type = Column(String(100), nullable=False)
    mime_type = Column(String(200))
    uploaded_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    jobs = relationship("ProcessingJob", back_populates="document", cascade="all, delete-orphan")

    @property
    def latest_job(self):
        if self.jobs:
            return sorted(self.jobs, key=lambda j: j.created_at, reverse=True)[0]
        return None


class ProcessingJob(Base):
    __tablename__ = "processing_jobs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    document_id = Column(UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False)
    celery_task_id = Column(String(200))
    status = Column(SAEnum(JobStatus), default=JobStatus.QUEUED, nullable=False, index=True)
    current_stage = Column(SAEnum(ProcessingStage), default=ProcessingStage.RECEIVED)
    progress_pct = Column(Float, default=0.0)
    error_message = Column(Text)
    retry_count = Column(Integer, default=0)

    # Processing results
    extracted_data = Column(JSON)  # Raw extraction
    reviewed_data = Column(JSON)   # After user edits
    finalized_data = Column(JSON)  # Final approved

    # Timing
    created_at = Column(DateTime, default=datetime.utcnow)
    started_at = Column(DateTime)
    completed_at = Column(DateTime)
    finalized_at = Column(DateTime)

    document = relationship("Document", back_populates="jobs")
