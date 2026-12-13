"""Initial 18-table multi-branch GymConnect schema

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-13 13:30:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0001_initial_schema"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    user_role = postgresql.ENUM(
        "customer",
        "coach",
        "front_desk",
        "inventory_staff",
        "branch_manager",
        "super_admin",
        name="user_role",
    )
    user_status = postgresql.ENUM(
        "pending_verification",
        "active",
        "suspended",
        name="user_status",
    )
    access_scope = postgresql.ENUM("single_branch", "all_branches", name="access_scope")
    membership_status = postgresql.ENUM(
        "pending",
        "active",
        "frozen",
        "expired",
        "cancelled",
        name="membership_status",
    )
    freeze_status = postgresql.ENUM(
        "pending",
        "approved",
        "rejected",
        "completed",
        name="freeze_status",
    )
    entry_method = postgresql.ENUM(
        "qr_entry",
        "qr_exit",
        "manual_override",
        name="entry_method",
    )
    scan_result = postgresql.ENUM("allow", "deny", name="scan_result")
    booking_status = postgresql.ENUM(
        "available",
        "pending",
        "accepted",
        "declined",
        "done",
        "no_show",
        "cancelled",
        name="booking_status",
    )
    product_category = postgresql.ENUM(
        "supplement",
        "apparel",
        "accessory",
        name="product_category",
    )
    order_type = postgresql.ENUM("online_pickup", "pos_counter", name="order_type")
    order_status = postgresql.ENUM(
        "pending",
        "paid",
        "preparing",
        "ready_for_pickup",
        "completed",
        "cancelled",
        name="order_status",
    )
    payment_method = postgresql.ENUM("gcash", "maya", "card", "cash", name="payment_method")
    payment_status = postgresql.ENUM("pending", "paid", "failed", "refunded", name="payment_status")
    payment_ref_type = postgresql.ENUM(
        "membership",
        "order",
        "pos_bundle",
        name="payment_ref_type",
    )

    op.create_table(
        "branches",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.String(length=16), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("slug", sa.String(length=80), nullable=False),
        sa.Column("address", sa.Text(), nullable=False),
        sa.Column("city", sa.String(length=80), nullable=False),
        sa.Column("latitude", sa.Numeric(precision=9, scale=6), nullable=False),
        sa.Column("longitude", sa.Numeric(precision=9, scale=6), nullable=False),
        sa.Column("phone", sa.String(length=32), nullable=False),
        sa.Column("email", sa.String(length=120), nullable=False),
        sa.Column("opening_hours_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("amenities_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("max_capacity", sa.Integer(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("TRUE")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint("max_capacity > 0", name="ck_branches_branches_max_capacity_positive"),
        sa.PrimaryKeyConstraint("id", name="pk_branches"),
        sa.UniqueConstraint("code", name="uq_branches_code"),
        sa.UniqueConstraint("slug", name="uq_branches_slug"),
    )
    op.create_index("ix_branches_city", "branches", ["city"])

    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("full_name", sa.String(length=120), nullable=False),
        sa.Column("email", sa.String(length=160), nullable=False),
        sa.Column("phone", sa.String(length=32), nullable=True),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column("role", user_role, nullable=False),
        sa.Column("branch_id", sa.Uuid(), nullable=True),
        sa.Column("status", user_status, nullable=False, server_default="active"),
        sa.Column(
            "consent_accepted_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "role NOT IN ('front_desk', 'inventory_staff', 'branch_manager') "
            "OR branch_id IS NOT NULL",
            name="ck_users_users_branch_staff_requires_branch_id",
        ),
        sa.ForeignKeyConstraint(
            ["branch_id"],
            ["branches.id"],
            name="fk_users_branch_id_branches",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_users"),
        sa.UniqueConstraint("email", name="uq_users_email"),
        sa.UniqueConstraint("phone", name="uq_users_phone"),
    )
    op.create_index("ix_users_branch_id", "users", ["branch_id"])

    op.create_table(
        "refresh_tokens",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("token_hash", sa.Text(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("user_agent", sa.String(length=255), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name="fk_refresh_tokens_user_id_users",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_refresh_tokens"),
        sa.UniqueConstraint("token_hash", name="uq_refresh_tokens_token_hash"),
    )
    op.create_index("ix_refresh_tokens_user_id", "refresh_tokens", ["user_id"])

    op.create_table(
        "membership_plans",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("duration_days", sa.Integer(), nullable=False),
        sa.Column("price_php", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("access_scope", access_scope, nullable=False),
        sa.Column("is_walk_in", sa.Boolean(), nullable=False, server_default=sa.text("FALSE")),
        sa.Column("features_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("TRUE")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "duration_days > 0",
            name="ck_membership_plans_membership_plans_duration_positive",
        ),
        sa.CheckConstraint(
            "price_php >= 0",
            name="ck_membership_plans_membership_plans_price_non_negative",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_membership_plans"),
        sa.UniqueConstraint("code", name="uq_membership_plans_code"),
    )

    op.create_table(
        "memberships",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=True),
        sa.Column("plan_id", sa.Uuid(), nullable=False),
        sa.Column("home_branch_id", sa.Uuid(), nullable=False),
        sa.Column("client_name", sa.String(length=120), nullable=True),
        sa.Column("client_contact", sa.String(length=32), nullable=True),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("status", membership_status, nullable=False, server_default="pending"),
        sa.Column("current_qr_token", sa.String(length=128), nullable=True),
        sa.Column("qr_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_inside", sa.Boolean(), nullable=False, server_default=sa.text("FALSE")),
        sa.Column("current_branch_id", sa.Uuid(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "end_date >= start_date",
            name="ck_memberships_memberships_end_after_start",
        ),
        sa.ForeignKeyConstraint(
            ["current_branch_id"],
            ["branches.id"],
            name="fk_memberships_current_branch_id_branches",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["home_branch_id"],
            ["branches.id"],
            name="fk_memberships_home_branch_id_branches",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["plan_id"],
            ["membership_plans.id"],
            name="fk_memberships_plan_id_membership_plans",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name="fk_memberships_user_id_users",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_memberships"),
        sa.UniqueConstraint("current_qr_token", name="uq_memberships_current_qr_token"),
    )
    op.create_index("ix_memberships_user_id", "memberships", ["user_id"])
    op.create_index("ix_memberships_plan_id", "memberships", ["plan_id"])
    op.create_index("ix_memberships_home_branch_id", "memberships", ["home_branch_id"])
    op.create_index("ix_memberships_current_branch_id", "memberships", ["current_branch_id"])
    op.create_index("ix_memberships_user_status", "memberships", ["user_id", "status", "end_date"])
    op.create_index(
        "ix_memberships_inside_branch",
        "memberships",
        ["current_branch_id"],
        postgresql_where=sa.text("is_inside = TRUE"),
    )

    op.create_table(
        "membership_freezes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("membership_id", sa.Uuid(), nullable=False),
        sa.Column("requested_by", sa.Uuid(), nullable=False),
        sa.Column("approved_by", sa.Uuid(), nullable=True),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("status", freeze_status, nullable=False, server_default="pending"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "end_date >= start_date",
            name="ck_membership_freezes_membership_freezes_end_after_start",
        ),
        sa.ForeignKeyConstraint(
            ["approved_by"],
            ["users.id"],
            name="fk_membership_freezes_approved_by_users",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["membership_id"],
            ["memberships.id"],
            name="fk_membership_freezes_membership_id_memberships",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["requested_by"],
            ["users.id"],
            name="fk_membership_freezes_requested_by_users",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_membership_freezes"),
    )
    op.create_index("ix_membership_freezes_membership_id", "membership_freezes", ["membership_id"])
    op.create_index("ix_membership_freezes_requested_by", "membership_freezes", ["requested_by"])
    op.create_index("ix_membership_freezes_approved_by", "membership_freezes", ["approved_by"])

    op.create_table(
        "access_logs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("membership_id", sa.Uuid(), nullable=True),
        sa.Column("branch_id", sa.Uuid(), nullable=False),
        sa.Column("entry_method", entry_method, nullable=False),
        sa.Column("scan_result", scan_result, nullable=False),
        sa.Column("deny_reason", sa.String(length=80), nullable=True),
        sa.Column(
            "scanned_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("override_by", sa.Uuid(), nullable=True),
        sa.Column("override_reason", sa.Text(), nullable=True),
        sa.Column("client_event_id", sa.Uuid(), nullable=True),
        sa.CheckConstraint(
            "entry_method != 'manual_override' "
            "OR (override_by IS NOT NULL AND override_reason IS NOT NULL "
            "AND length(trim(override_reason)) > 0)",
            name="ck_access_logs_access_logs_manual_override_requires_actor_and_reason",
        ),
        sa.ForeignKeyConstraint(
            ["branch_id"],
            ["branches.id"],
            name="fk_access_logs_branch_id_branches",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["membership_id"],
            ["memberships.id"],
            name="fk_access_logs_membership_id_memberships",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["override_by"],
            ["users.id"],
            name="fk_access_logs_override_by_users",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_access_logs"),
        sa.UniqueConstraint("client_event_id", name="uq_access_logs_client_event_id"),
    )
    op.create_index("ix_access_logs_membership_id", "access_logs", ["membership_id"])
    op.create_index("ix_access_logs_override_by", "access_logs", ["override_by"])
    op.create_index("ix_access_logs_branch_time", "access_logs", ["branch_id", "scanned_at"])

    op.create_table(
        "coach_profiles",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("specialty", sa.String(length=120), nullable=False),
        sa.Column("bio", sa.Text(), nullable=False),
        sa.Column("certifications", sa.String(length=255), nullable=True),
        sa.Column("hourly_rate_php", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("avatar_url", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("TRUE")),
        sa.CheckConstraint(
            "hourly_rate_php >= 0",
            name="ck_coach_profiles_coach_profiles_hourly_rate_non_negative",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name="fk_coach_profiles_user_id_users",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_coach_profiles"),
        sa.UniqueConstraint("user_id", name="uq_coach_profiles_user_id"),
    )

    op.create_table(
        "coach_branches",
        sa.Column("coach_profile_id", sa.Uuid(), nullable=False),
        sa.Column("branch_id", sa.Uuid(), nullable=False),
        sa.Column("is_primary", sa.Boolean(), nullable=False, server_default=sa.text("FALSE")),
        sa.ForeignKeyConstraint(
            ["branch_id"],
            ["branches.id"],
            name="fk_coach_branches_branch_id_branches",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["coach_profile_id"],
            ["coach_profiles.id"],
            name="fk_coach_branches_coach_profile_id_coach_profiles",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("coach_profile_id", "branch_id", name="pk_coach_branches"),
    )
    op.create_index("ix_coach_branches_branch_id", "coach_branches", ["branch_id"])

    op.create_table(
        "coach_bookings",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("coach_id", sa.Uuid(), nullable=False),
        sa.Column("customer_id", sa.Uuid(), nullable=True),
        sa.Column("branch_id", sa.Uuid(), nullable=False),
        sa.Column("session_date", sa.Date(), nullable=False),
        sa.Column("start_time", sa.Time(), nullable=False),
        sa.Column("end_time", sa.Time(), nullable=False),
        sa.Column("status", booking_status, nullable=False, server_default="available"),
        sa.Column("progress_notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "end_time > start_time",
            name="ck_coach_bookings_coach_bookings_end_after_start",
        ),
        sa.ForeignKeyConstraint(
            ["branch_id"],
            ["branches.id"],
            name="fk_coach_bookings_branch_id_branches",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["coach_id"],
            ["users.id"],
            name="fk_coach_bookings_coach_id_users",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["customer_id"],
            ["users.id"],
            name="fk_coach_bookings_customer_id_users",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_coach_bookings"),
    )
    op.create_index("ix_coach_bookings_coach_id", "coach_bookings", ["coach_id"])
    op.create_index("ix_coach_bookings_customer_id", "coach_bookings", ["customer_id"])
    op.create_index(
        "ix_bookings_branch_date",
        "coach_bookings",
        ["branch_id", "session_date", "status"],
    )

    op.create_table(
        "products",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("sku", sa.String(length=40), nullable=False),
        sa.Column("name", sa.String(length=140), nullable=False),
        sa.Column("category", product_category, nullable=False),
        sa.Column("variant_label", sa.String(length=60), nullable=True),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("nutrition_facts_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("price_php", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("image_url", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("TRUE")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint("price_php >= 0", name="ck_products_products_price_non_negative"),
        sa.PrimaryKeyConstraint("id", name="pk_products"),
        sa.UniqueConstraint("sku", name="uq_products_sku"),
    )
    op.create_index("ix_products_category", "products", ["category"])

    op.create_table(
        "branch_inventory",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("branch_id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("stock_qty", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("low_stock_threshold", sa.Integer(), nullable=False, server_default="5"),
        sa.Column("nearest_expiry_date", sa.Date(), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "stock_qty >= 0",
            name="ck_branch_inventory_branch_inventory_stock_non_negative",
        ),
        sa.CheckConstraint(
            "low_stock_threshold >= 0",
            name="ck_branch_inventory_branch_inventory_threshold_non_negative",
        ),
        sa.ForeignKeyConstraint(
            ["branch_id"],
            ["branches.id"],
            name="fk_branch_inventory_branch_id_branches",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["product_id"],
            ["products.id"],
            name="fk_branch_inventory_product_id_products",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_branch_inventory"),
        sa.UniqueConstraint(
            "branch_id",
            "product_id",
            name="uq_branch_inventory_branch_product",
        ),
    )
    op.create_index("ix_branch_inventory_product_id", "branch_inventory", ["product_id"])
    op.create_index("ix_branch_inv_low_stock", "branch_inventory", ["branch_id", "stock_qty"])

    op.create_table(
        "orders",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("order_code", sa.String(length=24), nullable=False),
        sa.Column("branch_id", sa.Uuid(), nullable=False),
        sa.Column("customer_id", sa.Uuid(), nullable=True),
        sa.Column("processed_by", sa.Uuid(), nullable=True),
        sa.Column("order_type", order_type, nullable=False),
        sa.Column("total_amount_php", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("order_status", order_status, nullable=False, server_default="pending"),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint("total_amount_php >= 0", name="ck_orders_orders_total_non_negative"),
        sa.ForeignKeyConstraint(
            ["branch_id"],
            ["branches.id"],
            name="fk_orders_branch_id_branches",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["customer_id"],
            ["users.id"],
            name="fk_orders_customer_id_users",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["processed_by"],
            ["users.id"],
            name="fk_orders_processed_by_users",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_orders"),
        sa.UniqueConstraint("order_code", name="uq_orders_order_code"),
    )
    op.create_index("ix_orders_customer_id", "orders", ["customer_id"])
    op.create_index("ix_orders_processed_by", "orders", ["processed_by"])
    op.create_index(
        "ix_orders_branch_status",
        "orders",
        ["branch_id", "order_status", "created_at"],
    )

    op.create_table(
        "order_items",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("order_id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("unit_price_php", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("subtotal_php", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.CheckConstraint("quantity > 0", name="ck_order_items_order_items_quantity_positive"),
        sa.CheckConstraint(
            "unit_price_php >= 0",
            name="ck_order_items_order_items_unit_price_non_negative",
        ),
        sa.CheckConstraint(
            "subtotal_php >= 0",
            name="ck_order_items_order_items_subtotal_non_negative",
        ),
        sa.ForeignKeyConstraint(
            ["order_id"],
            ["orders.id"],
            name="fk_order_items_order_id_orders",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["product_id"],
            ["products.id"],
            name="fk_order_items_product_id_products",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_order_items"),
    )
    op.create_index("ix_order_items_order_id", "order_items", ["order_id"])
    op.create_index("ix_order_items_product_id", "order_items", ["product_id"])

    op.create_table(
        "payments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("receipt_number", sa.String(length=32), nullable=False),
        sa.Column("branch_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=True),
        sa.Column("reference_type", payment_ref_type, nullable=False),
        sa.Column("reference_id", sa.Uuid(), nullable=False),
        sa.Column("amount_php", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column(
            "discount_amount_php",
            sa.Numeric(precision=10, scale=2),
            nullable=False,
            server_default="0.00",
        ),
        sa.Column("discount_reason", sa.Text(), nullable=True),
        sa.Column("approved_by", sa.Uuid(), nullable=True),
        sa.Column("payment_method", payment_method, nullable=False),
        sa.Column("gateway_ref", sa.String(length=80), nullable=True),
        sa.Column("status", payment_status, nullable=False, server_default="pending"),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint("amount_php >= 0", name="ck_payments_payments_amount_non_negative"),
        sa.CheckConstraint(
            "discount_amount_php >= 0",
            name="ck_payments_payments_discount_non_negative",
        ),
        sa.ForeignKeyConstraint(
            ["approved_by"],
            ["users.id"],
            name="fk_payments_approved_by_users",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["branch_id"],
            ["branches.id"],
            name="fk_payments_branch_id_branches",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name="fk_payments_user_id_users",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_payments"),
        sa.UniqueConstraint("gateway_ref", name="uq_payments_gateway_ref"),
        sa.UniqueConstraint("receipt_number", name="uq_payments_receipt_number"),
    )
    op.create_index("ix_payments_user_id", "payments", ["user_id"])
    op.create_index("ix_payments_approved_by", "payments", ["approved_by"])
    op.create_index("ix_payments_reference_id", "payments", ["reference_id"])
    op.create_index(
        "ix_payments_branch_status_paid",
        "payments",
        ["branch_id", "status", "paid_at"],
    )

    op.create_table(
        "notifications",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("branch_id", sa.Uuid(), nullable=True),
        sa.Column("channel", sa.String(length=16), nullable=False, server_default="in_app"),
        sa.Column("type", sa.String(length=40), nullable=False),
        sa.Column("title", sa.String(length=140), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.text("FALSE")),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(
            ["branch_id"],
            ["branches.id"],
            name="fk_notifications_branch_id_branches",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name="fk_notifications_user_id_users",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_notifications"),
    )
    op.create_index("ix_notifications_branch_id", "notifications", ["branch_id"])
    op.create_index(
        "ix_notifications_user_unread",
        "notifications",
        ["user_id", "is_read", "created_at"],
    )

    op.create_table(
        "member_feedback",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("branch_id", sa.Uuid(), nullable=False),
        sa.Column("rating", sa.SmallInteger(), nullable=False),
        sa.Column("comment", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "rating BETWEEN 1 AND 5",
            name="ck_member_feedback_member_feedback_rating_range",
        ),
        sa.ForeignKeyConstraint(
            ["branch_id"],
            ["branches.id"],
            name="fk_member_feedback_branch_id_branches",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name="fk_member_feedback_user_id_users",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_member_feedback"),
    )
    op.create_index("ix_member_feedback_user_id", "member_feedback", ["user_id"])
    op.create_index("ix_member_feedback_branch_id", "member_feedback", ["branch_id"])

    op.create_table(
        "audit_logs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        sa.Column("branch_id", sa.Uuid(), nullable=True),
        sa.Column("action", sa.String(length=64), nullable=False),
        sa.Column("target_table", sa.String(length=64), nullable=False),
        sa.Column("target_id", sa.String(length=64), nullable=False),
        sa.Column("old_value", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("new_value", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("ip_address", sa.String(length=45), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"],
            ["users.id"],
            name="fk_audit_logs_actor_id_users",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["branch_id"],
            ["branches.id"],
            name="fk_audit_logs_branch_id_branches",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_audit_logs"),
    )
    op.create_index("ix_audit_logs_actor_id", "audit_logs", ["actor_id"])
    op.create_index("ix_audit_logs_action", "audit_logs", ["action"])
    op.create_index("ix_audit_logs_branch_time", "audit_logs", ["branch_id", "created_at"])


def downgrade() -> None:
    for table in (
        "audit_logs",
        "member_feedback",
        "notifications",
        "payments",
        "order_items",
        "orders",
        "branch_inventory",
        "products",
        "coach_bookings",
        "coach_branches",
        "coach_profiles",
        "access_logs",
        "membership_freezes",
        "memberships",
        "membership_plans",
        "refresh_tokens",
        "users",
        "branches",
    ):
        op.drop_table(table)

    for enum_name in (
        "payment_ref_type",
        "payment_status",
        "payment_method",
        "order_status",
        "order_type",
        "product_category",
        "booking_status",
        "scan_result",
        "entry_method",
        "freeze_status",
        "membership_status",
        "access_scope",
        "user_status",
        "user_role",
    ):
        postgresql.ENUM(name=enum_name).drop(op.get_bind(), checkfirst=True)
