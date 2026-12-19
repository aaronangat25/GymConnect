from datetime import UTC, date, datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased, selectinload

from app.core.dependencies import require_branch_scope
from app.core.errors import AppError
from app.models.coaching import CoachBooking, CoachProfile
from app.models.core import Branch, User
from app.models.enums import AccessScope, BookingStatus, MembershipStatus, UserRole
from app.models.membership import Membership
from app.models.system import Notification
from app.schemas.coaching import (
    BookingCompleteRequest,
    BookingRespondRequest,
    CoachAssignedBranch,
    CoachSelfProfileResponse,
    CoachSlotCreateRequest,
    CoachSlotItem,
)

MANILA_TZ = timezone(timedelta(hours=8))


def _manila_today() -> date:
    return datetime.now(MANILA_TZ).date()


async def get_coach_self_profile(
    db: AsyncSession,
    current_user: User,
) -> CoachSelfProfileResponse:
    profile = (
        await db.execute(
            select(CoachProfile)
            .options(selectinload(CoachProfile.branch_links))
            .where(CoachProfile.user_id == current_user.id)
        )
    ).scalar_one_or_none()
    if profile is None:
        raise AppError(
            status_code=404,
            code="COACH_PROFILE_NOT_FOUND",
            message="Coach profile was not found for this account.",
        )

    branch_ids = [link.branch_id for link in profile.branch_links]
    branches_by_id: dict[UUID, Branch] = {}
    if branch_ids:
        rows = (await db.execute(select(Branch).where(Branch.id.in_(branch_ids)))).scalars().all()
        branches_by_id = {b.id: b for b in rows}

    assigned = [
        CoachAssignedBranch(
            branch_id=link.branch_id,
            code=branches_by_id[link.branch_id].code,
            name=branches_by_id[link.branch_id].name,
            is_primary=link.is_primary,
        )
        for link in profile.branch_links
        if link.branch_id in branches_by_id and branches_by_id[link.branch_id].is_active
    ]
    assigned.sort(key=lambda item: (not item.is_primary, item.code))

    return CoachSelfProfileResponse(
        coach_profile_id=profile.id,
        user_id=current_user.id,
        full_name=current_user.full_name,
        specialty=profile.specialty,
        bio=profile.bio,
        certifications=profile.certifications,
        hourly_rate_php=profile.hourly_rate_php,
        branches=assigned,
    )


def _serialize_slot_item(
    booking: CoachBooking,
    *,
    coach_user: User,
    coach_profile: CoachProfile | None,
    branch: Branch,
    customer_user: User | None,
    viewer: User,
) -> CoachSlotItem:
    can_view_identity = (
        (
            viewer.role == UserRole.COACH
            and booking.coach_id == viewer.id
            and booking.status
            in {
                BookingStatus.PENDING,
                BookingStatus.ACCEPTED,
                BookingStatus.DONE,
                BookingStatus.NO_SHOW,
            }
        )
        or (viewer.role == UserRole.CUSTOMER and booking.customer_id == viewer.id)
        or viewer.role
        in {UserRole.FRONT_DESK, UserRole.BRANCH_MANAGER, UserRole.SUPER_ADMIN}
    )

    can_view_contact_pii = (
        (
            viewer.role == UserRole.COACH
            and booking.coach_id == viewer.id
            and booking.status in {BookingStatus.ACCEPTED, BookingStatus.DONE}
        )
        or (viewer.role == UserRole.CUSTOMER and booking.customer_id == viewer.id)
        or viewer.role
        in {UserRole.FRONT_DESK, UserRole.BRANCH_MANAGER, UserRole.SUPER_ADMIN}
    )

    can_view_notes = (
        (viewer.role == UserRole.COACH and booking.coach_id == viewer.id)
        or (viewer.role == UserRole.CUSTOMER and booking.customer_id == viewer.id)
        or viewer.role in {UserRole.BRANCH_MANAGER, UserRole.SUPER_ADMIN}
    )

    return CoachSlotItem(
        id=booking.id,
        coach_id=booking.coach_id,
        coach_name=coach_user.full_name,
        coach_specialty=coach_profile.specialty if coach_profile else "Personal Coaching",
        hourly_rate_php=(
            coach_profile.hourly_rate_php if coach_profile else Decimal("0.00")
        ),
        branch_id=branch.id,
        branch_code=branch.code,
        branch_name=branch.name,
        session_date=booking.session_date,
        start_time=booking.start_time,
        end_time=booking.end_time,
        status=booking.status,
        customer_id=booking.customer_id if can_view_identity else None,
        customer_name=(
            customer_user.full_name if (can_view_identity and customer_user) else None
        ),
        customer_email=(
            customer_user.email if (can_view_contact_pii and customer_user) else None
        ),
        customer_phone=(
            customer_user.phone if (can_view_contact_pii and customer_user) else None
        ),
        progress_notes=booking.progress_notes if can_view_notes else None,
        created_at=booking.created_at,
    )


