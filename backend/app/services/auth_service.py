from collections import defaultdict, deque
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import (
    create_access_token,
    generate_refresh_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.models.core import Branch, RefreshToken, User
from app.models.enums import UserRole, UserStatus
from app.models.system import Notification
from app.schemas.auth import AuthTokenResponse, RegisterRequest, UserProfile

AUTH_RATE_WINDOW = timedelta(seconds=60)
AUTH_LOGIN_IP_LIMIT = 20
AUTH_LOGIN_ID_LIMIT = 10
AUTH_REGISTER_IP_LIMIT = 10
AUTH_REFRESH_IP_LIMIT = 30

_login_ip_buckets: dict[str, deque[datetime]] = defaultdict(deque)
_login_id_buckets: dict[str, deque[datetime]] = defaultdict(deque)
_register_ip_buckets: dict[str, deque[datetime]] = defaultdict(deque)
_refresh_ip_buckets: dict[str, deque[datetime]] = defaultdict(deque)
_DUMMY_PASSWORD_HASH = hash_password("dummy-timing-shield-never-matches-0000")


def reset_auth_rate_limiter_for_tests() -> None:
    """Clear in-memory auth sliding-window rate limiters between test runs."""
    _login_ip_buckets.clear()
    _login_id_buckets.clear()
    _register_ip_buckets.clear()
    _refresh_ip_buckets.clear()


def _enforce_auth_window(
    buckets: dict[str, deque[datetime]],
    key: str,
    limit: int,
    now: datetime,
    message: str,
) -> None:
    cutoff = now - AUTH_RATE_WINDOW
    if len(buckets) > 1024:
        stale_keys = [
            bucket_key
            for bucket_key, bucket in buckets.items()
            if not bucket or bucket[-1] <= cutoff
        ]
        for bucket_key in stale_keys:
            del buckets[bucket_key]

    window = buckets.get(key)
    if window is not None:
        while window and window[0] <= cutoff:
            window.popleft()
        if not window:
            del buckets[key]
            window = None

    if window is not None and len(window) >= limit:
        retry_after = max(1, int((window[0] + AUTH_RATE_WINDOW - now).total_seconds()) + 1)
        raise AppError(
            status_code=429,
            code="RATE_LIMITED",
            message=message,
            details={"retry_after_seconds": retry_after},
        )
    if window is None:
        window = deque()
        buckets[key] = window
    window.append(now)


def enforce_login_rate_limit(
    client_ip: str,
    identifier: str,
    now: datetime | None = None,
) -> None:
    current = now or datetime.now(UTC)
    _enforce_auth_window(
        _login_ip_buckets,
        client_ip,
        AUTH_LOGIN_IP_LIMIT,
        current,
        "Too many login attempts from this network. Please try again in a minute.",
    )
    normalized_id = identifier.strip().lower()
    if normalized_id:
        _enforce_auth_window(
            _login_id_buckets,
            normalized_id,
            AUTH_LOGIN_ID_LIMIT,
            current,
            "Too many login attempts for this account. Please try again in a minute.",
        )


def enforce_register_rate_limit(client_ip: str, now: datetime | None = None) -> None:
    _enforce_auth_window(
        _register_ip_buckets,
        client_ip,
        AUTH_REGISTER_IP_LIMIT,
        now or datetime.now(UTC),
        "Too many registration attempts. Please try again in a minute.",
    )


def enforce_refresh_rate_limit(client_ip: str, now: datetime | None = None) -> None:
    _enforce_auth_window(
        _refresh_ip_buckets,
        client_ip,
        AUTH_REFRESH_IP_LIMIT,
        now or datetime.now(UTC),
        "Too many session refresh requests. Please try again in a minute.",
    )


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


async def build_user_profile(db: AsyncSession, user: User) -> UserProfile:
    branch_name: str | None = None
    if user.branch_id is not None:
        branch_name = await db.scalar(select(Branch.name).where(Branch.id == user.branch_id))

    unread_count = (
        await db.scalar(
            select(func.count())
            .select_from(Notification)
            .where(
                Notification.user_id == user.id,
                Notification.is_read.is_(False),
            )
        )
        or 0
    )

    return UserProfile(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        phone=user.phone,
        role=user.role,
        branch_id=user.branch_id,
        branch_name=branch_name,
        status=user.status,
        unread_notifications_count=int(unread_count),
    )


async def _issue_tokens(
    db: AsyncSession,
    user: User,
    user_agent: str | None,
) -> tuple[AuthTokenResponse, str]:
    settings = get_settings()
    now = datetime.now(UTC)

    raw_refresh_token = generate_refresh_token()
    refresh_row = RefreshToken(
        user_id=user.id,
        token_hash=hash_token(raw_refresh_token),
        expires_at=now + timedelta(days=settings.refresh_token_expire_days),
        user_agent=user_agent[:255] if user_agent else None,
    )
    db.add(refresh_row)
    await db.commit()

    access_token = create_access_token(
        user_id=user.id,
        role=user.role.value,
        branch_id=user.branch_id,
    )
    profile = await build_user_profile(db, user)
    response = AuthTokenResponse(
        access_token=access_token,
        token_type="bearer",
        expires_in_seconds=settings.access_token_expire_minutes * 60,
        user=profile,
    )
    return response, raw_refresh_token


async def register_customer(
    db: AsyncSession,
    payload: RegisterRequest,
    user_agent: str | None,
) -> tuple[AuthTokenResponse, str]:
    if not payload.consent_accepted:
        raise AppError(
            status_code=400,
            code="CONSENT_REQUIRED",
            message="You must accept the Data Privacy notice to create an account.",
        )

    normalized_email = str(payload.email).strip().lower()
    normalized_phone = payload.phone.strip() if payload.phone else None

    if payload.home_branch_id is not None:
        branch_exists = await db.scalar(
            select(Branch.id).where(
                Branch.id == payload.home_branch_id,
                Branch.is_active.is_(True),
            )
        )
        if branch_exists is None:
            raise AppError(
                status_code=404,
                code="BRANCH_NOT_FOUND",
                message="Selected home branch was not found.",
            )

    existing_email = await db.scalar(
        select(User.id).where(func.lower(User.email) == normalized_email)
    )
    if existing_email is not None:
        raise AppError(
            status_code=409,
            code="EMAIL_EXISTS",
            message="An account with this email address already exists.",
        )

    if normalized_phone is not None:
        existing_phone = await db.scalar(select(User.id).where(User.phone == normalized_phone))
        if existing_phone is not None:
            raise AppError(
                status_code=409,
                code="PHONE_EXISTS",
                message="An account with this phone number already exists.",
            )

    now = datetime.now(UTC)
    user = User(
        full_name=payload.full_name,
        email=normalized_email,
        phone=normalized_phone,
        password_hash=hash_password(payload.password),
        role=UserRole.CUSTOMER,
        branch_id=payload.home_branch_id,
        status=UserStatus.ACTIVE,
        consent_accepted_at=now,
    )
    db.add(user)
    await db.flush()

    return await _issue_tokens(db, user, user_agent)


async def authenticate_user(
    db: AsyncSession,
    identifier: str,
    password: str,
    user_agent: str | None,
) -> tuple[AuthTokenResponse, str]:
    cleaned = identifier.strip()
    lowered = cleaned.lower()

    result = await db.execute(
        select(User).where(
            or_(
                func.lower(User.email) == lowered,
                User.phone == cleaned,
            )
        )
    )
    user = result.scalar_one_or_none()
    if user is None:
        verify_password(password, _DUMMY_PASSWORD_HASH)
        raise AppError(
            status_code=401,
            code="INVALID_CREDENTIALS",
            message="Invalid email/phone or password.",
        )
    if not verify_password(password, user.password_hash):
        raise AppError(
            status_code=401,
            code="INVALID_CREDENTIALS",
            message="Invalid email/phone or password.",
        )

    if user.status != UserStatus.ACTIVE:
        raise AppError(
            status_code=403,
            code="ACCOUNT_SUSPENDED",
            message="This account is suspended or inactive.",
        )

    return await _issue_tokens(db, user, user_agent)


async def rotate_refresh_token(
    db: AsyncSession,
    raw_refresh_token: str | None,
    user_agent: str | None,
) -> tuple[AuthTokenResponse, str]:
    if not raw_refresh_token:
        raise AppError(
            status_code=401,
            code="INVALID_REFRESH_TOKEN",
            message="Refresh token is missing or invalid.",
        )

    token_digest = hash_token(raw_refresh_token)
    result = await db.execute(
        select(RefreshToken)
        .where(RefreshToken.token_hash == token_digest)
        .with_for_update()
    )
    token_row = result.scalar_one_or_none()

    now = datetime.now(UTC)
    if token_row is not None and token_row.revoked_at is not None:
        # Refresh token reuse detected: revoke all active tokens for this user.
        await db.execute(
            update(RefreshToken)
            .where(
                RefreshToken.user_id == token_row.user_id,
                RefreshToken.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        await db.commit()
        raise AppError(
            status_code=401,
            code="INVALID_REFRESH_TOKEN",
            message="Refresh token reuse detected. All active sessions have been revoked.",
        )

    if token_row is None or _as_utc(token_row.expires_at) <= now:
        raise AppError(
            status_code=401,
            code="INVALID_REFRESH_TOKEN",
            message="Refresh token is invalid, expired, or has already been used.",
        )

    user = await db.scalar(select(User).where(User.id == token_row.user_id))
    token_row.revoked_at = now

    if user is None or user.status != UserStatus.ACTIVE:
        await db.commit()
        raise AppError(
            status_code=403,
            code="ACCOUNT_SUSPENDED",
            message="This account is suspended or inactive.",
        )

    return await _issue_tokens(db, user, user_agent)


async def revoke_refresh_token(
    db: AsyncSession,
    raw_refresh_token: str | None,
) -> None:
    if not raw_refresh_token:
        return

    token_digest = hash_token(raw_refresh_token)
    result = await db.execute(
        select(RefreshToken).where(
            RefreshToken.token_hash == token_digest,
            RefreshToken.revoked_at.is_(None),
        )
    )
    token_row = result.scalar_one_or_none()
    if token_row is not None:
        token_row.revoked_at = datetime.now(UTC)
        await db.commit()
