# ⚡ DocFlow — Async Document Processing Workflow System

A production-style full-stack application for uploading, processing, reviewing, and exporting documents — powered by asynchronous background workers with real-time progress tracking.

---

## Demo Flow

```
Upload Document → Background Processing (Celery) → Redis Pub/Sub Progress Events
      ↓                                                         ↓
  PostgreSQL                                        SSE Stream → Frontend Live UI
      ↓
Review & Edit Extracted Data → Finalize → Export (JSON / CSV)
```

---

## Architecture Overview

```
┌──────────────────────────────────────────────────────────────────┐
│                        Client (Browser)                          │
│              Next.js + TypeScript + Tailwind CSS                 │
│                                                                  │
│   Upload Page  →  Dashboard  →  Job Detail (SSE Progress)       │
└────────────────────────┬─────────────────────────────────────────┘
                         │  HTTP / SSE
┌────────────────────────▼─────────────────────────────────────────┐
│                    FastAPI Backend (Python)                       │
│                                                                  │
│  POST /upload  →  Create Document + Job  →  Enqueue Celery Task  │
│  GET  /jobs/:id/progress/stream  →  Redis Pub/Sub → SSE          │
│  PUT  /jobs/:id/review           →  Save user edits              │
│  POST /jobs/:id/finalize         →  Lock final result            │
│  GET  /jobs/:id/export/json|csv  →  Download                     │
└───────┬───────────────────────────────┬──────────────────────────┘
        │ SQLAlchemy (async)            │ Redis Pub/Sub
┌───────▼──────────┐         ┌──────────▼──────────────────────────┐
│   PostgreSQL     │         │              Redis                   │
│                  │         │                                      │
│  documents       │         │  Broker (DB 1)  - Celery tasks      │
│  processing_jobs │         │  Backend (DB 2) - Task results      │
│                  │         │  Pub/Sub (DB 0) - Progress events   │
└──────────────────┘         └──────────┬──────────────────────────┘
                                        │ Consume
                             ┌──────────▼──────────────────────────┐
                             │         Celery Worker                │
                             │                                      │
                             │  process_document task:              │
                             │  1. Received (5%)                    │
                             │  2. Parsing Started (20%)            │
                             │  3. Parsing Completed (40%)          │
                             │  4. Extraction Started (55%)         │
                             │  5. Extraction Completed (75%)       │
                             │  6. Storing (90%)                    │
                             │  7. Completed (100%)                 │
                             │                                      │
                             │  → Publishes Redis Pub/Sub events    │
                             │    at each stage                     │
                             └─────────────────────────────────────┘
```

### Component Breakdown

| Layer | Technology | Purpose |
|-------|-----------|---------|
| Frontend | Next.js 14, TypeScript, Tailwind | Upload, dashboard, progress, review, export |
| API | FastAPI (Python 3.11) | REST endpoints, SSE streaming, business logic |
| Database | PostgreSQL 15 | Persistent storage for documents and jobs |
| Queue | Celery 5.4 | Async task execution, retry logic |
| Broker | Redis (DB 1) | Celery message broker |
| Pub/Sub | Redis (DB 0) | Real-time progress events from worker → API → frontend |
| Task Results | Redis (DB 2) | Celery result backend |
| Monitoring | Flower | Celery task monitoring UI |

---

## Features

### Mandatory
- ✅ Upload one or more documents (PDF, DOCX, TXT, CSV, XLSX, MD)
- ✅ PostgreSQL persistence for documents and jobs
- ✅ Celery background processing (never in request-response cycle)
- ✅ Redis Pub/Sub progress events from worker
- ✅ Job states: Queued → Processing → Completed → Failed → Finalized
- ✅ Live progress via Server-Sent Events (SSE) + polling fallback
- ✅ Dashboard with search, filter by status, and sorting
- ✅ Document detail + review/edit page
- ✅ Finalization of reviewed output
- ✅ Retry for failed jobs
- ✅ Export as JSON and CSV

