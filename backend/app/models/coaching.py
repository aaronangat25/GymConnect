from datetime import date, time
from decimal import Decimal
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    Time,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.models.enums import BookingStatus, pg_enum


class CoachProfile(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "coach_profiles"
    __table_args__ = (
        CheckConstraint("hourly_rate_php >= 0", name="coach_profiles_hourly_rate_non_negative"),
    )

    user_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    specialty: Mapped[str] = mapped_column(String(120), nullable=False)
    bio: Mapped[str] = mapped_column(Text, nullable=False)
    certifications: Mapped[str | None] = mapped_column(String(255), nullable=True)
    hourly_rate_php: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    avatar_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    branch_links: Mapped[list["CoachBranch"]] = relationship(
        back_populates="coach_profile",
        cascade="all, delete-orphan",
    )


class CoachBranch(Base):
    __tablename__ = "coach_branches"

    coach_profile_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("coach_profiles.id", ondelete="CASCADE"),
        primary_key=True,
    )
    branch_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        primary_key=True,
        index=True,
    )
    is_primary: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    coach_profile: Mapped[CoachProfile] = relationship(back_populates="branch_links")


class CoachBooking(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "coach_bookings"
    __table_args__ = (
        CheckConstraint("end_time > start_time", name="coach_bookings_end_after_start"),
        Index("ix_bookings_branch_date", "branch_id", "session_date", "status"),
    )

    coach_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    customer_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    branch_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("branches.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    session_date: Mapped[date] = mapped_column(Date, nullable=False)
    start_time: Mapped[time] = mapped_column(Time, nullable=False)
    end_time: Mapped[time] = mapped_column(Time, nullable=False)
    status: Mapped[BookingStatus] = mapped_column(
        pg_enum(BookingStatus, "booking_status"),
        nullable=False,
        default=BookingStatus.AVAILABLE,
    )
    progress_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
