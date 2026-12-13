from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

from app.models.enums import (
    OrderStatus,
    OrderType,
    PaymentMethod,
    PaymentStatus,
    ProductCategory,
)


class OrderItemInput(BaseModel):
    product_id: UUID
    quantity: int = Field(ge=1, le=50)


class OrderCreateRequest(BaseModel):
    branch_id: UUID
    payment_method: Literal[
        PaymentMethod.GCASH,
        PaymentMethod.MAYA,
        PaymentMethod.CARD,
        PaymentMethod.CASH,
    ]
    items: list[OrderItemInput] = Field(min_length=1, max_length=25)


class OrderItemDetail(BaseModel):
    product_id: UUID
    sku: str
    product_name: str
    variant_label: str | None
    category: ProductCategory
    quantity: int
    unit_price_php: Decimal
    subtotal_php: Decimal


class OrderSummary(BaseModel):
    id: UUID
    order_code: str
    branch_id: UUID
    branch_code: str
    branch_name: str
    customer_id: UUID | None
    customer_name: str | None
    processed_by: UUID | None
    order_type: OrderType
    order_status: OrderStatus
    total_amount_php: Decimal
    expires_at: datetime | None
    created_at: datetime
    payment_id: UUID | None
    receipt_number: str | None
    payment_method: PaymentMethod | None
    payment_status: PaymentStatus | None
    checkout_token: str | None
    items: list[OrderItemDetail]


class OrderStatusUpdateRequest(BaseModel):
    status: Literal[
        OrderStatus.PAID,
        OrderStatus.PREPARING,
        OrderStatus.READY_FOR_PICKUP,
        OrderStatus.COMPLETED,
    ]


class SweepExpiredResponse(BaseModel):
    swept_count: int
    restored_units: int


class PosCheckoutRequest(BaseModel):
    branch_id: UUID | None = None
    customer_id: UUID | None = None
    client_name: str | None = Field(default=None, max_length=120)
    client_contact: str | None = Field(default=None, max_length=32)
    membership_plan_id: UUID | None = None
    items: list[OrderItemInput] = Field(default_factory=list, max_length=25)
    payment_method: Literal[
        PaymentMethod.CASH,
        PaymentMethod.GCASH,
        PaymentMethod.MAYA,
        PaymentMethod.CARD,
    ] = PaymentMethod.CASH
    cash_tendered_php: Decimal | None = Field(default=None, ge=0)
    discount_amount_php: Decimal = Field(default=Decimal("0.00"), ge=0)
    discount_reason: str | None = Field(default=None, max_length=300)

    @field_validator("client_name", "client_contact", "discount_reason")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def validate_basket_and_discount(self) -> "PosCheckoutRequest":
        if self.membership_plan_id is None and not self.items:
            raise ValueError("Select at least one product or membership plan for POS checkout.")
        if self.discount_amount_php > Decimal("0.00") and not self.discount_reason:
            raise ValueError("discount_reason is required whenever a discount is applied.")
        return self


class PosCheckoutResponse(BaseModel):
    payment_id: UUID
    receipt_number: str
    order_id: UUID | None
    order_code: str | None
    membership_id: UUID | None
    branch_id: UUID
    branch_name: str
    subtotal_php: Decimal
    discount_amount_php: Decimal
    total_amount_php: Decimal
    cash_tendered_php: Decimal
    change_due_php: Decimal
    payment_method: PaymentMethod
    payment_status: PaymentStatus
    requires_manager_approval: bool
    walk_in_qr_token: str | None
    items: list[OrderItemDetail]
    membership_plan_name: str | None
    created_at: datetime


class InventoryItemResponse(BaseModel):
    id: UUID
    branch_id: UUID
    branch_name: str
    product_id: UUID
    sku: str
    product_name: str
    category: ProductCategory
    variant_label: str | None
    price_php: Decimal
    stock_qty: int
    low_stock_threshold: int
    nearest_expiry_date: date | None
    days_until_expiry: int | None
    is_low_stock: bool
    is_expiring_soon: bool
    is_out_of_stock: bool
    updated_at: datetime


class BranchInventoryResponse(BaseModel):
    branch_id: UUID
    branch_name: str
    total_skus: int
    low_stock_count: int
    expiring_soon_count: int
    out_of_stock_count: int
    items: list[InventoryItemResponse]


class InventoryAdjustRequest(BaseModel):
    delta_qty: int = 0
    low_stock_threshold: int | None = Field(default=None, ge=0)
    nearest_expiry_date: date | None = None
    clear_expiry_date: bool = False
    reason: str = Field(min_length=3, max_length=500)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Adjustment reason must be at least 3 non-whitespace characters.")
        return cleaned
