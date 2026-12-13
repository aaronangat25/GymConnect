from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.enums import (
    AccessScope,
    MembershipStatus,
    PaymentMethod,
    PaymentRefType,
    PaymentStatus,
)


class SimulatePaymentWebhookRequest(BaseModel):
    payment_id: UUID
    outcome: Literal["paid", "failed"]
    signature: str = Field(min_length=16)
    gateway_ref: str | None = Field(default=None, max_length=80)


class SimulatePaymentWebhookResponse(BaseModel):
    payment_id: UUID
    receipt_number: str
    status: PaymentStatus
    gateway_ref: str | None
    paid_at: datetime | None
    reference_type: PaymentRefType
    reference_id: UUID
    membership_status: MembershipStatus | None = None
    membership_start_date: date | None = None
    membership_end_date: date | None = None
    already_processed: bool = False


class ReceiptBranchInfo(BaseModel):
    id: UUID
    code: str
    name: str
    address: str
    phone: str
    email: str


class ReceiptCustomerInfo(BaseModel):
    id: UUID
    full_name: str
    email: str
    phone: str | None


class ReceiptLineItem(BaseModel):
    description: str
    quantity: int
    unit_price_php: Decimal
    subtotal_php: Decimal


class ReceiptMembershipInfo(BaseModel):
    membership_id: UUID
    plan_code: str
    plan_name: str
    access_scope: AccessScope
    start_date: date
    end_date: date
    status: MembershipStatus


class DigitalReceiptResponse(BaseModel):
    payment_id: UUID
    receipt_number: str
    status: PaymentStatus
    payment_method: PaymentMethod
    gateway_ref: str | None
    paid_at: datetime | None
    created_at: datetime
    currency: str = "PHP"
    timezone: str = "Asia/Manila"
    branch: ReceiptBranchInfo
    customer: ReceiptCustomerInfo | None
    reference_type: PaymentRefType
    reference_id: UUID
    line_items: list[ReceiptLineItem]
    subtotal_php: Decimal
    discount_amount_php: Decimal
    discount_reason: str | None
    total_paid_php: Decimal
    membership_details: ReceiptMembershipInfo | None = None


class PaymentApprovalItem(BaseModel):
    payment_id: UUID
    receipt_number: str
    branch_id: UUID
    branch_name: str
    customer_name: str | None
    reference_type: PaymentRefType
    amount_php: Decimal
    discount_amount_php: Decimal
    discount_reason: str | None
    payment_method: PaymentMethod
    status: PaymentStatus
    created_at: datetime


class PaymentApprovalDecisionRequest(BaseModel):
    action: Literal["approve", "reject"]
    note: str | None = Field(default=None, max_length=300)
