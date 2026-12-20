import hashlib
import json
import secrets
from collections import defaultdict, deque
from datetime import UTC, date, datetime, time, timedelta, timezone
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.dependencies import require_branch_scope
from app.core.errors import AppError
from app.core.security import hash_token, sign_qr_payload, verify_qr_signature
from app.models.core import Branch, User
from app.models.enums import AccessScope, EntryMethod, MembershipStatus, ScanResult, UserRole
from app.models.membership import AccessLog, Membership, MembershipPlan
from app.schemas.qr import (
    AccessLogFeedItem,
    ManualOverrideRequest,
    ManualOverrideResponse,
    OfflineSnapshotMember,
    OfflineSnapshotResponse,
    OfflineSyncEventResult,
    OfflineSyncRequest,
    OfflineSyncResponse,
    PaginatedAccessLogsResponse,
    QrGenerateResponse,
    QrValidateRequest,
    QrValidateResponse,
)
from app.services.audit_service import write_audit_log

MANILA_TZ = timezone(timedelta(hours=8))
QR_TTL_SECONDS = 60
QR_GENERATE_LIMIT = 6
QR_VALIDATE_LIMIT = 120
RATE_WINDOW = timedelta(seconds=60)
MAX_OFFLINE_AGE = timedelta(hours=72)

_generate_timestamps: dict[UUID, deque[datetime]] = defaultdict(deque)
_validate_timestamps: dict[UUID, deque[datetime]] = defaultdict(deque)
_consumed_offline_token_hashes: dict[str, int] = {}


def reset_qr_rate_limiters_for_tests() -> None:
    """Clear in-memory QR sliding-window rate limiters and replay cache between test runs."""
    _generate_timestamps.clear()
    _validate_timestamps.clear()
    _consumed_offline_token_hashes.clear()


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _manila_today(now: datetime) -> date:
    return _as_utc(now).astimezone(MANILA_TZ).date()


def manila_end_of_day_utc(now: datetime) -> datetime:
    local_date = _manila_today(now)
    end_of_day = datetime.combine(local_date, time(23, 59, 59), tzinfo=MANILA_TZ)
    return end_of_day.astimezone(UTC)


def _enforce_window(
    buckets: dict[UUID, deque[datetime]],
    key: UUID,
    limit: int,
    now: datetime,
    message: str,
) -> None:
    cutoff = now - RATE_WINDOW
    # Prune drained keys to prevent unbounded memory growth.
    if len(buckets) > 1024:
        stale_keys = [
            bucket_key
            for bucket_key, bucket in buckets.items()
            if not bucket or bucket[-1] <= cutoff
        ]
        for bucket_key in stale_keys:
            del buckets[bucket_key]

    window = buckets.get(key)
    if window is not None:
        while window and window[0] <= cutoff:
            window.popleft()
        if not window:
            del buckets[key]
            window = None

    if window is not None and len(window) >= limit:
        retry_after = max(1, int((window[0] + RATE_WINDOW - now).total_seconds()) + 1)
        raise AppError(
            status_code=429,
            code="RATE_LIMITED",
            message=message,
            details={"retry_after_seconds": retry_after},
        )
    if window is None:
        window = deque()
        buckets[key] = window
    window.append(now)


def _prune_consumed_offline_tokens(now: datetime) -> None:
    cutoff_ts = int((now - MAX_OFFLINE_AGE).timestamp())
    expired_hashes = [
        digest for digest, exp_ts in _consumed_offline_token_hashes.items() if exp_ts < cutoff_ts
    ]
    for digest in expired_hashes:
        del _consumed_offline_token_hashes[digest]


def enforce_qr_generate_rate_limit(user_id: UUID, now: datetime | None = None) -> None:
    _enforce_window(
        _generate_timestamps,
        user_id,
        QR_GENERATE_LIMIT,
        now or datetime.now(UTC),
        "QR pass generation limit reached (6 per minute). Wait a moment before generating again.",
    )


def enforce_qr_validate_rate_limit(branch_id: UUID, now: datetime | None = None) -> None:
    _enforce_window(
        _validate_timestamps,
        branch_id,
        QR_VALIDATE_LIMIT,
        now or datetime.now(UTC),
        "Branch scanner rate limit reached (120 scans per minute).",
    )


def build_signed_qr_token(membership_id: UUID, expires_at: datetime) -> str:
    """Build an HMAC-signed single-use QR token string."""
    exp_ts = int(_as_utc(expires_at).timestamp())
    nonce = secrets.token_hex(8)
    payload = f"gc1:{membership_id.hex}:{nonce}:{exp_ts}"
    return sign_qr_payload(payload)


