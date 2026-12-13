from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

from app.models.enums import (
    AccessScope,
    EntryMethod,
    FreezeStatus,
    MembershipStatus,
    PaymentMethod,
    PaymentRefType,
    PaymentStatus,
    ScanResult,
)


class MembershipFreezeResponse(BaseModel):
    id: UUID
    membership_id: UUID
    requested_by: UUID
    approved_by: UUID | None
    start_date: date
    end_date: date
    freeze_days: int
    reason: str
    status: FreezeStatus
    created_at: datetime


class MembershipSummary(BaseModel):
    id: UUID
    user_id: UUID | None
    plan_id: UUID
    plan_code: str
    plan_name: str
    access_scope: AccessScope
    is_walk_in: bool
    duration_days: int
    price_php: Decimal
    home_branch_id: UUID
    home_branch_code: str
    home_branch_name: str
    start_date: date
    end_date: date
    status: MembershipStatus
    days_remaining: int
    is_inside: bool
    current_branch_id: UUID | None
    current_branch_name: str | None
    active_freeze: MembershipFreezeResponse | None
    created_at: datetime


class AttendanceHistoryItem(BaseModel):
    id: UUID
    branch_id: UUID
    branch_name: str
    entry_method: EntryMethod
    scan_result: ScanResult
    deny_reason: str | None
    scanned_at: datetime


class PaymentHistoryItem(BaseModel):
    id: UUID
    receipt_number: str
    branch_id: UUID
    branch_name: str
    reference_type: PaymentRefType
    reference_id: UUID
    amount_php: Decimal
    discount_amount_php: Decimal
    payment_method: PaymentMethod
    gateway_ref: str | None
    status: PaymentStatus
    paid_at: datetime | None
    created_at: datetime


class MemberPortalResponse(BaseModel):
    current_membership: MembershipSummary | None
    memberships: list[MembershipSummary]
    freezes: list[MembershipFreezeResponse]
    attendance_history: list[AttendanceHistoryItem]
    payment_history: list[PaymentHistoryItem]


class SubscribeRequest(BaseModel):
    plan_id: UUID
    home_branch_id: UUID
    payment_method: Literal[
        PaymentMethod.GCASH,
        PaymentMethod.MAYA,
        PaymentMethod.CARD,
    ]


class SubscribeResponse(BaseModel):
    membership_id: UUID
    payment_id: UUID
    receipt_number: str
    amount_php: Decimal
    payment_method: PaymentMethod
    membership_status: MembershipStatus
    payment_status: PaymentStatus
    checkout_token: str
    simulated_checkout_url: str


class FreezeCreateRequest(BaseModel):
    start_date: date
    end_date: date
    reason: str = Field(min_length=3, max_length=500)

    @field_validator("reason")
    @classmethod
    def validate_reason(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Freeze reason must be at least 3 non-whitespace characters.")
        return cleaned

    @model_validator(mode="after")
    def validate_date_range(self) -> "FreezeCreateRequest":
        if self.start_date < date.today():
            raise ValueError("Freeze start_date cannot be in the past.")
        if self.end_date < self.start_date:
            raise ValueError("Freeze end_date must be on or after start_date.")
        freeze_days = (self.end_date - self.start_date).days + 1
        if freeze_days > 90:
            raise ValueError("Freeze duration cannot exceed 90 days.")
        return self


class FreezeDecisionRequest(BaseModel):
    status: Literal[
        FreezeStatus.APPROVED,
        FreezeStatus.REJECTED,
        FreezeStatus.COMPLETED,
    ]


class FreezeListItem(MembershipFreezeResponse):
    member_name: str | None
    member_email: str | None
    home_branch_id: UUID
    home_branch_name: str
    plan_name: str


class MemberLookupItem(BaseModel):
    user_id: UUID | None
    full_name: str
    email: str | None
    phone: str | None
    membership_id: UUID
    plan_name: str
    access_scope: AccessScope
    home_branch_id: UUID
    home_branch_name: str
    status: MembershipStatus
    start_date: date
    end_date: date
    days_remaining: int
    is_inside: bool


class PaginatedMemberLookupResponse(BaseModel):
    items: list[MemberLookupItem]
    total: int
    page: int
    page_size: int


class WalkInCreateRequest(BaseModel):
    client_name: str = Field(min_length=2, max_length=120)
    client_contact: str | None = Field(default=None, max_length=32)
    branch_id: UUID | None = None
    cash_tendered_php: Decimal | None = Field(default=None, ge=0)

    @field_validator("client_name")
    @classmethod
    def clean_client_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Guest name must be at least 2 characters.")
        return cleaned

    @field_validator("client_contact")
    @classmethod
    def clean_client_contact(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class WalkInIssueResponse(BaseModel):
    membership_id: UUID
    payment_id: UUID
    receipt_number: str
    client_name: str
    client_contact: str | None
    branch_id: UUID
    branch_name: str
    plan_name: str
    amount_php: Decimal
    cash_tendered_php: Decimal
    change_due_php: Decimal
    qr_token: str
    qr_expires_at: datetime
    issued_at: datetime
