from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.models.enums import ProductCategory
from app.schemas.public import (
    BranchDetail,
    BranchSummary,
    CoachPublic,
    MembershipPlanPublic,
    ShopCatalogResponse,
)
from app.services.public_service import (
    get_branch_by_slug,
    list_branches,
    list_coaches,
    list_plans,
    list_shop_products,
)

router = APIRouter(tags=["Public Catalog"])


@router.get("/branches", response_model=list[BranchSummary])
async def get_branches(db: AsyncSession = Depends(get_db)) -> list[BranchSummary]:
    return await list_branches(db)


@router.get("/branches/{slug}", response_model=BranchDetail)
async def get_branch_detail(
    slug: str,
    db: AsyncSession = Depends(get_db),
) -> BranchDetail:
    return await get_branch_by_slug(db, slug)


@router.get("/plans", response_model=list[MembershipPlanPublic])
async def get_plans(db: AsyncSession = Depends(get_db)) -> list[MembershipPlanPublic]:
    return await list_plans(db)


@router.get("/coaches", response_model=list[CoachPublic])
async def get_coaches(
    branch_id: UUID | None = Query(default=None),
    specialty: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> list[CoachPublic]:
    return await list_coaches(db, branch_id=branch_id, specialty=specialty)


@router.get("/shop/products", response_model=ShopCatalogResponse)
async def get_shop_products(
    branch_id: UUID | None = Query(default=None),
    category: ProductCategory | None = Query(default=None),
    search: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> ShopCatalogResponse:
    return await list_shop_products(
        db,
        branch_id=branch_id,
        category=category,
        search=search,
    )