async def _load_slot_item(
    db: AsyncSession,
    booking_id: UUID,
    viewer: User,
) -> CoachSlotItem:
    coach_user = aliased(User)
    customer_user = aliased(User)
    row = (
        await db.execute(
            select(CoachBooking, coach_user, CoachProfile, Branch, customer_user)
            .join(coach_user, coach_user.id == CoachBooking.coach_id)
            .outerjoin(CoachProfile, CoachProfile.user_id == coach_user.id)
            .join(Branch, Branch.id == CoachBooking.branch_id)
            .outerjoin(customer_user, customer_user.id == CoachBooking.customer_id)
            .where(CoachBooking.id == booking_id)
        )
    ).one()
    booking, coach_u, profile, branch, cust_u = row
    return _serialize_slot_item(
        booking,
        coach_user=coach_u,
        coach_profile=profile,
        branch=branch,
        customer_user=cust_u,
        viewer=viewer,
    )


async def list_coaching_slots(
    db: AsyncSession,
    current_user: User,
    *,
    branch_id: UUID | None = None,
    coach_id: UUID | None = None,
    date_filter: date | None = None,
    status_filter: BookingStatus | None = None,
    mine: bool = False,
) -> list[CoachSlotItem]:
    scoped_branch_id = branch_id
    if current_user.role in {
        UserRole.FRONT_DESK,
        UserRole.INVENTORY_STAFF,
        UserRole.BRANCH_MANAGER,
    }:
        scoped_branch_id = require_branch_scope(current_user, branch_id)

    coach_user = aliased(User)
    customer_user = aliased(User)
    stmt = (
        select(CoachBooking, coach_user, CoachProfile, Branch, customer_user)
        .join(coach_user, coach_user.id == CoachBooking.coach_id)
        .outerjoin(CoachProfile, CoachProfile.user_id == coach_user.id)
        .join(Branch, Branch.id == CoachBooking.branch_id)
        .outerjoin(customer_user, customer_user.id == CoachBooking.customer_id)
    )

    if mine:
        if current_user.role == UserRole.COACH:
            stmt = stmt.where(CoachBooking.coach_id == current_user.id)
        elif current_user.role == UserRole.CUSTOMER:
            stmt = stmt.where(CoachBooking.customer_id == current_user.id)

    if scoped_branch_id is not None:
        stmt = stmt.where(CoachBooking.branch_id == scoped_branch_id)
    if coach_id is not None:
        stmt = stmt.where(CoachBooking.coach_id == coach_id)
    if date_filter is not None:
        stmt = stmt.where(CoachBooking.session_date == date_filter)
    if status_filter is not None:
        stmt = stmt.where(CoachBooking.status == status_filter)

    rows = (
        await db.execute(
            stmt.order_by(CoachBooking.session_date.asc(), CoachBooking.start_time.asc())
        )
    ).all()

    return [
        _serialize_slot_item(
            booking,
            coach_user=coach_u,
            coach_profile=profile,
            branch=branch,
            customer_user=cust_u,
            viewer=current_user,
        )
        for booking, coach_u, profile, branch, cust_u in rows
    ]


