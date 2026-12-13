from typing import Any
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.system import AuditLog


def write_audit_log(
    db: AsyncSession,
    *,
    actor_id: UUID | None,
    branch_id: UUID | None,
    action: str,
    target_table: str,
    target_id: str,
    old_value: dict[str, Any] | None = None,
    new_value: dict[str, Any] | None = None,
    ip_address: str | None = None,
) -> AuditLog:
    """Stage an immutable audit_logs record inside the caller's active transaction."""
    entry = AuditLog(
        actor_id=actor_id,
        branch_id=branch_id,
        action=action,
        target_table=target_table,
        target_id=target_id,
        old_value=old_value,
        new_value=new_value,
        ip_address=ip_address,
    )
    db.add(entry)
    return entry
