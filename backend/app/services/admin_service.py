import csv
import io
import json
from collections import defaultdict
from datetime import UTC, date, datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import require_branch_scope
from app.core.errors import AppError
from app.core.security import hash_password
from app.models.coaching import CoachBranch, CoachProfile
from app.models.commerce import BranchInventory, Order, OrderItem, Payment, Product
from app.models.core import Branch, RefreshToken, User
from app.models.enums import (
    EntryMethod,
    FreezeStatus,
    MembershipStatus,
    OrderStatus,
    PaymentMethod,
    PaymentRefType,
    PaymentStatus,
    ScanResult,
    UserRole,
    UserStatus,
)
from app.models.membership import AccessLog, Membership, MembershipFreeze, MembershipPlan
from app.models.system import AuditLog, MemberFeedback
from app.schemas.admin import (
    AdminAnalyticsResponse,
    AdminBranchCreateRequest,
    AdminBranchItem,
    AdminBranchUpdateRequest,
    AdminPlanCreateRequest,
    AdminPlanItem,
    AdminPlanUpdateRequest,
    AdminProductCreateRequest,
    AdminProductItem,
    AdminProductUpdateRequest,
    AdminStaffCreateRequest,
    AdminStaffItem,
    AdminStaffUpdateRequest,
    AnalyticsKpis,
    AnalyticsScope,
    AuditLogItem,
    BranchOccupancyItem,
    DailyRevenuePoint,
    PaginatedAuditLogResponse,
    PeakHourPoint,
    RevenueByChannelItem,
    RevenueByMethodItem,
    TopProductItem,
)
from app.services.ai_service import invalidate_ai_snapshot_cache
from app.services.audit_service import write_audit_log

MANILA_TZ = timezone(timedelta(hours=8))

_STAFF_ROLES = {
    UserRole.COACH,
    UserRole.FRONT_DESK,
    UserRole.INVENTORY_STAFF,
    UserRole.BRANCH_MANAGER,
    UserRole.SUPER_ADMIN,
}
_BRANCH_REQUIRED_ROLES = {
    UserRole.FRONT_DESK,
    UserRole.INVENTORY_STAFF,
    UserRole.BRANCH_MANAGER,
}
_CHANNEL_LABELS: dict[PaymentRefType, str] = {
    PaymentRefType.MEMBERSHIP: "Memberships & Passes",
    PaymentRefType.ORDER: "Online Pickup Shop",
    PaymentRefType.POS_BUNDLE: "Counter POS Bundle",
}


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _to_manila_date(dt: datetime) -> date:
    return _as_utc(dt).astimezone(MANILA_TZ).date()


def _to_manila_str(dt: datetime) -> str:
    return _as_utc(dt).astimezone(MANILA_TZ).strftime("%Y-%m-%d %H:%M:%S +08:00")