async def publish_coach_slot(
    db: AsyncSession,
    current_user: User,
    payload: CoachSlotCreateRequest,
) -> CoachSlotItem:
    profile = (
        await db.execute(
            select(CoachProfile)
            .options(selectinload(CoachProfile.branch_links))
            .where(CoachProfile.user_id == current_user.id)
        )
    ).scalar_one_or_none()
    if profile is None or not profile.is_active:
        raise AppError(
            status_code=403,
            code="COACH_PROFILE_INACTIVE",
            message="An active coach profile is required to publish training slots.",
        )

    assigned_branch_ids = {link.branch_id for link in profile.branch_links}
    if payload.branch_id not in assigned_branch_ids:
        raise AppError(
            status_code=403,
            code="COACH_BRANCH_NOT_ASSIGNED",
            message="You can only publish training slots at branches assigned to your profile.",
        )

    branch = await db.scalar(
        select(Branch).where(Branch.id == payload.branch_id, Branch.is_active.is_(True))
    )
    if branch is None:
        raise AppError(
            status_code=404,
            code="BRANCH_NOT_FOUND",
            message="Selected branch was not found or is inactive.",
        )

    existing_slots = (
        await db.execute(
            select(CoachBooking)
            .where(
                CoachBooking.coach_id == current_user.id,
                CoachBooking.session_date == payload.session_date,
                CoachBooking.status.not_in([BookingStatus.DECLINED, BookingStatus.CANCELLED]),
            )
            .with_for_update()
        )
    ).scalars().all()

    for existing in existing_slots:
        if existing.start_time < payload.end_time and existing.end_time > payload.start_time:
            raise AppError(
                status_code=409,
                code="SLOT_OVERLAP",
                message="You already have a coaching slot overlapping this date and time.",
                details={"conflicting_slot_id": str(existing.id)},
            )

    booking = CoachBooking(
        coach_id=current_user.id,
        customer_id=None,
        branch_id=branch.id,
        session_date=payload.session_date,
        start_time=payload.start_time,
        end_time=payload.end_time,
        status=BookingStatus.AVAILABLE,
    )
    db.add(booking)
    await db.commit()
    return await _load_slot_item(db, booking.id, current_user)