def parse_and_verify_qr_token(signed_token: str) -> tuple[UUID, int] | None:
    """Verify HMAC signature and decode `(membership_id, exp_ts)` or return None."""
    cleaned = signed_token.strip()
    payload = verify_qr_signature(cleaned)
    if payload is None:
        return None
    parts = payload.split(":")
    if len(parts) != 4 or parts[0] != "gc1" or len(parts[2]) != 16:
        return None
    try:
        membership_id = UUID(hex=parts[1])
        exp_ts = int(parts[3])
    except ValueError:
        return None
    return membership_id, exp_ts


async def _get_active_branch(db: AsyncSession, branch_id: UUID) -> Branch:
    branch = await db.scalar(
        select(Branch).where(Branch.id == branch_id, Branch.is_active.is_(True))
    )
    if branch is None:
        raise AppError(
            status_code=404,
            code="BRANCH_NOT_FOUND",
            message="Selected branch was not found or is inactive.",
        )
    return branch


async def _branch_inside_count(db: AsyncSession, branch_id: UUID) -> int:
    count = await db.scalar(
        select(func.count())
        .select_from(Membership)
        .where(
            Membership.is_inside.is_(True),
            Membership.current_branch_id == branch_id,
        )
    )
    return int(count or 0)


async def _resolve_member_name(db: AsyncSession, membership: Membership) -> str:
    if membership.user_id is not None:
        name = await db.scalar(select(User.full_name).where(User.id == membership.user_id))
        if name:
            return name
    return membership.client_name or "Walk-In Guest"


async def generate_member_qr(db: AsyncSession, current_user: User) -> QrGenerateResponse:
    now = datetime.now(UTC)
    enforce_qr_generate_rate_limit(current_user.id, now)
    today = _manila_today(now)

    memberships_result = await db.execute(
        select(Membership)
        .options(selectinload(Membership.plan))
        .where(Membership.user_id == current_user.id)
        .order_by(Membership.created_at.desc())
        .with_for_update()
    )
    memberships = list(memberships_result.scalars().all())
    if not memberships:
        raise AppError(
            status_code=403,
            code="NO_ACTIVE_MEMBERSHIP",
            message="Subscribe to a membership plan before generating an entrance QR pass.",
        )

    active_list = [m for m in memberships if m.status == MembershipStatus.ACTIVE]
    if active_list:
        membership = max(active_list, key=lambda m: m.end_date)
    else:
        frozen = next((m for m in memberships if m.status == MembershipStatus.FROZEN), None)
        membership = frozen or memberships[0]

    if membership.status == MembershipStatus.FROZEN:
        raise AppError(
            status_code=403,
            code="MEMBERSHIP_FROZEN",
            message="Your membership is currently frozen. Unfreeze it at the front desk to enter.",
        )

    if membership.status != MembershipStatus.ACTIVE or membership.end_date < today:
        raise AppError(
            status_code=403,
            code="MEMBERSHIP_EXPIRED",
            message="Your membership is inactive or expired. Renew to generate a QR entrance pass.",
        )

    expires_at = now + timedelta(seconds=QR_TTL_SECONDS)
    token = build_signed_qr_token(membership.id, expires_at)
    membership.current_qr_token = hash_token(token)
    membership.qr_expires_at = expires_at

    home_branch_name = (
        await db.scalar(select(Branch.name).where(Branch.id == membership.home_branch_id))
        or "Home Branch"
    )
    current_branch_name: str | None = None
    if membership.current_branch_id is not None:
        current_branch_name = await db.scalar(
            select(Branch.name).where(Branch.id == membership.current_branch_id)
        )

    await db.commit()

    return QrGenerateResponse(
        token=token,
        membership_id=membership.id,
        expires_at=expires_at,
        ttl_seconds=QR_TTL_SECONDS,
        plan_name=membership.plan.name,
        access_scope=membership.plan.access_scope,
        home_branch_id=membership.home_branch_id,
        home_branch_name=home_branch_name,
        is_inside=membership.is_inside,
        current_branch_id=membership.current_branch_id,
        current_branch_name=current_branch_name,
    )


