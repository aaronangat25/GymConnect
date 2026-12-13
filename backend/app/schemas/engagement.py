from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field, field_validator


class NotificationItem(BaseModel):
    id: UUID
    branch_id: UUID | None
    channel: str
    type: str
    title: str
    body: str
    is_read: bool
    sent_at: datetime | None
    created_at: datetime


class PaginatedNotificationResponse(BaseModel):
    items: list[NotificationItem]
    total: int
    page: int
    page_size: int
    unread_count: int


class MarkAllReadResponse(BaseModel):
    updated_count: int


class FeedbackCreateRequest(BaseModel):
    branch_id: UUID
    rating: int = Field(ge=1, le=5)
    comment: str = Field(min_length=3, max_length=1000)

    @field_validator("comment")
    @classmethod
    def validate_comment(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Feedback comment must be at least 3 non-whitespace characters.")
        return cleaned


class FeedbackItem(BaseModel):
    id: UUID
    user_id: UUID
    user_name: str
    branch_id: UUID
    branch_name: str
    rating: int
    comment: str
    created_at: datetime


class PaginatedFeedbackResponse(BaseModel):
    items: list[FeedbackItem]
    total: int
    page: int
    page_size: int