### Bonus
- ✅ Docker Compose setup (full stack)
- ✅ Flower monitoring dashboard
- ✅ Idempotent retry handling (retry_count tracking, job state reset)
- ✅ File storage abstraction (UPLOAD_DIR config)
- ✅ Large file protection (50MB limit, streaming upload)
- ✅ Clean deployment-ready structure
- ✅ Graceful error handling with error_message persistence

---

## Processing Stages

Each document goes through these stages published via Redis Pub/Sub:

| Event | Progress | Description |
|-------|----------|-------------|
| `job_started` | 5% | Worker picks up the task |
| `document_parsing_started` | 20% | Reading file content |
| `document_parsing_completed` | 40% | Text extracted |
| `field_extraction_started` | 55% | Analyzing content |
| `field_extraction_completed` | 75% | Title, category, keywords generated |
| `storing_result` | 90% | Saving to PostgreSQL |
| `job_completed` | 100% | Done ✓ |

Extracted fields:
- **Title** — derived from filename
- **Category** — inferred from content (Financial, Legal, Technical, etc.)
- **Summary** — first meaningful sentences from the document
- **Keywords** — top-10 by frequency (excluding stop words)
- **Metadata** — file size, word count, MD5 checksum, MIME type

---

## Setup Instructions

### Prerequisites
- Docker + Docker Compose
- OR: Python 3.11+, Node.js 20+, PostgreSQL 15, Redis 7

### Option 1: Docker Compose (Recommended)

```bash
# Clone the repository
git clone <repo-url>
cd docflow

# Start all services
docker compose up --build

# Services:
# Frontend:  http://localhost:3000
# Backend:   http://localhost:8000
# API Docs:  http://localhost:8000/docs
# Flower:    http://localhost:5555
```

### Option 2: Local Development

#### Backend

```bash
cd backend

# Create virtual environment
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Copy env file
cp .env.example .env
# Edit .env to point to your local Postgres and Redis

# Create uploads directory
mkdir -p uploads

# Run FastAPI server
uvicorn app.main:app --reload --port 8000
```

#### Celery Worker (separate terminal)

```bash
cd backend
source venv/bin/activate

celery -A app.workers.celery_app worker --loglevel=info --concurrency=4
```

#### Flower (optional, separate terminal)

```bash
cd backend
source venv/bin/activate

celery -A app.workers.celery_app flower --port=5555
```

#### Frontend

```bash
cd frontend

npm install

# Copy env file
cp .env.example .env.local
# NEXT_PUBLIC_API_URL=http://localhost:8000

npm run dev
# Frontend: http://localhost:3000
```

---

## API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/v1/documents/upload` | Upload one or more files |
| `GET` | `/api/v1/documents` | List with search/filter/sort/pagination |
| `GET` | `/api/v1/documents/{id}` | Get document detail |
| `GET` | `/api/v1/jobs/{id}` | Get job detail with extracted data |
| `GET` | `/api/v1/jobs/{id}/progress/stream` | SSE stream for live progress |
| `GET` | `/api/v1/jobs/{id}/progress` | Polling endpoint for progress |
| `PUT` | `/api/v1/jobs/{id}/review` | Update reviewed/edited data |
| `POST` | `/api/v1/jobs/{id}/finalize` | Finalize the job output |
| `POST` | `/api/v1/jobs/{id}/retry` | Retry a failed job |
| `GET` | `/api/v1/jobs/{id}/export/json` | Export as JSON |
| `GET` | `/api/v1/jobs/{id}/export/csv` | Export as CSV |
| `GET` | `/api/v1/documents/export/all` | Bulk export all finalized |
| `GET` | `/api/v1/health` | Health check |

Full interactive docs: `http://localhost:8000/docs`

---

## Database Schema

