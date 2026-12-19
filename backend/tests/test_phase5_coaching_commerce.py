import asyncio
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models.commerce import BranchInventory, Order, Product
from app.models.enums import OrderStatus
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


async def _login_headers(client: AsyncClient, email: str) -> dict[str, str]:
    resp = await client.post(
        "/api/v1/auth/login",
        json={"identifier": email, "password": DEMO_PASSWORD},
    )
    assert resp.status_code == 200
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


async def test_coaching_slots_overlap_booking_pii_and_completion(
    seeded_client: AsyncClient,
) -> None:
    coach_headers = await _login_headers(seeded_client, "coach.marco@ironpulse.ph")
    alex_headers = await _login_headers(seeded_client, "member.alex@ironpulse.ph")
    maria_headers = await _login_headers(seeded_client, "maria.santos@ironpulse.ph")
    carlo_headers = await _login_headers(seeded_client, "carlo.dizon@ironpulse.ph")

    # 1. Coach self profile lists assigned branches (IP-BAC & IP-ALA)
    me_resp = await seeded_client.get("/api/v1/coaching/me", headers=coach_headers)
    assert me_resp.status_code == 200
    branch_codes = {b["code"] for b in me_resp.json()["branches"]}
    assert branch_codes == {"IP-BAC", "IP-ALA"}

    target_day = (date.today() + timedelta(days=5)).isoformat()

    # 2. Unassigned branch (Makati) -> 403 COACH_BRANCH_NOT_ASSIGNED
    unassigned = await seeded_client.post(
        "/api/v1/coaching/slots",
        headers=coach_headers,
        json={
            "branch_id": str(BRANCH_IDS["IP-MAK"]),
            "session_date": target_day,
            "start_time": "10:00:00",
            "end_time": "11:00:00",
        },
    )
    assert unassigned.status_code == 403
    assert unassigned.json()["error"]["code"] == "COACH_BRANCH_NOT_ASSIGNED"

    # 3. Past date and invalid time range -> 422 VALIDATION_ERROR
    past_slot = await seeded_client.post(
        "/api/v1/coaching/slots",
        headers=coach_headers,
        json={
            "branch_id": str(BRANCH_IDS["IP-BAC"]),
            "session_date": (date.today() - timedelta(days=1)).isoformat(),
            "start_time": "10:00:00",
            "end_time": "11:00:00",
        },
    )
    assert past_slot.status_code == 422

    bad_time = await seeded_client.post(
        "/api/v1/coaching/slots",
        headers=coach_headers,
        json={
            "branch_id": str(BRANCH_IDS["IP-BAC"]),
            "session_date": target_day,
            "start_time": "11:00:00",
            "end_time": "10:00:00",
        },
    )
    assert bad_time.status_code == 422

    # 4. Publish valid slot at Alabang & check overlap rejection across branches
    alabang_slot = await seeded_client.post(
        "/api/v1/coaching/slots",
        headers=coach_headers,
        json={
            "branch_id": str(BRANCH_IDS["IP-ALA"]),
            "session_date": target_day,
            "start_time": "10:00:00",
            "end_time": "11:00:00",
        },
    )
    assert alabang_slot.status_code == 201
    alabang_slot_id = alabang_slot.json()["id"]

    overlap = await seeded_client.post(
        "/api/v1/coaching/slots",
        headers=coach_headers,
        json={
            "branch_id": str(BRANCH_IDS["IP-BAC"]),
            "session_date": target_day,
            "start_time": "10:30:00",
            "end_time": "11:30:00",
        },
    )
    assert overlap.status_code == 409
    assert overlap.json()["error"]["code"] == "SLOT_OVERLAP"

    # Publish second non-overlapping slot to test delete
    deletable_slot = await seeded_client.post(
        "/api/v1/coaching/slots",
        headers=coach_headers,
        json={
            "branch_id": str(BRANCH_IDS["IP-BAC"]),
            "session_date": target_day,
            "start_time": "13:00:00",
            "end_time": "14:00:00",
        },
    )
    assert deletable_slot.status_code == 201
    del_resp = await seeded_client.delete(
        f"/api/v1/coaching/slots/{deletable_slot.json()['id']}",
        headers=coach_headers,
    )
    assert del_resp.status_code == 200

    # 5. Booking constraints: expired (Carlo) -> 403, single-branch (Maria at Alabang) -> 403
    carlo_book = await seeded_client.post(
        f"/api/v1/coaching/slots/{alabang_slot_id}/book",
        headers=carlo_headers,
    )
    assert carlo_book.status_code == 403
    assert carlo_book.json()["error"]["code"] == "ACTIVE_MEMBERSHIP_REQUIRED"

    maria_book = await seeded_client.post(
        f"/api/v1/coaching/slots/{alabang_slot_id}/book",
        headers=maria_headers,
    )
    assert maria_book.status_code == 403
    assert maria_book.json()["error"]["code"] == "BRANCH_NOT_INCLUDED"

    # 6. Alex (All-Branch Pro) books Alabang slot -> PENDING
    alex_book = await seeded_client.post(
        f"/api/v1/coaching/slots/{alabang_slot_id}/book",
        headers=alex_headers,
    )
    assert alex_book.status_code == 200
    assert alex_book.json()["status"] == "pending"

    # Booked slot cannot be deleted by coach -> 409 SLOT_NOT_DELETABLE
    del_booked = await seeded_client.delete(
        f"/api/v1/coaching/slots/{alabang_slot_id}",
        headers=coach_headers,
    )
    assert del_booked.status_code == 409
    assert del_booked.json()["error"]["code"] == "SLOT_NOT_DELETABLE"

    # RA 10173 PII isolation: Maria viewing slots must NOT see Alex's email/phone/name
    maria_view = await seeded_client.get("/api/v1/coaching/slots", headers=maria_headers)
    assert maria_view.status_code == 200
    target_view = next(s for s in maria_view.json() if s["id"] == alabang_slot_id)
    assert target_view["customer_email"] is None
    assert target_view["customer_phone"] is None

    # Coach does NOT see Alex's email/phone while booking is still PENDING
    coach_view = await seeded_client.get(
        "/api/v1/coaching/slots",
        headers=coach_headers,
        params={"mine": "true"},
    )
    assert coach_view.status_code == 200
    coach_target = next(s for s in coach_view.json() if s["id"] == alabang_slot_id)
    assert coach_target["customer_email"] is None
    assert coach_target["customer_phone"] is None

    # 7. Coach accepts (now contact PII is visible) and completes with progress_notes
    accept_resp = await seeded_client.patch(
        f"/api/v1/coaching/bookings/{alabang_slot_id}/respond",
        headers=coach_headers,
        json={"decision": "accept"},
    )
    assert accept_resp.status_code == 200
    assert accept_resp.json()["status"] == "accepted"
    assert accept_resp.json()["customer_email"] == "member.alex@ironpulse.ph"

    complete_resp = await seeded_client.patch(
        f"/api/v1/coaching/bookings/{alabang_slot_id}/complete",
        headers=coach_headers,
        json={"outcome": "done", "progress_notes": "Back squat 120kg x 5 clean depth."},
    )
    assert complete_resp.status_code == 200
    assert complete_resp.json()["status"] == "done"
    assert complete_resp.json()["progress_notes"] == "Back squat 120kg x 5 clean depth."


