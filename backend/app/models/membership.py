from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    Uuid,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.models.enums import (
    AccessScope,
    EntryMethod,
    FreezeStatus,
    MembershipStatus,
    ScanResult,
    pg_enum,
)

JSONBVariant = JSON().with_variant(JSONB(), "postgresql")


class MembershipPlan(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "membership_plans"
    __table_args__ = (
        CheckConstraint("duration_days > 0", name="membership_plans_duration_positive"),
        CheckConstraint("price_php >= 0", name="membership_plans_price_non_negative"),
    )

    code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    duration_days: Mapped[int] = mapped_column(Integer, nullable=False)
    price_php: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    access_scope: Mapped[AccessScope] = mapped_column(
        pg_enum(AccessScope, "access_scope"),
        nullable=False,
    )
    is_walk_in: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    features_json: Mapped[list[str]] = mapped_column(JSONBVariant, nullable=False, default=list)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )


class Membership(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "memberships"
    __table_args__ = (
        CheckConstraint("end_date >= start_date", name="memberships_end_after_start"),
        Index("ix_memberships_user_status", "user_id", "status", "end_date"),
        Index(
            "ix_memberships_inside_branch",
            "current_branch_id",
            postgresql_where=text("is_inside = TRUE"),
        ),
    )

    user_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    plan_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("membership_plans.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    home_branch_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("branches.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    client_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    client_contact: Mapped[str | None] = mapped_column(String(32), nullable=True)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[MembershipStatus] = mapped_column(
        pg_enum(MembershipStatus, "membership_status"),
        nullable=False,
        default=MembershipStatus.PENDING,
    )
    current_qr_token: Mapped[str | None] = mapped_column(String(128), unique=True, nullable=True)
    qr_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_inside: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    current_branch_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("branches.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    plan: Mapped[MembershipPlan] = relationship()
    freezes: Mapped[list["MembershipFreeze"]] = relationship(
        back_populates="membership",
        cascade="all, delete-orphan",
    )


class MembershipFreeze(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "membership_freezes"
    __table_args__ = (
        CheckConstraint("end_date >= start_date", name="membership_freezes_end_after_start"),
    )

    membership_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("memberships.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    requested_by: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    approved_by: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[FreezeStatus] = mapped_column(
        pg_enum(FreezeStatus, "freeze_status"),
        nullable=False,
        default=FreezeStatus.PENDING,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    membership: Mapped[Membership] = relationship(back_populates="freezes")


class AccessLog(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "access_logs"
    __table_args__ = (
        CheckConstraint(
            "entry_method != 'manual_override' "
            "OR (override_by IS NOT NULL AND override_reason IS NOT NULL "
            "AND length(trim(override_reason)) > 0)",
            name="access_logs_manual_override_requires_actor_and_reason",
        ),
        Index("ix_access_logs_branch_time", "branch_id", "scanned_at"),
    )

    membership_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("memberships.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    branch_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("branches.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    entry_method: Mapped[EntryMethod] = mapped_column(
        pg_enum(EntryMethod, "entry_method"),
        nullable=False,
    )
    scan_result: Mapped[ScanResult] = mapped_column(
        pg_enum(ScanResult, "scan_result"),
        nullable=False,
    )
    deny_reason: Mapped[str | None] = mapped_column(String(80), nullable=True)
    scanned_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    override_by: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    override_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    client_event_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        unique=True,
        nullable=True,
    )
