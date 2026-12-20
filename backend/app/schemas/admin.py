from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.models.enums import (
    AccessScope,
    PaymentMethod,
    PaymentRefType,
    ProductCategory,
    UserRole,
    UserStatus,
)

StaffRole = Literal[
    "coach",
    "front_desk",
    "inventory_staff",
    "branch_manager",
    "super_admin",
]


class AnalyticsScope(BaseModel):
    branch_id: UUID | None
    branch_name: str
    date_from: date
    date_to: date
    timezone: str = "Asia/Manila"
    currency: str = "PHP"


class AnalyticsKpis(BaseModel):
    gross_revenue_php: Decimal
    membership_revenue_php: Decimal
    shop_pos_revenue_php: Decimal
    total_discounts_php: Decimal
    paid_transactions_count: int
    active_memberships_count: int
    frozen_memberships_count: int
    expired_memberships_count: int
    live_inside_count: int
    total_capacity: int
    occupancy_percent: int
    pending_approvals_count: int
    pending_freezes_count: int
    low_stock_alerts_count: int
    average_feedback_rating: float | None
    feedback_count: int


class RevenueByChannelItem(BaseModel):
    channel: PaymentRefType
    label: str
    amount_php: Decimal
    transactions_count: int


class RevenueByMethodItem(BaseModel):
    payment_method: PaymentMethod
    amount_php: Decimal
    transactions_count: int


class DailyRevenuePoint(BaseModel):
    date: date
    amount_php: Decimal
    transactions_count: int


class PeakHourPoint(BaseModel):
    hour: int
    label: str
    check_ins: int
    denies: int


class BranchOccupancyItem(BaseModel):
    branch_id: UUID
    branch_code: str
    branch_name: str
    inside_count: int
    max_capacity: int
    occupancy_percent: int
    revenue_php: Decimal
    active_memberships: int


class TopProductItem(BaseModel):
    product_id: UUID
    sku: str
    name: str
    category: ProductCategory
    units_sold: int
    revenue_php: Decimal


class AdminAnalyticsResponse(BaseModel):
    scope: AnalyticsScope
    kpis: AnalyticsKpis
    revenue_by_channel: list[RevenueByChannelItem]
    revenue_by_method: list[RevenueByMethodItem]
    daily_revenue: list[DailyRevenuePoint]
    peak_hours: list[PeakHourPoint]
    branch_occupancy: list[BranchOccupancyItem]
    top_products: list[TopProductItem]


class AuditLogItem(BaseModel):
    id: UUID
    actor_id: UUID | None
    actor_name: str | None
    actor_email: str | None
    actor_role: UserRole | None
    branch_id: UUID | None
    branch_name: str | None
    action: str
    target_table: str
    target_id: str
    old_value: dict[str, Any] | None
    new_value: dict[str, Any] | None
    ip_address: str | None
    created_at: datetime


class PaginatedAuditLogResponse(BaseModel):
    items: list[AuditLogItem]
    total: int
    page: int
    page_size: int


class AdminBranchItem(BaseModel):
    id: UUID
    code: str
    name: str
    slug: str
    address: str
    city: str
    latitude: float
    longitude: float
    phone: str
    email: str
    opening_hours: dict[str, Any]
    amenities: list[str]
    max_capacity: int
    is_active: bool
    inside_count: int
    staff_count: int
    coach_count: int
    created_at: datetime
    updated_at: datetime


class AdminBranchCreateRequest(BaseModel):
    code: str = Field(min_length=2, max_length=16)
    name: str = Field(min_length=2, max_length=120)
    slug: str = Field(min_length=2, max_length=80)
    address: str = Field(min_length=5, max_length=300)
    city: str = Field(min_length=2, max_length=80)
    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)
    phone: str = Field(min_length=5, max_length=32)
    email: EmailStr
    opening_hours: dict[str, Any] = Field(
        default_factory=lambda: {"daily": "06:00 - 22:00", "is_24_7": False}
    )
    amenities: list[str] = Field(default_factory=list)
    max_capacity: int = Field(gt=0, le=5000)
    is_active: bool = True

    @field_validator("code")
    @classmethod
    def normalize_code(cls, value: str) -> str:
        cleaned = value.strip().upper()
        if len(cleaned) < 2:
            raise ValueError("Branch code must be at least 2 characters.")
        return cleaned

    @field_validator("slug")
    @classmethod
    def normalize_slug(cls, value: str) -> str:
        cleaned = value.strip().lower().replace(" ", "-")
        if len(cleaned) < 2:
            raise ValueError("Branch slug must be at least 2 characters.")
        return cleaned

    @field_validator("name", "address", "city", "phone")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned


class AdminBranchUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    address: str | None = Field(default=None, min_length=5, max_length=300)
    city: str | None = Field(default=None, min_length=2, max_length=80)
    latitude: float | None = Field(default=None, ge=-90.0, le=90.0)
    longitude: float | None = Field(default=None, ge=-180.0, le=180.0)
    phone: str | None = Field(default=None, min_length=5, max_length=32)
    email: EmailStr | None = None
    opening_hours: dict[str, Any] | None = None
    amenities: list[str] | None = None
    max_capacity: int | None = Field(default=None, gt=0, le=5000)
    is_active: bool | None = None


