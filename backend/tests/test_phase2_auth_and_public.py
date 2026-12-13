from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models.core import User
from app.models.enums import UserStatus
from app.services.demo_seed import BRANCH_IDS, DEMO_PASSWORD, seed_demo_data


@pytest.fixture
async def seeded_client(
    client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> AsyncClient:
    async with test_session_factory() as session:
        await seed_demo_data(session, force_reset=True)
    return client


async def test_register_happy_path_and_validations(seeded_client: AsyncClient) -> None:
    # Missing consent -> 400 CONSENT_REQUIRED
    no_consent = await seeded_client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Test Member",
            "email": "NoConsent@IronPulse.ph",
            "phone": "+639179990001",
            "password": "Password1",
            "consent_accepted": False,
        },
    )
    assert no_consent.status_code == 400
    assert no_consent.json()["error"]["code"] == "CONSENT_REQUIRED"

    # Password without digit -> 422 VALIDATION_ERROR
    weak_pw = await seeded_client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Weak Pass",
            "email": "weak@ironpulse.ph",
            "password": "NoDigitsHere",
            "consent_accepted": True,
        },
    )
    assert weak_pw.status_code == 422
    assert weak_pw.json()["error"]["code"] == "VALIDATION_ERROR"

    # Happy path registration -> 201 + cookie + lowercase email
    reg = await seeded_client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Jamie Villanueva",
            "email": "Jamie.V@IronPulse.PH",
            "phone": "+639179990010",
            "password": "StrongPass2026",
            "home_branch_id": str(BRANCH_IDS["IP-BAC"]),
            "consent_accepted": True,
        },
    )
    assert reg.status_code == 201
    body = reg.json()
    assert body["token_type"] == "bearer"
    assert body["expires_in_seconds"] == 900
    assert body["access_token"]
    assert body["user"]["email"] == "jamie.v@ironpulse.ph"
    assert body["user"]["role"] == "customer"
    assert body["user"]["branch_id"] == str(BRANCH_IDS["IP-BAC"])
    assert body["user"]["branch_name"] == "IronPulse Bacoor Flagship"
    assert body["user"]["status"] == "active"
    assert body["user"]["unread_notifications_count"] == 0
    assert reg.cookies.get("gc_refresh_token")

    # Duplicate email (case-insensitive) -> 409 EMAIL_EXISTS
    dup_email = await seeded_client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Duplicate Email",
            "email": "JAMIE.V@ironpulse.ph",
            "phone": "+639179990011",
            "password": "StrongPass2026",
            "consent_accepted": True,
        },
    )
    assert dup_email.status_code == 409
    assert dup_email.json()["error"]["code"] == "EMAIL_EXISTS"

    # Duplicate phone -> 409 PHONE_EXISTS
    dup_phone = await seeded_client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Duplicate Phone",
            "email": "unique.email@ironpulse.ph",
            "phone": "+639179990010",
            "password": "StrongPass2026",
            "consent_accepted": True,
        },
    )
    assert dup_phone.status_code == 409
    assert dup_phone.json()["error"]["code"] == "PHONE_EXISTS"


