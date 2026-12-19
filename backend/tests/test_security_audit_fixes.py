from datetime import UTC, date, datetime, time, timedelta, timezone
from decimal import Decimal
from uuid import uuid4

import pytest
from httpx import AsyncClient
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings, get_settings
from app.core.security import sign_payment_webhook
from app.models.coaching import CoachBooking
from app.models.commerce import Order, Payment, Product
from app.models.core import RefreshToken, User
from app.models.enums import (
    BookingStatus,
    MembershipStatus,
    OrderStatus,
    OrderType,
    PaymentMethod,
    PaymentRefType,
    PaymentStatus,
)
from app.models.membership import Membership, MembershipPlan
from app.services.demo_seed import BRANCH_IDS, DEMO_PASSWORD, seed_demo_data
from app.services.qr_service import build_signed_qr_token

MANILA_TZ = timezone(timedelta(hours=8))


@pytest.fixture
async def seeded_client(
    client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> AsyncClient:
    async with test_session_factory() as session:
        await seed_demo_data(session, force_reset=True)
    return client


async def _login_resp(client: AsyncClient, email: str) -> dict[str, str]:
    resp = await client.post(
        "/api/v1/auth/login",
        json={"identifier": email, "password": DEMO_PASSWORD},
    )
    assert resp.status_code == 200
    return {
        "access_token": str(resp.json()["access_token"]),
        "refresh_cookie": resp.cookies.get("gc_refresh_token", ""),
    }


async def _login_headers(client: AsyncClient, email: str) -> dict[str, str]:
    data = await _login_resp(client, email)
    return {"Authorization": f"Bearer {data['access_token']}"}


async def test_webhook_disabled_outside_demo_mode(
    seeded_client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    alex_headers = await _login_headers(seeded_client, "member.alex@ironpulse.ph")
    plans = {p["code"]: p for p in (await seeded_client.get("/api/v1/plans")).json()}
    sub = await seeded_client.post(
        "/api/v1/memberships/subscribe",
        headers=alex_headers,
        json={
            "plan_id": plans["STD-MONTHLY"]["id"],
            "home_branch_id": str(BRANCH_IDS["IP-BAC"]),
            "payment_method": "gcash",
        },
    )
    assert sub.status_code == 201
    body = sub.json()

    monkeypatch.setenv("DEMO_MODE", "false")
    get_settings.cache_clear()
    try:
        resp = await seeded_client.post(
            "/api/v1/payments/webhook/simulate",
            headers=alex_headers,
            json={
                "payment_id": body["payment_id"],
                "outcome": "paid",
                "signature": body["checkout_token"],
            },
        )
        assert resp.status_code == 403
        assert resp.json()["error"]["code"] == "DEMO_MODE_DISABLED"
    finally:
        monkeypatch.setenv("DEMO_MODE", "true")
        get_settings.cache_clear()


async def test_webhook_rejects_cash_and_unapproved_high_discount_and_amount_tamper(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    alex_headers = await _login_headers(seeded_client, "member.alex@ironpulse.ph")

    async with test_session_factory() as session:
        alex = await session.scalar(select(User).where(User.email == "member.alex@ironpulse.ph"))
        assert alex is not None
        cash_pay = Payment(
            receipt_number="RCP-SEC-CASH01",
            branch_id=BRANCH_IDS["IP-BAC"],
            user_id=alex.id,
            reference_type=PaymentRefType.MEMBERSHIP,
            reference_id=uuid4(),
            amount_php=Decimal("1200.00"),
            discount_amount_php=Decimal("0.00"),
            payment_method=PaymentMethod.CASH,
            status=PaymentStatus.PENDING,
        )
        disc_pay = Payment(
            receipt_number="RCP-SEC-DISC01",
            branch_id=BRANCH_IDS["IP-BAC"],
            user_id=alex.id,
            reference_type=PaymentRefType.ORDER,
            reference_id=uuid4(),
            amount_php=Decimal("700.00"),
            discount_amount_php=Decimal("250.00"),
            discount_reason="Pending manager discount",
            payment_method=PaymentMethod.GCASH,
            status=PaymentStatus.PENDING,
        )
        pos_order = Order(
            order_code="POS-SEC-001",
            branch_id=BRANCH_IDS["IP-BAC"],
            customer_id=alex.id,
            order_type=OrderType.POS_COUNTER,
            total_amount_php=Decimal("500.00"),
            order_status=OrderStatus.PENDING,
        )
        session.add_all([cash_pay, disc_pay, pos_order])
        await session.flush()
        pos_pay = Payment(
            receipt_number="RCP-SEC-POS01",
            branch_id=BRANCH_IDS["IP-BAC"],
            user_id=alex.id,
            reference_type=PaymentRefType.ORDER,
            reference_id=pos_order.id,
            amount_php=Decimal("500.00"),
            discount_amount_php=Decimal("0.00"),
            payment_method=PaymentMethod.GCASH,
            status=PaymentStatus.PENDING,
        )
        session.add(pos_pay)
        await session.commit()

        cash_sig = sign_payment_webhook(cash_pay.id, alex.id, cash_pay.amount_php)
        disc_sig = sign_payment_webhook(disc_pay.id, alex.id, disc_pay.amount_php)
        wrong_amt_sig = sign_payment_webhook(disc_pay.id, alex.id, Decimal("100.00"))
        cash_id = str(cash_pay.id)
        disc_id = str(disc_pay.id)
        pos_order_id = str(pos_order.id)

    cash_resp = await seeded_client.post(
        "/api/v1/payments/webhook/simulate",
        headers=alex_headers,
        json={"payment_id": cash_id, "outcome": "paid", "signature": cash_sig},
    )
    assert cash_resp.status_code == 400
    assert cash_resp.json()["error"]["code"] == "INVALID_PAYMENT_METHOD"

    disc_resp = await seeded_client.post(
        "/api/v1/payments/webhook/simulate",
        headers=alex_headers,
        json={"payment_id": disc_id, "outcome": "paid", "signature": disc_sig},
    )
    assert disc_resp.status_code == 403
    assert disc_resp.json()["error"]["code"] == "MANAGER_APPROVAL_REQUIRED"

    tamper_resp = await seeded_client.post(
        "/api/v1/payments/webhook/simulate",
        headers=alex_headers,
        json={"payment_id": disc_id, "outcome": "paid", "signature": wrong_amt_sig},
    )
    assert tamper_resp.status_code == 403
    assert tamper_resp.json()["error"]["code"] == "INVALID_WEBHOOK_SIGNATURE"

    my_orders = await seeded_client.get("/api/v1/orders/my", headers=alex_headers)
    assert my_orders.status_code == 200
    pos_entry = next(o for o in my_orders.json() if o["id"] == pos_order_id)
    assert pos_entry["checkout_token"] is None


async def test_staff_blocked_forcing_online_non_cash_order_to_paid(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    alex_headers = await _login_headers(seeded_client, "member.alex@ironpulse.ph")
    desk_headers = await _login_headers(seeded_client, "desk.bacoor@ironpulse.ph")
    mgr_headers = await _login_headers(seeded_client, "manager.bacoor@ironpulse.ph")

    async with test_session_factory() as session:
        creatine = await session.scalar(select(Product).where(Product.sku == "SUP-CREATINE-300G"))
        assert creatine is not None
        creatine_id = str(creatine.id)

    order_resp = await seeded_client.post(
        "/api/v1/orders",
        headers=alex_headers,
        json={
            "branch_id": str(BRANCH_IDS["IP-BAC"]),
            "payment_method": "gcash",
            "items": [{"product_id": creatine_id, "quantity": 1}],
        },
    )
    assert order_resp.status_code == 201
    order_id = order_resp.json()["id"]

    blocked = await seeded_client.patch(
        f"/api/v1/orders/{order_id}/status",
        headers=desk_headers,
        json={"status": "paid"},
    )
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "PAYMENT_CONFIRMATION_REQUIRED"

    allowed = await seeded_client.patch(
        f"/api/v1/orders/{order_id}/status",
        headers=mgr_headers,
        json={"status": "paid"},
    )
    assert allowed.status_code == 200
    assert allowed.json()["order_status"] == "paid"


async def test_offline_sync_rejects_unsigned_token_future_time_and_antipassback(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    desk_headers = await _login_headers(seeded_client, "desk.bacoor@ironpulse.ph")
    async with test_session_factory() as session:
        alex = await session.scalar(select(User).where(User.email == "member.alex@ironpulse.ph"))
        assert alex is not None
        mem = await session.scalar(select(Membership).where(Membership.user_id == alex.id))
        assert mem is not None
        mem_id = mem.id
        mem.is_inside = False
        mem.current_branch_id = None
        await session.commit()

    now = datetime.now(UTC)
    valid_token = build_signed_qr_token(mem_id, now + timedelta(minutes=1))

    resp = await seeded_client.post(
        "/api/v1/qr/sync",
        headers=desk_headers,
        json={
            "events": [
                {
                    "client_event_id": str(uuid4()),
                    "membership_id": str(mem_id),
                    "direction": "entry",
                    "scan_result": "allow",
                    "scanned_at": (now - timedelta(minutes=3)).isoformat(),
                },
                {
                    "client_event_id": str(uuid4()),
                    "membership_id": str(mem_id),
                    "token": "gc1:bad:sig:1234.forged",
                    "direction": "entry",
                    "scan_result": "allow",
                    "scanned_at": (now - timedelta(minutes=2)).isoformat(),
                },
                {
                    "client_event_id": str(uuid4()),
                    "membership_id": str(mem_id),
                    "token": valid_token,
                    "direction": "entry",
                    "scan_result": "allow",
                    "scanned_at": (now + timedelta(minutes=10)).isoformat(),
                },
                {
                    "client_event_id": str(uuid4()),
                    "membership_id": str(mem_id),
                    "token": valid_token,
                    "direction": "entry",
                    "scan_result": "allow",
                    "scanned_at": (now - timedelta(minutes=1)).isoformat(),
                },
                {
                    "client_event_id": str(uuid4()),
                    "membership_id": str(mem_id),
                    "token": valid_token,
                    "direction": "entry",
                    "scan_result": "allow",
                    "scanned_at": now.isoformat(),
                },
            ]
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    by_reason = [r["deny_reason"] for r in body["results"]]
    assert by_reason == [
        "INVALID_OFFLINE_TOKEN",
        "INVALID_OFFLINE_TOKEN",
        None,
        "ALREADY_INSIDE",
        "FUTURE_TIMESTAMP",
    ]
    assert body["synced_count"] == 1
    assert body["conflict_count"] == 4


async def test_cross_branch_manual_override_forbidden(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    desk_headers = await _login_headers(seeded_client, "desk.bacoor@ironpulse.ph")
    async with test_session_factory() as session:
        std_plan = await session.scalar(
            select(MembershipPlan).where(MembershipPlan.code == "STD-MONTHLY")
        )
        assert std_plan is not None
        makati_mem = Membership(
            user_id=None,
            plan_id=std_plan.id,
            home_branch_id=BRANCH_IDS["IP-MAK"],
            client_name="Makati Only Member",
            start_date=date.today(),
            end_date=date.today() + timedelta(days=30),
            status=MembershipStatus.ACTIVE,
            is_inside=False,
        )
        session.add(makati_mem)
        await session.commit()
        makati_mem_id = str(makati_mem.id)

    resp = await seeded_client.post(
        "/api/v1/qr/override",
        headers=desk_headers,
        json={
            "membership_id": makati_mem_id,
            "action": "entry",
            "override_reason": "Attempting cross-branch override.",
        },
    )
    assert resp.status_code == 403
    assert resp.json()["error"]["code"] == "CROSS_BRANCH_FORBIDDEN"


async def test_decide_payment_approval_paid_not_refunded_and_activates_membership(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    mgr_headers = await _login_headers(seeded_client, "manager.bacoor@ironpulse.ph")
    async with test_session_factory() as session:
        std_plan = await session.scalar(
            select(MembershipPlan).where(MembershipPlan.code == "STD-MONTHLY")
        )
        assert std_plan is not None
        pending_mem = Membership(
            user_id=None,
            plan_id=std_plan.id,
            home_branch_id=BRANCH_IDS["IP-BAC"],
            client_name="Counter Pending Member",
            start_date=date.today(),
            end_date=date.today() + timedelta(days=30),
            status=MembershipStatus.PENDING,
        )
        session.add(pending_mem)
        await session.flush()
        pending_pay = Payment(
            receipt_number="RCP-SEC-MEMAPP01",
            branch_id=BRANCH_IDS["IP-BAC"],
            user_id=None,
            reference_type=PaymentRefType.MEMBERSHIP,
            reference_id=pending_mem.id,
            amount_php=Decimal("950.00"),
            discount_amount_php=Decimal("250.00"),
            discount_reason="Senior discount verification",
            payment_method=PaymentMethod.CASH,
            status=PaymentStatus.PENDING,
        )
        session.add(pending_pay)
        await session.commit()
        pay_id = str(pending_pay.id)
        mem_id = pending_mem.id

    first = await seeded_client.patch(
        f"/api/v1/payments/{pay_id}/approve",
        headers=mgr_headers,
        json={"action": "approve"},
    )
    assert first.status_code == 200
    assert first.json()["status"] == "paid"

    async with test_session_factory() as session:
        mem = await session.scalar(select(Membership).where(Membership.id == mem_id))
        assert mem is not None
        assert mem.status == MembershipStatus.ACTIVE

    second = await seeded_client.patch(
        f"/api/v1/payments/{pay_id}/approve",
        headers=mgr_headers,
        json={"action": "approve"},
    )
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "ALREADY_PAID"


async def test_past_slot_booking_rejected_and_coach_pii_hidden_on_noshow(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    alex_headers = await _login_headers(seeded_client, "member.alex@ironpulse.ph")
    coach_headers = await _login_headers(seeded_client, "coach.marco@ironpulse.ph")

    async with test_session_factory() as session:
        coach = await session.scalar(select(User).where(User.email == "coach.marco@ironpulse.ph"))
        alex = await session.scalar(select(User).where(User.email == "member.alex@ironpulse.ph"))
        assert coach is not None and alex is not None

        yesterday = datetime.now(MANILA_TZ).date() - timedelta(days=1)
        past_slot = CoachBooking(
            coach_id=coach.id,
            customer_id=None,
            branch_id=BRANCH_IDS["IP-BAC"],
            session_date=yesterday,
            start_time=time(9, 0),
            end_time=time(10, 0),
            status=BookingStatus.AVAILABLE,
        )
        noshow_slot = CoachBooking(
            coach_id=coach.id,
            customer_id=alex.id,
            branch_id=BRANCH_IDS["IP-BAC"],
            session_date=yesterday,
            start_time=time(11, 0),
            end_time=time(12, 0),
            status=BookingStatus.NO_SHOW,
        )
        session.add_all([past_slot, noshow_slot])
        await session.commit()
        past_slot_id = str(past_slot.id)
        noshow_slot_id = str(noshow_slot.id)

    book_past = await seeded_client.post(
        f"/api/v1/coaching/slots/{past_slot_id}/book",
        headers=alex_headers,
    )
    assert book_past.status_code == 400
    assert book_past.json()["error"]["code"] == "SLOT_IN_PAST"

    slots = await seeded_client.get(
        "/api/v1/coaching/slots",
        headers=coach_headers,
        params={"mine": "true"},
    )
    assert slots.status_code == 200
    noshow = next(s for s in slots.json() if s["id"] == noshow_slot_id)
    assert noshow["customer_email"] is None
    assert noshow["customer_phone"] is None


async def test_refresh_token_reuse_revokes_all_active_tokens(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    login1 = await _login_resp(seeded_client, "member.alex@ironpulse.ph")
    old_cookie = login1["refresh_cookie"]
    assert old_cookie

    # Rotate once -> old_cookie is now revoked, new_cookie is active
    rotated = await seeded_client.post(
        "/api/v1/auth/refresh",
        cookies={"gc_refresh_token": old_cookie},
    )
    assert rotated.status_code == 200
    new_cookie = rotated.cookies.get("gc_refresh_token", "")
    assert new_cookie and new_cookie != old_cookie

    # Replay revoked old_cookie -> reuse detection revokes new_cookie too
    reused = await seeded_client.post(
        "/api/v1/auth/refresh",
        cookies={"gc_refresh_token": old_cookie},
    )
    assert reused.status_code == 401
    assert reused.json()["error"]["code"] == "INVALID_REFRESH_TOKEN"

    async with test_session_factory() as session:
        alex = await session.scalar(select(User).where(User.email == "member.alex@ironpulse.ph"))
        assert alex is not None
        active_tokens = (
            await session.execute(
                select(RefreshToken).where(
                    RefreshToken.user_id == alex.id,
                    RefreshToken.revoked_at.is_(None),
                )
            )
        ).scalars().all()
        assert active_tokens == []


def test_production_settings_reject_dev_defaults_and_insecure_cookie(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for key in ("JWT_SECRET", "QR_HMAC_SECRET", "PAYMENT_WEBHOOK_SECRET", "COOKIE_SECURE"):
        monkeypatch.delenv(key, raising=False)

    with pytest.raises(ValidationError):
        Settings(_env_file=None, environment="production", cookie_secure=True)

    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            environment="production",
            jwt_secret="x" * 40,
            qr_hmac_secret="y" * 40,
            cookie_secure=False,
        )

    valid = Settings(
        _env_file=None,
        environment="production",
        jwt_secret="x" * 40,
        qr_hmac_secret="y" * 40,
        cookie_secure=True,
    )
    assert valid.environment == "production"
