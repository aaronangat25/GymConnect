from collections.abc import Callable
from uuid import UUID

import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.core import User
from app.models.enums import UserRole, UserStatus

_bearer_scheme = HTTPBearer(auto_error=False)


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    if credentials is None or not credentials.credentials:
        raise AppError(
            status_code=401,
            code="UNAUTHORIZED",
            message="Authentication credentials were not provided.",
        )

    try:
        payload = decode_access_token(credentials.credentials)
        user_id = UUID(str(payload["sub"]))
    except (jwt.PyJWTError, KeyError, ValueError) as exc:
        raise AppError(
            status_code=401,
            code="INVALID_TOKEN",
            message="Access token is invalid or expired.",
        ) from exc

    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if user is None or user.status != UserStatus.ACTIVE:
        raise AppError(
            status_code=401,
            code="ACCOUNT_INACTIVE",
            message="Account is unavailable or suspended.",
        )
    return user


def require_roles(*allowed_roles: UserRole) -> Callable[[User], User]:
    async def _guard(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise AppError(
                status_code=403,
                code="FORBIDDEN_ROLE",
                message="You do not have permission to perform this action.",
                details={"required_roles": [role.value for role in allowed_roles]},
            )
        return current_user

    return _guard


def require_branch_scope(current_user: User, target_branch_id: UUID | None) -> UUID | None:
    """Enforce multi-branch isolation for staff and branch managers.

    - `super_admin` may access any branch or pass `None` for HQ consolidated views.
    - Branch-scoped roles (`front_desk`, `inventory_staff`, `branch_manager`) are strictly
      restricted to their assigned `branch_id`.
    """
    if current_user.role == UserRole.SUPER_ADMIN:
        return target_branch_id

    if current_user.role in {
        UserRole.FRONT_DESK,
        UserRole.INVENTORY_STAFF,
        UserRole.BRANCH_MANAGER,
    }:
        if current_user.branch_id is None:
            raise AppError(
                status_code=403,
                code="BRANCH_ASSIGNMENT_REQUIRED",
                message="Staff account is not assigned to a branch.",
            )
        if target_branch_id is not None and target_branch_id != current_user.branch_id:
            raise AppError(
                status_code=403,
                code="CROSS_BRANCH_FORBIDDEN",
                message="Access to another branch's operational data is not permitted.",
                details={
                    "assigned_branch_id": str(current_user.branch_id),
                    "requested_branch_id": str(target_branch_id),
                },
            )
        return current_user.branch_id

    raise AppError(
        status_code=403,
        code="FORBIDDEN_ROLE",
        message="You do not have permission to access branch-scoped data.",
    )
