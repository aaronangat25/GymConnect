from datetime import date, time
from decimal import Decimal
from typing import Any
from uuid import UUID

from pydantic import BaseModel

from app.models.enums import AccessScope, ProductCategory


class CoachBranchSummary(BaseModel):
    id: UUID
    code: str
    name: str
    is_primary: bool


class NextOpenSlot(BaseModel):
    slot_id: UUID
    branch_id: UUID
    branch_name: str
    session_date: date
    start_time: time
    end_time: time


class CoachPublic(BaseModel):
    id: UUID
    user_id: UUID
    full_name: str
    specialty: str
    bio: str
    certifications: str | None
    hourly_rate_php: Decimal
    avatar_url: str | None
    branches: list[CoachBranchSummary]
    upcoming_open_slots_count: int
    next_open_slot: NextOpenSlot | None


class BranchSummary(BaseModel):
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
    inside_count: int
    occupancy_percent: int
    coach_count: int


class BranchDetail(BranchSummary):
    coaches: list[CoachPublic]


class MembershipPlanPublic(BaseModel):
    id: UUID
    code: str
    name: str
    description: str
    duration_days: int
    price_php: Decimal
    access_scope: AccessScope
    is_walk_in: bool
    features: list[str]


class ShopProductItem(BaseModel):
    id: UUID
    sku: str
    name: str
    category: ProductCategory
    variant_label: str | None
    description: str
    nutrition_facts: dict[str, Any] | None
    price_php: Decimal
    image_url: str | None
    stock_qty: int
    low_stock_threshold: int
    is_low_stock: bool
    nearest_expiry_date: date | None


class ShopCatalogResponse(BaseModel):
    branch_id: UUID
    branch_name: str
    items: list[ShopProductItem]
