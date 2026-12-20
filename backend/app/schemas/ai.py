from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator


class AiChatHistoryItem(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=500)

    @field_validator("content")
    @classmethod
    def strip_content(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("History message content cannot be blank.")
        return cleaned


class AiChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=500)
    history: list[AiChatHistoryItem] = Field(default_factory=list, max_length=12)
    active_branch_id: UUID | None = None

    @field_validator("message")
    @classmethod
    def strip_message(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Message cannot be blank.")
        return cleaned


class AiSuggestedAction(BaseModel):
    label: str
    to: str


class AiChatResponse(BaseModel):
    reply: str
    source: Literal["gemini", "fallback"]
    model: str | None = None
    suggested_actions: list[AiSuggestedAction] = Field(default_factory=list)
    snapshot_cached_at: datetime
