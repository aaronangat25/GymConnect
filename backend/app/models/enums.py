from enum import StrEnum

from sqlalchemy import Enum as SAEnum


class UserRole(StrEnum):
    CUSTOMER = "customer"
    COACH = "coach"
    FRONT_DESK = "front_desk"
    INVENTORY_STAFF = "inventory_staff"
    BRANCH_MANAGER = "branch_manager"
    SUPER_ADMIN = "super_admin"


class UserStatus(StrEnum):
    PENDING_VERIFICATION = "pending_verification"
    ACTIVE = "active"
    SUSPENDED = "suspended"


class AccessScope(StrEnum):
    SINGLE_BRANCH = "single_branch"
    ALL_BRANCHES = "all_branches"


class MembershipStatus(StrEnum):
    PENDING = "pending"
    ACTIVE = "active"
    FROZEN = "frozen"
    EXPIRED = "expired"
    CANCELLED = "cancelled"


class FreezeStatus(StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    COMPLETED = "completed"


class EntryMethod(StrEnum):
    QR_ENTRY = "qr_entry"
    QR_EXIT = "qr_exit"
    MANUAL_OVERRIDE = "manual_override"


class ScanResult(StrEnum):
    ALLOW = "allow"
    DENY = "deny"


class BookingStatus(StrEnum):
    AVAILABLE = "available"
    PENDING = "pending"
    ACCEPTED = "accepted"
    DECLINED = "declined"
    DONE = "done"
    NO_SHOW = "no_show"
    CANCELLED = "cancelled"


class ProductCategory(StrEnum):
    SUPPLEMENT = "supplement"
    APPAREL = "apparel"
    ACCESSORY = "accessory"


class OrderType(StrEnum):
    ONLINE_PICKUP = "online_pickup"
    POS_COUNTER = "pos_counter"


class OrderStatus(StrEnum):
    PENDING = "pending"
    PAID = "paid"
    PREPARING = "preparing"
    READY_FOR_PICKUP = "ready_for_pickup"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class PaymentMethod(StrEnum):
    GCASH = "gcash"
    MAYA = "maya"
    CARD = "card"
    CASH = "cash"


class PaymentStatus(StrEnum):
    PENDING = "pending"
    PAID = "paid"
    FAILED = "failed"
    REFUNDED = "refunded"


class PaymentRefType(StrEnum):
    MEMBERSHIP = "membership"
    ORDER = "order"
    POS_BUNDLE = "pos_bundle"


def pg_enum(enum_cls: type[StrEnum], name: str) -> SAEnum:
    return SAEnum(
        enum_cls,
        name=name,
        values_callable=lambda cls: [member.value for member in cls],
        native_enum=True,
        create_constraint=True,
    )
