.PHONY: up down build logs shell-backend shell-worker clean test

# ─── Docker ───────────────────────────────────────────────────────────────────

up:
	docker compose up --build -d
	@echo "Services starting..."
	@echo "  Frontend:  http://localhost:3000"
	@echo "  Backend:   http://localhost:8000"
	@echo "  API Docs:  http://localhost:8000/docs"
	@echo "  Flower:    http://localhost:5555"

down:
	docker compose down

build:
	docker compose build --no-cache

logs:
	docker compose logs -f

logs-worker:
	docker compose logs -f worker

logs-backend:
	docker compose logs -f backend

# ─── Shells ───────────────────────────────────────────────────────────────────

shell-backend:
	docker compose exec backend bash

shell-worker:
	docker compose exec worker bash

shell-db:
	docker compose exec postgres psql -U docflow -d docflow_db

# ─── Development ──────────────────────────────────────────────────────────────

dev-backend:
	cd backend && uvicorn app.main:app --reload --port 8000

dev-worker:
	cd backend && celery -A app.workers.celery_app worker --loglevel=info --concurrency=2

dev-flower:
	cd backend && celery -A app.workers.celery_app flower --port=5555

dev-frontend:
	cd frontend && npm run dev

# ─── Database ─────────────────────────────────────────────────────────────────

db-reset:
	docker compose exec postgres psql -U docflow -d docflow_db -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
	@echo "Database reset. Restart backend to recreate tables."

# ─── Cleanup ──────────────────────────────────────────────────────────────────

clean:
	docker compose down -v --remove-orphans
	find backend -name "__pycache__" -type d -exec rm -rf {} + 2>/dev/null; true
	find backend -name "*.pyc" -delete 2>/dev/null; true
	rm -rf frontend/.next frontend/node_modules

# ─── Tests ────────────────────────────────────────────────────────────────────

test:
	cd backend && python -m pytest tests/ -v

test-api:
	@echo "Testing health endpoint..."
	curl -s http://localhost:8000/api/v1/health | python3 -m json.tool
	@echo "\nTesting document list..."
	curl -s "http://localhost:8000/api/v1/documents?page=1&page_size=5" | python3 -m json.tool

upload-sample:
	@echo "Uploading sample files..."
	curl -X POST http://localhost:8000/api/v1/documents/upload \
		-F "files=@samples/sample_report.txt" \
		-F "files=@samples/sample_data.csv" \
		-F "files=@samples/sample_notes.md" | python3 -m json.tool
