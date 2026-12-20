from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import delete, func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models import (
    AccessLog,
    AccessScope,
    AuditLog,
    BookingStatus,
    Branch,
    BranchInventory,
    CoachBooking,
    CoachBranch,
    CoachProfile,
    EntryMethod,
    MemberFeedback,
    Membership,
    MembershipFreeze,
    MembershipPlan,
    MembershipStatus,
    Notification,
    Order,
    OrderItem,
    OrderStatus,
    OrderType,
    Payment,
    PaymentMethod,
    PaymentRefType,
    PaymentStatus,
    Product,
    ProductCategory,
    RefreshToken,
    ScanResult,
    User,
    UserRole,
    UserStatus,
)

# Shared demo password across seeded portfolio role accounts (never used for real deployments)
DEMO_PASSWORD = "IronPulse2026!"

BRANCH_IDS: dict[str, UUID] = {
    "IP-BAC": UUID("11111111-1111-4111-8111-111111111101"),
    "IP-ALA": UUID("11111111-1111-4111-8111-111111111102"),
    "IP-MAK": UUID("11111111-1111-4111-8111-111111111103"),
    "IP-BGC": UUID("11111111-1111-4111-8111-111111111104"),
}


async def clear_all_operational_data(db: AsyncSession) -> None:
    """Remove all records in FK-safe dependency order inside an active transaction."""
    bind = db.get_bind()
    if bind is not None and bind.dialect.name == "postgresql":
        await db.execute(
            text("SELECT set_config('gymconnect.allow_demo_reset', 'true', true)")
        )
    for model in (
        AuditLog,
        MemberFeedback,
        Notification,
        Payment,
        OrderItem,
        Order,
        BranchInventory,
        Product,
        CoachBooking,
        CoachBranch,
        CoachProfile,
        AccessLog,
        MembershipFreeze,
        Membership,
        MembershipPlan,
        RefreshToken,
        User,
        Branch,
    ):
        await db.execute(delete(model))