class AdminPlanItem(BaseModel):
    id: UUID
    code: str
    name: str
    description: str
    duration_days: int
    price_php: Decimal
    access_scope: AccessScope
    is_walk_in: bool
    features: list[str]
    is_active: bool
    created_at: datetime


class AdminPlanCreateRequest(BaseModel):
    code: str = Field(min_length=2, max_length=32)
    name: str = Field(min_length=2, max_length=100)
    description: str = Field(min_length=5, max_length=500)
    duration_days: int = Field(gt=0, le=3650)
    price_php: Decimal = Field(ge=Decimal("0.00"), max_digits=10, decimal_places=2)
    access_scope: AccessScope
    is_walk_in: bool = False
    features: list[str] = Field(default_factory=list)
    is_active: bool = True

    @field_validator("code")
    @classmethod
    def normalize_code(cls, value: str) -> str:
        cleaned = value.strip().upper()
        if len(cleaned) < 2:
            raise ValueError("Plan code must be at least 2 characters.")
        return cleaned

    @field_validator("name", "description")
    @classmethod
    def strip_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned


class AdminPlanUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    description: str | None = Field(default=None, min_length=5, max_length=500)
    duration_days: int | None = Field(default=None, gt=0, le=3650)
    price_php: Decimal | None = Field(
        default=None, ge=Decimal("0.00"), max_digits=10, decimal_places=2
    )
    access_scope: AccessScope | None = None
    is_walk_in: bool | None = None
    features: list[str] | None = None
    is_active: bool | None = None


class AdminProductItem(BaseModel):
    id: UUID
    sku: str
    name: str
    category: ProductCategory
    variant_label: str | None
    description: str
    nutrition_facts: dict[str, Any] | None
    price_php: Decimal
    image_url: str | None
    is_active: bool
    total_stock_qty: int
    created_at: datetime


class AdminProductCreateRequest(BaseModel):
    sku: str = Field(min_length=2, max_length=40)
    name: str = Field(min_length=2, max_length=140)
    category: ProductCategory
    variant_label: str | None = Field(default=None, max_length=60)
    description: str = Field(min_length=5, max_length=1000)
    nutrition_facts: dict[str, Any] | None = None
    price_php: Decimal = Field(ge=Decimal("0.00"), max_digits=10, decimal_places=2)
    image_url: str | None = Field(default=None, max_length=500)
    is_active: bool = True
    default_stock_qty: int = Field(default=0, ge=0, le=10000)

    @field_validator("image_url")
    @classmethod
    def validate_image_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if cleaned.startswith("//") or not cleaned.startswith(("https://", "http://", "/")):
            raise ValueError("image_url must start with https://, http://, or /.")
        return cleaned

    @field_validator("sku")
    @classmethod
    def normalize_sku(cls, value: str) -> str:
        cleaned = value.strip().upper()
        if len(cleaned) < 2:
            raise ValueError("SKU must be at least 2 characters.")
        return cleaned

    @field_validator("name", "description")
    @classmethod
    def strip_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned


class AdminProductUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=140)
    category: ProductCategory | None = None
    variant_label: str | None = Field(default=None, max_length=60)
    description: str | None = Field(default=None, min_length=5, max_length=1000)
    nutrition_facts: dict[str, Any] | None = None
    price_php: Decimal | None = Field(
        default=None, ge=Decimal("0.00"), max_digits=10, decimal_places=2
    )
    image_url: str | None = Field(default=None, max_length=500)
    is_active: bool | None = None

    @field_validator("image_url")
    @classmethod
    def validate_image_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if cleaned.startswith("//") or not cleaned.startswith(("https://", "http://", "/")):
            raise ValueError("image_url must start with https://, http://, or /.")
        return cleaned


class AdminStaffItem(BaseModel):
    id: UUID
    full_name: str
    email: str
    phone: str | None
    role: UserRole
    branch_id: UUID | None
    branch_name: str | None
    status: UserStatus
    specialty: str | None = None
    hourly_rate_php: Decimal | None = None
    created_at: datetime
    updated_at: datetime


class AdminStaffCreateRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=32)
    password: str = Field(min_length=8, max_length=128)
    role: StaffRole
    branch_id: UUID | None = None
    status: Literal["active", "suspended"] = "active"
    specialty: str | None = Field(default=None, max_length=120)
    bio: str | None = Field(default=None, max_length=1000)
    certifications: str | None = Field(default=None, max_length=255)
    hourly_rate_php: Decimal | None = Field(
        default=None,
        ge=Decimal("0.00"),
        max_digits=10,
        decimal_places=2,
    )

    @field_validator("full_name")
    @classmethod
    def strip_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned


class AdminStaffUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=32)
    role: StaffRole | None = None
    branch_id: UUID | None = None
    status: Literal["active", "suspended"] | None = None
    specialty: str | None = Field(default=None, max_length=120)
    bio: str | None = Field(default=None, max_length=1000)
    certifications: str | None = Field(default=None, max_length=255)
    hourly_rate_php: Decimal | None = Field(
        default=None,
        ge=Decimal("0.00"),
        max_digits=10,
        decimal_places=2,
    )
