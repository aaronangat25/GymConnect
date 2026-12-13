from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.models.enums import BookingStatus

MANILA_TZ = timezone(timedelta(hours=8))


class CoachSlotCreateRequest(BaseModel):
    branch_id: UUID
    session_date: date
    start_time: time
    end_time: time

    @model_validator(mode="after")
    def validate_schedule(self) -> "CoachSlotCreateRequest":
        manila_today = datetime.now(MANILA_TZ).date()
        if self.session_date < manila_today:
            raise ValueError("Coaching slot session_date cannot be in the past.")
        if self.end_time <= self.start_time:
            raise ValueError("end_time must be after start_time.")
        return self


class BookingRespondRequest(BaseModel):
    decision: Literal["accept", "decline"]
    note: str | None = Field(default=None, max_length=500)


class BookingCompleteRequest(BaseModel):
    outcome: Literal["done", "no_show"]
    progress_notes: str | None = Field(default=None, max_length=2000)


class CoachSlotItem(BaseModel):
    id: UUID
    coach_id: UUID
    coach_name: str
    coach_specialty: str
    hourly_rate_php: Decimal
    branch_id: UUID
    branch_code: str
    branch_name: str
    session_date: date
    start_time: time
    end_time: time
    status: BookingStatus
    customer_id: UUID | None
    customer_name: str | None
    customer_email: str | None
    customer_phone: str | None
    progress_notes: str | None
    created_at: datetime


class CoachAssignedBranch(BaseModel):
    branch_id: UUID
    code: str
    name: str
    is_primary: bool


class CoachSelfProfileResponse(BaseModel):
    coach_profile_id: UUID
    user_id: UUID
    full_name: str
    specialty: str
    bio: str
    certifications: str | None
    hourly_rate_php: Decimal
    branches: list[CoachAssignedBranch]