async def test_login_email_phone_bad_password_and_suspended(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    # Login via email (mixed case)
    email_login = await seeded_client.post(
        "/api/v1/auth/login",
        json={"identifier": "MEMBER.ALEX@ironpulse.ph", "password": DEMO_PASSWORD},
    )
    assert email_login.status_code == 200
    data = email_login.json()
    assert data["user"]["email"] == "member.alex@ironpulse.ph"
    assert data["user"]["branch_name"] == "IronPulse Bacoor Flagship"
    assert data["user"]["unread_notifications_count"] == 1
    assert email_login.cookies.get("gc_refresh_token")

    # Login via phone
    phone_login = await seeded_client.post(
        "/api/v1/auth/login",
        json={"identifier": "+639171000007", "password": DEMO_PASSWORD},
    )
    assert phone_login.status_code == 200
    assert phone_login.json()["user"]["email"] == "member.alex@ironpulse.ph"

    # Bad password -> 401 INVALID_CREDENTIALS
    bad_pw = await seeded_client.post(
        "/api/v1/auth/login",
        json={"identifier": "member.alex@ironpulse.ph", "password": "WrongPassword1"},
    )
    assert bad_pw.status_code == 401
    assert bad_pw.json()["error"]["code"] == "INVALID_CREDENTIALS"

    # Suspended user -> 403 ACCOUNT_SUSPENDED
    async with test_session_factory() as session:
        user = await session.scalar(select(User).where(User.email == "carlo.dizon@ironpulse.ph"))
        assert user is not None
        user.status = UserStatus.SUSPENDED
        await session.commit()

    suspended = await seeded_client.post(
        "/api/v1/auth/login",
        json={"identifier": "carlo.dizon@ironpulse.ph", "password": DEMO_PASSWORD},
    )
    assert suspended.status_code == 403
    assert suspended.json()["error"]["code"] == "ACCOUNT_SUSPENDED"


async def test_refresh_rotation_replay_rejection_and_logout(seeded_client: AsyncClient) -> None:
    # Refresh without cookie -> 401
    no_cookie = await seeded_client.post("/api/v1/auth/refresh")
    assert no_cookie.status_code == 401
    assert no_cookie.json()["error"]["code"] == "INVALID_REFRESH_TOKEN"

    # Login to get initial refresh cookie
    login_resp = await seeded_client.post(
        "/api/v1/auth/login",
        json={"identifier": "member.alex@ironpulse.ph", "password": DEMO_PASSWORD},
    )
    assert login_resp.status_code == 200
    first_refresh_token = login_resp.cookies.get("gc_refresh_token")
    assert first_refresh_token is not None

    # Rotate refresh token -> 200 with a fresh token
    rotated = await seeded_client.post("/api/v1/auth/refresh")
    assert rotated.status_code == 200
    second_refresh_token = rotated.cookies.get("gc_refresh_token")
    assert second_refresh_token is not None
    assert second_refresh_token != first_refresh_token
    assert rotated.json()["access_token"]

    # Replay of first (now revoked) refresh token -> 401 INVALID_REFRESH_TOKEN
    seeded_client.cookies.set("gc_refresh_token", first_refresh_token, path="/api/v1/auth")
    replay = await seeded_client.post("/api/v1/auth/refresh")
    assert replay.status_code == 401
    assert replay.json()["error"]["code"] == "INVALID_REFRESH_TOKEN"

    # Logout with active second refresh token revokes it
    seeded_client.cookies.set("gc_refresh_token", second_refresh_token, path="/api/v1/auth")
    logout_resp = await seeded_client.post("/api/v1/auth/logout")
    assert logout_resp.status_code == 200
    assert logout_resp.json() == {"status": "logged_out"}

    # Reusing token after logout -> 401 INVALID_REFRESH_TOKEN
    seeded_client.cookies.set("gc_refresh_token", second_refresh_token, path="/api/v1/auth")
    after_logout = await seeded_client.post("/api/v1/auth/refresh")
    assert after_logout.status_code == 401
    assert after_logout.json()["error"]["code"] == "INVALID_REFRESH_TOKEN"


async def test_auth_me_with_and_without_jwt(seeded_client: AsyncClient) -> None:
    unauth = await seeded_client.get("/api/v1/auth/me")
    assert unauth.status_code == 401
    assert unauth.json()["error"]["code"] == "UNAUTHORIZED"

    login_resp = await seeded_client.post(
        "/api/v1/auth/login",
        json={"identifier": "member.alex@ironpulse.ph", "password": DEMO_PASSWORD},
    )
    access_token = login_resp.json()["access_token"]

    me_resp = await seeded_client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert me_resp.status_code == 200
    profile = me_resp.json()
    assert profile["email"] == "member.alex@ironpulse.ph"
    assert profile["role"] == "customer"
    assert profile["branch_id"] == str(BRANCH_IDS["IP-BAC"])
    assert profile["branch_name"] == "IronPulse Bacoor Flagship"
    assert profile["unread_notifications_count"] == 1


async def test_public_branches_and_branch_detail(seeded_client: AsyncClient) -> None:
    resp = await seeded_client.get("/api/v1/branches")
    assert resp.status_code == 200
    branches = resp.json()
    assert len(branches) == 4
    assert [b["code"] for b in branches] == ["IP-ALA", "IP-BAC", "IP-BGC", "IP-MAK"]

    by_code = {b["code"]: b for b in branches}
    bacoor = by_code["IP-BAC"]
    assert bacoor["slug"] == "bacoor-flagship"
    assert bacoor["inside_count"] == 1
    assert bacoor["max_capacity"] == 90
    assert bacoor["occupancy_percent"] == 1
    assert bacoor["coach_count"] == 1
    assert isinstance(bacoor["latitude"], float)
    assert isinstance(bacoor["amenities"], list)

    # Branch detail valid
    detail = await seeded_client.get("/api/v1/branches/bacoor-flagship")
    assert detail.status_code == 200
    detail_body = detail.json()
    assert detail_body["code"] == "IP-BAC"
    assert detail_body["inside_count"] == 1
    assert len(detail_body["coaches"]) == 1
    assert detail_body["coaches"][0]["full_name"] == "Marco Reyes"
    assert detail_body["coaches"][0]["upcoming_open_slots_count"] == 1
    assert detail_body["coaches"][0]["next_open_slot"] is not None

    # Branch detail 404
    missing = await seeded_client.get("/api/v1/branches/does-not-exist")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "BRANCH_NOT_FOUND"


async def test_public_plans_and_coaches(seeded_client: AsyncClient) -> None:
    plans_resp = await seeded_client.get("/api/v1/plans")
    assert plans_resp.status_code == 200
    plans = plans_resp.json()
    assert len(plans) == 6
    assert plans[0]["is_walk_in"] is True
    assert plans[0]["code"] == "WALKIN-1D"

    # All coaches
    coaches_resp = await seeded_client.get("/api/v1/coaches")
    assert coaches_resp.status_code == 200
    coaches = coaches_resp.json()
    assert len(coaches) == 2
    by_name = {c["full_name"]: c for c in coaches}
    assert by_name["Marco Reyes"]["upcoming_open_slots_count"] == 1
    assert len(by_name["Marco Reyes"]["branches"]) == 2
    assert by_name["Marco Reyes"]["next_open_slot"]["branch_id"] == str(BRANCH_IDS["IP-BAC"])
    assert by_name["Bianca Lim"]["upcoming_open_slots_count"] == 1
    assert by_name["Bianca Lim"]["next_open_slot"]["branch_id"] == str(BRANCH_IDS["IP-MAK"])

    # Filter coaches by branch_id
    bacoor_coaches = await seeded_client.get(
        "/api/v1/coaches",
        params={"branch_id": str(BRANCH_IDS["IP-BAC"])},
    )
    assert bacoor_coaches.status_code == 200
    assert [c["full_name"] for c in bacoor_coaches.json()] == ["Marco Reyes"]

    # Filter coaches by specialty (case-insensitive substring)
    hiit_coaches = await seeded_client.get(
        "/api/v1/coaches",
        params={"specialty": "mobility"},
    )
    assert hiit_coaches.status_code == 200
    assert [c["full_name"] for c in hiit_coaches.json()] == ["Bianca Lim"]


async def test_public_shop_products_filters_and_low_stock(seeded_client: AsyncClient) -> None:
    # Default branch -> first active branch by code (IP-ALA)
    default_resp = await seeded_client.get("/api/v1/shop/products")
    assert default_resp.status_code == 200
    default_body = default_resp.json()
    assert default_body["branch_id"] == str(BRANCH_IDS["IP-ALA"])
    assert default_body["branch_name"] == "IronPulse Alabang Town"
    assert len(default_body["items"]) == 8

    # Specific branch (IP-BAC) with low-stock verification
    bacoor_resp = await seeded_client.get(
        "/api/v1/shop/products",
        params={"branch_id": str(BRANCH_IDS["IP-BAC"])},
    )
    assert bacoor_resp.status_code == 200
    bacoor_body = bacoor_resp.json()
    assert bacoor_body["branch_id"] == str(BRANCH_IDS["IP-BAC"])
    assert bacoor_body["branch_name"] == "IronPulse Bacoor Flagship"
    items_by_sku = {item["sku"]: item for item in bacoor_body["items"]}
    assert items_by_sku["SUP-WHEY-CHOC-2LB"]["stock_qty"] == 3
    assert items_by_sku["SUP-WHEY-CHOC-2LB"]["is_low_stock"] is True
    assert items_by_sku["SUP-WHEY-CHOC-2LB"]["nearest_expiry_date"] is not None
    assert items_by_sku["ACC-SHAKER-700ML"]["stock_qty"] == 4
    assert items_by_sku["ACC-SHAKER-700ML"]["is_low_stock"] is True
    assert items_by_sku["SUP-CREATINE-300G"]["stock_qty"] == 14
    assert items_by_sku["SUP-CREATINE-300G"]["is_low_stock"] is False

    # Category filter
    supplements = await seeded_client.get(
        "/api/v1/shop/products",
        params={"branch_id": str(BRANCH_IDS["IP-BAC"]), "category": "supplement"},
    )
    assert supplements.status_code == 200
    assert len(supplements.json()["items"]) == 3
    assert all(i["category"] == "supplement" for i in supplements.json()["items"])

    # Search filter (name + variant_label, case-insensitive)
    search_name = await seeded_client.get(
        "/api/v1/shop/products",
        params={"branch_id": str(BRANCH_IDS["IP-BAC"]), "search": "shaker"},
    )
    assert search_name.status_code == 200
    assert [i["sku"] for i in search_name.json()["items"]] == ["ACC-SHAKER-700ML"]

    search_variant = await seeded_client.get(
        "/api/v1/shop/products",
        params={"branch_id": str(BRANCH_IDS["IP-BAC"]), "search": "CHOCOLATE"},
    )
    assert search_variant.status_code == 200
    assert [i["sku"] for i in search_variant.json()["items"]] == ["SUP-WHEY-CHOC-2LB"]

    # Invalid branch_id -> 404 BRANCH_NOT_FOUND
    bad_branch = await seeded_client.get(
        "/api/v1/shop/products",
        params={"branch_id": str(uuid4())},
    )
    assert bad_branch.status_code == 404
    assert bad_branch.json()["error"]["code"] == "BRANCH_NOT_FOUND"
