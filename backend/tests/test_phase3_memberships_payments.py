from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.security import hash_password
from app.models.commerce import Payment
from app.models.core import User
from app.models.enums import (
    FreezeStatus,
    MembershipStatus,
    PaymentMethod,
    PaymentRefType,
    PaymentStatus,
    UserRole,
    UserStatus,
)
from app.models.membership import Membership, MembershipPlan
from app.models.system import AuditLog, Notification
from app.services.demo_seed import BRANCH_IDS, DEMO_PASSWORD, seed_demo_data


@pytest.fixture
async def seeded_client(
    client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> AsyncClient:
    async with test_session_factory() as session:
        await seed_demo_data(session, force_reset=True)
    return client


async def _login(client: AsyncClient, email: str) -> str:
    resp = await client.post(
        "/api/v1/auth/login",
        json={"identifier": email, "password": DEMO_PASSWORD},
    )
    assert resp.status_code == 200
    return str(resp.json()["access_token"])


async def _create_staff_user(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    email: str,
    role: UserRole,
    branch_code: str,
) -> User:
    async with session_factory() as session:
        user = User(
            full_name=f"Staff {email}",
            email=email,
            phone=f"+63918{uuid4().int % 10000000:07d}",
            password_hash=hash_password(DEMO_PASSWORD),
            role=role,
            branch_id=BRANCH_IDS[branch_code],
            status=UserStatus.ACTIVE,
            consent_accepted_at=datetime.now(UTC),
        )
        session.add(user)
        await session.commit()
        await session.refresh(user)
        return user


async def test_subscription_webhook_activation_idempotency_and_receipt(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    # Register a new customer
    reg = await seeded_client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Dana Lim",
            "email": "dana.lim@ironpulse.ph",
            "phone": "+639178880001",
            "password": "StrongPass2026",
            "home_branch_id": str(BRANCH_IDS["IP-BAC"]),
            "consent_accepted": True,
        },
    )
    assert reg.status_code == 201
    dana_token = reg.json()["access_token"]

    plans_resp = await seeded_client.get("/api/v1/plans")
    assert plans_resp.status_code == 200
    plans = {p["code"]: p for p in plans_resp.json()}
    std_monthly = plans["STD-MONTHLY"]
    walkin_plan = plans["WALKIN-1D"]

    # Cash rejected on online subscribe
    cash_attempt = await seeded_client.post(
        "/api/v1/memberships/subscribe",
        headers={"Authorization": f"Bearer {dana_token}"},
        json={
            "plan_id": std_monthly["id"],
            "home_branch_id": str(BRANCH_IDS["IP-BAC"]),
            "payment_method": "cash",
        },
    )
    assert cash_attempt.status_code == 422

    # Valid subscribe -> pending membership + pending payment + signed checkout_token
    sub_resp = await seeded_client.post(
        "/api/v1/memberships/subscribe",
        headers={"Authorization": f"Bearer {dana_token}"},
        json={
            "plan_id": std_monthly["id"],
            "home_branch_id": str(BRANCH_IDS["IP-BAC"]),
            "payment_method": "gcash",
        },
    )
    assert sub_resp.status_code == 201
    sub_body = sub_resp.json()
    assert sub_body["membership_status"] == "pending"
    assert sub_body["payment_status"] == "pending"
    assert Decimal(sub_body["amount_php"]) == Decimal("1200.00")
    assert sub_body["checkout_token"]

    payment_id = sub_body["payment_id"]
    membership_id = sub_body["membership_id"]
    checkout_token = sub_body["checkout_token"]

    # Invalid HMAC signature -> 403 INVALID_WEBHOOK_SIGNATURE
    bad_sig = await seeded_client.post(
        "/api/v1/payments/webhook/simulate",
        headers={"Authorization": f"Bearer {dana_token}"},
        json={
            "payment_id": payment_id,
            "outcome": "paid",
            "signature": "0" * 64,
        },
    )
    assert bad_sig.status_code == 403
    assert bad_sig.json()["error"]["code"] == "INVALID_WEBHOOK_SIGNATURE"

    # Another customer cannot trigger webhook for Dana's payment
    alex_token = await _login(seeded_client, "member.alex@ironpulse.ph")
    other_customer = await seeded_client.post(
        "/api/v1/payments/webhook/simulate",
        headers={"Authorization": f"Bearer {alex_token}"},
        json={
            "payment_id": payment_id,
            "outcome": "paid",
            "signature": checkout_token,
        },
    )
    assert other_customer.status_code == 403
    assert other_customer.json()["error"]["code"] == "FORBIDDEN_RESOURCE"

    # Valid paid webhook activates membership + creates notification + audit log
    paid_resp = await seeded_client.post(
        "/api/v1/payments/webhook/simulate",
        headers={"Authorization": f"Bearer {dana_token}"},
        json={
            "payment_id": payment_id,
            "outcome": "paid",
            "signature": checkout_token,
            "gateway_ref": "SIM-GCASH-TEST-001",
        },
    )
    assert paid_resp.status_code == 200
    paid_body = paid_resp.json()
    assert paid_body["status"] == "paid"
    assert paid_body["membership_status"] == "active"
    assert paid_body["already_processed"] is False
    expected_end = (date.today() + timedelta(days=30)).isoformat()
    assert paid_body["membership_start_date"] == date.today().isoformat()
    assert paid_body["membership_end_date"] == expected_end

    # Idempotent replay returns already_processed=True without extending again
    replay_resp = await seeded_client.post(
        "/api/v1/payments/webhook/simulate",
        headers={"Authorization": f"Bearer {dana_token}"},
        json={
            "payment_id": payment_id,
            "outcome": "paid",
            "signature": checkout_token,
        },
    )
    assert replay_resp.status_code == 200
    replay_body = replay_resp.json()
    assert replay_body["already_processed"] is True
    assert replay_body["membership_end_date"] == expected_end

    # Portal endpoint reflects active membership, days_remaining, and payment history
    portal_resp = await seeded_client.get(
        "/api/v1/memberships/me",
        headers={"Authorization": f"Bearer {dana_token}"},
    )
    assert portal_resp.status_code == 200
    portal = portal_resp.json()
    assert portal["current_membership"]["id"] == membership_id
    assert portal["current_membership"]["status"] == "active"
    assert portal["current_membership"]["days_remaining"] == 30
    assert len(portal["payment_history"]) == 1
    assert portal["payment_history"][0]["receipt_number"] == sub_body["receipt_number"]

    # Digital receipt accessible by owner and same-branch staff, denied to others
    owner_receipt = await seeded_client.get(
        f"/api/v1/payments/{payment_id}/receipt",
        headers={"Authorization": f"Bearer {dana_token}"},
    )
    assert owner_receipt.status_code == 200
    receipt = owner_receipt.json()
    assert receipt["currency"] == "PHP"
    assert receipt["timezone"] == "Asia/Manila"
    assert receipt["branch"]["code"] == "IP-BAC"
    assert receipt["customer"]["email"] == "dana.lim@ironpulse.ph"
    assert receipt["membership_details"]["plan_code"] == "STD-MONTHLY"
    assert Decimal(receipt["total_paid_php"]) == Decimal("1200.00")

    desk_bacoor_token = await _login(seeded_client, "desk.bacoor@ironpulse.ph")
    staff_receipt = await seeded_client.get(
        f"/api/v1/payments/{payment_id}/receipt",
        headers={"Authorization": f"Bearer {desk_bacoor_token}"},
    )
    assert staff_receipt.status_code == 200

    other_cust_receipt = await seeded_client.get(
        f"/api/v1/payments/{payment_id}/receipt",
        headers={"Authorization": f"Bearer {alex_token}"},
    )
    assert other_cust_receipt.status_code == 403

    await _create_staff_user(
        test_session_factory,
        email="desk.makati@ironpulse.ph",
        role=UserRole.FRONT_DESK,
        branch_code="IP-MAK",
    )
    makati_desk_token = await _login(seeded_client, "desk.makati@ironpulse.ph")
    other_branch_receipt = await seeded_client.get(
        f"/api/v1/payments/{payment_id}/receipt",
        headers={"Authorization": f"Bearer {makati_desk_token}"},
    )
    assert other_branch_receipt.status_code == 403
    assert other_branch_receipt.json()["error"]["code"] == "CROSS_BRANCH_FORBIDDEN"

    # Verify audit log + notification recorded in DB
    async with test_session_factory() as session:
        audit = await session.scalar(
            select(AuditLog).where(
                AuditLog.action == "PAYMENT_WEBHOOK_PAID",
                AuditLog.target_id == payment_id,
            )
        )
        assert audit is not None
        notif = await session.scalar(
            select(Notification).where(Notification.type == "payment_receipt")
        )
        assert notif is not None

    # Walk-in pass cannot be frozen
    walkin_sub = await seeded_client.post(
        "/api/v1/memberships/subscribe",
        headers={"Authorization": f"Bearer {dana_token}"},
        json={
            "plan_id": walkin_plan["id"],
            "home_branch_id": str(BRANCH_IDS["IP-BAC"]),
            "payment_method": "maya",
        },
    )
    assert walkin_sub.status_code == 201


