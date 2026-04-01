import json
import asyncio
import redis.asyncio as aioredis
import redis as sync_redis
from app.core.config import settings

# Async Redis for FastAPI
async_redis_pool = None


async def get_async_redis() -> aioredis.Redis:
    global async_redis_pool
    if async_redis_pool is None:
        async_redis_pool = aioredis.from_url(
            settings.REDIS_URL,
            encoding="utf-8",
            decode_responses=True,
        )
    return async_redis_pool


# Sync Redis for Celery workers
def get_sync_redis() -> sync_redis.Redis:
    return sync_redis.from_url(
        settings.REDIS_URL,
        encoding="utf-8",
        decode_responses=True,
    )


PROGRESS_CHANNEL_PREFIX = "job:progress:"
JOB_STATUS_KEY_PREFIX = "job:status:"


def get_progress_channel(job_id: str) -> str:
    return f"{PROGRESS_CHANNEL_PREFIX}{job_id}"


def get_status_key(job_id: str) -> str:
    return f"{JOB_STATUS_KEY_PREFIX}{job_id}"


def publish_progress_sync(job_id: str, event: str, data: dict):
    """Publish a progress event from a Celery worker (sync)."""
    r = get_sync_redis()
    payload = json.dumps({"event": event, "job_id": job_id, **data})
    channel = get_progress_channel(job_id)
    r.publish(channel, payload)
    # Also store latest status in Redis for polling clients
    r.setex(get_status_key(job_id), 3600, payload)


async def get_job_status_from_redis(job_id: str) -> dict | None:
    r = await get_async_redis()
    raw = await r.get(get_status_key(job_id))
    if raw:
        return json.loads(raw)
    return None
