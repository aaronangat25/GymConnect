"""Enable PostgreSQL RLS on all public tables and enforce audit_logs immutability

Revision ID: 0002_rls_and_audit_immutability
Revises: 0001_initial_schema
Create Date: 2026-12-20 04:30:00
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0002_rls_and_audit_immutability"
down_revision: str | None = "0001_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_RLS_TABLES: tuple[str, ...] = (
    "branches",
    "users",
    "refresh_tokens",
    "membership_plans",
    "memberships",
    "membership_freezes",
    "access_logs",
    "coach_profiles",
    "coach_branches",
    "coach_bookings",
    "products",
    "branch_inventory",
    "orders",
    "order_items",
    "payments",
    "notifications",
    "member_feedback",
    "audit_logs",
    "alembic_version",
)


def upgrade() -> None:
    if op.get_bind().dialect.name != "postgresql":
        return

    for table in _RLS_TABLES:
        op.execute(f'ALTER TABLE public."{table}" ENABLE ROW LEVEL SECURITY')

    op.execute(
        """
        CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
        RETURNS TRIGGER
        LANGUAGE plpgsql
        AS $$
        BEGIN
            IF TG_OP = 'UPDATE' THEN
                RAISE EXCEPTION 'audit_logs is immutable: UPDATE is not permitted';
            END IF;
            IF TG_OP = 'DELETE' THEN
                IF current_setting('gymconnect.allow_demo_reset', true) = 'true' THEN
                    RETURN OLD;
                END IF;
                RAISE EXCEPTION 'audit_logs is immutable: DELETE is not permitted';
            END IF;
            RETURN NULL;
        END;
        $$;
        """
    )
    op.execute("DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs")
    op.execute(
        """
        CREATE TRIGGER trg_audit_logs_immutable
        BEFORE UPDATE OR DELETE ON public.audit_logs
        FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();
        """
    )


def downgrade() -> None:
    if op.get_bind().dialect.name != "postgresql":
        return

    op.execute("DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs")
    op.execute("DROP FUNCTION IF EXISTS public.prevent_audit_log_mutation()")

    for table in _RLS_TABLES:
        op.execute(f'ALTER TABLE public."{table}" DISABLE ROW LEVEL SECURITY')