async def delete_coach_slot(
    db: AsyncSession,
    current_user: User,
    slot_id: UUID,
) -> dict[str, str]:
    slot = (
        await db.execute(
            select(CoachBooking)
            .where(CoachBooking.id == slot_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if slot is None:
        raise AppError(
            status_code=404,
            code="SLOT_NOT_FOUND",
            message="Coaching slot was not found.",
        )

    if slot.coach_id != current_user.id:
        raise AppError(
            status_code=403,
            code="FORBIDDEN_RESOURCE",
            message="You can only delete your own coaching slots.",
        )

    if slot.status != BookingStatus.AVAILABLE:
        raise AppError(
            status_code=409,
            code="SLOT_NOT_DELETABLE",
            message="Only unbooked available slots can be deleted.",
            details={"current_status": slot.status.value},
        )

    await db.delete(slot)
    await db.commit()
    return {"status": "deleted", "slot_id": str(slot_id)}


async def book_coach_slot(
    db: AsyncSession,
    current_user: User,
    slot_id: UUID,
) -> CoachSlotItem:
    slot = (
        await db.execute(
            select(CoachBooking)
            .where(CoachBooking.id == slot_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if slot is None:
        raise AppError(
            status_code=404,
            code="SLOT_NOT_FOUND",
            message="Coaching slot was not found.",
        )

    if slot.status != BookingStatus.AVAILABLE or slot.customer_id is not None:
        raise AppError(
            status_code=409,
            code="SLOT_UNAVAILABLE",
            message="This coaching slot is no longer available.",
        )

    slot_start_manila = datetime.combine(
        slot.session_date,
        slot.start_time,
        tzinfo=MANILA_TZ,
    )
    if slot_start_manila <= datetime.now(MANILA_TZ):
        raise AppError(
            status_code=400,
            code="SLOT_IN_PAST",
            message="Cannot book a coaching slot that has already started or passed.",
        )

    manila_today = _manila_today()
    active_memberships = (
        await db.execute(
            select(Membership)
            .options(selectinload(Membership.plan))
            .where(
                Membership.user_id == current_user.id,
                Membership.status == MembershipStatus.ACTIVE,
                Membership.end_date >= manila_today,
            )
        )
    ).scalars().all()

    if not active_memberships:
        raise AppError(
            status_code=403,
            code="ACTIVE_MEMBERSHIP_REQUIRED",
            message="An active IronPulse membership is required to book a personal coach.",
        )

    branch_allowed = any(
        m.plan.access_scope == AccessScope.ALL_BRANCHES or m.home_branch_id == slot.branch_id
        for m in active_memberships
    )
    if not branch_allowed:
        raise AppError(
            status_code=403,
            code="BRANCH_NOT_INCLUDED",
            message=(
                "Your single-branch membership does not cover this club. "
                "Book at your home branch or upgrade to All-Branch Pro."
            ),
        )

    slot.customer_id = current_user.id
    slot.status = BookingStatus.PENDING

    now = datetime.now(UTC)
    db.add(
        Notification(
            user_id=slot.coach_id,
            branch_id=slot.branch_id,
            channel="in_app",
            type="coaching_booking",
            title="New Coaching Booking Request",
            body=(
                f"{current_user.full_name} requested your {slot.session_date} "
                f"({slot.start_time.strftime('%H:%M')}–{slot.end_time.strftime('%H:%M')}) slot."
            ),
            sent_at=now,
        )
    )
    await db.commit()
    return await _load_slot_item(db, slot.id, current_user)


async def respond_to_booking(
    db: AsyncSession,
    current_user: User,
    booking_id: UUID,
    payload: BookingRespondRequest,
) -> CoachSlotItem:
    booking = (
        await db.execute(
            select(CoachBooking)
            .where(CoachBooking.id == booking_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if booking is None:
        raise AppError(
            status_code=404,
            code="BOOKING_NOT_FOUND",
            message="Coaching booking was not found.",
        )

    if booking.coach_id != current_user.id:
        raise AppError(
            status_code=403,
            code="FORBIDDEN_RESOURCE",
            message="You can only respond to your own coaching bookings.",
        )

    if booking.status != BookingStatus.PENDING:
        raise AppError(
            status_code=409,
            code="INVALID_BOOKING_TRANSITION",
            message="Only pending booking requests can be accepted or declined.",
            details={"current_status": booking.status.value},
        )

    booking.status = (
        BookingStatus.ACCEPTED if payload.decision == "accept" else BookingStatus.DECLINED
    )
    if payload.note and payload.note.strip():
        booking.progress_notes = payload.note.strip()

    now = datetime.now(UTC)
    if booking.customer_id is not None:
        verb = "accepted" if payload.decision == "accept" else "declined"
        cleaned_note = payload.note.strip() if payload.note else ""
        note_suffix = f" Note: {cleaned_note}" if cleaned_note else ""
        db.add(
            Notification(
                user_id=booking.customer_id,
                branch_id=booking.branch_id,
                channel="in_app",
                type="coaching_booking",
                title=f"Coaching Session {verb.title()}",
                body=(
                    f"Coach {current_user.full_name} {verb} your {booking.session_date} "
                    f"session request.{note_suffix}"
                ),
                sent_at=now,
            )
        )

    await db.commit()
    return await _load_slot_item(db, booking.id, current_user)


async def complete_booking(
    db: AsyncSession,
    current_user: User,
    booking_id: UUID,
    payload: BookingCompleteRequest,
) -> CoachSlotItem:
    booking = (
        await db.execute(
            select(CoachBooking)
            .where(CoachBooking.id == booking_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if booking is None:
        raise AppError(
            status_code=404,
            code="BOOKING_NOT_FOUND",
            message="Coaching booking was not found.",
        )

    if booking.coach_id != current_user.id:
        raise AppError(
            status_code=403,
            code="FORBIDDEN_RESOURCE",
            message="You can only complete your own coaching sessions.",
        )

    if booking.status != BookingStatus.ACCEPTED:
        raise AppError(
            status_code=409,
            code="INVALID_BOOKING_TRANSITION",
            message="Only accepted sessions can be marked done or no-show.",
            details={"current_status": booking.status.value},
        )

    booking.status = (
        BookingStatus.DONE if payload.outcome == "done" else BookingStatus.NO_SHOW
    )
    if payload.progress_notes is not None:
        cleaned_notes = payload.progress_notes.strip()
        booking.progress_notes = cleaned_notes or None

    now = datetime.now(UTC)
    if booking.customer_id is not None:
        label = "Completed" if payload.outcome == "done" else "Marked No-Show"
        db.add(
            Notification(
                user_id=booking.customer_id,
                branch_id=booking.branch_id,
                channel="in_app",
                type="coaching_completed",
                title=f"Coaching Session {label}",
                body=(
                    f"Your {booking.session_date} session with Coach {current_user.full_name} "
                    f"was updated to {label}."
                ),
                sent_at=now,
            )
        )

    await db.commit()
    return await _load_slot_item(db, booking.id, current_user)
