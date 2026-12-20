from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.core.dependencies import require_branch_scope
from app.core.errors import AppError
from app.core.security import verify_payment_webhook_signature
from app.models.commerce import Order, OrderItem, Payment, Product
from app.models.core import Branch, User
from app.models.enums import (
    MembershipStatus,
    OrderStatus,
    OrderType,
    PaymentMethod,
    PaymentRefType,
    PaymentStatus,
    UserRole,
)
from app.models.membership import Membership, MembershipPlan
from app.models.system import Notification
from app.schemas.payments import (
    DigitalReceiptResponse,
    PaymentApprovalDecisionRequest,
    PaymentApprovalItem,
    ReceiptBranchInfo,
    ReceiptCustomerInfo,
    ReceiptLineItem,
    ReceiptMembershipInfo,
    SimulatePaymentWebhookRequest,
    SimulatePaymentWebhookResponse,
)
from app.services.audit_service import write_audit_log
from app.services.commerce_service import (
    POS_DISCOUNT_APPROVAL_THRESHOLD,
    restore_order_inventory,
)


async def _activate_membership_from_payment(
    db: AsyncSession,
    membership: Membership,
    *,
    today: date,
) -> None:
    """Activate a pending membership, extending from any active non-expired membership."""
    existing_active: Membership | None = None
    if membership.user_id is not None:
        existing_active = (
            await db.execute(
                select(Membership)
                .where(
                    Membership.user_id == membership.user_id,
                    Membership.id != membership.id,
                    Membership.status == MembershipStatus.ACTIVE,
                    Membership.end_date >= today,
                )
                .order_by(Membership.end_date.desc())
                .with_for_update()
            )
        ).scalars().first()

    if existing_active is not None:
        membership.start_date = today
        membership.end_date = existing_active.end_date + timedelta(
            days=membership.plan.duration_days
        )
        membership.is_inside = existing_active.is_inside
        membership.current_branch_id = existing_active.current_branch_id
        existing_active.status = MembershipStatus.EXPIRED
        existing_active.is_inside = False
        existing_active.current_branch_id = None
    else:
        membership.start_date = today
        membership.end_date = (
            today
            if membership.plan.duration_days == 1
            else today + timedelta(days=membership.plan.duration_days)
        )

    membership.status = MembershipStatus.ACTIVE

    if membership.user_id is not None:
        member_user = await db.scalar(select(User).where(User.id == membership.user_id))
        if member_user is not None and member_user.branch_id is None:
            member_user.branch_id = membership.home_branch_id


