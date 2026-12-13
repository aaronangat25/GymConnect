from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import require_roles
from app.db.session import get_db
from app.models.core import User
from app.models.enums import FreezeStatus, UserRole
from app.schemas.memberships import (
    FreezeCreateRequest,
    FreezeDecisionRequest,
    FreezeListItem,
    MemberPortalResponse,
    MembershipFreezeResponse,
    PaginatedMemberLookupResponse,
    SubscribeRequest,
    SubscribeResponse,
    WalkInCreateRequest,
    WalkInIssueResponse,
)
from app.services.membership_service import (
    create_subscription_checkout,
    decide_membership_freeze,
    get_customer_portal,
    issue_walk_in_pass,
    list_membership_freezes,
    lookup_memberships,
    request_membership_freeze,
)

router = APIRouter(prefix="/memberships", tags=["Memberships & Freezes"])


@router.get("/me", response_model=MemberPortalResponse)
async def get_my_membership_portal(
    current_user: User = Depends(require_roles(UserRole.CUSTOMER)),
    db: AsyncSession = Depends(get_db),
) -> MemberPortalResponse:
    return await get_customer_portal(db, current_user)


@router.post(
    "/subscribe",
    response_model=SubscribeResponse,
    status_code=status.HTTP_201_CREATED,
)
async def subscribe_plan(
    payload: SubscribeRequest,
    current_user: User = Depends(require_roles(UserRole.CUSTOMER)),
    db: AsyncSession = Depends(get_db),
) -> SubscribeResponse:
    return await create_subscription_checkout(db, current_user, payload)


@router.post(
    "/walk-in",
    response_model=WalkInIssueResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_walk_in_pass(
    payload: WalkInCreateRequest,
    request: Request,
    current_user: User = Depends(
        require_roles(
            UserRole.FRONT_DESK,
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
        )
    ),
    db: AsyncSession = Depends(get_db),
) -> WalkInIssueResponse:
    ip_address = request.client.host if request.client else None
    return await issue_walk_in_pass(
        db,
        current_user,
        payload,
        ip_address=ip_address,
    )


@router.get("/lookup", response_model=PaginatedMemberLookupResponse)
async def lookup_member_records(
    q: str | None = Query(default=None),
    branch_id: UUID | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(
        require_roles(
            UserRole.FRONT_DESK,
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
        )
    ),
    db: AsyncSession = Depends(get_db),
) -> PaginatedMemberLookupResponse:
    return await lookup_memberships(
        db,
        current_user,
        q=q,
        branch_id=branch_id,
        page=page,
        page_size=page_size,
    )


@router.get("/freezes", response_model=list[FreezeListItem])
async def get_freeze_requests(
    status_filter: FreezeStatus | None = Query(default=None, alias="status"),
    branch_id: UUID | None = Query(default=None),
    current_user: User = Depends(
        require_roles(
            UserRole.FRONT_DESK,
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
        )
    ),
    db: AsyncSession = Depends(get_db),
) -> list[FreezeListItem]:
    return await list_membership_freezes(
        db,
        current_user,
        status_filter=status_filter,
        branch_id=branch_id,
    )


@router.patch("/freezes/{freeze_id}", response_model=MembershipFreezeResponse)
async def update_freeze_request(
    freeze_id: UUID,
    payload: FreezeDecisionRequest,
    request: Request,
    current_user: User = Depends(
        require_roles(
            UserRole.FRONT_DESK,
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
        )
    ),
    db: AsyncSession = Depends(get_db),
) -> MembershipFreezeResponse:
    ip_address = request.client.host if request.client else None
    return await decide_membership_freeze(
        db,
        current_user,
        freeze_id,
        payload,
        ip_address=ip_address,
    )


@router.post(
    "/{membership_id}/freeze",
    response_model=MembershipFreezeResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_freeze_request(
    membership_id: UUID,
    payload: FreezeCreateRequest,
    current_user: User = Depends(
        require_roles(
            UserRole.CUSTOMER,
            UserRole.FRONT_DESK,
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
        )
    ),
    db: AsyncSession = Depends(get_db),
) -> MembershipFreezeResponse:
    return await request_membership_freeze(db, current_user, membership_id, payload)
