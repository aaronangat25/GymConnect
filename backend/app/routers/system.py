from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError
from app.db.session import get_db
from app.schemas.system import DemoResetResponse, HealthResponse
from app.services.ai_service import invalidate_ai_snapshot_cache
from app.services.demo_seed import seed_demo_data

router = APIRouter(tags=["System"])

_last_demo_reset_at: datetime | None = None
_DEMO_RESET_COOLDOWN = timedelta(seconds=60)


def reset_demo_rate_limiter_for_tests() -> None:
    global _last_demo_reset_at
    _last_demo_reset_at = None


@router.get("/health", response_model=HealthResponse)
async def health_check(db: AsyncSession = Depends(get_db)) -> HealthResponse:
    settings = get_settings()
    db_status = "ok"
    try:
        await db.execute(text("SELECT 1"))
    except Exception:
        db_status = "error"

    return HealthResponse(
        status="ok" if db_status == "ok" else "degraded",
        service=settings.app_name,
        database=db_status,  # type: ignore[arg-type]
        demo_mode=settings.demo_mode,
        timestamp=datetime.now(UTC),
    )


@router.post("/demo/reset", response_model=DemoResetResponse)
async def demo_reset(db: AsyncSession = Depends(get_db)) -> DemoResetResponse:
    global _last_demo_reset_at
    settings = get_settings()

    if not settings.demo_mode:
        raise AppError(
            status_code=403,
            code="DEMO_MODE_DISABLED",
            message="Demo reset is disabled outside DEMO_MODE.",
        )

    now = datetime.now(UTC)
    if _last_demo_reset_at is not None and (now - _last_demo_reset_at) < _DEMO_RESET_COOLDOWN:
        retry_after = int((_DEMO_RESET_COOLDOWN - (now - _last_demo_reset_at)).total_seconds()) + 1
        raise AppError(
            status_code=429,
            code="RATE_LIMITED",
            message="Demo data was recently reset. Please wait before resetting again.",
            details={"retry_after_seconds": retry_after},
        )

    counts = await seed_demo_data(db, force_reset=True)
    invalidate_ai_snapshot_cache()
    _last_demo_reset_at = now
    return DemoResetResponse(
        status="reset_complete",
        branches_seeded=counts["branches_seeded"],
        plans_seeded=counts["plans_seeded"],
        users_seeded=counts["users_seeded"],
        products_seeded=counts["products_seeded"],
        timestamp=now,
    )
