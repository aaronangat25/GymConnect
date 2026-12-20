import os
from collections.abc import AsyncGenerator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings
from app.db.base import Base
from app.db.session import get_db
from app.main import create_app
from app.routers.system import reset_demo_rate_limiter_for_tests
from app.services.ai_service import (
    invalidate_ai_snapshot_cache,
    reset_ai_rate_limiter_for_tests,
)
from app.services.auth_service import reset_auth_rate_limiter_for_tests
from app.services.qr_service import reset_qr_rate_limiters_for_tests


@pytest.fixture
async def test_session_factory() -> AsyncGenerator[async_sessionmaker[AsyncSession], None]:
    # Use Postgres in CI/Docker when TEST_DATABASE_URL is provided; otherwise fast in-memory SQLite
    db_url = os.getenv("TEST_DATABASE_URL", "sqlite+aiosqlite:///:memory:")
    engine = create_async_engine(db_url, future=True)

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    factory = async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )
    try:
        yield factory
    finally:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
        await engine.dispose()


@pytest.fixture
async def client(
    test_session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> AsyncGenerator[AsyncClient, None]:
    monkeypatch.setenv("DEMO_MODE", "true")
    get_settings.cache_clear()
    reset_demo_rate_limiter_for_tests()
    reset_qr_rate_limiters_for_tests()
    reset_ai_rate_limiter_for_tests()
    reset_auth_rate_limiter_for_tests()
    invalidate_ai_snapshot_cache()

    app = create_app()

    async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with test_session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = _override_get_db

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as async_client:
        yield async_client

    get_settings.cache_clear()
    reset_demo_rate_limiter_for_tests()
    reset_qr_rate_limiters_for_tests()
    reset_ai_rate_limiter_for_tests()
    reset_auth_rate_limiter_for_tests()
    invalidate_ai_snapshot_cache()