def _escape_ilike(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


_CSV_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r", "\n")


def _csv_safe(value: Any) -> str:
    if value is None:
        return ""
    text = str(value)
    if not text:
        return ""
    stripped = text.lstrip(" \t\r\n\v\f")
    if text[0] in _CSV_FORMULA_PREFIXES or (stripped and stripped[0] in ("=", "+", "-", "@")):
        return f"'{text}"
    return text


def _compute_occupancy_percent(inside_count: int, max_capacity: int) -> int:
    if max_capacity <= 0:
        return 0
    return max(0, min(100, round((inside_count / max_capacity) * 100)))


def _resolve_manila_date_range(
    date_from: date | None,
    date_to: date | None,
) -> tuple[date, date, datetime, datetime]:
    manila_today = datetime.now(UTC).astimezone(MANILA_TZ).date()
    resolved_to = date_to or manila_today
    resolved_from = date_from or (resolved_to - timedelta(days=29))
    if resolved_from > resolved_to:
        raise AppError(
            status_code=400,
            code="INVALID_DATE_RANGE",
            message="'from' date must be on or before 'to' date.",
        )
    if (resolved_to - resolved_from).days > 366:
        raise AppError(
            status_code=400,
            code="DATE_RANGE_TOO_LARGE",
            message="Analytics date range cannot exceed 366 days.",
        )
    start_utc = datetime.combine(resolved_from, time.min, tzinfo=MANILA_TZ).astimezone(UTC)
    end_utc = datetime.combine(
        resolved_to + timedelta(days=1),
        time.min,
        tzinfo=MANILA_TZ,
    ).astimezone(UTC)
    return resolved_from, resolved_to, start_utc, end_utc


async def get_admin_analytics(
    db: AsyncSession,
    current_user: User,
    *,
    branch_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> AdminAnalyticsResponse:
    scoped_branch_id = require_branch_scope(current_user, branch_id)
    resolved_from, resolved_to, start_utc, end_utc = _resolve_manila_date_range(
        date_from, date_to
    )

    scoped_branch: Branch | None = None
    if scoped_branch_id is not None:
        scoped_branch = await db.scalar(select(Branch).where(Branch.id == scoped_branch_id))
        if scoped_branch is None:
            raise AppError(
                status_code=404,
                code="BRANCH_NOT_FOUND",
                message="Requested branch was not found.",
            )

    if scoped_branch is not None:
        branches = [scoped_branch]
    else:
        branches = list(
            (
                await db.execute(
                    select(Branch).where(Branch.is_active.is_(True)).order_by(Branch.code.asc())
                )
            )
            .scalars()
            .all()
        )

    # 1. Paid payments in window
    pay_ts = func.coalesce(Payment.paid_at, Payment.created_at)
    pay_stmt = select(Payment).where(
        Payment.status == PaymentStatus.PAID,
        pay_ts >= start_utc,
        pay_ts < end_utc,
    )
    if scoped_branch_id is not None:
        pay_stmt = pay_stmt.where(Payment.branch_id == scoped_branch_id)
    paid_payments = list((await db.execute(pay_stmt)).scalars().all())

    gross_revenue = Decimal("0.00")
    membership_revenue = Decimal("0.00")
    shop_pos_revenue = Decimal("0.00")
    total_discounts = Decimal("0.00")
    channel_totals: dict[PaymentRefType, Decimal] = defaultdict(lambda: Decimal("0.00"))
    channel_counts: dict[PaymentRefType, int] = defaultdict(int)
    method_totals: dict[PaymentMethod, Decimal] = defaultdict(lambda: Decimal("0.00"))
    method_counts: dict[PaymentMethod, int] = defaultdict(int)
    daily_totals: dict[date, Decimal] = defaultdict(lambda: Decimal("0.00"))
    daily_counts: dict[date, int] = defaultdict(int)
    branch_revenue: dict[UUID, Decimal] = defaultdict(lambda: Decimal("0.00"))

    for payment in paid_payments:
        amount = Decimal(payment.amount_php)
        gross_revenue += amount
        total_discounts += Decimal(payment.discount_amount_php)
        if payment.reference_type == PaymentRefType.MEMBERSHIP:
            membership_revenue += amount
        else:
            shop_pos_revenue += amount

        channel_totals[payment.reference_type] += amount
        channel_counts[payment.reference_type] += 1
        method_totals[payment.payment_method] += amount
        method_counts[payment.payment_method] += 1

        pay_date = _to_manila_date(payment.paid_at or payment.created_at)
        daily_totals[pay_date] += amount
        daily_counts[pay_date] += 1
        branch_revenue[payment.branch_id] += amount

    daily_series: list[DailyRevenuePoint] = []
    cursor = resolved_from
    while cursor <= resolved_to:
        daily_series.append(
            DailyRevenuePoint(
                date=cursor,
                amount_php=daily_totals[cursor],
                transactions_count=daily_counts[cursor],
            )
        )
        cursor += timedelta(days=1)

    # 2. Membership counts & live occupancy
    mem_stmt = select(Membership.status, Membership.home_branch_id, func.count(Membership.id))
    if scoped_branch_id is not None:
        mem_stmt = mem_stmt.where(Membership.home_branch_id == scoped_branch_id)
    mem_rows = (
        await db.execute(mem_stmt.group_by(Membership.status, Membership.home_branch_id))
    ).all()

    active_count = 0
    frozen_count = 0
    expired_count = 0
    active_by_branch: dict[UUID, int] = defaultdict(int)
    for m_status, home_b_id, cnt in mem_rows:
        count_val = int(cnt)
        if m_status == MembershipStatus.ACTIVE:
            active_count += count_val
            active_by_branch[home_b_id] += count_val
        elif m_status == MembershipStatus.FROZEN:
            frozen_count += count_val
        elif m_status == MembershipStatus.EXPIRED:
            expired_count += count_val

    inside_stmt = (
        select(Membership.current_branch_id, func.count(Membership.id))
        .where(
            Membership.is_inside.is_(True),
            Membership.current_branch_id.is_not(None),
        )
        .group_by(Membership.current_branch_id)
    )
    if scoped_branch_id is not None:
        inside_stmt = inside_stmt.where(Membership.current_branch_id == scoped_branch_id)
    inside_rows = (await db.execute(inside_stmt)).all()
    inside_by_branch: dict[UUID, int] = {
        b_id: int(cnt) for b_id, cnt in inside_rows if b_id is not None
    }
    live_inside_total = sum(inside_by_branch.values())
    total_capacity = sum(b.max_capacity for b in branches)

    # 3. Pending approvals, freezes, low stock, feedback
    pending_app_stmt = select(func.count(Payment.id)).where(
        Payment.approved_by.is_(None),
        Payment.status == PaymentStatus.PENDING,
        or_(
            Payment.discount_amount_php > 0,
            Payment.discount_reason.is_not(None),
        ),
    )
    if scoped_branch_id is not None:
        pending_app_stmt = pending_app_stmt.where(Payment.branch_id == scoped_branch_id)
    pending_approvals_count = int(await db.scalar(pending_app_stmt) or 0)

    freeze_stmt = (
        select(func.count(MembershipFreeze.id))
        .join(Membership, Membership.id == MembershipFreeze.membership_id)
        .where(MembershipFreeze.status == FreezeStatus.PENDING)
    )
    if scoped_branch_id is not None:
        freeze_stmt = freeze_stmt.where(Membership.home_branch_id == scoped_branch_id)
    pending_freezes_count = int(await db.scalar(freeze_stmt) or 0)

    low_stock_stmt = (
        select(func.count(BranchInventory.id))
        .join(Product, Product.id == BranchInventory.product_id)
        .where(
            Product.is_active.is_(True),
            BranchInventory.stock_qty <= BranchInventory.low_stock_threshold,
        )
    )
    if scoped_branch_id is not None:
        low_stock_stmt = low_stock_stmt.where(BranchInventory.branch_id == scoped_branch_id)
    low_stock_alerts_count = int(await db.scalar(low_stock_stmt) or 0)

    fb_stmt = select(func.avg(MemberFeedback.rating), func.count(MemberFeedback.id))
    if scoped_branch_id is not None:
        fb_stmt = fb_stmt.where(MemberFeedback.branch_id == scoped_branch_id)
    avg_rating_raw, fb_count_raw = (await db.execute(fb_stmt)).one()
    average_rating = round(float(avg_rating_raw), 2) if avg_rating_raw is not None else None
    feedback_count = int(fb_count_raw or 0)

    # 4. Peak hours from AccessLogs in window (Manila UTC+8)
    logs_stmt = select(
        AccessLog.scanned_at,
        AccessLog.entry_method,
        AccessLog.scan_result,
    ).where(
        AccessLog.scanned_at >= start_utc,
        AccessLog.scanned_at < end_utc,
    )
    if scoped_branch_id is not None:
        logs_stmt = logs_stmt.where(AccessLog.branch_id == scoped_branch_id)
    log_rows = (await db.execute(logs_stmt)).all()

    hourly_checkins: dict[int, int] = defaultdict(int)
    hourly_denies: dict[int, int] = defaultdict(int)
    for scanned_at, entry_method, scan_result in log_rows:
        hour = _as_utc(scanned_at).astimezone(MANILA_TZ).hour
        if scan_result == ScanResult.ALLOW and entry_method in {
            EntryMethod.QR_ENTRY,
            EntryMethod.MANUAL_OVERRIDE,
        }:
            hourly_checkins[hour] += 1
        elif scan_result == ScanResult.DENY:
            hourly_denies[hour] += 1

    peak_hours = [
        PeakHourPoint(
            hour=h,
            label=f"{h:02d}:00",
            check_ins=hourly_checkins[h],
            denies=hourly_denies[h],
        )
        for h in range(24)
    ]

    # 5. Top products from non-cancelled orders in window
    top_stmt = (
        select(
            Product.id,
            Product.sku,
            Product.name,
            Product.category,
            func.sum(OrderItem.quantity),
            func.sum(OrderItem.subtotal_php),
        )
        .join(OrderItem, OrderItem.product_id == Product.id)
        .join(Order, Order.id == OrderItem.order_id)
        .where(
            Order.order_status != OrderStatus.CANCELLED,
            Order.created_at >= start_utc,
            Order.created_at < end_utc,
        )
    )
    if scoped_branch_id is not None:
        top_stmt = top_stmt.where(Order.branch_id == scoped_branch_id)
    top_rows = (
        await db.execute(
            top_stmt.group_by(Product.id, Product.sku, Product.name, Product.category)
            .order_by(func.sum(OrderItem.subtotal_php).desc(), func.sum(OrderItem.quantity).desc())
            .limit(5)
        )
    ).all()
    top_products = [
        TopProductItem(
            product_id=p_id,
            sku=sku,
            name=name,
            category=category,
            units_sold=int(units or 0),
            revenue_php=Decimal(rev or 0),
        )
        for p_id, sku, name, category, units, rev in top_rows
    ]

    branch_occupancy = [
        BranchOccupancyItem(
            branch_id=b.id,
            branch_code=b.code,
            branch_name=b.name,
            inside_count=inside_by_branch.get(b.id, 0),
            max_capacity=b.max_capacity,
            occupancy_percent=_compute_occupancy_percent(
                inside_by_branch.get(b.id, 0), b.max_capacity
            ),
            revenue_php=branch_revenue.get(b.id, Decimal("0.00")),
            active_memberships=active_by_branch.get(b.id, 0),
        )
        for b in branches
    ]

    return AdminAnalyticsResponse(
        scope=AnalyticsScope(
            branch_id=scoped_branch.id if scoped_branch else None,
            branch_name=scoped_branch.name if scoped_branch else "All Branches (HQ)",
            date_from=resolved_from,
            date_to=resolved_to,
        ),
        kpis=AnalyticsKpis(
            gross_revenue_php=gross_revenue,
            membership_revenue_php=membership_revenue,
            shop_pos_revenue_php=shop_pos_revenue,
            total_discounts_php=total_discounts,
            paid_transactions_count=len(paid_payments),
            active_memberships_count=active_count,
            frozen_memberships_count=frozen_count,
            expired_memberships_count=expired_count,
            live_inside_count=live_inside_total,
            total_capacity=total_capacity,
            occupancy_percent=_compute_occupancy_percent(live_inside_total, total_capacity),
            pending_approvals_count=pending_approvals_count,
            pending_freezes_count=pending_freezes_count,
            low_stock_alerts_count=low_stock_alerts_count,
            average_feedback_rating=average_rating,
            feedback_count=feedback_count,
        ),
        revenue_by_channel=[
            RevenueByChannelItem(
                channel=ref_type,
                label=_CHANNEL_LABELS[ref_type],
                amount_php=channel_totals[ref_type],
                transactions_count=channel_counts[ref_type],
            )
            for ref_type in (
                PaymentRefType.MEMBERSHIP,
                PaymentRefType.ORDER,
                PaymentRefType.POS_BUNDLE,
            )
        ],
        revenue_by_method=[
            RevenueByMethodItem(
                payment_method=method,
                amount_php=method_totals[method],
                transactions_count=method_counts[method],
            )
            for method in PaymentMethod
        ],
        daily_revenue=daily_series,
        peak_hours=peak_hours,
        branch_occupancy=branch_occupancy,
        top_products=top_products,
    )


async def export_analytics_csv(
    db: AsyncSession,
    current_user: User,
    *,
    dataset: Literal["sales", "attendance"] = "sales",
    branch_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> tuple[str, str]:
    scoped_branch_id = require_branch_scope(current_user, branch_id)
    resolved_from, resolved_to, start_utc, end_utc = _resolve_manila_date_range(
        date_from, date_to
    )

    buffer = io.StringIO()
    writer = csv.writer(buffer)

    if dataset == "sales":
        writer.writerow(
            [
                "receipt_number",
                "paid_at_manila",
                "branch_code",
                "branch_name",
                "customer_name",
                "reference_type",
                "payment_method",
                "status",
                "amount_php",
                "discount_amount_php",
                "discount_reason",
            ]
        )
        pay_ts = func.coalesce(Payment.paid_at, Payment.created_at)
        stmt = (
            select(Payment, Branch.code, Branch.name, User.full_name)
            .join(Branch, Branch.id == Payment.branch_id)
            .outerjoin(User, User.id == Payment.user_id)
            .where(pay_ts >= start_utc, pay_ts < end_utc)
            .order_by(pay_ts.desc())
            .limit(10000)
        )
        if scoped_branch_id is not None:
            stmt = stmt.where(Payment.branch_id == scoped_branch_id)
        rows = (await db.execute(stmt)).all()
        for payment, b_code, b_name, cust_name in rows:
            writer.writerow(
                [
                    _csv_safe(payment.receipt_number),
                    _to_manila_str(payment.paid_at or payment.created_at),
                    _csv_safe(b_code),
                    _csv_safe(b_name),
                    _csv_safe(cust_name or "Walk-In / Counter"),
                    payment.reference_type.value,
                    payment.payment_method.value,
                    payment.status.value,
                    f"{payment.amount_php:.2f}",
                    f"{payment.discount_amount_php:.2f}",
                    _csv_safe(payment.discount_reason),
                ]
            )
    else:
        writer.writerow(
            [
                "id",
                "scanned_at_manila",
                "branch_code",
                "branch_name",
                "member_name",
                "entry_method",
                "scan_result",
                "deny_reason",
                "override_reason",
            ]
        )
        stmt = (
            select(AccessLog, Branch.code, Branch.name, Membership.client_name, User.full_name)
            .join(Branch, Branch.id == AccessLog.branch_id)
            .outerjoin(Membership, Membership.id == AccessLog.membership_id)
            .outerjoin(User, User.id == Membership.user_id)
            .where(
                AccessLog.scanned_at >= start_utc,
                AccessLog.scanned_at < end_utc,
            )
            .order_by(AccessLog.scanned_at.desc())
            .limit(10000)
        )
        if scoped_branch_id is not None:
            stmt = stmt.where(AccessLog.branch_id == scoped_branch_id)
        rows = (await db.execute(stmt)).all()
        for log, b_code, b_name, client_name, user_name in rows:
            writer.writerow(
                [
                    str(log.id),
                    _to_manila_str(log.scanned_at),
                    _csv_safe(b_code),
                    _csv_safe(b_name),
                    _csv_safe(user_name or client_name or "Unknown"),
                    log.entry_method.value,
                    log.scan_result.value,
                    _csv_safe(log.deny_reason),
                    _csv_safe(log.override_reason),
                ]
            )

    filename = f"ironpulse-{dataset}-{resolved_from.isoformat()}-to-{resolved_to.isoformat()}.csv"
    return buffer.getvalue(), filename


def _build_audit_query(
    *,
    scoped_branch_id: UUID | None,
    action: str | None,
    target_table: str | None,
    actor_id: UUID | None,
    search: str | None,
    date_from: date | None,
    date_to: date | None,
):
    if date_from is not None and date_to is not None and date_from > date_to:
        raise AppError(
            status_code=400,
            code="INVALID_DATE_RANGE",
            message="'from' date must be on or before 'to' date.",
        )

    stmt = (
        select(
            AuditLog,
            User.full_name,
            User.email,
            User.role,
            Branch.name,
        )
        .outerjoin(User, User.id == AuditLog.actor_id)
        .outerjoin(Branch, Branch.id == AuditLog.branch_id)
    )

    if scoped_branch_id is not None:
        stmt = stmt.where(AuditLog.branch_id == scoped_branch_id)
    if action and action.strip():
        pattern = f"%{_escape_ilike(action.strip())}%"
        stmt = stmt.where(AuditLog.action.ilike(pattern, escape="\\"))
    if target_table and target_table.strip():
        stmt = stmt.where(AuditLog.target_table == target_table.strip())
    if actor_id is not None:
        stmt = stmt.where(AuditLog.actor_id == actor_id)
    if search and search.strip():
        pattern = f"%{_escape_ilike(search.strip())}%"
        stmt = stmt.where(
            or_(
                AuditLog.action.ilike(pattern, escape="\\"),
                AuditLog.target_table.ilike(pattern, escape="\\"),
                AuditLog.target_id.ilike(pattern, escape="\\"),
                User.full_name.ilike(pattern, escape="\\"),
                User.email.ilike(pattern, escape="\\"),
            )
        )
    if date_from is not None:
        start_utc = datetime.combine(date_from, time.min, tzinfo=MANILA_TZ).astimezone(UTC)
        stmt = stmt.where(AuditLog.created_at >= start_utc)
    if date_to is not None:
        end_utc = datetime.combine(
            date_to + timedelta(days=1),
            time.min,
            tzinfo=MANILA_TZ,
        ).astimezone(UTC)
        stmt = stmt.where(AuditLog.created_at < end_utc)

    return stmt


async def list_audit_logs(
    db: AsyncSession,
    current_user: User,
    *,
    branch_id: UUID | None = None,
    action: str | None = None,
    target_table: str | None = None,
    actor_id: UUID | None = None,
    search: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    page: int = 1,
    page_size: int = 20,
) -> PaginatedAuditLogResponse:
    scoped_branch_id = require_branch_scope(current_user, branch_id)
    base_stmt = _build_audit_query(
        scoped_branch_id=scoped_branch_id,
        action=action,
        target_table=target_table,
        actor_id=actor_id,
        search=search,
        date_from=date_from,
        date_to=date_to,
    )

    total = int(await db.scalar(select(func.count()).select_from(base_stmt.subquery())) or 0)
    rows = (
        await db.execute(
            base_stmt.order_by(AuditLog.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()

    items = [
        AuditLogItem(
            id=log.id,
            actor_id=log.actor_id,
            actor_name=actor_name,
            actor_email=actor_email,
            actor_role=actor_role,
            branch_id=log.branch_id,
            branch_name=branch_name,
            action=log.action,
            target_table=log.target_table,
            target_id=log.target_id,
            old_value=log.old_value,
            new_value=log.new_value,
            ip_address=log.ip_address,
            created_at=log.created_at,
        )
        for log, actor_name, actor_email, actor_role, branch_name in rows
    ]

    return PaginatedAuditLogResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
    )


async def export_audit_logs_csv(
    db: AsyncSession,
    current_user: User,
    *,
    branch_id: UUID | None = None,
    action: str | None = None,
    target_table: str | None = None,
    actor_id: UUID | None = None,
    search: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> tuple[str, str]:
    scoped_branch_id = require_branch_scope(current_user, branch_id)
    base_stmt = _build_audit_query(
        scoped_branch_id=scoped_branch_id,
        action=action,
        target_table=target_table,
        actor_id=actor_id,
        search=search,
        date_from=date_from,
        date_to=date_to,
    )
    rows = (
        await db.execute(base_stmt.order_by(AuditLog.created_at.desc()).limit(5000))
    ).all()

    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "id",
            "created_at_manila",
            "actor_name",
            "actor_email",
            "actor_role",
            "branch_name",
            "action",
            "target_table",
            "target_id",
            "old_value",
            "new_value",
            "ip_address",
        ]
    )
    for log, actor_name, actor_email, actor_role, branch_name in rows:
        writer.writerow(
            [
                str(log.id),
                _to_manila_str(log.created_at),
                _csv_safe(actor_name or "System"),
                _csv_safe(actor_email),
                actor_role.value if actor_role else "",
                _csv_safe(branch_name or "HQ / Global"),
                _csv_safe(log.action),
                _csv_safe(log.target_table),
                _csv_safe(log.target_id),
                _csv_safe(json.dumps(log.old_value, sort_keys=True) if log.old_value else ""),
                _csv_safe(json.dumps(log.new_value, sort_keys=True) if log.new_value else ""),
                _csv_safe(log.ip_address),
            ]
        )

    manila_today = datetime.now(UTC).astimezone(MANILA_TZ).date().isoformat()
    return buffer.getvalue(), f"ironpulse-audit-logs-{manila_today}.csv"


# ============================================================================
# Super Admin HQ CRUD (/api/v1/admin/manage/*)
# ============================================================================


async def _build_admin_branch_item(db: AsyncSession, branch: Branch) -> AdminBranchItem:
    inside_count = int(
        await db.scalar(
            select(func.count(Membership.id)).where(
                Membership.is_inside.is_(True),
                Membership.current_branch_id == branch.id,
            )
        )
        or 0
    )
    staff_count = int(
        await db.scalar(
            select(func.count(User.id)).where(
                User.branch_id == branch.id,
                User.role.in_(
                    [UserRole.FRONT_DESK, UserRole.INVENTORY_STAFF, UserRole.BRANCH_MANAGER]
                ),
            )
        )
        or 0
    )
    coach_count = int(
        await db.scalar(
            select(func.count(CoachBranch.coach_profile_id)).where(
                CoachBranch.branch_id == branch.id
            )
        )
        or 0
    )
    return AdminBranchItem(
        id=branch.id,
        code=branch.code,
        name=branch.name,
        slug=branch.slug,
        address=branch.address,
        city=branch.city,
        latitude=float(branch.latitude),
        longitude=float(branch.longitude),
        phone=branch.phone,
        email=branch.email,
        opening_hours=dict(branch.opening_hours_json or {}),
        amenities=list(branch.amenities_json or []),
        max_capacity=branch.max_capacity,
        is_active=branch.is_active,
        inside_count=inside_count,
        staff_count=staff_count,
        coach_count=coach_count,
        created_at=branch.created_at,
        updated_at=branch.updated_at,
    )


async def list_admin_branches(db: AsyncSession) -> list[AdminBranchItem]:
    branches = list((await db.execute(select(Branch).order_by(Branch.code.asc()))).scalars().all())
    if not branches:
        return []

    inside_rows = (
        await db.execute(
            select(Membership.current_branch_id, func.count(Membership.id))
            .where(Membership.is_inside.is_(True), Membership.current_branch_id.is_not(None))
            .group_by(Membership.current_branch_id)
        )
    ).all()
    inside_map = {b_id: int(cnt) for b_id, cnt in inside_rows if b_id is not None}

    staff_rows = (
        await db.execute(
            select(User.branch_id, func.count(User.id))
            .where(
                User.branch_id.is_not(None),
                User.role.in_(
                    [UserRole.FRONT_DESK, UserRole.INVENTORY_STAFF, UserRole.BRANCH_MANAGER]
                ),
            )
            .group_by(User.branch_id)
        )
    ).all()
    staff_map = {b_id: int(cnt) for b_id, cnt in staff_rows if b_id is not None}

    coach_rows = (
        await db.execute(
            select(CoachBranch.branch_id, func.count(CoachBranch.coach_profile_id)).group_by(
                CoachBranch.branch_id
            )
        )
    ).all()
    coach_map = {b_id: int(cnt) for b_id, cnt in coach_rows}

    return [
        AdminBranchItem(
            id=b.id,
            code=b.code,
            name=b.name,
            slug=b.slug,
            address=b.address,
            city=b.city,
            latitude=float(b.latitude),
            longitude=float(b.longitude),
            phone=b.phone,
            email=b.email,
            opening_hours=dict(b.opening_hours_json or {}),
            amenities=list(b.amenities_json or []),
            max_capacity=b.max_capacity,
            is_active=b.is_active,
            inside_count=inside_map.get(b.id, 0),
            staff_count=staff_map.get(b.id, 0),
            coach_count=coach_map.get(b.id, 0),
            created_at=b.created_at,
            updated_at=b.updated_at,
        )
        for b in branches
    ]


async def create_admin_branch(
    db: AsyncSession,
    current_user: User,
    payload: AdminBranchCreateRequest,
    *,
    ip_address: str | None = None,
) -> AdminBranchItem:
    if await db.scalar(select(Branch.id).where(Branch.code == payload.code)):
        raise AppError(
            status_code=409,
            code="BRANCH_CODE_EXISTS",
            message=f"Branch code '{payload.code}' already exists.",
        )
    if await db.scalar(select(Branch.id).where(Branch.slug == payload.slug)):
        raise AppError(
            status_code=409,
            code="BRANCH_SLUG_EXISTS",
            message=f"Branch slug '{payload.slug}' already exists.",
        )

    branch = Branch(
        code=payload.code,
        name=payload.name,
        slug=payload.slug,
        address=payload.address,
        city=payload.city,
        latitude=Decimal(str(payload.latitude)),
        longitude=Decimal(str(payload.longitude)),
        phone=payload.phone,
        email=str(payload.email).lower(),
        opening_hours_json=payload.opening_hours,
        amenities_json=payload.amenities,
        max_capacity=payload.max_capacity,
        is_active=payload.is_active,
    )
    db.add(branch)
    await db.flush()

    # Initialize branch inventory records for all global products
    product_ids = list((await db.execute(select(Product.id))).scalars().all())
    for p_id in product_ids:
        db.add(
            BranchInventory(
                branch_id=branch.id,
                product_id=p_id,
                stock_qty=0,
                low_stock_threshold=5,
            )
        )

    write_audit_log(
        db,
        actor_id=current_user.id,
        branch_id=branch.id,
        action="BRANCH_CREATED",
        target_table="branches",
        target_id=str(branch.id),
        old_value=None,
        new_value={
            "code": branch.code,
            "name": branch.name,
            "slug": branch.slug,
            "max_capacity": branch.max_capacity,
            "is_active": branch.is_active,
        },
        ip_address=ip_address,
    )
    await db.commit()
    await db.refresh(branch)
    invalidate_ai_snapshot_cache()
    return await _build_admin_branch_item(db, branch)


async def update_admin_branch(
    db: AsyncSession,
    current_user: User,
    branch_id: UUID,
    payload: AdminBranchUpdateRequest,
    *,
    ip_address: str | None = None,
) -> AdminBranchItem:
    branch = await db.scalar(select(Branch).where(Branch.id == branch_id))
    if branch is None:
        raise AppError(
            status_code=404,
            code="BRANCH_NOT_FOUND",
            message="Branch was not found.",
        )

    fields_set = payload.model_fields_set
    if not fields_set:
        raise AppError(
            status_code=400,
            code="NO_CHANGES_PROVIDED",
            message="Provide at least one field to update.",
        )

    old_value: dict[str, Any] = {}
    new_value: dict[str, Any] = {}

    simple_fields = ("name", "address", "city", "phone", "max_capacity", "is_active")
    for field in simple_fields:
        if field in fields_set:
            val = getattr(payload, field)
            if val is not None:
                old_value[field] = getattr(branch, field)
                cleaned = val.strip() if isinstance(val, str) else val
                setattr(branch, field, cleaned)
                new_value[field] = cleaned

    if "email" in fields_set and payload.email is not None:
        old_value["email"] = branch.email
        branch.email = str(payload.email).lower()
        new_value["email"] = branch.email
    if "latitude" in fields_set and payload.latitude is not None:
        old_value["latitude"] = float(branch.latitude)
        branch.latitude = Decimal(str(payload.latitude))
        new_value["latitude"] = payload.latitude
    if "longitude" in fields_set and payload.longitude is not None:
        old_value["longitude"] = float(branch.longitude)
        branch.longitude = Decimal(str(payload.longitude))
        new_value["longitude"] = payload.longitude
    if "opening_hours" in fields_set and payload.opening_hours is not None:
        old_value["opening_hours"] = branch.opening_hours_json
        branch.opening_hours_json = payload.opening_hours
        new_value["opening_hours"] = payload.opening_hours
    if "amenities" in fields_set and payload.amenities is not None:
        old_value["amenities"] = branch.amenities_json
        branch.amenities_json = payload.amenities
        new_value["amenities"] = payload.amenities

    if not new_value:
        raise AppError(
            status_code=400,
            code="NO_CHANGES_PROVIDED",
            message="Provide at least one non-null field to update.",
        )

    write_audit_log(
        db,
        actor_id=current_user.id,
        branch_id=branch.id,
        action="BRANCH_UPDATED",
        target_table="branches",
        target_id=str(branch.id),
        old_value=old_value,
        new_value=new_value,
        ip_address=ip_address,
    )
    await db.commit()
    await db.refresh(branch)
    invalidate_ai_snapshot_cache()
    return await _build_admin_branch_item(db, branch)


def _to_plan_item(plan: MembershipPlan) -> AdminPlanItem:
    return AdminPlanItem(
        id=plan.id,
        code=plan.code,
        name=plan.name,
        description=plan.description,
        duration_days=plan.duration_days,
        price_php=plan.price_php,
        access_scope=plan.access_scope,
        is_walk_in=plan.is_walk_in,
        features=list(plan.features_json or []),
        is_active=plan.is_active,
        created_at=plan.created_at,
    )


async def list_admin_plans(db: AsyncSession) -> list[AdminPlanItem]:
    plans = list(
        (
            await db.execute(
                select(MembershipPlan).order_by(
                    MembershipPlan.is_walk_in.desc(),
                    MembershipPlan.access_scope.asc(),
                    MembershipPlan.duration_days.asc(),
                )
            )
        )
        .scalars()
        .all()
    )
    return [_to_plan_item(plan) for plan in plans]


async def create_admin_plan(
    db: AsyncSession,
    current_user: User,
    payload: AdminPlanCreateRequest,
    *,
    ip_address: str | None = None,
) -> AdminPlanItem:
    if await db.scalar(select(MembershipPlan.id).where(MembershipPlan.code == payload.code)):
        raise AppError(
            status_code=409,
            code="PLAN_CODE_EXISTS",
            message=f"Membership plan code '{payload.code}' already exists.",
        )

    plan = MembershipPlan(
        code=payload.code,
        name=payload.name,
        description=payload.description,
        duration_days=payload.duration_days,
        price_php=payload.price_php,
        access_scope=payload.access_scope,
        is_walk_in=payload.is_walk_in,
        features_json=payload.features,
        is_active=payload.is_active,
    )
    db.add(plan)
    await db.flush()

    write_audit_log(
        db,
        actor_id=current_user.id,
        branch_id=None,
        action="PLAN_CREATED",
        target_table="membership_plans",
        target_id=str(plan.id),
        old_value=None,
        new_value={
            "code": plan.code,
            "name": plan.name,
            "duration_days": plan.duration_days,
            "price_php": str(plan.price_php),
            "access_scope": plan.access_scope.value,
            "is_active": plan.is_active,
        },
        ip_address=ip_address,
    )
    await db.commit()
    await db.refresh(plan)
    invalidate_ai_snapshot_cache()
    return _to_plan_item(plan)


async def update_admin_plan(
    db: AsyncSession,
    current_user: User,
    plan_id: UUID,
    payload: AdminPlanUpdateRequest,
    *,
    ip_address: str | None = None,
) -> AdminPlanItem:
    plan = await db.scalar(select(MembershipPlan).where(MembershipPlan.id == plan_id))
    if plan is None:
        raise AppError(
            status_code=404,
            code="PLAN_NOT_FOUND",
            message="Membership plan was not found.",
        )

    fields_set = payload.model_fields_set
    if not fields_set:
        raise AppError(
            status_code=400,
            code="NO_CHANGES_PROVIDED",
            message="Provide at least one field to update.",
        )

    old_value: dict[str, Any] = {}
    new_value: dict[str, Any] = {}
    price_changed = False

    for field in ("name", "description", "duration_days", "is_walk_in", "is_active"):
        if field in fields_set:
            val = getattr(payload, field)
            if val is not None:
                old_value[field] = getattr(plan, field)
                cleaned = val.strip() if isinstance(val, str) else val
                setattr(plan, field, cleaned)
                new_value[field] = cleaned

    if "price_php" in fields_set and payload.price_php is not None:
        old_value["price_php"] = str(plan.price_php)
        price_changed = payload.price_php != plan.price_php
        plan.price_php = payload.price_php
        new_value["price_php"] = str(plan.price_php)
    if "access_scope" in fields_set and payload.access_scope is not None:
        old_value["access_scope"] = plan.access_scope.value
        plan.access_scope = payload.access_scope
        new_value["access_scope"] = plan.access_scope.value
    if "features" in fields_set and payload.features is not None:
        old_value["features"] = plan.features_json
        plan.features_json = payload.features
        new_value["features"] = payload.features

    if not new_value:
        raise AppError(
            status_code=400,
            code="NO_CHANGES_PROVIDED",
            message="Provide at least one non-null field to update.",
        )

    write_audit_log(
        db,
        actor_id=current_user.id,
        branch_id=None,
        action="PLAN_PRICE_UPDATED" if price_changed else "PLAN_UPDATED",
        target_table="membership_plans",
        target_id=str(plan.id),
        old_value=old_value,
        new_value=new_value,
        ip_address=ip_address,
    )
    await db.commit()
    await db.refresh(plan)
    invalidate_ai_snapshot_cache()
    return _to_plan_item(plan)


def _to_product_item(product: Product, total_stock_qty: int) -> AdminProductItem:
    return AdminProductItem(
        id=product.id,
        sku=product.sku,
        name=product.name,
        category=product.category,
        variant_label=product.variant_label,
        description=product.description,
        nutrition_facts=product.nutrition_facts_json,
        price_php=product.price_php,
        image_url=product.image_url,
        is_active=product.is_active,
        total_stock_qty=total_stock_qty,
        created_at=product.created_at,
    )


async def list_admin_products(db: AsyncSession) -> list[AdminProductItem]:
    products = list(
        (
            await db.execute(
                select(Product).order_by(
                    Product.category.asc(), Product.name.asc(), Product.sku.asc()
                )
            )
        )
        .scalars()
        .all()
    )
    stock_rows = (
        await db.execute(
            select(BranchInventory.product_id, func.sum(BranchInventory.stock_qty)).group_by(
                BranchInventory.product_id
            )
        )
    ).all()
    stock_map = {p_id: int(qty or 0) for p_id, qty in stock_rows}
    return [_to_product_item(p, stock_map.get(p.id, 0)) for p in products]


async def create_admin_product(
    db: AsyncSession,
    current_user: User,
    payload: AdminProductCreateRequest,
    *,
    ip_address: str | None = None,
) -> AdminProductItem:
    if await db.scalar(select(Product.id).where(Product.sku == payload.sku)):
        raise AppError(
            status_code=409,
            code="PRODUCT_SKU_EXISTS",
            message=f"Product SKU '{payload.sku}' already exists.",
        )

    product = Product(
        sku=payload.sku,
        name=payload.name,
        category=payload.category,
        variant_label=payload.variant_label.strip() if payload.variant_label else None,
        description=payload.description,
        nutrition_facts_json=payload.nutrition_facts,
        price_php=payload.price_php,
        image_url=payload.image_url,
        is_active=payload.is_active,
    )
    db.add(product)
    await db.flush()

    branch_ids = list((await db.execute(select(Branch.id))).scalars().all())
    for b_id in branch_ids:
        db.add(
            BranchInventory(
                branch_id=b_id,
                product_id=product.id,
                stock_qty=payload.default_stock_qty,
                low_stock_threshold=5,
            )
        )

    total_stock = payload.default_stock_qty * len(branch_ids)
    write_audit_log(
        db,
        actor_id=current_user.id,
        branch_id=None,
        action="PRODUCT_CREATED",
        target_table="products",
        target_id=str(product.id),
        old_value=None,
        new_value={
            "sku": product.sku,
            "name": product.name,
            "category": product.category.value,
            "price_php": str(product.price_php),
            "default_stock_qty": payload.default_stock_qty,
        },
        ip_address=ip_address,
    )
    await db.commit()
    await db.refresh(product)
    invalidate_ai_snapshot_cache()
    return _to_product_item(product, total_stock)


async def update_admin_product(
    db: AsyncSession,
    current_user: User,
    product_id: UUID,
    payload: AdminProductUpdateRequest,
    *,
    ip_address: str | None = None,
) -> AdminProductItem:
    product = await db.scalar(select(Product).where(Product.id == product_id))
    if product is None:
        raise AppError(
            status_code=404,
            code="PRODUCT_NOT_FOUND",
            message="Product was not found.",
        )

    fields_set = payload.model_fields_set
    if not fields_set:
        raise AppError(
            status_code=400,
            code="NO_CHANGES_PROVIDED",
            message="Provide at least one field to update.",
        )

    old_value: dict[str, Any] = {}
    new_value: dict[str, Any] = {}
    price_changed = False

    for field in ("name", "description", "is_active"):
        if field in fields_set:
            val = getattr(payload, field)
            if val is not None:
                old_value[field] = getattr(product, field)
                cleaned = val.strip() if isinstance(val, str) else val
                setattr(product, field, cleaned)
                new_value[field] = cleaned

    if "category" in fields_set and payload.category is not None:
        old_value["category"] = product.category.value
        product.category = payload.category
        new_value["category"] = product.category.value
    if "variant_label" in fields_set:
        old_value["variant_label"] = product.variant_label
        product.variant_label = payload.variant_label.strip() if payload.variant_label else None
        new_value["variant_label"] = product.variant_label
    if "nutrition_facts" in fields_set:
        old_value["nutrition_facts"] = product.nutrition_facts_json
        product.nutrition_facts_json = payload.nutrition_facts
        new_value["nutrition_facts"] = product.nutrition_facts_json
    if "image_url" in fields_set:
        old_value["image_url"] = product.image_url
        product.image_url = payload.image_url
        new_value["image_url"] = product.image_url
    if "price_php" in fields_set and payload.price_php is not None:
        old_value["price_php"] = str(product.price_php)
        price_changed = payload.price_php != product.price_php
        product.price_php = payload.price_php
        new_value["price_php"] = str(product.price_php)

    if not new_value:
        raise AppError(
            status_code=400,
            code="NO_CHANGES_PROVIDED",
            message="Provide at least one non-null field to update.",
        )

    write_audit_log(
        db,
        actor_id=current_user.id,
        branch_id=None,
        action="PRODUCT_PRICE_UPDATED" if price_changed else "PRODUCT_UPDATED",
        target_table="products",
        target_id=str(product.id),
        old_value=old_value,
        new_value=new_value,
        ip_address=ip_address,
    )
    await db.commit()
    await db.refresh(product)
    total_stock = int(
        await db.scalar(
            select(func.sum(BranchInventory.stock_qty)).where(
                BranchInventory.product_id == product.id
            )
        )
        or 0
    )
    invalidate_ai_snapshot_cache()
    return _to_product_item(product, total_stock)


async def _to_staff_item(db: AsyncSession, user: User) -> AdminStaffItem:
    branch_name: str | None = None
    if user.branch_id is not None:
        branch_name = await db.scalar(select(Branch.name).where(Branch.id == user.branch_id))
    coach_profile = await db.scalar(select(CoachProfile).where(CoachProfile.user_id == user.id))
    return AdminStaffItem(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        phone=user.phone,
        role=user.role,
        branch_id=user.branch_id,
        branch_name=branch_name,
        status=user.status,
        specialty=coach_profile.specialty if coach_profile else None,
        hourly_rate_php=coach_profile.hourly_rate_php if coach_profile else None,
        created_at=user.created_at,
        updated_at=user.updated_at,
    )


async def list_admin_staff(
    db: AsyncSession,
    *,
    role: UserRole | None = None,
    branch_id: UUID | None = None,
    status: UserStatus | None = None,
) -> list[AdminStaffItem]:
    stmt = (
        select(User, Branch.name, CoachProfile)
        .outerjoin(Branch, Branch.id == User.branch_id)
        .outerjoin(CoachProfile, CoachProfile.user_id == User.id)
        .where(User.role != UserRole.CUSTOMER)
        .order_by(User.role.asc(), User.full_name.asc())
    )
    if role is not None:
        stmt = stmt.where(User.role == role)
    if branch_id is not None:
        stmt = stmt.where(User.branch_id == branch_id)
    if status is not None:
        stmt = stmt.where(User.status == status)

    rows = (await db.execute(stmt)).all()
    return [
        AdminStaffItem(
            id=user.id,
            full_name=user.full_name,
            email=user.email,
            phone=user.phone,
            role=user.role,
            branch_id=user.branch_id,
            branch_name=branch_name,
            status=user.status,
            specialty=profile.specialty if profile else None,
            hourly_rate_php=profile.hourly_rate_php if profile else None,
            created_at=user.created_at,
            updated_at=user.updated_at,
        )
        for user, branch_name, profile in rows
    ]


async def create_admin_staff(
    db: AsyncSession,
    current_user: User,
    payload: AdminStaffCreateRequest,
    *,
    ip_address: str | None = None,
) -> AdminStaffItem:
    target_role = UserRole(payload.role)
    if target_role in _BRANCH_REQUIRED_ROLES and payload.branch_id is None:
        raise AppError(
            status_code=400,
            code="BRANCH_ASSIGNMENT_REQUIRED",
            message=f"Role '{target_role.value}' requires an assigned branch_id.",
        )

    if payload.branch_id is not None:
        branch_exists = await db.scalar(select(Branch.id).where(Branch.id == payload.branch_id))
        if branch_exists is None:
            raise AppError(
                status_code=404,
                code="BRANCH_NOT_FOUND",
                message="Assigned branch was not found.",
            )

    normalized_email = str(payload.email).strip().lower()
    if await db.scalar(select(User.id).where(func.lower(User.email) == normalized_email)):
        raise AppError(
            status_code=409,
            code="EMAIL_EXISTS",
            message="An account with this email address already exists.",
        )

    normalized_phone = payload.phone.strip() if payload.phone else None
    if normalized_phone and await db.scalar(select(User.id).where(User.phone == normalized_phone)):
        raise AppError(
            status_code=409,
            code="PHONE_EXISTS",
            message="An account with this phone number already exists.",
        )

    now = datetime.now(UTC)
    user = User(
        full_name=payload.full_name,
        email=normalized_email,
        phone=normalized_phone,
        password_hash=hash_password(payload.password),
        role=target_role,
        branch_id=payload.branch_id,
        status=UserStatus(payload.status),
        consent_accepted_at=now,
    )
    db.add(user)
    await db.flush()

    new_audit_value: dict[str, Any] = {
        "full_name": user.full_name,
        "email": user.email,
        "role": user.role.value,
        "branch_id": str(user.branch_id) if user.branch_id else None,
        "status": user.status.value,
    }
    if target_role == UserRole.COACH:
        coach_profile = CoachProfile(
            user_id=user.id,
            specialty=(payload.specialty or "Personal Training").strip(),
            bio=(payload.bio or "Certified IronPulse Fitness personal coach.").strip(),
            certifications=payload.certifications.strip() if payload.certifications else None,
            hourly_rate_php=(
                payload.hourly_rate_php
                if payload.hourly_rate_php is not None
                else Decimal("900.00")
            ),
            is_active=(user.status == UserStatus.ACTIVE),
        )
        db.add(coach_profile)
        await db.flush()
        if user.branch_id is not None:
            db.add(
                CoachBranch(
                    coach_profile_id=coach_profile.id,
                    branch_id=user.branch_id,
                    is_primary=True,
                )
            )
        new_audit_value.update(
            {
                "specialty": coach_profile.specialty,
                "certifications": coach_profile.certifications,
                "hourly_rate_php": str(coach_profile.hourly_rate_php),
                "coach_profile_active": coach_profile.is_active,
            }
        )

    write_audit_log(
        db,
        actor_id=current_user.id,
        branch_id=user.branch_id,
        action="STAFF_CREATED",
        target_table="users",
        target_id=str(user.id),
        old_value=None,
        new_value=new_audit_value,
        ip_address=ip_address,
    )
    await db.commit()
    await db.refresh(user)
    invalidate_ai_snapshot_cache()
    return await _to_staff_item(db, user)


async def update_admin_staff(
    db: AsyncSession,
    current_user: User,
    user_id: UUID,
    payload: AdminStaffUpdateRequest,
    *,
    ip_address: str | None = None,
) -> AdminStaffItem:
    user = await db.scalar(select(User).where(User.id == user_id))
    if user is None:
        raise AppError(
            status_code=404,
            code="USER_NOT_FOUND",
            message="Staff account was not found.",
        )
    if user.role not in _STAFF_ROLES:
        raise AppError(
            status_code=400,
            code="NOT_A_STAFF_ACCOUNT",
            message="Only staff and coach accounts can be managed from this endpoint.",
        )

    fields_set = payload.model_fields_set
    if not fields_set:
        raise AppError(
            status_code=400,
            code="NO_CHANGES_PROVIDED",
            message="Provide at least one field to update.",
        )

    new_role = UserRole(payload.role) if "role" in fields_set and payload.role else user.role
    new_status = (
        UserStatus(payload.status) if "status" in fields_set and payload.status else user.status
    )
    new_branch_id = payload.branch_id if "branch_id" in fields_set else user.branch_id

    if user.id == current_user.id and (
        new_status != UserStatus.ACTIVE or new_role != UserRole.SUPER_ADMIN
    ):
        raise AppError(
            status_code=400,
            code="SELF_MODIFICATION_FORBIDDEN",
            message="You cannot suspend or demote your own Super Admin account.",
        )

    if new_role in _BRANCH_REQUIRED_ROLES and new_branch_id is None:
        raise AppError(
            status_code=400,
            code="BRANCH_ASSIGNMENT_REQUIRED",
            message=f"Role '{new_role.value}' requires an assigned branch_id.",
        )

    if new_branch_id is not None:
        branch_exists = await db.scalar(select(Branch.id).where(Branch.id == new_branch_id))
        if branch_exists is None:
            raise AppError(
                status_code=404,
                code="BRANCH_NOT_FOUND",
                message="Assigned branch was not found.",
            )

    coach_profile = await db.scalar(select(CoachProfile).where(CoachProfile.user_id == user.id))
    old_coach_branch_ids: list[str] = []
    if coach_profile is not None:
        cb_rows = (
            await db.execute(
                select(CoachBranch.branch_id)
                .where(CoachBranch.coach_profile_id == coach_profile.id)
                .order_by(CoachBranch.branch_id.asc())
            )
        ).scalars().all()
        old_coach_branch_ids = [str(b_id) for b_id in cb_rows]

    old_value: dict[str, Any] = {
        "full_name": user.full_name,
        "phone": user.phone,
        "role": user.role.value,
        "branch_id": str(user.branch_id) if user.branch_id else None,
        "status": user.status.value,
    }
    if coach_profile is not None:
        old_value.update(
            {
                "specialty": coach_profile.specialty,
                "bio": coach_profile.bio,
                "certifications": coach_profile.certifications,
                "hourly_rate_php": str(coach_profile.hourly_rate_php),
                "coach_profile_active": coach_profile.is_active,
                "coach_branch_ids": old_coach_branch_ids,
            }
        )

    if "full_name" in fields_set and payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if "phone" in fields_set:
        normalized_phone = payload.phone.strip() if payload.phone else None
        if normalized_phone and normalized_phone != user.phone:
            existing = await db.scalar(
                select(User.id).where(User.phone == normalized_phone, User.id != user.id)
            )
            if existing is not None:
                raise AppError(
                    status_code=409,
                    code="PHONE_EXISTS",
                    message="An account with this phone number already exists.",
                )
        user.phone = normalized_phone

    user.role = new_role
    user.branch_id = new_branch_id
    user.status = new_status

    role_changed = old_value["role"] != new_role.value
    status_changed = old_value["status"] != new_status.value
    branch_changed = old_value["branch_id"] != (str(new_branch_id) if new_branch_id else None)
    if new_status != UserStatus.ACTIVE or role_changed or branch_changed:
        await db.execute(
            update(RefreshToken)
            .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=datetime.now(UTC))
        )

    old_hourly_rate = str(coach_profile.hourly_rate_php) if coach_profile is not None else None
    new_coach_branch_ids = list(old_coach_branch_ids)
    if new_role == UserRole.COACH:
        if coach_profile is None:
            coach_profile = CoachProfile(
                user_id=user.id,
                specialty=(payload.specialty or "Personal Training").strip(),
                bio=(payload.bio or "Certified IronPulse Fitness personal coach.").strip(),
                certifications=payload.certifications.strip() if payload.certifications else None,
                hourly_rate_php=(
                    payload.hourly_rate_php
                    if payload.hourly_rate_php is not None
                    else Decimal("900.00")
                ),
                is_active=(new_status == UserStatus.ACTIVE),
            )
            db.add(coach_profile)
            await db.flush()
        else:
            if "specialty" in fields_set and payload.specialty is not None:
                coach_profile.specialty = payload.specialty.strip()
            if "bio" in fields_set and payload.bio is not None:
                coach_profile.bio = payload.bio.strip()
            if "certifications" in fields_set:
                coach_profile.certifications = (
                    payload.certifications.strip() if payload.certifications else None
                )
            if "hourly_rate_php" in fields_set and payload.hourly_rate_php is not None:
                coach_profile.hourly_rate_php = payload.hourly_rate_php
            coach_profile.is_active = new_status == UserStatus.ACTIVE

        if new_branch_id is not None:
            has_link = await db.scalar(
                select(CoachBranch.branch_id).where(
                    CoachBranch.coach_profile_id == coach_profile.id,
                    CoachBranch.branch_id == new_branch_id,
                )
            )
            if has_link is None:
                db.add(
                    CoachBranch(
                        coach_profile_id=coach_profile.id,
                        branch_id=new_branch_id,
                        is_primary=True,
                    )
                )
                new_coach_branch_ids = sorted([*new_coach_branch_ids, str(new_branch_id)])
    elif coach_profile is not None:
        coach_profile.is_active = False

    new_value: dict[str, Any] = {
        "full_name": user.full_name,
        "phone": user.phone,
        "role": user.role.value,
        "branch_id": str(user.branch_id) if user.branch_id else None,
        "status": user.status.value,
    }
    if coach_profile is not None:
        new_value.update(
            {
                "specialty": coach_profile.specialty,
                "bio": coach_profile.bio,
                "certifications": coach_profile.certifications,
                "hourly_rate_php": str(coach_profile.hourly_rate_php),
                "coach_profile_active": coach_profile.is_active,
                "coach_branch_ids": new_coach_branch_ids,
            }
        )

    rate_changed = (
        coach_profile is not None
        and old_hourly_rate is not None
        and old_hourly_rate != str(coach_profile.hourly_rate_php)
    )
    if old_value == new_value:
        raise AppError(
            status_code=400,
            code="NO_CHANGES_PROVIDED",
            message="Provide at least one field value that changes the staff account.",
        )

    if role_changed or status_changed:
        action_name = "STAFF_ROLE_UPDATED"
    elif rate_changed:
        action_name = "COACH_RATE_UPDATED"
    else:
        action_name = "STAFF_UPDATED"
    write_audit_log(
        db,
        actor_id=current_user.id,
        branch_id=user.branch_id,
        action=action_name,
        target_table="users",
        target_id=str(user.id),
        old_value=old_value,
        new_value=new_value,
        ip_address=ip_address,
    )
    await db.commit()
    await db.refresh(user)
    invalidate_ai_snapshot_cache()
    return await _to_staff_item(db, user)