```sql
documents
├── id          UUID PRIMARY KEY
├── original_filename  VARCHAR
├── stored_filename    VARCHAR (UUID-based, prevents collisions)
├── file_path          VARCHAR
├── file_size          INTEGER
├── file_type          VARCHAR (.pdf, .docx, etc.)
├── mime_type          VARCHAR
├── uploaded_at        TIMESTAMP
└── updated_at         TIMESTAMP

processing_jobs
├── id              UUID PRIMARY KEY
├── document_id     UUID FK → documents
├── celery_task_id  VARCHAR
├── status          ENUM(queued|processing|completed|failed|finalized)
├── current_stage   ENUM(received|parsing_started|...|completed|failed)
├── progress_pct    FLOAT
├── error_message   TEXT
├── retry_count     INTEGER
├── extracted_data  JSONB  ← raw worker output
├── reviewed_data   JSONB  ← after user edits
├── finalized_data  JSONB  ← locked final output
├── created_at      TIMESTAMP
├── started_at      TIMESTAMP
├── completed_at    TIMESTAMP
└── finalized_at    TIMESTAMP
```

---

## Assumptions & Tradeoffs

### Assumptions
- Documents are user-uploaded files — no external ingestion required
- Processing logic is simulated (keyword extraction, categorization) rather than using ML/OCR
- Single tenant — no authentication implemented (bonus item noted)
- File storage is local disk — production would use S3 or GCS

### Tradeoffs
- **SSE over WebSocket**: Simpler to implement and sufficient for unidirectional progress streams; WebSockets would be needed for bidirectional communication
- **Sync SQLAlchemy in Celery workers**: Celery doesn't support asyncio natively, so workers use psycopg2 sync driver while the API uses asyncpg
- **Redis DB separation**: Using separate Redis DBs (0/1/2) for Pub/Sub, broker, and results avoids key conflicts and simplifies cleanup
- **In-memory job status cache**: The latest progress event is cached in Redis with a 1-hour TTL — this means polling clients can get status without subscribing to Pub/Sub
- **No file deduplication**: Same file uploaded twice creates separate documents intentionally (different processing runs are valid)

### Limitations
- No authentication/authorization
- File storage is local (not cloud) — doesn't persist across container rebuilds without the volume
- Text extraction is basic (no OCR for scanned PDFs)
- No cancellation support (Celery task revoke is possible but not wired to UI)
- Flower has no auth (don't expose in production)

---

## AI Tools

Claude AI (claude.ai) was used to assist with:
- Boilerplate generation for FastAPI route structure
- Celery task pattern reference
- Tailwind CSS utility class combinations

All architectural decisions, async patterns, Redis Pub/Sub design, and system integration were designed and reviewed manually.

---

## Sample Files for Testing

The `samples/` directory contains test files:
- `sample_report.txt` — a text report
- `sample_data.csv` — a CSV dataset
- `sample_notes.md` — Markdown document

---

## Project Structure

```
docflow/
├── docker-compose.yml
├── README.md
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── .env.example
│   └── app/
│       ├── main.py              # FastAPI app + lifespan
│       ├── api/
│       │   └── routes.py        # All API endpoints
│       ├── core/
│       │   ├── config.py        # Pydantic settings
│       │   ├── database.py      # Async SQLAlchemy setup
│       │   └── redis_client.py  # Redis + Pub/Sub utilities
│       ├── models/
│       │   └── document.py      # SQLAlchemy ORM models
│       ├── schemas/
│       │   └── document.py      # Pydantic request/response schemas
│       ├── services/
│       │   └── document_service.py  # Business logic layer
│       └── workers/
│           ├── celery_app.py    # Celery configuration
│           └── tasks.py         # Document processing task
└── frontend/
    ├── Dockerfile
    ├── package.json
    ├── next.config.js
    ├── tailwind.config.js
    └── src/
        ├── app/
        │   ├── layout.tsx           # Root layout + header
        │   ├── page.tsx             # Dashboard
        │   ├── upload/page.tsx      # Upload page
        │   ├── jobs/[id]/page.tsx   # Job detail + progress
        │   └── documents/[id]/page.tsx
        ├── components/
        │   └── ui/
        │       ├── StatusBadge.tsx
        │       └── ProgressBar.tsx
        ├── hooks/
        │   └── useJobProgress.ts    # SSE hook
        ├── lib/
        │   ├── api.ts               # Axios API client
        │   └── utils.ts             # Helpers
        ├── types/
        │   └── index.ts             # TypeScript types
        └── styles/
            └── globals.css          # Design system + CSS variables
```
