from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import require_roles
from app.db.session import get_db
from app.models.core import User
from app.models.enums import UserRole
from app.schemas.payments import (
    DigitalReceiptResponse,
    PaymentApprovalDecisionRequest,
    PaymentApprovalItem,
    SimulatePaymentWebhookRequest,
    SimulatePaymentWebhookResponse,
)
from app.services.payment_service import (
    decide_payment_approval,
    get_payment_receipt,
    list_pending_payment_approvals,
    process_simulated_webhook,
)

router = APIRouter(prefix="/payments", tags=["Payments & Receipts"])


@router.post("/webhook/simulate", response_model=SimulatePaymentWebhookResponse)
async def simulate_payment_webhook(
    payload: SimulatePaymentWebhookRequest,
    request: Request,
    current_user: User = Depends(
        require_roles(UserRole.CUSTOMER, UserRole.SUPER_ADMIN)
    ),
    db: AsyncSession = Depends(get_db),
) -> SimulatePaymentWebhookResponse:
    ip_address = request.client.host if request.client else None
    return await process_simulated_webhook(
        db,
        current_user,
        payload,
        ip_address=ip_address,
    )


@router.get("/approvals", response_model=list[PaymentApprovalItem])
async def get_pending_approvals(
    branch_id: UUID | None = Query(default=None),
    current_user: User = Depends(
        require_roles(UserRole.BRANCH_MANAGER, UserRole.SUPER_ADMIN)
    ),
    db: AsyncSession = Depends(get_db),
) -> list[PaymentApprovalItem]:
    return await list_pending_payment_approvals(db, current_user, branch_id=branch_id)


@router.get("/{payment_id}/receipt", response_model=DigitalReceiptResponse)
async def get_receipt(
    payment_id: UUID,
    current_user: User = Depends(
        require_roles(
            UserRole.CUSTOMER,
            UserRole.FRONT_DESK,
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
        )
    ),
    db: AsyncSession = Depends(get_db),
) -> DigitalReceiptResponse:
    return await get_payment_receipt(db, current_user, payment_id)


@router.patch("/{payment_id}/approve", response_model=PaymentApprovalItem)
async def approve_or_reject_payment(
    payment_id: UUID,
    payload: PaymentApprovalDecisionRequest,
    request: Request,
    current_user: User = Depends(
        require_roles(UserRole.BRANCH_MANAGER, UserRole.SUPER_ADMIN)
    ),
    db: AsyncSession = Depends(get_db),
) -> PaymentApprovalItem:
    ip_address = request.client.host if request.client else None
    return await decide_payment_approval(
        db,
        current_user,
        payment_id,
        payload,
        ip_address=ip_address,
    )
