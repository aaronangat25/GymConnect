from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import require_roles
from app.db.session import get_db
from app.models.core import User
from app.models.enums import EntryMethod, ScanResult, UserRole
from app.schemas.qr import (
    ManualOverrideRequest,
    ManualOverrideResponse,
    OfflineSnapshotResponse,
    OfflineSyncRequest,
    OfflineSyncResponse,
    PaginatedAccessLogsResponse,
    QrGenerateResponse,
    QrValidateRequest,
    QrValidateResponse,
)
from app.services.qr_service import (
    generate_member_qr,
    get_offline_snapshot,
    list_access_logs,
    perform_manual_override,
    sync_offline_scans,
    validate_qr_scan,
)

router = APIRouter(prefix="/qr", tags=["QR Access Control"])


@router.post("/generate", response_model=QrGenerateResponse)
async def generate_qr_pass(
    current_user: User = Depends(require_roles(UserRole.CUSTOMER)),
    db: AsyncSession = Depends(get_db),
) -> QrGenerateResponse:
    return await generate_member_qr(db, current_user)


@router.post("/validate", response_model=QrValidateResponse)
async def validate_qr_pass(
    payload: QrValidateRequest,
    current_user: User = Depends(
        require_roles(
            UserRole.FRONT_DESK,
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
        )
    ),
    db: AsyncSession = Depends(get_db),
) -> QrValidateResponse:
    return await validate_qr_scan(db, current_user, payload)


@router.post("/override", response_model=ManualOverrideResponse)
async def manual_door_override(
    payload: ManualOverrideRequest,
    request: Request,
    current_user: User = Depends(
        require_roles(
            UserRole.FRONT_DESK,
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
        )
    ),
    db: AsyncSession = Depends(get_db),
) -> ManualOverrideResponse:
    ip_address = request.client.host if request.client else None
    return await perform_manual_override(
        db,
        current_user,
        payload,
        ip_address=ip_address,
    )


@router.get("/offline-snapshot", response_model=OfflineSnapshotResponse)
async def download_offline_snapshot(
    branch_id: UUID | None = Query(default=None),
    current_user: User = Depends(
        require_roles(
            UserRole.FRONT_DESK,
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
        )
    ),
    db: AsyncSession = Depends(get_db),
) -> OfflineSnapshotResponse:
    return await get_offline_snapshot(db, current_user, branch_id=branch_id)


@router.post("/sync", response_model=OfflineSyncResponse)
async def sync_offline_kiosk_logs(
    payload: OfflineSyncRequest,
    current_user: User = Depends(
        require_roles(
            UserRole.FRONT_DESK,
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
        )
    ),
    db: AsyncSession = Depends(get_db),
) -> OfflineSyncResponse:
    return await sync_offline_scans(db, current_user, payload)


@router.get("/logs", response_model=PaginatedAccessLogsResponse)
async def get_access_logs(
    branch_id: UUID | None = Query(default=None),
    result: ScanResult | None = Query(default=None),
    entry_method: EntryMethod | None = Query(default=None),
    date_filter: date | None = Query(default=None, alias="date"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(
        require_roles(
            UserRole.FRONT_DESK,
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
        )
    ),
    db: AsyncSession = Depends(get_db),
) -> PaginatedAccessLogsResponse:
    return await list_access_logs(
        db,
        current_user,
        branch_id=branch_id,
        result_filter=result,
        entry_method=entry_method,
        date_filter=date_filter,
        page=page,
        page_size=page_size,
    )
