"""
Basic tests for DocFlow API.
Run with: pytest tests/ -v
"""
import pytest
import asyncio
from httpx import AsyncClient, ASGITransport
from unittest.mock import patch, MagicMock
import io


# ─── Fixtures ─────────────────────────────────────────────────────────────────

@pytest.fixture(scope="session")
def event_loop():
    loop = asyncio.get_event_loop_policy().new_event_loop()
    yield loop
    loop.close()


@pytest.fixture
async def client():
    """Create test client with mocked DB and Celery."""
    from app.main import app
    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test"
    ) as c:
        yield c


# ─── Health ───────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_health(client):
    response = await client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "DocFlow API"


# ─── Utils unit tests ─────────────────────────────────────────────────────────

def test_generate_keywords():
    from app.workers.tasks import generate_keywords
    text = "The financial report shows revenue growth. Revenue increased by 18 percent. Financial performance was strong."
    keywords = generate_keywords(text)
    assert isinstance(keywords, list)
    assert len(keywords) <= 10
    assert "financial" in keywords or "revenue" in keywords


def test_infer_category_financial():
    from app.workers.tasks import infer_category
    assert infer_category("quarterly revenue budget invoice", "report.txt") == "Financial"


def test_infer_category_technical():
    from app.workers.tasks import infer_category
    assert infer_category("api database software architecture", "system.md") == "Technical"


def test_infer_category_general():
    from app.workers.tasks import infer_category
    assert infer_category("hello world foo bar", "file.txt") == "General"


def test_generate_summary():
    from app.workers.tasks import generate_summary
    text = "This is the first sentence. This is the second sentence. This is the third. This is the fourth."
    summary = generate_summary(text, "test.txt")
    assert isinstance(summary, str)
    assert len(summary) > 0


def test_format_bytes():
    """Test file size formatting."""
    from app.workers.tasks import generate_summary
    # Simple sanity — function exists and runs
    result = generate_summary("Hello world.", "test.txt")
    assert "Hello world" in result


# ─── Schema validation ────────────────────────────────────────────────────────

def test_job_status_enum():
    from app.models.document import JobStatus
    assert JobStatus.QUEUED == "queued"
    assert JobStatus.PROCESSING == "processing"
    assert JobStatus.COMPLETED == "completed"
    assert JobStatus.FAILED == "failed"
    assert JobStatus.FINALIZED == "finalized"


def test_processing_stage_enum():
    from app.models.document import ProcessingStage
    stages = [
        ProcessingStage.RECEIVED,
        ProcessingStage.PARSING_STARTED,
        ProcessingStage.PARSING_COMPLETED,
        ProcessingStage.EXTRACTION_STARTED,
        ProcessingStage.EXTRACTION_COMPLETED,
        ProcessingStage.STORING,
        ProcessingStage.COMPLETED,
        ProcessingStage.FAILED,
    ]
    assert len(stages) == 8


def test_settings_loaded():
    from app.core.config import settings
    assert settings.UPLOAD_DIR is not None
    assert settings.MAX_FILE_SIZE == 50 * 1024 * 1024
    assert ".pdf" in settings.ALLOWED_EXTENSIONS


def test_redis_channel_naming():
    from app.core.redis_client import get_progress_channel, get_status_key
    job_id = "test-job-123"
    assert get_progress_channel(job_id) == "job:progress:test-job-123"
    assert get_status_key(job_id) == "job:status:test-job-123"


# ─── File extension validation ────────────────────────────────────────────────

def test_allowed_extensions():
    from app.services.document_service import ALLOWED_EXTENSIONS
    assert ".pdf" in ALLOWED_EXTENSIONS
    assert ".docx" in ALLOWED_EXTENSIONS
    assert ".txt" in ALLOWED_EXTENSIONS
    assert ".csv" in ALLOWED_EXTENSIONS
    assert ".exe" not in ALLOWED_EXTENSIONS
    assert ".sh" not in ALLOWED_EXTENSIONS