def _deny_message(deny_reason: str, home_branch_name: str | None = None) -> str:
    if deny_reason == "INVALID_SIGNATURE":
        return "Access denied: QR signature is invalid or unrecognized."
    if deny_reason == "MEMBERSHIP_NOT_FOUND":
        return "Access denied: Membership record was not found."
    if deny_reason == "EXPIRED":
        return "Access denied: QR pass or membership has expired. Generate a fresh pass or renew."
    if deny_reason == "TOKEN_REUSED":
        return "Access denied: Single-use QR token was already consumed or superseded."
    if deny_reason == "MEMBERSHIP_FROZEN":
        return "Access denied: Membership is currently frozen."
    if deny_reason == "BRANCH_NOT_INCLUDED":
        home_label = home_branch_name or "its home branch"
        return (
            f"Access denied: Single-branch plan is valid at {home_label} only. "
            "Upgrade to All-Branch Pro or issue a One-Day Walk-In pass."
        )
    if deny_reason == "ALREADY_INSIDE":
        return "Anti-passback denial: Member is already checked in inside the club."
    if deny_reason == "NOT_INSIDE":
        return "Anti-passback denial: Member has no active check-in to check out from."
    if deny_reason == "WRONG_EXIT_BRANCH":
        return "Anti-passback denial: Member is currently checked in at a different branch."
    return "Access denied."