async def process_simulated_webhook(
    db: AsyncSession,
    current_user: User,
    payload: SimulatePaymentWebhookRequest,
    *,
    ip_address: str | None = None,
) -> SimulatePaymentWebhookResponse:
    if not get_settings().demo_mode:
        raise AppError(
            status_code=403,
            code="DEMO_MODE_DISABLED",
            message="Simulated payment webhook is disabled outside DEMO_MODE.",
        )

    # Peek payment unlocked so we can enforce authorization, signature, and
    # consistent lock ordering (Order -> BranchInventory -> Payment).
    payment_peek = await db.scalar(
        select(Payment).where(Payment.id == payload.payment_id)
    )
    if payment_peek is None:
        raise AppError(
            status_code=404,
            code="PAYMENT_NOT_FOUND",
            message="Payment record was not found.",
        )

    if current_user.role == UserRole.CUSTOMER and payment_peek.user_id != current_user.id:
        raise AppError(
            status_code=403,
            code="FORBIDDEN_RESOURCE",
            message="You cannot trigger a payment webhook for another customer.",
        )

    if not verify_payment_webhook_signature(
        payment_peek.id,
        payment_peek.user_id,
        payment_peek.amount_php,
        payload.signature,
    ):
        raise AppError(
            status_code=403,
            code="INVALID_WEBHOOK_SIGNATURE",
            message="Payment webhook HMAC signature verification failed.",
        )

    if payment_peek.payment_method == PaymentMethod.CASH:
        raise AppError(
            status_code=400,
            code="INVALID_PAYMENT_METHOD",
            message="Cash payments cannot be settled through the online payment webhook.",
        )

    if (
        payment_peek.discount_amount_php > POS_DISCOUNT_APPROVAL_THRESHOLD
        and payment_peek.approved_by is None
    ):
        raise AppError(
            status_code=403,
            code="MANAGER_APPROVAL_REQUIRED",
            message=(
                "Manager approval is required before settling a payment with a "
                "discount exceeding ₱200."
            ),
        )

    linked_order: Order | None = None
    restored_inventory = False
    if payment_peek.reference_type in {PaymentRefType.ORDER, PaymentRefType.POS_BUNDLE}:
        linked_order = (
            await db.execute(
                select(Order)
                .where(Order.id == payment_peek.reference_id)
                .with_for_update()
            )
        ).scalar_one_or_none()
        if payload.outcome == "failed" and linked_order is not None:
            current_pay_status = await db.scalar(
                select(Payment.status).where(Payment.id == payload.payment_id)
            )
            if (
                current_pay_status == PaymentStatus.PENDING
                and linked_order.order_status == OrderStatus.PENDING
            ):
                await restore_order_inventory(db, linked_order)
                restored_inventory = True

    payment = (
        await db.execute(
            select(Payment)
            .where(Payment.id == payload.payment_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if payment is None:
        if restored_inventory:
            await db.rollback()
        raise AppError(
            status_code=404,
            code="PAYMENT_NOT_FOUND",
            message="Payment record was not found.",
        )

    if payment.payment_method == PaymentMethod.CASH:
        if restored_inventory:
            await db.rollback()
        raise AppError(
            status_code=400,
            code="INVALID_PAYMENT_METHOD",
            message="Cash payments cannot be settled through the online payment webhook.",
        )

    if (
        payment.discount_amount_php > POS_DISCOUNT_APPROVAL_THRESHOLD
        and payment.approved_by is None
    ):
        if restored_inventory:
            await db.rollback()
        raise AppError(
            status_code=403,
            code="MANAGER_APPROVAL_REQUIRED",
            message=(
                "Manager approval is required before settling a payment with a "
                "discount exceeding ₱200."
            ),
        )

    if payment.status == PaymentStatus.PAID:
        if restored_inventory:
            await db.rollback()
        if payload.outcome == "paid":
            existing_membership: Membership | None = None
            if payment.reference_type == PaymentRefType.MEMBERSHIP:
                existing_membership = await db.scalar(
                    select(Membership).where(Membership.id == payment.reference_id)
                )
            return SimulatePaymentWebhookResponse(
                payment_id=payment.id,
                receipt_number=payment.receipt_number,
                status=payment.status,
                gateway_ref=payment.gateway_ref,
                paid_at=payment.paid_at,
                reference_type=payment.reference_type,
                reference_id=payment.reference_id,
                membership_status=existing_membership.status if existing_membership else None,
                membership_start_date=(
                    existing_membership.start_date if existing_membership else None
                ),
                membership_end_date=(
                    existing_membership.end_date if existing_membership else None
                ),
                already_processed=True,
            )
        raise AppError(
            status_code=409,
            code="PAYMENT_ALREADY_FINALIZED",
            message="A paid payment cannot be marked as failed.",
        )

    if payment.status in {PaymentStatus.FAILED, PaymentStatus.REFUNDED}:
        if restored_inventory:
            await db.rollback()
        raise AppError(
            status_code=409,
            code="PAYMENT_ALREADY_FINALIZED",
            message=f"Payment is already finalized with status '{payment.status.value}'.",
        )

    now = datetime.now(UTC)
    today = date.today()
    activated_membership: Membership | None = None

    if payload.outcome == "failed":
        payment.status = PaymentStatus.FAILED
        payment.gateway_ref = (
            payload.gateway_ref
            or f"SIM-{payment.payment_method.value.upper()}-FAIL-{uuid4().hex[:8].upper()}"
        )
        if payment.reference_type == PaymentRefType.MEMBERSHIP:
            membership = (
                await db.execute(
                    select(Membership)
                    .where(Membership.id == payment.reference_id)
                    .with_for_update()
                )
            ).scalar_one_or_none()
            if membership is not None and membership.status == MembershipStatus.PENDING:
                membership.status = MembershipStatus.CANCELLED
            activated_membership = membership
        elif (
            payment.reference_type in {PaymentRefType.ORDER, PaymentRefType.POS_BUNDLE}
            and linked_order is not None
            and linked_order.order_status == OrderStatus.PENDING
        ):
            linked_order.order_status = OrderStatus.CANCELLED

        if payment.user_id is not None:
            db.add(
                Notification(
                    user_id=payment.user_id,
                    branch_id=payment.branch_id,
                    channel="in_app",
                    type="payment_failed",
                    title=f"Payment Failed — {payment.receipt_number}",
                    body=(
                        f"Your {payment.payment_method.value.upper()} checkout could not be "
                        "completed. Please retry from your Member Portal."
                    ),
                    sent_at=now,
                )
            )

        write_audit_log(
            db,
            actor_id=current_user.id,
            branch_id=payment.branch_id,
            action="PAYMENT_WEBHOOK_FAILED",
            target_table="payments",
            target_id=str(payment.id),
            old_value={"status": PaymentStatus.PENDING.value},
            new_value={
                "status": payment.status.value,
                "gateway_ref": payment.gateway_ref,
            },
            ip_address=ip_address,
        )
    else:
        payment.status = PaymentStatus.PAID
        payment.paid_at = now
        payment.gateway_ref = (
            payload.gateway_ref
            or f"SIM-{payment.payment_method.value.upper()}-{uuid4().hex[:8].upper()}"
        )

        if payment.reference_type == PaymentRefType.MEMBERSHIP:
            membership = (
                await db.execute(
                    select(Membership)
                    .options(selectinload(Membership.plan))
                    .where(Membership.id == payment.reference_id)
                    .with_for_update()
                )
            ).scalar_one_or_none()
            if membership is None:
                raise AppError(
                    status_code=404,
                    code="MEMBERSHIP_NOT_FOUND",
                    message="Referenced membership for payment was not found.",
                )

            await _activate_membership_from_payment(db, membership, today=today)
            activated_membership = membership

            if payment.user_id is not None:
                db.add(
                    Notification(
                        user_id=payment.user_id,
                        branch_id=payment.branch_id,
                        channel="in_app",
                        type="payment_receipt",
                        title=f"Membership Active — {payment.receipt_number}",
                        body=(
                            f"{membership.plan.name} is active through {membership.end_date}. "
                            "Your 60-second QR pass is now unlocked."
                        ),
                        sent_at=now,
                    )
                )
        elif (
            payment.reference_type == PaymentRefType.ORDER
            and linked_order is not None
            and linked_order.order_status == OrderStatus.PENDING
        ):
            linked_order.order_status = OrderStatus.PAID
            linked_order.expires_at = None
            if payment.user_id is not None:
                db.add(
                    Notification(
                        user_id=payment.user_id,
                        branch_id=payment.branch_id,
                        channel="in_app",
                        type="order_paid",
                        title=f"Order Paid & Confirmed — {linked_order.order_code}",
                        body=(
                            f"Payment {payment.receipt_number} confirmed. "
                            "Branch inventory staff are preparing your pickup order."
                        ),
                        sent_at=now,
                    )
                )

        write_audit_log(
            db,
            actor_id=current_user.id,
            branch_id=payment.branch_id,
            action="PAYMENT_WEBHOOK_PAID",
            target_table="payments",
            target_id=str(payment.id),
            old_value={"status": PaymentStatus.PENDING.value},
            new_value={
                "status": payment.status.value,
                "gateway_ref": payment.gateway_ref,
                "amount_php": str(payment.amount_php),
                "reference_type": payment.reference_type.value,
                "reference_id": str(payment.reference_id),
            },
            ip_address=ip_address,
        )

    await db.commit()
    return SimulatePaymentWebhookResponse(
        payment_id=payment.id,
        receipt_number=payment.receipt_number,
        status=payment.status,
        gateway_ref=payment.gateway_ref,
        paid_at=payment.paid_at,
        reference_type=payment.reference_type,
        reference_id=payment.reference_id,
        membership_status=activated_membership.status if activated_membership else None,
        membership_start_date=(
            activated_membership.start_date if activated_membership else None
        ),
        membership_end_date=(
            activated_membership.end_date if activated_membership else None
        ),
        already_processed=False,
    )


async def get_payment_receipt(
    db: AsyncSession,
    current_user: User,
    payment_id: UUID,
) -> DigitalReceiptResponse:
    row = (
        await db.execute(
            select(Payment, Branch, User)
            .join(Branch, Branch.id == Payment.branch_id)
            .outerjoin(User, User.id == Payment.user_id)
            .where(Payment.id == payment_id)
        )
    ).first()
    if row is None:
        raise AppError(
            status_code=404,
            code="PAYMENT_NOT_FOUND",
            message="Payment receipt was not found.",
        )

    payment, branch, customer = row
    if current_user.role == UserRole.CUSTOMER:
        if payment.user_id != current_user.id:
            raise AppError(
                status_code=403,
                code="FORBIDDEN_RESOURCE",
                message="You can only view your own payment receipts.",
            )
    else:
        require_branch_scope(current_user, payment.branch_id)

    line_items: list[ReceiptLineItem] = []
    membership_details: ReceiptMembershipInfo | None = None

    if payment.reference_type == PaymentRefType.MEMBERSHIP:
        mem_row = (
            await db.execute(
                select(Membership, MembershipPlan)
                .join(MembershipPlan, MembershipPlan.id == Membership.plan_id)
                .where(Membership.id == payment.reference_id)
            )
        ).first()
        if mem_row is not None:
            membership, plan = mem_row
            line_items.append(
                ReceiptLineItem(
                    description=f"{plan.name} ({plan.duration_days} days)",
                    quantity=1,
                    unit_price_php=plan.price_php,
                    subtotal_php=plan.price_php,
                )
            )
            membership_details = ReceiptMembershipInfo(
                membership_id=membership.id,
                plan_code=plan.code,
                plan_name=plan.name,
                access_scope=plan.access_scope,
                start_date=membership.start_date,
                end_date=membership.end_date,
                status=membership.status,
            )
    elif payment.reference_type in {PaymentRefType.ORDER, PaymentRefType.POS_BUNDLE}:
        order_rows = (
            await db.execute(
                select(OrderItem, Product)
                .join(Product, Product.id == OrderItem.product_id)
                .where(OrderItem.order_id == payment.reference_id)
            )
        ).all()
        for item, product in order_rows:
            label = (
                f"{product.name} — {product.variant_label}"
                if product.variant_label
                else product.name
            )
            line_items.append(
                ReceiptLineItem(
                    description=label,
                    quantity=item.quantity,
                    unit_price_php=item.unit_price_php,
                    subtotal_php=item.subtotal_php,
                )
            )

    if not line_items:
        gross = payment.amount_php + payment.discount_amount_php
        line_items.append(
            ReceiptLineItem(
                description=f"IronPulse Counter Transaction ({payment.reference_type.value})",
                quantity=1,
                unit_price_php=gross,
                subtotal_php=gross,
            )
        )

    subtotal_php = sum((item.subtotal_php for item in line_items), Decimal("0.00"))
    return DigitalReceiptResponse(
        payment_id=payment.id,
        receipt_number=payment.receipt_number,
        status=payment.status,
        payment_method=payment.payment_method,
        gateway_ref=payment.gateway_ref,
        paid_at=payment.paid_at,
        created_at=payment.created_at,
        branch=ReceiptBranchInfo(
            id=branch.id,
            code=branch.code,
            name=branch.name,
            address=branch.address,
            phone=branch.phone,
            email=branch.email,
        ),
        customer=(
            ReceiptCustomerInfo(
                id=customer.id,
                full_name=customer.full_name,
                email=customer.email,
                phone=customer.phone,
            )
            if customer is not None
            else None
        ),
        reference_type=payment.reference_type,
        reference_id=payment.reference_id,
        line_items=line_items,
        subtotal_php=subtotal_php,
        discount_amount_php=payment.discount_amount_php,
        discount_reason=payment.discount_reason,
        total_paid_php=payment.amount_php,
        membership_details=membership_details,
    )


async def list_pending_payment_approvals(
    db: AsyncSession,
    current_user: User,
    *,
    branch_id: UUID | None = None,
) -> list[PaymentApprovalItem]:
    scoped_branch_id = require_branch_scope(current_user, branch_id)

    stmt = (
        select(Payment, Branch.name, User.full_name)
        .join(Branch, Branch.id == Payment.branch_id)
        .outerjoin(User, User.id == Payment.user_id)
        .where(
            Payment.approved_by.is_(None),
            Payment.status == PaymentStatus.PENDING,
            or_(
                Payment.discount_amount_php > 0,
                Payment.discount_reason.is_not(None),
            ),
        )
        .order_by(Payment.created_at.desc())
    )
    if scoped_branch_id is not None:
        stmt = stmt.where(Payment.branch_id == scoped_branch_id)

    rows = (await db.execute(stmt)).all()
    return [
        PaymentApprovalItem(
            payment_id=payment.id,
            receipt_number=payment.receipt_number,
            branch_id=payment.branch_id,
            branch_name=branch_name,
            customer_name=customer_name,
            reference_type=payment.reference_type,
            amount_php=payment.amount_php,
            discount_amount_php=payment.discount_amount_php,
            discount_reason=payment.discount_reason,
            payment_method=payment.payment_method,
            status=payment.status,
            created_at=payment.created_at,
        )
        for payment, branch_name, customer_name in rows
    ]


async def decide_payment_approval(
    db: AsyncSession,
    current_user: User,
    payment_id: UUID,
    payload: PaymentApprovalDecisionRequest,
    *,
    ip_address: str | None = None,
) -> PaymentApprovalItem:
    # Peek payment unlocked so we enforce branch scope and consistent lock ordering
    # (Order -> BranchInventory -> Payment).
    payment_peek = await db.scalar(select(Payment).where(Payment.id == payment_id))
    if payment_peek is None:
        raise AppError(
            status_code=404,
            code="PAYMENT_NOT_FOUND",
            message="Payment record was not found.",
        )

    require_branch_scope(current_user, payment_peek.branch_id)

    if payment_peek.discount_amount_php <= 0 and payment_peek.discount_reason is None:
        raise AppError(
            status_code=400,
            code="APPROVAL_NOT_REQUIRED",
            message="This payment does not have a pending discount or refund approval request.",
        )

    linked_order: Order | None = None
    restored_inventory = False
    if payment_peek.reference_type in {PaymentRefType.ORDER, PaymentRefType.POS_BUNDLE}:
        linked_order = (
            await db.execute(
                select(Order)
                .where(Order.id == payment_peek.reference_id)
                .with_for_update()
            )
        ).scalar_one_or_none()
        if payload.action == "reject" and linked_order is not None:
            current_pay_status = await db.scalar(
                select(Payment.status).where(Payment.id == payment_id)
            )
            if (
                current_pay_status == PaymentStatus.PENDING
                and linked_order.order_status == OrderStatus.PENDING
            ):
                await restore_order_inventory(db, linked_order)
                restored_inventory = True

    payment = (
        await db.execute(
            select(Payment)
            .where(Payment.id == payment_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if payment is None:
        if restored_inventory:
            await db.rollback()
        raise AppError(
            status_code=404,
            code="PAYMENT_NOT_FOUND",
            message="Payment record was not found.",
        )

    if payment.discount_amount_php <= 0 and payment.discount_reason is None:
        if restored_inventory:
            await db.rollback()
        raise AppError(
            status_code=400,
            code="APPROVAL_NOT_REQUIRED",
            message="This payment does not have a pending discount or refund approval request.",
        )

    old_value = {
        "status": payment.status.value,
        "approved_by": str(payment.approved_by) if payment.approved_by else None,
        "discount_amount_php": str(payment.discount_amount_php),
    }

    now = datetime.now(UTC)
    today = date.today()
    if payload.action == "approve":
        if payment.status == PaymentStatus.PAID:
            raise AppError(
                status_code=409,
                code="ALREADY_PAID",
                message="Payment is already paid and cannot be approved again.",
            )
        if payment.status != PaymentStatus.PENDING:
            raise AppError(
                status_code=409,
                code="PAYMENT_NOT_APPROVABLE",
                message=f"Cannot approve payment in '{payment.status.value}' status.",
            )
        payment.status = PaymentStatus.PAID
        payment.paid_at = now
        if payment.reference_type in {PaymentRefType.ORDER, PaymentRefType.POS_BUNDLE}:
            if linked_order is not None and linked_order.order_status == OrderStatus.PENDING:
                linked_order.order_status = (
                    OrderStatus.COMPLETED
                    if linked_order.order_type == OrderType.POS_COUNTER
                    else OrderStatus.PAID
                )
                linked_order.expires_at = None
        elif payment.reference_type == PaymentRefType.MEMBERSHIP:
            membership = (
                await db.execute(
                    select(Membership)
                    .options(selectinload(Membership.plan))
                    .where(Membership.id == payment.reference_id)
                    .with_for_update()
                )
            ).scalar_one_or_none()
            if membership is not None and membership.status == MembershipStatus.PENDING:
                await _activate_membership_from_payment(db, membership, today=today)
                if payment.user_id is not None:
                    db.add(
                        Notification(
                            user_id=payment.user_id,
                            branch_id=payment.branch_id,
                            channel="in_app",
                            type="payment_receipt",
                            title=f"Membership Active — {payment.receipt_number}",
                            body=(
                                f"{membership.plan.name} is active through "
                                f"{membership.end_date}. Your 60-second QR pass is now unlocked."
                            ),
                            sent_at=now,
                        )
                    )
        payment.approved_by = current_user.id
    else:
        if payment.status == PaymentStatus.PAID:
            if restored_inventory:
                await db.rollback()
            raise AppError(
                status_code=409,
                code="ALREADY_PAID",
                message="Already-paid payments cannot be rejected via discount approval.",
            )
        if payment.status != PaymentStatus.PENDING:
            if restored_inventory:
                await db.rollback()
            raise AppError(
                status_code=409,
                code="PAYMENT_NOT_APPROVABLE",
                message=f"Cannot reject payment in '{payment.status.value}' status.",
            )
        payment.status = PaymentStatus.FAILED
        if payment.reference_type in {PaymentRefType.ORDER, PaymentRefType.POS_BUNDLE}:
            if linked_order is not None and linked_order.order_status == OrderStatus.PENDING:
                linked_order.order_status = OrderStatus.CANCELLED
        elif payment.reference_type == PaymentRefType.MEMBERSHIP:
            membership = (
                await db.execute(
                    select(Membership)
                    .where(Membership.id == payment.reference_id)
                    .with_for_update()
                )
            ).scalar_one_or_none()
            if membership is not None and membership.status == MembershipStatus.PENDING:
                membership.status = MembershipStatus.CANCELLED
        payment.approved_by = current_user.id

    write_audit_log(
        db,
        actor_id=current_user.id,
        branch_id=payment.branch_id,
        action="PAYMENT_APPROVAL_UPDATED",
        target_table="payments",
        target_id=str(payment.id),
        old_value=old_value,
        new_value={
            "status": payment.status.value,
            "approved_by": str(current_user.id),
            "decision": payload.action,
            "note": payload.note,
        },
        ip_address=ip_address,
    )

    await db.commit()

    meta_row = (
        await db.execute(
            select(Branch.name, User.full_name)
            .select_from(Payment)
            .join(Branch, Branch.id == Payment.branch_id)
            .outerjoin(User, User.id == Payment.user_id)
            .where(Payment.id == payment.id)
        )
    ).one()
    branch_name, customer_name = meta_row

    return PaymentApprovalItem(
        payment_id=payment.id,
        receipt_number=payment.receipt_number,
        branch_id=payment.branch_id,
        branch_name=branch_name,
        customer_name=customer_name,
        reference_type=payment.reference_type,
        amount_php=payment.amount_php,
        discount_amount_php=payment.discount_amount_php,
        discount_reason=payment.discount_reason,
        payment_method=payment.payment_method,
        status=payment.status,
        created_at=payment.created_at,
    )
