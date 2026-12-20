from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.core import User
from app.schemas.auth import (
    AuthTokenResponse,
    LoginRequest,
    LogoutResponse,
    RegisterRequest,
    UserProfile,
)
from app.services.auth_service import (
    authenticate_user,
    build_user_profile,
    enforce_login_rate_limit,
    enforce_refresh_rate_limit,
    enforce_register_rate_limit,
    register_customer,
    revoke_refresh_token,
    rotate_refresh_token,
)

REFRESH_COOKIE_NAME = "gc_refresh_token"
REFRESH_COOKIE_PATH = "/api/v1/auth"

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _set_refresh_cookie(response: Response, raw_refresh_token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=raw_refresh_token,
        httponly=True,
        samesite=settings.cookie_samesite,
        secure=settings.cookie_secure,
        path=REFRESH_COOKIE_PATH,
        max_age=settings.refresh_token_expire_days * 86400,
    )


def _clear_refresh_cookie(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(
        key=REFRESH_COOKIE_NAME,
        path=REFRESH_COOKIE_PATH,
        httponly=True,
        samesite=settings.cookie_samesite,
        secure=settings.cookie_secure,
    )


@router.post(
    "/register",
    response_model=AuthTokenResponse,
    status_code=status.HTTP_201_CREATED,
)
async def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> AuthTokenResponse:
    client_ip = request.client.host if request.client else "unknown"
    enforce_register_rate_limit(client_ip)
    auth_response, raw_refresh_token = await register_customer(
        db,
        payload,
        request.headers.get("user-agent"),
    )
    _set_refresh_cookie(response, raw_refresh_token)
    return auth_response


@router.post("/login", response_model=AuthTokenResponse)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> AuthTokenResponse:
    client_ip = request.client.host if request.client else "unknown"
    enforce_login_rate_limit(client_ip, payload.identifier)
    auth_response, raw_refresh_token = await authenticate_user(
        db,
        payload.identifier,
        payload.password,
        request.headers.get("user-agent"),
    )
    _set_refresh_cookie(response, raw_refresh_token)
    return auth_response


@router.post("/refresh", response_model=AuthTokenResponse)
async def refresh(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> AuthTokenResponse:
    client_ip = request.client.host if request.client else "unknown"
    enforce_refresh_rate_limit(client_ip)
    raw_refresh_token = request.cookies.get(REFRESH_COOKIE_NAME)
    auth_response, new_raw_refresh_token = await rotate_refresh_token(
        db,
        raw_refresh_token,
        request.headers.get("user-agent"),
    )
    _set_refresh_cookie(response, new_raw_refresh_token)
    return auth_response


@router.post("/logout", response_model=LogoutResponse)
async def logout(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> LogoutResponse:
    raw_refresh_token = request.cookies.get(REFRESH_COOKIE_NAME)
    await revoke_refresh_token(db, raw_refresh_token)
    _clear_refresh_cookie(response)
    return LogoutResponse()


@router.get("/me", response_model=UserProfile)
async def me(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserProfile:
    return await build_user_profile(db, current_user)