async def validate_qr_scan(
    db: AsyncSession,
    current_user: User,
    payload: QrValidateRequest,
) -> QrValidateResponse:
    scoped_branch_id = require_branch_scope(current_user, payload.branch_id)
    if scoped_branch_id is None:
        raise AppError(
            status_code=400,
            code="BRANCH_REQUIRED",
            message="Specify branch_id when validating QR scans as super admin.",
        )

    now = datetime.now(UTC)
    enforce_qr_validate_rate_limit(scoped_branch_id, now)
    branch = await _get_active_branch(db, scoped_branch_id)

    entry_method = (
        EntryMethod.QR_ENTRY if payload.direction == "entry" else EntryMethod.QR_EXIT
    )
    cleaned_token = payload.token.strip()
    parsed = parse_and_verify_qr_token(cleaned_token)

    if parsed is None:
        access_log = AccessLog(
            membership_id=None,
            branch_id=branch.id,
            entry_method=entry_method,
            scan_result=ScanResult.DENY,
            deny_reason="INVALID_SIGNATURE",
            scanned_at=now,
        )
        db.add(access_log)
        await db.commit()
        inside_count = await _branch_inside_count(db, branch.id)
        return QrValidateResponse(
            scan_result=ScanResult.DENY,
            direction=payload.direction,
            deny_reason="INVALID_SIGNATURE",
            message=_deny_message("INVALID_SIGNATURE"),
            access_log_id=access_log.id,
            membership_id=None,
            member_name=None,
            plan_name=None,
            access_scope=None,
            home_branch_id=None,
            home_branch_name=None,
            is_inside=None,
            branch_id=branch.id,
            branch_name=branch.name,
            branch_inside_count=inside_count,
            branch_max_capacity=branch.max_capacity,
            scanned_at=now,
        )

    membership_id, exp_ts = parsed
    membership = (
        await db.execute(
            select(Membership)
            .options(selectinload(Membership.plan))
            .where(Membership.id == membership_id)
            .with_for_update()
        )
    ).scalar_one_or_none()

    if membership is None:
        access_log = AccessLog(
            membership_id=None,
            branch_id=branch.id,
            entry_method=entry_method,
            scan_result=ScanResult.DENY,
            deny_reason="MEMBERSHIP_NOT_FOUND",
            scanned_at=now,
        )
        db.add(access_log)
        await db.commit()
        inside_count = await _branch_inside_count(db, branch.id)
        return QrValidateResponse(
            scan_result=ScanResult.DENY,
            direction=payload.direction,
            deny_reason="MEMBERSHIP_NOT_FOUND",
            message=_deny_message("MEMBERSHIP_NOT_FOUND"),
            access_log_id=access_log.id,
            membership_id=None,
            member_name=None,
            plan_name=None,
            access_scope=None,
            home_branch_id=None,
            home_branch_name=None,
            is_inside=None,
            branch_id=branch.id,
            branch_name=branch.name,
            branch_inside_count=inside_count,
            branch_max_capacity=branch.max_capacity,
            scanned_at=now,
        )

    member_name = await _resolve_member_name(db, membership)
    home_branch_name = (
        await db.scalar(select(Branch.name).where(Branch.id == membership.home_branch_id))
        or "Home Branch"
    )
    today = _manila_today(now)
    token_hash = hash_token(cleaned_token)
    now_ts = int(now.timestamp())

    deny_reason: str | None = None
    if exp_ts <= now_ts:
        deny_reason = "EXPIRED"
    elif membership.current_qr_token != token_hash:
        deny_reason = "TOKEN_REUSED"
    elif membership.qr_expires_at is not None and _as_utc(membership.qr_expires_at) <= now:
        deny_reason = "EXPIRED"
    elif membership.status == MembershipStatus.FROZEN:
        deny_reason = "MEMBERSHIP_FROZEN"
    elif membership.status != MembershipStatus.ACTIVE or membership.end_date < today:
        deny_reason = "EXPIRED"
    elif (
        membership.plan.access_scope == AccessScope.SINGLE_BRANCH
        and membership.home_branch_id != branch.id
    ):
        deny_reason = "BRANCH_NOT_INCLUDED"
    elif payload.direction == "entry" and membership.is_inside:
        deny_reason = "ALREADY_INSIDE"
    elif payload.direction == "exit" and not membership.is_inside:
        deny_reason = "NOT_INSIDE"
    elif (
        payload.direction == "exit"
        and membership.current_branch_id is not None
        and membership.current_branch_id != branch.id
    ):
        deny_reason = "WRONG_EXIT_BRANCH"

    if deny_reason is not None:
        access_log = AccessLog(
            membership_id=membership.id,
            branch_id=branch.id,
            entry_method=entry_method,
            scan_result=ScanResult.DENY,
            deny_reason=deny_reason,
            scanned_at=now,
        )
        db.add(access_log)
        await db.commit()
        inside_count = await _branch_inside_count(db, branch.id)
        return QrValidateResponse(
            scan_result=ScanResult.DENY,
            direction=payload.direction,
            deny_reason=deny_reason,
            message=_deny_message(deny_reason, home_branch_name),
            access_log_id=access_log.id,
            membership_id=membership.id,
            member_name=member_name,
            plan_name=membership.plan.name,
            access_scope=membership.plan.access_scope,
            home_branch_id=membership.home_branch_id,
            home_branch_name=home_branch_name,
            is_inside=membership.is_inside,
            branch_id=branch.id,
            branch_name=branch.name,
            branch_inside_count=inside_count,
            branch_max_capacity=branch.max_capacity,
            scanned_at=now,
        )

    if payload.direction == "entry":
        membership.is_inside = True
        membership.current_branch_id = branch.id
        message = f"Access granted: {member_name} checked in at {branch.name}."
    else:
        membership.is_inside = False
        membership.current_branch_id = None
        message = f"Exit confirmed: {member_name} checked out of {branch.name}."

    # Regular member QR passes are strictly single-use on any valid scan.
    # Walk-in passes remain valid for same-day checkout until exit clears the token.
    if not membership.plan.is_walk_in or payload.direction == "exit":
        membership.current_qr_token = None
        membership.qr_expires_at = None
        _prune_consumed_offline_tokens(now)
        _consumed_offline_token_hashes[token_hash] = exp_ts

    access_log = AccessLog(
        membership_id=membership.id,
        branch_id=branch.id,
        entry_method=entry_method,
        scan_result=ScanResult.ALLOW,
        scanned_at=now,
    )
    db.add(access_log)
    await db.commit()
    inside_count = await _branch_inside_count(db, branch.id)

    return QrValidateResponse(
        scan_result=ScanResult.ALLOW,
        direction=payload.direction,
        deny_reason=None,
        message=message,
        access_log_id=access_log.id,
        membership_id=membership.id,
        member_name=member_name,
        plan_name=membership.plan.name,
        access_scope=membership.plan.access_scope,
        home_branch_id=membership.home_branch_id,
        home_branch_name=home_branch_name,
        is_inside=membership.is_inside,
        branch_id=branch.id,
        branch_name=branch.name,
        branch_inside_count=inside_count,
        branch_max_capacity=branch.max_capacity,
        scanned_at=now,
    )


