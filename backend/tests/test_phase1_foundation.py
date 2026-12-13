from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import get_settings
from app.core.dependencies import require_branch_scope
from app.core.errors import AppError
from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    sign_qr_payload,
    verify_password,
    verify_qr_signature,
)
from app.db.base import Base
from app.models import Branch, BranchInventory, MembershipPlan, Product, User, UserRole
from app.services.demo_seed import BRANCH_IDS, seed_demo_data


def test_all_18_tables_registered_in_metadata() -> None:
    expected_tables = {
        "branches",
        "users",
        "refresh_tokens",
        "membership_plans",
        "memberships",
        "membership_freezes",
        "access_logs",
        "coach_profiles",
        "coach_branches",
        "coach_bookings",
        "products",
        "branch_inventory",
        "orders",
        "order_items",
        "payments",
        "notifications",
        "member_feedback",
        "audit_logs",
    }
    assert expected_tables == set(Base.metadata.tables.keys())


def test_security_helpers_password_jwt_and_qr_hmac() -> None:
    hashed = hash_password("StrongPass123!")
    assert hashed != "StrongPass123!"
    assert verify_password("StrongPass123!", hashed) is True
    assert verify_password("WrongPass", hashed) is False

    uid = uuid4()
    bid = BRANCH_IDS["IP-BAC"]
    token = create_access_token(user_id=uid, role=UserRole.FRONT_DESK.value, branch_id=bid)
    decoded = decode_access_token(token)
    assert decoded["sub"] == str(uid)
    assert decoded["role"] == "front_desk"
    assert decoded["branch_id"] == str(bid)

    signed = sign_qr_payload(f"qr:{uid}:nonce123")
    assert verify_qr_signature(signed) == f"qr:{uid}:nonce123"
    assert verify_qr_signature(signed + "tampered") is None


def test_require_branch_scope_enforces_isolation() -> None:
    desk_user = User(
        full_name="Front Desk",
        email="desk@example.com",
        password_hash="x",
        role=UserRole.FRONT_DESK,
        branch_id=BRANCH_IDS["IP-BAC"],
    )
    admin_user = User(
        full_name="Super Admin",
        email="admin@example.com",
        password_hash="x",
        role=UserRole.SUPER_ADMIN,
        branch_id=None,
    )

    assert require_branch_scope(desk_user, None) == BRANCH_IDS["IP-BAC"]
    assert require_branch_scope(desk_user, BRANCH_IDS["IP-BAC"]) == BRANCH_IDS["IP-BAC"]
    with pytest.raises(AppError) as exc_info:
        require_branch_scope(desk_user, BRANCH_IDS["IP-MAK"])
    assert exc_info.value.status_code == 403
    assert exc_info.value.code == "CROSS_BRANCH_FORBIDDEN"

    assert require_branch_scope(admin_user, None) is None
    assert require_branch_scope(admin_user, BRANCH_IDS["IP-MAK"]) == BRANCH_IDS["IP-MAK"]


async def test_health_endpoint_ok(client: AsyncClient) -> None:
    resp = await client.get("/api/v1/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["database"] == "ok"
    assert body["demo_mode"] is True
    assert "X-Request-ID" in resp.headers


async def test_seed_is_idempotent_and_populates_4_branches(
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with test_session_factory() as session:
        first = await seed_demo_data(session, force_reset=False)
        second = await seed_demo_data(session, force_reset=False)
        assert first == second
        assert first["branches_seeded"] == 4
        assert first["plans_seeded"] == 6
        assert first["products_seeded"] == 8

        branch_count = await session.scalar(select(func.count()).select_from(Branch))
        inv_count = await session.scalar(select(func.count()).select_from(BranchInventory))
        plan_count = await session.scalar(select(func.count()).select_from(MembershipPlan))
        product_count = await session.scalar(select(func.count()).select_from(Product))
        assert branch_count == 4
        assert plan_count == 6
        assert product_count == 8
        assert inv_count == 32  # 8 products x 4 branches


async def test_demo_reset_guarded_and_rate_limited(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Disabled outside DEMO_MODE
    monkeypatch.setenv("DEMO_MODE", "false")
    get_settings.cache_clear()
    forbidden = await client.post("/api/v1/demo/reset")
    assert forbidden.status_code == 403
    assert forbidden.json()["error"]["code"] == "DEMO_MODE_DISABLED"

    # Enabled in DEMO_MODE: first reset succeeds, immediate retry hits 429 cooldown
    monkeypatch.setenv("DEMO_MODE", "true")
    get_settings.cache_clear()
    ok = await client.post("/api/v1/demo/reset")
    assert ok.status_code == 200
    data = ok.json()
    assert data["status"] == "reset_complete"
    assert data["branches_seeded"] == 4

    throttled = await client.post("/api/v1/demo/reset")
    assert throttled.status_code == 429
    assert throttled.json()["error"]["code"] == "RATE_LIMITED"
