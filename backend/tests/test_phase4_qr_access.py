from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.security import hash_token
from app.models.core import User
from app.models.enums import EntryMethod, MembershipStatus, ScanResult
from app.models.membership import AccessLog, Membership
from app.models.system import AuditLog
from app.services.demo_seed import BRANCH_IDS, DEMO_PASSWORD, seed_demo_data
from app.services.qr_service import build_signed_qr_token, reset_qr_rate_limiters_for_tests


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


async def test_qr_generate_entry_exit_and_reuse_rejection(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    alex_headers = await _login_headers(seeded_client, "member.alex@ironpulse.ph")
    desk_headers = await _login_headers(seeded_client, "desk.bacoor@ironpulse.ph")

    # 1. Generate 60s QR pass
    gen_resp = await seeded_client.post("/api/v1/qr/generate", headers=alex_headers)
    assert gen_resp.status_code == 200
    gen_data = gen_resp.json()
    assert gen_data["ttl_seconds"] == 60
    assert gen_data["is_inside"] is False
    token_1 = gen_data["token"]

    # 2. Validate entry at Bacoor -> ALLOW, is_inside=True
    entry_resp = await seeded_client.post(
        "/api/v1/qr/validate",
        headers=desk_headers,
        json={"token": token_1, "direction": "entry"},
    )
    assert entry_resp.status_code == 200
    entry_data = entry_resp.json()
    assert entry_data["scan_result"] == "allow"
    assert entry_data["deny_reason"] is None
    assert entry_data["is_inside"] is True
    assert entry_data["branch_id"] == str(BRANCH_IDS["IP-BAC"])

    # 3. Immediate token reuse -> DENY TOKEN_REUSED + deny log recorded
    reuse_resp = await seeded_client.post(
        "/api/v1/qr/validate",
        headers=desk_headers,
        json={"token": token_1, "direction": "entry"},
    )
    assert reuse_resp.status_code == 200
    reuse_data = reuse_resp.json()
    assert reuse_data["scan_result"] == "deny"
    assert reuse_data["deny_reason"] == "TOKEN_REUSED"

    # 4. Generate fresh QR -> Validate exit -> ALLOW, is_inside=False
    gen_exit = await seeded_client.post("/api/v1/qr/generate", headers=alex_headers)
    assert gen_exit.status_code == 200
    assert gen_exit.json()["is_inside"] is True
    token_2 = gen_exit.json()["token"]

    exit_resp = await seeded_client.post(
        "/api/v1/qr/validate",
        headers=desk_headers,
        json={"token": token_2, "direction": "exit"},
    )
    assert exit_resp.status_code == 200
    assert exit_resp.json()["scan_result"] == "allow"
    assert exit_resp.json()["is_inside"] is False

    async with test_session_factory() as session:
        deny_log = await session.scalar(
            select(AccessLog).where(
                AccessLog.deny_reason == "TOKEN_REUSED",
                AccessLog.scan_result == ScanResult.DENY,
            )
        )
        assert deny_log is not None


async def test_qr_forged_signature_and_expired_token(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    desk_headers = await _login_headers(seeded_client, "desk.bacoor@ironpulse.ph")

    # Forged signature -> INVALID_SIGNATURE
    forged_resp = await seeded_client.post(
        "/api/v1/qr/validate",
        headers=desk_headers,
        json={"token": "gc1:bad:token:12345.fakesig", "direction": "entry"},
    )
    assert forged_resp.status_code == 200
    assert forged_resp.json()["scan_result"] == "deny"
    assert forged_resp.json()["deny_reason"] == "INVALID_SIGNATURE"

    # Expired token (signed with past timestamp) -> EXPIRED
    async with test_session_factory() as session:
        alex = await session.scalar(select(User).where(User.email == "member.alex@ironpulse.ph"))
        assert alex is not None
        mem = await session.scalar(select(Membership).where(Membership.user_id == alex.id))
        assert mem is not None
        past_exp = datetime.now(UTC) - timedelta(seconds=15)
        expired_token = build_signed_qr_token(mem.id, past_exp)
        mem.current_qr_token = hash_token(expired_token)
        mem.qr_expires_at = past_exp
        await session.commit()

    exp_resp = await seeded_client.post(
        "/api/v1/qr/validate",
        headers=desk_headers,
        json={"token": expired_token, "direction": "entry"},
    )
    assert exp_resp.status_code == 200
    assert exp_resp.json()["scan_result"] == "deny"
    assert exp_resp.json()["deny_reason"] == "EXPIRED"


async def test_branch_scope_single_vs_all_branch_and_antipassback(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    admin_headers = await _login_headers(seeded_client, "admin@ironpulse.ph")
    alex_headers = await _login_headers(seeded_client, "member.alex@ironpulse.ph")
    maria_headers = await _login_headers(seeded_client, "maria.santos@ironpulse.ph")
    desk_headers = await _login_headers(seeded_client, "desk.bacoor@ironpulse.ph")

    # Reset Maria to outside so we test single-branch cross-branch denial & anti-passback cleanly
    async with test_session_factory() as session:
        maria = await session.scalar(select(User).where(User.email == "maria.santos@ironpulse.ph"))
        assert maria is not None
        maria_mem = await session.scalar(select(Membership).where(Membership.user_id == maria.id))
        assert maria_mem is not None
        maria_mem.is_inside = False
        maria_mem.current_branch_id = None
        await session.commit()

    # Maria (Single-Branch Bacoor) tries to enter Makati -> BRANCH_NOT_INCLUDED
    maria_qr_1 = (await seeded_client.post("/api/v1/qr/generate", headers=maria_headers)).json()[
        "token"
    ]
    wrong_branch_resp = await seeded_client.post(
        "/api/v1/qr/validate",
        headers=admin_headers,
        json={
            "token": maria_qr_1,
            "branch_id": str(BRANCH_IDS["IP-MAK"]),
            "direction": "entry",
        },
    )
    assert wrong_branch_resp.status_code == 200
    assert wrong_branch_resp.json()["scan_result"] == "deny"
    assert wrong_branch_resp.json()["deny_reason"] == "BRANCH_NOT_INCLUDED"

    # Alex (All-Branch Pro) enters BGC -> ALLOW
    alex_qr_1 = (await seeded_client.post("/api/v1/qr/generate", headers=alex_headers)).json()[
        "token"
    ]
    bgc_entry = await seeded_client.post(
        "/api/v1/qr/validate",
        headers=admin_headers,
        json={
            "token": alex_qr_1,
            "branch_id": str(BRANCH_IDS["IP-BGC"]),
            "direction": "entry",
        },
    )
    assert bgc_entry.status_code == 200
    assert bgc_entry.json()["scan_result"] == "allow"
    assert bgc_entry.json()["is_inside"] is True

    # Anti-passback: Alex generates new QR and tries Bacoor while inside BGC -> ALREADY_INSIDE
    alex_qr_2 = (await seeded_client.post("/api/v1/qr/generate", headers=alex_headers)).json()[
        "token"
    ]
    double_entry = await seeded_client.post(
        "/api/v1/qr/validate",
        headers=desk_headers,
        json={"token": alex_qr_2, "direction": "entry"},
    )
    assert double_entry.status_code == 200
    assert double_entry.json()["scan_result"] == "deny"
    assert double_entry.json()["deny_reason"] == "ALREADY_INSIDE"

    # Anti-passback: Alex tries to exit from Bacoor while checked in at BGC -> WRONG_EXIT_BRANCH
    alex_qr_3 = (await seeded_client.post("/api/v1/qr/generate", headers=alex_headers)).json()[
        "token"
    ]
    wrong_exit = await seeded_client.post(
        "/api/v1/qr/validate",
        headers=desk_headers,
        json={"token": alex_qr_3, "direction": "exit"},
    )
    assert wrong_exit.status_code == 200
    assert wrong_exit.json()["scan_result"] == "deny"
    assert wrong_exit.json()["deny_reason"] == "WRONG_EXIT_BRANCH"

    # Anti-passback: Maria (outside) tries to exit -> NOT_INSIDE
    maria_qr_2 = (await seeded_client.post("/api/v1/qr/generate", headers=maria_headers)).json()[
        "token"
    ]
    not_inside_exit = await seeded_client.post(
        "/api/v1/qr/validate",
        headers=desk_headers,
        json={"token": maria_qr_2, "direction": "exit"},
    )
    assert not_inside_exit.status_code == 200
    assert not_inside_exit.json()["scan_result"] == "deny"
    assert not_inside_exit.json()["deny_reason"] == "NOT_INSIDE"


async def test_frozen_and_expired_memberships_blocked(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    carlo_headers = await _login_headers(seeded_client, "carlo.dizon@ironpulse.ph")
    alex_headers = await _login_headers(seeded_client, "member.alex@ironpulse.ph")
    desk_headers = await _login_headers(seeded_client, "desk.bacoor@ironpulse.ph")

    # Carlo (EXPIRED) cannot generate QR -> 403 MEMBERSHIP_EXPIRED
    carlo_gen = await seeded_client.post("/api/v1/qr/generate", headers=carlo_headers)
    assert carlo_gen.status_code == 403
    assert carlo_gen.json()["error"]["code"] == "MEMBERSHIP_EXPIRED"

    # Alex generates QR, then gets frozen before scanning -> scan returns MEMBERSHIP_FROZEN
    alex_qr_resp = await seeded_client.post("/api/v1/qr/generate", headers=alex_headers)
    alex_qr = alex_qr_resp.json()["token"]
    async with test_session_factory() as session:
        alex = await session.scalar(select(User).where(User.email == "member.alex@ironpulse.ph"))
        assert alex is not None
        alex_mem = await session.scalar(select(Membership).where(Membership.user_id == alex.id))
        assert alex_mem is not None
        alex_mem.status = MembershipStatus.FROZEN
        await session.commit()

    frozen_scan = await seeded_client.post(
        "/api/v1/qr/validate",
        headers=desk_headers,
        json={"token": alex_qr, "direction": "entry"},
    )
    assert frozen_scan.status_code == 200
    assert frozen_scan.json()["scan_result"] == "deny"
    assert frozen_scan.json()["deny_reason"] == "MEMBERSHIP_FROZEN"

    # Frozen member cannot generate new QR -> 403 MEMBERSHIP_FROZEN
    frozen_gen = await seeded_client.post("/api/v1/qr/generate", headers=alex_headers)
    assert frozen_gen.status_code == 403
    assert frozen_gen.json()["error"]["code"] == "MEMBERSHIP_FROZEN"


async def test_rbac_and_cross_branch_isolation(seeded_client: AsyncClient) -> None:
    alex_headers = await _login_headers(seeded_client, "member.alex@ironpulse.ph")
    desk_headers = await _login_headers(seeded_client, "desk.bacoor@ironpulse.ph")
    makati_id = str(BRANCH_IDS["IP-MAK"])

    # Customer cannot call staff QR endpoints -> 403 FORBIDDEN_ROLE
    for method, url, body in [
        ("POST", "/api/v1/qr/validate", {"token": "abc", "direction": "entry"}),
        ("POST", "/api/v1/qr/override", {"override_reason": "Emergency unlock"}),
        ("GET", "/api/v1/qr/offline-snapshot", None),
        (
            "POST",
            "/api/v1/qr/sync",
            {
                "events": [
                    {
                        "client_event_id": str(uuid4()),
                        "direction": "entry",
                        "scan_result": "allow",
                        "scanned_at": datetime.now(UTC).isoformat(),
                    }
                ]
            },
        ),
        ("GET", "/api/v1/qr/logs", None),
        ("POST", "/api/v1/memberships/walk-in", {"client_name": "Guest One"}),
    ]:
        resp = await seeded_client.request(method, url, headers=alex_headers, json=body)
        assert resp.status_code == 403
        assert resp.json()["error"]["code"] == "FORBIDDEN_ROLE"

    # Bacoor front desk cannot target Makati -> 403 CROSS_BRANCH_FORBIDDEN
    for method, url, body in [
        ("POST", "/api/v1/qr/validate", {"token": "abc", "branch_id": makati_id}),
        (
            "POST",
            "/api/v1/qr/override",
            {"branch_id": makati_id, "override_reason": "Valid reason"},
        ),
        ("GET", f"/api/v1/qr/offline-snapshot?branch_id={makati_id}", None),
        ("GET", f"/api/v1/qr/logs?branch_id={makati_id}", None),
        (
            "POST",
            "/api/v1/qr/sync",
            {
                "branch_id": makati_id,
                "events": [
                    {
                        "client_event_id": str(uuid4()),
                        "direction": "entry",
                        "scan_result": "allow",
                        "scanned_at": datetime.now(UTC).isoformat(),
                    }
                ],
            },
        ),
        (
            "POST",
            "/api/v1/memberships/walk-in",
            {"client_name": "Guest Two", "branch_id": makati_id},
        ),
    ]:
        resp = await seeded_client.request(method, url, headers=desk_headers, json=body)
        assert resp.status_code == 403
        assert resp.json()["error"]["code"] == "CROSS_BRANCH_FORBIDDEN"


async def test_manual_override_requires_reason_and_writes_audit_log(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    desk_headers = await _login_headers(seeded_client, "desk.bacoor@ironpulse.ph")

    # Short/blank override reason rejected -> 422 VALIDATION_ERROR
    bad_override = await seeded_client.post(
        "/api/v1/qr/override",
        headers=desk_headers,
        json={"action": "entry", "override_reason": "   "},
    )
    assert bad_override.status_code == 422
    assert bad_override.json()["error"]["code"] == "VALIDATION_ERROR"

    # Lookup Alex's membership ID
    lookup = await seeded_client.get(
        "/api/v1/memberships/lookup",
        headers=desk_headers,
        params={"q": "Alex Rivera"},
    )
    assert lookup.status_code == 200
    alex_mem_id = lookup.json()["items"][0]["membership_id"]

    # Valid override updates membership is_inside and writes access_logs + audit_logs
    ok_override = await seeded_client.post(
        "/api/v1/qr/override",
        headers=desk_headers,
        json={
            "membership_id": alex_mem_id,
            "action": "entry",
            "override_reason": "Member phone battery depleted at turnstile.",
        },
    )
    assert ok_override.status_code == 200
    body = ok_override.json()
    assert body["is_inside"] is True
    assert body["member_name"] == "Alex Rivera"

    async with test_session_factory() as session:
        acc = await session.scalar(
            select(AccessLog).where(AccessLog.entry_method == EntryMethod.MANUAL_OVERRIDE)
        )
        assert acc is not None
        assert acc.override_reason == "Member phone battery depleted at turnstile."

        audit = await session.scalar(
            select(AuditLog).where(AuditLog.action == "MANUAL_DOOR_OVERRIDE")
        )
        assert audit is not None
        assert audit.target_id == str(acc.id)


async def test_walk_in_pass_issue_entry_antipassback_and_exit(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    desk_headers = await _login_headers(seeded_client, "desk.bacoor@ironpulse.ph")

    # Insufficient cash -> 400 INSUFFICIENT_CASH
    low_cash = await seeded_client.post(
        "/api/v1/memberships/walk-in",
        headers=desk_headers,
        json={"client_name": "Juan Dela Cruz", "cash_tendered_php": "100.00"},
    )
    assert low_cash.status_code == 400
    assert low_cash.json()["error"]["code"] == "INSUFFICIENT_CASH"

    # Valid walk-in pass -> 201 + change + QR token
    walkin_resp = await seeded_client.post(
        "/api/v1/memberships/walk-in",
        headers=desk_headers,
        json={
            "client_name": "Juan Dela Cruz",
            "client_contact": "+639181112233",
            "cash_tendered_php": "500.00",
        },
    )
    assert walkin_resp.status_code == 201
    walkin = walkin_resp.json()
    assert walkin["amount_php"] == "150.00"
    assert walkin["change_due_php"] == "350.00"
    assert walkin["receipt_number"].startswith("RCP-IP-")
    qr_token = walkin["qr_token"]

    # Walk-in entry -> ALLOW
    entry = await seeded_client.post(
        "/api/v1/qr/validate",
        headers=desk_headers,
        json={"token": qr_token, "direction": "entry"},
    )
    assert entry.status_code == 200
    assert entry.json()["scan_result"] == "allow"
    assert entry.json()["member_name"] == "Juan Dela Cruz"

    # Walk-in second entry while inside -> ALREADY_INSIDE
    double_entry = await seeded_client.post(
        "/api/v1/qr/validate",
        headers=desk_headers,
        json={"token": qr_token, "direction": "entry"},
    )
    assert double_entry.status_code == 200
    assert double_entry.json()["scan_result"] == "deny"
    assert double_entry.json()["deny_reason"] == "ALREADY_INSIDE"

    # Walk-in exit with same day slip -> ALLOW, clears token
    exit_resp = await seeded_client.post(
        "/api/v1/qr/validate",
        headers=desk_headers,
        json={"token": qr_token, "direction": "exit"},
    )
    assert exit_resp.status_code == 200
    assert exit_resp.json()["scan_result"] == "allow"
    assert exit_resp.json()["is_inside"] is False

    # Walk-in token reuse after exit -> TOKEN_REUSED
    reuse = await seeded_client.post(
        "/api/v1/qr/validate",
        headers=desk_headers,
        json={"token": qr_token, "direction": "entry"},
    )
    assert reuse.status_code == 200
    assert reuse.json()["scan_result"] == "deny"
    assert reuse.json()["deny_reason"] == "TOKEN_REUSED"

    async with test_session_factory() as session:
        audit = await session.scalar(
            select(AuditLog).where(AuditLog.action == "WALK_IN_PASS_ISSUED")
        )
        assert audit is not None


async def test_offline_snapshot_and_idempotent_sync(
    seeded_client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    desk_headers = await _login_headers(seeded_client, "desk.bacoor@ironpulse.ph")

    snap_resp = await seeded_client.get("/api/v1/qr/offline-snapshot", headers=desk_headers)
    assert snap_resp.status_code == 200
    snap = snap_resp.json()
    assert snap["branch_code"] == "IP-BAC"
    assert snap["snapshot_signature"]
    # Ensure no PII email/phone fields are exposed in snapshot members
    assert len(snap["members"]) >= 2
    for member in snap["members"]:
        assert "email" not in member
        assert "phone" not in member

    alex_entry = next(m for m in snap["members"] if m["member_name"] == "Alex Rivera")
    alex_token = build_signed_qr_token(
        uuid4().__class__(alex_entry["membership_id"]),
        datetime.now(UTC) + timedelta(minutes=1),
    )
    event_id_1 = str(uuid4())
    event_id_2 = str(uuid4())
    device_time = (datetime.now(UTC) - timedelta(minutes=8)).isoformat()

    sync_payload = {
        "events": [
            {
                "client_event_id": event_id_1,
                "membership_id": alex_entry["membership_id"],
                "token": alex_token,
                "direction": "entry",
                "scan_result": "allow",
                "scanned_at": device_time,
            },
            {
                "client_event_id": event_id_2,
                "direction": "entry",
                "scan_result": "deny",
                "deny_reason": "INVALID_SIGNATURE",
                "scanned_at": device_time,
            },
        ]
    }

    first_sync = await seeded_client.post(
        "/api/v1/qr/sync",
        headers=desk_headers,
        json=sync_payload,
    )
    assert first_sync.status_code == 200
    first_data = first_sync.json()
    assert first_data["synced_count"] == 2
    assert first_data["duplicate_count"] == 0

    # Replaying exact batch must deduplicate cleanly
    second_sync = await seeded_client.post(
        "/api/v1/qr/sync",
        headers=desk_headers,
        json=sync_payload,
    )
    assert second_sync.status_code == 200
    second_data = second_sync.json()
    assert second_data["synced_count"] == 0
    assert second_data["duplicate_count"] == 2

    async with test_session_factory() as session:
        synced_log = await session.scalar(
            select(AccessLog).where(AccessLog.client_event_id == uuid4().__class__(event_id_1))
        )
        assert synced_log is not None
        assert synced_log.synced_at is not None

    # Verify /qr/logs feed returns logs and occupancy
    logs_resp = await seeded_client.get("/api/v1/qr/logs", headers=desk_headers)
    assert logs_resp.status_code == 200
    logs_data = logs_resp.json()
    assert logs_data["total"] >= 4
    assert logs_data["branch_inside_count"] is not None


async def test_qr_generate_rate_limit(seeded_client: AsyncClient) -> None:
    reset_qr_rate_limiters_for_tests()
    alex_headers = await _login_headers(seeded_client, "member.alex@ironpulse.ph")

    for _ in range(6):
        ok = await seeded_client.post("/api/v1/qr/generate", headers=alex_headers)
        assert ok.status_code == 200

    limited = await seeded_client.post("/api/v1/qr/generate", headers=alex_headers)
    assert limited.status_code == 429
    assert limited.json()["error"]["code"] == "RATE_LIMITED"
