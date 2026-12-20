import asyncio
from collections import defaultdict
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, date, datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.dependencies import require_branch_scope
from app.core.errors import AppError
from app.core.security import hash_token, sign_payment_webhook
from app.models.commerce import BranchInventory, Order, OrderItem, Payment, Product
from app.models.core import Branch, User
from app.models.enums import (
    MembershipStatus,
    OrderStatus,
    OrderType,
    PaymentMethod,
    PaymentRefType,
    PaymentStatus,
    ProductCategory,
    UserRole,
    UserStatus,
)
from app.models.membership import Membership, MembershipPlan
from app.models.system import Notification
from app.schemas.commerce import (
    BranchInventoryResponse,
    InventoryAdjustRequest,
    InventoryItemResponse,
    OrderCreateRequest,
    OrderItemDetail,
    OrderItemInput,
    OrderStatusUpdateRequest,
    OrderSummary,
    PosCheckoutRequest,
    PosCheckoutResponse,
    SweepExpiredResponse,
)
from app.services.audit_service import write_audit_log
from app.services.qr_service import build_signed_qr_token, manila_end_of_day_utc

MANILA_TZ = timezone(timedelta(hours=8))
POS_DISCOUNT_APPROVAL_THRESHOLD = Decimal("200.00")
EXPIRY_WARNING_DAYS = 30
ORDER_RESERVATION_HOURS = 24

_sqlite_write_lock = asyncio.Lock()


@asynccontextmanager
async def _sqlite_tx_guard(db: AsyncSession) -> AsyncIterator[None]:
    """Serialize write transactions on SQLite (which shares a single connection in memory)."""
    bind = db.get_bind()
    if bind is not None and bind.dialect.name == "sqlite":
        async with _sqlite_write_lock:
            yield
    else:
        yield


