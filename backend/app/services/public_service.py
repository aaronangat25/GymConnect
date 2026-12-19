from collections import defaultdict
from datetime import date
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.models.coaching import CoachBooking, CoachBranch, CoachProfile
from app.models.commerce import BranchInventory, Product
from app.models.core import Branch, User
from app.models.enums import BookingStatus, ProductCategory, UserStatus
from app.models.membership import Membership, MembershipPlan
from app.schemas.public import (
    BranchDetail,
    BranchSummary,
    CoachBranchSummary,
    CoachPublic,
    MembershipPlanPublic,
    NextOpenSlot,
    ShopCatalogResponse,
    ShopProductItem,
)


def _escape_ilike(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _compute_occupancy_percent(inside_count: int, max_capacity: int) -> int:
    if max_capacity <= 0:
        return 0
    return max(0, min(100, round((inside_count / max_capacity) * 100)))


def _branch_to_summary(
    branch: Branch,
    *,
    inside_count: int,
    coach_count: int,
) -> BranchSummary:
    return BranchSummary(
        id=branch.id,
        code=branch.code,
        name=branch.name,
        slug=branch.slug,
        address=branch.address,
        city=branch.city,
        latitude=float(branch.latitude),
        longitude=float(branch.longitude),
        phone=branch.phone,
        email=branch.email,
        opening_hours=dict(branch.opening_hours_json or {}),
        amenities=list(branch.amenities_json or []),
        max_capacity=branch.max_capacity,
        inside_count=inside_count,
        occupancy_percent=_compute_occupancy_percent(inside_count, branch.max_capacity),
        coach_count=coach_count,
    )


async def list_branches(db: AsyncSession) -> list[BranchSummary]:
    branches_result = await db.execute(
        select(Branch).where(Branch.is_active.is_(True)).order_by(Branch.code.asc())
    )
    branches = list(branches_result.scalars().all())
    if not branches:
        return []

    inside_rows = await db.execute(
        select(Membership.current_branch_id, func.count(Membership.id))
        .where(
            Membership.is_inside.is_(True),
            Membership.current_branch_id.is_not(None),
        )
        .group_by(Membership.current_branch_id)
    )
    inside_by_branch: dict[UUID, int] = {
        branch_id: int(count) for branch_id, count in inside_rows.all() if branch_id is not None
    }

    coach_rows = await db.execute(
        select(CoachBranch.branch_id, func.count(func.distinct(CoachBranch.coach_profile_id)))
        .join(CoachProfile, CoachProfile.id == CoachBranch.coach_profile_id)
        .join(User, User.id == CoachProfile.user_id)
        .where(
            CoachProfile.is_active.is_(True),
            User.status == UserStatus.ACTIVE,
        )
        .group_by(CoachBranch.branch_id)
    )
    coach_count_by_branch: dict[UUID, int] = {
        branch_id: int(count) for branch_id, count in coach_rows.all()
    }

    return [
        _branch_to_summary(
            branch,
            inside_count=inside_by_branch.get(branch.id, 0),
            coach_count=coach_count_by_branch.get(branch.id, 0),
        )
        for branch in branches
    ]


async def get_branch_by_slug(db: AsyncSession, slug: str) -> BranchDetail:
    branch = await db.scalar(
        select(Branch).where(Branch.slug == slug, Branch.is_active.is_(True))
    )
    if branch is None:
        raise AppError(
            status_code=404,
            code="BRANCH_NOT_FOUND",
            message=f"Branch '{slug}' was not found.",
        )

    inside_count = int(
        await db.scalar(
            select(func.count(Membership.id)).where(
                Membership.is_inside.is_(True),
                Membership.current_branch_id == branch.id,
            )
        )
        or 0
    )
    coaches = await list_coaches(db, branch_id=branch.id)
    summary = _branch_to_summary(
        branch,
        inside_count=inside_count,
        coach_count=len(coaches),
    )
    return BranchDetail(**summary.model_dump(), coaches=coaches)


async def list_plans(db: AsyncSession) -> list[MembershipPlanPublic]:
    result = await db.execute(
        select(MembershipPlan)
        .where(MembershipPlan.is_active.is_(True))
        .order_by(
            MembershipPlan.is_walk_in.desc(),
            MembershipPlan.access_scope.asc(),
            MembershipPlan.duration_days.asc(),
        )
    )
    plans = list(result.scalars().all())
    return [
        MembershipPlanPublic(
            id=plan.id,
            code=plan.code,
            name=plan.name,
            description=plan.description,
            duration_days=plan.duration_days,
            price_php=plan.price_php,
            access_scope=plan.access_scope,
            is_walk_in=plan.is_walk_in,
            features=list(plan.features_json or []),
        )
        for plan in plans
    ]


async def list_coaches(
    db: AsyncSession,
    *,
    branch_id: UUID | None = None,
    specialty: str | None = None,
) -> list[CoachPublic]:
    stmt = (
        select(CoachProfile, User)
        .join(User, User.id == CoachProfile.user_id)
        .where(
            CoachProfile.is_active.is_(True),
            User.status == UserStatus.ACTIVE,
        )
        .order_by(User.full_name.asc())
    )

    if branch_id is not None:
        branch_subquery = select(CoachBranch.coach_profile_id).where(
            CoachBranch.branch_id == branch_id
        )
        stmt = stmt.where(CoachProfile.id.in_(branch_subquery))

    if specialty and specialty.strip():
        pattern = f"%{_escape_ilike(specialty.strip())}%"
        stmt = stmt.where(CoachProfile.specialty.ilike(pattern, escape="\\"))

    rows = (await db.execute(stmt)).all()
    if not rows:
        return []

    profile_ids = [profile.id for profile, _ in rows]
    coach_user_ids = [user.id for _, user in rows]

    branch_link_rows = (
        await db.execute(
            select(CoachBranch, Branch)
            .join(Branch, Branch.id == CoachBranch.branch_id)
            .where(
                CoachBranch.coach_profile_id.in_(profile_ids),
                Branch.is_active.is_(True),
            )
            .order_by(CoachBranch.is_primary.desc(), Branch.code.asc())
        )
    ).all()

    branches_by_profile: dict[UUID, list[CoachBranchSummary]] = defaultdict(list)
    for link, branch in branch_link_rows:
        branches_by_profile[link.coach_profile_id].append(
            CoachBranchSummary(
                id=branch.id,
                code=branch.code,
                name=branch.name,
                is_primary=link.is_primary,
            )
        )

    today = date.today()
    slot_rows = (
        await db.execute(
            select(CoachBooking, Branch.name)
            .join(Branch, Branch.id == CoachBooking.branch_id)
            .where(
                CoachBooking.coach_id.in_(coach_user_ids),
                CoachBooking.status == BookingStatus.AVAILABLE,
                CoachBooking.session_date >= today,
            )
            .order_by(
                CoachBooking.session_date.asc(),
                CoachBooking.start_time.asc(),
            )
        )
    ).all()

    slots_by_coach: dict[UUID, list[NextOpenSlot]] = defaultdict(list)
    for booking, branch_name in slot_rows:
        slots_by_coach[booking.coach_id].append(
            NextOpenSlot(
                slot_id=booking.id,
                branch_id=booking.branch_id,
                branch_name=branch_name,
                session_date=booking.session_date,
                start_time=booking.start_time,
                end_time=booking.end_time,
            )
        )

    coaches: list[CoachPublic] = []
    for profile, user in rows:
        open_slots = slots_by_coach.get(user.id, [])
        coaches.append(
            CoachPublic(
                id=profile.id,
                user_id=user.id,
                full_name=user.full_name,
                specialty=profile.specialty,
                bio=profile.bio,
                certifications=profile.certifications,
                hourly_rate_php=profile.hourly_rate_php,
                avatar_url=profile.avatar_url,
                branches=branches_by_profile.get(profile.id, []),
                upcoming_open_slots_count=len(open_slots),
                next_open_slot=open_slots[0] if open_slots else None,
            )
        )

    return coaches


async def list_shop_products(
    db: AsyncSession,
    *,
    branch_id: UUID | None = None,
    category: ProductCategory | None = None,
    search: str | None = None,
) -> ShopCatalogResponse:
    if branch_id is None:
        branch = await db.scalar(
            select(Branch).where(Branch.is_active.is_(True)).order_by(Branch.code.asc()).limit(1)
        )
    else:
        branch = await db.scalar(
            select(Branch).where(Branch.id == branch_id, Branch.is_active.is_(True))
        )

    if branch is None:
        raise AppError(
            status_code=404,
            code="BRANCH_NOT_FOUND",
            message="Requested pickup branch was not found.",
        )

    stmt = (
        select(Product, BranchInventory)
        .join(BranchInventory, BranchInventory.product_id == Product.id)
        .where(
            BranchInventory.branch_id == branch.id,
            Product.is_active.is_(True),
        )
        .order_by(Product.category.asc(), Product.name.asc(), Product.sku.asc())
    )

    if category is not None:
        stmt = stmt.where(Product.category == category)

    if search and search.strip():
        pattern = f"%{_escape_ilike(search.strip())}%"
        stmt = stmt.where(
            or_(
                Product.name.ilike(pattern, escape="\\"),
                Product.description.ilike(pattern, escape="\\"),
                Product.variant_label.ilike(pattern, escape="\\"),
            )
        )

    rows = (await db.execute(stmt)).all()
    items = [
        ShopProductItem(
            id=product.id,
            sku=product.sku,
            name=product.name,
            category=product.category,
            variant_label=product.variant_label,
            description=product.description,
            nutrition_facts=product.nutrition_facts_json,
            price_php=product.price_php,
            image_url=product.image_url,
            stock_qty=inventory.stock_qty,
            low_stock_threshold=inventory.low_stock_threshold,
            is_low_stock=inventory.stock_qty <= inventory.low_stock_threshold,
            nearest_expiry_date=inventory.nearest_expiry_date,
        )
        for product, inventory in rows
    ]

    return ShopCatalogResponse(
        branch_id=branch.id,
        branch_name=branch.name,
        items=items,
    )
