from datetime import UTC, date, datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.dependencies import require_branch_scope
from app.core.errors import AppError
from app.core.security import hash_token, sign_payment_webhook
from app.models.commerce import Payment
from app.models.core import Branch, User
from app.models.enums import (
    AccessScope,
    FreezeStatus,
    MembershipStatus,
    PaymentMethod,
    PaymentRefType,
    PaymentStatus,
    UserRole,
)
from app.models.membership import AccessLog, Membership, MembershipFreeze, MembershipPlan
from app.models.system import Notification
from app.schemas.memberships import (
    AttendanceHistoryItem,
    FreezeCreateRequest,
    FreezeDecisionRequest,
    FreezeListItem,
    MemberLookupItem,
    MemberPortalResponse,
    MembershipFreezeResponse,
    MembershipSummary,
    PaginatedMemberLookupResponse,
    PaymentHistoryItem,
    SubscribeRequest,
    SubscribeResponse,
    WalkInCreateRequest,
    WalkInIssueResponse,
)
from app.services.audit_service import write_audit_log
from app.services.qr_service import build_signed_qr_token, manila_end_of_day_utc


def _escape_ilike(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _mask_email(email: str | None) -> str | None:
    if not email or "@" not in email:
        return None
    local, domain = email.split("@", 1)
    prefix = local[:1] if local else ""
    return f"{prefix}***@{domain}"


def _mask_phone(phone: str | None) -> str | None:
    if not phone:
        return None
    if len(phone) <= 4:
        return "***"
    return f"***{phone[-4:]}"


def _freeze_days(start_date: date, end_date: date) -> int:
    return (end_date - start_date).days + 1


def _compute_days_remaining(membership: Membership, today: date) -> int:
    if membership.status not in {MembershipStatus.ACTIVE, MembershipStatus.FROZEN}:
        return 0
    return max(0, (membership.end_date - today).days)


def _to_freeze_response(freeze: MembershipFreeze) -> MembershipFreezeResponse:
    return MembershipFreezeResponse(
        id=freeze.id,
        membership_id=freeze.membership_id,
        requested_by=freeze.requested_by,
        approved_by=freeze.approved_by,
        start_date=freeze.start_date,
        end_date=freeze.end_date,
        freeze_days=_freeze_days(freeze.start_date, freeze.end_date),
        reason=freeze.reason,
        status=freeze.status,
        created_at=freeze.created_at,
    )


async def get_customer_portal(db: AsyncSession, current_user: User) -> MemberPortalResponse:
    today = date.today()

    memberships_result = await db.execute(
        select(Membership)
        .options(selectinload(Membership.plan), selectinload(Membership.freezes))
        .where(Membership.user_id == current_user.id)
        .order_by(Membership.created_at.desc())
    )
    memberships = list(memberships_result.scalars().all())

    branches_result = await db.execute(select(Branch))
    branch_by_id = {branch.id: branch for branch in branches_result.scalars().all()}

    summaries: list[MembershipSummary] = []
    all_freezes: list[MembershipFreeze] = []
    membership_ids: list[UUID] = []

    for membership in memberships:
        membership_ids.append(membership.id)
        home_branch = branch_by_id.get(membership.home_branch_id)
        current_branch = (
            branch_by_id.get(membership.current_branch_id)
            if membership.current_branch_id
            else None
        )

        sorted_freezes = sorted(
            membership.freezes,
            key=lambda item: item.created_at,
            reverse=True,
        )
        all_freezes.extend(sorted_freezes)

        active_freeze_model = next(
            (item for item in sorted_freezes if item.status == FreezeStatus.APPROVED),
            None,
        )
        if active_freeze_model is None:
            active_freeze_model = next(
                (item for item in sorted_freezes if item.status == FreezeStatus.PENDING),
                None,
            )

        summaries.append(
            MembershipSummary(
                id=membership.id,
                user_id=membership.user_id,
                plan_id=membership.plan_id,
                plan_code=membership.plan.code,
                plan_name=membership.plan.name,
                access_scope=membership.plan.access_scope,
                is_walk_in=membership.plan.is_walk_in,
                duration_days=membership.plan.duration_days,
                price_php=membership.plan.price_php,
                home_branch_id=membership.home_branch_id,
                home_branch_code=home_branch.code if home_branch else "",
                home_branch_name=home_branch.name if home_branch else "Unknown Branch",
                start_date=membership.start_date,
                end_date=membership.end_date,
                status=membership.status,
                days_remaining=_compute_days_remaining(membership, today),
                is_inside=membership.is_inside,
                current_branch_id=membership.current_branch_id,
                current_branch_name=current_branch.name if current_branch else None,
                active_freeze=(
                    _to_freeze_response(active_freeze_model) if active_freeze_model else None
                ),
                created_at=membership.created_at,
            )
        )

    active_or_frozen = [
        item
        for item in summaries
        if item.status in {MembershipStatus.ACTIVE, MembershipStatus.FROZEN}
    ]
    if active_or_frozen:
        current_membership = max(active_or_frozen, key=lambda item: item.end_date)
    else:
        pending = [item for item in summaries if item.status == MembershipStatus.PENDING]
        current_membership = pending[0] if pending else (summaries[0] if summaries else None)

    all_freezes.sort(key=lambda item: item.created_at, reverse=True)
    freeze_responses = [_to_freeze_response(item) for item in all_freezes]

    attendance_history: list[AttendanceHistoryItem] = []
    if membership_ids:
        log_rows = (
            await db.execute(
                select(AccessLog, Branch.name)
                .join(Branch, Branch.id == AccessLog.branch_id)
                .where(AccessLog.membership_id.in_(membership_ids))
                .order_by(AccessLog.scanned_at.desc())
                .limit(50)
            )
        ).all()
        attendance_history = [
            AttendanceHistoryItem(
                id=log.id,
                branch_id=log.branch_id,
                branch_name=branch_name,
                entry_method=log.entry_method,
                scan_result=log.scan_result,
                deny_reason=log.deny_reason,
                scanned_at=log.scanned_at,
            )
            for log, branch_name in log_rows
        ]

    payment_rows = (
        await db.execute(
            select(Payment, Branch.name)
            .join(Branch, Branch.id == Payment.branch_id)
            .where(Payment.user_id == current_user.id)
            .order_by(Payment.created_at.desc())
            .limit(50)
        )
    ).all()
    payment_history = [
        PaymentHistoryItem(
            id=payment.id,
            receipt_number=payment.receipt_number,
            branch_id=payment.branch_id,
            branch_name=branch_name,
            reference_type=payment.reference_type,
            reference_id=payment.reference_id,
            amount_php=payment.amount_php,
            discount_amount_php=payment.discount_amount_php,
            payment_method=payment.payment_method,
            gateway_ref=payment.gateway_ref,
            status=payment.status,
            paid_at=payment.paid_at,
            created_at=payment.created_at,
        )
        for payment, branch_name in payment_rows
    ]

    return MemberPortalResponse(
        current_membership=current_membership,
        memberships=summaries,
        freezes=freeze_responses,
        attendance_history=attendance_history,
        payment_history=payment_history,
    )


async def create_subscription_checkout(
    db: AsyncSession,
    current_user: User,
    payload: SubscribeRequest,
) -> SubscribeResponse:
    plan = await db.scalar(
        select(MembershipPlan).where(
            MembershipPlan.id == payload.plan_id,
            MembershipPlan.is_active.is_(True),
        )
    )
    if plan is None:
        raise AppError(
            status_code=404,
            code="PLAN_NOT_FOUND",
            message="Requested membership plan was not found.",
        )

    branch = await db.scalar(
        select(Branch).where(
            Branch.id == payload.home_branch_id,
            Branch.is_active.is_(True),
        )
    )
    if branch is None:
        raise AppError(
            status_code=404,
            code="BRANCH_NOT_FOUND",
            message="Requested home branch was not found.",
        )

    today = date.today()
    provisional_end = (
        today if plan.duration_days == 1 else today + timedelta(days=plan.duration_days)
    )

    membership = Membership(
        user_id=current_user.id,
        plan_id=plan.id,
        home_branch_id=branch.id,
        start_date=today,
        end_date=provisional_end,
        status=MembershipStatus.PENDING,
        is_inside=False,
    )
    db.add(membership)
    await db.flush()

    receipt_number = f"RCP-IP-{today.year}-{uuid4().hex[:8].upper()}"
    payment = Payment(
        receipt_number=receipt_number,
        branch_id=branch.id,
        user_id=current_user.id,
        reference_type=PaymentRefType.MEMBERSHIP,
        reference_id=membership.id,
        amount_php=plan.price_php,
        discount_amount_php=Decimal("0.00"),
        payment_method=payload.payment_method,
        status=PaymentStatus.PENDING,
    )
    db.add(payment)
    await db.commit()

    checkout_token = sign_payment_webhook(payment.id, current_user.id, payment.amount_php)
    return SubscribeResponse(
        membership_id=membership.id,
        payment_id=payment.id,
        receipt_number=payment.receipt_number,
        amount_php=payment.amount_php,
        payment_method=payment.payment_method,
        membership_status=membership.status,
        payment_status=payment.status,
        checkout_token=checkout_token,
        simulated_checkout_url=f"/portal?checkout_payment={payment.id}",
    )


async def lookup_memberships(
    db: AsyncSession,
    current_user: User,
    *,
    q: str | None = None,
    branch_id: UUID | None = None,
    page: int = 1,
    page_size: int = 20,
) -> PaginatedMemberLookupResponse:
    scoped_branch_id = require_branch_scope(current_user, branch_id)
    today = date.today()

    base_stmt = (
        select(Membership, MembershipPlan, Branch, User)
        .join(MembershipPlan, MembershipPlan.id == Membership.plan_id)
        .join(Branch, Branch.id == Membership.home_branch_id)
        .outerjoin(User, User.id == Membership.user_id)
    )

    if scoped_branch_id is not None:
        if current_user.role == UserRole.SUPER_ADMIN:
            base_stmt = base_stmt.where(Membership.home_branch_id == scoped_branch_id)
        else:
            base_stmt = base_stmt.where(
                or_(
                    Membership.home_branch_id == scoped_branch_id,
                    MembershipPlan.access_scope == AccessScope.ALL_BRANCHES,
                )
            )

    cleaned_query = q.strip() if q else ""
    parsed_uuid: UUID | None = None
    if cleaned_query:
        escaped_pattern = f"%{_escape_ilike(cleaned_query)}%"
        search_filters = [
            User.full_name.ilike(escaped_pattern, escape="\\"),
            User.email.ilike(escaped_pattern, escape="\\"),
            User.phone.ilike(escaped_pattern, escape="\\"),
            Membership.client_name.ilike(escaped_pattern, escape="\\"),
            Membership.client_contact.ilike(escaped_pattern, escape="\\"),
        ]
        try:
            parsed_uuid = UUID(cleaned_query)
        except ValueError:
            parsed_uuid = None
        if parsed_uuid is not None:
            search_filters.extend(
                [Membership.id == parsed_uuid, Membership.user_id == parsed_uuid]
            )
        base_stmt = base_stmt.where(or_(*search_filters))

    count_stmt = select(func.count()).select_from(base_stmt.subquery())
    total = int(await db.scalar(count_stmt) or 0)

    paged_rows = (
        await db.execute(
            base_stmt.order_by(Membership.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()

    items: list[MemberLookupItem] = []
    for membership, plan, branch, user in paged_rows:
        raw_email = user.email if user else None
        raw_phone = user.phone if user else membership.client_contact
        is_exact_membership_match = parsed_uuid is not None and membership.id == parsed_uuid
        is_exact_email_match = bool(
            cleaned_query
            and "@" in cleaned_query
            and raw_email is not None
            and raw_email.lower() == cleaned_query.lower()
        )
        is_cross_branch = (
            current_user.role != UserRole.SUPER_ADMIN
            and scoped_branch_id is not None
            and membership.home_branch_id != scoped_branch_id
            and membership.current_branch_id != scoped_branch_id
        )
        should_mask = is_cross_branch and not (
            is_exact_membership_match or is_exact_email_match
        )
        items.append(
            MemberLookupItem(
                user_id=user.id if user else None,
                full_name=(
                    user.full_name
                    if user
                    else (membership.client_name or "Walk-In Guest")
                ),
                email=_mask_email(raw_email) if should_mask else raw_email,
                phone=_mask_phone(raw_phone) if should_mask else raw_phone,
                membership_id=membership.id,
                plan_name=plan.name,
                access_scope=plan.access_scope,
                home_branch_id=membership.home_branch_id,
                home_branch_name=branch.name,
                status=membership.status,
                start_date=membership.start_date,
                end_date=membership.end_date,
                days_remaining=_compute_days_remaining(membership, today),
                is_inside=membership.is_inside,
            )
        )

    return PaginatedMemberLookupResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
    )


async def request_membership_freeze(
    db: AsyncSession,
    current_user: User,
    membership_id: UUID,
    payload: FreezeCreateRequest,
) -> MembershipFreezeResponse:
    membership = (
        await db.execute(
            select(Membership)
            .options(selectinload(Membership.plan))
            .where(Membership.id == membership_id)
            .with_for_update()
        )
    ).scalar_one_or_none()

    if membership is None:
        raise AppError(
            status_code=404,
            code="MEMBERSHIP_NOT_FOUND",
            message="Membership record was not found.",
        )

    if current_user.role == UserRole.CUSTOMER:
        if membership.user_id != current_user.id:
            raise AppError(
                status_code=403,
                code="FORBIDDEN_RESOURCE",
                message="You can only request a freeze for your own membership.",
            )
    else:
        require_branch_scope(current_user, membership.home_branch_id)

    if membership.plan.is_walk_in:
        raise AppError(
            status_code=400,
            code="WALKIN_NOT_FREEZABLE",
            message="One-day walk-in passes cannot be frozen.",
        )

    if membership.status != MembershipStatus.ACTIVE:
        raise AppError(
            status_code=409,
            code="MEMBERSHIP_NOT_FREEZABLE",
            message="Only active memberships can be frozen.",
            details={"current_status": membership.status.value},
        )

    existing_freeze = await db.scalar(
        select(MembershipFreeze).where(
            MembershipFreeze.membership_id == membership.id,
            MembershipFreeze.status.in_([FreezeStatus.PENDING, FreezeStatus.APPROVED]),
        )
    )
    if existing_freeze is not None:
        raise AppError(
            status_code=409,
            code="FREEZE_ALREADY_EXISTS",
            message="An active or pending freeze already exists for this membership.",
            details={"freeze_id": str(existing_freeze.id)},
        )

    freeze = MembershipFreeze(
        membership_id=membership.id,
        requested_by=current_user.id,
        start_date=payload.start_date,
        end_date=payload.end_date,
        reason=payload.reason,
        status=FreezeStatus.PENDING,
    )
    db.add(freeze)
    await db.commit()
    await db.refresh(freeze)
    return _to_freeze_response(freeze)


async def list_membership_freezes(
    db: AsyncSession,
    current_user: User,
    *,
    status_filter: FreezeStatus | None = None,
    branch_id: UUID | None = None,
) -> list[FreezeListItem]:
    scoped_branch_id = require_branch_scope(current_user, branch_id)

    stmt = (
        select(MembershipFreeze, Membership, MembershipPlan, Branch, User)
        .join(Membership, Membership.id == MembershipFreeze.membership_id)
        .join(MembershipPlan, MembershipPlan.id == Membership.plan_id)
        .join(Branch, Branch.id == Membership.home_branch_id)
        .outerjoin(User, User.id == Membership.user_id)
        .order_by(MembershipFreeze.created_at.desc())
    )

    if scoped_branch_id is not None:
        stmt = stmt.where(Membership.home_branch_id == scoped_branch_id)
    if status_filter is not None:
        stmt = stmt.where(MembershipFreeze.status == status_filter)

    rows = (await db.execute(stmt)).all()
    return [
        FreezeListItem(
            **_to_freeze_response(freeze).model_dump(),
            member_name=user.full_name if user else membership.client_name,
            member_email=user.email if user else None,
            home_branch_id=membership.home_branch_id,
            home_branch_name=branch.name,
            plan_name=plan.name,
        )
        for freeze, membership, plan, branch, user in rows
    ]


async def decide_membership_freeze(
    db: AsyncSession,
    current_user: User,
    freeze_id: UUID,
    payload: FreezeDecisionRequest,
    *,
    ip_address: str | None = None,
) -> MembershipFreezeResponse:
    freeze = (
        await db.execute(
            select(MembershipFreeze)
            .where(MembershipFreeze.id == freeze_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if freeze is None:
        raise AppError(
            status_code=404,
            code="FREEZE_NOT_FOUND",
            message="Membership freeze request was not found.",
        )

    membership = (
        await db.execute(
            select(Membership)
            .where(Membership.id == freeze.membership_id)
            .with_for_update()
        )
    ).scalar_one()

    require_branch_scope(current_user, membership.home_branch_id)

    old_snapshot = {
        "freeze_status": freeze.status.value,
        "membership_status": membership.status.value,
        "end_date": membership.end_date.isoformat(),
    }

    today = date.today()
    now = datetime.now(UTC)
    freeze_days = _freeze_days(freeze.start_date, freeze.end_date)

    if payload.status == FreezeStatus.APPROVED:
        if freeze.status != FreezeStatus.PENDING:
            raise AppError(
                status_code=409,
                code="INVALID_FREEZE_TRANSITION",
                message="Only pending freeze requests can be approved.",
            )
        freeze.status = FreezeStatus.APPROVED
        freeze.approved_by = current_user.id
        membership.end_date = membership.end_date + timedelta(days=freeze_days)
        if freeze.start_date <= today <= freeze.end_date:
            membership.status = MembershipStatus.FROZEN
        action = "MEMBERSHIP_FREEZE_APPROVED"
        notif_title = "Membership Freeze Approved"
        notif_body = (
            f"Your membership freeze ({freeze.start_date} to {freeze.end_date}) was approved. "
            f"Your expiration date has been extended to {membership.end_date}."
        )
    elif payload.status == FreezeStatus.REJECTED:
        if freeze.status != FreezeStatus.PENDING:
            raise AppError(
                status_code=409,
                code="INVALID_FREEZE_TRANSITION",
                message="Only pending freeze requests can be rejected.",
            )
        freeze.status = FreezeStatus.REJECTED
        freeze.approved_by = current_user.id
        action = "MEMBERSHIP_FREEZE_REJECTED"
        notif_title = "Membership Freeze Declined"
        notif_body = (
            f"Your membership freeze request ({freeze.start_date} to {freeze.end_date}) "
            "was declined by branch staff."
        )
    else:
        if freeze.status != FreezeStatus.APPROVED:
            raise AppError(
                status_code=409,
                code="INVALID_FREEZE_TRANSITION",
                message="Only approved freezes can be marked completed.",
            )
        freeze.status = FreezeStatus.COMPLETED
        if membership.status == MembershipStatus.FROZEN:
            membership.status = MembershipStatus.ACTIVE
        action = "MEMBERSHIP_FREEZE_COMPLETED"
        notif_title = "Membership Reactivated"
        notif_body = (
            "Your membership freeze is complete and your active gym access has resumed."
        )

    write_audit_log(
        db,
        actor_id=current_user.id,
        branch_id=membership.home_branch_id,
        action=action,
        target_table="membership_freezes",
        target_id=str(freeze.id),
        old_value=old_snapshot,
        new_value={
            "freeze_status": freeze.status.value,
            "membership_status": membership.status.value,
            "end_date": membership.end_date.isoformat(),
            "freeze_days": freeze_days,
        },
        ip_address=ip_address,
    )

    if membership.user_id is not None:
        db.add(
            Notification(
                user_id=membership.user_id,
                branch_id=membership.home_branch_id,
                channel="in_app",
                type="membership_freeze",
                title=notif_title,
                body=notif_body,
                sent_at=now,
            )
        )

    await db.commit()
    await db.refresh(freeze)
    return _to_freeze_response(freeze)


async def issue_walk_in_pass(
    db: AsyncSession,
    current_user: User,
    payload: WalkInCreateRequest,
    *,
    ip_address: str | None = None,
) -> WalkInIssueResponse:
    scoped_branch_id = require_branch_scope(current_user, payload.branch_id)
    if scoped_branch_id is None:
        raise AppError(
            status_code=400,
            code="BRANCH_REQUIRED",
            message="Specify branch_id when issuing a walk-in pass as super admin.",
        )

    branch = await db.scalar(
        select(Branch).where(Branch.id == scoped_branch_id, Branch.is_active.is_(True))
    )
    if branch is None:
        raise AppError(
            status_code=404,
            code="BRANCH_NOT_FOUND",
            message="Selected branch was not found or is inactive.",
        )

    walk_in_plan = await db.scalar(
        select(MembershipPlan).where(
            MembershipPlan.is_walk_in.is_(True),
            MembershipPlan.is_active.is_(True),
        )
    )
    if walk_in_plan is None:
        raise AppError(
            status_code=404,
            code="PLAN_NOT_FOUND",
            message="No active walk-in pass plan is configured.",
        )

    cash_tendered = (
        payload.cash_tendered_php
        if payload.cash_tendered_php is not None
        else walk_in_plan.price_php
    )
    if cash_tendered < walk_in_plan.price_php:
        raise AppError(
            status_code=400,
            code="INSUFFICIENT_CASH",
            message="Cash tendered is less than the walk-in pass amount.",
            details={
                "amount_due_php": str(walk_in_plan.price_php),
                "cash_tendered_php": str(cash_tendered),
            },
        )

    change_due = (cash_tendered - walk_in_plan.price_php).quantize(Decimal("0.01"))
    now = datetime.now(UTC)
    manila_today = now.astimezone(timezone(timedelta(hours=8))).date()
    qr_expires_at = manila_end_of_day_utc(now)

    membership = Membership(
        user_id=None,
        plan_id=walk_in_plan.id,
        home_branch_id=branch.id,
        client_name=payload.client_name,
        client_contact=payload.client_contact,
        start_date=manila_today,
        end_date=manila_today,
        status=MembershipStatus.ACTIVE,
        is_inside=False,
    )
    db.add(membership)
    await db.flush()

    qr_token = build_signed_qr_token(membership.id, qr_expires_at)
    membership.current_qr_token = hash_token(qr_token)
    membership.qr_expires_at = qr_expires_at

    receipt_number = f"RCP-IP-{manila_today.year}-{uuid4().hex[:8].upper()}"
    payment = Payment(
        receipt_number=receipt_number,
        branch_id=branch.id,
        user_id=None,
        reference_type=PaymentRefType.MEMBERSHIP,
        reference_id=membership.id,
        amount_php=walk_in_plan.price_php,
        discount_amount_php=Decimal("0.00"),
        approved_by=current_user.id,
        payment_method=PaymentMethod.CASH,
        gateway_ref=f"WALKIN-{uuid4().hex[:8].upper()}",
        status=PaymentStatus.PAID,
        paid_at=now,
    )
    db.add(payment)
    await db.flush()

    write_audit_log(
        db,
        actor_id=current_user.id,
        branch_id=branch.id,
        action="WALK_IN_PASS_ISSUED",
        target_table="memberships",
        target_id=str(membership.id),
        old_value=None,
        new_value={
            "client_name": payload.client_name,
            "plan_code": walk_in_plan.code,
            "amount_php": str(walk_in_plan.price_php),
            "receipt_number": receipt_number,
        },
        ip_address=ip_address,
    )

    await db.commit()

    return WalkInIssueResponse(
        membership_id=membership.id,
        payment_id=payment.id,
        receipt_number=receipt_number,
        client_name=payload.client_name,
        client_contact=payload.client_contact,
        branch_id=branch.id,
        branch_name=branch.name,
        plan_name=walk_in_plan.name,
        amount_php=walk_in_plan.price_php,
        cash_tendered_php=cash_tendered.quantize(Decimal("0.01")),
        change_due_php=change_due,
        qr_token=qr_token,
        qr_expires_at=qr_expires_at,
        issued_at=now,
    )