async def perform_manual_override(
    db: AsyncSession,
    current_user: User,
    payload: ManualOverrideRequest,
    *,
    ip_address: str | None = None,
) -> ManualOverrideResponse:
    scoped_branch_id = require_branch_scope(current_user, payload.branch_id)
    if scoped_branch_id is None:
        raise AppError(
            status_code=400,
            code="BRANCH_REQUIRED",
            message="Specify branch_id when performing a manual door override as super admin.",
        )

    branch = await _get_active_branch(db, scoped_branch_id)
    now = datetime.now(UTC)

    membership: Membership | None = None
    member_name: str | None = None
    old_state: dict[str, object] | None = None

    if payload.membership_id is not None:
        membership = (
            await db.execute(
                select(Membership)
                .options(selectinload(Membership.plan))
                .where(Membership.id == payload.membership_id)
                .with_for_update()
            )
        ).scalar_one_or_none()
        if membership is None:
            raise AppError(
                status_code=404,
                code="MEMBERSHIP_NOT_FOUND",
                message="Target membership was not found.",
            )
        if current_user.role != UserRole.SUPER_ADMIN:
            is_branch_eligible = (
                membership.plan.access_scope == AccessScope.ALL_BRANCHES
                or membership.home_branch_id == branch.id
                or membership.current_branch_id == branch.id
            )
            if not is_branch_eligible:
                raise AppError(
                    status_code=403,
                    code="CROSS_BRANCH_FORBIDDEN",
                    message=(
                        "This membership is not eligible for manual override at this branch."
                    ),
                )
        member_name = await _resolve_member_name(db, membership)
        old_state = {
            "is_inside": membership.is_inside,
            "current_branch_id": (
                str(membership.current_branch_id) if membership.current_branch_id else None
            ),
        }
        if payload.action == "entry":
            membership.is_inside = True
            membership.current_branch_id = branch.id
        elif payload.action == "exit":
            membership.is_inside = False
            membership.current_branch_id = None

    access_log = AccessLog(
        membership_id=membership.id if membership else None,
        branch_id=branch.id,
        entry_method=EntryMethod.MANUAL_OVERRIDE,
        scan_result=ScanResult.ALLOW,
        scanned_at=now,
        override_by=current_user.id,
        override_reason=payload.override_reason,
    )
    db.add(access_log)
    await db.flush()

    audit_entry = write_audit_log(
        db,
        actor_id=current_user.id,
        branch_id=branch.id,
        action="MANUAL_DOOR_OVERRIDE",
        target_table="access_logs",
        target_id=str(access_log.id),
        old_value=old_state,
        new_value={
            "action": payload.action,
            "override_reason": payload.override_reason,
            "membership_id": str(membership.id) if membership else None,
            "is_inside": membership.is_inside if membership else None,
        },
        ip_address=ip_address,
    )
    await db.flush()
    await db.commit()

    inside_count = await _branch_inside_count(db, branch.id)
    return ManualOverrideResponse(
        access_log_id=access_log.id,
        audit_log_id=audit_entry.id,
        branch_id=branch.id,
        branch_name=branch.name,
        membership_id=membership.id if membership else None,
        member_name=member_name,
        action=payload.action,
        override_reason=payload.override_reason,
        override_by_name=current_user.full_name,
        is_inside=membership.is_inside if membership else None,
        branch_inside_count=inside_count,
        branch_max_capacity=branch.max_capacity,
        scanned_at=now,
    )


