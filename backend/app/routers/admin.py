from datetime import date
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import require_roles
from app.db.session import get_db
from app.models.core import User
from app.models.enums import UserRole, UserStatus
from app.schemas.admin import (
    AdminAnalyticsResponse,
    AdminBranchCreateRequest,
    AdminBranchItem,
    AdminBranchUpdateRequest,
    AdminPlanCreateRequest,
    AdminPlanItem,
    AdminPlanUpdateRequest,
    AdminProductCreateRequest,
    AdminProductItem,
    AdminProductUpdateRequest,
    AdminStaffCreateRequest,
    AdminStaffItem,
    AdminStaffUpdateRequest,
    PaginatedAuditLogResponse,
)
from app.schemas.engagement import PaginatedFeedbackResponse
from app.services.admin_service import (
    create_admin_branch,
    create_admin_plan,
    create_admin_product,
    create_admin_staff,
    export_analytics_csv,
    export_audit_logs_csv,
    get_admin_analytics,
    list_admin_branches,
    list_admin_plans,
    list_admin_products,
    list_admin_staff,
    list_audit_logs,
    update_admin_branch,
    update_admin_plan,
    update_admin_product,
    update_admin_staff,
)
from app.services.engagement_service import list_feedback

router = APIRouter(prefix="/admin", tags=["Admin Analytics, Audit & HQ Management"])


@router.get("/analytics", response_model=AdminAnalyticsResponse)
async def admin_analytics(
    branch_id: UUID | None = Query(default=None),
    date_from: date | None = Query(default=None, alias="from"),
    date_to: date | None = Query(default=None, alias="to"),
    current_user: User = Depends(
        require_roles(UserRole.BRANCH_MANAGER, UserRole.SUPER_ADMIN)
    ),
    db: AsyncSession = Depends(get_db),
) -> AdminAnalyticsResponse:
    return await get_admin_analytics(
        db,
        current_user,
        branch_id=branch_id,
        date_from=date_from,
        date_to=date_to,
    )


