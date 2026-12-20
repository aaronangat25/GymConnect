from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.schemas.ai import AiChatRequest, AiChatResponse
from app.services.ai_service import handle_ai_chat

router = APIRouter(prefix="/ai", tags=["AI Inquiry Assistant"])


@router.post("/chat", response_model=AiChatResponse)
async def ai_chat(
    payload: AiChatRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> AiChatResponse:
    client_key = request.client.host if request.client else "unknown"
    return await handle_ai_chat(db, payload, client_key=client_key)
