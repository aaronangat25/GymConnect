from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import require_branch_scope
from app.core.errors import AppError
from app.models.core import Branch, User
from app.models.enums import UserRole
from app.models.system import MemberFeedback, Notification
from app.schemas.engagement import (
    FeedbackCreateRequest,
    FeedbackItem,
    MarkAllReadResponse,
    NotificationItem,
    PaginatedFeedbackResponse,
    PaginatedNotificationResponse,
)


def _to_notification_item(item: Notification) -> NotificationItem:
    return NotificationItem(
        id=item.id,
        branch_id=item.branch_id,
        channel=item.channel,
        type=item.type,
        title=item.title,
        body=item.body,
        is_read=item.is_read,
        sent_at=item.sent_at,
        created_at=item.created_at,
    )


async def list_notifications(
    db: AsyncSession,
    current_user: User,
    *,
    unread_only: bool = False,
    page: int = 1,
    page_size: int = 20,
) -> PaginatedNotificationResponse:
    base_stmt = select(Notification).where(Notification.user_id == current_user.id)
    if unread_only:
        base_stmt = base_stmt.where(Notification.is_read.is_(False))

    total = int(
        await db.scalar(select(func.count()).select_from(base_stmt.subquery())) or 0
    )
    unread_count = int(
        await db.scalar(
            select(func.count(Notification.id)).where(
                Notification.user_id == current_user.id,
                Notification.is_read.is_(False),
            )
        )
        or 0
    )

    rows = (
        await db.execute(
            base_stmt.order_by(Notification.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).scalars().all()

    return PaginatedNotificationResponse(
        items=[_to_notification_item(row) for row in rows],
        total=total,
        page=page,
        page_size=page_size,
        unread_count=unread_count,
    )


async def mark_notification_read(
    db: AsyncSession,
    current_user: User,
    notification_id: UUID,
) -> NotificationItem:
    notification = await db.scalar(
        select(Notification).where(Notification.id == notification_id)
    )
    if notification is None:
        raise AppError(
            status_code=404,
            code="NOTIFICATION_NOT_FOUND",
            message="Notification was not found.",
        )
    if notification.user_id != current_user.id:
        raise AppError(
            status_code=403,
            code="FORBIDDEN_RESOURCE",
            message="You can only update your own notifications.",
        )

    if not notification.is_read:
        notification.is_read = True
        await db.commit()
        await db.refresh(notification)

    return _to_notification_item(notification)


async def mark_all_notifications_read(
    db: AsyncSession,
    current_user: User,
) -> MarkAllReadResponse:
    result = await db.execute(
        update(Notification)
        .where(
            Notification.user_id == current_user.id,
            Notification.is_read.is_(False),
        )
        .values(is_read=True)
    )
    await db.commit()
    return MarkAllReadResponse(updated_count=int(result.rowcount or 0))


async def create_feedback(
    db: AsyncSession,
    current_user: User,
    payload: FeedbackCreateRequest,
) -> FeedbackItem:
    branch = await db.scalar(
        select(Branch).where(
            Branch.id == payload.branch_id,
            Branch.is_active.is_(True),
        )
    )
    if branch is None:
        raise AppError(
            status_code=404,
            code="BRANCH_NOT_FOUND",
            message="Target branch was not found.",
        )

    feedback = MemberFeedback(
        user_id=current_user.id,
        branch_id=branch.id,
        rating=payload.rating,
        comment=payload.comment,
        created_at=datetime.now(UTC),
    )
    db.add(feedback)
    await db.commit()
    await db.refresh(feedback)

    return FeedbackItem(
        id=feedback.id,
        user_id=current_user.id,
        user_name=current_user.full_name,
        branch_id=branch.id,
        branch_name=branch.name,
        rating=feedback.rating,
        comment=feedback.comment,
        created_at=feedback.created_at,
    )


async def list_feedback(
    db: AsyncSession,
    current_user: User,
    *,
    branch_id: UUID | None = None,
    page: int = 1,
    page_size: int = 20,
) -> PaginatedFeedbackResponse:
    base_stmt = (
        select(MemberFeedback, User.full_name, Branch.name)
        .join(User, User.id == MemberFeedback.user_id)
        .join(Branch, Branch.id == MemberFeedback.branch_id)
    )

    if current_user.role == UserRole.CUSTOMER:
        base_stmt = base_stmt.where(MemberFeedback.user_id == current_user.id)
    else:
        scoped_branch_id = require_branch_scope(current_user, branch_id)
        if scoped_branch_id is not None:
            base_stmt = base_stmt.where(MemberFeedback.branch_id == scoped_branch_id)

    total = int(
        await db.scalar(select(func.count()).select_from(base_stmt.subquery())) or 0
    )
    rows = (
        await db.execute(
            base_stmt.order_by(MemberFeedback.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()

    items = [
        FeedbackItem(
            id=feedback.id,
            user_id=feedback.user_id,
            user_name=user_name,
            branch_id=feedback.branch_id,
            branch_name=branch_name,
            rating=feedback.rating,
            comment=feedback.comment,
            created_at=feedback.created_at,
        )
        for feedback, user_name, branch_name in rows
    ]

    return PaginatedFeedbackResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
    )