async def test_failed_payment_and_active_membership_renewal_extension(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    alex_token = await _login(seeded_client, "member.alex@ironpulse.ph")

    plans_resp = await seeded_client.get("/api/v1/plans")
    plans = {p["code"]: p for p in plans_resp.json()}
    pro_monthly = plans["PRO-MONTHLY"]

    # 1. Failed checkout cancels pending membership
    failed_sub = await seeded_client.post(
        "/api/v1/memberships/subscribe",
        headers={"Authorization": f"Bearer {alex_token}"},
        json={
            "plan_id": pro_monthly["id"],
            "home_branch_id": str(BRANCH_IDS["IP-BAC"]),
            "payment_method": "card",
        },
    )
    assert failed_sub.status_code == 201
    failed_body = failed_sub.json()

    fail_hook = await seeded_client.post(
        "/api/v1/payments/webhook/simulate",
        headers={"Authorization": f"Bearer {alex_token}"},
        json={
            "payment_id": failed_body["payment_id"],
            "outcome": "failed",
            "signature": failed_body["checkout_token"],
        },
    )
    assert fail_hook.status_code == 200
    assert fail_hook.json()["status"] == "failed"
    assert fail_hook.json()["membership_status"] == "cancelled"

    # 2. Successful renewal extends from Alex's existing active end_date (+65 + 30 = +95 days)
    portal_before = await seeded_client.get(
        "/api/v1/memberships/me",
        headers={"Authorization": f"Bearer {alex_token}"},
    )
    old_end = date.fromisoformat(portal_before.json()["current_membership"]["end_date"])
    old_membership_id = UUID(portal_before.json()["current_membership"]["id"])

    renew_sub = await seeded_client.post(
        "/api/v1/memberships/subscribe",
        headers={"Authorization": f"Bearer {alex_token}"},
        json={
            "plan_id": pro_monthly["id"],
            "home_branch_id": str(BRANCH_IDS["IP-BAC"]),
            "payment_method": "maya",
        },
    )
    assert renew_sub.status_code == 201
    renew_body = renew_sub.json()

    renew_hook = await seeded_client.post(
        "/api/v1/payments/webhook/simulate",
        headers={"Authorization": f"Bearer {alex_token}"},
        json={
            "payment_id": renew_body["payment_id"],
            "outcome": "paid",
            "signature": renew_body["checkout_token"],
        },
    )
    assert renew_hook.status_code == 200
    renew_hook_body = renew_hook.json()
    expected_extended_end = old_end + timedelta(days=30)
    assert renew_hook_body["membership_status"] == "active"
    assert renew_hook_body["membership_end_date"] == expected_extended_end.isoformat()

    async with test_session_factory() as session:
        old_row = await session.scalar(
            select(Membership).where(Membership.id == old_membership_id)
        )
        assert old_row is not None
        assert old_row.status == MembershipStatus.EXPIRED


async def test_freeze_workflow_lookup_and_branch_isolation(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    alex_token = await _login(seeded_client, "member.alex@ironpulse.ph")
    desk_bacoor_token = await _login(seeded_client, "desk.bacoor@ironpulse.ph")

    # Create Makati staff to test cross-branch enforcement
    await _create_staff_user(
        test_session_factory,
        email="desk.makati2@ironpulse.ph",
        role=UserRole.FRONT_DESK,
        branch_code="IP-MAK",
    )
    makati_desk_token = await _login(seeded_client, "desk.makati2@ironpulse.ph")

    # Lookup member in Bacoor
    lookup = await seeded_client.get(
        "/api/v1/memberships/lookup",
        headers={"Authorization": f"Bearer {desk_bacoor_token}"},
        params={"q": "alex"},
    )
    assert lookup.status_code == 200
    assert lookup.json()["total"] == 1
    alex_mem = lookup.json()["items"][0]
    alex_mem_id = alex_mem["membership_id"]
    initial_end = date.fromisoformat(alex_mem["end_date"])

    # Cross-branch lookup & freezes denied for Bacoor staff querying Makati
    cross_lookup = await seeded_client.get(
        "/api/v1/memberships/lookup",
        headers={"Authorization": f"Bearer {desk_bacoor_token}"},
        params={"branch_id": str(BRANCH_IDS["IP-MAK"])},
    )
    assert cross_lookup.status_code == 403
    assert cross_lookup.json()["error"]["code"] == "CROSS_BRANCH_FORBIDDEN"

    cross_freezes = await seeded_client.get(
        "/api/v1/memberships/freezes",
        headers={"Authorization": f"Bearer {desk_bacoor_token}"},
        params={"branch_id": str(BRANCH_IDS["IP-MAK"])},
    )
    assert cross_freezes.status_code == 403
    assert cross_freezes.json()["error"]["code"] == "CROSS_BRANCH_FORBIDDEN"

    # Customer submits freeze starting today for 7 days (inclusive = 7 days)
    freeze_start = date.today()
    freeze_end = freeze_start + timedelta(days=6)
    freeze_req = await seeded_client.post(
        f"/api/v1/memberships/{alex_mem_id}/freeze",
        headers={"Authorization": f"Bearer {alex_token}"},
        json={
            "start_date": freeze_start.isoformat(),
            "end_date": freeze_end.isoformat(),
            "reason": "Business travel for one week.",
        },
    )
    assert freeze_req.status_code == 201
    freeze_id = freeze_req.json()["id"]
    assert freeze_req.json()["freeze_days"] == 7
    assert freeze_req.json()["status"] == "pending"

    # Duplicate freeze request blocked
    dup_freeze = await seeded_client.post(
        f"/api/v1/memberships/{alex_mem_id}/freeze",
        headers={"Authorization": f"Bearer {alex_token}"},
        json={
            "start_date": freeze_start.isoformat(),
            "end_date": freeze_end.isoformat(),
            "reason": "Second overlapping request.",
        },
    )
    assert dup_freeze.status_code == 409
    assert dup_freeze.json()["error"]["code"] == "FREEZE_ALREADY_EXISTS"

    # Makati staff cannot approve Bacoor member's freeze
    cross_decide = await seeded_client.patch(
        f"/api/v1/memberships/freezes/{freeze_id}",
        headers={"Authorization": f"Bearer {makati_desk_token}"},
        json={"status": "approved"},
    )
    assert cross_decide.status_code == 403
    assert cross_decide.json()["error"]["code"] == "CROSS_BRANCH_FORBIDDEN"

    # Bacoor front desk approves freeze -> extends end_date by 7 days and sets FROZEN
    approve_resp = await seeded_client.patch(
        f"/api/v1/memberships/freezes/{freeze_id}",
        headers={"Authorization": f"Bearer {desk_bacoor_token}"},
        json={"status": "approved"},
    )
    assert approve_resp.status_code == 200
    assert approve_resp.json()["status"] == FreezeStatus.APPROVED.value

    portal_frozen = await seeded_client.get(
        "/api/v1/memberships/me",
        headers={"Authorization": f"Bearer {alex_token}"},
    )
    assert portal_frozen.json()["current_membership"]["status"] == "frozen"
    assert portal_frozen.json()["current_membership"]["end_date"] == (
        initial_end + timedelta(days=7)
    ).isoformat()

    # Complete freeze -> restores ACTIVE status
    complete_resp = await seeded_client.patch(
        f"/api/v1/memberships/freezes/{freeze_id}",
        headers={"Authorization": f"Bearer {desk_bacoor_token}"},
        json={"status": "completed"},
    )
    assert complete_resp.status_code == 200
    assert complete_resp.json()["status"] == FreezeStatus.COMPLETED.value

    portal_unfrozen = await seeded_client.get(
        "/api/v1/memberships/me",
        headers={"Authorization": f"Bearer {alex_token}"},
    )
    assert portal_unfrozen.json()["current_membership"]["status"] == "active"

    # Test rejection flow on Maria's Bacoor membership (does not change end_date)
    maria_lookup = await seeded_client.get(
        "/api/v1/memberships/lookup",
        headers={"Authorization": f"Bearer {desk_bacoor_token}"},
        params={"q": "maria"},
    )
    maria_mem = maria_lookup.json()["items"][0]
    maria_end_before = maria_mem["end_date"]

    maria_freeze = await seeded_client.post(
        f"/api/v1/memberships/{maria_mem['membership_id']}/freeze",
        headers={"Authorization": f"Bearer {desk_bacoor_token}"},
        json={
            "start_date": (date.today() + timedelta(days=2)).isoformat(),
            "end_date": (date.today() + timedelta(days=5)).isoformat(),
            "reason": "Short vacation.",
        },
    )
    assert maria_freeze.status_code == 201

    reject_resp = await seeded_client.patch(
        f"/api/v1/memberships/freezes/{maria_freeze.json()['id']}",
        headers={"Authorization": f"Bearer {desk_bacoor_token}"},
        json={"status": "rejected"},
    )
    assert reject_resp.status_code == 200
    assert reject_resp.json()["status"] == "rejected"

    maria_after = await seeded_client.get(
        "/api/v1/memberships/lookup",
        headers={"Authorization": f"Bearer {desk_bacoor_token}"},
        params={"q": "maria"},
    )
    assert maria_after.json()["items"][0]["end_date"] == maria_end_before

    # Walk-in pass freeze blocked + expired Carlo freeze blocked
    async with test_session_factory() as session:
        carlo_mem = await session.scalar(
            select(Membership).where(Membership.status == MembershipStatus.EXPIRED)
        )
        assert carlo_mem is not None
        walkin_plan = await session.scalar(
            select(MembershipPlan).where(MembershipPlan.is_walk_in.is_(True))
        )
        assert walkin_plan is not None
        walkin_mem = Membership(
            user_id=None,
            plan_id=walkin_plan.id,
            home_branch_id=BRANCH_IDS["IP-BAC"],
            client_name="Walk-In Guest",
            client_contact="+639170001122",
            start_date=date.today(),
            end_date=date.today(),
            status=MembershipStatus.ACTIVE,
        )
        session.add(walkin_mem)
        await session.commit()
        walkin_id = walkin_mem.id
        carlo_mem_id = carlo_mem.id

    walkin_freeze = await seeded_client.post(
        f"/api/v1/memberships/{walkin_id}/freeze",
        headers={"Authorization": f"Bearer {desk_bacoor_token}"},
        json={
            "start_date": date.today().isoformat(),
            "end_date": (date.today() + timedelta(days=1)).isoformat(),
            "reason": "Attempt walk-in freeze",
        },
    )
    assert walkin_freeze.status_code == 400
    assert walkin_freeze.json()["error"]["code"] == "WALKIN_NOT_FREEZABLE"

    expired_freeze = await seeded_client.post(
        f"/api/v1/memberships/{carlo_mem_id}/freeze",
        headers={"Authorization": f"Bearer {makati_desk_token}"},
        json={
            "start_date": date.today().isoformat(),
            "end_date": (date.today() + timedelta(days=1)).isoformat(),
            "reason": "Attempt expired freeze",
        },
    )
    assert expired_freeze.status_code == 409
    assert expired_freeze.json()["error"]["code"] == "MEMBERSHIP_NOT_FREEZABLE"


async def test_payment_approvals_notifications_and_feedback(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    # Seed a pending discounted payment in Bacoor
    async with test_session_factory() as session:
        alex = await session.scalar(
            select(User).where(User.email == "member.alex@ironpulse.ph")
        )
        assert alex is not None
        discounted = Payment(
            receipt_number="RCP-IP-2026-DISC01",
            branch_id=BRANCH_IDS["IP-BAC"],
            user_id=alex.id,
            reference_type=PaymentRefType.POS_BUNDLE,
            reference_id=uuid4(),
            amount_php=Decimal("900.00"),
            discount_amount_php=Decimal("300.00"),
            discount_reason="PWD / Student special approval",
            payment_method=PaymentMethod.CASH,
            status=PaymentStatus.PENDING,
        )
        session.add(discounted)
        await session.commit()
        discounted_id = discounted.id

    await _create_staff_user(
        test_session_factory,
        email="manager.makati@ironpulse.ph",
        role=UserRole.BRANCH_MANAGER,
        branch_code="IP-MAK",
    )
    bacoor_mgr_token = await _login(seeded_client, "manager.bacoor@ironpulse.ph")
    makati_mgr_token = await _login(seeded_client, "manager.makati@ironpulse.ph")
    alex_token = await _login(seeded_client, "member.alex@ironpulse.ph")

    # Bacoor manager sees pending approval; Makati manager sees 0 and cannot approve Bacoor's
    bacoor_approvals = await seeded_client.get(
        "/api/v1/payments/approvals",
        headers={"Authorization": f"Bearer {bacoor_mgr_token}"},
    )
    assert bacoor_approvals.status_code == 200
    assert len(bacoor_approvals.json()) == 1
    assert bacoor_approvals.json()[0]["payment_id"] == str(discounted_id)

    makati_approvals = await seeded_client.get(
        "/api/v1/payments/approvals",
        headers={"Authorization": f"Bearer {makati_mgr_token}"},
    )
    assert makati_approvals.status_code == 200
    assert makati_approvals.json() == []

    cross_approve = await seeded_client.patch(
        f"/api/v1/payments/{discounted_id}/approve",
        headers={"Authorization": f"Bearer {makati_mgr_token}"},
        json={"action": "approve", "note": "Cross branch attempt"},
    )
    assert cross_approve.status_code == 403
    assert cross_approve.json()["error"]["code"] == "CROSS_BRANCH_FORBIDDEN"

    approve_ok = await seeded_client.patch(
        f"/api/v1/payments/{discounted_id}/approve",
        headers={"Authorization": f"Bearer {bacoor_mgr_token}"},
        json={"action": "approve", "note": "Verified ID at counter"},
    )
    assert approve_ok.status_code == 200
    assert approve_ok.json()["status"] == "paid"

    async with test_session_factory() as session:
        audit = await session.scalar(
            select(AuditLog).where(
                AuditLog.action == "PAYMENT_APPROVAL_UPDATED",
                AuditLog.target_id == str(discounted_id),
            )
        )
        assert audit is not None

    # Notifications inbox: Alex has 1 seeded unread notification
    notif_list = await seeded_client.get(
        "/api/v1/notifications",
        headers={"Authorization": f"Bearer {alex_token}"},
    )
    assert notif_list.status_code == 200
    notif_body = notif_list.json()
    assert notif_body["unread_count"] == 1
    notif_id = notif_body["items"][0]["id"]

    # Another user cannot mark Alex's notification read
    maria_token = await _login(seeded_client, "maria.santos@ironpulse.ph")
    other_read = await seeded_client.patch(
        f"/api/v1/notifications/{notif_id}/read",
        headers={"Authorization": f"Bearer {maria_token}"},
    )
    assert other_read.status_code == 403
    assert other_read.json()["error"]["code"] == "FORBIDDEN_RESOURCE"

    # Alex marks it read -> unread drops to 0 in /auth/me
    read_resp = await seeded_client.patch(
        f"/api/v1/notifications/{notif_id}/read",
        headers={"Authorization": f"Bearer {alex_token}"},
    )
    assert read_resp.status_code == 200
    assert read_resp.json()["is_read"] is True

    me_resp = await seeded_client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {alex_token}"},
    )
    assert me_resp.json()["unread_notifications_count"] == 0

    read_all = await seeded_client.post(
        "/api/v1/notifications/read-all",
        headers={"Authorization": f"Bearer {alex_token}"},
    )
    assert read_all.status_code == 200
    assert read_all.json()["updated_count"] == 0

    # Feedback validation & scoping
    bad_rating = await seeded_client.post(
        "/api/v1/feedback",
        headers={"Authorization": f"Bearer {alex_token}"},
        json={
            "branch_id": str(BRANCH_IDS["IP-BAC"]),
            "rating": 6,
            "comment": "Too high rating",
        },
    )
    assert bad_rating.status_code == 422

    bad_branch_fb = await seeded_client.post(
        "/api/v1/feedback",
        headers={"Authorization": f"Bearer {alex_token}"},
        json={
            "branch_id": str(uuid4()),
            "rating": 5,
            "comment": "Unknown branch",
        },
    )
    assert bad_branch_fb.status_code == 404

    ok_fb = await seeded_client.post(
        "/api/v1/feedback",
        headers={"Authorization": f"Bearer {alex_token}"},
        json={
            "branch_id": str(BRANCH_IDS["IP-BAC"]),
            "rating": 5,
            "comment": "Clean turf track and fast QR entry.",
        },
    )
    assert ok_fb.status_code == 201
    assert ok_fb.json()["branch_name"] == "IronPulse Bacoor Flagship"

    cust_fb = await seeded_client.get(
        "/api/v1/feedback",
        headers={"Authorization": f"Bearer {alex_token}"},
    )
    assert cust_fb.status_code == 200
    assert cust_fb.json()["total"] == 2

    mgr_fb = await seeded_client.get(
        "/api/v1/feedback",
        headers={"Authorization": f"Bearer {bacoor_mgr_token}"},
    )
    assert mgr_fb.status_code == 200
    assert mgr_fb.json()["total"] == 2

    makati_mgr_fb = await seeded_client.get(
        "/api/v1/feedback",
        headers={"Authorization": f"Bearer {makati_mgr_token}"},
    )
    assert makati_mgr_fb.status_code == 200
    assert makati_mgr_fb.json()["total"] == 0

    cross_fb = await seeded_client.get(
        "/api/v1/feedback",
        headers={"Authorization": f"Bearer {makati_mgr_token}"},
        params={"branch_id": str(BRANCH_IDS["IP-BAC"])},
    )
    assert cross_fb.status_code == 403
    assert cross_fb.json()["error"]["code"] == "CROSS_BRANCH_FORBIDDEN"