async def seed_demo_data(db: AsyncSession, *, force_reset: bool = False) -> dict[str, int]:
    """Deterministically seed 4 IronPulse Fitness branches, 6 plans, 6 roles, and rich demo data.

    When `force_reset=False`, seeding is idempotent and skips if branches already exist.
    """
    existing_count = await db.scalar(select(func.count()).select_from(Branch))
    if existing_count and not force_reset:
        plans_count = await db.scalar(select(func.count()).select_from(MembershipPlan)) or 0
        users_count = await db.scalar(select(func.count()).select_from(User)) or 0
        products_count = await db.scalar(select(func.count()).select_from(Product)) or 0
        return {
            "branches_seeded": int(existing_count),
            "plans_seeded": int(plans_count),
            "users_seeded": int(users_count),
            "products_seeded": int(products_count),
        }

    if force_reset:
        await clear_all_operational_data(db)

    now = datetime.now(UTC)
    today = date.today()
    pw_hash = hash_password(DEMO_PASSWORD)

    # 1. Seed 4 Multi-Branch Locations (Cavite & Metro Manila)
    branches = [
        Branch(
            id=BRANCH_IDS["IP-BAC"],
            code="IP-BAC",
            name="IronPulse Bacoor Flagship",
            slug="bacoor-flagship",
            address="Aguinaldo Highway, Molino Boulevard Junction, Bacoor City, Cavite",
            city="Bacoor City",
            latitude=Decimal("14.446500"),
            longitude=Decimal("120.958900"),
            phone="+63 46 417 2040",
            email="bacoor@ironpulse.ph",
            opening_hours_json={"daily": "06:00 - 22:00", "is_24_7": False},
            amenities_json=[
                "Calibrated Strength Zone",
                "Turf Conditioning Track",
                "Recovery Lounge",
                "Supplement & Gear Bar",
            ],
            max_capacity=90,
            is_active=True,
        ),
        Branch(
            id=BRANCH_IDS["IP-ALA"],
            code="IP-ALA",
            name="IronPulse Alabang Town",
            slug="alabang-town",
            address="Commerce Avenue, Madrigal Business Park, Alabang, Muntinlupa",
            city="Muntinlupa City",
            latitude=Decimal("14.423900"),
            longitude=Decimal("121.028100"),
            phone="+63 2 8842 1190",
            email="alabang@ironpulse.ph",
            opening_hours_json={"daily": "05:30 - 23:00", "is_24_7": False},
            amenities_json=[
                "Olympic Lifting Platforms",
                "Cardio Deck",
                "Personal Coaching Studio",
                "Executive Showers",
            ],
            max_capacity=110,
            is_active=True,
        ),
        Branch(
            id=BRANCH_IDS["IP-MAK"],
            code="IP-MAK",
            name="IronPulse Makati CBD",
            slug="makati-cbd",
            address="Ayala Avenue corner Rufino Street, Legazpi Village, Makati City",
            city="Makati City",
            latitude=Decimal("14.557200"),
            longitude=Decimal("121.021800"),
            phone="+63 2 8894 5520",
            email="makati@ironpulse.ph",
            opening_hours_json={"daily": "05:00 - 23:00", "is_24_7": False},
            amenities_json=[
                "Executive Locker Suites",
                "Express HIIT Zone",
                "Protein Pickup Counter",
                "Towel Service",
            ],
            max_capacity=120,
            is_active=True,
        ),
        Branch(
            id=BRANCH_IDS["IP-BGC"],
            code="IP-BGC",
            name="IronPulse BGC High Street",
            slug="bgc-high-street",
            address="9th Avenue corner High Street South, Bonifacio Global City, Taguig",
            city="Taguig City",
            latitude=Decimal("14.549400"),
            longitude=Decimal("121.050900"),
            phone="+63 2 8775 8800",
            email="bgc@ironpulse.ph",
            opening_hours_json={"daily": "Open 24/7", "is_24_7": True},
            amenities_json=[
                "24/7 Smart QR Access",
                "Biomechanics Coaching Lab",
                "Flagship Apparel Store",
                "Cold Plunge & Recovery",
            ],
            max_capacity=150,
            is_active=True,
        ),
    ]
    db.add_all(branches)

    # 2. Seed 6 Membership Plans (Walk-In + Single-Branch + All-Branch Pro)
    plans = [
        MembershipPlan(
            code="WALKIN-1D",
            name="One-Day Walk-In Pass",
            description="Single-day full facility access at your chosen IronPulse club.",
            duration_days=1,
            price_php=Decimal("150.00"),
            access_scope=AccessScope.SINGLE_BRANCH,
            is_walk_in=True,
            features_json=["Full floor & locker access", "Single-day QR entry slip", "No contract"],
        ),
        MembershipPlan(
            code="STD-MONTHLY",
            name="Monthly Standard",
            description="Unlimited access at your selected home branch with mobile QR pass.",
            duration_days=30,
            price_php=Decimal("1200.00"),
            access_scope=AccessScope.SINGLE_BRANCH,
            is_walk_in=False,
            features_json=[
                "Unlimited home-branch access",
                "Dynamic 60s mobile QR entry",
                "Coach booking eligibility",
            ],
        ),
        MembershipPlan(
            code="STD-QUARTERLY",
            name="Quarterly Standard",
            description="90-day home-branch membership saving ₱400 compared to monthly.",
            duration_days=90,
            price_php=Decimal("3200.00"),
            access_scope=AccessScope.SINGLE_BRANCH,
            is_walk_in=False,
            features_json=[
                "Save ₱400 vs. monthly",
                "1 complimentary freeze request",
                "Priority online pickup orders",
            ],
        ),
        MembershipPlan(
            code="STD-ANNUAL",
            name="Annual Standard",
            description="365 days of dedicated home-branch training with maximum savings.",
            duration_days=365,
            price_php=Decimal("11500.00"),
            access_scope=AccessScope.SINGLE_BRANCH,
            is_walk_in=False,
            features_json=[
                "Save ₱2,900 vs. monthly",
                "Up to 30 freeze days/year",
                "1 free coach assessment session",
            ],
        ),
        MembershipPlan(
            code="PRO-MONTHLY",
            name="Monthly All-Branch Pro",
            description="Train seamlessly across Bacoor, Alabang, Makati CBD, and 24/7 BGC.",
            duration_days=30,
            price_php=Decimal("1800.00"),
            access_scope=AccessScope.ALL_BRANCHES,
            is_walk_in=False,
            features_json=[
                "All 4 IronPulse branches + 24/7 BGC",
                "Multi-branch QR roaming",
                "Book coaches at any club",
            ],
        ),
        MembershipPlan(
            code="PRO-QUARTERLY",
            name="Quarterly All-Branch Pro",
            description="Our flagship 90-day multi-branch pass for athletes on the move.",
            duration_days=90,
            price_php=Decimal("4900.00"),
            access_scope=AccessScope.ALL_BRANCHES,
            is_walk_in=False,
            features_json=[
                "Save ₱500 vs. monthly Pro",
                "All 4 branches including 24/7 BGC",
                "Recovery lounge & priority coaching slots",
            ],
        ),
    ]
    db.add_all(plans)
    await db.flush()
    plan_by_code = {plan.code: plan for plan in plans}

    # 3. Seed 6 Portfolio Demo Role Accounts + Extra Coaches & Members
    super_admin = User(
        full_name="Rafael Navarro",
        email="admin@ironpulse.ph",
        phone="+639171000001",
        password_hash=pw_hash,
        role=UserRole.SUPER_ADMIN,
        branch_id=None,
        status=UserStatus.ACTIVE,
        consent_accepted_at=now,
    )
    manager_bacoor = User(
        full_name="Camille Soriano",
        email="manager.bacoor@ironpulse.ph",
        phone="+639171000002",
        password_hash=pw_hash,
        role=UserRole.BRANCH_MANAGER,
        branch_id=BRANCH_IDS["IP-BAC"],
        status=UserStatus.ACTIVE,
        consent_accepted_at=now,
    )
    desk_bacoor = User(
        full_name="Jessa Cruz",
        email="desk.bacoor@ironpulse.ph",
        phone="+639171000003",
        password_hash=pw_hash,
        role=UserRole.FRONT_DESK,
        branch_id=BRANCH_IDS["IP-BAC"],
        status=UserStatus.ACTIVE,
        consent_accepted_at=now,
    )
    inventory_bacoor = User(
        full_name="Paolo Mendoza",
        email="inventory.bacoor@ironpulse.ph",
        phone="+639171000004",
        password_hash=pw_hash,
        role=UserRole.INVENTORY_STAFF,
        branch_id=BRANCH_IDS["IP-BAC"],
        status=UserStatus.ACTIVE,
        consent_accepted_at=now,
    )
    coach_marco = User(
        full_name="Marco Reyes",
        email="coach.marco@ironpulse.ph",
        phone="+639171000005",
        password_hash=pw_hash,
        role=UserRole.COACH,
        branch_id=BRANCH_IDS["IP-BAC"],
        status=UserStatus.ACTIVE,
        consent_accepted_at=now,
    )
    coach_bianca = User(
        full_name="Bianca Lim",
        email="coach.bianca@ironpulse.ph",
        phone="+639171000006",
        password_hash=pw_hash,
        role=UserRole.COACH,
        branch_id=BRANCH_IDS["IP-MAK"],
        status=UserStatus.ACTIVE,
        consent_accepted_at=now,
    )
    member_alex = User(
        full_name="Alex Rivera",
        email="member.alex@ironpulse.ph",
        phone="+639171000007",
        password_hash=pw_hash,
        role=UserRole.CUSTOMER,
        branch_id=BRANCH_IDS["IP-BAC"],
        status=UserStatus.ACTIVE,
        consent_accepted_at=now,
    )
    member_maria = User(
        full_name="Maria Santos",
        email="maria.santos@ironpulse.ph",
        phone="+639171000008",
        password_hash=pw_hash,
        role=UserRole.CUSTOMER,
        branch_id=BRANCH_IDS["IP-BAC"],
        status=UserStatus.ACTIVE,
        consent_accepted_at=now,
    )
    member_carlo = User(
        full_name="Carlo Dizon",
        email="carlo.dizon@ironpulse.ph",
        phone="+639171000009",
        password_hash=pw_hash,
        role=UserRole.CUSTOMER,
        branch_id=BRANCH_IDS["IP-MAK"],
        status=UserStatus.ACTIVE,
        consent_accepted_at=now,
    )

    users = [
        super_admin,
        manager_bacoor,
        desk_bacoor,
        inventory_bacoor,
        coach_marco,
        coach_bianca,
        member_alex,
        member_maria,
        member_carlo,
    ]
    db.add_all(users)
    await db.flush()

    # 4. Seed Coach Profiles & Multi-Branch Links
    profile_marco = CoachProfile(
        user_id=coach_marco.id,
        specialty="Strength & Powerlifting",
        bio=(
            "NSCA-CSCS coach focused on barbell mechanics, "
            "progressive overload, and injury prevention."
        ),
        certifications="NSCA-CSCS, Philippine Powerlifting Level 2",
        hourly_rate_php=Decimal("950.00"),
        is_active=True,
    )
    profile_bianca = CoachProfile(
        user_id=coach_bianca.id,
        specialty="HIIT, Mobility & Athletic Conditioning",
        bio=(
            "Former collegiate track athlete helping busy professionals "
            "build endurance and lean muscle."
        ),
        certifications="ACE-CPT, Precision Nutrition L1",
        hourly_rate_php=Decimal("1100.00"),
        is_active=True,
    )
    db.add_all([profile_marco, profile_bianca])
    await db.flush()

    db.add_all(
        [
            CoachBranch(
                coach_profile_id=profile_marco.id,
                branch_id=BRANCH_IDS["IP-BAC"],
                is_primary=True,
            ),
            CoachBranch(
                coach_profile_id=profile_marco.id,
                branch_id=BRANCH_IDS["IP-ALA"],
                is_primary=False,
            ),
            CoachBranch(
                coach_profile_id=profile_bianca.id,
                branch_id=BRANCH_IDS["IP-MAK"],
                is_primary=True,
            ),
            CoachBranch(
                coach_profile_id=profile_bianca.id,
                branch_id=BRANCH_IDS["IP-BGC"],
                is_primary=False,
            ),
        ]
    )

    # 5. Seed Active, Expired, and Inside-Gym Memberships
    mem_alex = Membership(
        user_id=member_alex.id,
        plan_id=plan_by_code["PRO-QUARTERLY"].id,
        home_branch_id=BRANCH_IDS["IP-BAC"],
        start_date=today - timedelta(days=25),
        end_date=today + timedelta(days=65),
        status=MembershipStatus.ACTIVE,
        is_inside=False,
    )
    mem_maria = Membership(
        user_id=member_maria.id,
        plan_id=plan_by_code["STD-MONTHLY"].id,
        home_branch_id=BRANCH_IDS["IP-BAC"],
        start_date=today - timedelta(days=10),
        end_date=today + timedelta(days=20),
        status=MembershipStatus.ACTIVE,
        is_inside=True,
        current_branch_id=BRANCH_IDS["IP-BAC"],
    )
    mem_carlo = Membership(
        user_id=member_carlo.id,
        plan_id=plan_by_code["STD-MONTHLY"].id,
        home_branch_id=BRANCH_IDS["IP-MAK"],
        start_date=today - timedelta(days=45),
        end_date=today - timedelta(days=15),
        status=MembershipStatus.EXPIRED,
        is_inside=False,
    )
    db.add_all([mem_alex, mem_maria, mem_carlo])
    await db.flush()

    # 6. Seed Sample Entrance Access Logs
    db.add_all(
        [
            AccessLog(
                membership_id=mem_alex.id,
                branch_id=BRANCH_IDS["IP-BAC"],
                entry_method=EntryMethod.QR_ENTRY,
                scan_result=ScanResult.ALLOW,
                scanned_at=now - timedelta(days=1, hours=3),
            ),
            AccessLog(
                membership_id=mem_maria.id,
                branch_id=BRANCH_IDS["IP-BAC"],
                entry_method=EntryMethod.QR_ENTRY,
                scan_result=ScanResult.ALLOW,
                scanned_at=now - timedelta(hours=1),
            ),
            AccessLog(
                membership_id=mem_carlo.id,
                branch_id=BRANCH_IDS["IP-MAK"],
                entry_method=EntryMethod.QR_ENTRY,
                scan_result=ScanResult.DENY,
                deny_reason="EXPIRED",
                scanned_at=now - timedelta(minutes=35),
            ),
        ]
    )

    # 7. Seed Coach Slots & Sample Booking
    db.add_all(
        [
            CoachBooking(
                coach_id=coach_marco.id,
                customer_id=member_alex.id,
                branch_id=BRANCH_IDS["IP-BAC"],
                session_date=today + timedelta(days=1),
                start_time=time(9, 0),
                end_time=time(10, 0),
                status=BookingStatus.ACCEPTED,
                progress_notes="Focus on squat depth and bracing cues.",
            ),
            CoachBooking(
                coach_id=coach_marco.id,
                customer_id=None,
                branch_id=BRANCH_IDS["IP-BAC"],
                session_date=today + timedelta(days=2),
                start_time=time(14, 0),
                end_time=time(15, 0),
                status=BookingStatus.AVAILABLE,
            ),
            CoachBooking(
                coach_id=coach_bianca.id,
                customer_id=None,
                branch_id=BRANCH_IDS["IP-MAK"],
                session_date=today + timedelta(days=2),
                start_time=time(18, 0),
                end_time=time(19, 0),
                status=BookingStatus.AVAILABLE,
            ),
        ]
    )

    # 8. Seed 8 Products & Multi-Branch Inventory (with low-stock + near-expiry items)
    products_spec: list[dict[str, Any]] = [
        {
            "sku": "SUP-WHEY-CHOC-2LB",
            "name": "IronPulse Whey Isolate 2lb",
            "category": ProductCategory.SUPPLEMENT,
            "variant_label": "Rich Chocolate",
            "description": (
                "Fast-absorbing 25g protein per scoop with low carbs "
                "for post-workout recovery."
            ),
            "nutrition_facts_json": {"serving_size": "32g", "protein_g": 25, "calories": 120},
            "price_php": Decimal("1850.00"),
            "expiry_days": 140,
            "stock_by_branch": {"IP-BAC": 3, "IP-ALA": 14, "IP-MAK": 11, "IP-BGC": 18},
        },
        {
            "sku": "SUP-CREATINE-300G",
            "name": "Micronized Creatine Monohydrate 300g",
            "category": ProductCategory.SUPPLEMENT,
            "variant_label": "Unflavored",
            "description": (
                "Pure 5g micronized creatine monohydrate supporting "
                "strength and power output."
            ),
            "nutrition_facts_json": {"serving_size": "5g", "creatine_g": 5, "servings": 60},
            "price_php": Decimal("950.00"),
            "expiry_days": 220,
            "stock_by_branch": {"IP-BAC": 14, "IP-ALA": 9, "IP-MAK": 16, "IP-BGC": 20},
        },
        {
            "sku": "SUP-PREWORK-BERRY",
            "name": "PulseIgnite Pre-Workout 30 Servings",
            "category": ProductCategory.SUPPLEMENT,
            "variant_label": "Wild Berry",
            "description": (
                "Clean energy blend with L-citrulline, beta-alanine, "
                "and 200mg natural caffeine."
            ),
            "nutrition_facts_json": {"serving_size": "10g", "caffeine_mg": 200, "calories": 10},
            "price_php": Decimal("1290.00"),
            "expiry_days": 22,  # Intentionally near-expiry to demonstrate inventory alert
            "stock_by_branch": {"IP-BAC": 6, "IP-ALA": 8, "IP-MAK": 4, "IP-BGC": 12},
        },
        {
            "sku": "APP-TEE-BLK-M",
            "name": "IronPulse Dry-Fit Training Tee",
            "category": ProductCategory.APPAREL,
            "variant_label": "Size M — Obsidian",
            "description": "Breathable sweat-wicking athletic jersey with laser-cut ventilation.",
            "nutrition_facts_json": None,
            "price_php": Decimal("490.00"),
            "expiry_days": None,
            "stock_by_branch": {"IP-BAC": 16, "IP-ALA": 12, "IP-MAK": 10, "IP-BGC": 22},
        },
        {
            "sku": "APP-TEE-BLK-L",
            "name": "IronPulse Dry-Fit Training Tee",
            "category": ProductCategory.APPAREL,
            "variant_label": "Size L — Obsidian",
            "description": "Breathable sweat-wicking athletic jersey with laser-cut ventilation.",
            "nutrition_facts_json": None,
            "price_php": Decimal("490.00"),
            "expiry_days": None,
            "stock_by_branch": {"IP-BAC": 18, "IP-ALA": 15, "IP-MAK": 14, "IP-BGC": 19},
        },
        {
            "sku": "APP-SHORTS-L",
            "name": "IronPulse 7-Inch Flex Shorts",
            "category": ProductCategory.APPAREL,
            "variant_label": "Size L — Slate",
            "description": "Four-way stretch training shorts with zippered phone pocket.",
            "nutrition_facts_json": None,
            "price_php": Decimal("750.00"),
            "expiry_days": None,
            "stock_by_branch": {"IP-BAC": 9, "IP-ALA": 11, "IP-MAK": 7, "IP-BGC": 15},
        },
        {
            "sku": "ACC-STRAPS-PRO",
            "name": "Padded Lifting Straps (Pair)",
            "category": ProductCategory.ACCESSORY,
            "variant_label": "Standard",
            "description": (
                "Heavy-duty cotton webbing with neoprene wrist cushioning "
                "for deadlifts and rows."
            ),
            "nutrition_facts_json": None,
            "price_php": Decimal("320.00"),
            "expiry_days": None,
            "stock_by_branch": {"IP-BAC": 11, "IP-ALA": 14, "IP-MAK": 8, "IP-BGC": 17},
        },
        {
            "sku": "ACC-SHAKER-700ML",
            "name": "IronPulse Insulated Shaker Bottle 700ml",
            "category": ProductCategory.ACCESSORY,
            "variant_label": "Emerald / Matte Black",
            "description": "Leak-proof BPA-free stainless steel shaker with wire whisk ball.",
            "nutrition_facts_json": None,
            "price_php": Decimal("450.00"),
            "expiry_days": None,
            "stock_by_branch": {"IP-BAC": 4, "IP-ALA": 10, "IP-MAK": 9, "IP-BGC": 16},
        },
    ]

    product_models: list[Product] = []
    for item in products_spec:
        product_models.append(
            Product(
                sku=item["sku"],
                name=item["name"],
                category=item["category"],
                variant_label=item["variant_label"],
                description=item["description"],
                nutrition_facts_json=item["nutrition_facts_json"],
                price_php=item["price_php"],
                is_active=True,
            )
        )
    db.add_all(product_models)
    await db.flush()

    inventory_rows: list[BranchInventory] = []
    for product, item in zip(product_models, products_spec, strict=True):
        expiry_date = (
            today + timedelta(days=item["expiry_days"])
            if item["expiry_days"] is not None
            else None
        )
        for branch_code, qty in item["stock_by_branch"].items():
            inventory_rows.append(
                BranchInventory(
                    branch_id=BRANCH_IDS[branch_code],
                    product_id=product.id,
                    stock_qty=qty,
                    low_stock_threshold=5,
                    nearest_expiry_date=expiry_date,
                )
            )
    db.add_all(inventory_rows)

    # 9. Seed Sample Pickup Order, Payments, Notification, Feedback & Audit Log
    sample_order = Order(
        order_code="IP-BAC-1001",
        branch_id=BRANCH_IDS["IP-BAC"],
        customer_id=member_alex.id,
        processed_by=inventory_bacoor.id,
        order_type=OrderType.ONLINE_PICKUP,
        total_amount_php=Decimal("1850.00"),
        order_status=OrderStatus.READY_FOR_PICKUP,
    )
    db.add(sample_order)
    await db.flush()

    db.add(
        OrderItem(
            order_id=sample_order.id,
            product_id=product_models[0].id,
            quantity=1,
            unit_price_php=Decimal("1850.00"),
            subtotal_php=Decimal("1850.00"),
        )
    )

    db.add_all(
        [
            Payment(
                receipt_number="RCP-IP-2026-0001",
                branch_id=BRANCH_IDS["IP-BAC"],
                user_id=member_alex.id,
                reference_type=PaymentRefType.MEMBERSHIP,
                reference_id=mem_alex.id,
                amount_php=Decimal("4900.00"),
                payment_method=PaymentMethod.GCASH,
                gateway_ref="SIM-GCASH-99001",
                status=PaymentStatus.PAID,
                paid_at=now - timedelta(days=25),
            ),
            Payment(
                receipt_number="RCP-IP-2026-0002",
                branch_id=BRANCH_IDS["IP-BAC"],
                user_id=member_alex.id,
                reference_type=PaymentRefType.ORDER,
                reference_id=sample_order.id,
                amount_php=Decimal("1850.00"),
                payment_method=PaymentMethod.MAYA,
                gateway_ref="SIM-MAYA-99002",
                status=PaymentStatus.PAID,
                paid_at=now - timedelta(hours=3),
            ),
        ]
    )

    db.add(
        Notification(
            user_id=member_alex.id,
            branch_id=BRANCH_IDS["IP-BAC"],
            channel="in_app",
            type="order_ready",
            title="Order IP-BAC-1001 is Ready for Pickup",
            body="Present code IP-BAC-1001 at the IronPulse Bacoor Flagship counter.",
            is_read=False,
            sent_at=now - timedelta(hours=1),
        )
    )

    db.add(
        MemberFeedback(
            user_id=member_alex.id,
            branch_id=BRANCH_IDS["IP-BAC"],
            rating=5,
            comment="Super smooth 60-second QR entry and clean lifting platforms!",
        )
    )

    db.add(
        AuditLog(
            actor_id=super_admin.id,
            branch_id=BRANCH_IDS["IP-BAC"],
            action="DEMO_SEED_INITIALIZED",
            target_table="branches",
            target_id="4_branches",
            old_value=None,
            new_value={"branches": 4, "plans": len(plans), "products": len(product_models)},
            ip_address="127.0.0.1",
        )
    )

    await db.commit()
    return {
        "branches_seeded": len(branches),
        "plans_seeded": len(plans),
        "users_seeded": len(users),
        "products_seeded": len(product_models),
    }