async def test_pickup_order_lifecycle_cancel_and_webhook_restore(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    alex_headers = await _login_headers(seeded_client, "member.alex@ironpulse.ph")
    inv_headers = await _login_headers(seeded_client, "inventory.bacoor@ironpulse.ph")
    makati_id = str(BRANCH_IDS["IP-MAK"])
    bacoor_id = str(BRANCH_IDS["IP-BAC"])

    async with test_session_factory() as session:
        creatine = await session.scalar(select(Product).where(Product.sku == "SUP-CREATINE-300G"))
        assert creatine is not None
        creatine_id = str(creatine.id)

    # 1. Create order for 2 Creatine at Bacoor (14 -> 12)
    order_1_resp = await seeded_client.post(
        "/api/v1/orders",
        headers=alex_headers,
        json={
            "branch_id": bacoor_id,
            "payment_method": "gcash",
            "items": [{"product_id": creatine_id, "quantity": 2}],
        },
    )
    assert order_1_resp.status_code == 201
    order_1 = order_1_resp.json()
    assert order_1["order_status"] == "pending"
    assert Decimal(order_1["total_amount_php"]) == Decimal("1900.00")

    # Cancel while pending -> restores 2 units (12 -> 14)
    cancel_resp = await seeded_client.post(
        f"/api/v1/orders/{order_1['id']}/cancel",
        headers=alex_headers,
    )
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["order_status"] == "cancelled"

    async with test_session_factory() as session:
        inv_qty = await session.scalar(
            select(BranchInventory.stock_qty).where(
                BranchInventory.branch_id == BRANCH_IDS["IP-BAC"],
                BranchInventory.product_id == creatine.id,
            )
        )
        assert inv_qty == 14

    # 2. Failed payment webhook restores reserved stock
    order_2_resp = await seeded_client.post(
        "/api/v1/orders",
        headers=alex_headers,
        json={
            "branch_id": bacoor_id,
            "payment_method": "maya",
            "items": [{"product_id": creatine_id, "quantity": 3}],
        },
    )
    assert order_2_resp.status_code == 201
    order_2 = order_2_resp.json()
    fail_wh = await seeded_client.post(
        "/api/v1/payments/webhook/simulate",
        headers=alex_headers,
        json={
            "payment_id": order_2["payment_id"],
            "outcome": "failed",
            "signature": order_2["checkout_token"],
        },
    )
    assert fail_wh.status_code == 200
    assert fail_wh.json()["status"] == "failed"

    async with test_session_factory() as session:
        inv_qty = await session.scalar(
            select(BranchInventory.stock_qty).where(
                BranchInventory.branch_id == BRANCH_IDS["IP-BAC"],
                BranchInventory.product_id == creatine.id,
            )
        )
        assert inv_qty == 14

    # 3. Paid webhook activates pickup fulfillment; paid order cannot be cancelled
    order_3_resp = await seeded_client.post(
        "/api/v1/orders",
        headers=alex_headers,
        json={
            "branch_id": bacoor_id,
            "payment_method": "card",
            "items": [{"product_id": creatine_id, "quantity": 1}],
        },
    )
    assert order_3_resp.status_code == 201
    order_3 = order_3_resp.json()
    paid_wh = await seeded_client.post(
        "/api/v1/payments/webhook/simulate",
        headers=alex_headers,
        json={
            "payment_id": order_3["payment_id"],
            "outcome": "paid",
            "signature": order_3["checkout_token"],
        },
    )
    assert paid_wh.status_code == 200

    cant_cancel = await seeded_client.post(
        f"/api/v1/orders/{order_3['id']}/cancel",
        headers=alex_headers,
    )
    assert cant_cancel.status_code == 409
    assert cant_cancel.json()["error"]["code"] == "ORDER_NOT_CANCELLABLE"

    # Inventory staff advances paid -> preparing -> ready_for_pickup -> completed
    for next_status in ("preparing", "ready_for_pickup", "completed"):
        step = await seeded_client.patch(
            f"/api/v1/orders/{order_3['id']}/status",
            headers=inv_headers,
            json={"status": next_status},
        )
        assert step.status_code == 200
        assert step.json()["order_status"] == next_status

    # Cross-branch isolation on queue & inventory
    cross_queue = await seeded_client.get(
        "/api/v1/orders/queue",
        headers=inv_headers,
        params={"branch_id": makati_id},
    )
    assert cross_queue.status_code == 403
    assert cross_queue.json()["error"]["code"] == "CROSS_BRANCH_FORBIDDEN"


async def test_concurrent_pickup_checkouts_prevent_overselling(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    alex_headers = await _login_headers(seeded_client, "member.alex@ironpulse.ph")
    maria_headers = await _login_headers(seeded_client, "maria.santos@ironpulse.ph")
    bacoor_id = str(BRANCH_IDS["IP-BAC"])

    async with test_session_factory() as session:
        # SUP-WHEY-CHOC-2LB starts with stock_qty=3 and low_stock_threshold=5 in Bacoor
        # Set stock_qty=3 explicitly (already 3) and test 2 concurrent orders of qty=2
        whey = await session.scalar(select(Product).where(Product.sku == "SUP-WHEY-CHOC-2LB"))
        assert whey is not None
        whey_id = str(whey.id)

    payload_1 = {
        "branch_id": bacoor_id,
        "payment_method": "gcash",
        "items": [{"product_id": whey_id, "quantity": 2}],
    }
    payload_2 = {
        "branch_id": bacoor_id,
        "payment_method": "maya",
        "items": [{"product_id": whey_id, "quantity": 2}],
    }

    resp_1, resp_2 = await asyncio.gather(
        seeded_client.post("/api/v1/orders", headers=alex_headers, json=payload_1),
        seeded_client.post("/api/v1/orders", headers=maria_headers, json=payload_2),
    )

    statuses = sorted([resp_1.status_code, resp_2.status_code])
    assert statuses == [201, 409]
    failed_resp = resp_1 if resp_1.status_code == 409 else resp_2
    assert failed_resp.json()["error"]["code"] == "INSUFFICIENT_STOCK"

    async with test_session_factory() as session:
        final_qty = await session.scalar(
            select(BranchInventory.stock_qty).where(
                BranchInventory.branch_id == BRANCH_IDS["IP-BAC"],
                BranchInventory.product_id == whey.id,
            )
        )
        assert final_qty == 1


async def test_unpaid_order_sweeper_restores_stock(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    alex_headers = await _login_headers(seeded_client, "member.alex@ironpulse.ph")
    inv_headers = await _login_headers(seeded_client, "inventory.bacoor@ironpulse.ph")
    bacoor_id = str(BRANCH_IDS["IP-BAC"])

    async with test_session_factory() as session:
        shaker = await session.scalar(select(Product).where(Product.sku == "ACC-SHAKER-700ML"))
        assert shaker is not None
        shaker_id = str(shaker.id)

    created = await seeded_client.post(
        "/api/v1/orders",
        headers=alex_headers,
        json={
            "branch_id": bacoor_id,
            "payment_method": "cash",
            "items": [{"product_id": shaker_id, "quantity": 2}],
        },
    )
    assert created.status_code == 201
    order_id = created.json()["id"]

    # Backdate expires_at to simulate 24h elapsed
    async with test_session_factory() as session:
        order = await session.scalar(
            select(Order).where(Order.order_code == created.json()["order_code"])
        )
        assert order is not None
        order.expires_at = datetime.now(UTC) - timedelta(minutes=5)
        await session.commit()

    sweep = await seeded_client.post("/api/v1/orders/sweep-expired", headers=inv_headers)
    assert sweep.status_code == 200
    assert sweep.json()["swept_count"] == 1
    assert sweep.json()["restored_units"] == 2

    async with test_session_factory() as session:
        restored_qty = await session.scalar(
            select(BranchInventory.stock_qty).where(
                BranchInventory.branch_id == BRANCH_IDS["IP-BAC"],
                BranchInventory.product_id == shaker.id,
            )
        )
        assert restored_qty == 4  # Restored back to initial seed quantity (4)
        swept_order = await session.scalar(
            select(Order).where(Order.order_code == created.json()["order_code"])
        )
        assert swept_order is not None
        assert swept_order.order_status == OrderStatus.CANCELLED
        audit = await session.scalar(
            select(AuditLog).where(
                AuditLog.action == "ORDER_EXPIRED_SWEPT",
                AuditLog.target_id == str(order_id),
            )
        )
        assert audit is not None


async def test_pos_checkout_discount_approval_and_inventory_adjust(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    desk_headers = await _login_headers(seeded_client, "desk.bacoor@ironpulse.ph")
    inv_headers = await _login_headers(seeded_client, "inventory.bacoor@ironpulse.ph")
    mgr_headers = await _login_headers(seeded_client, "manager.bacoor@ironpulse.ph")

    async with test_session_factory() as session:
        straps = await session.scalar(select(Product).where(Product.sku == "ACC-STRAPS-PRO"))
        assert straps is not None
        straps_id = str(straps.id)

    plans_resp = await seeded_client.get("/api/v1/plans")
    walkin_plan = next(p for p in plans_resp.json() if p["is_walk_in"])

    # 1. Insufficient cash on POS -> 400 INSUFFICIENT_CASH
    short_cash = await seeded_client.post(
        "/api/v1/pos/checkout",
        headers=desk_headers,
        json={
            "client_name": "Walkin Buyer",
            "membership_plan_id": walkin_plan["id"],
            "items": [{"product_id": straps_id, "quantity": 1}],
            "payment_method": "cash",
            "cash_tendered_php": "200.00",
        },
    )
    assert short_cash.status_code == 400
    assert short_cash.json()["error"]["code"] == "INSUFFICIENT_CASH"

    # 2. Mixed POS bundle (walk-in ₱150 + straps ₱320 = ₱470), cash ₱500 -> change ₱30 + QR token
    pos_ok = await seeded_client.post(
        "/api/v1/pos/checkout",
        headers=desk_headers,
        json={
            "client_name": "Counter Guest",
            "membership_plan_id": walkin_plan["id"],
            "items": [{"product_id": straps_id, "quantity": 1}],
            "payment_method": "cash",
            "cash_tendered_php": "500.00",
        },
    )
    assert pos_ok.status_code == 201
    pos_data = pos_ok.json()
    assert Decimal(pos_data["total_amount_php"]) == Decimal("470.00")
    assert Decimal(pos_data["change_due_php"]) == Decimal("30.00")
    assert pos_data["payment_status"] == "paid"
    assert pos_data["requires_manager_approval"] is False
    assert pos_data["walk_in_qr_token"] is not None

    # 3. High discount (> ₱200) by Front Desk requires Branch Manager approval
    high_disc = await seeded_client.post(
        "/api/v1/pos/checkout",
        headers=desk_headers,
        json={
            "items": [{"product_id": straps_id, "quantity": 2}],
            "payment_method": "cash",
            "cash_tendered_php": "500.00",
            "discount_amount_php": "250.00",
            "discount_reason": "VIP promo bundle approval test",
        },
    )
    assert high_disc.status_code == 201
    disc_data = high_disc.json()
    assert disc_data["requires_manager_approval"] is True
    assert disc_data["payment_status"] == "pending"

    approvals = await seeded_client.get("/api/v1/payments/approvals", headers=mgr_headers)
    assert approvals.status_code == 200
    assert any(a["payment_id"] == disc_data["payment_id"] for a in approvals.json())

    # 4. Inventory alerts (low_stock + expiring_soon) and audited stock adjustment
    inv_resp = await seeded_client.get("/api/v1/inventory", headers=inv_headers)
    assert inv_resp.status_code == 200
    inv_body = inv_resp.json()
    assert inv_body["low_stock_count"] >= 2
    assert inv_body["expiring_soon_count"] >= 1

    straps_inv = next(i for i in inv_body["items"] if i["sku"] == "ACC-STRAPS-PRO")
    # Straps started at 11, sold 1 + 2 = 8 remaining
    assert straps_inv["stock_qty"] == 8

    # Negative adjustment below 0 -> 400 NEGATIVE_STOCK_FORBIDDEN
    neg_adj = await seeded_client.patch(
        f"/api/v1/inventory/{straps_inv['id']}/adjust",
        headers=inv_headers,
        json={"delta_qty": -20, "reason": "Cycle count error"},
    )
    assert neg_adj.status_code == 400
    assert neg_adj.json()["error"]["code"] == "NEGATIVE_STOCK_FORBIDDEN"

    # Valid adjustment dropping below threshold triggers low_stock_alert notification + audit_log
    adj_ok = await seeded_client.patch(
        f"/api/v1/inventory/{straps_inv['id']}/adjust",
        headers=inv_headers,
        json={"delta_qty": -4, "reason": "Damaged strap batch write-off"},
    )
    assert adj_ok.status_code == 200
    assert adj_ok.json()["stock_qty"] == 4
    assert adj_ok.json()["is_low_stock"] is True

    async with test_session_factory() as session:
        inv_audit = await session.scalar(
            select(AuditLog).where(
                AuditLog.action == "INVENTORY_ADJUSTED",
                AuditLog.target_id == straps_inv["id"],
            )
        )
        assert inv_audit is not None

        low_notif = await session.scalar(
            select(Notification).where(Notification.type == "low_stock_alert")
        )
        assert low_notif is not None
