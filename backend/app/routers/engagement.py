from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_current_user, require_roles
from app.db.session import get_db
from app.models.core import User
from app.models.enums import UserRole
from app.schemas.engagement import (
    FeedbackCreateRequest,
    FeedbackItem,
    MarkAllReadResponse,
    NotificationItem,
    PaginatedFeedbackResponse,
    PaginatedNotificationResponse,
)
from app.services.engagement_service import (
    create_feedback,
    list_feedback,
    list_notifications,
    mark_all_notifications_read,
    mark_notification_read,
)

router = APIRouter(tags=["Notifications & Feedback"])


@router.get("/notifications", response_model=PaginatedNotificationResponse)
async def get_notifications(
    unread_only: bool = Query(default=False),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaginatedNotificationResponse:
    return await list_notifications(
        db,
        current_user,
        unread_only=unread_only,
        page=page,
        page_size=page_size,
    )


@router.post("/notifications/read-all", response_model=MarkAllReadResponse)
async def read_all_notifications(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MarkAllReadResponse:
    return await mark_all_notifications_read(db, current_user)


@router.patch("/notifications/{notification_id}/read", response_model=NotificationItem)
async def read_notification(
    notification_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> NotificationItem:
    return await mark_notification_read(db, current_user, notification_id)


@router.post(
    "/feedback",
    response_model=FeedbackItem,
    status_code=status.HTTP_201_CREATED,
)
async def submit_feedback(
    payload: FeedbackCreateRequest,
    current_user: User = Depends(require_roles(UserRole.CUSTOMER)),
    db: AsyncSession = Depends(get_db),
) -> FeedbackItem:
    return await create_feedback(db, current_user, payload)


@router.get("/feedback", response_model=PaginatedFeedbackResponse)
async def get_feedback(
    branch_id: UUID | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(
        require_roles(
            UserRole.CUSTOMER,
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
        )
    ),
    db: AsyncSession = Depends(get_db),
) -> PaginatedFeedbackResponse:
    return await list_feedback(
        db,
        current_user,
        branch_id=branch_id,
        page=page,
        page_size=page_size,
    )