def _escape_ilike(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _manila_today(now: datetime | None = None) -> date:
    ref = now or datetime.now(UTC)
    return _as_utc(ref).astimezone(MANILA_TZ).date()


async def _notify_branch_low_stock(
    db: AsyncSession,
    *,
    branch_id: UUID,
    branch_name: str,
    low_items: list[tuple[Product, BranchInventory]],
    now: datetime,
) -> None:
    if not low_items:
        return

    staff_ids = (
        await db.execute(
            select(User.id).where(
                User.branch_id == branch_id,
                User.status == UserStatus.ACTIVE,
                User.role.in_([UserRole.INVENTORY_STAFF, UserRole.BRANCH_MANAGER]),
            )
        )
    ).scalars().all()
    if not staff_ids:
        return

    for product, inv in low_items:
        for staff_id in staff_ids:
            db.add(
                Notification(
                    user_id=staff_id,
                    branch_id=branch_id,
                    channel="in_app",
                    type="low_stock_alert",
                    title=f"Low Stock: {product.name}",
                    body=(
                        f"Only {inv.stock_qty} unit(s) remain at {branch_name} "
                        f"(threshold: {inv.low_stock_threshold})."
                    ),
                    sent_at=now,
                )
            )


async def _lock_and_deduct_inventory(
    db: AsyncSession,
    *,
    branch_id: UUID,
    branch_name: str,
    items: list[OrderItemInput],
    now: datetime,
) -> tuple[list[tuple[Product, BranchInventory, int]], Decimal]:
    qty_by_product: dict[UUID, int] = defaultdict(int)
    for item in items:
        qty_by_product[item.product_id] += item.quantity

    sorted_product_ids = sorted(qty_by_product.keys())
    rows = (
        await db.execute(
            select(BranchInventory)
            .options(selectinload(BranchInventory.product))
            .where(
                BranchInventory.branch_id == branch_id,
                BranchInventory.product_id.in_(sorted_product_ids),
            )
            .order_by(BranchInventory.product_id.asc())
            .with_for_update()
        )
    ).scalars().all()
    inv_by_product = {inv.product_id: inv for inv in rows}

    deducted: list[tuple[Product, BranchInventory, int]] = []
    low_stock_triggers: list[tuple[Product, BranchInventory]] = []
    subtotal = Decimal("0.00")

    for pid in sorted_product_ids:
        qty = qty_by_product[pid]
        inv = inv_by_product.get(pid)
        if inv is None or not inv.product.is_active:
            raise AppError(
                status_code=404,
                code="PRODUCT_NOT_FOUND",
                message="Selected product is unavailable at this branch.",
                details={"product_id": str(pid)},
            )
        if inv.stock_qty < qty:
            raise AppError(
                status_code=409,
                code="INSUFFICIENT_STOCK",
                message=(
                    f"Only {inv.stock_qty} unit(s) of {inv.product.name} "
                    f"remain at {branch_name}."
                ),
                details={
                    "product_id": str(pid),
                    "available_qty": inv.stock_qty,
                    "requested_qty": qty,
                },
            )

        was_above_threshold = inv.stock_qty > inv.low_stock_threshold
        inv.stock_qty -= qty
        subtotal += (inv.product.price_php * qty).quantize(Decimal("0.01"))
        deducted.append((inv.product, inv, qty))
        if was_above_threshold and inv.stock_qty <= inv.low_stock_threshold:
            low_stock_triggers.append((inv.product, inv))

    await _notify_branch_low_stock(
        db,
        branch_id=branch_id,
        branch_name=branch_name,
        low_items=low_stock_triggers,
        now=now,
    )
    return deducted, subtotal


async def restore_order_inventory(db: AsyncSession, order: Order) -> int:
    """Restore reserved branch_inventory quantities in ascending product_id order."""
    order_items = (
        await db.execute(select(OrderItem).where(OrderItem.order_id == order.id))
    ).scalars().all()
    if not order_items:
        return 0

    qty_by_product: dict[UUID, int] = defaultdict(int)
    for item in order_items:
        qty_by_product[item.product_id] += item.quantity

    sorted_product_ids = sorted(qty_by_product.keys())
    inv_rows = (
        await db.execute(
            select(BranchInventory)
            .where(
                BranchInventory.branch_id == order.branch_id,
                BranchInventory.product_id.in_(sorted_product_ids),
            )
            .order_by(BranchInventory.product_id.asc())
            .with_for_update()
        )
    ).scalars().all()

    restored_units = 0
    for inv in inv_rows:
        qty = qty_by_product.get(inv.product_id, 0)
        if qty > 0:
            inv.stock_qty += qty
            restored_units += qty
    return restored_units


async def sweep_expired_pending_orders(
    db: AsyncSession,
    *,
    branch_id: UUID | None = None,
    customer_id: UUID | None = None,
    actor_id: UUID | None = None,
    commit: bool = True,
) -> SweepExpiredResponse:
    now = datetime.now(UTC)
    stmt = (
        select(Order)
        .where(
            Order.order_type == OrderType.ONLINE_PICKUP,
            Order.order_status == OrderStatus.PENDING,
            Order.expires_at.is_not(None),
            Order.expires_at <= now,
        )
        .order_by(Order.created_at.asc())
        .with_for_update()
    )
    if branch_id is not None:
        stmt = stmt.where(Order.branch_id == branch_id)
    if customer_id is not None:
        stmt = stmt.where(Order.customer_id == customer_id)

    expired_orders = list((await db.execute(stmt)).scalars().all())
    if not expired_orders:
        return SweepExpiredResponse(swept_count=0, restored_units=0)

    total_restored = 0
    for order in expired_orders:
        restored = await restore_order_inventory(db, order)
        total_restored += restored
        order.order_status = OrderStatus.CANCELLED

        pending_payments = (
            await db.execute(
                select(Payment)
                .where(
                    Payment.reference_type == PaymentRefType.ORDER,
                    Payment.reference_id == order.id,
                    Payment.status == PaymentStatus.PENDING,
                )
                .with_for_update()
            )
        ).scalars().all()
        for payment in pending_payments:
            payment.status = PaymentStatus.FAILED

        if order.customer_id is not None:
            db.add(
                Notification(
                    user_id=order.customer_id,
                    branch_id=order.branch_id,
                    channel="in_app",
                    type="order_expired",
                    title=f"Order {order.order_code} Reservation Expired",
                    body=(
                        "Your unpaid pickup reservation expired after 24 hours and reserved "
                        "items were returned to branch stock."
                    ),
                    sent_at=now,
                )
            )

        write_audit_log(
            db,
            actor_id=actor_id,
            branch_id=order.branch_id,
            action="ORDER_EXPIRED_SWEPT",
            target_table="orders",
            target_id=str(order.id),
            old_value={"order_status": OrderStatus.PENDING.value},
            new_value={
                "order_status": OrderStatus.CANCELLED.value,
                "restored_units": restored,
            },
        )

    if commit:
        await db.commit()

    return SweepExpiredResponse(
        swept_count=len(expired_orders),
        restored_units=total_restored,
    )


async def _build_order_summaries(
    db: AsyncSession,
    orders: list[Order],
    *,
    include_checkout_token: bool = False,
) -> list[OrderSummary]:
    if not orders:
        return []

    order_ids = [o.id for o in orders]
    branch_ids = {o.branch_id for o in orders}
    customer_ids = {o.customer_id for o in orders if o.customer_id is not None}

    branches = (
        await db.execute(select(Branch).where(Branch.id.in_(branch_ids)))
    ).scalars().all()
    branch_map = {b.id: b for b in branches}

    customer_map: dict[UUID, User] = {}
    if customer_ids:
        customers = (
            await db.execute(select(User).where(User.id.in_(customer_ids)))
        ).scalars().all()
        customer_map = {u.id: u for u in customers}

    item_rows = (
        await db.execute(
            select(OrderItem, Product)
            .join(Product, Product.id == OrderItem.product_id)
            .where(OrderItem.order_id.in_(order_ids))
        )
    ).all()
    items_by_order: dict[UUID, list[OrderItemDetail]] = defaultdict(list)
    for item, product in item_rows:
        items_by_order[item.order_id].append(
            OrderItemDetail(
                product_id=product.id,
                sku=product.sku,
                product_name=product.name,
                variant_label=product.variant_label,
                category=product.category,
                quantity=item.quantity,
                unit_price_php=item.unit_price_php,
                subtotal_php=item.subtotal_php,
            )
        )

    payment_rows = (
        await db.execute(
            select(Payment)
            .where(
                Payment.reference_type.in_([PaymentRefType.ORDER, PaymentRefType.POS_BUNDLE]),
                Payment.reference_id.in_(order_ids),
            )
            .order_by(Payment.created_at.desc())
        )
    ).scalars().all()
    payment_by_order: dict[UUID, Payment] = {}
    for payment in payment_rows:
        payment_by_order.setdefault(payment.reference_id, payment)

    summaries: list[OrderSummary] = []
    for order in orders:
        branch = branch_map.get(order.branch_id)
        customer = customer_map.get(order.customer_id) if order.customer_id else None
        payment = payment_by_order.get(order.id)
        checkout_token: str | None = None
        has_unapproved_discount = (
            payment is not None
            and payment.discount_amount_php > POS_DISCOUNT_APPROVAL_THRESHOLD
            and payment.approved_by is None
        )
        if (
            include_checkout_token
            and order.order_type != OrderType.POS_COUNTER
            and payment is not None
            and payment.status == PaymentStatus.PENDING
            and payment.payment_method != PaymentMethod.CASH
            and not has_unapproved_discount
        ):
            checkout_token = sign_payment_webhook(
                payment.id, payment.user_id, payment.amount_php
            )

        summaries.append(
            OrderSummary(
                id=order.id,
                order_code=order.order_code,
                branch_id=order.branch_id,
                branch_code=branch.code if branch else "",
                branch_name=branch.name if branch else "IronPulse Branch",
                customer_id=order.customer_id,
                customer_name=customer.full_name if customer else None,
                processed_by=order.processed_by,
                order_type=order.order_type,
                order_status=order.order_status,
                total_amount_php=order.total_amount_php,
                expires_at=order.expires_at,
                created_at=order.created_at,
                payment_id=payment.id if payment else None,
                receipt_number=payment.receipt_number if payment else None,
                payment_method=payment.payment_method if payment else None,
                payment_status=payment.status if payment else None,
                checkout_token=checkout_token,
                items=items_by_order.get(order.id, []),
            )
        )
    return summaries


async def create_pickup_order(
    db: AsyncSession,
    current_user: User,
    payload: OrderCreateRequest,
    *,
    ip_address: str | None = None,
) -> OrderSummary:
    async with _sqlite_tx_guard(db):
        return await _create_pickup_order_impl(
            db, current_user, payload, ip_address=ip_address
        )


async def _create_pickup_order_impl(
    db: AsyncSession,
    current_user: User,
    payload: OrderCreateRequest,
    *,
    ip_address: str | None = None,
) -> OrderSummary:
    branch = await db.scalar(
        select(Branch).where(Branch.id == payload.branch_id, Branch.is_active.is_(True))
    )
    if branch is None:
        raise AppError(
            status_code=404,
            code="BRANCH_NOT_FOUND",
            message="Selected pickup branch was not found or is inactive.",
        )

    now = datetime.now(UTC)
    deducted, subtotal = await _lock_and_deduct_inventory(
        db,
        branch_id=branch.id,
        branch_name=branch.name,
        items=payload.items,
        now=now,
    )

    order_code = f"{branch.code}-{uuid4().hex[:6].upper()}"
    order = Order(
        order_code=order_code,
        branch_id=branch.id,
        customer_id=current_user.id,
        order_type=OrderType.ONLINE_PICKUP,
        total_amount_php=subtotal,
        order_status=OrderStatus.PENDING,
        expires_at=now + timedelta(hours=ORDER_RESERVATION_HOURS),
    )
    db.add(order)
    await db.flush()

    for product, _, qty in deducted:
        line_subtotal = (product.price_php * qty).quantize(Decimal("0.01"))
        db.add(
            OrderItem(
                order_id=order.id,
                product_id=product.id,
                quantity=qty,
                unit_price_php=product.price_php,
                subtotal_php=line_subtotal,
            )
        )

    manila_year = _manila_today(now).year
    receipt_number = f"RCP-IP-{manila_year}-{uuid4().hex[:8].upper()}"
    payment = Payment(
        receipt_number=receipt_number,
        branch_id=branch.id,
        user_id=current_user.id,
        reference_type=PaymentRefType.ORDER,
        reference_id=order.id,
        amount_php=subtotal,
        discount_amount_php=Decimal("0.00"),
        payment_method=payload.payment_method,
        status=PaymentStatus.PENDING,
    )
    db.add(payment)
    await db.flush()

    write_audit_log(
        db,
        actor_id=current_user.id,
        branch_id=branch.id,
        action="PICKUP_ORDER_CREATED",
        target_table="orders",
        target_id=str(order.id),
        old_value=None,
        new_value={
            "order_code": order.order_code,
            "total_amount_php": str(subtotal),
            "payment_method": payload.payment_method.value,
        },
        ip_address=ip_address,
    )

    await db.commit()
    summaries = await _build_order_summaries(db, [order], include_checkout_token=True)
    return summaries[0]


async def list_my_orders(db: AsyncSession, current_user: User) -> list[OrderSummary]:
    await sweep_expired_pending_orders(db, customer_id=current_user.id)
    orders = list(
        (
            await db.execute(
                select(Order)
                .where(Order.customer_id == current_user.id)
                .order_by(Order.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return await _build_order_summaries(db, orders, include_checkout_token=True)


async def cancel_pickup_order(
    db: AsyncSession,
    current_user: User,
    order_id: UUID,
    *,
    ip_address: str | None = None,
) -> OrderSummary:
    async with _sqlite_tx_guard(db):
        return await _cancel_pickup_order_impl(
            db, current_user, order_id, ip_address=ip_address
        )


async def _cancel_pickup_order_impl(
    db: AsyncSession,
    current_user: User,
    order_id: UUID,
    *,
    ip_address: str | None = None,
) -> OrderSummary:
    order = (
        await db.execute(
            select(Order).where(Order.id == order_id).with_for_update()
        )
    ).scalar_one_or_none()
    if order is None:
        raise AppError(
            status_code=404,
            code="ORDER_NOT_FOUND",
            message="Order was not found.",
        )

    if order.customer_id != current_user.id:
        raise AppError(
            status_code=403,
            code="FORBIDDEN_RESOURCE",
            message="You can only cancel your own pickup orders.",
        )

    if order.order_status != OrderStatus.PENDING:
        raise AppError(
            status_code=409,
            code="ORDER_NOT_CANCELLABLE",
            message="Only pending unpaid pickup orders can be cancelled.",
            details={"current_status": order.order_status.value},
        )

    restored_units = await restore_order_inventory(db, order)
    order.order_status = OrderStatus.CANCELLED

    pending_payments = (
        await db.execute(
            select(Payment)
            .where(
                Payment.reference_type == PaymentRefType.ORDER,
                Payment.reference_id == order.id,
                Payment.status == PaymentStatus.PENDING,
            )
            .with_for_update()
        )
    ).scalars().all()
    for payment in pending_payments:
        payment.status = PaymentStatus.FAILED

    write_audit_log(
        db,
        actor_id=current_user.id,
        branch_id=order.branch_id,
        action="ORDER_CANCELLED_STOCK_RESTORED",
        target_table="orders",
        target_id=str(order.id),
        old_value={"order_status": OrderStatus.PENDING.value},
        new_value={
            "order_status": OrderStatus.CANCELLED.value,
            "restored_units": restored_units,
        },
        ip_address=ip_address,
    )

    await db.commit()
    summaries = await _build_order_summaries(db, [order])
    return summaries[0]


async def list_order_queue(
    db: AsyncSession,
    current_user: User,
    *,
    branch_id: UUID | None = None,
    status_filter: OrderStatus | None = None,
) -> list[OrderSummary]:
    scoped_branch_id = require_branch_scope(current_user, branch_id)
    await sweep_expired_pending_orders(db, branch_id=scoped_branch_id, actor_id=current_user.id)

    stmt = (
        select(Order)
        .where(Order.order_type == OrderType.ONLINE_PICKUP)
        .order_by(Order.created_at.desc())
    )
    if scoped_branch_id is not None:
        stmt = stmt.where(Order.branch_id == scoped_branch_id)
    if status_filter is not None:
        stmt = stmt.where(Order.order_status == status_filter)

    orders = list((await db.execute(stmt)).scalars().all())
    return await _build_order_summaries(db, orders)


_ALLOWED_ORDER_TRANSITIONS: dict[OrderStatus, set[OrderStatus]] = {
    OrderStatus.PENDING: {OrderStatus.PAID},
    OrderStatus.PAID: {OrderStatus.PREPARING, OrderStatus.READY_FOR_PICKUP},
    OrderStatus.PREPARING: {OrderStatus.READY_FOR_PICKUP},
    OrderStatus.READY_FOR_PICKUP: {OrderStatus.COMPLETED},
}


async def update_order_status(
    db: AsyncSession,
    current_user: User,
    order_id: UUID,
    payload: OrderStatusUpdateRequest,
    *,
    ip_address: str | None = None,
) -> OrderSummary:
    order = (
        await db.execute(select(Order).where(Order.id == order_id).with_for_update())
    ).scalar_one_or_none()
    if order is None:
        raise AppError(
            status_code=404,
            code="ORDER_NOT_FOUND",
            message="Order was not found.",
        )

    require_branch_scope(current_user, order.branch_id)

    allowed_next = _ALLOWED_ORDER_TRANSITIONS.get(order.order_status, set())
    if payload.status not in allowed_next:
        raise AppError(
            status_code=409,
            code="INVALID_ORDER_TRANSITION",
            message=(
                f"Cannot transition order from '{order.order_status.value}' "
                f"to '{payload.status.value}'."
            ),
        )

    now = datetime.now(UTC)
    old_status = order.order_status

    if old_status == OrderStatus.PENDING and payload.status == OrderStatus.PAID:
        linked_payments = (
            await db.execute(
                select(Payment)
                .where(
                    Payment.reference_type == PaymentRefType.ORDER,
                    Payment.reference_id == order.id,
                    Payment.status == PaymentStatus.PENDING,
                )
                .with_for_update()
            )
        ).scalars().all()
        for payment in linked_payments:
            if (
                payment.discount_amount_php > POS_DISCOUNT_APPROVAL_THRESHOLD
                and payment.approved_by is None
            ):
                raise AppError(
                    status_code=403,
                    code="MANAGER_APPROVAL_REQUIRED",
                    message=(
                        "Branch manager approval is required before marking a discounted "
                        "order (>₱200) as paid."
                    ),
                )
            if (
                order.order_type == OrderType.ONLINE_PICKUP
                and payment.payment_method != PaymentMethod.CASH
                and current_user.role not in {UserRole.BRANCH_MANAGER, UserRole.SUPER_ADMIN}
            ):
                raise AppError(
                    status_code=409,
                    code="PAYMENT_CONFIRMATION_REQUIRED",
                    message=(
                        "Online non-cash orders must settle via payment gateway or be "
                        "confirmed by a branch manager."
                    ),
                )
        for payment in linked_payments:
            payment.status = PaymentStatus.PAID
            payment.paid_at = now
            payment.approved_by = current_user.id
        order.expires_at = None

    order.order_status = payload.status
    order.processed_by = current_user.id

    branch_name = (
        await db.scalar(select(Branch.name).where(Branch.id == order.branch_id))
        or "IronPulse Branch"
    )
    if order.customer_id is not None:
        status_label = payload.status.value.replace("_", " ").title()
        body = (
            f"Present code {order.order_code} at the {branch_name} counter."
            if payload.status == OrderStatus.READY_FOR_PICKUP
            else f"Your pickup order {order.order_code} is now {status_label}."
        )
        db.add(
            Notification(
                user_id=order.customer_id,
                branch_id=order.branch_id,
                channel="in_app",
                type="order_status",
                title=f"Order {order.order_code}: {status_label}",
                body=body,
                sent_at=now,
            )
        )

    write_audit_log(
        db,
        actor_id=current_user.id,
        branch_id=order.branch_id,
        action="ORDER_STATUS_UPDATED",
        target_table="orders",
        target_id=str(order.id),
        old_value={"order_status": old_status.value},
        new_value={"order_status": payload.status.value, "order_code": order.order_code},
        ip_address=ip_address,
    )

    await db.commit()
    summaries = await _build_order_summaries(db, [order])
    return summaries[0]


async def process_pos_checkout(
    db: AsyncSession,
    current_user: User,
    payload: PosCheckoutRequest,
    *,
    ip_address: str | None = None,
) -> PosCheckoutResponse:
    async with _sqlite_tx_guard(db):
        return await _process_pos_checkout_impl(
            db, current_user, payload, ip_address=ip_address
        )


async def _process_pos_checkout_impl(
    db: AsyncSession,
    current_user: User,
    payload: PosCheckoutRequest,
    *,
    ip_address: str | None = None,
) -> PosCheckoutResponse:
    scoped_branch_id = require_branch_scope(current_user, payload.branch_id)
    if scoped_branch_id is None:
        raise AppError(
            status_code=400,
            code="BRANCH_REQUIRED",
            message="Specify branch_id when processing counter POS checkout as super admin.",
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

    customer_user: User | None = None
    if payload.customer_id is not None:
        customer_user = await db.scalar(select(User).where(User.id == payload.customer_id))
        if customer_user is None:
            raise AppError(
                status_code=404,
                code="CUSTOMER_NOT_FOUND",
                message="Selected customer account was not found.",
            )
        if customer_user.role != UserRole.CUSTOMER:
            raise AppError(
                status_code=400,
                code="INVALID_CUSTOMER_ROLE",
                message="Selected account must have the customer role.",
            )

    now = datetime.now(UTC)
    manila_today = _manila_today(now)

    plan: MembershipPlan | None = None
    plan_price = Decimal("0.00")
    if payload.membership_plan_id is not None:
        plan = await db.scalar(
            select(MembershipPlan).where(
                MembershipPlan.id == payload.membership_plan_id,
                MembershipPlan.is_active.is_(True),
            )
        )
        if plan is None:
            raise AppError(
                status_code=404,
                code="PLAN_NOT_FOUND",
                message="Selected membership plan was not found or is inactive.",
            )
        plan_price = plan.price_php

    deducted_items: list[tuple[Product, BranchInventory, int]] = []
    items_subtotal = Decimal("0.00")
    if payload.items:
        deducted_items, items_subtotal = await _lock_and_deduct_inventory(
            db,
            branch_id=branch.id,
            branch_name=branch.name,
            items=payload.items,
            now=now,
        )

    subtotal_php = (plan_price + items_subtotal).quantize(Decimal("0.01"))
    discount_php = payload.discount_amount_php.quantize(Decimal("0.01"))
    if discount_php > subtotal_php:
        raise AppError(
            status_code=400,
            code="INVALID_DISCOUNT",
            message="Discount amount cannot exceed transaction subtotal.",
            details={"subtotal_php": str(subtotal_php), "discount_amount_php": str(discount_php)},
        )

    total_amount_php = (subtotal_php - discount_php).quantize(Decimal("0.01"))
    cash_tendered = (
        payload.cash_tendered_php.quantize(Decimal("0.01"))
        if payload.cash_tendered_php is not None
        else total_amount_php
    )
    if payload.payment_method == PaymentMethod.CASH and cash_tendered < total_amount_php:
        raise AppError(
            status_code=400,
            code="INSUFFICIENT_CASH",
            message="Cash tendered is less than the net amount due.",
            details={
                "total_amount_php": str(total_amount_php),
                "cash_tendered_php": str(cash_tendered),
            },
        )
    change_due = max(Decimal("0.00"), (cash_tendered - total_amount_php)).quantize(Decimal("0.01"))

    requires_approval = (
        discount_php > POS_DISCOUNT_APPROVAL_THRESHOLD
        and current_user.role == UserRole.FRONT_DESK
    )
    payment_status = PaymentStatus.PENDING if requires_approval else PaymentStatus.PAID

    created_membership: Membership | None = None
    walk_in_qr_token: str | None = None
    if plan is not None:
        if plan.is_walk_in:
            end_date = manila_today
            mem_status = MembershipStatus.PENDING if requires_approval else MembershipStatus.ACTIVE
            created_membership = Membership(
                user_id=customer_user.id if customer_user else None,
                plan_id=plan.id,
                home_branch_id=branch.id,
                client_name=payload.client_name
                or (customer_user.full_name if customer_user else "Walk-In Guest"),
                client_contact=payload.client_contact
                or (customer_user.phone if customer_user else None),
                start_date=manila_today,
                end_date=end_date,
                status=mem_status,
                is_inside=False,
            )
            db.add(created_membership)
            await db.flush()
            if not requires_approval:
                qr_exp = manila_end_of_day_utc(now)
                walk_in_qr_token = build_signed_qr_token(created_membership.id, qr_exp)
                created_membership.current_qr_token = hash_token(walk_in_qr_token)
                created_membership.qr_expires_at = qr_exp
        else:
            existing_active: Membership | None = None
            if customer_user is not None:
                existing_active = (
                    await db.execute(
                        select(Membership)
                        .where(
                            Membership.user_id == customer_user.id,
                            Membership.status == MembershipStatus.ACTIVE,
                            Membership.end_date >= manila_today,
                        )
                        .order_by(Membership.end_date.desc())
                        .with_for_update()
                    )
                ).scalars().first()

            if existing_active is not None and not requires_approval:
                end_date = existing_active.end_date + timedelta(days=plan.duration_days)
                existing_active.status = MembershipStatus.EXPIRED
                is_inside = existing_active.is_inside
                current_branch_id = existing_active.current_branch_id
                existing_active.is_inside = False
                existing_active.current_branch_id = None
            else:
                end_date = manila_today + timedelta(days=plan.duration_days)
                is_inside = False
                current_branch_id = None

            created_membership = Membership(
                user_id=customer_user.id if customer_user else None,
                plan_id=plan.id,
                home_branch_id=branch.id,
                client_name=None if customer_user else (payload.client_name or "Counter Member"),
                client_contact=None if customer_user else payload.client_contact,
                start_date=manila_today,
                end_date=end_date,
                status=MembershipStatus.PENDING if requires_approval else MembershipStatus.ACTIVE,
                is_inside=is_inside,
                current_branch_id=current_branch_id,
            )
            db.add(created_membership)
            await db.flush()

    created_order: Order | None = None
    item_details: list[OrderItemDetail] = []
    if deducted_items:
        order_code = f"POS-{branch.code}-{uuid4().hex[:6].upper()}"
        order_total = (
            total_amount_php if created_membership is None else items_subtotal
        )
        created_order = Order(
            order_code=order_code,
            branch_id=branch.id,
            customer_id=customer_user.id if customer_user else None,
            processed_by=current_user.id,
            order_type=OrderType.POS_COUNTER,
            total_amount_php=order_total,
            order_status=OrderStatus.PENDING if requires_approval else OrderStatus.COMPLETED,
        )
        db.add(created_order)
        await db.flush()

        for product, _, qty in deducted_items:
            line_sub = (product.price_php * qty).quantize(Decimal("0.01"))
            db.add(
                OrderItem(
                    order_id=created_order.id,
                    product_id=product.id,
                    quantity=qty,
                    unit_price_php=product.price_php,
                    subtotal_php=line_sub,
                )
            )
            item_details.append(
                OrderItemDetail(
                    product_id=product.id,
                    sku=product.sku,
                    product_name=product.name,
                    variant_label=product.variant_label,
                    category=product.category,
                    quantity=qty,
                    unit_price_php=product.price_php,
                    subtotal_php=line_sub,
                )
            )

    if created_membership is not None and created_order is not None:
        ref_type = PaymentRefType.POS_BUNDLE
        ref_id = created_order.id
    elif created_order is not None:
        ref_type = PaymentRefType.ORDER
        ref_id = created_order.id
    else:
        assert created_membership is not None
        ref_type = PaymentRefType.MEMBERSHIP
        ref_id = created_membership.id

    receipt_number = f"RCP-IP-{manila_today.year}-{uuid4().hex[:8].upper()}"
    payment = Payment(
        receipt_number=receipt_number,
        branch_id=branch.id,
        user_id=customer_user.id if customer_user else None,
        reference_type=ref_type,
        reference_id=ref_id,
        amount_php=total_amount_php,
        discount_amount_php=discount_php,
        discount_reason=payload.discount_reason,
        approved_by=None if requires_approval else current_user.id,
        payment_method=payload.payment_method,
        gateway_ref=f"POS-{payload.payment_method.value.upper()}-{uuid4().hex[:8].upper()}",
        status=payment_status,
        paid_at=None if requires_approval else now,
    )
    db.add(payment)
    await db.flush()

    write_audit_log(
        db,
        actor_id=current_user.id,
        branch_id=branch.id,
        action="POS_CHECKOUT_RECORDED",
        target_table="payments",
        target_id=str(payment.id),
        old_value=None,
        new_value={
            "receipt_number": receipt_number,
            "reference_type": ref_type.value,
            "subtotal_php": str(subtotal_php),
            "discount_amount_php": str(discount_php),
            "total_amount_php": str(total_amount_php),
            "requires_manager_approval": requires_approval,
        },
        ip_address=ip_address,
    )

    await db.commit()
    return PosCheckoutResponse(
        payment_id=payment.id,
        receipt_number=receipt_number,
        order_id=created_order.id if created_order else None,
        order_code=created_order.order_code if created_order else None,
        membership_id=created_membership.id if created_membership else None,
        branch_id=branch.id,
        branch_name=branch.name,
        subtotal_php=subtotal_php,
        discount_amount_php=discount_php,
        total_amount_php=total_amount_php,
        cash_tendered_php=cash_tendered,
        change_due_php=change_due,
        payment_method=payload.payment_method,
        payment_status=payment_status,
        requires_manager_approval=requires_approval,
        walk_in_qr_token=walk_in_qr_token,
        items=item_details,
        membership_plan_name=plan.name if plan else None,
        created_at=now,
    )


def _serialize_inventory_item(
    inv: BranchInventory,
    branch_name: str,
    today: date,
) -> InventoryItemResponse:
    days_until_expiry: int | None = None
    is_expiring_soon = False
    if inv.nearest_expiry_date is not None:
        days_until_expiry = (inv.nearest_expiry_date - today).days
        is_expiring_soon = days_until_expiry <= EXPIRY_WARNING_DAYS

    return InventoryItemResponse(
        id=inv.id,
        branch_id=inv.branch_id,
        branch_name=branch_name,
        product_id=inv.product_id,
        sku=inv.product.sku,
        product_name=inv.product.name,
        category=inv.product.category,
        variant_label=inv.product.variant_label,
        price_php=inv.product.price_php,
        stock_qty=inv.stock_qty,
        low_stock_threshold=inv.low_stock_threshold,
        nearest_expiry_date=inv.nearest_expiry_date,
        days_until_expiry=days_until_expiry,
        is_low_stock=inv.stock_qty <= inv.low_stock_threshold,
        is_expiring_soon=is_expiring_soon,
        is_out_of_stock=inv.stock_qty == 0,
        updated_at=inv.updated_at,
    )


async def list_branch_inventory(
    db: AsyncSession,
    current_user: User,
    *,
    branch_id: UUID | None = None,
    category: ProductCategory | None = None,
    low_stock_only: bool = False,
    expiring_soon_only: bool = False,
    search: str | None = None,
) -> BranchInventoryResponse:
    scoped_branch_id = require_branch_scope(current_user, branch_id)
    if scoped_branch_id is None:
        branch = await db.scalar(
            select(Branch).where(Branch.is_active.is_(True)).order_by(Branch.code.asc())
        )
        if branch is None:
            raise AppError(
                status_code=404,
                code="BRANCH_NOT_FOUND",
                message="No active branches found.",
            )
    else:
        branch = await db.scalar(
            select(Branch).where(Branch.id == scoped_branch_id, Branch.is_active.is_(True))
        )
        if branch is None:
            raise AppError(
                status_code=404,
                code="BRANCH_NOT_FOUND",
                message="Selected branch was not found or is inactive.",
            )

    await sweep_expired_pending_orders(db, branch_id=branch.id, actor_id=current_user.id)

    stmt = (
        select(BranchInventory)
        .join(Product, Product.id == BranchInventory.product_id)
        .options(selectinload(BranchInventory.product))
        .where(
            BranchInventory.branch_id == branch.id,
            Product.is_active.is_(True),
        )
        .order_by(Product.category.asc(), Product.name.asc())
    )
    if category is not None:
        stmt = stmt.where(Product.category == category)
    if search and search.strip():
        pattern = f"%{_escape_ilike(search.strip())}%"
        stmt = stmt.where(
            or_(
                Product.name.ilike(pattern, escape="\\"),
                Product.sku.ilike(pattern, escape="\\"),
                Product.variant_label.ilike(pattern, escape="\\"),
            )
        )

    rows = (await db.execute(stmt)).scalars().all()
    today = _manila_today()
    all_items = [_serialize_inventory_item(inv, branch.name, today) for inv in rows]

    low_stock_count = sum(1 for item in all_items if item.is_low_stock)
    expiring_soon_count = sum(1 for item in all_items if item.is_expiring_soon)
    out_of_stock_count = sum(1 for item in all_items if item.is_out_of_stock)

    filtered = all_items
    if low_stock_only:
        filtered = [item for item in filtered if item.is_low_stock]
    if expiring_soon_only:
        filtered = [item for item in filtered if item.is_expiring_soon]

    return BranchInventoryResponse(
        branch_id=branch.id,
        branch_name=branch.name,
        total_skus=len(all_items),
        low_stock_count=low_stock_count,
        expiring_soon_count=expiring_soon_count,
        out_of_stock_count=out_of_stock_count,
        items=filtered,
    )


async def adjust_branch_inventory(
    db: AsyncSession,
    current_user: User,
    inventory_id: UUID,
    payload: InventoryAdjustRequest,
    *,
    ip_address: str | None = None,
) -> InventoryItemResponse:
    async with _sqlite_tx_guard(db):
        return await _adjust_branch_inventory_impl(
            db, current_user, inventory_id, payload, ip_address=ip_address
        )


async def _adjust_branch_inventory_impl(
    db: AsyncSession,
    current_user: User,
    inventory_id: UUID,
    payload: InventoryAdjustRequest,
    *,
    ip_address: str | None = None,
) -> InventoryItemResponse:
    inv = (
        await db.execute(
            select(BranchInventory)
            .options(selectinload(BranchInventory.product))
            .where(BranchInventory.id == inventory_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if inv is None:
        raise AppError(
            status_code=404,
            code="INVENTORY_NOT_FOUND",
            message="Branch inventory record was not found.",
        )

    require_branch_scope(current_user, inv.branch_id)
    branch_name = (
        await db.scalar(select(Branch.name).where(Branch.id == inv.branch_id))
        or "IronPulse Branch"
    )

    new_qty = inv.stock_qty + payload.delta_qty
    if new_qty < 0:
        raise AppError(
            status_code=400,
            code="NEGATIVE_STOCK_FORBIDDEN",
            message="Stock adjustment cannot result in negative inventory quantity.",
            details={"current_qty": inv.stock_qty, "delta_qty": payload.delta_qty},
        )

    old_snapshot = {
        "stock_qty": inv.stock_qty,
        "low_stock_threshold": inv.low_stock_threshold,
        "nearest_expiry_date": (
            inv.nearest_expiry_date.isoformat() if inv.nearest_expiry_date else None
        ),
    }

    was_above_threshold = inv.stock_qty > inv.low_stock_threshold
    inv.stock_qty = new_qty
    if payload.low_stock_threshold is not None:
        inv.low_stock_threshold = payload.low_stock_threshold
    if payload.clear_expiry_date:
        inv.nearest_expiry_date = None
    elif payload.nearest_expiry_date is not None:
        inv.nearest_expiry_date = payload.nearest_expiry_date

    now = datetime.now(UTC)
    if (was_above_threshold or payload.delta_qty < 0) and inv.stock_qty <= inv.low_stock_threshold:
        await _notify_branch_low_stock(
            db,
            branch_id=inv.branch_id,
            branch_name=branch_name,
            low_items=[(inv.product, inv)],
            now=now,
        )

    write_audit_log(
        db,
        actor_id=current_user.id,
        branch_id=inv.branch_id,
        action="INVENTORY_ADJUSTED",
        target_table="branch_inventory",
        target_id=str(inv.id),
        old_value=old_snapshot,
        new_value={
            "stock_qty": inv.stock_qty,
            "low_stock_threshold": inv.low_stock_threshold,
            "nearest_expiry_date": (
                inv.nearest_expiry_date.isoformat() if inv.nearest_expiry_date else None
            ),
            "delta_qty": payload.delta_qty,
            "reason": payload.reason,
        },
        ip_address=ip_address,
    )

    await db.commit()
    await db.refresh(inv)
    return _serialize_inventory_item(inv, branch_name, _manila_today(now))
