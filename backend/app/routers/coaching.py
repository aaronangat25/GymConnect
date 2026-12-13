from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_current_user, require_roles
from app.db.session import get_db
from app.models.core import User
from app.models.enums import BookingStatus, UserRole
from app.schemas.coaching import (
    BookingCompleteRequest,
    BookingRespondRequest,
    CoachSelfProfileResponse,
    CoachSlotCreateRequest,
    CoachSlotItem,
)
from app.services.coaching_service import (
    book_coach_slot,
    complete_booking,
    delete_coach_slot,
    get_coach_self_profile,
    list_coaching_slots,
    publish_coach_slot,
    respond_to_booking,
)

router = APIRouter(prefix="/coaching", tags=["Personal Coaching"])


@router.get("/me", response_model=CoachSelfProfileResponse)
async def get_my_coach_profile(
    current_user: User = Depends(require_roles(UserRole.COACH)),
    db: AsyncSession = Depends(get_db),
) -> CoachSelfProfileResponse:
    return await get_coach_self_profile(db, current_user)


@router.get("/slots", response_model=list[CoachSlotItem])
async def get_coaching_slots(
    branch_id: UUID | None = Query(default=None),
    coach_id: UUID | None = Query(default=None),
    date_filter: date | None = Query(default=None, alias="date"),
    status_filter: BookingStatus | None = Query(default=None, alias="status"),
    mine: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[CoachSlotItem]:
    return await list_coaching_slots(
        db,
        current_user,
        branch_id=branch_id,
        coach_id=coach_id,
        date_filter=date_filter,
        status_filter=status_filter,
        mine=mine,
    )


@router.post(
    "/slots",
    response_model=CoachSlotItem,
    status_code=status.HTTP_201_CREATED,
)
async def create_coaching_slot(
    payload: CoachSlotCreateRequest,
    current_user: User = Depends(require_roles(UserRole.COACH)),
    db: AsyncSession = Depends(get_db),
) -> CoachSlotItem:
    return await publish_coach_slot(db, current_user, payload)


@router.delete("/slots/{slot_id}")
async def remove_coaching_slot(
    slot_id: UUID,
    current_user: User = Depends(require_roles(UserRole.COACH)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    return await delete_coach_slot(db, current_user, slot_id)


@router.post("/slots/{slot_id}/book", response_model=CoachSlotItem)
async def request_slot_booking(
    slot_id: UUID,
    current_user: User = Depends(require_roles(UserRole.CUSTOMER)),
    db: AsyncSession = Depends(get_db),
) -> CoachSlotItem:
    return await book_coach_slot(db, current_user, slot_id)


@router.patch("/bookings/{booking_id}/respond", response_model=CoachSlotItem)
async def respond_booking_request(
    booking_id: UUID,
    payload: BookingRespondRequest,
    current_user: User = Depends(require_roles(UserRole.COACH)),
    db: AsyncSession = Depends(get_db),
) -> CoachSlotItem:
    return await respond_to_booking(db, current_user, booking_id, payload)


@router.patch("/bookings/{booking_id}/complete", response_model=CoachSlotItem)
async def complete_coaching_session(
    booking_id: UUID,
    payload: BookingCompleteRequest,
    current_user: User = Depends(require_roles(UserRole.COACH)),
    db: AsyncSession = Depends(get_db),
) -> CoachSlotItem:
    return await complete_booking(db, current_user, booking_id, payload)
