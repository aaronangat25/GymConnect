from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import require_roles
from app.db.session import get_db
from app.models.core import User
from app.models.enums import OrderStatus, ProductCategory, UserRole
from app.schemas.commerce import (
    BranchInventoryResponse,
    InventoryAdjustRequest,
    InventoryItemResponse,
    OrderCreateRequest,
    OrderStatusUpdateRequest,
    OrderSummary,
    PosCheckoutRequest,
    PosCheckoutResponse,
    SweepExpiredResponse,
)
from app.services.commerce_service import (
    adjust_branch_inventory,
    cancel_pickup_order,
    create_pickup_order,
    list_branch_inventory,
    list_my_orders,
    list_order_queue,
    process_pos_checkout,
    sweep_expired_pending_orders,
    update_order_status,
)

router = APIRouter(tags=["Shop, POS & Inventory"])


@router.post(
    "/orders",
    response_model=OrderSummary,
    status_code=status.HTTP_201_CREATED,
)
async def create_order(
    payload: OrderCreateRequest,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.CUSTOMER)),
    db: AsyncSession = Depends(get_db),
) -> OrderSummary:
    ip_address = request.client.host if request.client else None
    return await create_pickup_order(db, current_user, payload, ip_address=ip_address)


@router.get("/orders/my", response_model=list[OrderSummary])
async def get_my_orders(
    current_user: User = Depends(require_roles(UserRole.CUSTOMER)),
    db: AsyncSession = Depends(get_db),
) -> list[OrderSummary]:
    return await list_my_orders(db, current_user)


@router.post("/orders/{order_id}/cancel", response_model=OrderSummary)
async def cancel_my_order(
    order_id: UUID,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.CUSTOMER)),
    db: AsyncSession = Depends(get_db),
) -> OrderSummary:
    ip_address = request.client.host if request.client else None
    return await cancel_pickup_order(db, current_user, order_id, ip_address=ip_address)


@router.post("/orders/sweep-expired", response_model=SweepExpiredResponse)
async def sweep_expired_orders(
    branch_id: UUID | None = Query(default=None),
    current_user: User = Depends(
        require_roles(
            UserRole.INVENTORY_STAFF,
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
        )
    ),
    db: AsyncSession = Depends(get_db),
) -> SweepExpiredResponse:
    from app.core.dependencies import require_branch_scope

    scoped = require_branch_scope(current_user, branch_id)
    return await sweep_expired_pending_orders(db, branch_id=scoped, actor_id=current_user.id)


@router.get("/orders/queue", response_model=list[OrderSummary])
async def get_orders_queue(
    branch_id: UUID | None = Query(default=None),
    status_filter: OrderStatus | None = Query(default=None, alias="status"),
    current_user: User = Depends(
        require_roles(
            UserRole.INVENTORY_STAFF,
            UserRole.FRONT_DESK,
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
        )
    ),
    db: AsyncSession = Depends(get_db),
) -> list[OrderSummary]:
    return await list_order_queue(
        db,
        current_user,
        branch_id=branch_id,
        status_filter=status_filter,
    )


@router.patch("/orders/{order_id}/status", response_model=OrderSummary)
async def patch_order_status(
    order_id: UUID,
    payload: OrderStatusUpdateRequest,
    request: Request,
    current_user: User = Depends(
        require_roles(
            UserRole.INVENTORY_STAFF,
            UserRole.FRONT_DESK,
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
        )
    ),
    db: AsyncSession = Depends(get_db),
) -> OrderSummary:
    ip_address = request.client.host if request.client else None
    return await update_order_status(
        db,
        current_user,
        order_id,
        payload,
        ip_address=ip_address,
    )


@router.post(
    "/pos/checkout",
    response_model=PosCheckoutResponse,
    status_code=status.HTTP_201_CREATED,
)
async def counter_pos_checkout(
    payload: PosCheckoutRequest,
    request: Request,
    current_user: User = Depends(
        require_roles(
            UserRole.FRONT_DESK,
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
        )
    ),
    db: AsyncSession = Depends(get_db),
) -> PosCheckoutResponse:
    ip_address = request.client.host if request.client else None
    return await process_pos_checkout(db, current_user, payload, ip_address=ip_address)


@router.get("/inventory", response_model=BranchInventoryResponse)
async def get_branch_inventory(
    branch_id: UUID | None = Query(default=None),
    category: ProductCategory | None = Query(default=None),
    low_stock_only: bool = Query(default=False),
    expiring_soon_only: bool = Query(default=False),
    search: str | None = Query(default=None),
    current_user: User = Depends(
        require_roles(
            UserRole.INVENTORY_STAFF,
            UserRole.FRONT_DESK,
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
        )
    ),
    db: AsyncSession = Depends(get_db),
) -> BranchInventoryResponse:
    return await list_branch_inventory(
        db,
        current_user,
        branch_id=branch_id,
        category=category,
        low_stock_only=low_stock_only,
        expiring_soon_only=expiring_soon_only,
        search=search,
    )


@router.patch("/inventory/{inventory_id}/adjust", response_model=InventoryItemResponse)
async def patch_branch_inventory(
    inventory_id: UUID,
    payload: InventoryAdjustRequest,
    request: Request,
    current_user: User = Depends(
        require_roles(
            UserRole.INVENTORY_STAFF,
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
        )
    ),
    db: AsyncSession = Depends(get_db),
) -> InventoryItemResponse:
    ip_address = request.client.host if request.client else None
    return await adjust_branch_inventory(
        db,
        current_user,
        inventory_id,
        payload,
        ip_address=ip_address,
    )