@router.get("/analytics/export")
async def admin_analytics_export(
    dataset: Literal["sales", "attendance"] = Query(default="sales"),
    branch_id: UUID | None = Query(default=None),
    date_from: date | None = Query(default=None, alias="from"),
    date_to: date | None = Query(default=None, alias="to"),
    current_user: User = Depends(
        require_roles(UserRole.BRANCH_MANAGER, UserRole.SUPER_ADMIN)
    ),
    db: AsyncSession = Depends(get_db),
) -> Response:
    csv_body, filename = await export_analytics_csv(
        db,
        current_user,
        dataset=dataset,
        branch_id=branch_id,
        date_from=date_from,
        date_to=date_to,
    )
    return Response(
        content=csv_body,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/audit-logs", response_model=PaginatedAuditLogResponse)
async def admin_audit_logs(
    branch_id: UUID | None = Query(default=None),
    action: str | None = Query(default=None),
    target_table: str | None = Query(default=None),
    actor_id: UUID | None = Query(default=None),
    search: str | None = Query(default=None),
    date_from: date | None = Query(default=None, alias="from"),
    date_to: date | None = Query(default=None, alias="to"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    output_format: Literal["json", "csv"] = Query(default="json", alias="format"),
    current_user: User = Depends(
        require_roles(UserRole.BRANCH_MANAGER, UserRole.SUPER_ADMIN)
    ),
    db: AsyncSession = Depends(get_db),
) -> PaginatedAuditLogResponse | Response:
    if output_format == "csv":
        csv_body, filename = await export_audit_logs_csv(
            db,
            current_user,
            branch_id=branch_id,
            action=action,
            target_table=target_table,
            actor_id=actor_id,
            search=search,
            date_from=date_from,
            date_to=date_to,
        )
        return Response(
            content=csv_body,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    return await list_audit_logs(
        db,
        current_user,
        branch_id=branch_id,
        action=action,
        target_table=target_table,
        actor_id=actor_id,
        search=search,
        date_from=date_from,
        date_to=date_to,
        page=page,
        page_size=page_size,
    )


@router.get("/audit-logs/export")
async def admin_audit_logs_export(
    branch_id: UUID | None = Query(default=None),
    action: str | None = Query(default=None),
    target_table: str | None = Query(default=None),
    actor_id: UUID | None = Query(default=None),
    search: str | None = Query(default=None),
    date_from: date | None = Query(default=None, alias="from"),
    date_to: date | None = Query(default=None, alias="to"),
    current_user: User = Depends(
        require_roles(UserRole.BRANCH_MANAGER, UserRole.SUPER_ADMIN)
    ),
    db: AsyncSession = Depends(get_db),
) -> Response:
    csv_body, filename = await export_audit_logs_csv(
        db,
        current_user,
        branch_id=branch_id,
        action=action,
        target_table=target_table,
        actor_id=actor_id,
        search=search,
        date_from=date_from,
        date_to=date_to,
    )
    return Response(
        content=csv_body,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/feedback", response_model=PaginatedFeedbackResponse)
async def admin_feedback(
    branch_id: UUID | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(
        require_roles(UserRole.BRANCH_MANAGER, UserRole.SUPER_ADMIN)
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


# ============================================================================
# Super Admin HQ CRUD (/api/v1/admin/manage/*)
# ============================================================================


@router.get("/manage/branches", response_model=list[AdminBranchItem])
async def manage_list_branches(
    _: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[AdminBranchItem]:
    return await list_admin_branches(db)


@router.post(
    "/manage/branches",
    response_model=AdminBranchItem,
    status_code=status.HTTP_201_CREATED,
)
async def manage_create_branch(
    payload: AdminBranchCreateRequest,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> AdminBranchItem:
    ip_address = request.client.host if request.client else None
    return await create_admin_branch(db, current_user, payload, ip_address=ip_address)


@router.patch("/manage/branches/{branch_id}", response_model=AdminBranchItem)
async def manage_update_branch(
    branch_id: UUID,
    payload: AdminBranchUpdateRequest,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> AdminBranchItem:
    ip_address = request.client.host if request.client else None
    return await update_admin_branch(
        db, current_user, branch_id, payload, ip_address=ip_address
    )


@router.get("/manage/plans", response_model=list[AdminPlanItem])
async def manage_list_plans(
    _: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[AdminPlanItem]:
    return await list_admin_plans(db)


@router.post(
    "/manage/plans",
    response_model=AdminPlanItem,
    status_code=status.HTTP_201_CREATED,
)
async def manage_create_plan(
    payload: AdminPlanCreateRequest,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> AdminPlanItem:
    ip_address = request.client.host if request.client else None
    return await create_admin_plan(db, current_user, payload, ip_address=ip_address)


@router.patch("/manage/plans/{plan_id}", response_model=AdminPlanItem)
async def manage_update_plan(
    plan_id: UUID,
    payload: AdminPlanUpdateRequest,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> AdminPlanItem:
    ip_address = request.client.host if request.client else None
    return await update_admin_plan(
        db, current_user, plan_id, payload, ip_address=ip_address
    )


@router.get("/manage/products", response_model=list[AdminProductItem])
async def manage_list_products(
    _: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[AdminProductItem]:
    return await list_admin_products(db)


@router.post(
    "/manage/products",
    response_model=AdminProductItem,
    status_code=status.HTTP_201_CREATED,
)
async def manage_create_product(
    payload: AdminProductCreateRequest,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> AdminProductItem:
    ip_address = request.client.host if request.client else None
    return await create_admin_product(db, current_user, payload, ip_address=ip_address)


@router.patch("/manage/products/{product_id}", response_model=AdminProductItem)
async def manage_update_product(
    product_id: UUID,
    payload: AdminProductUpdateRequest,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> AdminProductItem:
    ip_address = request.client.host if request.client else None
    return await update_admin_product(
        db, current_user, product_id, payload, ip_address=ip_address
    )


@router.get("/manage/staff", response_model=list[AdminStaffItem])
async def manage_list_staff(
    role: UserRole | None = Query(default=None),
    branch_id: UUID | None = Query(default=None),
    status_filter: UserStatus | None = Query(default=None, alias="status"),
    _: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[AdminStaffItem]:
    return await list_admin_staff(
        db,
        role=role,
        branch_id=branch_id,
        status=status_filter,
    )


@router.post(
    "/manage/staff",
    response_model=AdminStaffItem,
    status_code=status.HTTP_201_CREATED,
)
async def manage_create_staff(
    payload: AdminStaffCreateRequest,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> AdminStaffItem:
    ip_address = request.client.host if request.client else None
    return await create_admin_staff(db, current_user, payload, ip_address=ip_address)


@router.patch("/manage/staff/{user_id}", response_model=AdminStaffItem)
async def manage_update_staff(
    user_id: UUID,
    payload: AdminStaffUpdateRequest,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> AdminStaffItem:
    ip_address = request.client.host if request.client else None
    return await update_admin_staff(
        db, current_user, user_id, payload, ip_address=ip_address
    )