async def get_offline_snapshot(
    db: AsyncSession,
    current_user: User,
    *,
    branch_id: UUID | None = None,
) -> OfflineSnapshotResponse:
    scoped_branch_id = require_branch_scope(current_user, branch_id)
    if scoped_branch_id is None:
        raise AppError(
            status_code=400,
            code="BRANCH_REQUIRED",
            message="Specify branch_id when downloading an offline kiosk snapshot as super admin.",
        )

    branch = await _get_active_branch(db, scoped_branch_id)
    now = datetime.now(UTC)
    today = _manila_today(now)

    rows = (
        await db.execute(
            select(Membership, MembershipPlan, Branch, User)
            .join(MembershipPlan, MembershipPlan.id == Membership.plan_id)
            .join(Branch, Branch.id == Membership.home_branch_id)
            .outerjoin(User, User.id == Membership.user_id)
            .where(
                Membership.status == MembershipStatus.ACTIVE,
                Membership.end_date >= today,
                or_(
                    MembershipPlan.access_scope == AccessScope.ALL_BRANCHES,
                    Membership.home_branch_id == branch.id,
                ),
            )
            .order_by(Membership.created_at.desc())
        )
    ).all()

    members = [
        OfflineSnapshotMember(
            membership_id=membership.id,
            member_name=(
                user.full_name if user else (membership.client_name or "Walk-In Guest")
            ),
            plan_name=plan.name,
            access_scope=plan.access_scope,
            home_branch_id=membership.home_branch_id,
            home_branch_name=home_branch.name,
            status=membership.status,
            end_date=membership.end_date,
            is_inside=membership.is_inside,
            current_branch_id=membership.current_branch_id,
            is_walk_in=plan.is_walk_in,
        )
        for membership, plan, home_branch, user in rows
    ]

    inside_count = await _branch_inside_count(db, branch.id)
    canonical_payload = {
        "branch_id": str(branch.id),
        "generated_at": now.isoformat(),
        "members": sorted(
            (
                {
                    "membership_id": str(m.membership_id),
                    "access_scope": m.access_scope.value,
                    "home_branch_id": str(m.home_branch_id),
                    "status": m.status.value,
                    "end_date": m.end_date.isoformat(),
                    "is_inside": m.is_inside,
                    "current_branch_id": (
                        str(m.current_branch_id) if m.current_branch_id else None
                    ),
                    "is_walk_in": m.is_walk_in,
                }
                for m in members
            ),
            key=lambda entry: entry["membership_id"],
        ),
    }
    canonical_hash = hashlib.sha256(
        json.dumps(canonical_payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()
    sig_payload = f"snapshot:{branch.id}:{int(now.timestamp())}:{canonical_hash}"
    snapshot_signature = sign_qr_payload(sig_payload).rsplit(".", 1)[1]

    return OfflineSnapshotResponse(
        branch_id=branch.id,
        branch_code=branch.code,
        branch_name=branch.name,
        max_capacity=branch.max_capacity,
        inside_count=inside_count,
        generated_at=now,
        snapshot_signature=snapshot_signature,
        members=members,
    )


async def sync_offline_scans(
    db: AsyncSession,
    current_user: User,
    payload: OfflineSyncRequest,
) -> OfflineSyncResponse:
    scoped_branch_id = require_branch_scope(current_user, payload.branch_id)
    if scoped_branch_id is None:
        raise AppError(
            status_code=400,
            code="BRANCH_REQUIRED",
            message="Specify branch_id when syncing offline scans as super admin.",
        )

    branch = await _get_active_branch(db, scoped_branch_id)
    now = datetime.now(UTC)
    _prune_consumed_offline_tokens(now)

    ordered_events = sorted(payload.events, key=lambda item: _as_utc(item.scanned_at))
    results: list[OfflineSyncEventResult] = []
    synced_count = 0
    duplicate_count = 0
    conflict_count = 0
    seen_in_batch: set[UUID] = set()
    seen_token_hashes: set[str] = set()

    for event in ordered_events:
        if event.client_event_id in seen_in_batch:
            duplicate_count += 1
            results.append(
                OfflineSyncEventResult(
                    client_event_id=event.client_event_id,
                    status="duplicate",
                    access_log_id=None,
                    scan_result=event.scan_result,
                    deny_reason=event.deny_reason,
                    note="Duplicate client_event_id within batch.",
                )
            )
            continue
        seen_in_batch.add(event.client_event_id)

        existing = await db.scalar(
            select(AccessLog).where(AccessLog.client_event_id == event.client_event_id)
        )
        if existing is not None:
            duplicate_count += 1
            results.append(
                OfflineSyncEventResult(
                    client_event_id=event.client_event_id,
                    status="duplicate",
                    access_log_id=existing.id,
                    scan_result=existing.scan_result,
                    deny_reason=existing.deny_reason,
                    note="Already synced previously.",
                )
            )
            continue

        entry_method = (
            EntryMethod.QR_ENTRY if event.direction == "entry" else EntryMethod.QR_EXIT
        )
        event_scanned_at = _as_utc(event.scanned_at)
        final_result = event.scan_result
        final_deny_reason = event.deny_reason
        status_label: str = "synced"
        note: str | None = None

        verified_membership_id: UUID | None = None
        token_valid = False
        token_expired = False
        token_exp_ts: int | None = None
        token_hash: str | None = None
        if event.token:
            cleaned_event_token = event.token.strip()
            parsed = parse_and_verify_qr_token(cleaned_event_token)
            if parsed is not None:
                parsed_mid, parsed_exp_ts = parsed
                if event.membership_id is None or event.membership_id == parsed_mid:
                    verified_membership_id = parsed_mid
                    token_exp_ts = parsed_exp_ts
                    token_hash = hash_token(cleaned_event_token)
                    token_valid = True
                    token_expired = parsed_exp_ts < int(event_scanned_at.timestamp())

        membership: Membership | None = None
        if verified_membership_id is not None:
            membership = (
                await db.execute(
                    select(Membership)
                    .options(selectinload(Membership.plan))
                    .where(Membership.id == verified_membership_id)
                    .with_for_update()
                )
            ).scalar_one_or_none()
        elif event.scan_result == ScanResult.DENY and not event.token and event.membership_id:
            membership = await db.scalar(
                select(Membership)
                .options(selectinload(Membership.plan))
                .where(Membership.id == event.membership_id)
            )

        if event_scanned_at > now + timedelta(minutes=5):
            final_result = ScanResult.DENY
            final_deny_reason = "FUTURE_TIMESTAMP"
            status_label = "conflict"
            note = "Offline scan timestamp is more than 5 minutes in the future."
        elif event_scanned_at < now - MAX_OFFLINE_AGE:
            final_result = ScanResult.DENY
            final_deny_reason = "OFFLINE_EVENT_TOO_OLD"
            status_label = "conflict"
            note = "Offline scan timestamp exceeds the maximum 72-hour sync window."
        elif event.scan_result == ScanResult.ALLOW:
            if not token_valid or token_hash is None or token_exp_ts is None:
                final_result = ScanResult.DENY
                final_deny_reason = "INVALID_OFFLINE_TOKEN"
                status_label = "conflict"
                note = "Offline allow event is missing or failed QR signature verification."
            elif token_expired:
                final_result = ScanResult.DENY
                final_deny_reason = "TOKEN_EXPIRED"
                status_label = "conflict"
                note = "Offline QR token was already expired at scan time."
            elif membership is None:
                final_result = ScanResult.DENY
                final_deny_reason = "MEMBERSHIP_NOT_FOUND"
                status_label = "conflict"
                note = "Membership record no longer exists on server."
            elif (
                token_hash in seen_token_hashes
                or token_hash in _consumed_offline_token_hashes
            ):
                final_result = ScanResult.DENY
                final_deny_reason = "TOKEN_REUSED"
                status_label = "conflict"
                note = "QR token was already consumed by another scan event."
            elif membership.status == MembershipStatus.FROZEN:
                final_result = ScanResult.DENY
                final_deny_reason = "MEMBERSHIP_FROZEN"
                status_label = "conflict"
                note = "Membership was frozen on server before sync."
            elif (
                membership.status != MembershipStatus.ACTIVE
                or membership.end_date < _manila_today(event_scanned_at)
            ):
                final_result = ScanResult.DENY
                final_deny_reason = "EXPIRED"
                status_label = "conflict"
                note = "Membership expired before offline scan time."
            elif (
                membership.plan.access_scope == AccessScope.SINGLE_BRANCH
                and membership.home_branch_id != branch.id
            ):
                final_result = ScanResult.DENY
                final_deny_reason = "BRANCH_NOT_INCLUDED"
                status_label = "conflict"
                note = "Single-branch plan does not include this branch."
            elif event.direction == "entry" and membership.is_inside:
                final_result = ScanResult.DENY
                final_deny_reason = "ALREADY_INSIDE"
                status_label = "conflict"
                note = "Member is already checked in on server."
            elif event.direction == "exit" and not membership.is_inside:
                final_result = ScanResult.DENY
                final_deny_reason = "NOT_INSIDE"
                status_label = "conflict"
                note = "Member has no active check-in on server."
            elif (
                event.direction == "exit"
                and membership.current_branch_id is not None
                and membership.current_branch_id != branch.id
            ):
                final_result = ScanResult.DENY
                final_deny_reason = "WRONG_EXIT_BRANCH"
                status_label = "conflict"
                note = "Member is checked in at a different branch."
            else:
                if event.direction == "entry":
                    membership.is_inside = True
                    membership.current_branch_id = branch.id
                else:
                    membership.is_inside = False
                    membership.current_branch_id = None
                seen_token_hashes.add(token_hash)
                _consumed_offline_token_hashes[token_hash] = token_exp_ts
                if membership.current_qr_token == token_hash:
                    membership.current_qr_token = None
                    membership.qr_expires_at = None

        access_log = AccessLog(
            membership_id=membership.id if membership else None,
            branch_id=branch.id,
            entry_method=entry_method,
            scan_result=final_result,
            deny_reason=final_deny_reason,
            scanned_at=event_scanned_at,
            synced_at=now,
            client_event_id=event.client_event_id,
        )
        try:
            async with db.begin_nested():
                db.add(access_log)
                await db.flush()
        except IntegrityError:
            duplicate_count += 1
            existing_dup = await db.scalar(
                select(AccessLog).where(AccessLog.client_event_id == event.client_event_id)
            )
            results.append(
                OfflineSyncEventResult(
                    client_event_id=event.client_event_id,
                    status="duplicate",
                    access_log_id=existing_dup.id if existing_dup else None,
                    scan_result=existing_dup.scan_result if existing_dup else final_result,
                    deny_reason=existing_dup.deny_reason if existing_dup else final_deny_reason,
                    note="Already synced concurrently.",
                )
            )
            continue

        if status_label == "conflict":
            conflict_count += 1
        else:
            synced_count += 1

        results.append(
            OfflineSyncEventResult(
                client_event_id=event.client_event_id,
                status=status_label,  # type: ignore[arg-type]
                access_log_id=access_log.id,
                scan_result=final_result,
                deny_reason=final_deny_reason,
                note=note,
            )
        )

    await db.commit()
    return OfflineSyncResponse(
        branch_id=branch.id,
        synced_count=synced_count,
        duplicate_count=duplicate_count,
        conflict_count=conflict_count,
        synced_at=now,
        results=results,
    )


async def list_access_logs(
    db: AsyncSession,
    current_user: User,
    *,
    branch_id: UUID | None = None,
    result_filter: ScanResult | None = None,
    entry_method: EntryMethod | None = None,
    date_filter: date | None = None,
    page: int = 1,
    page_size: int = 20,
) -> PaginatedAccessLogsResponse:
    scoped_branch_id = require_branch_scope(current_user, branch_id)

    base_stmt = (
        select(AccessLog, Branch.name, Membership, MembershipPlan, User.full_name)
        .join(Branch, Branch.id == AccessLog.branch_id)
        .outerjoin(Membership, Membership.id == AccessLog.membership_id)
        .outerjoin(MembershipPlan, MembershipPlan.id == Membership.plan_id)
        .outerjoin(User, User.id == Membership.user_id)
    )

    if scoped_branch_id is not None:
        base_stmt = base_stmt.where(AccessLog.branch_id == scoped_branch_id)
    if result_filter is not None:
        base_stmt = base_stmt.where(AccessLog.scan_result == result_filter)
    if entry_method is not None:
        base_stmt = base_stmt.where(AccessLog.entry_method == entry_method)
    if date_filter is not None:
        day_start = datetime.combine(date_filter, time(0, 0, 0), tzinfo=MANILA_TZ).astimezone(
            UTC
        )
        day_end = day_start + timedelta(days=1)
        base_stmt = base_stmt.where(
            AccessLog.scanned_at >= day_start,
            AccessLog.scanned_at < day_end,
        )

    total = int(await db.scalar(select(func.count()).select_from(base_stmt.subquery())) or 0)

    paged_rows = (
        await db.execute(
            base_stmt.order_by(AccessLog.scanned_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()

    override_actor_ids = {
        log.override_by for log, _, _, _, _ in paged_rows if log.override_by is not None
    }
    override_names: dict[UUID, str] = {}
    if override_actor_ids:
        actor_rows = (
            await db.execute(
                select(User.id, User.full_name).where(User.id.in_(override_actor_ids))
            )
        ).all()
        override_names = {actor_id: full_name for actor_id, full_name in actor_rows}

    items = [
        AccessLogFeedItem(
            id=log.id,
            membership_id=log.membership_id,
            member_name=(
                member_full_name
                if member_full_name
                else (membership.client_name if membership else None)
            ),
            plan_name=plan.name if plan else None,
            branch_id=log.branch_id,
            branch_name=branch_name,
            entry_method=log.entry_method,
            scan_result=log.scan_result,
            deny_reason=log.deny_reason,
            scanned_at=log.scanned_at,
            synced_at=log.synced_at,
            override_by=log.override_by,
            override_by_name=(
                override_names.get(log.override_by) if log.override_by else None
            ),
            override_reason=log.override_reason,
            client_event_id=log.client_event_id,
        )
        for log, branch_name, membership, plan, member_full_name in paged_rows
    ]

    branch_inside_count: int | None = None
    branch_max_capacity: int | None = None
    if scoped_branch_id is not None:
        branch_row = await db.scalar(select(Branch).where(Branch.id == scoped_branch_id))
        if branch_row is not None:
            branch_inside_count = await _branch_inside_count(db, branch_row.id)
            branch_max_capacity = branch_row.max_capacity

    return PaginatedAccessLogsResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        branch_inside_count=branch_inside_count,
        branch_max_capacity=branch_max_capacity,
    )
