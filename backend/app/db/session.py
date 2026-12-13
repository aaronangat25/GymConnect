import os
from collections.abc import AsyncGenerator
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy import pool
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import get_settings


def normalize_async_database_url(raw_url: str) -> tuple[str, dict[str, Any]]:
    """Accept standard Supabase/Render `postgresql://` or `postgres://` URIs cleanly.

    Converts the driver scheme to `postgresql+asyncpg://`, translates libpq `sslmode`
    query params into asyncpg `connect_args["ssl"]`, and disables prepared statement
    caching for Supabase Supavisor poolers.
    """
    url = raw_url.strip()
    if url.startswith("postgres://"):
        url = "postgresql+asyncpg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+asyncpg://" + url[len("postgresql://") :]

    connect_args: dict[str, Any] = {}
    if url.startswith("postgresql+asyncpg://"):
        parts = urlsplit(url)
        query_items = dict(parse_qsl(parts.query, keep_blank_values=True))

        sslmode = query_items.pop("sslmode", None)
        if sslmode and sslmode.lower() in {"require", "verify-ca", "verify-full", "prefer"}:
            connect_args["ssl"] = "require"

        if (
            ":6543" in parts.netloc
            or "pooler.supabase.com" in parts.netloc
            or os.getenv("VERCEL") == "1"
        ):
            connect_args["statement_cache_size"] = 0

        url = urlunsplit(
            (parts.scheme, parts.netloc, parts.path, urlencode(query_items), parts.fragment)
        )

    return url, connect_args


def _build_engine_kwargs(database_url: str) -> tuple[str, dict[str, Any]]:
    url, connect_args = normalize_async_database_url(database_url)
    kwargs: dict[str, Any] = {
        "echo": False,
        "pool_pre_ping": True,
    }
    if connect_args:
        kwargs["connect_args"] = connect_args
    # Serverless runtimes (Vercel Functions) should not retain cross-loop pooled connections
    if os.getenv("VERCEL") == "1" and url.startswith("postgresql+asyncpg://"):
        kwargs["poolclass"] = pool.NullPool
    return url, kwargs


def create_engine_from_settings(database_url: str | None = None) -> AsyncEngine:
    raw_url = database_url or get_settings().database_url
    url, kwargs = _build_engine_kwargs(raw_url)
    return create_async_engine(url, **kwargs)


engine: AsyncEngine = create_engine_from_settings()
AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        yield session
