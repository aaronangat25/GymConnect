from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.models.enums import AccessScope, EntryMethod, MembershipStatus, ScanResult


class QrGenerateResponse(BaseModel):
    token: str
    membership_id: UUID
    expires_at: datetime
    ttl_seconds: int
    plan_name: str
    access_scope: AccessScope
    home_branch_id: UUID
    home_branch_name: str
    is_inside: bool
    current_branch_id: UUID | None
    current_branch_name: str | None


class QrValidateRequest(BaseModel):
    token: str = Field(min_length=1, max_length=256)
    branch_id: UUID | None = None
    direction: Literal["entry", "exit"] = "entry"


class QrValidateResponse(BaseModel):
    scan_result: ScanResult
    direction: Literal["entry", "exit"]
    deny_reason: str | None
    message: str
    access_log_id: UUID
    membership_id: UUID | None
    member_name: str | None
    plan_name: str | None
    access_scope: AccessScope | None
    home_branch_id: UUID | None
    home_branch_name: str | None
    is_inside: bool | None
    branch_id: UUID
    branch_name: str
    branch_inside_count: int
    branch_max_capacity: int
    scanned_at: datetime


class ManualOverrideRequest(BaseModel):
    branch_id: UUID | None = None
    membership_id: UUID | None = None
    action: Literal["entry", "exit", "unlock_only"] = "entry"
    override_reason: str = Field(min_length=5, max_length=500)

    @field_validator("override_reason")
    @classmethod
    def validate_override_reason(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("Override reason must be at least 5 non-whitespace characters.")
        return cleaned


class ManualOverrideResponse(BaseModel):
    access_log_id: UUID
    audit_log_id: UUID
    branch_id: UUID
    branch_name: str
    membership_id: UUID | None
    member_name: str | None
    action: Literal["entry", "exit", "unlock_only"]
    override_reason: str
    override_by_name: str
    is_inside: bool | None
    branch_inside_count: int
    branch_max_capacity: int
    scanned_at: datetime


class OfflineSnapshotMember(BaseModel):
    membership_id: UUID
    member_name: str
    plan_name: str
    access_scope: AccessScope
    home_branch_id: UUID
    home_branch_name: str
    status: MembershipStatus
    end_date: date
    is_inside: bool
    current_branch_id: UUID | None
    is_walk_in: bool


class OfflineSnapshotResponse(BaseModel):
    branch_id: UUID
    branch_code: str
    branch_name: str
    max_capacity: int
    inside_count: int
    generated_at: datetime
    snapshot_signature: str
    members: list[OfflineSnapshotMember]


class OfflineScanEvent(BaseModel):
    client_event_id: UUID
    membership_id: UUID | None = None
    token: str | None = Field(default=None, max_length=256)
    direction: Literal["entry", "exit"] = "entry"
    scan_result: ScanResult
    deny_reason: str | None = Field(default=None, max_length=80)
    scanned_at: datetime


class OfflineSyncRequest(BaseModel):
    branch_id: UUID | None = None
    events: list[OfflineScanEvent] = Field(min_length=1, max_length=200)


class OfflineSyncEventResult(BaseModel):
    client_event_id: UUID
    status: Literal["synced", "duplicate", "conflict"]
    access_log_id: UUID | None
    scan_result: ScanResult
    deny_reason: str | None
    note: str | None


class OfflineSyncResponse(BaseModel):
    branch_id: UUID
    synced_count: int
    duplicate_count: int
    conflict_count: int
    synced_at: datetime
    results: list[OfflineSyncEventResult]


class AccessLogFeedItem(BaseModel):
    id: UUID
    membership_id: UUID | None
    member_name: str | None
    plan_name: str | None
    branch_id: UUID
    branch_name: str
    entry_method: EntryMethod
    scan_result: ScanResult
    deny_reason: str | None
    scanned_at: datetime
    synced_at: datetime | None
    override_by: UUID | None
    override_by_name: str | None
    override_reason: str | None
    client_event_id: UUID | None


class PaginatedAccessLogsResponse(BaseModel):
    items: list[AccessLogFeedItem]
    total: int
    page: int
    page_size: int
    branch_inside_count: int | None
    branch_max_capacity: int | None
